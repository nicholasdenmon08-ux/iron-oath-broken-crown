// Lane #11: the playable siege slice. A deterministic, isolated siege fixture under the CURRENT round-2 rules,
// driven only through the authoritative command path (tacticalAction, as POST /tactical does): select the ram,
// march it to the gate, ram (gate health falls), a second order (ladders), the actual outcome, the strategic
// return. Also: invalid orders are refused without any change, the Right of Absence holds in a storm, every man
// is conserved, a mid-battle save round-trips, display names are read-time only, and the client helpers are
// truthful (never more figures than men, no crosses on banners except Halvar's).
import test from 'node:test'; import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {declareWar} from '../strategy.js';
import {startSiege} from '../layers.js';
import {storm, tacticalAction, tacticalOverview, settle} from '../tactical/encounter.js';
import {aiDeployment, reachable, report, WALL_X} from '../tactical/engine.js';
import {displayName, isRegistryName} from '../npc-identity.js';
import {recordPresence} from '../absence.js';
import {figureCount, bannerArms, siegeProgress, orderOutcomes, actionFrame, MAX_FIGURES} from '../tactical-ui.js';

const SECRET = 'lane11-siege-secret-0001';
const soldiersOf = w => Object.values(w.actors).reduce((n, x) => n + (x.soldiers ?? 0), 0) + Object.values(w.warLedger?.garrisons ?? {}).reduce((n, g) => n + Object.values(g.units).reduce((s, v) => s + v, 0), 0);
const prisonersOf = w => Object.values(w.warLedger?.prisoners ?? {}).reduce((n, p) => n + Object.values(p.units).reduce((s, v) => s + v, 0), 0);

