// TACTICAL-FORMATIONS-80 (DEV / PRIVATE BENCHMARK — PROVISIONAL):
// Pure, renderer-agnostic tactical formation layout, casualty rank-thinning, commander/arms mapping,
// and instanced/LOD budget engine consuming the authoritative tactical/engine.js tacticalView.
// Strictly distinguishes authoritative troop counts from representative visual soldier counts.
import {createHash} from 'node:crypto';
import {resolveSceneAssetId} from './asset-integration.js';

export const TACTICAL_FORMATIONS_VERSION = 1;

export const TIER_CAPS = Object.freeze({
  mobile: {maxFiguresPerUnit: 6, maxBattleTris: 65000, lodNear: 12, lodMid: 28},
  standard: {maxFiguresPerUnit: 14, maxBattleTris: 140000, lodNear: 24, lodMid: 50},
  high: {maxFiguresPerUnit: 20, maxBattleTris: 220000, lodNear: 36, lodMid: 72},
});

// Reuse verified CC0/G6 Delmont rigs from dev/slice/models.json (zero new assets/spend)
export const UNIT_RIGS = Object.freeze({
  archers: {modelId: 'slice:g6-walk:g6_male_soldier_medium', tris: 3702, mounted: false},
  crossbow: {modelId: 'slice:g6-walk:g6_male_soldier_medium', tris: 3702, mounted: false},
  spearmen: {modelId: 'slice:g6-walk:g6_male_guard_heavy', tris: 3702, mounted: false},
  infantry: {modelId: 'slice:g6-walk:g6_male_loadout', tris: 3776, mounted: false},
  guard: {modelId: 'slice:g6-walk:g6_male_guard_heavy', tris: 3702, mounted: false},
  levy: {modelId: 'slice:g6-walk:g6_male_villager_a', tris: 2794, mounted: false},
  cavalry: {modelId: 'slice:g6-walk:g6_male_guard_heavy', mountModelId: 'slice:quaternius-horse:quaternius_horse', tris: 4392, mounted: true},
  lightCavalry: {modelId: 'slice:g6-walk:g6_male_soldier_medium', mountModelId: 'slice:quaternius-horse:quaternius_horse', tris: 4392, mounted: true},
  engineer: {modelId: 'slice:g6-walk:g6_male_villager_a', propModelId: 'slice:quaternius-village:cart', tris: 2794, mounted: false},
});

export const FORMATION_SPECS = Object.freeze({
  archer_line:    {label: 'Archer Line',    pattern: 'line',     cols: 8, colGap: 1.05, rowGap: 1.35, stagger: 0.45},
  cavalry_wedge:  {label: 'Cavalry Wedge',  pattern: 'wedge',    cols: 5, colGap: 1.85, rowGap: 2.15, stagger: 0},
  cavalry_column: {label: 'Cavalry Column', pattern: 'column',   cols: 2, colGap: 1.75, rowGap: 2.25, stagger: 0},
  pikemen_block:  {label: 'Pikemen Block',  pattern: 'block',    cols: 4, colGap: 0.85, rowGap: 0.92, stagger: 0},
  shield_line:    {label: 'Shield Line',    pattern: 'shield',   cols: 7, colGap: 0.72, rowGap: 0.95, stagger: 0},
  skirmishers:    {label: 'Skirmishers',    pattern: 'skirmish', cols: 5, colGap: 1.65, rowGap: 1.55, stagger: 0.6},
  siege_crew:     {label: 'Siege Crew',     pattern: 'siege',    cols: 2, colGap: 2.2,  rowGap: 1.3,  stagger: 0},
});

const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;

// Map authoritative tactical/engine.js (unit.type + unit.formation) into one of the 7 visual formation specs.
export function resolveFormationKind(unit) {
  const type = String(unit?.type ?? 'infantry');
  const form = String(unit?.formation ?? 'line');
  if (type === 'engineer') return 'siege_crew';
  if (type === 'cavalry' || type === 'lightCavalry') {
    if (form === 'wedge') return 'cavalry_wedge';
    if (form === 'loose') return 'skirmishers';
    return 'cavalry_column';
  }
  if (form === 'loose') return 'skirmishers';
  if (type === 'archers' || type === 'crossbow') return 'archer_line';
  if (type === 'spearmen') return 'pikemen_block';
  return 'shield_line';
}

