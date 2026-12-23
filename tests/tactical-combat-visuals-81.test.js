// TACTICAL-COMBAT-VISUALS-81 verification suite:
// 1. Archer volley vs shield infantry + cavalry movement synchronized strictly to real
//    tactical/engine.js resolved turn events (ZERO independent client damage!).
// 2. Pooled parabolic arrow projectiles: fixed pool capacity (zero heap growth), arc peak > start/end,
//    automatic recycle on impact, mobile pool cap <= 36.
// 3. Weapon-specific attack/defense/move animation cues + commander special equipment/abilities vs
//    realm/house livery distinction (Halvar-only cross canon preserved).
// 4. Commander rally ability FX and private dev-only triple gate (404 in production / Railway).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattle, deploy, resolveTurn, tacticalView, WIDTH, HEIGHT} from '../tactical/engine.js';
import {sliceRoute} from '../slice-dev.js';
import {
  PROJECTILE_POOL_CAPS, animationCueFor, extractVisualIdentity,
  createProjectilePool, buildTurnReplayTimeline,
} from '../dev/slice/tactical-combat-fx.js';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('first benchmark: authoritative archer volley vs shield infantry + cavalry movement synchronized strictly to server turn', () => {
  const cmd = {id: 'delmont', name: 'Lord Delmont', mounted: true, weaponName: 'Valyrian Blade', armour: ['Plate'], heroicDeeds: 10, leadership: 80, heraldry: {division: 'fess', colours: ['#ffffff', '#111111']}};
  let b = createBattle({
    seed: 'combat-visuals-81-bench',
    sides: [
      [
        {id: 'arc', name: 'Delmont Archers', type: 'archers', count: 50},
        {id: 'cav', name: 'Westmark Knights', type: 'cavalry', count: 25, commander: cmd},
      ],
      [
        {id: 'inf', name: 'Shield Foot', type: 'infantry', count: 70, formation: 'shieldwall'},
      ],
    ],
  });
  b = deploy(deploy(b, 0, []), 1, []);
  b.terrain = Array(WIDTH * HEIGHT).fill('plain');
  b.units.find(u => u.id === 'arc').x = 2; b.units.find(u => u.id === 'arc').y = 4;
  b.units.find(u => u.id === 'cav').x = 2; b.units.find(u => u.id === 'cav').y = 2;
  b.units.find(u => u.id === 'inf').x = 5; b.units.find(u => u.id === 'inf').y = 4;

  const beforeView = tacticalView(b, 0);
  const next = resolveTurn(
    b, 1,
    [{unit: 'arc', kind: 'attack', target: 'inf'}, {unit: 'cav', kind: 'move', x: 4, y: 2}],
    [{unit: 'inf', kind: 'brace'}],
  );
  const afterView = tacticalView(next, 0);

  const replay = buildTurnReplayTimeline(beforeView, afterView, {tier: 'mobile', cellSize: 10});

  // Verify cavalry movement cue
  const cavMove = replay.cues.find(c => c.kind === 'move' && c.unitId === 'cav');
  assert.ok(cavMove, 'cavalry movement cue generated');
  assert.equal(cavMove.animation.pose, 'gallop');
  assert.equal(cavMove.animation.mountClip, 'Run');

  // Verify visible arrow volley cue with pooled projectiles
  const volley = replay.cues.find(c => c.kind === 'volley' && c.attackerId === 'arc' && c.targetId === 'inf');
  assert.ok(volley, 'archer volley cue generated');
  assert.equal(volley.projectileKind, 'arrow');
  assert.ok(volley.projectileCount >= 4 && volley.projectileCount <= PROJECTILE_POOL_CAPS.mobile);
  assert.equal(volley.attackerAnim.pose, 'bow_loose');
  assert.equal(volley.defenderAnim.pose, 'shield_brace');

  // Verify authoritative casualty delta matches server 1:1 (ZERO independent client damage!)
  const authBefore = beforeView.units.find(u => u.id === 'inf').count;
  const authAfter = afterView.units.find(u => u.id === 'inf').count;
  const expectedLosses = authBefore - authAfter;
  assert.ok(expectedLosses > 0, 'authoritative volley inflicted losses');
  const cas = replay.cues.find(c => c.kind === 'casualty' && c.unitId === 'inf');
  assert.equal(cas.authoritativeLosses, expectedLosses);
  assert.equal(cas.authoritativeRemaining, authAfter);

  // Step projectile pool through mid-flight and post-impact recycle
  const midActive = replay._pool.step(640);
  assert.ok(midActive > 0, 'arrows visibly in flight mid-volley');
  const midArrow = replay._pool.slots.find(s => s.active);
  assert.ok(midArrow.y > 4.0, `parabolic arc lifts arrows aloft (y=${midArrow.y.toFixed(2)})`);
  const endActive = replay._pool.step(2000);
  assert.equal(endActive, 0, 'all pooled projectiles recycled after impact');
});

