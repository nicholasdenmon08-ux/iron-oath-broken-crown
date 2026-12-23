// Hostile stops on the road (CLIVE-CONTINUATION-131), behind their own switch ROAD_HOSTILE, OFF by default, and only where
// mid-journey stops (ROAD_ENCOUNTERS_V2) are on. No new roll of the road: a stop that would have happened anyway may turn out
// to be robbers, by the bandit strength of the region under the party (the same share that endangers its convoys).
// Robbers are real people of that region with a reason: destitute, or bearing the traveller a grudge. Nobody is created.
// The traveller pays, tries to get away, or fights beside the companions really travelling with them (personal-combat.js,
// tactical/party-combat.js). NOBODY DIES HERE: wounds are life.js injuries, which cannot kill, and no hostileDeath is called.
// RIGHT OF ABSENCE: an absent player is never stopped, and one who leaves while held rides on unharmed and unrobbed
// (exploration.js roadEncounterTick releases them before anything is settled).
// What stays afterwards: wounds, worn equipment, moved gold, companions' regard, the robbers' own future, and the road's safety.
import {draw} from './variation.js';
import {transferGold} from './integration.js';
import {injure} from './life.js';
import {wear} from './possessions.js';
import {warLedger} from './warplus.js';
import {affect, BONDS} from './companion-bonds.js';
import {adjustTrust, isAutonomousNpc, isMinor} from './society-common.js';
import {socialTrust} from './trust-store.js';
import {displayName, figureHint} from './npc-identity.js';
import {hiddenHeirs} from './heir-privacy.js';
import {partyOf, dutyBlock, MIN_HEALTH} from './travel-party.js';
import {mountOf} from './exploration.js';

// Provisional balance for Nicholas and Sid.
export const HOSTILE = Object.freeze({perStrength: 1 / 200, cap: .4, destitute: 75, grudge: 20, friendly: 60, share: .1, most: 25,
  onFoot: .4, mounted: .75, jailDays: 28, layLow: 28, reformed: 112, calm: 10, height: 60});
let enabled = false;
export const configureHostileRoads = (c = {}) => { enabled = c.enabled === true; return {enabled}; };
export const hostileRoadsFromEnv = (env = process.env) => ({enabled: /^(1|on|yes|true)$/i.test(String(env.ROAD_HOSTILE ?? '').trim())});

const book = w => w.roadRobbers ??= {people: {}, history: []};
const strengthen = (r, n) => { r.banditStrength = Math.max(0, Math.min(100, (r.banditStrength ?? 0) + n)); };
const able = (w, x, region) => isAutonomousNpc(x) && x.alive && !isMinor(w, x) && x.regionId === region && (x.health ?? 100) >= MIN_HEALTH && !dutyBlock(w, x.id);
const kin = (a, b) => a.spouse === b.id || b.spouse === a.id || !!a.parentIds?.includes(b.id) || !!b.parentIds?.includes(a.id);
const demandOf = a => Math.min(HOSTILE.most, Math.ceil((a.gold ?? 0) * HOSTILE.share));

// Who would rob this traveller here: grudges first, then the poorest. `locals` are the people who could stop them at all.
export function robbersFor(w, id, region, locals) {
  const a = w.actors[id], grudge = x => socialTrust(x, id) <= HOSTILE.grudge || x.relationships?.[id]?.bond === 'rival';
  return locals.filter(x => able(w, x, region) && x.company !== 'open-road' && !kin(a, x) && w.battleCommand?.officers?.[x.id]?.status !== 'active' &&
    !((w.roadRobbers?.people?.[x.id]?.rest ?? 0) > w.day) && (grudge(x) || (x.gold ?? 0) < HOSTILE.destitute && socialTrust(x, id) < HOSTILE.friendly))
    .sort((x, y) => grudge(y) - grudge(x) || (x.gold ?? 0) - (y.gold ?? 0) || (x.id < y.id ? -1 : 1));
}
// What a stop in this region turns into, or null for an ordinary meeting. The badly hurt and the penniless are left alone.
export function hostileStop(w, id, region, locals, secret) {
  const a = w.actors[id], r = w.regions[region];
  if (!enabled || !(r?.banditStrength > 0) || (a.health ?? 100) < MIN_HEALTH || !(a.gold > 0)) return null;
  if (draw(secret, id, w.day, 'road-hostile') >= Math.min(HOSTILE.cap, r.banditStrength * HOSTILE.perStrength)) return null;
  const band = robbersFor(w, id, region, locals).slice(0, 1 + partyOf(w, id).length); // never more than the party they stop
  return band.length ? {contact: band[0].id, name: band[0].name, kind: band.length > 1 ? 'band of robbers' : 'robber', hostile: true, band: band.map(x => x.id), demand: demandOf(a)} : null;
}
export function bandOf(w, id, enc) {
  const hidden = hiddenHeirs(w, id);
  return (enc?.band ?? []).map(x => w.actors[x]).filter(x => x && !hidden.has(x.id) && able(w, x, enc.region));
}
const over = enc => !!enc.outcome;
const owed = (w, id, enc) => Math.min(w.actors[id].gold ?? 0, enc.demand);
const fighting = (w, id, enc) => { const b = w.personalBouts?.[id]; return !!b && b.contact === enc.contact && b.met === enc.day && b.encounter.status === 'active'; };
// While robbers hold the road the journey cannot be turned round, cut short or re-planned.
export function roadBarred(w, id) {
  const enc = w.exploration?.encounters?.[id];
  return enc?.hostile && !over(enc) && bandOf(w, id, enc).length && owed(w, id, enc) > 0 ? 'Robbers bar the road: answer them first' : null;
}

