// TACTICAL-ACQUISITION-82 (DEV / PRIVATE BENCHMARK — PROVISIONAL):
// Evaluates Skinned-per-soldier vs Instanced + Baked-Animation (VAT) crowd rendering across
// 25 / 100 / 500 / 1000 authoritative troops. Scales formation ranks & files dynamically on
// authoritative counts, losses, and reinforcements — NEVER enlarging individual soldiers (scale === 1.0).
// Browser- & Node-safe deterministic hash (replaces node:crypto so dev/slice/tactical-bench.html runs natively in browsers).
import {UNIT_RIGS, FORMATION_SPECS} from './tactical-formations.js';
import {PROJECTILE_POOL_CAPS} from './tactical-combat-fx.js';

export const TACTICAL_CROWD_VERSION = 1;
export const BENCHMARK_TROOP_SCALES = Object.freeze([25, 100, 500, 1000]);
export const SOLDIER_SCALE = 1.0; // Invariant: individual soldiers are NEVER scaled up to represent larger forces.

export const CROWD_TIER_LIMITS = Object.freeze({
  mobile:   {maxRenderedSoldiers: 120, maxDrawCalls: 24, maxTris: 180000, lodTris: {high: 2800, mid: 950, low: 320}},
  standard: {maxRenderedSoldiers: 260, maxDrawCalls: 40, maxTris: 420000, lodTris: {high: 3702, mid: 1200, low: 420}},
  high:     {maxRenderedSoldiers: 450, maxDrawCalls: 64, maxTris: 850000, lodTris: {high: 3776, mid: 1400, low: 500}},
});

const hash = s => {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 2 ** 32;
};

// Compute scalable rank/file count & representative soldier budget for an authoritative troop count.
export function scalableRankLayout(authoritativeCount, {tier = 'standard', formationKind = 'shield_line', mode = 'instanced-baked-vat'} = {}) {
  const auth = Math.max(0, Math.floor(Number(authoritativeCount ?? 0)));
  const lim = CROWD_TIER_LIMITS[tier] ?? CROWD_TIER_LIMITS.standard;
  const spec = FORMATION_SPECS[formationKind] ?? FORMATION_SPECS.shield_line;
  if (auth <= 0) {
    return {authoritativeCount: 0, renderedSoldiers: 0, soldierScale: SOLDIER_SCALE, ranks: 0, files: 0, soldiersPerFigure: 1, mode};
  }
  // In instanced-baked-vat mode we render up to 1:1 for small units (25-100) and scale smoothly up to tier cap
  const rendered = mode === 'skinned'
    ? Math.min(auth, tier === 'mobile' ? 24 : (tier === 'standard' ? 48 : 80))
    : Math.min(auth, lim.maxRenderedSoldiers);
  // Grow both files (frontage) and ranks (depth) cleanly as rendered count rises; never enlarge soldier mesh!
  const baseCols = spec.cols;
  const files = Math.min(rendered, Math.max(baseCols, Math.ceil(Math.sqrt(rendered * 1.8))));
  const ranks = Math.ceil(rendered / Math.max(1, files));
  return {
    authoritativeCount: auth,
    renderedSoldiers: rendered,
    soldierScale: SOLDIER_SCALE,
    ranks,
    files,
    soldiersPerFigure: Number((auth / rendered).toFixed(2)),
    mode,
  };
}

// Build instanced transformation + per-instance VAT animation phase array for a crowd formation.
// Updates cleanly on losses (shrinks active instances from rear) and reinforcements (appends rear ranks).
export function buildCrowdInstances(unit, {tier = 'standard', formationKind = 'shield_line', center = {x: 0, z: 0}} = {}) {
  const layout = scalableRankLayout(unit.count, {tier, formationKind, mode: 'instanced-baked-vat'});
  const spec = FORMATION_SPECS[formationKind] ?? FORMATION_SPECS.shield_line;
  const rig = UNIT_RIGS[unit.type] ?? UNIT_RIGS.infantry;
  const [fx, fy] = Array.isArray(unit.facing) && unit.facing.length === 2 ? unit.facing : [1, 0];
  const yaw = Math.atan2(fx, fy);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);

  const instances = [];
  for (let k = 0; k < layout.renderedSoldiers; k++) {
    const rank = Math.floor(k / layout.files);
    const file = k % layout.files;
    const rowCols = Math.min(layout.files, layout.renderedSoldiers - rank * layout.files);
    const lx = (file - (rowCols - 1) / 2) * spec.colGap + (rank % 2 ? spec.stagger : 0);
    const lz = -rank * spec.rowGap;
    instances.push({
      index: k, rank, file,
      x: Number((center.x + lx * cos + lz * sin).toFixed(3)),
      z: Number((center.z - lx * sin + lz * cos).toFixed(3)),
      yaw: Number(yaw.toFixed(3)),
      scale: SOLDIER_SCALE,
      // Staggered baked-animation phase [0, 1) so soldiers move organically rather than in robotic lockstep
      animPhase: Number(hash(`${unit.id ?? 'u'}:phase:${k}`).toFixed(3)),
    });
  }
  return {
    unitId: unit.id ?? 'crowd',
    modelId: rig.modelId,
    mountModelId: rig.mountModelId ?? null,
    layout,
    instances,
  };
}

