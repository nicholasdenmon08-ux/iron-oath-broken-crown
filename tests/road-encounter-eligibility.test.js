import test from 'node:test';
import assert from 'node:assert/strict';
import {explorationTick} from '../exploration.js';

// Minor and privacy safety (found 2026-12-20 while drafting the encounter design note): the arrival encounter
// picked any local NPC aged 18+, so a character whose age is only provisional (isMinor treats that as a minor)
// or a protected heir hidden from the traveller could be named in a road encounter.
function world(local) {
  return {day: 5,
    actors: {p: {id: 'p', name: 'Traveller', alive: true, age: 30, kind: 'player', accountId: 'acc', regionId: 'r0'}, [local.id]: {alive: true, kind: 'npc', regionId: 'r1', ...local}},
    accounts: {acc: {ageBand: 'adult'}},
    exploration: {locations: {}, encounters: {}, journeys: {p: {origin: 'r0', destination: 'v', due: 5, departed: 3}}},
    geography: {places: {v: {id: 'v', name: 'Elmford', type: 'village', region: 'r1'}}}};
}
const encountered = (local, runs = 60) => {
  let n = 0;
  for (let i = 0; i < runs; i++) { const w = world(local); explorationTick(w, 'seed-' + i); if (w.exploration.encounters.p) { n++; assert.equal(w.exploration.encounters.p.contact, local.id); } }
  return n;
};

test('an eligible adult local can be met on arrival (control)', () => {
  assert.ok(encountered({id: 'n', name: 'Mara', age: 40}) > 0);
});

test('a local whose age is only provisional is never met on the road', () => {
  assert.equal(encountered({id: 'n', name: 'Young Tom', age: 19, provisionalAge: true}), 0);
});

test('a protected heir hidden from the traveller is never named in an encounter', () => {
  let n = 0;
  for (let i = 0; i < 60; i++) {
    const w = world({id: 'h', name: 'Hidden Heir', age: 22});
    w.protectedHeirs = {x: {heir: 'h', parent: 'someone', guardian: 'g', status: 'protected'}};
    explorationTick(w, 'seed-' + i); if (w.exploration.encounters.p) n++;
  }
  assert.equal(n, 0);
});
