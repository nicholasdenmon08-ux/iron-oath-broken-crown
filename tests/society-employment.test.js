import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, totalGold, code} from './society-fixture.js';
import {employmentAction, employmentTick, employmentView, employmentEligibility, publicEmployment} from '../employment.js';

const offer = (w, extra = {}) => employmentAction(w, 'boss', {action: 'offer', worker: 'smith', profession: 'artisan', duty: 'artisan:0', wage: 10, term: 28, ...extra});

test('household offer, acceptance and weekly wages move real gold without creating money', () => {
  const w = fixture(), before = totalGold(w), boss = w.actors.boss.gold;
  const c = offer(w);
  assert.equal(c.status, 'offered');
  assert.equal(w.actors.boss.gold, boss, 'no escrow is taken');
  w.actors.smith.kind = 'player';
  employmentAction(w, 'smith', {action: 'accept', contract: c.id});
  for (let i = 0; i < 28; i++) { w.day++; employmentTick(w, 's'); }
  assert.equal(c.status, 'completed');
  assert.equal(c.paid, 40);
  assert.equal(w.actors.boss.gold, boss - 40);
  assert.equal(totalGold(w), before);
  assert.ok(w.actors.smith.professions.artisan.xp > 10, 'work feeds profession progression');
});

test('refusal reasons: minor, skill, distance, trust, funds, self, already employed, authority', () => {
  const w = fixture();
  assert.equal(code(() => offer(w, {worker: 'child'})), 'minor');
  assert.equal(code(() => offer(w, {worker: 'farmer'})), 'skill');
  assert.equal(code(() => offer(w, {duty: 'artisan:3'})), 'skill');
  assert.equal(code(() => offer(w, {worker: 'far'})), 'distance');
  w.actors.smith.trust.boss = 5; w.actors.smith.relationships.boss = {trust: 5};
  assert.equal(code(() => offer(w)), 'trust');
  delete w.actors.smith.trust.boss; delete w.actors.smith.relationships.boss;
  w.actors.boss.gold = 3;
  assert.equal(code(() => offer(w)), 'funds');
  w.actors.boss.gold = 500;
  assert.equal(code(() => employmentAction(w, 'boss', {action: 'offer', worker: 'boss', profession: 'merchant', duty: 'merchant:0', wage: 5, term: 28})), 'self');
  w.advancement = {jobs: {smith: 'x'}};
  assert.equal(code(() => offer(w)), 'employed');
  delete w.advancement;
  assert.equal(code(() => employmentAction(w, 'smith', {action: 'offer', employer: {type: 'household', id: 'boss'}, worker: 'farmer', profession: 'farmer', duty: 'farmer:0', wage: 5, term: 28})), 'authority');
  const reasons = employmentEligibility(w, {type: 'household', id: 'boss'}, 'far', {profession: 'farmer', duty: 'farmer:0', wage: 0, term: 5}).map(r => r.code);
  assert.deepEqual([...new Set(reasons)].sort(), ['distance', 'skill', 'term', 'wage'].sort());
});

test('NPC workers decide offers in the tick; low wages are declined with a reason', () => {
  const w = fixture();
  const low = offer(w, {wage: 1});
  w.day++; employmentTick(w, 's');
  assert.equal(low.status, 'declined');
  assert.equal(low.reason, 'wage');
});

test('resignation and dismissal settle pro-rata wages and end the contract', () => {
  const w = fixture(), before = totalGold(w);
  w.actors.smith.kind = 'player';
  const c = offer(w, {wage: 14});
  employmentAction(w, 'smith', {action: 'accept', contract: c.id});
  w.day += 3;
  assert.equal(code(() => employmentAction(w, 'boss', {action: 'resign', contract: c.id})), 'authority');
  employmentAction(w, 'smith', {action: 'resign', contract: c.id});
  assert.equal(c.status, 'resigned');
  assert.equal(c.paid, 6);
  const d = offer(w, {wage: 14});
  employmentAction(w, 'smith', {action: 'accept', contract: d.id});
  assert.equal(code(() => employmentAction(w, 'smith', {action: 'dismiss', contract: d.id})), 'authority');
  employmentAction(w, 'boss', {action: 'dismiss', contract: d.id});
  assert.equal(d.status, 'dismissed');
  assert.equal(totalGold(w), before);
});

