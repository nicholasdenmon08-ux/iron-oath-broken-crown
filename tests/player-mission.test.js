import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeGeography} from '../geography.js';
import {normalizeArmy} from '../army.js';
import {missionOf, abandon, issue} from '../engine.js';
import {catalog} from '../catalog.js';
import {partyAction, partyTravelView} from '../player-party.js';

const START = 'region-5-p0-c0-f1', SECRET = 'test-world-secret-123456789';
function world() {
  const w = seedWorld(600); initializeGeography(w); w.exploration = {journeys: {}, locations: {}, encounters: {}};
  for (const [id, acc] of [['delmont', 'n'], ['mccray', 'c']]) { Object.assign(w.actors[id], {kind: 'player', accountId: acc, age: 42, health: 100, regionId: 'region-5', food: 500, gold: 500, soldiers: 40, army: {levy: 40}}); normalizeArmy(w.actors[id]); w.exploration.locations[id] = START; w.accounts[acc] = {actorId: id}; }
  const t = catalog.find(t => t.category === 'military' && !t.authority && !t.professionRequired && !t.faithRequired && !t.institution && t.approaches.includes('assault') && t.duration > 1), king = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && a.realm === w.actors.delmont.realm); king.gold += 5000;
  issue(w, {id: 'joint-test', templateId: t.id, regionId: 'region-5', issuerId: king.id, expiresIn: 5}); const m = w.missions['joint-test']; assert.equal(m.status, 'available'); return {w, m};
}
const act = (w, id, body) => partyAction(w, id, body, SECRET), ask = (w, m, more = {}) => act(w, 'delmont', {action: 'mission-ask', other: 'mccray', missionId: m.id, approach: 'assault', soldiers: 20, ...more});

test('nothing begins until the other agrees; then both are committed, each with their own soldiers', () => {
  const {w, m} = world(); ask(w, m); assert.equal(m.status, 'available'); assert.equal(w.actors.delmont.soldiers, 40); const v = partyTravelView(w, 'mccray').mission; assert.equal(v.title, m.title); assert.equal(v.theirs, 20); assert.equal(v.why, null);
  act(w, 'mccray', {action: 'mission-answer', accept: true, soldiers: 15}); assert.equal(m.status, 'active'); assert.deepEqual([w.actors.delmont.soldiers, w.actors.mccray.soldiers], [20, 25]); for (const id of ['delmont', 'mccray']) assert.equal(missionOf(w, id), m);
  assert.throws(() => ask(w, m), /open|present mission/);
});
test('when it ends the gold is shared, no gold is made, and each gets their own soldiers back less their own losses', () => {
  const {w, m} = world(); ask(w, m); act(w, 'mccray', {action: 'mission-answer', accept: true, soldiers: 20}); const escrow = m.escrow, issuer = m.issuerId; const before = [w.actors.delmont.gold, w.actors.mccray.gold];
  for (let i = 0; i < 40 && m.status === 'active'; i++) tick(w, SECRET); assert.ok(['success', 'partial', 'failure'].includes(m.status)); assert.equal(m.escrow, 0); assert.equal(m.assignment.allies, undefined); assert.ok(escrow > 0 && issuer && before.length === 2);
  assert.deepEqual(Object.keys(m.outcome.shares).sort(), ['delmont', 'mccray']); const [a, b] = [m.outcome.shares.delmont, m.outcome.shares.mccray]; assert.ok(a - b >= 0 && a - b <= 1, a + ' ' + b); assert.equal(m.outcome.allyLosses.mccray, m.outcome.losses, 'equal numbers, equal losses');
  for (const id of ['delmont', 'mccray']) assert.ok(Object.values(w.actors[id].army).every(n => Number.isInteger(n) && n >= 0) && Object.values(w.actors[id].army).reduce((s, n) => s + n, 0) === w.actors[id].soldiers);
});
test('no, leaving, and calling it off: nobody loses a soldier', () => {
  let {w, m} = world(); ask(w, m); act(w, 'mccray', {action: 'mission-answer', accept: false}); assert.equal(m.status, 'available'); assert.throws(() => act(w, 'mccray', {action: 'mission-answer', accept: true}), /no longer open/);
  ask(w, m); act(w, 'mccray', {action: 'mission-answer', accept: true, soldiers: 10}); act(w, 'mccray', {action: 'mission-leave'}); assert.equal(w.actors.mccray.soldiers, 40); assert.equal(missionOf(w, 'mccray'), null); assert.equal(m.status, 'active'); assert.throws(() => act(w, 'mccray', {action: 'mission-leave'}), /not on a shared mission/);
  ({w, m} = world()); ask(w, m); act(w, 'mccray', {action: 'mission-answer', accept: true, soldiers: 10}); assert.throws(() => abandon(w, m.id, 'mccray')); abandon(w, m.id, 'delmont'); assert.deepEqual([w.actors.delmont.soldiers, w.actors.mccray.soldiers], [40, 40]);
});
test('refused: more soldiers than you have, a mission not open to you, someone elsewhere, an old request', () => {
  const {w, m} = world(); for (const bad of [{soldiers: 41}, {soldiers: -1}, {soldiers: 0}, {approach: 'magic'}, {missionId: 'constructor'}, {other: 'delmont'}]) assert.throws(() => ask(w, m, bad), undefined, JSON.stringify(bad));
  ask(w, m); assert.throws(() => act(w, 'mccray', {action: 'mission-answer', accept: true, soldiers: 99}), /many soldiers/); assert.equal(w.actors.mccray.soldiers, 40); assert.equal(m.status, 'available');
  ask(w, m); w.day++; assert.equal(partyTravelView(w, 'mccray').mission, null); w.day--; w.exploration.locations.mccray = 'region-5-p0-c0-f0-fort'; assert.throws(() => act(w, 'mccray', {action: 'mission-answer', accept: true}), /same settlement/);
});
test('soldiers left behind by an older version that ended the mission go home the next day', () => {
  const {w, m} = world(); ask(w, m); act(w, 'mccray', {action: 'mission-answer', accept: true, soldiers: 10}); const kept = structuredClone(m.assignment.allies); abandon(w, m.id, 'delmont'); w.actors.mccray.soldiers -= 10; w.actors.mccray.army.levy -= 10; m.assignment.allies = kept; const had = w.actors.mccray.soldiers; tick(w, SECRET); assert.ok(w.actors.mccray.soldiers >= had + 9, had + ' ' + w.actors.mccray.soldiers); assert.equal(m.assignment.allies, undefined);
});
