import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {society, SOCIETY_SCHEMA_VERSION} from '../society-common.js';
import {societyTick, societyView, societyAction} from '../society.js';
import {careerTick} from '../professions.js';
import {financialSnapshot} from '../alpha-integrity.js';

test('migration is additive and idempotent on a seeded world; JSON round trip preserves state', () => {
  const w = seedWorld(600);
  const actorsBefore = JSON.stringify(w.actors), regionsBefore = JSON.stringify(w.regions), geo = JSON.stringify(w.geography);
  society(w); society(w);
  assert.equal(w.society.version, SOCIETY_SCHEMA_VERSION);
  assert.equal(JSON.stringify(w.actors), actorsBefore, 'identities untouched');
  assert.equal(JSON.stringify(w.regions), regionsBefore);
  assert.equal(JSON.stringify(w.geography), geo, 'geography untouched');
  const saved = JSON.parse(JSON.stringify(w));
  const snapshot = JSON.stringify(saved.society);
  society(saved);
  assert.equal(JSON.stringify(saved.society), snapshot);
  // An old save missing sub-stores gains them without losing the existing ones.
  saved.society = {version: 1, employment: {contracts: {x: {id: 'x', status: 'completed', closed: 0}}, serial: 4, lastDay: 3}};
  society(saved);
  assert.equal(saved.society.employment.serial, 4);
  assert.ok(saved.society.correspondence && saved.society.mentorship && saved.society.relationships && saved.society.materials);
});

test('society tick conserves tracked gold across 60 days on a seeded world and runs once per day', () => {
  const w = seedWorld(600);
  for (let d = 1; d <= 60; d++) {
    w.day = d;
    if (d % 7 === 0) careerTick(w, 'seed', () => {});
    const before = financialSnapshot(w).trackedTotal;
    societyTick(w, 'seed'); societyTick(w, 'seed');
    assert.equal(financialSnapshot(w).trackedTotal, before, 'day ' + d);
  }
  const s = w.society;
  assert.ok(Object.values(s.employment.contracts).some(c => c.status === 'active'), 'NPCs find employment');
  const view = societyView(w, 'npc-0-0');
  assert.ok(view.employment && view.mentorship && view.relationships && view.correspondence && view.materials);
  assert.throws(() => societyAction(w, 'npc-0-0', {system: 'nope'}));
});