// Explicit separation of authoritative troop count vs representative rendered figure count.
export function representativeCount(count, initial, {tier = 'standard', unitType = 'infantry'} = {}) {
  const auth = Math.max(0, Math.floor(Number(count ?? 0)));
  const init = Math.max(auth, Math.floor(Number(initial ?? auth)));
  const capCfg = TIER_CAPS[tier] ?? TIER_CAPS.standard;
  const mountedScale = (unitType === 'cavalry' || unitType === 'lightCavalry') ? 0.65 : 1.0;
  const maxForTier = Math.max(2, Math.round(capCfg.maxFiguresPerUnit * mountedScale));
  if (auth <= 0) {
    return {authoritativeCount: 0, initialCount: init, lossRatio: 1, representativeCount: 0, maxForTier, ratioLabel: `0/${init} men (0 figures)`};
  }
  const fullVisual = Math.min(maxForTier, init, Math.max(3, Math.ceil(init / 6)));
  const aliveRatio = init > 0 ? auth / init : 1;
  const vis = Math.max(1, Math.min(auth, fullVisual, Math.round(fullVisual * aliveRatio)));
  return {
    authoritativeCount: auth,
    initialCount: init,
    lossRatio: init > 0 ? Number((1 - auth / init).toFixed(4)) : 0,
    representativeCount: vis,
    fullVisual,
    maxForTier,
    ratioLabel: `${auth}/${init} men (${vis} representative figures)`,
  };
}

// Preserve Halvar-only cross canon on battlefield standards (mirrors tactical-ui.js bannerArms).
export function sanitizeBannerArms(arms, ownerName = '') {
  if (!arms) return null;
  const halvar = arms.house === 'skold' || /\bHalvar\b/.test(String(ownerName));
  if (halvar || !/cross|saltire/.test(arms.division ?? '')) return {...arms};
  return {...arms, division: 'plain', crossOmitted: true};
}

function generateLocalGrid(kind, n, seed) {
  const spec = FORMATION_SPECS[kind] ?? FORMATION_SPECS.shield_line;
  const slots = [];
  if (spec.pattern === 'wedge') {
    let rank = 0, k = 0;
    while (k < n) {
      for (let i = 0; i <= rank && k < n; i++, k++) {
        slots.push({rank, file: i, lx: (i - rank / 2) * spec.colGap, lz: -rank * spec.rowGap});
      }
      rank++;
    }
    return slots;
  }
  if (spec.pattern === 'siege') {
    // Crew flanks left and right of central siege engine/ram at (0, 0)
    for (let k = 0; k < n; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const rank = Math.floor(k / 2);
      slots.push({rank, file: side < 0 ? 0 : 1, lx: side * (spec.colGap / 2), lz: -rank * spec.rowGap});
    }
    return slots;
  }
  const cols = spec.cols;
  for (let k = 0; k < n; k++) {
    const rank = Math.floor(k / cols);
    const col = k % cols;
    const rowCount = Math.min(cols, n - rank * cols);
    const staggerX = (rank % 2 === 1 ? spec.stagger : 0);
    const jitterX = spec.pattern === 'skirmish' ? (hash(`${seed}:jx:${k}`) - 0.5) * 0.75 : 0;
    const jitterZ = spec.pattern === 'skirmish' ? (hash(`${seed}:jz:${k}`) - 0.5) * 0.65 : 0;
    slots.push({
      rank, file: col,
      lx: (col - (rowCount - 1) / 2) * spec.colGap + staggerX + jitterX,
      lz: -rank * spec.rowGap + jitterZ,
    });
  }
  return slots;
}

