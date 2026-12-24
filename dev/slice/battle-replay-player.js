// ROUND 165: Browser+Node pure Lane B Tactical Battlefield Replay Planner (Dev Only, PROVISIONAL)
// Consumes Merlin/Claude's authoritative `replayVersion: 1`, `kind: 'battle'` replay (`battle-plains.json`,
// 18x12 grid @ 12m cells, origin at (0,0), formation centers at ((x+0.5)*12, (y+0.5)*12)).
// NEVER calculates casualties, morale, or outcomes — mirrors authoritative turns verbatim.

export const BATTLE_PLAYER_VERSION = 1;

function fnv1a(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h / 4294967296;
}

export function terrainKindAtCell(replay, cx, cy) {
  const w = replay?.grid?.width ?? 18, h = replay?.grid?.height ?? 12;
  const x = Math.max(0, Math.min(w - 1, Math.floor(cx)));
  const y = Math.max(0, Math.min(h - 1, Math.floor(cy)));
  return replay?.grid?.terrain?.[y * w + x] ?? 'plain';
}

// Smooth world heightfield (metres) from discrete terrain grid cells (hills rise +3.2m, rough +0.65m).
export function battleTerrainHeight(replay, wx, wz) {
  const cell = Number(replay?.grid?.cellMetres ?? 12);
  const w = replay?.grid?.width ?? 18, h = replay?.grid?.height ?? 12;
  const gx = wx / cell - 0.5, gz = wz / cell - 0.5;
  const x0 = Math.floor(gx), z0 = Math.floor(gz);
  const fx = Math.max(0, Math.min(1, gx - x0)), fz = Math.max(0, Math.min(1, gz - z0));
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const hVal = (ix, iz) => {
    const k = terrainKindAtCell(replay, Math.max(0, Math.min(w - 1, ix)), Math.max(0, Math.min(h - 1, iz)));
    if (k === 'hill') return 3.2;
    if (k === 'rough') return 0.65;
    if (k === 'woods') return 0.35;
    return 0.0;
  };
  const h00 = hVal(x0, z0), h10 = hVal(x0 + 1, z0), h01 = hVal(x0, z0 + 1), h11 = hVal(x0 + 1, z0 + 1);
  const base = (h00 * (1 - sx) + h10 * sx) * (1 - sz) + (h01 * (1 - sx) + h11 * sx) * sz;
  return base + Math.sin(wx * 0.09) * Math.cos(wz * 0.08) * 0.18;
}

