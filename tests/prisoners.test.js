// Ransom and exchange of rank-and-file prisoners: gold moves only from the soldiers' lord (purse or the treasury
// they rule) to the captor, soldiers return to their own lord, and nothing is created.
import test from 'node:test'; import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {declareWar} from '../strategy.js';
import {engage, tacticalAction, tacticalOverview} from '../tactical/encounter.js';
import {ransomQuote} from '../tactical/prisoners.js';
const SECRET = 'test-secret-123456';
const gold = w => Object.values(w.actors).reduce((n, x) => n + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((n, r) => n + (r.treasury ?? 0), 0);
const men = w => Object.values(w.actors).reduce((n, x) => n + (x.soldiers ?? 0), 0) + Object.values(w.warLedger?.prisoners ?? {}).reduce((n, p) => n + Object.values(p.units).reduce((s, v) => s + v, 0), 0);
function surrendered() {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
  b.regionId = a.regionId; a.age = 30; b.age = 34; a.gold = 3000; b.gold = 3000;
  recruit(w, a.id, 'sword', 20); recruit(w, a.id, 'levy', 10); recruit(w, b.id, 'spear', 25);
  declareWar(w, 'region-0', 'region-1');
  engage(w, a.id, b.id, SECRET); tacticalAction(w, a.id, {action: 'deploy', placements: []}, SECRET); tacticalAction(w, a.id, {action: 'surrender'}, SECRET);
  delete w.warLedger.captives[a.id]; // the lord is free (ransomed separately); the soldiers are still held
  return {w, a, b, key: Object.keys(w.warLedger.prisoners)[0]};
}
test('ransom pays the captor the quoted price in real gold and returns the soldiers; gold and men conserved', () => {
  const {w, a, b, key} = surrendered(), g = gold(w), m = men(w), p = w.warLedger.prisoners[key];
  const quote = ransomQuote(p); assert.equal(quote, 20 * 17 + 10 * 5);
  assert.throws(() => tacticalAction(w, b.id, {action: 'ransom-offer', prisoners: key}, SECRET), /not your soldiers/);
  assert.throws(() => tacticalAction(w, a.id, {action: 'ransom-offer', prisoners: key, price: quote - 1}, SECRET), /refuses/);
  const before = [a.gold, b.gold];
  tacticalAction(w, a.id, {action: 'ransom-offer', prisoners: key}, SECRET);
  assert.deepEqual([a.gold, b.gold], [before[0] - quote, before[1] + quote]);
  assert.equal(a.soldiers, 30); assert.ok(!w.warLedger.prisoners[key]);
  assert.equal(gold(w), g); assert.equal(men(w), m);
});
test('no gold, no ransom; paying from a treasury needs the ruler', () => {
  const {w, a, key} = surrendered(); a.gold = 3;
  assert.throws(() => tacticalAction(w, a.id, {action: 'ransom-offer', prisoners: key}, SECRET), /insufficient/);
  assert.throws(() => tacticalAction(w, a.id, {action: 'ransom-offer', prisoners: key, from: 'treasury'}, SECRET), /ruler/);
  assert.ok(w.warLedger.prisoners[key]);
});
test('a player captor must accept; an exchange swaps both groups home', () => {
  const {w, a, b, key} = surrendered();
  w.accounts = {acct: {actorId: b.id}};
  assert.deepEqual(tacticalAction(w, a.id, {action: 'ransom-offer', prisoners: key}, SECRET), {offered: ransomQuote(w.warLedger.prisoners[key])});
  assert.ok(tacticalOverview(w, b.id).prisoners.find(p => p.key === key).offer);
  tacticalAction(w, b.id, {action: 'ransom-accept', prisoners: key}, SECRET); assert.equal(a.soldiers, 30);
  const g = gold(w); w.warLedger.prisoners = {x: {captor: a.id, from: b.id, units: {spear: 8}, day: w.day}, y: {captor: b.id, from: a.id, units: {sword: 9}, day: w.day}};
  const m = men(w); delete w.accounts;
  tacticalAction(w, a.id, {action: 'exchange-offer', prisoners: 'x', for: 'y'}, SECRET);
  assert.deepEqual(w.warLedger.prisoners, {}); assert.equal(men(w), m); assert.equal(gold(w), g);
});