test('weapon-specific animations, commander special equipment/abilities & realm livery distinction', () => {
  assert.equal(animationCueFor('spearmen', 'defense').pose, 'pike_brace');
  assert.equal(animationCueFor('cavalry', 'charge').pose, 'lance_charge');
  assert.equal(animationCueFor('engineer', 'siege').pose, 'ram_strike');

  const id = extractVisualIdentity(
    {kit: {owner: 'Lord Delmont', tier: 'fine', colours: ['#fff', '#000'], division: 'cross', charge: 'crescent'}},
    {id: 'delmont', name: 'Lord Delmont', mounted: true, weapon: 'Longsword', armour: ['Plate'], heroicDeeds: 8, heraldry: {division: 'fess', colours: ['#fff', '#000']}},
  );
  assert.equal(id.livery.arms.division, 'plain', 'unauthorized cross omitted from livery');
  assert.equal(id.commander.weapon, 'Longsword');
  assert.equal(id.commander.renownedAura, true);

  // Fixed projectile pool never exceeds tier cap even on huge volley
  const mobPool = createProjectilePool('mobile');
  const spawned = mobPool.spawnVolley({fromSlots: [{x: 0, z: 0}], toSlots: [{x: 30, z: 0}], desiredCount: 200});
  assert.equal(spawned, PROJECTILE_POOL_CAPS.mobile);
});

test('commander heroic rally cue & private dev-only triple gate for tactical-combat-fx.js', () => {
  const before = {turn: 1, units: [{id: 'a', name: 'Guard', type: 'cavalry', x: 2, y: 2, count: 20, initial: 20, morale: 90}, {id: 'b', name: 'Foot', type: 'infantry', x: 3, y: 2, count: 40, initial: 50, morale: 15, routed: true}]};
  const after = {turn: 2, units: [{id: 'a', name: 'Guard', type: 'cavalry', x: 2, y: 2, count: 20, initial: 20, morale: 90}, {id: 'b', name: 'Foot', type: 'infantry', x: 3, y: 2, count: 40, initial: 50, morale: 45, routed: false}], log: [{turn: 1, events: ['Lord Delmont rallied Foot'], actions: [{kind: 'heroic-rally', commander: 'delmont', target: 'b'}]}]};
  const replay = buildTurnReplayTimeline(before, after, {tier: 'standard'});
  assert.ok(replay.cues.some(c => c.kind === 'ability_rally' && c.commanderId === 'delmont' && c.targetUnitId === 'b'));

  // Triple dev gate keeps tactical-combat-fx.js 404 in production/Railway
  const resProd = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/tactical-combat-fx.js'}, resProd, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'production'}, json: jsonFn});
  assert.equal(resProd.status, 404);
  const resDev = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/tactical-combat-fx.js'}, resDev, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'development'}, json: jsonFn});
  assert.equal(resDev.status, 200);
});
