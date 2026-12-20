#!/usr/bin/env node
// PROPOSED portrait assignments (mailbox task #4): stable actor id -> display name -> candidate portrait, for
// the people Castle Delmont really holds at working hours (settlement-view.js schedules on a fresh seeded world)
// plus any extra actors named with --extra. Candidates come from Merlin's review catalogue (read-only); nothing
// here is approved. The file is a proposal for Rowan, who approves through the existing cinematic contract
// (cinematic-assign.js: explicit actor assignments, one portrait per named character). Until then the game keeps
// each person's unique procedural portrait.
//
//   node scripts/portrait-proposals.mjs --catalogue ~/Downloads/Merlin_Studios/iron-oath/cinematic/runpod-review.json \
//     [--extra actorId:role] [--out coordination/portrait-proposals.json]
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {displayName, feminine, isRegistryName} from '../npc-identity.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const all = k => process.argv.flatMap((v, i) => process.argv[i - 1] === '--' + k ? [v] : []);
const catalogue = JSON.parse(readFileSync(resolve(arg('catalogue', '')), 'utf8'));
const out = arg('out', 'coordination/portrait-proposals.json'), CASTLE = 'region-5-p0-c0-f0-fort';
const approved = JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url), 'utf8'));

// Who is there: a seeded world on a working day, the keep and the castle at mid-morning and mid-afternoon.
const w = seedWorld(600); w.day = 15;
const viewer = Object.values(w.actors).find(a => a.regionId === 'region-5' && a.kind === 'npc' && isRegistryName(a.name) && a.age > 20);
(w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {}; w.exploration.locations[viewer.id] = CASTLE;
const people = new Map();
for (const hour of [10, 15]) for (const p of settlementView(w, viewer.id, CASTLE, {hour}).people) if (p.present && !people.has(p.id)) people.set(p.id, {id: p.id, name: p.name, age: p.age, occupation: p.schedule?.role ?? p.occupation, where: p.schedule?.buildingName ?? null});
for (const x of all('extra')) { const [id, role] = x.split(':'); const a = w.actors[id]; if (a) people.set(id, {id, name: displayName(w, a), age: a.age, occupation: role ?? 'merchant', where: 'requested by #5'}); else console.warn('unknown actor', id); }

// What each person should look like, from their role and life stage (never a child: everyone listed is an adult).
const ROLE = [[/^Lord of|Courtier|noble|Lady|Holder of/i, ['noble', 'elder statesperson']], [/Protector|Commander|Marshal|knight/i, ['knight', 'guard']], [/Man-at-arms|Soldier|Swordsman|guard/i, ['guard', 'knight']],
  [/Smith|craftsworker|artisan/i, ['blacksmith', 'artisan']], [/servant|In service|household|cook/i, ['cook', 'innkeeper', 'artisan']], [/Merchant|trader/i, ['merchant']], [/Scholar|Scribe/i, ['scribe', 'scholar']], [/Priest|Healer|Physician/i, ['healer', 'scholar']], [/Farmer/i, ['farmer', 'shepherd']], [/Groom|outrider/i, ['hunter', 'messenger']]];
const rolesFor = occ => ROLE.find(([re]) => re.test(occ ?? ''))?.[1] ?? ['artisan', 'farmer'];
const ageGroup = age => age < 36 ? 'young_adult' : age < 56 ? 'middle_aged' : 'elderly';
const womanFor = (id, name) => /^(Lady|Dame) /.test(name) ? true : /^(Sir|Ser|Lord|Brother) /.test(name) ? false : isRegistryName(w.actors[id]?.name) ? feminine(id) : null;
const CULTURE = {Westmark: /western Atlantic coast/i, Northreach: /northern pine coast/i, Yamamah: /Arabian/i, Valewood: /temperate river valley/i, Dunmere: /alpine|river/i, Ashford: /eastern fertile plains|fertile eastern plains/i};

// Candidates: portraits only, no generated lettering, nothing suggesting a child or a real person.
const UNSAFE = /\b(child|children|boy|girl|kid|teen|infant|baby|toddler|minor|celebrity|famous|actor|actress|king [A-Z]|queen [A-Z]|portrait of [A-Z][a-z]+ [A-Z])/;
const pool = catalogue.items.filter(x => x.proposedCategory === 'portrait' && !(x.flags ?? []).length && !(x.lettering ?? []).length && !UNSAFE.test(x.facts?.prompt ?? '') && /^[0-9a-f]{64}$/.test(x.sha256));
const excluded = catalogue.items.filter(x => x.proposedCategory === 'portrait').length - pool.length;
const hamming = (a, b) => { let x = BigInt.asUintN(64, BigInt(a) ^ BigInt(b)), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
const used = [];
const proposals = [];
for (const p of people.values()) {
  const kingdom = w.actors[p.id]?.realm ?? 'Westmark', roles = rolesFor(p.occupation), group = ageGroup(p.age ?? 40), woman = womanFor(p.id, p.name);
  const score = x => { const t = x.facts?.prompt ?? '';
    const ri = roles.findIndex(r => new RegExp('\\b' + r + '\\b', 'i').test(t)); if (ri < 0) return -1;
    let s = 100 - ri * 20;
    if (x.ageGroup === group || new RegExp(group.replace('_', '[ _]'), 'i').test(t)) s += 30;
    if (woman != null) { const sw = /\bwoman\b/i.test(t), sm = /\bman\b/i.test(t); if ((woman && sm) || (!woman && sw)) return -1; if (woman ? sw : sm) s += 25; }
    if (CULTURE[kingdom]?.test(t)) s += 20;
    return s; };
  const ranked = pool.map(x => [score(x), x]).filter(([s, x]) => s >= 0 && !used.some(u => u.sha256 === x.sha256 || (x.dhash != null && u.dhash != null && hamming(u.dhash, x.dhash) < 8))).sort((a, b) => b[0] - a[0] || a[1].sha256.localeCompare(b[1].sha256));
  const pick = ranked[0]?.[1] ?? null;
  if (pick) used.push(pick);
  proposals.push({actorId: p.id, displayName: p.name, nameSource: isRegistryName(w.actors[p.id]?.name) ? 'derived from registry id (npc-identity.js), stored label unchanged' : 'world data', role: p.occupation, ageGroup: group, presentAt: p.where,
    candidate: pick ? {sha256: pick.sha256, path: pick.path, ageGroup: pick.ageGroup, prompt: pick.facts?.prompt ?? null, licence: pick.licence, rightsRecord: pick.rightsRecord, score: ranked[0][0], proposedEntryId: 'cine:portrait:' + pick.sha256.slice(0, 16)} : null});
}
const approvedPortraits = (approved.entries ?? []).filter(e => e.category === 'portrait' && e.review?.status === 'approved').length;
const doc = {status: 'proposed, awaiting Rowan', approved: false, generated: 'scripts/portrait-proposals.mjs', note: 'Nothing here is approved. Rowan approves through the cinematic contract (cinematic-assign.js explicit actor assignments, one portrait per named character). Until then each person keeps their unique procedural portrait (settlement-art.js portraitSVG).',
  catalogue: 'Merlin_Studios/iron-oath/cinematic/runpod-review.json (read-only)', counts: {usableApprovedPortraits: approvedPortraits, candidates: catalogue.items.filter(x => x.proposedCategory === 'portrait').length, eligibleAfterExclusions: pool.length, excluded, people: proposals.length, matched: proposals.filter(p => p.candidate).length, missing: proposals.filter(p => !p.candidate).length, duplicates: proposals.length - new Set(proposals.filter(p => p.candidate).map(p => p.candidate.sha256)).size - proposals.filter(p => !p.candidate).length},
  exclusions: 'generated lettering flags; prompts suggesting a child or a real person; near-duplicate faces (dhash distance < 8) of a face already proposed',
  proposals};
writeFileSync(out, JSON.stringify(doc, null, 1) + '\n');
console.log(JSON.stringify(doc.counts), proposals.map(p => p.displayName + ' -> ' + (p.candidate?.prompt?.slice(0, 90) ?? 'none')).join('\n'));