// The fixture: npc-0-0 besieges region-1 with engineers (so: a ram and ladders); npc-1-0 keeps the garrison.
export function siegeFixture({castellanPlayer = false} = {}) {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
  a.age = 30; b.age = 34; a.gold = 3000; b.gold = 3000; a.food = 100; b.food = 100;
  recruit(w, a.id, 'sword', 40); recruit(w, a.id, 'archer', 20); recruit(w, a.id, 'engineer', 16); recruit(w, a.id, 'spear', 30);
  declareWar(w, 'region-0', 'region-1');
  a.regionId = 'region-1'; b.regionId = 'region-1'; b.soldiers = 0; b.army = {};
  const post = Object.values(w.geography.places).filter(p => p.region === 'region-1' && p.type === 'fortress').sort((x, y) => x.id.localeCompare(y.id))[0];
  (w.warLedger ??= {}).garrisons ??= {}; w.warLedger.garrisons[post.id] = {owner: b.id, units: {spear: 24, archer: 18, levy: 14}}; w.warLedger.captives ??= {};
  w.regions['region-1'].fortification = 50; startSiege(w, a.id, 'region-1', 'standard'); w.sieges['region-1'].progress = 22;
  if (castellanPlayer) { w.accounts['acct-castellan'] = {id: 'acct-castellan', ageBand: 'adult', actorId: b.id, blocked: [], membership: 'free'}; recordPresence(w, 'acct-castellan', Date.UTC(2020, 0, 1)); }
  return {w, a, b, post};
}
const view = (w, id) => tacticalOverview(w, id).battle;
const ramOf = v => v.units.filter(u => u.side === v.side && u.type === 'engineer').sort((x, y) => y.count - x.count)[0];
// One step toward a goal cell, chosen from the server's own reach list (never a cell already taken by an order).
function stepTo(u, goal, taken = []) {
  const free = u.reach.filter(([x, y]) => !taken.some(t => t.x === x && t.y === y));
  const best = [...free].sort((p, q) => (Math.abs(p[0] - goal.x) + Math.abs(p[1] - goal.y)) - (Math.abs(q[0] - goal.x) + Math.abs(q[1] - goal.y)) || p[1] - q[1])[0];
  return best ? {unit: u.id, kind: 'move', x: best[0], y: best[1]} : null;
}
const stepToGate = v => stepTo(ramOf(v), {x: v.siege.gate.x - 1, y: v.siege.gate.y});
const swordsOf = v => v.units.find(u => u.side === v.side && u.type === 'infantry' && !u.routed && u.count > 0 && !u.offField);
// The march: the ram makes for the gate, the swordsmen for the foot of the wall beside it (ladder distance).
export function marchOrders(v) {
  const os = [stepToGate(v)], s = swordsOf(v);
  if (s && !s.reach?.some(([x, y]) => ['wall', 'tower'].includes(v.terrain[y * v.width + x]))) { const o = stepTo(s, {x: v.siege.gate.x - 1, y: v.siege.gate.y - 2}, os); if (o) os.push(o); }
  return os;
}
// The whole slice through the command path; returns what a player would have seen at each step.
export function playSlice(w, a) {
  const rec = storm(w, a.id, SECRET), steps = [];
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  let v = view(w, a.id), n = 0;
  steps.push({k: 'select', ram: ramOf(v).id, gate: v.siege.gate.hp});
  while (!ramOf(v).assault && n++ < 12 && v.status === 'active') { tacticalAction(w, a.id, {action: 'orders', orders: marchOrders(v), turn: v.turn}, SECRET); v = view(w, a.id) ?? v; }
  assert.ok(ramOf(v).assault, 'the ram reached the gate through ordinary move orders');
  const before = v, ram = {unit: ramOf(v).id, kind: 'assault'};
  tacticalAction(w, a.id, {action: 'orders', orders: [ram, ...marchOrders(v).filter(o => o.unit !== ram.unit)], turn: v.turn}, SECRET); v = view(w, a.id);
  steps.push({k: 'ram', turn: before.turn, gateBefore: before.siege.gate.hp, gateAfter: v.siege.gate.hp, events: v.log.at(-1).events});
  // Second order: foot with ladders onto a stretch of wall they can reach, else ram again.
  const foot = v.units.find(u => u.side === v.side && ['infantry', 'spearmen'].includes(u.type) && u.reach?.some(([x, y]) => ['wall', 'tower'].includes(v.terrain[y * v.width + x])));
  const second = foot ? (([x, y]) => ({unit: foot.id, kind: 'move', x, y}))(foot.reach.find(([x, y]) => ['wall', 'tower'].includes(v.terrain[y * v.width + x]))) : ramOf(v).assault ? {unit: ramOf(v).id, kind: 'assault'} : null;
  if (second && v.status === 'active') { const b2 = v; tacticalAction(w, a.id, {action: 'orders', orders: [second], turn: v.turn}, SECRET); v = view(w, a.id) ?? tacticalOverview(w, a.id).last.view; steps.push({k: 'second', order: second, outcome: orderOutcomes([second], b2, v)}); }
  // To the end: the ram keeps at the gate; everything else follows the server's standing orders.
  while (!rec.settled && n++ < 40) { const cur = view(w, a.id); const os = ramOf(cur)?.assault ? [{unit: ramOf(cur).id, kind: 'assault'}] : []; tacticalAction(w, a.id, {action: 'orders', orders: os, turn: cur.turn}, SECRET); }
  return {rec, steps};
}

test('slice: select, march the ram to the gate, ram (gate health falls), second order, actual outcome, strategic return', () => {
  const {w, a} = siegeFixture(), men = soldiersOf(w), day = w.day;
  const {rec, steps} = playSlice(w, a);
  const ram = steps.find(s => s.k === 'ram');
  assert.ok(ram.gateAfter < ram.gateBefore, 'gate health fell: ' + ram.gateBefore + ' -> ' + ram.gateAfter);
  assert.ok(ram.events.some(e => /rammed the gate/.test(e)));
  const second = steps.find(s => s.k === 'second');
  assert.equal(second?.order.kind, 'move', 'the second order is an escalade'); assert.equal(second.outcome[0].status, 'done'); assert.match(second.outcome[0].text, /ladders onto the wall/);
  assert.ok(rec.settled && ['carried', 'repulsed', 'broken off'].includes(rec.result.siege));
  const o = tacticalOverview(w, a.id);
  assert.equal(o.inBattle, false); assert.equal(o.last.view.status, 'resolved'); assert.equal(o.last.result.siege, rec.result.siege);
  if (rec.result.siege === 'carried') assert.equal(w.sieges['region-1'], undefined); else { assert.equal(o.siege.assaults, 1); assert.equal(w.sieges['region-1'].assaults, 1); }
  assert.equal(soldiersOf(w) + rec.result.sides[0].fallen + rec.result.sides[1].fallen + prisonersOf(w), men, 'every man is a survivor, fallen or a prisoner');
  for (const r of report(rec.state)) assert.equal(r.initial, r.survivors + r.fallen + r.captured);
  assert.equal(w.day, day, 'the clock did not move');
});

