import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, person, code, totalGold} from './society-fixture.js';
import {apprenticeships, apprenticeshipView, apprenticeshipConflict, mentorLoad, reconcileApprenticeships, withApprenticeshipIndex} from '../apprenticeship.js';
import {advancementAction, advancementTick} from '../advancement.js';
import {institutionAction, institutionTick} from '../institutions.js';
import {mentorshipAction, mentorshipEligibility, mentorshipView, teach} from '../mentorship.js';
import {knowledgeOf} from '../knowledge.js';

const guild = (over = {}) => ({id: 'g1', name: 'Smiths Guild', type: 'guild', region: 'r1', founder: 'master', leader: 'master', treasury: 100,
  property: {}, influence: 0, members: {master: {joined: 0}, smith: {joined: 0}, farmer: {joined: 0}}, applications: {}, apprentices: {}, history: [], ...over});
const world = () => { const w = fixture(); w.institutions = {records: {g1: guild()}, serial: 1, lastDay: -1}; return w; };
const bond = (w, mentor, student, profession) => {
  w.actors[mentor].kind = 'player'; w.actors[student].kind = 'player';
  const b = mentorshipAction(w, mentor, {action: 'offer', other: student, profession});
  mentorshipAction(w, student, {action: 'accept', bond: b.id});
  return b;
};

test('legacy save without conflicts loads unchanged and keeps behaving as before', () => {
  // A pre-Phase III save: advancement and institution apprenticeships, no w.society at all.
  const w = world();
  w.actors.novice = person('novice', {professions: {artisan: {active: true, xp: 0, level: 0}}});
  w.advancement = {guilds: {}, apprentices: {novice: {mentor: 'master', profession: 'artisan', status: 'active'}}, offers: {}, jobs: {}, wills: {}, plans: {}, chronicles: {}, serial: 0, lastDay: -1};
  w.institutions.records.g1.apprentices.farmer = {profession: 'farmer', due: 20};
  // smith studies artisan at the guild while learning farming elsewhere: different professions never conflict.
  w.actors.smith.professions.farmer = {active: true, xp: 0, level: 0};
  w.institutions.records.g1.apprentices.smith = {profession: 'artisan', due: 30};
  const before = structuredClone(w);
  assert.deepEqual(reconcileApprenticeships(w), []);
  assert.equal(apprenticeships(w).length, 3);
  apprenticeshipView(w, 'master');
  assert.deepEqual(w, before, 'reading and reconciling a conflict-free legacy save changes nothing (not even w.society)');
  // Behaviour is unchanged: the advancement apprentice gains 2 xp a week, the guild course completes when due.
  w.day = 14; advancementTick(w); assert.equal(w.actors.novice.professions.artisan.xp, 2);
  w.day = 20; institutionTick(w); assert.equal(w.institutions.records.g1.apprentices.farmer, undefined);
  assert.ok(w.actors.farmer.professions.farmer.xp >= 5);
  assert.equal(w.institutions.records.g1.apprentices.smith.profession, 'artisan', 'the course that is not yet due is kept');
});

test('a genuine legacy conflict is resolved deterministically, logged, and conserves gold', () => {
  const make = () => {
    const w = world();
    // smith: guild course + advancement apprenticeship + proposed mentorship, all in artisan (possible in old saves).
    w.institutions.records.g1.apprentices.smith = {profession: 'artisan', due: 30};
    w.advancement = {apprentices: {smith: {mentor: 'master', profession: 'artisan', status: 'active'}}, chronicles: {}};
    w.society = {mentorship: {bonds: {'1': {id: '1', mentor: 'master', student: 'smith', profession: 'artisan', status: 'proposed', proposer: 'smith', day: 9, expires: 23, progress: 0, xpGiven: 0}}, serial: 1, lastDay: -1, taught: {}}};
    return w;
  };
  const w = make(), gold = totalGold(w);
  const resolved = reconcileApprenticeships(w);
  assert.deepEqual(resolved.map(r => [r.kept, r.closed]), [['institution:g1:smith', 'advancement:smith'], ['institution:g1:smith', 'mentorship:1']]);
  assert.equal(w.advancement.apprentices.smith, undefined);
  assert.equal(w.advancement.chronicles.smith.at(-1).event, 'apprenticeship superseded');
  assert.equal(w.society.mentorship.bonds['1'].status, 'superseded');
  assert.equal(w.institutions.records.g1.apprentices.smith.profession, 'artisan');
  assert.equal(w.society.apprenticeshipConflicts.length, 2);
  assert.equal(totalGold(w), gold);
  assert.deepEqual(reconcileApprenticeships(w), [], 'idempotent');
  const again = make(); reconcileApprenticeships(again);
  assert.deepEqual(again, w, 'same input, same resolution');

  // Two guild courses in one profession: the earliest is kept, the later one is withdrawn and its fee returned.
  const v = world();
  v.institutions.records.g2 = guild({id: 'g2', name: 'Second Guild', treasury: 50});
  v.institutions.records.g1.apprentices.smith = {profession: 'artisan', due: 40};
  v.institutions.records.g2.apprentices.smith = {profession: 'artisan', due: 35};
  const g = totalGold(v), smithGold = v.actors.smith.gold;
  assert.deepEqual(reconcileApprenticeships(v).map(r => r.closed), ['institution:g1:smith']);
  assert.equal(v.actors.smith.gold, smithGold + 5);
  assert.equal(v.institutions.records.g1.history.at(-1).event, 'training withdrawn');
  assert.equal(totalGold(v), g);
});

