// ROUND 169: Character-Specific Prebattle Vignette Selector & Famous Heirloom Murmurs (Dev Only, PROVISIONAL)
// Implements Rowan #8020828078 & #8020846912 strictly from existing authoritative character, companion,
// faith/profession, battle context, and tactical/heirlooms.js records.
// ZERO invented traits, ZERO fabricated weapon history, ZERO cinematic combat bonuses!
import {itemFame, notable, itemEpithet} from '../../tactical/heirlooms.js';

export const PREBATTLE_VIGNETTE_VERSION = 1;

export const VIGNETTE_MODULES = Object.freeze({
  heirloom_gesture: {
    id: 'heirloom_gesture',
    label: 'Heirloom Blade Salute',
    durationMs: 3600,
    camera: 'low_gauntlet_tilt',
    clip: 'heirloom_salute',
    grade: 'steel-blue',
  },
  troop_address: {
    id: 'troop_address',
    label: 'Commander Line Address',
    durationMs: 4000,
    camera: 'rank_pan_wide',
    clip: 'command_address',
    grade: 'steel-blue',
  },
  prayer: {
    id: 'prayer',
    label: 'Quiet Battle Prayer',
    durationMs: 3400,
    camera: 'tight_visor_down',
    clip: 'pray_kneel',
    grade: 'steel-blue',
  },
  ritual: {
    id: 'ritual',
    label: 'Tradition & Vigil',
    durationMs: 3500,
    camera: 'mist_orbit_medium',
    clip: 'vigil_hold',
    grade: 'steel-blue',
  },
  equipment_check: {
    id: 'equipment_check',
    label: 'Straps & Steel Check',
    durationMs: 3200,
    camera: 'gauntlet_reins_detail',
    clip: 'gear_check',
    grade: 'steel-blue',
  },
  silent_survey: {
    id: 'silent_survey',
    label: 'Silent Field Survey',
    durationMs: 3000,
    camera: 'monumental_wide_hold',
    clip: 'idle_survey',
    grade: 'steel-blue',
  },
});

function fnvHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

// Deterministically select an eligible prebattle vignette strictly from authoritative data.
export function selectPrebattleVignette(actor = {}, {
  equippedWeapon = null,
  companions = [],
  battleContext = {},
  seed = 'battle-0',
  reducedMotion = false,
  skipRequested = false,
  lastVignetteId = null,
} = {}) {
  if (skipRequested) {
    return {v: PREBATTLE_VIGNETTE_VERSION, skipped: true, reason: 'player_skip', module: null, combatBonusFromCinematic: 0};
  }
  const eligible = [];
  const profs = (Array.isArray(actor.professions) ? actor.professions : []).map(p => String(p).toLowerCase());
  const faith = String(actor.faith ?? actor.religion ?? '').toLowerCase();
  const hasNotableWeapon = Boolean(equippedWeapon && notable(equippedWeapon));
  const isCommander = Number(actor.rank ?? 0) >= 2 || battleContext.role === 'commander' || (Array.isArray(companions) && companions.length >= 2);
  const hasGear = Boolean(equippedWeapon || actor.worn?.main || actor.worn?.torso || Object.keys(actor.equipment ?? {}).length > 0);

  if (hasNotableWeapon) eligible.push('heirloom_gesture');
  if (isCommander) eligible.push('troop_address');
  if (profs.some(p => /clergy|priest|monk|templar|paladin/.test(p)) || Boolean(faith)) eligible.push('prayer');
  if (profs.some(p => /scholar|herbalist|apothecary|warden/.test(p))) eligible.push('ritual');
  if (hasGear) eligible.push('equipment_check');
  eligible.push('silent_survey');

  // Avoid repeating the immediately prior vignette when another eligible choice exists
  const pool = eligible.length > 1 && lastVignetteId ? eligible.filter(id => id !== lastVignetteId) : eligible;
  const idx = fnvHash(`${seed}:${actor.id ?? 'actor'}:${battleContext.battleId ?? ''}`) % pool.length;
  const chosenId = pool[idx];
  const mod = VIGNETTE_MODULES[chosenId] ?? VIGNETTE_MODULES.silent_survey;

  return {
    v: PREBATTLE_VIGNETTE_VERSION,
    skipped: false,
    actorId: actor.id ?? null,
    eligible,
    module: {
      ...mod,
      camera: reducedMotion ? 'static_wide_hold' : mod.camera,
      cameraMotion: !reducedMotion,
    },
    reducedMotion: Boolean(reducedMotion),
    // Strict rule (Rowan #8020828078): cinematics never grant or stack gameplay combat bonuses!
    combatBonusFromCinematic: 0,
  };
}

// Generate nearby NPC recognition murmurs strictly when an equipped weapon has verified fame
// in tactical/heirlooms.js AND nearby adult NPCs have justified knowledge/reputation to recognize it.
export function buildHeirloomMurmurs(actor = {}, equippedWeapon = null, nearbyNpcs = [], {seed = 'murmur-0', maxMurmurs = 2} = {}) {
  if (!equippedWeapon || !equippedWeapon.name) return {triggered: false, reason: 'no_named_weapon', murmurs: []};
  const fame = itemFame(equippedWeapon);
  const epithet = itemEpithet(equippedWeapon);
  if (!['storied', 'renowned', 'legendary'].includes(fame.tier)) {
    return {triggered: false, reason: 'weapon_not_famous', fameTier: fame.tier, murmurs: []};
  }
  const weaponName = String(equippedWeapon.name).trim();
  const actorRep = Number(actor.reputation ?? actor.renown ?? 0);
  const candidates = (Array.isArray(nearbyNpcs) ? nearbyNpcs : []).filter(n => {
    if (!n || n.alive === false) return false;
    if (typeof n.age === 'number' && n.age < 18) return false;
    const knows = fame.tier === 'legendary' || fame.tier === 'renowned' || Number(n.trust ?? 0) >= 20 || actorRep >= 25 || Boolean(n.witnessedBattle);
    return knows;
  });
  if (!candidates.length) {
    return {triggered: false, reason: 'no_recognizing_witness', fameTier: fame.tier, murmurs: []};
  }

  const templates = epithet
    ? [
        (w, ep) => `“Keep your eyes on ${w} — ${ep}.”`,
        (w, ep) => `“That is ${w} in their hand, ${ep}.”`,
        (w, ep) => `“Word travels fast of ${w}: ${ep}.”`,
      ]
    : [
        w => `“Look at the blade — that is ${w}.”`,
        w => `“They brought ${w} to this field.”`,
      ];

  const murmurs = candidates.slice(0, Math.max(1, maxMurmurs)).map((npc, i) => {
    const tIdx = fnvHash(`${seed}:${npc.id ?? i}:${weaponName}`) % templates.length;
    return {
      speakerId: npc.id ?? `npc-${i}`,
      speakerName: npc.name ?? 'Soldier',
      weaponId: equippedWeapon.id ?? null,
      weaponName,
      fameTier: fame.tier,
      documentedEpithet: epithet,
      subtitle: templates[tIdx](weaponName, epithet),
      fabricatedHistory: false,
    };
  });

  return {
    triggered: true,
    fameTier: fame.tier,
    fameScore: fame.score,
    documentedEpithet: epithet,
    murmurs,
  };
}
