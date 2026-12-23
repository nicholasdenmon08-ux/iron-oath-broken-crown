import test from 'node:test';
import assert from 'node:assert/strict';
import {retentionTick} from '../retention.js';
const m = (status, extra = {}) => ({status, escrow: 0, expires: 10, category: 'military', targetId: 'n', issuerId: 'crown', responses: {}, ...extra});

test('old routine offers and deeds are forgotten; anything owed, recent, a player\'s, childhood or ancestral is kept', () => {
  const w = {day: 560, actors: {kid: {kind: 'npc', age: 9}, n: {kind: 'npc', age: 30}, p: {kind: 'player'}, crown: {kind: 'authority'}},
    missions: {stale: m('expired'), old: m('success', {legacyRecorded: true, assignment: {actorId: 'n', due: 20}}), fresh: m('expired', {expires: 540}), owed: m('expired', {escrow: 5}), mine: m('expired', {targetId: 'p'}), child: m('expired', {category: 'childhood', targetId: 'kid'}), grown: m('expired', {category: 'childhood'}), learned: m('success', {category: 'childhood', targetId: 'kid', templateId: 'read', legacyRecorded: true, assignment: {actorId: 'kid', due: 20}}), ancestral: m('expired', {ancestorMemory: {}}), open: m('available'), deed: m('success', {legacyRecorded: true, assignment: {actorId: 'p', due: 20}}), unrecorded: m('success', {assignment: {actorId: 'n', due: 20}})},
    journal: [{day: 1, actor: 'n'}, {day: 1, actor: 'p'}, {day: 1, actor: 'rowan'}, {day: 500, actor: 'n'}]};
  retentionTick(w);
  assert.deepEqual(Object.keys(w.missions).sort(), ['ancestral', 'child', 'deed', 'fresh', 'mine', 'open', 'owed', 'unrecorded']);
  assert.deepEqual(w.actors.kid.lessonsDone, ['read']);
  assert.deepEqual(w.journal.map(e => e.actor), ['p', 'rowan', 'n']);
});