// Build exact 3D world-space formation slots with realistic casualty rank thinning, facing rotation,
// morale disorder, commander equipment attachment, and realm arms.
export function buildFormationSlots(unit, {tier = 'standard', cellSize = 10, commander = null, availableById = null, context = 'private-dev'} = {}) {
  const kind = resolveFormationKind(unit);
  const spec = FORMATION_SPECS[kind];
  const rig = UNIT_RIGS[unit.type] ?? UNIT_RIGS.infantry;
  const resolveOpt = (role, fallback) => (availableById ? (resolveSceneAssetId(role, availableById, {context}) ?? fallback) : fallback);
  const soldierModelId = rig.mounted
    ? resolveOpt('guardHeavy', rig.modelId)
    : (unit.type === 'levy' || unit.type === 'engineer'
      ? resolveOpt('villagerMaleA', rig.modelId)
      : (unit.type === 'archers' || unit.type === 'crossbow' ? resolveOpt('soldierMedium', rig.modelId) : resolveOpt('guardHeavy', rig.modelId)));
  const mountModelId = rig.mountModelId ? resolveOpt('horse', rig.mountModelId) : null;
  const commanderModelId = resolveOpt('commander', 'slice:g6-walk:g6_male_loadout');
  const counts = representativeCount(unit.count, unit.initial ?? unit.count, {tier, unitType: unit.type});

  const [fx, fy] = Array.isArray(unit.facing) && unit.facing.length === 2 ? unit.facing : [1, 0];
  const yaw = Math.atan2(fx, fy);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const cx = (unit.x ?? 0) * cellSize;
  const cz = (unit.y ?? 0) * cellSize;

  const toWorld = (lx, lz) => ({
    x: Number((cx + lx * cos + lz * sin).toFixed(3)),
    z: Number((cz - lx * sin + lz * cos).toFixed(3)),
  });

  // Generate full-strength template then thin deterministically from rear & flanks as losses mount!
  const fullSlots = generateLocalGrid(kind, counts.fullVisual ?? counts.representativeCount, unit.id ?? 'u');
  const ranked = fullSlots.map((s, idx) => ({
    ...s,
    idx,
    // Higher survival priority for front rank & center; rear/outer flanks thin first when casualties occur.
    survivalScore: s.rank * 10 + Math.abs(s.lx) + hash(`${unit.id}:thin:${idx}`) * 0.5,
  }));
  ranked.sort((a, b) => a.survivalScore - b.survivalScore);
  const activeSlots = ranked.slice(0, counts.representativeCount);

  const shaken = typeof unit.morale === 'number' && unit.morale < 35;
  const routed = Boolean(unit.routed);
  const disorder = routed ? 1.4 : (shaken ? 0.45 : 0);

  const soldiers = activeSlots.map((s, i) => {
    const dx = disorder ? (hash(`${unit.id}:dx:${i}`) - 0.5) * disorder : 0;
    const dz = disorder ? -Math.abs(hash(`${unit.id}:dz:${i}`) * disorder) : 0;
    const pos = toWorld(s.lx + dx, s.lz + dz);
    return {
      role: i === 0 && !unit.routed ? 'front_lead' : 'soldier',
      rank: s.rank, file: s.file,
      x: pos.x, z: pos.z,
      yaw: routed ? Number((yaw + Math.PI).toFixed(3)) : Number(yaw.toFixed(3)),
      modelId: soldierModelId,
      mountModelId,
    };
  });

  const extras = [];
  if (kind === 'siege_crew' && counts.representativeCount > 0) {
    const pos = toWorld(0, 0.3);
    extras.push({role: 'siege_engine', x: pos.x, z: pos.z, yaw: Number(yaw.toFixed(3)), modelId: rig.propModelId});
  }
  const arms = sanitizeBannerArms(unit.kit ? {colours: unit.kit.colours, division: unit.kit.division, charge: unit.kit.charge} : null, unit.kit?.owner ?? '');
  if (counts.representativeCount > 0) {
    const bPos = toWorld(0.6, 0.9);
    extras.push({role: 'banner', x: bPos.x, z: bPos.z, yaw: Number(yaw.toFixed(3)), modelId: 'slice:kenney-castle:flag-banner-long', arms});
  }
  if (commander && counts.representativeCount > 0) {
    const cPos = toWorld(-0.7, 1.1);
    extras.push({
      role: 'commander',
      id: commander.id, name: commander.name,
      x: cPos.x, z: cPos.z, yaw: Number(yaw.toFixed(3)),
      modelId: commanderModelId,
      mountModelId: commander.mounted ? resolveOpt('horse', 'slice:quaternius-horse:quaternius_horse') : null,
      equipment: {weapon: commander.weapon ?? commander.weaponName ?? null, armour: commander.armour ?? [], mount: commander.mount ?? null},
      arms: sanitizeBannerArms(commander.heraldry, commander.name),
    });
  }

  return {
    unitId: unit.id,
    name: unit.name,
    side: unit.side,
    unitType: unit.type,
    formationOrder: unit.formation ?? 'line',
    formationKind: kind,
    formationLabel: spec.label,
    cell: {x: unit.x, y: unit.y},
    facing: [fx, fy],
    yaw: Number(yaw.toFixed(3)),
    morale: unit.morale ?? 100,
    shaken, routed,
    counts,
    soldiers,
    extras,
  };
}

// Plan instanced / LOD render batches across all visible units on the battlefield.
export function planInstanceBatches(formations, {tier = 'standard', cameraPos = {x: 0, z: 0}} = {}) {
  const cap = TIER_CAPS[tier] ?? TIER_CAPS.standard;
  const batches = new Map();
  let totalFigures = 0, totalTris = 0;

  const addInst = (modelId, x, z, tris) => {
    if (!modelId) return;
    const dist = Math.hypot(x - cameraPos.x, z - cameraPos.z);
    const lod = dist <= cap.lodNear ? 'high' : (dist <= cap.lodMid ? 'mid' : 'low');
    const lodFactor = lod === 'high' ? 1 : (lod === 'mid' ? 0.6 : 0.3);
    const key = `${modelId}:${lod}`;
    const b = batches.get(key) ?? {modelId, lod, instances: 0, estimatedTris: 0};
    b.instances++;
    const t = Math.round(tris * lodFactor);
    b.estimatedTris += t;
    totalTris += t;
    batches.set(key, b);
  };

  for (const f of formations) {
    const rig = UNIT_RIGS[f.unitType] ?? UNIT_RIGS.infantry;
    for (const s of f.soldiers) {
      totalFigures++;
      addInst(s.modelId, s.x, s.z, rig.mounted ? 3702 : rig.tris);
      if (s.mountModelId) addInst(s.mountModelId, s.x, s.z, 690);
    }
    for (const ex of f.extras) {
      addInst(ex.modelId, ex.x, ex.z, ex.role === 'banner' ? 68 : 2660);
      if (ex.mountModelId) addInst(ex.mountModelId, ex.x, ex.z, 690);
    }
  }

  return {
    tier,
    totalFigures,
    drawCalls: batches.size,
    estimatedTris: totalTris,
    withinBudget: totalTris <= cap.maxBattleTris,
    budgetTris: cap.maxBattleTris,
    batches: [...batches.values()],
  };
}

