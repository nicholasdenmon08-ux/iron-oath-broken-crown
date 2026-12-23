// TACTICAL-COMBAT-VISUALS-81 (DEV / PRIVATE BENCHMARK — PROVISIONAL):
// Synchronizes animated 3D soldier actions, pooled parabolic arrow/bolt projectiles, weapon-specific
// attack/defense animations, commander ability FX, and realm heraldry strictly to authoritative
// tactical/engine.js turn outcomes (ZERO independent client damage calculation).
import {
  syncTacticalViewToFormations, sanitizeBannerArms, TIER_CAPS,
} from './tactical-formations.js';

export const TACTICAL_COMBAT_FX_VERSION = 1;

export const PROJECTILE_POOL_CAPS = Object.freeze({
  mobile: 36,
  standard: 64,
  high: 96,
});

export const WEAPON_ANIMATIONS = Object.freeze({
  archers:      {attack: 'bow_loose',    defense: 'evade_low',     move: 'walk',   clipHint: {attack: 'gathering', defense: 'idle', move: 'walk'}},
  crossbow:     {attack: 'bolt_loose',   defense: 'pavise_cover',  move: 'walk',   clipHint: {attack: 'gathering', defense: 'idle', move: 'walk'}},
  infantry:     {attack: 'sword_strike', defense: 'shield_brace',  move: 'walk',   clipHint: {attack: 'run',       defense: 'pray', move: 'walk'}},
  guard:        {attack: 'sword_strike', defense: 'shield_brace',  move: 'walk',   clipHint: {attack: 'run',       defense: 'pray', move: 'walk'}},
  levy:         {attack: 'spear_jab',    defense: 'huddle_brace',  move: 'walk',   clipHint: {attack: 'run',       defense: 'idle', move: 'walk'}},
  spearmen:     {attack: 'pike_thrust',  defense: 'pike_brace',    move: 'walk',   clipHint: {attack: 'run',       defense: 'pray', move: 'walk'}},
  cavalry:      {attack: 'lance_charge', defense: 'mounted_guard', move: 'gallop', clipHint: {attack: 'run',       defense: 'idle', move: 'run', mountMove: 'Run'}},
  lightCavalry: {attack: 'sabre_slash',  defense: 'evade_ride',    move: 'gallop', clipHint: {attack: 'run',       defense: 'idle', move: 'run', mountMove: 'Run'}},
  engineer:     {attack: 'ram_strike',   defense: 'timber_cover',  move: 'walk',   clipHint: {attack: 'gathering', defense: 'idle', move: 'walk'}},
});

export function animationCueFor(unitType, actionKind = 'idle') {
  const spec = WEAPON_ANIMATIONS[unitType] ?? WEAPON_ANIMATIONS.infantry;
  if (actionKind === 'attack' || actionKind === 'volley' || actionKind === 'charge' || actionKind === 'siege') {
    return {pose: spec.attack, clip: spec.clipHint.attack, mountClip: spec.clipHint.mountMove ?? null};
  }
  if (actionKind === 'defense' || actionKind === 'brace') {
    return {pose: spec.defense, clip: spec.clipHint.defense, mountClip: 'Idle'};
  }
  if (actionKind === 'move') {
    return {pose: spec.move, clip: spec.clipHint.move, mountClip: spec.clipHint.mountMove ?? 'Walk'};
  }
  return {pose: 'idle', clip: 'idle', mountClip: 'Idle'};
}

// Distinguish commander special equipment/abilities from unit realm/house livery.
export function extractVisualIdentity(unit, commander = null) {
  const livery = unit?.kit
    ? {owner: unit.kit.owner ?? null, tier: unit.kit.tier ?? 'standard', arms: sanitizeBannerArms({colours: unit.kit.colours, division: unit.kit.division, charge: unit.kit.charge}, unit.kit.owner ?? '')}
    : {owner: null, tier: 'standard', arms: null};
  const cmd = commander ?? unit?.commander ?? null;
  const commanderVisual = cmd ? {
    id: cmd.id,
    name: cmd.name,
    mounted: Boolean(cmd.mounted),
    weapon: cmd.weapon ?? cmd.weaponName ?? null,
    armour: Array.isArray(cmd.armour) ? [...cmd.armour] : [],
    renownedAura: Boolean(cmd.renowned || cmd.renownedItem || (cmd.heroicDeeds ?? 0) >= 5),
    heroicRank: cmd.heroicRank ?? 'unproven',
    arms: sanitizeBannerArms(cmd.heraldry, cmd.name),
  } : null;
  return {livery, commander: commanderVisual};
}

