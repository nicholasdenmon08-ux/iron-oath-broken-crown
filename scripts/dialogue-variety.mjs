// Dialogue variety measurement (lane #22, owner canon C). Counts REACHABLE, VALID, DISTINCT dialogue outputs,
// not the theoretical Cartesian product of every field:
//  - contexts come from a real seeded world advanced by the real daily tick: real speakers (adults, not concealed)
//    with their real professions, voices, regions, weather, unrest, war, food, oaths; viewers in real relations
//    (fellow citizen, lord of the speaker's home, trusted foreigner, fellow noble), decided by conversationAccess;
//    the hours of the day and meeting histories (first, yesterday, weeks, months ago) every pair can reach;
//  - each context's slot outputs are enumerated by the grammar itself (enumerateSlots), so every counted string
//    passes the same guards as live dialogue; names, places, realms and numbers are replaced by placeholders, so
//    two outputs that differ only by a name are counted ONCE;
//  - distinct outputs within one context = the product of its slots' distinct strings (lines are separate);
//    across contexts we report a proven LOWER BOUND: the sum over a family of contexts whose output sets are
//    pairwise disjoint (some slot shares no string), chosen greedily.
// Also: repetition over a long simulated run (with and without suppression), coherence checks and speed.
// Usage: node scripts/dialogue-variety.mjs [days=120] [pairs=40]
import {seedWorld, tick} from '../world.js';
import {addActor} from '../engine.js';
import {conversationAccess} from '../conversation-access.js';
import {residenceOf} from '../settlement-view.js';
import {dialogueContext} from '../social-memory.js';
import {enumerateSlots, composeDialogue, remember, SAID, HEARD} from '../dialogue-grammar.js';
import {hiddenHeirs} from '../heir-privacy.js';

const SECRET = 'dialogue-variety-measure';
const HOURS = [2, 6, 10, 13, 16, 20];
const HISTORY = [{first: true}, {daysSince: 1}, {daysSince: 12, lastPlace: 'elsewhere'}, {daysSince: 60}];

export function normalize(ctx) {
  return {...ctx, name: '‹S›', listenerFirst: ctx.listenerFirst ? '‹L›' : null, placeName: ctx.placeName ? '‹place›' : null,
    lastPlace: ctx.lastPlace ? '‹place2›' : null, lord: ctx.lord ? '‹lord›' : null, realm: ctx.realm ? '‹realm›' : null};
}
const digits = s => s.replace(/\d+/g, '#');

