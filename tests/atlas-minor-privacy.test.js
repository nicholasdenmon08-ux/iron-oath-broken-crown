// Safety correction (Rowan, 2026-12-20): the atlas names exactly who the rest of the game treats as an adult.
// nameable() now uses the canonical isMinor (recorded age, provisional age, the account's age band) as well as
// heir privacy, for every atlas payload: people in sight, movers (travellers, merchants, armies) and the
// combined live view.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, peopleInSight, GENERIC_NAME} from '../atlas-live.js';
import {atlasSight, nameable} from '../atlas-sight.js';

function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 25 && a.regionId === 'region-5');
  viewer.kind = 'player'; viewer.accountId = 'acct-viewer';
  // people the atlas actually names for this viewer (so each test starts from a visible, named person)
  const named = peopleInSight(w, viewer.id).people.filter(p => !p.own).map(p => w.actors[p.actorId]).filter(a => a?.kind === 'npc');
  return {w, viewer, named};
}
const payloadText = (w, id) => JSON.stringify([peopleInSight(w, id), liveActivity(w, id)]);

test('baseline: a named adult NPC in your realm is named on the atlas', () => {
  const {w, viewer, named} = world();
  const sight = atlasSight(w, viewer.id);
  assert.ok(named.length >= 2);
  assert.ok(named.some(a => nameable(sight, a)), 'adults stay nameable');
});

test('an adult-aged character with a provisional age is never named', () => {
  const {w, viewer, named} = world(); const p = named[0];
  assert.ok(payloadText(w, viewer.id).includes(p.name), 'precondition: named before');
  p.provisionalAge = true;
  assert.equal(nameable(atlasSight(w, viewer.id), p), false);
  assert.ok(!payloadText(w, viewer.id).includes(p.name), 'absent from every atlas payload');
});

test('a character on a minor or unknown-age account is never named, whatever the recorded age', () => {
  for (const band of ['minor', 'unknown']) {
    const {w, viewer, named} = world(); const p = named[0];
    p.accountId = 'acct-' + band; (w.accounts ??= {})[p.accountId] = {ageBand: band};
    assert.equal(nameable(atlasSight(w, viewer.id), p), false, band);
    assert.ok(!payloadText(w, viewer.id).includes(p.name), band + ': absent from every atlas payload');
  }
});

test('a hidden heir and a recorded minor stay unnamed (existing protections unchanged)', () => {
  const {w, viewer, named} = world(); const p = named[0];
  assert.ok(payloadText(w, viewer.id).includes(p.name));
  p.age = 15;
  assert.equal(nameable(atlasSight(w, viewer.id), p), false);
  assert.ok(!payloadText(w, viewer.id).includes(p.name));
});

test('fails closed: a sight object without the canonical check names nobody', () => {
  const {named} = world();
  assert.equal(nameable({hidden: new Set()}, named[0]), false);
});

test('Rowan, the canonical adult authority, is not mistaken for a minor by the check itself', () => {
  const {w, viewer} = world();
  assert.equal(atlasSight(w, viewer.id).minor(w.actors.rowan), false);
});
