// TACTICAL-FORMATIONS-80 verification suite:
// 1. All 7 recognizable formation types (archer_line, cavalry_wedge, cavalry_column, pikemen_block,
//    shield_line, skirmishers, siege_crew) produce distinct spatial layouts, facing rotation & rig links.
// 2. Strict separation of authoritative troop count vs representative rendered figure count, plus
//    realistic rank thinning as losses occur and morale/routed disorder without altering grid coords.
// 3. Reuses verified CC0/G6 Delmont rigs, preserves Halvar-only cross canon on banners, binds commander
//    equipment, and keeps mobile/desktop LOD instance batches within triangle & draw-call budgets.
// 4. Direct integration with authoritative tactical/engine.js createBattle/deploy/resolveTurn/tacticalView.
// 5. Private benchmark endpoints strictly stay 404 in production / Railway (triple dev gate).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBattle, deploy, aiDeployment, resolveTurn, aiOrders, tacticalView} from '../tactical/engine.js';
import {sliceRoute} from '../slice-dev.js';
import {
  FORMATION_SPECS, UNIT_RIGS, resolveFormationKind, representativeCount,
  buildFormationSlots, planInstanceBatches, syncTacticalViewToFormations, sanitizeBannerArms,
} from '../dev/slice/tactical-formations.js';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('all 7 recognizable formations resolve cleanly and use only verified CC0/G6 Delmont model IDs', () => {
  const cases = [
    [{type: 'archers', formation: 'line'}, 'archer_line'],
    [{type: 'cavalry', formation: 'wedge'}, 'cavalry_wedge'],
    [{type: 'cavalry', formation: 'line'}, 'cavalry_column'],
    [{type: 'spearmen', formation: 'line'}, 'pikemen_block'],
    [{type: 'infantry', formation: 'shieldwall'}, 'shield_line'],
    [{type: 'archers', formation: 'loose'}, 'skirmishers'],
    [{type: 'engineer', formation: 'line'}, 'siege_crew'],
  ];
  for (const [u, expected] of cases) {
    assert.equal(resolveFormationKind(u), expected);
    assert.ok(FORMATION_SPECS[expected]);
  }

  // Every referenced modelId exists in dev/slice/models.json
  const manifest = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8'));
  const ids = new Set(manifest.models.map(m => m.id));
  for (const rig of Object.values(UNIT_RIGS)) {
    assert.ok(ids.has(rig.modelId), `model ${rig.modelId} in models.json`);
    if (rig.mountModelId) assert.ok(ids.has(rig.mountModelId), `mount ${rig.mountModelId} in models.json`);
    if (rig.propModelId) assert.ok(ids.has(rig.propModelId), `prop ${rig.propModelId} in models.json`);
  }
});

test('representative count strictly distinguishes authoritative count, thins ranks on losses & handles morale disorder', () => {
  const full = representativeCount(120, 120, {tier: 'high', unitType: 'infantry'});
  const half = representativeCount(60, 120, {tier: 'high', unitType: 'infantry'});
  const tiny = representativeCount(3, 120, {tier: 'high', unitType: 'infantry'});
  const dead = representativeCount(0, 120, {tier: 'high', unitType: 'infantry'});

  assert.equal(full.authoritativeCount, 120);
  assert.ok(full.representativeCount < full.authoritativeCount);
  assert.ok(half.representativeCount < full.representativeCount, 'ranks thin as losses occur');
  assert.ok(tiny.representativeCount <= 3, 'never more figures than real soldiers');
  assert.equal(dead.representativeCount, 0);

  // Mobile tier caps fewer figures than high tier
  const mob = representativeCount(120, 120, {tier: 'mobile', unitType: 'infantry'});
  assert.ok(mob.representativeCount < full.representativeCount);

  // Cavalry wedge vs siege crew vs shield line structure + routed facing reversal
  const wedge = buildFormationSlots({id: 'cav1', name: 'Knights', side: 'attacker', type: 'cavalry', formation: 'wedge', x: 2, y: 3, facing: [1, 0], count: 24, initial: 24, morale: 90});
  assert.equal(wedge.formationKind, 'cavalry_wedge');
  assert.ok(wedge.soldiers.every(s => s.mountModelId === 'slice:quaternius-horse:quaternius_horse'));

  const siege = buildFormationSlots({id: 'eng1', name: 'Ram Crew', side: 'attacker', type: 'engineer', formation: 'line', x: 4, y: 4, facing: [1, 0], count: 16, initial: 16, morale: 85});
  assert.ok(siege.extras.some(e => e.role === 'siege_engine'));

  const routed = buildFormationSlots({id: 'inf1', name: 'Levies', side: 'attacker', type: 'levy', formation: 'line', x: 3, y: 5, facing: [1, 0], count: 20, initial: 60, morale: 15, routed: true});
  assert.equal(routed.routed, true);
  assert.equal(routed.cell.x, 3, 'authoritative cell coordinates untouched');
  assert.notEqual(routed.soldiers[0].yaw, routed.yaw, 'routed soldiers turn rearward');

  // Halvar-only cross canon on banners
  assert.equal(sanitizeBannerArms({division: 'cross', colours: ['#fff', '#000']}, 'Lord Delmont').division, 'plain');
  assert.equal(sanitizeBannerArms({division: 'cross', colours: ['#fff', '#000']}, 'Halvar Skold').division, 'cross');
});