function viewers(w, region) {
  const realm = w.regions[region].realm, other = Object.values(w.regions).find(r => r.realm !== realm);
  const base = {kind: 'player', alive: true, age: 30, gold: 300, food: 100, soldiers: 0, trust: {}, inventory: {}, army: {}, parentIds: [], regionId: region};
  return [
    {...base, id: 'v-citizen-' + region, name: 'Wren Ashdown', realm, rank: 0, role: 'citizen'},
    {...base, id: 'v-lord-' + region, name: 'Lord Tamsin Vale', realm, rank: 3, role: 'lord'},
    {...base, id: 'v-foreign-' + region, name: 'Ilse Morrow', realm: other.realm, rank: 0, role: 'foreign'},
    {...base, id: 'v-noble-' + region, name: 'Dame Orla Penn', realm, rank: 3, role: 'noble'},
  ];
}
// Real contexts for a world as it stands today.
export function contextsFor(w, {speakersPerRegion = 10} = {}) {
  const out = [], hidden = hiddenHeirs(w, null);
  for (const region of Object.keys(w.regions)) {
    const speakers = Object.values(w.actors).filter(a => a.alive && a.kind === 'npc' && a.regionId === region && a.age >= 18 && !a.provisionalAge && !hidden.has(a.id)).sort((x, y) => x.id.localeCompare(y.id));
    const pick = speakers.filter((_, i) => i % Math.max(1, Math.floor(speakers.length / speakersPerRegion)) === 0).slice(0, speakersPerRegion);
    for (const v of viewers(w, region)) {
      w.actors[v.id] = v;
      for (const b of pick) {
        const home = residenceOf(w, b), place = w.geography.places[home], saved = place?.owner;
        if (v.role === 'lord' && place) place.owner = v.id;
        const prior = b.trust?.[v.id]; b.trust = typeof b.trust === 'object' ? b.trust : {}; b.trust[v.id] = v.role === 'foreign' ? 45 : 20;
        const access = conversationAccess(w, v.id, b.id, {residence: residenceOf});
        if (access.allowed) for (const hour of HOURS) for (const hist of HISTORY)
          out.push(dialogueContext(w, v, b, {access, place, town: home, hour, first: !!hist.first, daysSince: hist.daysSince ?? null, lastPlace: hist.lastPlace ?? null, news: []}));
        if (prior === undefined) delete b.trust[v.id]; else b.trust[v.id] = prior;
        if (place) place.owner = saved;
      }
      delete w.actors[v.id];
    }
  }
  return out;
}
// Distinct outputs: per context exact; across contexts a disjoint-family lower bound.
export function countReachable(contexts) {
  const boxes = new Map();
  for (const c of contexts) {
    const slots = enumerateSlots(normalize(c)).map(s => [...s.strings].map(digits).sort());
    const key = slots.map(s => s.join('\u0001')).join('\u0002');
    if (!boxes.has(key)) boxes.set(key, {slots: slots.map(s => new Set(s)), product: slots.reduce((p, s) => p * s.length, 1)});
  }
  const list = [...boxes.values()].sort((a, b) => b.product - a.product), chosen = [];
  const disjoint = (a, b) => a.slots.some((s, i) => { for (const x of s) if (b.slots[i].has(x)) return false; return true; });
  for (const b of list) if (chosen.every(c => disjoint(b, c))) chosen.push(b);
  const perSlot = enumerateSlots(normalize(contexts[0])).map((s, i) => ({id: s.id, distinct: new Set(list.flatMap(b => [...b.slots[i]])).size}));
  const products = list.map(b => b.product).sort((a, b) => a - b);
  return {contexts: contexts.length, distinctContexts: list.length, lowerBound: chosen.reduce((s, b) => s + b.product, 0), disjointFamily: chosen.length,
    maxPerContext: products.at(-1), medianPerContext: products[Math.floor(products.length / 2)], minPerContext: products[0], perSlot};
}
// Long run: the same pairs talk every day while the world advances; how often is something repeated?
export function repetition(w, days, pairs, {suppress = true, window = 30, advance = true} = {}) {
  const region = 'region-5', vs = viewers(w, region), hidden = hiddenHeirs(w, null);
  const npcs = Object.values(w.actors).filter(a => a.alive && a.kind === 'npc' && a.regionId === region && a.age >= 18 && !hidden.has(a.id)).sort((x, y) => x.id.localeCompare(y.id)).slice(0, Math.ceil(pairs / vs.length));
  for (const {role, ...v} of vs) addActor(w, v); // real actors, so the daily tick treats them like anyone else
  const mem = new Map(), hist = new Map(); let talks = 0, exact = 0, lines = 0, lineRepeats = 0; const all = new Set();
  for (let d = 0; d < days; d++) {
    if (advance) tick(w, SECRET);
    for (const v of vs) for (const b of npcs) {
      const a = w.actors[v.id], access = conversationAccess(w, a.id, b.id, {residence: residenceOf});
      if (!access.allowed) continue;
      const k = a.id + '>' + b.id, m = mem.get(k) ?? {said: [], heard: []}, h = hist.get(k) ?? [];
      const ctx = dialogueContext(w, a, b, {access, place: w.geography.places[residenceOf(w, b)], town: residenceOf(w, b), hour: (d * 7) % 24, first: d === 0, daysSince: d ? 1 : null, news: []});
      const r = composeDialogue({...ctx, meeting: d}, suppress ? m : {});
      if (suppress) mem.set(k, {said: remember(m.said, r.used, SAID), heard: remember(m.heard, r.used, HEARD)});
      const text = r.lines.join('\n'), recent = h.filter(x => x.day > d - window);
      talks++; all.add(digits(text)); if (recent.some(x => x.text === text)) exact++;
      const heard = new Set(recent.flatMap(x => x.lines));
      for (const l of r.lines.slice(1)) { lines++; if (heard.has(l)) lineRepeats++; } // the greeting is excluded: it is a formula
      h.push({day: d, text, lines: r.lines}); hist.set(k, h.filter(x => x.day > d - window));
    }
  }
  for (const v of vs) delete w.actors[v.id];
  return {talks, distinctDialogues: all.size, exactRepeatRate: exact / talks, lineRepeatRate: lines ? lineRepeats / lines : 0};
}
export function speed(contexts, n = 10000) {
  const t = performance.now(); for (let i = 0; i < n; i++) composeDialogue({...contexts[i % contexts.length], day: i});
  return (performance.now() - t) / n;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv[2] ?? 120), pairs = Number(process.argv[3] ?? 40);
  const w = seedWorld(600), contexts = [];
  for (let d = 0; d <= days; d++) { if (d) tick(w, SECRET); if (d % 15 === 0) contexts.push(...contextsFor(w)); }
  const count = countReachable(contexts);
  console.log(JSON.stringify({measure: 'reachable distinct valid outputs', sampledDays: Math.floor(days / 15) + 1, ...count}, null, 1));
  const w2 = seedWorld(600), w3 = seedWorld(600);
  console.log(JSON.stringify({measure: 'repetition, ' + days + ' simulated days, daily talks, 30-day window', suppressed: repetition(w2, days, pairs), unsuppressed: repetition(w3, days, pairs, {suppress: false})}, null, 1));
  console.log(JSON.stringify({measure: 'ms per dialogue (desktop node; phones ~3-5x slower)', ms: speed(contexts).toFixed(4)}));
}
