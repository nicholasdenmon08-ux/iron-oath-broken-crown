import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, code} from './society-fixture.js';
import {mentorshipAction, mentorshipTick, mentorshipView, mentorshipEligibility, mentorCapacity, teach, registerTeachingField} from '../mentorship.js';

test('apprentice request, NPC mentor acceptance and daily skill transfer into progression', () => {
  const w = fixture();
  w.actors.smith.kind = 'player';
  const b = mentorshipAction(w, 'smith', {action: 'request', other: 'master', profession: 'artisan'});
  assert.equal(b.status, 'proposed');
  assert.equal(mentorshipView(w, 'master').bonds[0].awaitingYou, true);
  let accepted = false;
  for (let i = 0; i < 30; i++) { w.day++; mentorshipTick(w, 'seed-a'); accepted ||= b.status === 'active'; }
  assert.ok(accepted, 'deterministic seed: the NPC master accepts');
  assert.ok(w.actors.smith.professions.artisan.xp > 10 + 30 * .25 - 2, 'student gains experience day by day');
  assert.ok(b.xpGiven > 0);
});

test('player mentor offer must be accepted by the student; refusal reasons are explicit', () => {
  const w = fixture();
  w.actors.master.kind = 'player'; w.actors.smith.kind = 'player';
  assert.equal(code(() => mentorshipAction(w, 'master', {action: 'offer', other: 'child', profession: 'artisan'})), 'minor');
  assert.equal(code(() => mentorshipAction(w, 'master', {action: 'offer', other: 'far', profession: 'artisan'})), 'distance');
  assert.equal(code(() => mentorshipAction(w, 'smith', {action: 'offer', other: 'master', profession: 'artisan'})), 'skill');
  w.actors.smith.trust.master = 10;
  assert.equal(code(() => mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'})), 'trust');
  w.actors.smith.trust.master = 60;
  const b = mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'});
  assert.equal(code(() => mentorshipAction(w, 'master', {action: 'accept', bond: b.id})), 'authority');
  assert.equal(code(() => mentorshipAction(w, 'farmer', {action: 'accept', bond: b.id})), 'authority');
  assert.equal(code(() => mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'})), 'duplicate');
  mentorshipAction(w, 'smith', {action: 'accept', bond: b.id});
  assert.equal(b.status, 'active');
  mentorshipAction(w, 'smith', {action: 'end', bond: b.id});
  assert.equal(b.status, 'ended');
});

test('capacity limit counts existing advancement apprenticeships', () => {
  const w = fixture();
  assert.equal(mentorCapacity(w.actors.master, 'artisan'), 3);
  w.advancement = {apprentices: {x1: {mentor: 'master', profession: 'artisan'}, x2: {mentor: 'master', profession: 'artisan'}, x3: {mentor: 'master', profession: 'artisan'}}};
  assert.ok(mentorshipEligibility(w, 'master', 'smith', 'artisan').some(r => r.code === 'capacity'));
});

test('teach hook: profession lessons and registered external fields, once per day, adults only', () => {
  const w = fixture();
  w.actors.master.kind = 'player'; w.actors.smith.kind = 'player';
  assert.equal(teach(w, 'master', 'smith', 'artisan').code, 'relationship');
  const b = mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'});
  mentorshipAction(w, 'smith', {action: 'accept', bond: b.id});
  const xp = w.actors.smith.professions.artisan.xp;
  const r = teach(w, 'master', 'smith', 'artisan');
  assert.equal(r.ok, true);
  assert.equal(w.actors.smith.professions.artisan.xp, xp + r.amount);
  assert.equal(teach(w, 'master', 'smith', 'artisan').code, 'rested');
  assert.equal(teach(w, 'master', 'smith', 'astronomy').code, 'field');
  registerTeachingField('society-test-astronomy', {level: (w, a) => a.lore ?? 0, apply: (w, a, n) => { a.lore = (a.lore ?? 0) + n; }});
  w.actors.master.lore = 60;
  const k = teach(w, 'master', 'smith', 'society-test-astronomy');
  assert.equal(k.ok, true); assert.equal(w.actors.smith.lore, k.amount);
  assert.throws(() => registerTeachingField('artisan', {level() {}, apply() {}}));
  assert.equal(teach(w, 'master', 'child', 'artisan').code, 'minor');
  w.actors.smith.regionId = 'r2';
  w.day++;
  assert.equal(teach(w, 'master', 'smith', 'artisan').code, 'distance');
});

test('a mentorship graduates when the apprentice nears the master', () => {
  const w = fixture();
  w.actors.master.kind = 'player'; w.actors.smith.kind = 'player';
  w.actors.smith.professions.artisan.xp = 140;
  const b = mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'});
  mentorshipAction(w, 'smith', {action: 'accept', bond: b.id});
  for (let i = 0; i < 60 && b.status === 'active'; i++) { w.day++; mentorshipTick(w, 's'); }
  assert.equal(b.status, 'graduated');
  assert.equal(w.actors.smith.mentorshipHonours.length, 1);
});