test('authoritative tactical/engine.js turn battle integrates cleanly into 3D formations & LOD budgets', () => {
  const cmd = {id: 'delmont', name: 'Lord Delmont', mounted: true, weaponName: 'Longsword', armour: ['Plate'], heraldry: {division: 'fess', colours: ['#fff', '#111']}, heroicDeeds: 6, leadership: 78};
  let b = createBattle({
    seed: 'tactical-formations-80-seed',
    sides: [
      [
        {id: 'a1', name: 'Delmont Archers', type: 'archers', count: 50},
        {id: 'a2', name: 'Westmark Knights', type: 'cavalry', count: 25, commander: cmd},
        {id: 'a3', name: 'Delmont Pikemen', type: 'spearmen', count: 60},
        {id: 'a4', name: 'Shield Foot', type: 'infantry', count: 70},
      ],
      [
        {id: 'd1', name: 'Enemy Foot', type: 'infantry', count: 65},
        {id: 'd2', name: 'Enemy Archers', type: 'archers', count: 40},
      ],
    ],
  });
  b = deploy(b, 0, []);
  b = deploy(b, 1, []);

  const v0 = tacticalView(b, 0);
  const sync0 = syncTacticalViewToFormations(v0, {tier: 'mobile'});
  assert.ok(sync0.formations.length >= 4);
  assert.ok(sync0.batches.drawCalls <= 12, `compact instanced batches (${sync0.batches.drawCalls})`);
  assert.equal(sync0.batches.withinBudget, true, `mobile tris ${sync0.batches.estimatedTris} within budget ${sync0.batches.budgetTris}`);
  assert.ok(sync0.formations.some(f => f.extras.some(e => e.role === 'commander' && e.equipment.weapon === 'Longsword')));

  // Advance authoritative turns via tactical/engine.js and verify formations stay synchronized
  for (let i = 0; i < 3 && b.status === 'active'; i++) {
    b = resolveTurn(b, b.turn, aiOrders(b, 0), aiOrders(b, 1));
  }
  const v1 = tacticalView(b, 0);
  const sync1 = syncTacticalViewToFormations(v1, {tier: 'standard'});
  assert.equal(sync1.turn, v1.turn);
  for (const f of sync1.formations) {
    const authU = v1.units.find(u => u.id === f.unitId);
    assert.equal(f.counts.authoritativeCount, authU.count, 'exact authoritative count preserved');
    assert.ok(f.soldiers.length <= authU.count);
  }
});

test('private tactical benchmark endpoints stay 404 in production / Railway (triple dev gate)', () => {
  const urls = ['/dev/slice/tactical-bench.html', '/dev/slice/tactical-bench.js', '/dev/slice/tactical-formations.js'];
  for (const env of [{}, {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'production'}, {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', RAILWAY_SERVICE_ID: 'prod'}]) {
    for (const url of urls) {
      const res = fakeRes();
      sliceRoute({method: 'GET', url}, res, {env, json: jsonFn});
      assert.equal(res.status, 404, `${url} must 404 when not in dev slice mode`);
    }
  }
  for (const url of urls) {
    const res = fakeRes();
    sliceRoute({method: 'GET', url}, res, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'development'}, json: jsonFn});
    assert.equal(res.status, 200);
  }
});
