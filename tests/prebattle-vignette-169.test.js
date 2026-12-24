// ROUND 169: Unit tests for prebattle vignette selector, famous heirloom recognition murmurs, and early-join peer reconciliation
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectPrebattleVignette, buildHeirloomMurmurs} from '../dev/slice/prebattle-vignette.js';

const renownedSword = {
  id: 'blade-1',
  type: 'arming_sword',
  name: 'Dawnbreaker of Westmark',
  history: [
    {id: 'e1', event: 'inherited', owner: 'delmont', day: 1, verified: true},
    {id: 'e2', event: 'battle', battleId: 'b1', wielder: 'delmont', outcome: 'victory', day: 20, verified: true},
    {id: 'e3', event: 'battle', battleId: 'b2', wielder: 'delmont', outcome: 'victory', day: 45, verified: true},
    {id: 'e4', event: 'heroic-deed', battleId: 'b2', wielder: 'delmont', deed: 'Bested Harle champion', day: 45, verified: true},
    {id: 'e5', event: 'personal-kill', source: 'personal-combat', battleId: 'b2', wielder: 'delmont', opponent: 'raider-1', day: 45, verified: true},
  ],
};

test('selectPrebattleVignette chooses deterministically from real traits, honors skip & reduced motion, grants zero bonus', () => {
  const actor = {id: 'delmont', rank: 3, professions: ['soldier'], faith: 'Old Faith'};
  const skipped = selectPrebattleVignette(actor, {equippedWeapon: renownedSword, skipRequested: true});
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.combatBonusFromCinematic, 0);

  const v1 = selectPrebattleVignette(actor, {equippedWeapon: renownedSword, battleContext: {battleId: 'b3', role: 'commander'}, seed: 's1'});
  const v2 = selectPrebattleVignette(actor, {equippedWeapon: renownedSword, battleContext: {battleId: 'b3', role: 'commander'}, seed: 's1'});
  assert.deepEqual(v1, v2);
  assert.equal(v1.combatBonusFromCinematic, 0);
  assert.ok(v1.eligible.includes('heirloom_gesture'));
  assert.ok(v1.eligible.includes('troop_address'));
  assert.ok(v1.eligible.includes('prayer'));

  const vNext = selectPrebattleVignette(actor, {equippedWeapon: renownedSword, battleContext: {battleId: 'b3', role: 'commander'}, seed: 's1', lastVignetteId: v1.module.id});
  assert.notEqual(vNext.module.id, v1.module.id, 'must vary eligible vignettes instead of repeating');

  const vReduced = selectPrebattleVignette(actor, {equippedWeapon: renownedSword, reducedMotion: true});
  assert.equal(vReduced.module.camera, 'static_wide_hold');
  assert.equal(vReduced.module.cameraMotion, false);
});

test('buildHeirloomMurmurs only triggers for documented famous weapons with adult witnesses and never fabricates history', () => {
  const plainSword = {id: 'plain-1', type: 'arming_sword', name: 'Iron Blade', history: [{id: 'b', event: 'bought', owner: 'delmont', day: 1}]};
  const none = buildHeirloomMurmurs({id: 'delmont', reputation: 50}, plainSword, [{id: 'g1', name: 'Garrick', age: 28, trust: 40}]);
  assert.equal(none.triggered, false);
  assert.equal(none.reason, 'weapon_not_famous');

  const minorOnly = buildHeirloomMurmurs({id: 'delmont', reputation: 50}, renownedSword, [{id: 'kid', name: 'Page', age: 14, trust: 50}]);
  assert.equal(minorOnly.triggered, false);

  const ok = buildHeirloomMurmurs({id: 'delmont', reputation: 40}, renownedSword, [
    {id: 'g1', name: 'Ser Garrick', age: 30, trust: 35},
    {id: 'g2', name: 'Maren', age: 32, trust: 50},
  ], {seed: 'b3'});
  assert.equal(ok.triggered, true);
  assert.equal(ok.murmurs.length, 2);
  assert.ok(ok.murmurs[0].subtitle.includes('Dawnbreaker of Westmark'));
  assert.equal(ok.murmurs[0].fabricatedHistory, false);
});

test('delmont-showcase.js carries Clive sessionStorage token fix and early-join pendingPeers reconciliation', () => {
  const src = readFileSync(new URL('../dev/slice/delmont-showcase.js', import.meta.url), 'utf8');
  assert.match(src, /sessionStorage\.getItem\('token'\)/);
  assert.match(src, /pendingPeers/);
  assert.match(src, /reconcilePendingPeers/);
  assert.match(src, /ensureKnightTemplate/);
});
