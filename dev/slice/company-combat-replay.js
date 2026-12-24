// ROUND 160: Engine-neutral 10v10 Company Skirmish Playback Planner (Three.js + Unreal Sequencer ready)
// Consumes Clive's authoritative `replayVersion: 1`, `kind: 'skirmish'` replay (commit 2f902c61 / company-10v10.json)
// WITHOUT ever calculating damage, wounds, morale, or outcomes. Positions are derived purely from each fighter's
// `place` (0..9 formation line, 0 = commander) and `target` engagements.
import {cueForCompanyAct} from './personal-combat-fx.js';

export const COMPANY_PLAYBACK_VERSION = 1;

// Place up to 10 fighters per side in a crisp 2-rank medieval skirmish line (commander at place 0 in center front).
// Side 0 stands along z = -lineGap/2 facing +z (yaw = 0); Side 1 stands along z = +lineGap/2 facing -z (yaw = PI).
export function computeCompanyLineSlot(fighter, {lineGap = 7.6, fileGap = 1.95, rankGap = 1.75} = {}) {
  const side = Number(fighter.side) === 1 ? 1 : 0;
  const place = Math.max(0, Number(fighter.place) || 0);
  const rank = place < 5 ? 0 : 1;
  // Center-out file ordering: 0 -> 0, 1 -> -1, 2 -> +1, 3 -> -2, 4 -> +2
  const idxInRank = place % 5;
  const fileOffset = idxInRank === 0 ? 0 : (idxInRank % 2 === 1 ? -Math.ceil(idxInRank / 2) : Math.ceil(idxInRank / 2));
  const dirZ = side === 0 ? 1 : -1;
  const baseZ = side === 0 ? -lineGap * 0.5 : lineGap * 0.5;
  const commanderLead = place === 0 ? 0.55 * dirZ : 0;
  const x = Number((fileOffset * fileGap + (rank === 1 ? 0.45 * (fileOffset >= 0 ? 1 : -1) : 0)).toFixed(3));
  const z = Number((baseZ - dirZ * rank * rankGap + commanderLead).toFixed(3));
  const yaw = side === 0 ? 0 : Math.PI;
  return {x, z, yaw, rank, file: fileOffset};
}

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Build a deterministic, engine-neutral 3D playback plan for both Three.js live playback and Unreal Sequencer import.
export function buildCompanySkirmishPlan(replay, {
  lineGap = 7.6,
  fileGap = 1.95,
  rankGap = 1.75,
  actStepMs = 260,
  actDurationMs = 520,
  roundGapMs = 600,
  introMs = 900,
  outroMs = 1800,
  meleeReach = 1.55,
  reducedIntensity = false,
} = {}) {
  if (!replay || replay.kind !== 'skirmish' || !Array.isArray(replay.fighters) || !Array.isArray(replay.rounds)) {
    throw new Error('Expected a Clive company skirmish replay (kind: "skirmish", fighters[], rounds[])');
  }
  const fighters = replay.fighters.map(f => {
    const slot = computeCompanyLineSlot(f, {lineGap, fileGap, rankGap});
    return {
      id: f.id,
      name: f.name,
      side: f.side,
      place: f.place,
      rank: f.rank,
      weapon: f.weapon,
      maxHp: f.hp,
      startHp: f.hp,
      startStamina: f.stamina,
      startMorale: f.morale,
      protection: f.protection,
      look: f.look,
      home: slot,
    };
  });
  const byId = new Map(fighters.map(f => [f.id, f]));
  const state = new Map(fighters.map(f => [f.id, {
    x: f.home.x, z: f.home.z, yaw: f.home.yaw,
    hp: f.startHp, stamina: f.startStamina, morale: f.startMorale, status: 'fighting',
  }]));

  // Keyframe tracks per fighter: [{t, x, z, yaw, hp, stamina, morale, status, pose, fx, targetId}]
  const tracks = new Map(fighters.map(f => [f.id, [{
    t: 0, x: f.home.x, z: f.home.z, yaw: f.home.yaw,
    hp: f.startHp, stamina: f.startStamina, morale: f.startMorale, status: 'fighting',
    pose: 'guard_ready', fx: null, targetId: null,
  }]]));

  const pushKey = (id, t, patch = {}) => {
    const cur = state.get(id);
    if (!cur) return;
    Object.assign(cur, patch);
    tracks.get(id).push({
      t,
      x: Number(cur.x.toFixed(3)),
      z: Number(cur.z.toFixed(3)),
      yaw: Number(cur.yaw.toFixed(3)),
      hp: cur.hp,
      stamina: cur.stamina,
      morale: cur.morale,
      status: cur.status,
      pose: patch.pose ?? (cur.status === 'down' ? 'wounded_down' : cur.status === 'surrendered' ? 'kneel_yield' : cur.status === 'retreated' ? 'disengage_run' : 'guard_ready'),
      fx: patch.fx ?? null,
      targetId: patch.targetId ?? null,
    });
  };

  const cues = [];
  const rounds = [];
  let cursorMs = introMs;

  for (let rIdx = 0; rIdx < replay.rounds.length; rIdx++) {
    const r = replay.rounds[rIdx];
    const rStart = cursorMs;
    const roundCues = [];

    for (let aIdx = 0; aIdx < (r.acts?.length ?? 0); aIdx++) {
      const act = r.acts[aIdx];
      const t0 = cursorMs;
      const cue = cueForCompanyAct(act, {roundIndex: rIdx, actIndex: aIdx, startMs: t0, durationMs: actDurationMs, reducedIntensity});
      cues.push(cue);
      roundCues.push(cue);

      const actor = state.get(act.by);
      const tgt = act.target ? state.get(act.target) : null;
      const fMeta = byId.get(act.by);
      if (actor && fMeta) {
        if (act.result === 'withdrew' || act.action === 'retreat') {
          const backZ = fMeta.side === 0 ? -lineGap * 1.45 : lineGap * 1.45;
          const backYaw = fMeta.side === 0 ? Math.PI : 0;
          pushKey(act.by, t0, {yaw: backYaw, status: 'retreated', pose: 'disengage_run', fx: cue.fx});
          pushKey(act.by, t0 + actDurationMs, {z: backZ, yaw: backYaw, status: 'retreated', pose: 'disengage_run'});
        } else if (act.result === 'yielded' || act.action === 'surrender') {
          pushKey(act.by, t0, {status: 'surrendered', pose: 'kneel_yield', fx: cue.fx});
        } else if (tgt && act.target) {
          // Close distance to melee reach along the line between actor and target
          const dx = tgt.x - actor.x, dz = tgt.z - actor.z;
          const dist = Math.hypot(dx, dz) || 0.001;
          const nx = dx / dist, nz = dz / dist;
          const yawToTarget = Math.atan2(dx, dz);
          const yawToActor = Math.atan2(-dx, -dz);
          const standX = dist > meleeReach ? tgt.x - nx * meleeReach : actor.x;
          const standZ = dist > meleeReach ? tgt.z - nz * meleeReach : actor.z;
          // Advance into engagement & swing
          pushKey(act.by, t0 + actDurationMs * 0.4, {x: standX, z: standZ, yaw: yawToTarget, pose: act.action === 'heavy' ? 'heavy_cleave' : 'sword_strike', fx: cue.fx, targetId: act.target});
          if (tgt.status === 'fighting') {
            const defPose = act.result === 'parried' ? 'blade_parry'
              : act.result === 'blocked' ? 'shield_brace'
              : act.result === 'dodged' ? 'evade_step'
              : act.result === 'hit' ? 'hit_recoil' : 'guard_ready';
            pushKey(act.target, t0 + actDurationMs * 0.45, {yaw: yawToActor, pose: defPose, fx: act.result === 'hit' ? 'spark_hit' : cue.fx, targetId: act.by});
          }
          // Apply authoritative struck HP/status (strictly from replay! On 'parried', act.struck === act.by!)
          const sId = typeof act.struck === 'string' ? act.struck : (act.struck?.id ?? null);
          const sHp = typeof act.hp === 'number' ? act.hp : (act.struck?.hp ?? null);
          const sStRaw = typeof act.status === 'string' ? act.status : (act.struck?.status ?? null);
          if (sId && state.has(sId)) {
            const sStatus = sStRaw ?? state.get(sId).status;
            const sPose = sStatus === 'down' ? 'wounded_down' : (sId === act.by ? 'hit_recoil' : 'wound_stagger');
            pushKey(sId, t0 + actDurationMs * 0.68, {hp: sHp ?? state.get(sId).hp, status: sStatus, pose: sPose, fx: 'oxblood_mark'});
          }
          // Return to ready guard if still fighting
          if (state.get(act.by).status === 'fighting') {
            pushKey(act.by, t0 + actDurationMs, {pose: 'guard_ready'});
          }
        } else {
          // Non-targeted ready action (block / recover)
          const pose = act.action === 'block' ? 'shield_brace' : 'catch_breath';
          pushKey(act.by, t0 + actDurationMs * 0.5, {pose, fx: cue.fx});
          pushKey(act.by, t0 + actDurationMs, {pose: 'guard_ready'});
        }
      }
      cursorMs += actStepMs;
    }

    // Reconcile end-of-round authoritative condition (`r.after`)
    const rEnd = cursorMs + actDurationMs;
    for (const after of r.after ?? []) {
      if (!state.has(after.id)) continue;
      pushKey(after.id, rEnd, {hp: after.hp, stamina: after.stamina, morale: after.morale, status: after.status});
    }
    rounds.push({
      round: r.round ?? (rIdx + 1),
      startMs: rStart,
      endMs: rEnd,
      orders: r.orders ?? [],
      actCount: roundCues.length,
      after: r.after ?? [],
    });
    cursorMs = rEnd + roundGapMs;
  }

  const totalMs = cursorMs + outroMs;
  // Victory / defeat final pose keys
  const winnerSide = replay.outcome?.winner ?? null;
  for (const f of fighters) {
    const cur = state.get(f.id);
    const finalPose = cur.status === 'fighting'
      ? (winnerSide === f.side ? 'raise_weapon' : 'guard_ready')
      : (cur.status === 'down' ? 'wounded_down' : cur.status === 'surrendered' ? 'kneel_yield' : 'disengage_run');
    pushKey(f.id, totalMs, {pose: finalPose});
  }

  return {
    v: COMPANY_PLAYBACK_VERSION,
    replayVersion: replay.replayVersion ?? 1,
    kind: replay.kind,
    fixture: replay.fixture,
    seed: replay.seed,
    rules: replay.rules,
    orderRules: replay.orderRules ?? null,
    orders: replay.orders ?? {},
    sides: replay.sides,
    outcome: replay.outcome,
    authoritativeOnly: true,
    totalMs,
    fighters,
    rounds,
    cues,
    tracks: Object.fromEntries([...tracks.entries()]),
  };
}