// Fixed-capacity pooled projectile simulator (zero per-frame heap allocations; mobile-safe).
export function createProjectilePool(tier = 'standard') {
  const capacity = PROJECTILE_POOL_CAPS[tier] ?? PROJECTILE_POOL_CAPS.standard;
  const slots = Array.from({length: capacity}, (_, i) => ({
    index: i, active: false, kind: 'arrow',
    sx: 0, sy: 1.5, sz: 0, ex: 0, ey: 1.2, ez: 0,
    x: 0, y: 0, z: 0, pitch: 0, yaw: 0,
    startMs: 0, flightMs: 750, arcHeight: 5.5,
  }));

  function spawnVolley({fromSlots, toSlots, desiredCount = 12, startMs = 0, flightMs = 750, arcHeight = 5.5, kind = 'arrow'}) {
    if (!fromSlots?.length || !toSlots?.length) return 0;
    const target = Math.min(desiredCount, capacity);
    let spawned = 0;
    for (let i = 0; i < capacity && spawned < target; i++) {
      const p = slots[i];
      if (p.active) continue;
      const src = fromSlots[spawned % fromSlots.length];
      const dst = toSlots[(spawned * 3 + 1) % toSlots.length];
      p.active = true;
      p.kind = kind;
      p.sx = src.x; p.sy = 1.55; p.sz = src.z;
      p.ex = dst.x; p.ey = 1.05; p.ez = dst.z;
      p.x = p.sx; p.y = p.sy; p.z = p.sz;
      p.yaw = Math.atan2(p.ex - p.sx, p.ez - p.sz);
      p.pitch = 0;
      p.startMs = startMs + (spawned % 4) * 35;
      p.flightMs = flightMs;
      p.arcHeight = arcHeight;
      spawned++;
    }
    return spawned;
  }

  function step(tMs) {
    let activeCount = 0;
    for (let i = 0; i < capacity; i++) {
      const p = slots[i];
      if (!p.active) continue;
      const elapsed = tMs - p.startMs;
      if (elapsed < 0) { activeCount++; continue; }
      const u = elapsed / Math.max(1, p.flightMs);
      if (u >= 1) { p.active = false; continue; }
      p.x = p.sx + (p.ex - p.sx) * u;
      p.z = p.sz + (p.ez - p.sz) * u;
      p.y = p.sy + (p.ey - p.sy) * u + 4 * p.arcHeight * u * (1 - u);
      const dy = (p.ey - p.sy) + 4 * p.arcHeight * (1 - 2 * u);
      const horiz = Math.hypot(p.ex - p.sx, p.ez - p.sz);
      p.pitch = Math.atan2(dy, Math.max(0.001, horiz));
      activeCount++;
    }
    return activeCount;
  }

  return {capacity, slots, spawnVolley, step, activeCount: () => slots.filter(s => s.active).length};
}

