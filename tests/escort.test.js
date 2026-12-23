// Escort work: a real traveller, a real road, paid on arrival and remembered either way.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel} from '../exploration.js';
import {residenceOf} from '../settlement-view.js';
import {dutyBlock, companionCandidates} from '../travel-party.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import * as E from '../escort.js';

const SECRET = 'escort-work-secret-0001', gold = w => financialSnapshot(w).trackedTotal;
function setup() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w); const id = 'npc-1-0', a = w.actors[id];
  Object.assign(a, {kind: 'player', accountId: 'acct', age: 30, gold: 100, food: 500, health: 100, soldiers: 0}); (w.accounts ??= {}).acct = {id: 'acct', actorId: id}; explorationMap(w, id); tick(w, SECRET); const homes = {}; for (const x of Object.values(w.actors)) if (x.regionId === a.regionId && x.kind === 'npc' && x.age >= 18 && !dutyBlock(w, x.id)) { const h = residenceOf(w, x); homes[h] = (homes[h] ?? 0) + 1; }
  w.exploration.locations[id] = Object.entries(homes).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0][0]; // the busiest town of the kingdom
  return {w, a, id};
}

test('a client travels with you, pays on arrival from their own purse, and nothing is created', () => {
  const {w, a, id} = setup(), offer = E.escortOffers(w, id)[0]; assert.ok(offer, 'somebody wants an escort');
  E.acceptEscort(w, id, offer.client); assert.equal(E.escortOffers(w, id).length, 0, 'one client at a time'); assert.ok(!companionCandidates(w, id).some(x => x.id === offer.client), 'a client is not also for hire');
  const people = Object.keys(w.actors).length, total = gold(w), client = w.actors[offer.client];
  personalTravel(w, id, offer.to, SECRET); assert.equal(w.exploration.journeys[offer.client]?.with, id);
  for (let i = 0; i < 40 && w.exploration.journeys[id]; i++) tick(w, SECRET);
  assert.equal(w.exploration.locations[offer.client], offer.to); assert.equal(E.contractOf(w, id), null); assert.equal(w.escorts.done[id], 1); assert.ok(a.renown >= 1);
  assert.equal(Object.keys(w.actors).length, people); assert.equal(gold(w), total); assert.deepEqual(auditWorld(w).issues, []); assert.ok(client.alive);
});

test('a promise not kept is remembered, and only those really asking can be taken on', () => {
  const {w, a, id} = setup(); assert.throws(() => E.acceptEscort(w, id, 'npc-2-0'), /Nobody/); const offer = E.escortOffers(w, id)[0]; E.acceptEscort(w, id, offer.client);
  a.renown = 3; E.releaseEscort(w, id); assert.equal(a.renown, 2); assert.ok((w.actors[offer.client].trust?.[id] ?? 50) < 50); assert.throws(() => E.releaseEscort(w, id), /nobody/);
});
