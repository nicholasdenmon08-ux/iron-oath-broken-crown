import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, totalGold, code} from './society-fixture.js';
import {relationshipAction, relationshipPreference, relationshipView, publicRelationships, relationshipTick} from '../relationships.js';
import {grantItem} from '../possessions.js';
import {socialTrust} from '../social-memory.js';

test('friendship uses existing trust stores; NPCs decline with a reason until trust is earned', () => {
  const w = fixture();
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'befriend', other: 'smith'})), 'trust');
  w.actors.smith.trust.player = 70; w.actors.smith.relationships.player = {trust: 70};
  relationshipAction(w, 'player', {action: 'befriend', other: 'smith'});
  assert.equal(w.actors.player.relationships.smith.bond, 'friend');
  assert.equal(w.actors.smith.relationships.player.bond, 'friend');
  assert.ok(socialTrust(w.actors.smith, 'player') > 70);
  assert.equal(w.society.relationships === undefined ? 0 : Object.keys(w.society.relationships.requests).length, 0);
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'befriend', other: 'smith'})), 'duplicate');
});

test('player-to-player friendship needs acceptance; requests expire', () => {
  const w = fixture();
  w.actors.smith.kind = 'player';
  const r = relationshipAction(w, 'player', {action: 'befriend', other: 'smith'});
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'accept', request: r.id})), 'authority');
  relationshipAction(w, 'smith', {action: 'accept', request: r.id});
  assert.equal(w.actors.player.relationships.smith.bond, 'friend');
  const r2 = relationshipAction(w, 'farmer', {action: 'befriend', other: 'smith'});
  w.day += 20; relationshipTick(w);
  assert.equal(r2.status, 'expired');
});

test('minors: no adult friendships, rivalries or introductions; gifts only within the family', () => {
  const w = fixture();
  assert.equal(code(() => relationshipAction(w, 'smith', {action: 'befriend', other: 'child'})), 'minor');
  assert.equal(code(() => relationshipAction(w, 'smith', {action: 'rival', other: 'child'})), 'minor');
  assert.equal(code(() => relationshipAction(w, 'smith', {action: 'gift', other: 'child', gold: 5})), 'minor');
  relationshipAction(w, 'boss', {action: 'gift', other: 'child', gold: 5});
  assert.equal(w.actors.child.gold, 505);
});

test('gifts move real gold and real items, conserve money, once a day, refused by rivals', () => {
  const w = fixture(), before = totalGold(w);
  const r = relationshipAction(w, 'player', {action: 'gift', other: 'smith', gold: 30});
  assert.equal(r.trustGain, 4);
  assert.equal(totalGold(w), before);
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'gift', other: 'smith', gold: 1})), 'rested');
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'gift', other: 'farmer', gold: 100000})), 'amount');
  const key = grantItem(w.actors.player, 'forge_hammer'); w.actors.player.inventory = {forge_hammer: 1};
  w.day++;
  relationshipAction(w, 'player', {action: 'gift', other: 'smith', item: key});
  assert.ok(w.actors.smith.items[key]); assert.ok(!w.actors.player.items[key]);
  assert.equal(w.actors.smith.inventory.forge_hammer, 1); assert.equal(w.actors.player.inventory.forge_hammer, 0);
  assert.equal(w.actors.smith.items[key].history.at(-1).event, 'gift');
  relationshipAction(w, 'farmer', {action: 'rival', other: 'player'});
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'gift', other: 'farmer', gold: 5})), 'rival');
  relationshipAction(w, 'farmer', {action: 'reconcile', other: 'player'});
  relationshipAction(w, 'player', {action: 'gift', other: 'farmer', gold: 5});
});

test('introductions require trust in the introducer and player opt-in', () => {
  const w = fixture();
  for (const x of ['smith', 'farmer']) { w.actors[x].trust.boss = 80; w.actors[x].relationships.boss = {trust: 80}; }
  relationshipAction(w, 'boss', {action: 'introduce', other: 'smith', to: 'farmer'});
  assert.ok(socialTrust(w.actors.smith, 'farmer') >= 48);
  assert.equal(w.actors.smith.travelContacts.farmer.kind, 'introduction');
  assert.equal(code(() => relationshipAction(w, 'boss', {action: 'introduce', other: 'smith', to: 'farmer'})), 'duplicate');
  w.actors.player.trust.boss = 80;
  assert.equal(code(() => relationshipAction(w, 'boss', {action: 'introduce', other: 'player', to: 'farmer'})), 'consent');
  relationshipPreference(w, 'player', {acceptIntroductions: true});
  relationshipAction(w, 'boss', {action: 'introduce', other: 'player', to: 'farmer'});
  w.actors.master.trust.smith = 20;
  assert.equal(code(() => relationshipAction(w, 'smith', {action: 'introduce', other: 'master', to: 'boss'})), 'trust');
});

test('privacy: rivalries and unacknowledged friendships never appear in public views; protected heirs hidden', () => {
  const w = fixture();
  w.actors.smith.trust.player = 70;
  relationshipAction(w, 'player', {action: 'befriend', other: 'smith'});
  relationshipAction(w, 'player', {action: 'rival', other: 'farmer'});
  assert.deepEqual(publicRelationships(w, 'master', 'player').friends, []);
  relationshipAction(w, 'player', {action: 'acknowledge', other: 'smith', public: true});
  assert.deepEqual(publicRelationships(w, 'master', 'player').friends, [], 'both must acknowledge');
  relationshipAction(w, 'smith', {action: 'acknowledge', other: 'player', public: true});
  assert.deepEqual(publicRelationships(w, 'master', 'player').friends, [{id: 'smith', name: 'SMITH'}]);
  const pub = JSON.stringify(publicRelationships(w, 'master', 'player'));
  assert.ok(!pub.includes('farmer') && !pub.includes('trust') && !pub.includes('rival'));
  assert.equal(relationshipView(w, 'player').bonds.length, 2);
  w.protectedHeirs = {h: {heir: 'smith', parent: 'boss', guardian: 'boss', status: 'protected'}};
  assert.deepEqual(publicRelationships(w, 'master', 'player').friends, []);
  assert.equal(code(() => relationshipAction(w, 'master', {action: 'gift', other: 'smith', gold: 1})), 'unavailable');
});

test('blocked accounts cannot befriend or gift', () => {
  const w = fixture();
  w.actors.smith.kind = 'player'; w.actors.smith.accountId = 'acc-s';
  w.accounts['acc-s'] = {id: 'acc-s', ageBand: 'adult', actorId: 'smith', blocked: ['acc-p']};
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'befriend', other: 'smith'})), 'blocked');
  assert.equal(code(() => relationshipAction(w, 'player', {action: 'gift', other: 'smith', gold: 1})), 'blocked');
});
