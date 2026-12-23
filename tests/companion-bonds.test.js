// What serving a lord does to the bond with them: earned, bounded, and never paid twice for the same errand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {issue, advance} from '../engine.js';
import {catalog} from '../catalog.js';
import {explorationMap, explorationTick, configureRoadEncounters} from '../exploration.js';
import {armyAction} from '../army-movement.js';
import {retinueTick, retinueView, configureRetinue, willing} from '../retinue.js';
import {planRoute} from '../travel-network.js';
import {recordPresence} from '../absence.js';
import {BONDS, configureBonds, missionOutcome, bondView, affect} from '../companion-bonds.js';

const SECRET = 'x'.repeat(32), NOW = 1_900_000_000_000, HOME = 'region-5-p0-c0-f0-fort';
const T = catalog.find(t => t.category === 'exploration' && !t.authority && !t.institution && !t.faithRequired && !t.professionRequired && t.reward.gold >= 40);
function setup(n = 4) {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const people = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && x.realm === w.regions['region-5'].realm && !Object.values(w.regions).some(r => r.owner === x.id) && !Object.values(w.geography.places).some(p => p.commander === x.id || p.governor === x.id));
  const a = people[0], officers = people.slice(-n), ids = officers.map(o => o.id);
  Object.assign(a, {kind: 'player', accountId: 'acct', soldiers: 0, army: {}, food: 900, gold: 900, health: 100, rank: 3}); (w.accounts ??= {}).acct = {id: 'acct', actorId: a.id};
  explorationMap(w, a.id); w.exploration.locations[a.id] = HOME;
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  w.battleCommand = {plans: {}, offers: {}, officers: {}}; w.fealty ??= {};
  officers.forEach((o, i) => { Object.assign(o, {health: 95, soldiers: 0, gold: 500, food: 500, rank: 3, skill: 100, ambition: 'knowledge', items: {s: {id: 's', type: 'arming_sword', durability: 80 - i}}, equipment: {main: 's'}});
    w.battleCommand.officers[o.id] = {officer: o.id, lord: a.id, status: 'active', day: w.day}; w.fealty[o.id] = {lord: a.id, loyalty: 90, grievances: 0}; w.exploration.locations[o.id] = HOME; });
  const towns = Object.values(w.geography.places).filter(p => p.region === 'region-5' && ['city', 'village'].includes(p.type)).map(p => ({id: p.id, r: planRoute(w, HOME, p.id)})).filter(x => x.r && x.id !== HOME).sort((p, q) => p.r.days - q.r.days || (p.id < q.id ? -1 : 1));
  const far = Object.values(w.geography.places).filter(p => p.region === 'region-0' && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1).find(p => planRoute(w, HOME, p.id)?.days >= 4).id;
  recordPresence(w, 'acct', NOW);
  return {w, a, id: a.id, ids, far, inland: towns.filter(t => t.r.via.length > 3).at(-1).id, near: towns.find(t => t.r.days >= 2)?.id ?? towns.at(-1).id};
}
const mission = (w, k = 'm1', t = {}) => { const issuer = w.actors['crown-5'] ?? w.actors[w.regions['region-5'].owner]; issuer.gold += 5000; const m = issue(w, {id: k, templateId: T.id, regionId: 'region-5', issuerId: issuer.id, expiresIn: 60}); Object.assign(m, {difficulty: 0}, t); return m; };
const order = (w, id, b) => armyAction(w, id, {...b, do: b.action, action: 'retinue'}, {secret: SECRET});
const day = w => { advance(w, w.day + 1, SECRET); explorationTick(w, SECRET); retinueTick(w, SECRET); };
const reload = x => { x.w = JSON.parse(JSON.stringify(x.w)); x.a = x.w.actors[x.id]; };
const gold = w => Object.values(w.actors).reduce((s, x) => s + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((s, r) => s + (r.treasury ?? 0), 0) + Object.values(w.missions).reduce((s, m) => s + (m.escrow ?? 0), 0);
test.beforeEach(() => { configureRoadEncounters({}); configureRetinue(); configureBonds(); });
const loyal = (s, x) => s.w.fealty[x].loyalty;
function sendAndMeet(s, x, k, t = {}) { const m = mission(s.w, k, t); order(s.w, s.id, {action: 'dispatch', officer: x, mission: m.id}); for (let i = 0; i < 60 && s.w.retinue.away[x]; i++) day(s.w); return s.w.missions[k]; }

test('a mission done well and settled in person strengthens loyalty, survives a reload, and changes nothing before they meet', () => {
  const s = setup(), x = s.ids[0]; s.w.fealty[x].loyalty = 70; s.w.actors[x].trust = {}; const m = mission(s.w); order(s.w, s.id, {action: 'dispatch', officer: x, mission: m.id});
  while (s.w.missions.m1.status === 'active') { assert.equal(loyal(s, x), 70); day(s.w); } for (let i = 0; i < 20 && s.w.retinue.away[x]; i++) day(s.w);
  const won = {success: 3, partial: 1}[s.w.missions.m1.status]; assert.ok(won, s.w.missions.m1.status); assert.equal(loyal(s, x), 70 + won + 1 + (won === 3 ? 2 : 0)); reload(s); const r = retinueView(s.w, s.id).people.find(p => p.id === x).record; assert.equal(r.missions, 1); assert.equal(r.led, 1); assert.match(r.recent[0].why, /share/);
  assert.equal(s.w.actors[x].trust[s.id], undefined, 'an officer’s loyalty and their trust stay separate');
});
test('repeating the same errand soon earns nothing, and no month can move a bond beyond its bounds', () => {
  const s = setup(), x = s.ids[0], f = s.w.fealty[x], a = s.w.actors[x]; f.loyalty = 40; const m = {templateId: 't', title: 'Errand', category: 'commerce', difficulty: 10}; a.ambition = 'knowledge';
  assert.deepEqual([1, 2, 3, 4].map(() => missionOutcome(s.w, s.id, x, m, 'success')), [3, 1, 0, 0]); for (let i = 0; i < 9; i++) missionOutcome(s.w, s.id, x, {...m, templateId: 'n' + i}, 'success', {led: true}); assert.equal(f.loyalty, 40 + BONDS.gain);
  for (let i = 0; i < 20; i++) affect(s.w, s.id, x, -4, 'test'); assert.equal(f.loyalty, 46 - BONDS.loss); s.w.day += 28; assert.equal(missionOutcome(s.w, s.id, x, m, 'success'), 3, 'a new month'); f.loyalty = 89; assert.equal(missionOutcome(s.w, s.id, x, {...m, templateId: 'z'}, 'success'), 1, 'errands alone never make devotion complete');
  assert.throws(() => configureBonds({nonsense: 1})); configureBonds({success: 1}); s.w.day += 28; f.loyalty = 50; assert.equal(missionOutcome(s.w, s.id, x, m, 'success'), 1);
});
test('unsuitable work, harm and broken promises cost loyalty', () => {
  const s = setup(), [x, y] = s.ids; const hard = {templateId: 'h', title: 'Storm', category: 'commerce', difficulty: 80}; assert.equal(missionOutcome(s.w, s.id, x, hard, 'failure'), BONDS.unsuited); assert.equal(missionOutcome(s.w, s.id, y, {...hard, category: 'exploration'}, 'failure'), BONDS.failure);
  s.w.actors[y].health = 30; assert.equal(missionOutcome(s.w, s.id, y, {...hard, templateId: 'k'}, 'failure'), BONDS.unsuited + BONDS.harmed); s.w.actors[y].health = 95; const m = mission(s.w), was = loyal(s, x);
  order(s.w, s.id, {action: 'invite', mission: m.id, companions: [x]}); order(s.w, s.id, {action: 'begin', mission: m.id, companions: [x]}); order(s.w, s.id, {action: 'call-off', mission: m.id}); assert.equal(loyal(s, x), was + BONDS.brokenPromise);
});
test('forgotten people resent it, but never while the lord is on the road or away under the Right of Absence', () => {
  const run = change => { const s = setup(), x = s.ids[0]; order(s.w, s.id, {action: 'order', order: 'wait', officers: [x], commander: x}); s.w.exploration.locations[s.id] = s.near; change?.(s); for (let i = 0; i < 25; i++) { s.w.day++; retinueTick(s.w, SECRET); } return loyal(s, x); };
  assert.equal(run(s => recordPresence(s.w, 'acct', Date.now())), 90 + BONDS.forsaken); assert.equal(run(s => { s.w.exploration.journeys[s.id] = {destination: s.far, due: 9999}; recordPresence(s.w, 'acct', Date.now()); }), 90); assert.equal(run(s => { recordPresence(s.w, 'acct', Date.now() - 30 * 86400000); }), 90, 'an absent player is not blamed');
});
test('loyalty changes what people agree to, and nobody is ever forced', () => {
  const s = setup(), x = s.ids[0], m = mission(s.w, 'm1', {difficulty: 40, category: 'commerce'}); s.w.fealty[x].loyalty = 90; assert.equal(willing(s.w, s.id, x, m, 'leader', SECRET).yes, true); for (let k = 0; k < 6; k++) { for (let i = 0; i < 4; i++) affect(s.w, s.id, x, -4, 'neglect'); s.w.day += 28; } assert.ok(loyal(s, x) <= 30); assert.equal(willing(s.w, s.id, x, m, 'leader', SECRET).yes, false);
});
test('a ransom paid by the lord frees a captive officer, moves real gold once, and is remembered', () => {
  const s = setup(), x = s.ids[0], m = mission(s.w), captor = s.w.actors['npc-5-20']; order(s.w, s.id, {action: 'dispatch', officer: x, mission: m.id}); s.w.warLedger ??= {}; (s.w.warLedger.captives ??= {})[x] = {captor: captor.id, units: {}, ransom: 40, day: s.w.day}; s.w.fealty[x].loyalty = 60; day(s.w);
  assert.throws(() => order(s.w, s.id, {action: 'ransom', officer: x}), /Nobody has asked/); assert.equal(retinueView(s.w, s.id).away[0].ransom, null); day(s.w); day(s.w); assert.equal(retinueView(s.w, s.id).away[0].ransom, 40); const g = gold(s.w), had = s.a.gold; order(s.w, s.id, {action: 'ransom', officer: x});
  assert.equal(s.a.gold, had - 40); assert.equal(gold(s.w), g); assert.equal(loyal(s, x), 70); assert.throws(() => order(s.w, s.id, {action: 'ransom', officer: x})); for (let i = 0; i < 40 && s.w.retinue.away[x]; i++) day(s.w); assert.equal(s.w.retinue.away[x], undefined, 'and they come home'); assert.equal(bondView(s.w, s.id, x).failed, 1);
});