// Direct adapter from authoritative tactical/engine.js tacticalView -> 3D formations + LOD batch plan.
export function syncTacticalViewToFormations(view, {tier = 'standard', cellSize = 10, cameraPos = {x: 0, z: 0}, availableById = null, context = 'private-dev'} = {}) {
  const visible = (view?.units ?? []).filter(u => !u.offField && !u.withdrawn && (u.count ?? 0) > 0);
  const cmdBySide = new Map();
  for (const c of view?.commanders ?? []) if (c?.side && !cmdBySide.has(c.side)) cmdBySide.set(c.side, c);
  const attachedSide = new Set();
  const formations = visible.map(u => {
    const cmd = u.commander ?? (!attachedSide.has(u.side) && cmdBySide.has(u.side) ? (attachedSide.add(u.side), cmdBySide.get(u.side)) : null);
    return buildFormationSlots(u, {tier, cellSize, commander: cmd, availableById, context});
  });
  return {
    turn: view?.turn ?? 0,
    side: view?.side ?? null,
    terrainSize: {width: view?.width ?? 0, height: view?.height ?? 0},
    formations,
    batches: planInstanceBatches(formations, {tier, cameraPos}),
  };
}

// ROUND 163: Direct adapter from Merlin/Claude Lane B `replayVersion: 1`, `kind: 'battle'` JSON
// (e.g. `battle-plains.json`, 18x12 grid, `grid.cellMetres = 12`, cell centers at `((x+0.5)*cellMetres, (y+0.5)*cellMetres)`).
// Confirms Merlin's 12m cell proposal: cavalry wedges (9.25m wide) and archer lines (8.4m wide) keep >= 2.75m inter-unit clearance!
export function syncBattleReplayTurnToFormations(battleReplay, turnIndex = 0, {tier = 'standard', cameraPos = {x: 108, z: 72}, availableById = null, context = 'private-dev'} = {}) {
  if (!battleReplay || battleReplay.kind !== 'battle' || !Array.isArray(battleReplay.turns)) {
    throw new Error('Expected a Lane B battle replay (kind: "battle", turns[])');
  }
  const cellSize = Number(battleReplay.grid?.cellMetres ?? 12);
  const turn = battleReplay.turns[Math.max(0, Math.min(battleReplay.turns.length - 1, turnIndex))];
  const metaById = new Map((battleReplay.units ?? []).map(u => [u.id, u]));
  const sideArms = new Map((battleReplay.sides ?? []).map(s => [s.side, s.arms]));
  const viewUnits = (turn?.units ?? []).map(su => {
    const m = metaById.get(su.id) ?? {};
    const arms = sideArms.get(m.side) ?? m.look?.heraldry ?? null;
    return {
      ...su,
      name: m.name ?? su.id,
      side: m.side ?? 0,
      type: m.type ?? 'infantry',
      initial: m.initial ?? su.count,
      // Center each formation on ((x + 0.5) * cellMetres, (y + 0.5) * cellMetres) per Merlin's grid contract
      x: Number(su.x) + 0.5,
      y: Number(su.y) + 0.5,
      commander: m.commander ? {...m.commander, mounted: Boolean(m.mounted), heraldry: m.commander.look?.heraldry ?? arms} : null,
      kit: arms ? {colours: arms.colours, division: arms.division, charge: arms.charge, owner: m.name ?? ''} : null,
    };
  });
  const synced = syncTacticalViewToFormations({
    turn: turn?.turn ?? turnIndex,
    width: battleReplay.grid?.width ?? 18,
    height: battleReplay.grid?.height ?? 12,
    units: viewUnits,
  }, {tier, cellSize, cameraPos, availableById, context});
  return {
    ...synced,
    cellMetres: cellSize,
    weather: battleReplay.weather ?? 'clear',
    events: turn?.events ?? [],
    outcome: battleReplay.outcome ?? null,
  };
}