// Deterministic frame sampler for both Three.js live playback and headless video/Unreal export.
export function sampleCompanySkirmishAt(plan, timeMs) {
  const t = Math.max(0, Math.min(plan.totalMs, Number(timeMs) || 0));
  let activeRound = plan.rounds[0] ?? null;
  for (const r of plan.rounds) {
    if (t >= r.startMs) activeRound = r;
    else break;
  }
  const activeCues = plan.cues.filter(c => t >= c.startMs && t <= c.startMs + c.durationMs);
  const fighters = plan.fighters.map(f => {
    const keys = plan.tracks[f.id] ?? [];
    let k0 = keys[0], k1 = keys[0];
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].t <= t) { k0 = keys[i]; k1 = keys[Math.min(keys.length - 1, i + 1)]; }
      else break;
    }
    const span = Math.max(1, k1.t - k0.t);
    const u = k1.t > k0.t ? Math.max(0, Math.min(1, (t - k0.t) / span)) : 0;
    const x = lerp(k0.x, k1.x, u);
    const z = lerp(k0.z, k1.z, u);
    const yaw = lerpAngle(k0.yaw, k1.yaw, u);
    const speed = k1.t > k0.t ? Math.hypot(k1.x - k0.x, k1.z - k0.z) / (span / 1000) : 0;
    return {
      id: f.id,
      name: f.name,
      side: f.side,
      place: f.place,
      rank: f.rank,
      weapon: f.weapon,
      maxHp: f.maxHp,
      hp: k0.hp,
      stamina: k0.stamina,
      morale: k0.morale,
      status: k0.status,
      pose: k0.pose,
      fx: k0.fx,
      targetId: k0.targetId,
      x, z, yaw, speed,
      look: f.look,
    };
  });
  const sideStats = [0, 1].map(side => {
    const fs = fighters.filter(f => f.side === side);
    return {
      side,
      name: plan.sides?.[side]?.name ?? `Side ${side}`,
      fighting: fs.filter(f => f.status === 'fighting').length,
      down: fs.filter(f => f.status === 'down').length,
      surrendered: fs.filter(f => f.status === 'surrendered').length,
      retreated: fs.filter(f => f.status === 'retreated').length,
      avgMorale: Math.round(fs.reduce((s, f) => s + f.morale, 0) / Math.max(1, fs.length)),
      order: activeRound?.orders?.[side]?.order ?? 'free',
    };
  });
  return {
    timeMs: t,
    totalMs: plan.totalMs,
    round: activeRound?.round ?? 1,
    totalRounds: plan.rounds.length,
    activeCues,
    sideStats,
    fighters,
    finished: t >= plan.totalMs - 10,
    outcome: plan.outcome,
  };
}