// Compare Skinned-per-soldier vs Instanced + Baked-Animation (VAT) across 25 / 100 / 500 / 1000 troops
// including pooled arrows (1 instanced draw call) + heraldry banners (1 instanced draw call).
export function benchmarkCrowdScales({tier = 'standard', scales = BENCHMARK_TROOP_SCALES} = {}) {
  const lim = CROWD_TIER_LIMITS[tier] ?? CROWD_TIER_LIMITS.standard;
  const arrows = PROJECTILE_POOL_CAPS[tier] ?? PROJECTILE_POOL_CAPS.standard;
  const results = [];

  for (const totalTroops of scales) {
    // Split total authoritative troops realistically across 4 battlefield formations:
    // 35% shield infantry, 25% pikemen, 25% archers, 15% cavalry
    const splits = [
      {type: 'infantry', kind: 'shield_line', count: Math.round(totalTroops * 0.35), archetypes: 1},
      {type: 'spearmen', kind: 'pikemen_block', count: Math.round(totalTroops * 0.25), archetypes: 1},
      {type: 'archers', kind: 'archer_line', count: Math.round(totalTroops * 0.25), archetypes: 1},
      {type: 'cavalry', kind: 'cavalry_wedge', count: Math.max(1, totalTroops - Math.round(totalTroops * 0.85)), archetypes: 2}, // rider + horse
    ];

    // 1. Instanced + Baked Animation (VAT) with 3-band LOD (near 20% high, mid 35% mid, far 45% low)
    const vatLayout = scalableRankLayout(totalTroops, {tier, mode: 'instanced-baked-vat'});
    const vatSoldiers = vatLayout.renderedSoldiers;
    const cavSoldiers = Math.max(1, Math.round(vatSoldiers * 0.15));
    const vatSoldierTris = Math.round(
      vatSoldiers * (0.20 * lim.lodTris.high + 0.35 * lim.lodTris.mid + 0.45 * lim.lodTris.low) +
      cavSoldiers * 690 + arrows * 24 + 4 * 68,
    );
    // Draw calls: 4 unit archetypes + 1 horse batch + 1 instanced arrow pool + 1 instanced banner batch + 1 terrain = 8 draw calls (O(1)!)
    const vatDrawCalls = 8;

    // 2. Naive SkinnedMesh-per-soldier (each soldier = 1 skinned mesh + 1 horse if mounted + CPU bone matrix palette)
    const skinnedSoldiers = Math.min(totalTroops, vatSoldiers);
    const skinnedDrawCalls = skinnedSoldiers + cavSoldiers + 6; // O(N) draw calls!
    const skinnedTris = skinnedSoldiers * 3702 + cavSoldiers * 690 + arrows * 24 + 4 * 68;

    results.push({
      tier,
      authoritativeTroops: totalTroops,
      soldierScale: SOLDIER_SCALE,
      pooledArrows: arrows,
      bannerCount: 4,
      instancedBakedVat: {
        renderedSoldiers: vatSoldiers,
        ranks: vatLayout.ranks,
        files: vatLayout.files,
        drawCalls: vatDrawCalls,
        estimatedTris: vatSoldierTris,
        withinBudget: vatDrawCalls <= lim.maxDrawCalls && vatSoldierTris <= lim.maxTris,
      },
      skinnedPerSoldier: {
        renderedSoldiers: skinnedSoldiers,
        drawCalls: skinnedDrawCalls,
        estimatedTris: skinnedTris,
        withinBudget: skinnedDrawCalls <= lim.maxDrawCalls && skinnedTris <= lim.maxTris,
      },
      recommended: 'instanced-baked-vat',
    });
  }
  return {v: TACTICAL_CROWD_VERSION, tier, limits: lim, results};
}