export function hostileView(w, id, enc) {
  const band = bandOf(w, id, enc), lead = w.actors[enc.contact], out = enc.outcome, place = w.geography?.places?.[enc.place], pay = owed(w, id, enc);
  const base = {day: enc.day, place: enc.place, placeName: place?.name ?? null, kind: enc.kind, road: true, hostile: true, paused: !!w.exploration.journeys?.[id]?.paused, held: w.exploration.journeys?.[id]?.paused?.held ?? 0};
  const on = {choice: 'continue', label: 'Resume your journey', available: true};
  if (out) {
    const names = out.caught.filter(x => w.actors[x]?.alive).map(x => displayName(w, w.actors[x])), who = names.join(', ');
    const why = jailBlock(w, enc);
    return {...base, contact: lead?.id ?? null, name: lead ? displayName(w, lead) : null, figure: lead ? figureHint(lead) : null, demand: 0, outcome: {result: out.result, taken: out.taken, caught: names}, choices: [
      ...(names.length && !out.judged ? [{choice: 'spare', label: 'Let ' + who + ' go', available: true}, {choice: 'hand-over', label: 'Hand ' + who + ' to the crown', available: !why, ...(why ? {why} : {})}] : []), on]};
  }
  if (!band.length || !pay) return {...base, contact: null, name: null, figure: null, gone: true, choices: [on]};
  const fight = fighting(w, id, enc);
  return {...base, contact: lead.id, name: displayName(w, lead), figure: figureHint(lead), band: band.map(x => ({id: x.id, name: displayName(w, x)})), demand: pay, choices: fight ? [] : [
    {choice: 'pay', label: 'Hand over ' + pay + ' gold', available: true, cost: pay},
    {choice: 'flee', label: 'Try to get away', available: !enc.fled, ...(enc.fled ? {why: 'They have already caught you once'} : {}), chance: Math.round(100 * chanceToFlee(w, id)), risk: 'If they catch you they want twice as much'}]};
}
const chanceToFlee = (w, id) => [id, ...partyOf(w, id)].every(x => mountOf(w, x)) ? HOSTILE.mounted : HOSTILE.onFoot;
const rulerOf = (w, enc) => w.actors[w.regions[enc.region]?.owner];
const jailBlock = (w, enc) => { const k = rulerOf(w, enc); return k?.alive && (k.kind === 'authority' || k.age >= 18) && !enc.outcome?.caught.includes(k.id) ? null : 'No ruler here to receive them'; };

function record(w, id, enc, result, taken) {
  const s = book(w), a = w.actors[id];
  s.history.push({day: w.day, region: enc.region, place: enc.place, traveller: id, robbers: [...enc.band], result, taken}); if (s.history.length > 200) s.history.shift();
  (a.travelJournal ??= []).push({day: w.day, place: enc.place, contact: enc.contact, name: enc.name, kind: enc.kind, road: true, choice: result, gold: -taken}); if (a.travelJournal.length > 100) a.travelJournal.shift();
}
// Shared out among those still able to carry it, leader first.
function rob(w, id, enc, amount, takers) {
  const n = Math.min(amount, w.actors[id].gold ?? 0); if (!(n > 0) || !takers.length) return 0;
  const each = Math.floor(n / takers.length);
  takers.forEach((x, k) => { const part = k ? each : n - each * (takers.length - 1); if (part) transferGold(w, 'actor:' + id, 'actor:' + x, part, 'road robbery'); });
  strengthen(w.regions[enc.region], 1); // success draws others to it
  return n;
}
const rest = (w, x, days) => { (book(w).people[x] ??= {}).rest = w.day + days; };