export function formationLocalSlots(unitType, formation, count, seed) {
  const mounted = unitType === 'cavalry' || unitType === 'lightCavalry';
  const colGap = mounted ? 1.85 : (unitType === 'archers' || unitType === 'crossbow' ? 1.15 : 0.92);
  const rowGap = mounted ? 2.15 : 1.08;
  const cols = mounted ? (formation === 'wedge' ? 4 : 3) : (unitType === 'archers' ? 6 : 5);
  const slots = [];
  if (mounted && formation === 'wedge') {
    let rank = 0, k = 0;
    while (k < count) {
      for (let i = 0; i <= rank && k < count; i++, k++) {
        slots.push({lx: (i - rank / 2) * colGap, lz: -rank * rowGap, rank});
      }
      rank++;
    }
    return slots;
  }
  for (let k = 0; k < count; k++) {
    const rank = Math.floor(k / cols), col = k % cols;
    const rowN = Math.min(cols, count - rank * cols);
    const jx = formation === 'loose' ? (fnv1a(`${seed}:x:${k}`) - 0.5) * 0.8 : 0;
    const jz = formation === 'loose' ? (fnv1a(`${seed}:z:${k}`) - 0.5) * 0.7 : 0;
    slots.push({lx: (col - (rowN - 1) / 2) * colGap + jx, lz: -rank * rowGap + jz, rank});
  }
  return slots;
}

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Sample the authoritative Lane B battle replay at any continuous turn progress `tTurn` in [0, turns.length - 1].
export function sampleBattleReplayAt(replay, tTurn) {
  if (!replay || replay.kind !== 'battle' || !Array.isArray(replay.turns) || !replay.turns.length) {
    throw new Error('Expected a valid Lane B battle replay');
  }
  const cell = Number(replay.grid?.cellMetres ?? 12);
  const maxIdx = replay.turns.length - 1;
  const clamped = Math.max(0, Math.min(maxIdx, Number(tTurn) || 0));
  const i0 = Math.floor(clamped), i1 = Math.min(maxIdx, i0 + 1), u = clamped - i0;
  const t0 = replay.turns[i0], t1 = replay.turns[i1];
  const map0 = new Map((t0.units ?? []).map(x => [x.id, x]));
  const map1 = new Map((t1.units ?? []).map(x => [x.id, x]));
  const sideArms = new Map((replay.sides ?? []).map(s => [s.side, s.arms]));

  const units = (replay.units ?? []).map(meta => {
    const a = map0.get(meta.id), b = map1.get(meta.id) ?? a;
    if (!a) return null;
    const onField = !a.offField && !a.withdrawn && !a.reserve && a.count > 0;
    const bOnField = !b.offField && !b.withdrawn && !b.reserve && b.count > 0;
    const visible = onField || bOnField;
    const ax = (Number(a.x) + 0.5) * cell, az = (Number(a.y) + 0.5) * cell;
    const bx = (Number(b.x) + 0.5) * cell, bz = (Number(b.y) + 0.5) * cell;
    const x = onField && bOnField ? lerp(ax, bx, u) : (bOnField ? bx : ax);
    const z = onField && bOnField ? lerp(az, bz, u) : (bOnField ? bz : az);
    const yawA = Math.atan2(a.facing?.[0] ?? 1, a.facing?.[1] ?? 0);
    const yawB = Math.atan2(b.facing?.[0] ?? 1, b.facing?.[1] ?? 0);
    const yaw = onField && bOnField ? lerpAngle(yawA, yawB, u) : (bOnField ? yawB : yawA);
    const moving = onField && bOnField && Math.hypot(bx - ax, bz - az) > 0.5;
    const count = Math.round(lerp(a.count, b.count, u));
    const maxVis = Math.max(3, Math.min(12, Number(meta.figures ?? Math.ceil(meta.initial / 6))));
    const visCount = visible && count > 0 ? Math.max(1, Math.min(maxVis, Math.round(maxVis * (count / Math.max(1, meta.initial))))) : 0;
    const arms = meta.look?.heraldry ?? sideArms.get(meta.side) ?? null;
    return {
      id: meta.id,
      name: meta.name,
      side: meta.side,
      type: meta.type,
      mounted: Boolean(meta.mounted),
      initial: meta.initial,
      count,
      fallen: b.fallen ?? a.fallen,
      captured: b.captured ?? a.captured,
      morale: Math.round(lerp(a.morale ?? 75, b.morale ?? 75, u)),
      fatigue: Math.round(lerp(a.fatigue ?? 0, b.fatigue ?? 0, u)),
      formation: b.formation ?? a.formation ?? 'line',
      routed: Boolean(b.routed),
      visible,
      moving,
      x, z, yaw,
      y: visible ? battleTerrainHeight(replay, x, z) : 0,
      visCount,
      maxVis,
      commander: meta.commander ?? null,
      arms,
    };
  }).filter(Boolean);

  const sideTotals = [0, 1].map(side => {
    const us = units.filter(x => x.side === side);
    return {
      side,
      house: replay.sides?.[side]?.house ?? `side-${side}`,
      arms: sideArms.get(side) ?? null,
      alive: us.reduce((s, x) => s + x.count, 0),
      initial: us.reduce((s, x) => s + x.initial, 0),
      routedUnits: us.filter(x => x.routed).length,
    };
  });

  // Detect archery volleys in this turn's events for visual arrow arcs
  const volleys = [];
  for (const ev of t1.events ?? []) {
    if (/volley|arrows|shoot|fired/i.test(String(ev))) volleys.push(String(ev));
  }

  return {
    v: BATTLE_PLAYER_VERSION,
    turn: t1.turn ?? (i1 + 1),
    totalTurns: replay.turns.length,
    progress: maxIdx > 0 ? clamped / maxIdx : 1,
    finished: clamped >= maxIdx - 0.01,
    events: t1.events ?? [],
    volleys,
    sideTotals,
    units,
    outcome: replay.outcome,
  };
}