// Parse authoritative tactical/engine.js turn transition (beforeView -> afterView + turn log)
// into synchronized visual cues (movements, volleys, charges, melee, abilities, casualties, routs).
// NEVER computes independent client damage; every casualty comes directly from beforeView vs afterView.
export function buildTurnReplayTimeline(beforeView, afterView, {tier = 'standard', cellSize = 10} = {}) {
  const beforeSync = syncTacticalViewToFormations(beforeView, {tier, cellSize});
  const afterSync = syncTacticalViewToFormations(afterView, {tier, cellSize});
  const byIdBefore = new Map((beforeView?.units ?? []).map(u => [u.id, u]));
  const byIdAfter = new Map((afterView?.units ?? []).map(u => [u.id, u]));
  const formBefore = new Map(beforeSync.formations.map(f => [f.unitId, f]));
  const formAfter = new Map(afterSync.formations.map(f => [f.unitId, f]));
  const byNameBefore = new Map((beforeView?.units ?? []).map(u => [u.name, u]));

  const turnNum = afterView?.turn ? afterView.turn - 1 : (beforeView?.turn ?? 0);
  const logEntry = (afterView?.log ?? []).find(l => l.turn === turnNum) ?? (afterView?.log ?? []).at(-1) ?? {events: [], actions: []};

  const cues = [];
  const pool = createProjectilePool(tier);

  // 1. Authoritative formation movements (foot march / cavalry gallop)
  for (const [id, u1] of byIdAfter.entries()) {
    const u0 = byIdBefore.get(id);
    if (!u0 || u0.offField || u1.offField) continue;
    if (u0.x !== u1.x || u0.y !== u1.y) {
      const anim = animationCueFor(u1.type, 'move');
      cues.push({
        kind: 'move', unitId: id, unitName: u1.name, unitType: u1.type,
        from: {x: u0.x * cellSize, z: u0.y * cellSize},
        to: {x: u1.x * cellSize, z: u1.y * cellSize},
        startMs: 0, endMs: 900, animation: anim,
      });
    }
  }

  // 2. Authoritative combat events from tactical/engine.js log (volleys, charges, melee, siege)
  for (const ev of logEntry.events ?? []) {
    let m;
    if ((m = /^(.+?) loosed on (.+)$/.exec(ev))) {
      const att = byNameBefore.get(m[1]), def = byNameBefore.get(m[2]);
      if (att && def) {
        const fb = formBefore.get(att.id), tb = formBefore.get(def.id);
        const desired = Math.min(TIER_CAPS[tier]?.maxFiguresPerUnit ?? 14, Math.max(4, (fb?.soldiers.length ?? 6) * 2));
        const arrows = pool.spawnVolley({
          fromSlots: fb?.soldiers ?? [{x: att.x * cellSize, z: att.y * cellSize}],
          toSlots: tb?.soldiers ?? [{x: def.x * cellSize, z: def.y * cellSize}],
          desiredCount: desired, startMs: 250, flightMs: 780, arcHeight: 5.5,
          kind: att.type === 'crossbow' ? 'bolt' : 'arrow',
        });
        cues.push({
          kind: 'volley', attackerId: att.id, targetId: def.id,
          projectileKind: att.type === 'crossbow' ? 'bolt' : 'arrow',
          projectileCount: arrows,
          attackerAnim: animationCueFor(att.type, 'volley'),
          defenderAnim: animationCueFor(def.type, 'defense'),
          startMs: 250, impactMs: 1030,
        });
      }
    } else if ((m = /^(.+?) charged (.+)$/.exec(ev))) {
      const att = byNameBefore.get(m[1]), def = byNameBefore.get(m[2]);
      if (att && def) {
        cues.push({
          kind: 'charge', attackerId: att.id, targetId: def.id,
          attackerAnim: animationCueFor(att.type, 'charge'),
          defenderAnim: animationCueFor(def.type, 'defense'),
          startMs: 150, impactMs: 950,
        });
      }
    } else if ((m = /^(.+?) engaged (.+)$/.exec(ev))) {
      const att = byNameBefore.get(m[1]), def = byNameBefore.get(m[2]);
      if (att && def) {
        cues.push({
          kind: 'melee', attackerId: att.id, targetId: def.id,
          attackerAnim: animationCueFor(att.type, 'attack'),
          defenderAnim: animationCueFor(def.type, 'defense'),
          startMs: 500, impactMs: 1200,
        });
      }
    } else if ((m = /^(.+?) (?:rammed|hacked at) the gate$/.exec(ev))) {
      const att = byNameBefore.get(m[1]);
      if (att) {
        cues.push({
          kind: 'siege_strike', attackerId: att.id,
          attackerAnim: animationCueFor(att.type, 'siege'),
          startMs: 300, impactMs: 1100,
        });
      }
    }
  }

  // 3. Authoritative commander abilities & duels
  for (const act of logEntry.actions ?? []) {
    if (act.kind === 'heroic-rally') {
      cues.push({kind: 'ability_rally', commanderId: act.commander, targetUnitId: act.target, effect: 'banner_aura', startMs: 400, endMs: 1400});
    } else if (act.kind === 'personal-combat') {
      cues.push({kind: 'commander_duel', winnerId: act.winner, loserId: act.loser, weapon: act.weapon ?? null, formationId: act.formation, startMs: 700, endMs: 1500});
    }
  }

  // 4. Authoritative casualties & morale/rout updates (exact delta from server units only!)
  for (const [id, u0] of byIdBefore.entries()) {
    const u1 = byIdAfter.get(id);
    if (!u1) continue;
    const lost = Math.max(0, (u0.count ?? 0) - (u1.count ?? 0));
    if (lost > 0) {
      cues.push({
        kind: 'casualty', unitId: id, unitName: u1.name,
        authoritativeLosses: lost,
        authoritativeRemaining: u1.count,
        visualBefore: formBefore.get(id)?.soldiers.length ?? 0,
        visualAfter: formAfter.get(id)?.soldiers.length ?? 0,
        startMs: 1050, endMs: 1650,
      });
    }
    if (!u0.routed && u1.routed) {
      cues.push({kind: 'morale_rout', unitId: id, unitName: u1.name, morale: u1.morale, startMs: 1400, endMs: 2100});
    }
  }

  return {
    v: TACTICAL_COMBAT_FX_VERSION,
    turn: afterView?.turn ?? 0,
    tier,
    durationMs: 2200,
    cues,
    projectilePool: {capacity: pool.capacity, activeSpawned: pool.activeCount()},
    beforeSync,
    afterSync,
    _pool: pool,
  };
}
