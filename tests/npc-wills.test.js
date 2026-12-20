// NPC wills: written autonomously, honoured at death, conserving every coin; players' wills are never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, death} from '../world.js';
import {reviewWill, executorFor, SPOUSE_SHARE} from '../wills.js';
import {lifeAimTick} from '../ambition.js';
import {advancementAction} from '../advancement.js';

const family = () => {
  const w = seedWorld(); w.day = 100;
  const p = Object.assign(w.actors['npc-0-1'], {age: 50, gold: 900, trust: {}});
  const s = Object.assign(w.actors['npc-0-2'], {age: 48, spouse: p.id}); p.spouse = s.id;
  const elder = Object.assign(w.actors['npc-0-3'], {age: 25, parentIds: [p.id, s.id]});
  const younger = Object.assign(w.actors['npc-0-4'], {age: 20, parentIds: [p.id, s.id]});
  const total = () => Object.values(w.actors).reduce((n, a) => n + (a.gold ?? 0), 0) + Object.values(w.regions).reduce((n, r) => n + (r.treasury ?? 0), 0);
  return {w, p, s, elder, younger, total};
};

test('an NPC names the child they trust most, leaves a third to the spouse, and death honours it with gold conserved', () => {
  const {w, p, s, elder, younger, total} = family();
  p.trust[younger.id] = 40; p.trust[elder.id] = 5;
  const will = reviewWill(w, p);
  assert.equal(will.heir, younger.id); assert.equal(will.basis, 'most trusted child'); assert.equal(will.spouse, s.id);
  const before = total(), sGold = s.gold, yGold = younger.gold, eGold = elder.gold;
  death(w, p.id);
  assert.equal(s.gold - sGold, Math.floor(900 * SPOUSE_SHARE));
  assert.equal(younger.gold - yGold, 900 - Math.floor(900 * SPOUSE_SHARE));
  assert.equal(elder.gold, eGold);
  assert.equal(p.gold, 0); assert.equal(total(), before);
  assert.equal(p.willHonoured.heir, younger.id);
});

test('without a will, or with a dead heir, the eldest child inherits everything as before', () => {
  const {w, p, elder, younger} = family();
  assert.equal(executorFor(w, p).heir.id, elder.id);
  p.trust[younger.id] = 40; reviewWill(w, p); younger.alive = false;
  const ex = executorFor(w, p); assert.equal(ex.heir.id, elder.id); assert.equal(ex.spouse, null);
});

test('a childless NPC leaves the purse to a living spouse instead of escheat', () => {
  const {w, p, s, elder, younger, total} = family();
  elder.parentIds = []; younger.parentIds = [];
  assert.equal(reviewWill(w, p).basis, 'spouse');
  const before = total(), sGold = s.gold; death(w, p.id);
  assert.equal(s.gold - sGold, 900); assert.equal(p.escheated, undefined); assert.equal(total(), before);
});

test('players write their own wills: the autonomous system never writes or revises one, and a player\'s will chooses among their children', () => {
  const {w, p, elder, younger} = family();
  Object.assign(p, {kind: 'player', accountId: 'acct-1'});
  for (let d = 0; d < 7; d++) { w.day = 100 + d; lifeAimTick(w); }
  assert.equal(w.advancement?.wills?.[p.id], undefined);
  advancementAction(w, p.id, {action: 'will', other: younger.id});
  const mine = structuredClone(w.advancement.wills[p.id]);
  p.kind = 'npc'; delete p.accountId; p.trust[elder.id] = 90; reviewWill(w, p);
  assert.deepEqual(w.advancement.wills[p.id], mine, 'a player-written will is left as written');
  assert.equal(executorFor(w, p).heir.id, younger.id); assert.equal(executorFor(w, p).spouse, null);
});

test('NPCs of 35 or more write wills through the weekly review; younger ones do not', () => {
  const {w, p} = family(); const young = Object.assign(w.actors['npc-0-5'], {age: 20});
  for (let d = 0; d < 7; d++) { w.day = 100 + d; lifeAimTick(w); }
  assert.ok(w.advancement.wills[p.id]?.npc); assert.equal(w.advancement.wills[young.id], undefined);
});
