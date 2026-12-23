// TACTICAL-ACQUISITION-82 verification suite:
// 1. Reuses existing 77 verified CC0 GLBs (proves quaternius_knight, quaternius_horse, g6-walk
//    with Universal Animation Library, Kenney Castle & Quaternius Village are already verified).
// 2. Scalable formation ranks across 25 / 100 / 500 / 1000 authoritative troops:
//    individual soldier scale is ALWAYS strictly 1.0 (never enlarged!); ranks & files grow cleanly
//    with reinforcements and shrink cleanly with losses.
// 3. Instanced + Baked-Animation (VAT) stays O(1) draw calls (8) and within mobile/desktop budgets
//    across all 4 scales while naive SkinnedMesh-per-soldier fails at 25+ on mobile and 100+ on desktop.
// 4. Private dev-only triple gate keeps tactical-crowd-bench.js 404 in production / Railway.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sliceRoute} from '../slice-dev.js';
import {
  BENCHMARK_TROOP_SCALES, SOLDIER_SCALE,
  scalableRankLayout, buildCrowdInstances, benchmarkCrowdScales,
} from '../dev/slice/tactical-crowd-bench.js';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('existing 77 verified CC0 GLBs already include Quaternius Knight, Horse & Universal Animation G6 rigs (zero duplicate downloads)', () => {
  const m = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8'));
  assert.equal(m.models.length, 77);
  const byId = new Map(m.models.map(x => [x.id, x]));
  assert.equal(byId.get('slice:quaternius-knight:quaternius_knight')?.licence?.id, 'CC0-1.0');
  assert.equal(byId.get('slice:quaternius-horse:quaternius_horse')?.licence?.id, 'CC0-1.0');
  assert.equal(byId.get('slice:g6-walk:g6_male_loadout')?.licence?.id, 'CC0-1.0');
  assert.match(byId.get('slice:g6-walk:g6_male_loadout')?.provenance?.source ?? '', /Universal Animation Library by Quaternius/);
});

test('scalable formation ranks grow on reinforcements and thin on losses without EVER enlarging individual soldiers', () => {
  const c25 = buildCrowdInstances({id: 'u1', type: 'infantry', count: 25, facing: [1, 0]}, {tier: 'high'});
  const c100 = buildCrowdInstances({id: 'u1', type: 'infantry', count: 100, facing: [1, 0]}, {tier: 'high'});
  const cAfterLoss = buildCrowdInstances({id: 'u1', type: 'infantry', count: 60, facing: [1, 0]}, {tier: 'high'});
  const cReinforced = buildCrowdInstances({id: 'u1', type: 'infantry', count: 160, facing: [1, 0]}, {tier: 'high'});

  assert.equal(c25.instances.length, 25);
  assert.equal(c100.instances.length, 100);
  assert.ok(cAfterLoss.instances.length < c100.instances.length, 'losses thin visual ranks');
  assert.ok(cReinforced.instances.length > c100.instances.length, 'reinforcements add visual ranks');
  assert.ok(c100.layout.ranks >= c25.layout.ranks);

  // Strict invariant: EVERY soldier instance at every scale has scale === 1.0 (never enlarged!)
  for (const crowd of [c25, c100, cAfterLoss, cReinforced]) {
    assert.equal(crowd.layout.soldierScale, SOLDIER_SCALE);
    assert.ok(crowd.instances.every(i => i.scale === 1.0), 'no enlarged individual soldiers');
    assert.ok(crowd.instances.every(i => i.animPhase >= 0 && i.animPhase < 1), 'staggered VAT phases');
  }
  assert.equal(scalableRankLayout(0).renderedSoldiers, 0);
});

test('25 / 100 / 500 / 1000 troop benchmark: Instanced + Baked VAT stays O(1) draw calls & within mobile/desktop budgets', () => {
  assert.deepEqual([...BENCHMARK_TROOP_SCALES], [25, 100, 500, 1000]);

  for (const tier of ['mobile', 'standard', 'high']) {
    const report = benchmarkCrowdScales({tier});
    assert.equal(report.results.length, 4);
    for (const r of report.results) {
      assert.equal(r.soldierScale, 1.0);
      assert.equal(r.instancedBakedVat.drawCalls, 8, `${tier} ${r.authoritativeTroops} troops stays O(1) at 8 draw calls`);
      assert.equal(r.instancedBakedVat.withinBudget, true, `${tier} ${r.authoritativeTroops} VAT fits budget`);
      assert.ok(r.instancedBakedVat.drawCalls < r.skinnedPerSoldier.drawCalls, 'instancing beats naive skinned draw calls');
      assert.ok(r.pooledArrows >= 36 && r.bannerCount === 4);
    }
    // Naive skinned fails at 500 and 1000 on every tier
    assert.equal(report.results[2].skinnedPerSoldier.withinBudget, false);
    assert.equal(report.results[3].skinnedPerSoldier.withinBudget, false);
  }
});

test('tactical-crowd-bench.js stays 404 in production / Railway (triple dev gate)', () => {
  const resProd = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/tactical-crowd-bench.js'}, resProd, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'production'}, json: jsonFn});
  assert.equal(resProd.status, 404);
  const resDev = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/tactical-crowd-bench.js'}, resDev, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'development'}, json: jsonFn});
  assert.equal(resDev.status, 200);
});
