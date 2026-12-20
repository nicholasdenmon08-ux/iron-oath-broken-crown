import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, totalGold, code} from './society-fixture.js';
import {seedWorld} from '../world.js';
import {sendLetter, correspondenceTick, correspondenceView, correspondenceAction, courierRoute, letterEligibility, RISK} from '../correspondence.js';
import {planRoute, seatOf} from '../travel-network.js';

const greet = {template: 'greeting', choices: {tone: 'warm'}};

test('letters travel with real delay along the travel network and cost a courier fee (no money created)', () => {
  const w = seedWorld(600), a = w.actors['npc-0-1'], b = w.actors['npc-3-1'];
  const route = planRoute(w, seatOf(w, a.regionId), seatOf(w, b.regionId), {mode: 'foot'});
  assert.ok(route && route.days >= 1);
  const before = totalGold(w);
  const sent = sendLetter(w, a.id, {to: b.id, ...greet});
  assert.equal(sent.days, Math.max(1, Math.ceil(route.days * .6)));
  assert.equal(totalGold(w), before);
  const l = w.society.correspondence.letters[sent.id];
  for (let d = w.day; d < sent.due - 1; d++) { w.day++; correspondenceTick(w, 's'); }
  assert.equal(l.status, 'transit');
  w.day = sent.due; correspondenceTick(w, 's');
  assert.ok(['delivered', 'lost'].includes(l.status));
  if (!route.risks.some(r => RISK[r.kind])) assert.equal(l.status, 'delivered');
});

test('no free text: only templates and closed choices', () => {
  const w = fixture();
  assert.equal(code(() => sendLetter(w, 'player', {to: 'smith', ...greet, text: 'hello there'})), 'free-text');
  assert.equal(code(() => sendLetter(w, 'player', {to: 'smith', template: 'greeting', choices: {tone: 'anything I like'}})), 'choice');
  assert.equal(code(() => sendLetter(w, 'player', {to: 'smith', template: 'greeting', choices: {tone: 'warm', extra: 'x'}})), 'choice');
  assert.equal(code(() => sendLetter(w, 'player', {to: 'smith', template: 'poem', choices: {}})), 'template');
  const s = sendLetter(w, 'player', {to: 'far', ...greet});
  assert.equal(s.days, 3, 'fallback courier time: neighbouring region hop x 3 days');
});

test('minors: adult topics refused, family-safe letters only between kin', () => {
  const w = fixture();
  assert.equal(code(() => sendLetter(w, 'smith', {to: 'child', ...greet})), 'minor');
  assert.equal(code(() => sendLetter(w, 'boss', {to: 'child', template: 'alliance', choices: {tone: 'formal', terms: 'friendship'}})), 'minor');
  assert.equal(code(() => sendLetter(w, 'child', {to: 'boss', template: 'aid', choices: {tone: 'urgent', resource: 'gold', scale: 'modest'}})), 'minor');
  sendLetter(w, 'boss', {to: 'child', ...greet});
  sendLetter(w, 'child', {to: 'boss', template: 'news', choices: {tone: 'warm', topic: 'family'}});
  w.accounts['acc-p'].ageBand = 'minor';
  assert.equal(code(() => sendLetter(w, 'boss', {to: 'player', template: 'alliance', choices: {tone: 'formal', terms: 'friendship'}})), 'minor');
});

test('inbox privacy: recipients see delivered letters; senders never learn of interception', () => {
  const w = fixture();
  const s = sendLetter(w, 'player', {to: 'far', ...greet});
  assert.equal(correspondenceView(w, 'far').inbox.length, 0, 'not yet arrived');
  assert.equal(correspondenceView(w, 'smith').inbox.length + correspondenceView(w, 'smith').outbox.length, 0);
  const l = w.society.correspondence.letters[s.id];
  l.risks = ['hostile-border'];
  for (let i = 0; i < 5; i++) { w.day++; correspondenceTick(w, 's'); }
  const out = correspondenceView(w, 'player').outbox[0];
  assert.equal(out.status, 'should have arrived');
  assert.ok(!JSON.stringify(correspondenceView(w, 'player')).includes('lost'));
  if (l.status === 'delivered') {
    const inbox = correspondenceView(w, 'far').inbox;
    assert.equal(inbox[0].lines[0], 'Dear FAR,');
    correspondenceAction(w, 'far', {action: 'read', letter: s.id});
    assert.equal(code(() => correspondenceAction(w, 'smith', {action: 'read', letter: s.id})), 'authority');
  }
});

test('interception only where the route has a real risk', () => {
  const w = fixture();
  let lost = 0, safeLost = 0;
  for (let i = 0; i < 40; i++) {
    w.day++;
    const s1 = sendLetter(w, 'boss', {to: 'far', ...greet}); w.society.correspondence.letters[s1.id].risks = ['hostile-border', 'bandits'];
    const s2 = sendLetter(w, 'master', {to: 'far', ...greet});
    w.day += 5; correspondenceTick(w, 's'); w.day -= 5; w.society.correspondence.lastDay = -1;
    if (w.society.correspondence.letters[s1.id].status === 'lost') lost++;
    if (w.society.correspondence.letters[s2.id].status === 'lost') safeLost++;
  }
  assert.equal(safeLost, 0);
  assert.ok(lost > 0 && lost < 40);
});

test('NPC replies, daily limits, blocked accounts and protected heirs', () => {
  const w = fixture();
  w.actors.far.gold = 100;
  for (let i = 0; i < 5; i++) sendLetter(w, 'player', {to: 'far', ...greet});
  assert.equal(code(() => sendLetter(w, 'player', {to: 'far', ...greet})), 'limit');
  w.day += 4; correspondenceTick(w, 'seed');
  const replies = Object.values(w.society.correspondence.letters).filter(l => l.template === 'reply');
  assert.ok(replies.length >= 1 && replies.every(l => l.from === 'far' && l.to === 'player'));
  assert.equal(code(() => sendLetter(w, 'far', {to: 'player', template: 'reply', replyTo: replies[0].replyTo, choices: {answer: 'thanks'}})), 'reply');
  w.actors.smith.kind = 'player'; w.actors.smith.accountId = 'acc-s';
  w.accounts['acc-s'] = {id: 'acc-s', ageBand: 'adult', actorId: 'smith', blocked: ['acc-p']};
  w.day++;
  assert.equal(code(() => sendLetter(w, 'player', {to: 'smith', ...greet})), 'blocked');
  w.protectedHeirs = {h: {heir: 'farmer', parent: 'boss', guardian: 'boss', status: 'protected'}};
  assert.equal(code(() => sendLetter(w, 'player', {to: 'farmer', ...greet})), 'recipient');
  assert.ok(!letterEligibility(w, 'boss', {to: 'farmer', ...greet}).length, 'guardian may still write');
});

test('courier route is cached per day', () => {
  const w = seedWorld(600), a = w.actors['npc-0-1'], b = w.actors['npc-5-1'];
  const r1 = courierRoute(w, a, b), r2 = courierRoute(w, a, b);
  assert.equal(r1, r2);
});
