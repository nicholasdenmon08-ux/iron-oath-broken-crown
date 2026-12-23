// Agreements between rulers: offered, weighed, kept and broken, with nothing made up and nobody bound unasked.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {addActor} from '../engine.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import * as A from '../accords.js';
import * as W from '../realm-wars.js';
import {recordPresence} from '../absence.js';
import {setTrust, socialTrust} from '../trust-store.js';
const secret = 'accords-test-secret-1234', gold = w => financialSnapshot(w).trackedTotal, base = seedWorld(600); tick(base, secret);
function world({player = true, present = true} = {}) {
  const w = structuredClone(base); delete w.accords; if (!player) return w;
  addActor(w, {id: 'lord', name: 'Test Lord', kind: 'player', realm: 'Ashford', regionId: 'region-1', gold: 500, food: 100, soldiers: 0, age: 30, parentIds: [], army: {}, skills: {}, inventory: {}});
  w.accounts.acct = {id: 'acct', actorId: present ? 'lord' : 'another', characters: ['lord'], lastSeen: Date.now()}; w.regions['region-1'].owner = 'lord'; w.regions['region-1'].treasury = 3000; if (present) recordPresence(w, 'acct', Date.now()); return w;
}
const run = (w, n) => { for (let i = 0; i < n; i++) { w.day++; A.accordsTick(w); } }, trust = (w, a, b, n) => setTrust(w.actors[a], b, n), sworn = (w, kind) => Object.values(w.accords.active).find(x => x.kind === kind);
const agree = (w, kind, to = 'region-2') => { trust(w, 'crown-' + to.at(-1), 'lord', 95); A.offerAccord(w, 'lord', {from: 'region-1', to, kind}); run(w, A.ACCORD.crownThinks); return sworn(w, kind); };

test('a crown weighs an offer by trust and injury, and answers for itself', () => {
  const w = world(); assert.ok(agree(w, 'trade')); trust(w, 'crown-3', 'lord', 10); A.offerAccord(w, 'lord', {from: 'region-1', to: 'region-3', kind: 'trade'}); run(w, 5); assert.ok(!A.accordBetween(w, 'region-1', 'region-3', 'trade')); assert.equal(Object.keys(w.accords.offers).filter(k => w.accords.offers[k].by === 'lord').length, 0);
  assert.match(A.accordBlock(w, 'lord', {from: 'region-1', to: 'region-2', kind: 'trade'}), /already stands/); assert.match(A.accordBlock(w, 'crown-2', {from: 'region-1', to: 'region-3', kind: 'trade'}), /Only a free adult ruler/); assert.match(A.accordBlock(w, 'lord', {from: 'region-1', to: 'region-3', kind: 'constructor'}), /Choose an agreement/);
});

test('redress settles an old injury with gold that only moves', () => {
  const w = world(), before = gold(w); assert.match(A.accordBlock(w, 'lord', {from: 'region-1', to: 'region-2', kind: 'redress', gold: 100}), /no injury/); W.grieve(w, 'region-2', 'region-1', 100, 'herds'); const t = w.regions['region-2'].treasury;
  A.offerAccord(w, 'lord', {from: 'region-1', to: 'region-2', kind: 'redress', gold: 500}); run(w, 3); assert.equal(w.regions['region-2'].treasury, t + 500); assert.equal(w.realmWars.grievances['region-2>region-1'], undefined); assert.equal(gold(w), before);
});

test('a pact of peace binds: war on its partner is a betrayal other rulers remember', () => {
  const w = world(), x = agree(w, 'peace'); assert.ok(W.truceUntil(w, 'region-1', 'region-2')); const was = socialTrust(w.actors['crown-4'], 'lord'); W.declare(w, 'lord', {from: 'region-1', to: 'region-2', cause: 'conquest'}); assert.ok(socialTrust(w.actors['crown-4'], 'lord') < was); assert.equal(w.realmWars.breaches.length, 1); run(w, 1); assert.ok(!w.accords.active[x.id]);
});

