// Tactical battles in the live world: triggered by real hostile armies, fought in escrow on the real ground,
// settled into soldiers, prisoners, injuries, equipment, reputation and the chronicle, without moving the clock
// or creating gold, items or soldiers.
import test from 'node:test'; import assert from 'node:assert/strict';
import {seedWorld, recruit, tick} from '../world.js';
import {declareWar} from '../strategy.js';
import {engage, tacticalAction, tacticalOverview, tacticalTick, engageBlock, settle, autoResolve, releasePrisoners, rankOf} from '../tactical/encounter.js';
import {aiOrders, aiDeployment, report} from '../tactical/engine.js';
import {itemChronicle} from '../tactical/heirlooms.js';
const SECRET = 'test-secret-123456';
function world() {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
  b.regionId = a.regionId; a.age = 30; b.age = 34; a.gold = 2000; b.gold = 2000;
  recruit(w, a.id, 'sword', 30); recruit(w, a.id, 'archer', 20); recruit(w, a.id, 'heavyCavalry', 10); recruit(w, a.id, 'levy', 25);
  recruit(w, b.id, 'spear', 40); recruit(w, b.id, 'archer', 15); recruit(w, b.id, 'levy', 30);
  a.items = {'blade-1': {id: 'blade-1', type: 'arming_sword', durability: 100, quality: 60, rarity: 'common', history: [{owner: 'smith', event: 'crafted', day: 1}, {owner: a.id, event: 'inherited', day: 2}]}, 'helm-1': {id: 'helm-1', type: 'nasal_helm', durability: 100, history: [{owner: a.id, event: 'bought', day: 1}]}};
  a.equipment = {main: 'blade-1', head: 'helm-1'};
  return {w, a, b};
}
const soldiersOf = w => Object.values(w.actors).reduce((n, x) => n + (x.soldiers ?? 0), 0);
const goldOf = w => Object.values(w.actors).reduce((n, x) => n + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((n, r) => n + (r.treasury ?? 0), 0);
const itemsOf = w => Object.values(w.actors).reduce((n, x) => n + Object.keys(x.items ?? {}).length, 0);
const prisonersOf = w => Object.values(w.warLedger?.prisoners ?? {}).reduce((n, p) => n + Object.values(p.units).reduce((s, v) => s + v, 0), 0);
function fight(w, id) {
  const rec = Object.values(w.tactical.battles).find(r => !r.settled);
  tacticalAction(w, id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  let guard = 0; while (!rec.settled && guard++ < 40) tacticalAction(w, id, {action: 'orders', orders: aiOrders(rec.state, 0), turn: rec.state.turn}, SECRET);
  return rec;
}

test('engagement needs real hostile armies in the same kingdom, at war, adult commanders', () => {
  const {w, a, b} = world();
  assert.match(engageBlock(w, a.id, b.id), /No declared war/);
  declareWar(w, 'region-0', 'region-1');
  assert.equal(engageBlock(w, a.id, b.id), null);
  const c = w.actors['npc-1-1']; c.regionId = a.regionId; c.age = 15; c.soldiers = 5; c.army = {levy: 5};
  assert.ok(engageBlock(w, a.id, c.id)); assert.throws(() => engage(w, a.id, c.id, SECRET));
  b.regionId = 'region-1'; assert.match(engageBlock(w, a.id, b.id), /not in this kingdom/);
});

test('a complete battle conserves every soldier, creates no gold or items, and never moves the clock', () => {
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const day = w.day, gold = goldOf(w), items = itemsOf(w), before = soldiersOf(w), aBefore = a.soldiers, bBefore = b.soldiers;
  const rec = engage(w, a.id, b.id, SECRET);
  assert.equal(a.soldiers, 0); assert.equal(b.soldiers, 0); assert.equal(soldiersOf(w), before - aBefore - bBefore); // escrow, not copies
  assert.throws(() => tacticalAction(w, a.id, {action: 'orders', orders: []}, SECRET), /Deploy/);
  assert.throws(() => tacticalAction(w, b.id, {action: 'deploy', placements: []}, SECRET), /commander who gave battle/);
  assert.throws(() => engage(w, a.id, b.id, SECRET), /Already in the field/);
  fight(w, a.id);
  assert.ok(rec.settled); assert.equal(w.day, day);
  const r = rec.result, dead = r.people.reduce((n, p) => n + p.dead, 0), wounded = r.people.reduce((n, p) => n + p.wounded, 0);
  assert.equal(soldiersOf(w) + dead + wounded + prisonersOf(w), before, 'soldiers before = survivors + dead + wounded sent home + captured');
  for (const p of r.people) assert.equal(p.initial, p.survivors + p.dead + p.wounded + p.captured);
  for (const x of report(rec.state)) assert.equal(x.initial, x.survivors + x.fallen + x.captured);
  assert.equal(goldOf(w), gold); assert.equal(itemsOf(w), items);
  for (const x of [a, b]) assert.equal(Object.values(x.army).reduce((s, n) => s + n, 0), x.soldiers);
  assert.ok(w.chronicles.events.some(e => e.type === 'battle' && e.battle === rec.id));
  assert.ok(w.strategyJournal.some(j => j.tactical === rec.id));
  assert.equal(itemChronicle(a.items['blade-1']).battles.length, 1);
  assert.ok(!w.tactical.active[a.id] && !w.tactical.active[b.id]);
  assert.equal(settle(w, rec, SECRET), rec.result, 'idempotent');
  assert.ok(tacticalOverview(w, a.id).recent.some(h => h.id === rec.id));
});

test('surrender: the side is taken prisoner into warLedger, the commander captive, a truce follows; the captor may release', () => {
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const total = soldiersOf(w);
  const rec = engage(w, a.id, b.id, SECRET);
  tacticalAction(w, a.id, {action: 'deploy', placements: []}, SECRET);
  tacticalAction(w, a.id, {action: 'surrender'}, SECRET);
  assert.equal(rec.result.outcome, 'surrender'); assert.equal(rec.result.winner, b.id);
  const key = rec.id + ':' + a.id; assert.equal(Object.values(w.warLedger.prisoners[key].units).reduce((s, n) => s + n, 0), 85);
  assert.equal(w.warLedger.captives[a.id].captor, b.id);
  assert.equal(w.actors[b.id].items['blade-1'].history.at(-1).event, 'captured'); assert.ok(!a.items['blade-1']);
  assert.ok(w.battleCommand.truces[[a.id, b.id].sort().join(':')] >= w.day + 30);
  assert.equal(soldiersOf(w) + prisonersOf(w), total);
  assert.throws(() => releasePrisoners(w, a.id, key));
  releasePrisoners(w, b.id, key); assert.equal(soldiersOf(w), total);
});

test('reinforcements come only from real nearby allied forces, and their men are conserved too', () => {
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const v = w.actors['npc-0-1']; v.age = 28; v.regionId = a.regionId; v.gold = 500; recruit(w, v.id, 'lightCavalry', 12);
  (w.fealty ??= {})[v.id] = {lord: a.id, loyalty: 60};
  const stranger = w.actors['npc-0-2']; stranger.age = 40; stranger.gold = 500; recruit(w, stranger.id, 'levy', 9);
  const total = soldiersOf(w);
  const rec = engage(w, a.id, b.id, SECRET);
  assert.equal(v.soldiers, 0); assert.equal(stranger.soldiers, 9);
  const col = rec.state.units.find(u => u.owner === v.id); assert.ok(col.arrives >= 2 && col.offField);
  fight(w, a.id);
  const dead = rec.result.people.reduce((n, p) => n + p.dead + p.wounded, 0);
  assert.equal(soldiersOf(w) + dead + prisonersOf(w), total);
});

test('minors never fight: underage officers are not attached', () => {
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const kid = w.actors['npc-0-3']; kid.age = 14; kid.regionId = a.regionId;
  const adultOfficer = w.actors['npc-0-4']; adultOfficer.age = 33; adultOfficer.regionId = a.regionId;
  w.battleCommand = {plans: {}, offers: {}, officers: {[kid.id]: {lord: a.id, officer: kid.id, status: 'active'}, [adultOfficer.id]: {lord: a.id, officer: adultOfficer.id, status: 'active'}}};
  const rec = engage(w, a.id, b.id, SECRET);
  const named = rec.state.units.flatMap(u => [u.commander?.id, u.officer?.id]).filter(Boolean);
  assert.ok(!named.includes(kid.id)); assert.ok(named.includes(adultOfficer.id));
});

test('an unfinished battle is settled by standing orders at the turn of the natural day', () => {
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const rec = engage(w, a.id, b.id, SECRET);
  tacticalTick(w, SECRET); assert.ok(!rec.settled, 'same day: untouched');
  w.day += 1; tick(w, SECRET);
  assert.ok(rec.settled); assert.ok(a.soldiers + b.soldiers > 0);
});

test('heroic distinctions are earned from recorded deeds only and recorded once per battle', () => {
  assert.equal(rankOf(0), 'unproven'); assert.equal(rankOf(2), 'distinguished'); assert.equal(rankOf(10), 'heroic'); assert.equal(rankOf(20), 'legendary');
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const rec = engage(w, a.id, b.id, SECRET);
  rec.state.status = 'resolved'; rec.state.winner = 0; rec.state.outcome = 'field';
  rec.state.log.push({turn: 3, events: [], actions: [{kind: 'heroic-rally', commander: a.id, target: 'x'}, {kind: 'heroic-rally', commander: a.id, target: 'x'}]});
  settle(w, rec, SECRET);
  assert.equal(a.military.heroicDeeds, 1); assert.equal(a.military.deeds.length, 1);
});

test('overview: enemies with reasons, approximate strength only, and the battle seen from the player side', () => {
  const {w, a, b} = world(); declareWar(w, 'region-0', 'region-1');
  const o = tacticalOverview(w, a.id); const e = o.enemies.find(x => x.id === b.id);
  assert.ok(e && e.why === null && /about/.test(e.strength));
  engage(w, a.id, b.id, SECRET);
  const v = tacticalOverview(w, a.id).battle; assert.equal(v.side, 0); assert.ok(!('seed' in v)); assert.equal(v.status, 'deployment');
  assert.ok(v.units.some(u => u.commander?.id === a.id && u.commander.weapon === "Arming sword"));
});