test('unpaid wages end employment; institution and enterprise employers pay from their own funds', () => {
  const w = fixture();
  w.actors.smith.kind = 'player';
  const c = offer(w, {wage: 50});
  employmentAction(w, 'smith', {action: 'accept', contract: c.id});
  w.actors.boss.gold = 10;
  for (let i = 0; i < 7; i++) { w.day++; employmentTick(w, 's'); }
  assert.equal(c.status, 'ended'); assert.equal(c.reason, 'unpaid');

  w.institutions = {records: {i1: {id: 'i1', name: 'Guild of Makers', region: 'r1', leader: 'boss', treasury: 100, members: {boss: {}}}}};
  w.enterprises = {records: {e1: {id: 'e1', name: 'Boss & Sons', owner: 'boss', region: 'r1', status: 'active'}}};
  w.actors.boss.gold = 500;
  w.actors.boss.accountId = 'acc-boss'; // player-led employer: no autonomous hiring
  const before = totalGold(w);
  const ci = employmentAction(w, 'boss', {action: 'offer', employer: {type: 'institution', id: 'i1'}, worker: 'smith', profession: 'artisan', duty: 'artisan:0', wage: 20, term: 28});
  employmentAction(w, 'smith', {action: 'accept', contract: ci.id});
  for (let i = 0; i < 7; i++) { w.day++; employmentTick(w, 's'); }
  assert.equal(w.institutions.records.i1.treasury, 80);
  assert.equal(totalGold(w), before);
  assert.deepEqual(publicEmployment(w, 'smith'), {employer: 'Guild of Makers', type: 'institution', profession: 'artisan'});
  assert.equal(code(() => employmentAction(w, 'smith', {action: 'offer', employer: {type: 'enterprise', id: 'e1'}, worker: 'farmer', profession: 'farmer', duty: 'farmer:0', wage: 5, term: 28})), 'authority');
  const view = employmentView(w, 'farmer');
  assert.equal(view.contracts.length, 0, 'third parties see no contracts');
  assert.ok(!('wage' in publicEmployment(w, 'smith')), 'public view hides wages');
});

test('a worker who becomes a minor-flagged account or leaves the region loses the post', () => {
  const w = fixture();
  w.actors.smith.kind = 'player';
  const c = offer(w);
  employmentAction(w, 'smith', {action: 'accept', contract: c.id});
  w.actors.smith.regionId = 'r2';
  for (let i = 0; i < 9; i++) { w.day++; employmentTick(w, 's'); }
  assert.equal(c.status, 'ended'); assert.equal(c.reason, 'absent');
});

test('autonomous NPC hiring is bounded, local and conserves gold', () => {
  const w = fixture();
  w.actors.boss.rank = 3;
  const before = totalGold(w);
  w.day = 14; employmentTick(w, 's');
  const offers = Object.values(w.society.employment.contracts);
  assert.ok(offers.length >= 1 && offers.length <= 3);
  for (const c of offers) { assert.equal(w.actors[c.worker].regionId, 'r1'); assert.notEqual(c.worker, 'child'); assert.notEqual(c.worker, 'player'); }
  for (let i = 0; i < 60; i++) { w.day++; employmentTick(w, 's'); }
  assert.equal(totalGold(w), before);
});

test('an account later flagged as a minor cannot remain in adult employment', () => {
  const w = fixture();
  const c = employmentAction(w, 'boss', {action: 'offer', worker: 'player', profession: 'artisan', duty: 'artisan:0', wage: 5, term: 28});
  employmentAction(w, 'player', {action: 'accept', contract: c.id});
  w.accounts['acc-p'].ageBand = 'minor';
  w.day++; employmentTick(w, 's');
  assert.equal(c.status, 'ended');
  assert.equal(code(() => employmentAction(w, 'boss', {action: 'offer', worker: 'player', profession: 'artisan', duty: 'artisan:0', wage: 5, term: 28})), 'minor');
});

test('competing offers: an NPC weighs both, takes the better one, and the other lapses as accepted elsewhere', async () => {
  const {fairWage, offerAppeal} = await import('../employment.js');
  const w = fixture(), before = totalGold(w), fair = fairWage(w, 'r1', 'artisan', 0);
  const low = offer(w, {wage: Math.min(100, fair + 12)});
  const high = employmentAction(w, 'master', {action: 'offer', worker: 'smith', profession: 'artisan', duty: 'artisan:0', wage: Math.min(100, fair + 25), term: 28});
  assert.ok(offerAppeal(w, high) > offerAppeal(w, low));
  w.day++; employmentTick(w, 's');
  assert.equal(high.status, 'active');
  assert.equal(low.status, 'declined'); assert.equal(low.reason, 'accepted elsewhere');
  assert.equal(totalGold(w), before);
});

test('accepting one offer closes the worker\'s other pending offers, freeing the employers\' places', () => {
  const w = fixture();
  w.actors.player.trust = {boss: 80, master: 80};
  const a = employmentAction(w, 'boss', {action: 'offer', worker: 'player', profession: 'artisan', duty: 'artisan:0', wage: 10, term: 28});
  const b = employmentAction(w, 'master', {action: 'offer', worker: 'player', profession: 'artisan', duty: 'artisan:0', wage: 12, term: 28});
  employmentAction(w, 'player', {action: 'accept', contract: a.id});
  assert.equal(a.status, 'active');
  assert.equal(b.status, 'declined'); assert.equal(b.reason, 'accepted elsewhere');
  assert.equal(code(() => employmentAction(w, 'player', {action: 'accept', contract: b.id})), 'authority');
});