test('an ally who is called must help: a crown sends what it can spare, a player who sends nothing is remembered', () => {
  const w = world(), before = gold(w); assert.ok(agree(w, 'defence')); assert.equal(w.treaties['region-1:region-2'], 'alliance'); W.declare(w, 'crown-4', {from: 'region-4', to: 'region-1', cause: 'conquest'}); const t = w.regions['region-1'].treasury, f = w.regions['region-1'].foodSupply; run(w, 1);
  assert.ok(w.regions['region-1'].treasury > t || w.regions['region-1'].foodSupply > f); assert.equal(gold(w), before);
  const v = world(); agree(v, 'defence'); W.declare(v, 'crown-4', {from: 'region-4', to: 'region-2', cause: 'conquest'}); run(v, 1); const [d] = A.accordView(v, 'lord').duties; assert.ok(d); const kept = structuredClone(v);
  assert.throws(() => A.sendAid(v, 'lord', {duty: d.id, gold: 5}), /at least/); assert.throws(() => A.sendAid(v, 'crown-4', {duty: d.id, gold: 100}), /No ally/); A.sendAid(kept, 'lord', {duty: d.id, gold: 100}); run(kept, 40); assert.ok(sworn(kept, 'defence'));
  run(v, A.ACCORD.dutyDays + 1); assert.ok(!sworn(v, 'defence')); assert.equal(v.realmWars.breaches.at(-1).what, 'left an ally to fight alone');
});

test('Right of Absence: nothing binds an absent player, and an absent ally is excused', () => {
  const w = world({present: false}); trust(w, 'crown-2', 'lord', 90); A.offerAccord(w, 'crown-2', {from: 'region-2', to: 'region-1', kind: 'defence'}); run(w, A.ACCORD.answerDays + 1); assert.ok(!sworn(w, 'defence')); assert.ok(!Object.values(w.accords.offers).some(o => o.ruler === 'lord' && o.day <= base.day));
  const v = world(); agree(v, 'defence'); v.accounts.acct.actorId = 'another'; W.declare(v, 'crown-4', {from: 'region-4', to: 'region-2', cause: 'conquest'}); run(v, A.ACCORD.dutyDays + 2); assert.ok(sworn(v, 'defence')); assert.equal(v.realmWars.breaches.length, 0);
});

test('breaking one\'s word costs trust; a new ruler is not bound; nobody else can read the agreement', () => {
  const w = world(), x = agree(w, 'trade'); assert.ok(!JSON.stringify(A.accordView(w, 'crown-4')).includes(x.id)); assert.deepEqual(A.accordView(w, 'npc-1-0').active, []); assert.throws(() => A.breakAccord(w, 'crown-4', x.id), /not an agreement of yours/); assert.throws(() => A.breakAccord(w, 'lord', '__proto__'), /not an agreement/);
  const was = socialTrust(w.actors['crown-2'], 'lord'), v = structuredClone(w); A.breakAccord(w, 'lord', x.id); assert.ok(socialTrust(w.actors['crown-2'], 'lord') < was); v.regions['region-1'].owner = 'crown-1'; run(v, 1); assert.ok(!v.accords.active[x.id]); assert.equal(v.realmWars?.breaches?.length ?? 0, 0);
});

test('crowns settle injuries before they become wars, and the running world stays sound', () => {
  const w = world({player: false}), before = gold(w); W.grieve(w, 'region-3', 'region-2', 80, 'herds'); for (let i = 0; i < 70; i++) tick(w, secret); assert.equal(gold(w), before); assert.deepEqual(auditWorld(w).issues, []);
  assert.ok((w.chronicles?.events ?? []).some(e => e.type === 'accord-redress'), 'redress was paid'); assert.ok(Object.values(w.realmWars.records).every(x => x.status !== 'active'));
});

test('a marriage between ruling houses counts: agreements come easier and war on kin breaks faith', () => {
  const w = world(), offer = {from: 'region-1', to: 'region-2', by: 'lord', ruler: 'crown-2', kind: 'peace'}, apart = A.weigh(w, offer);
  assert.equal(W.kinTie(w, 'region-1', 'region-2'), false); w.actors['crown-2'].spouse = 'lord'; w.actors.lord.spouse = 'crown-2';
  assert.equal(A.weigh(w, offer), apart + 15); assert.equal(A.accordView(w, 'lord').partners.find(p => p.id === 'region-2').kin, true);
  w.protectedHeirs = {h: {heir: 'crown-2', status: 'protected'}}; assert.equal(W.kinTie(w, 'region-1', 'region-2'), false, 'a concealed heir shows nothing'); delete w.protectedHeirs;
  W.declare(w, 'lord', {from: 'region-1', to: 'region-2', cause: 'conquest'}); assert.ok(w.realmWars.breaches.some(b => /own kin/.test(b.what)));
});