test('determinism: the same fixture and secret give the same battle, turn for turn', () => {
  const run = () => { const {w, a} = siegeFixture(); const {rec, steps} = playSlice(w, a); return JSON.stringify({log: rec.state.log, units: rec.state.units, gate: rec.state.siege, steps, result: rec.result.siege}); };
  assert.equal(run(), run());
});

test('invalid orders are refused by the server and change nothing', () => {
  const {w, a} = siegeFixture(), rec = storm(w, a.id, SECRET);
  assert.throws(() => tacticalAction(w, a.id, {action: 'orders', orders: []}, SECRET), /Deploy your formations first/);
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  const v = view(w, a.id), ram = ramOf(v), enemy = rec.state.units.find(u => u.side === 1), frozen = JSON.stringify(rec.state);
  const refuse = (orders, re, extra = {}) => { assert.throws(() => tacticalAction(w, a.id, {action: 'orders', orders, turn: v.turn, ...extra}, SECRET), re); assert.equal(JSON.stringify(rec.state), frozen, 'state unchanged after ' + re); };
  refuse([{unit: ram.id, kind: 'assault'}], /only foot beside an unbroken gate can assault it/);
  refuse([{unit: ram.id, kind: 'move', x: WALL_X, y: 6}], /destination unreachable/);
  refuse([{unit: enemy.id, kind: 'hold'}], /formation unavailable/);
  refuse([{unit: ram.id, kind: 'teleport'}], /unknown order/);
  refuse([{unit: ram.id, kind: 'withdraw'}], /withdraw at own edge/);
  refuse([{unit: ram.id, kind: 'hold'}, {unit: ram.id, kind: 'rest'}], /duplicate or invalid order/);
  refuse([], /stale turn/, {turn: v.turn + 3});
  const other = w.actors['npc-2-0'];
  assert.throws(() => tacticalAction(w, other.id, {action: 'orders', orders: []}, SECRET), /not in a field battle/);
  assert.equal(JSON.stringify(rec.state), frozen);
});

test('Right of Absence: an absent player keeping the walls cannot be killed by hostile action in a storm', () => {
  const {w, a, b} = siegeFixture({castellanPlayer: true}), rec = storm(w, a.id, SECRET);
  assert.equal(rec.people[b.id]?.role, 'commander', 'the absent player commands the garrison');
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  tacticalAction(w, a.id, {action: 'retreat', turn: rec.state.turn}, SECRET);
  assert.ok(rec.settled);
  // Re-settle a copy with the gravest possible single-combat loss against the absent castellan.
  const copy = {...structuredClone(rec), settled: false, archive: []}; copy.state.log.push({turn: 99, events: [], actions: [{kind: 'personal-combat', winner: a.id, loser: b.id, severity: 100, weapon: null, formation: copy.state.units.find(u => u.side === 0).id, turn: 99}]});
  w.tactical.battles[copy.id] = copy; settle(w, copy, SECRET);
  assert.equal(w.actors[b.id].alive, true, 'the absent player lives');
  assert.ok(!copy.result.fates.some(f => f.id === b.id && /slain|fell/.test(f.fate)));
});