// The answer given on the road. `resume` lets the party go on (exploration.js).
export function hostileAction(w, id, body, secret, resume) {
  const enc = w.exploration.encounters[id], choice = String(body.choice ?? ''), out = {choice, road: true, hostile: true, kind: enc.kind, place: enc.place, placeName: w.geography?.places?.[enc.place]?.name ?? null, dialogue: []};
  const go = (extra = {}) => { resume(); return {...out, ...extra, paused: false, resumed: true, due: w.exploration.journeys?.[id]?.due ?? null}; };
  if (over(enc)) {
    const caught = enc.outcome.caught.filter(x => w.actors[x]?.alive);
    if (choice === 'continue' || choice === 'ignore') return go();
    if (!['spare', 'hand-over'].includes(choice) || !caught.length || enc.outcome.judged) throw Error('No available encounter');
    if (choice === 'spare') for (const x of caught) { adjustTrust(w, x, id, 15); rest(w, x, HOSTILE.reformed); }
    else {
      const why = jailBlock(w, enc); if (why) throw Error(why);
      const l = warLedger(w), captor = rulerOf(w, enc).id;
      for (const x of caught) if (!l.captives[x] && !(w.actors[x].soldiers > 0)) l.captives[x] = {captor, units: {}, ransom: 0, day: w.day, until: w.day + HOSTILE.jailDays, political: true, crime: 'road robbery'};
      w.actors[id].renown = (w.actors[id].renown ?? 0) + 1;
    }
    enc.outcome.judged = choice; return {...out, judged: caught, paused: true};
  }
  const band = bandOf(w, id, enc), pay = owed(w, id, enc);
  if (!band.length || !pay) { if (['continue', 'ignore', 'listen'].includes(choice)) return go(); throw Error('They have already gone on their way'); }
  if (fighting(w, id, enc)) throw Error('You are in the middle of a fight');
  if (choice === 'pay') { const taken = rob(w, id, enc, pay, band.map(x => x.id)); record(w, id, enc, 'paid', taken); return go({taken}); }
  if (choice === 'flee') {
    if (enc.fled) throw Error('They have already caught you once');
    if (draw(secret, id, w.day, 'road-flee:' + enc.contact) < chanceToFlee(w, id)) { record(w, id, enc, 'escaped', 0); return go({escaped: true}); }
    enc.fled = true; enc.demand *= 2; return {...out, escaped: false, demand: owed(w, id, enc), paused: true};
  }
  throw Error('Robbers bar the road: pay them, fight, or try to get away');
}

// Called once by personal-combat.js when a fight with robbers has ended. The engine has already wounded whoever went down.
export function settleRobbery(w, id, bout) {
  const enc = w.exploration.encounters[id], e = bout.encounter; if (!enc?.hostile || over(enc) || e.status === 'active') return enc?.outcome ?? null;
  const me = e.fighters.find(f => f.id === id), won = e.winnerSide === 0, lost = e.winnerSide === 1, robbers = e.fighters.filter(f => f.side === 1), r = w.regions[enc.region];
  for (const f of e.fighters) {
    const a = w.actors[f.id]; if (!a?.alive) continue; wear(a);
    const hurt = Math.floor(((bout.from?.[f.id] ?? f.hp) - f.hp) / 3); if (f.status !== 'down' && hurt > 0) injure(w, f.id, 'road fight', Math.min(30, hurt)); // blows taken standing
  }
  for (const f of e.fighters) if (f.side === 0 && f.id !== id) {
    if (f.status === 'down') affect(w, id, f.id, BONDS.harmed, 'was struck down beside you on the road');
    else if (won && f.status === 'fighting') affect(w, id, f.id, BONDS.success, 'fought beside you on the road');
  }
  const standing = robbers.filter(f => f.status === 'fighting').map(f => f.id);
  const taken = lost ? rob(w, id, enc, enc.demand * (me.status === 'retreated' ? 1 : 2), standing) : 0; // beaten or yielding costs double; breaking away, what you drop
  const caught = won ? robbers.filter(f => ['down', 'surrendered'].includes(f.status)).map(f => f.id) : [];
  for (const f of robbers) { adjustTrust(w, f.id, id, -10); if (won) rest(w, f.id, HOSTILE.layLow); }
  if (won) strengthen(r, -robbers.length);
  enc.outcome = {result: won ? 'won' : lost ? 'lost' : 'draw', taken, caught}; record(w, id, enc, 'fight ' + enc.outcome.result, taken);
  return enc.outcome;
}

// Weekly: outlaws gather where people are hungry, angry or destitute, and never past what the country's state explains.
export function hostileRoadsTick(w) {
  if (!enabled || w.day % 7) return;
  const poor = {}; for (const x of Object.values(w.actors)) if (isAutonomousNpc(x) && x.alive && x.age >= 18 && (x.gold ?? 0) < HOSTILE.destitute) poor[x.regionId] = (poor[x.regionId] ?? 0) + 1;
  for (const r of Object.values(w.regions)) {
    const height = Math.min(HOSTILE.height, HOSTILE.calm + 2 * (poor[r.id] ?? 0) + Math.floor((r.unrest ?? 0) / 2) + (r.foodSupply < r.foodDemand ? 20 : 0));
    if ((r.banditStrength ?? 0) < height) strengthen(r, 1);
  }
}