test('a person cannot hold conflicting apprenticeships across systems', () => {
  // Institution course first: mentorship and advancement refuse the same profession.
  let w = world();
  institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'});
  assert.equal(apprenticeshipConflict(w, 'smith', 'artisan').kind, 'institution');
  w.actors.smith.kind = 'player';
  assert.equal(code(() => mentorshipAction(w, 'smith', {action: 'request', other: 'master', profession: 'artisan'})), 'duplicate');
  assert.throws(() => advancementAction(w, 'smith', {action: 'apprentice', other: 'master', profession: 'artisan'}), /mentor unavailable/);

  // Mentorship bond first: the guild course and advancement refuse.
  w = world();
  bond(w, 'master', 'smith', 'artisan');
  assert.throws(() => institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'}), /training unavailable/);
  assert.throws(() => advancementAction(w, 'smith', {action: 'apprentice', other: 'master', profession: 'artisan'}), /mentor unavailable/);

  // Advancement first: guild course and mentorship refuse; the pending request already counts.
  w = world();
  advancementAction(w, 'smith', {action: 'apprentice', other: 'master', profession: 'artisan'});
  assert.throws(() => institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'}), /training unavailable/);
  assert.ok(mentorshipEligibility(w, 'master', 'smith', 'artisan').some(r => r.code === 'duplicate'));

  // A bond proposed before an institution course cannot then be accepted.
  w = world();
  w.actors.master.kind = 'player'; w.actors.smith.kind = 'player';
  const b = mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'});
  assert.throws(() => institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'}), /training unavailable/);
  mentorshipAction(w, 'master', {action: 'end', bond: b.id});
  institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'});

  // Different professions stay allowed.
  w = world();
  w.actors.smith.professions.farmer = {active: true, xp: 0, level: 0};
  w.actors.farmer.professions.farmer = {active: true, xp: 160, level: 7};
  institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'});
  advancementAction(w, 'smith', {action: 'apprentice', other: 'farmer', profession: 'farmer'});
  assert.equal(apprenticeships(w).filter(e => e.student === 'smith').length, 2);
});

test('mentor capacity is shared between mentorship and advancement', () => {
  const w = world();
  for (const id of ['s1', 's2', 's3', 's4']) w.actors[id] = person(id, {professions: {artisan: {active: true, xp: 0, level: 0}}});
  for (const id of ['s1', 's2', 's3']) bond(w, 'master', id, 'artisan');
  assert.equal(mentorLoad(w, 'master'), 3);
  assert.throws(() => advancementAction(w, 's4', {action: 'apprentice', other: 'master', profession: 'artisan'}), /mentor unavailable/);
  mentorshipAction(w, 's1', {action: 'end', bond: '1'});
  advancementAction(w, 's4', {action: 'apprentice', other: 'master', profession: 'artisan'});
  assert.equal(mentorLoad(w, 'master'), 3);
  assert.ok(mentorshipEligibility(w, 'master', 's1', 'artisan').some(r => r.code === 'capacity'));
});

test('an open batch index stays exact as apprenticeships are created and ended', () => {
  const w = world();
  w.actors.master.kind = 'player'; w.actors.smith.kind = 'player';
  withApprenticeshipIndex(w, () => {
    const b = mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'});
    assert.throws(() => institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'}), /training unavailable/);
    mentorshipAction(w, 'master', {action: 'end', bond: b.id});
    institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'});
    assert.equal(code(() => mentorshipAction(w, 'master', {action: 'offer', other: 'smith', profession: 'artisan'})), 'duplicate');
  });
});

test('the unified view lists all three kinds for students and mentors', () => {
  const w = world();
  for (const id of ['adv', 'men']) w.actors[id] = person(id, {professions: {artisan: {active: true, xp: 0, level: 0}}});
  institutionAction(w, 'smith', {action: 'train', institution: 'g1', profession: 'artisan'});
  advancementAction(w, 'adv', {action: 'apprentice', other: 'master', profession: 'artisan'});
  bond(w, 'master', 'men', 'artisan');
  const kinds = apprenticeships(w).map(e => e.kind).sort();
  assert.deepEqual(kinds, ['advancement', 'institution', 'mentorship']);
  const view = apprenticeshipView(w, 'master');
  assert.deepEqual(view.asMentor.map(e => [e.kind, e.student]).sort(), [['advancement', 'adv'], ['mentorship', 'men']]);
  assert.equal(apprenticeshipView(w, 'smith').asStudent[0].institutionName, 'Smiths Guild');
  assert.equal(mentorshipView(w, 'men').apprenticeships.asStudent[0].mentorName, 'MASTER');
});

test('knowledge is taught through a mentorship bond via the registered teaching fields', () => {
  const w = world();
  w.actors.sage = person('sage', {kind: 'player', professions: {scholar: {active: true, xp: 180, level: 8}}});
  w.actors.pupil = person('pupil', {kind: 'player', professions: {scholar: {active: true, xp: 0, level: 0}}});
  w.actors.tutor = person('tutor', {kind: 'player', professions: {clergy: {active: true, xp: 180, level: 8}}});
  w.actors.pupil.professions.clergy = {active: true, xp: 0, level: 0};
  assert.equal(teach(w, 'sage', 'pupil', 'history').code, 'relationship', 'no bond, no lesson');
  const b = mentorshipAction(w, 'sage', {action: 'offer', other: 'pupil', profession: 'scholar'});
  mentorshipAction(w, 'pupil', {action: 'accept', bond: b.id});
  const before = knowledgeOf(w, 'pupil', 'history');
  const r = teach(w, 'sage', 'pupil', 'history');
  assert.equal(r.ok, true);
  assert.ok(r.amount > 0);
  assert.ok(Math.abs(knowledgeOf(w, 'pupil', 'history') - (before + r.amount)) < 0.11, 'the reported amount is the knowledge gained');
  assert.equal(teach(w, 'sage', 'pupil', 'history').code, 'rested');
  // A second mentor on the same day: knowledge.js keeps its own once-per-student-per-day rule, surfaced as a refusal.
  bond(w, 'tutor', 'pupil', 'clergy');
  assert.equal(teach(w, 'tutor', 'pupil', 'history').ok, false);
  w.day++;
  assert.equal(teach(w, 'tutor', 'pupil', 'history').ok, true);
  assert.equal(teach(w, 'sage', 'pupil', 'arcana').code, 'skill', 'no level gap in a field the mentor does not know');
});

test('a legacy conflict involving a player is never closed automatically: it is logged once for a decision', () => {
  const w = world();
  w.actors.smith.accountId = 'acct-smith';
  w.institutions.records.g1.apprentices.smith = {profession: 'artisan', due: 30};
  w.advancement = {apprentices: {smith: {mentor: 'master', profession: 'artisan', status: 'active'}}, chronicles: {}};
  const before = structuredClone({inst: w.institutions.records.g1.apprentices, adv: w.advancement.apprentices}), gold = totalGold(w);
  const r = reconcileApprenticeships(w);
  assert.equal(r.length, 1); assert.equal(r[0].pending, true); assert.equal(r[0].suggestedKeep, 'institution:g1:smith');
  assert.deepEqual({inst: w.institutions.records.g1.apprentices, adv: w.advancement.apprentices}, before, 'nothing the player holds was closed');
  assert.equal(totalGold(w), gold);
  assert.equal(w.society.apprenticeshipConflicts, undefined);
  assert.ok(w.society.apprenticeshipPending['smith|artisan']);
  assert.deepEqual(reconcileApprenticeships(w), [], 'logged once, not every day');
});