test('save compatibility: a mid-battle save round-trips and the battle continues identically', () => {
  const {w, a} = siegeFixture(), rec = storm(w, a.id, SECRET);
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  const v = view(w, a.id); tacticalAction(w, a.id, {action: 'orders', orders: [stepToGate(v)], turn: v.turn}, SECRET);
  const saved = JSON.parse(JSON.stringify(w));
  const go = world => { const id = a.id; for (let i = 0; i < 30 && world.tactical.active[id]; i++) { const cur = view(world, id); tacticalAction(world, id, {action: 'orders', orders: [], turn: cur.turn}, SECRET); } return JSON.stringify(world.tactical.battles[rec.id].result); };
  assert.equal(go(saved), go(w));
  assert.equal(w.tactical.battles[rec.id].state.version, 4, 'battle state version unchanged');
});

test('display names: shown at read time from npc-identity, stored records untouched', () => {
  const {w, a, b} = siegeFixture(); assert.ok(isRegistryName(a.name) && isRegistryName(b.name));
  const rec = storm(w, a.id, SECRET);
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  for (let i = 0; i < 4; i++) tacticalAction(w, a.id, {action: 'orders', orders: [stepToGate(view(w, a.id))], turn: rec.state.turn}, SECRET);
  const storedBefore = JSON.stringify(rec.state), v = view(w, a.id), text = JSON.stringify({units: v.units.map(u => [u.name, u.commander?.name]), log: v.log});
  assert.equal(JSON.stringify(rec.state), storedBefore, 'reading the view stores nothing');
  assert.ok(!/inhabitant \d+|^Yamamah's /.test(text) && !text.includes(a.name), 'no registry label is shown: ' + text.slice(0, 200));
  const first = displayName(w, a).split(' ')[0];
  assert.ok(v.units.some(u => u.name.startsWith(first + "'s ")), 'formations carry the shown name');
  assert.ok(v.units.some(u => u.commander?.name === displayName(w, a)));
  assert.ok(rec.state.units.some(u => u.name.startsWith(a.name.split(' ')[0] + "'s ")), 'the stored name is unchanged');
});

test('truthful presentation helpers: figures never exceed men, banners show no cross unless Halvar\'s', () => {
  for (const n of [1, 2, 3, 5, 17, 18, 60, 108, 109, 5000]) { const f = figureCount(n); assert.ok(f <= n && f <= MAX_FIGURES && f >= 1, n + ' men -> ' + f + ' figures'); }
  assert.equal(bannerArms({division: 'cross', house: 'delmont'}).division, 'plain');
  assert.equal(bannerArms({division: 'saltire'}, 'Ser Somebody').division, 'plain');
  assert.equal(bannerArms({division: 'cross', house: 'skold'}).division, 'cross');
  assert.equal(bannerArms({division: 'cross'}, 'Halvar Skold').division, 'cross');
  assert.equal(bannerArms({division: 'per-bend', house: 'x'}).division, 'per-bend');
  const {w, a} = siegeFixture(), rec = storm(w, a.id, SECRET);
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  const v = view(w, a.id), p = siegeProgress(v), r = ramOf(v);
  assert.equal(p.gate.hp, rec.state.siege.gate.hp); assert.equal(p.ram.id, r.id); assert.equal(p.ram.distance, Math.abs(r.x - WALL_X) + Math.abs(r.y - 6)); assert.ok(p.ladders.available);
  const f = actionFrame(v); assert.ok(f.x0 <= r.x && f.x1 >= WALL_X, 'the camera frame holds the ram and the gate');
  // An order the field turned back is reported as refused, one carried out as accepted.
  const after = {...v, turn: v.turn + 1, log: [{turn: v.turn, events: [r.name + ' could not reach the gate']}]};
  assert.equal(orderOutcomes([{unit: r.id, kind: 'assault'}], v, after)[0].status, 'refused');
  const moved = {...v, units: v.units.map(u => u.id === r.id ? {...u, x: r.x + 1} : u), log: [{turn: v.turn, events: []}]};
  assert.equal(orderOutcomes([{unit: r.id, kind: 'move', x: r.x + 1, y: r.y}], v, moved)[0].status, 'done');
  assert.ok(reachable(rec.state, r.id).length > 0);
});
