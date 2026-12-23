import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeGeography} from '../geography.js';
import {askTravel, answerTravel, partyTravelView, roadCompanion, withdrawTravel} from '../player-party.js';
import {whereabouts} from '../settlement-view.js';
import {cancelJourney} from '../exploration.js';

const CASTLE = 'region-5-p0-c0-f0-fort', START = 'region-5-p0-c0-f1', SECRET = 'test-world-secret-123456789';
function world() {
  const w = seedWorld(600); initializeGeography(w); w.exploration = {journeys: {}, locations: {}, encounters: {}};
  for (const [id, acc] of [['delmont', 'n'], ['mccray', 'c']]) { Object.assign(w.actors[id], {kind: 'player', accountId: acc, age: 42, regionId: 'region-5', food: 500, gold: 50, soldiers: 0, army: {}}); w.exploration.locations[id] = START; w.accounts[acc] = {id: acc, actorId: id, blocked: []}; }
  return w;
}
const ask = w => askTravel(w, 'delmont', {other: 'mccray', destination: CASTLE});

test('nobody moves until the other agrees; then both set out, each pays, and both arrive the same day', () => {
  const w = world(); assert.deepEqual(partyTravelView(w, 'delmont').people.map(p => p.id), ['mccray']);
  ask(w); assert.deepEqual(w.exploration.journeys, {}); const inv = partyTravelView(w, 'mccray').invite; assert.equal(inv.to, 'Castle Delmont'); assert.equal(inv.why, null);
  const r = answerTravel(w, 'mccray', {accept: true}); assert.ok(r.days >= 1);
  for (const id of ['delmont', 'mccray']) assert.equal(w.actors[id].food, 500 - inv.food); assert.equal(roadCompanion(w, 'delmont'), 'mccray'); assert.equal(partyTravelView(w, 'mccray').with, 'Lord Delmont');
  for (let i = 0; i < r.days; i++) tick(w, SECRET);
  for (const id of ['delmont', 'mccray']) assert.equal(whereabouts(w, id).place?.id, CASTLE, id);
});
test('no, or taking it back, moves nobody', () => {
  const w = world(); ask(w); answerTravel(w, 'mccray', {accept: false}); assert.deepEqual(w.exploration.journeys, {}); assert.throws(() => answerTravel(w, 'mccray', {accept: true}), /no longer open/);
  ask(w); withdrawTravel(w, 'delmont'); assert.throws(() => answerTravel(w, 'mccray', {accept: true}), /no longer open/);
});
test('an unanswered request lapses at the next day: an absent player is never taken along', () => { const w = world(); ask(w); tick(w, SECRET); assert.equal(partyTravelView(w, 'mccray').invite, null); assert.throws(() => answerTravel(w, 'mccray', {accept: true}), /no longer open/); assert.equal(w.exploration.journeys.mccray, undefined); });
test('either may turn back alone', () => { const w = world(); ask(w); answerTravel(w, 'mccray', {accept: true}); cancelJourney(w, "mccray"); assert.equal(roadCompanion(w, 'delmont'), null); assert.ok(w.exploration.journeys.delmont); });
test('refused for characters under age, blocked players, people elsewhere and people nobody plays', () => {
  for (const change of [w => { w.actors.mccray.age = 12; }, w => { w.accounts.c.blocked.push('n'); }, w => { w.accounts.n.blocked.push('c'); }, w => { w.exploration.locations.mccray = CASTLE; }, w => { delete w.accounts.c; }]) { const w = world(); change(w); assert.throws(() => ask(w)); assert.deepEqual(partyTravelView(w, 'delmont').people, []); }
});
test('one who cannot feed their soldiers may leave them in camp and still come', () => {
  const w = world(); Object.assign(w.actors.mccray, {soldiers: 40, army: {levy: 40}, food: 6}); ask(w);
  assert.equal(partyTravelView(w, 'mccray').invite.garrison, true); assert.throws(() => answerTravel(w, 'mccray', {accept: true}), /provisions/i);
});
