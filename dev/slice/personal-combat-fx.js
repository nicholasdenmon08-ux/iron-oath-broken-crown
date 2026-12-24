// PERSONAL-COMBAT-FX-121 (DEV ONLY, PROVISIONAL):
// Bridges Clive's authoritative 1v1, 2v2, 3v3, and 5v5 personal combat events into
// cinematic steel-blue visual/animation/audio cues. ZERO client-side damage calculation
// or invented outcomes — every visual cue mirrors an authoritative server event strictly.

export const PERSONAL_COMBAT_FX_VERSION = 1;

export const SUPPORTED_DUEL_FORMATS = Object.freeze(['1v1', '2v2', '3v3', '5v5', '10v10', 'company']);

export const PERSONAL_EVENT_CUES = Object.freeze({
  attack:           {clip: 'attack',    pose: 'sword_strike',   fx: 'steel_arc',      accent: '#d4e1f0', audio: 'blade_swing',    shake: 0.04},
  heavy:            {clip: 'attack',    pose: 'heavy_cleave',   fx: 'steel_cleave',   accent: '#f0b86c', audio: 'heavy_swing',    shake: 0.09},
  block:            {clip: 'pray',      pose: 'shield_brace',   fx: 'shield_spark',   accent: '#cba964', audio: 'shield_block',   shake: 0.06},
  parry:            {clip: 'pray',      pose: 'blade_parry',    fx: 'parry_flash',    accent: '#ebd08a', audio: 'steel_parry',    shake: 0.08},
  dodge:            {clip: 'run',       pose: 'evade_step',     fx: 'dust_puff',      accent: '#7d97b5', audio: 'footwork_dodge', shake: 0.0},
  recover:          {clip: 'idle',      pose: 'catch_breath',   fx: 'mist_exhale',    accent: '#7ea89a', audio: 'breath_heavy',   shake: 0.0},
  impact:           {clip: 'attack',    pose: 'hit_recoil',     fx: 'spark_hit',      accent: '#e87a30', audio: 'armor_impact',   shake: 0.14},
  companion_action: {clip: 'run',       pose: 'ally_assist',    fx: 'banner_pulse',   accent: '#4e8ca8', audio: 'rally_horn',     shake: 0.04},
  wound:            {clip: 'idle',      pose: 'wound_stagger',  fx: 'oxblood_mark',   accent: '#82282a', audio: 'wound_hit',      shake: 0.12},
  exhaustion:       {clip: 'idle',      pose: 'heavy_breath',   fx: 'mist_exhale',    accent: '#6e7e8f', audio: 'breath_heavy',   shake: 0.0},
  surrender:        {clip: 'pray',      pose: 'kneel_yield',    fx: 'white_banner',   accent: '#e6ecf2', audio: 'horn_yield',     shake: 0.0},
  retreat:          {clip: 'run',       pose: 'disengage_run',  fx: 'dust_trail',     accent: '#6f849a', audio: 'boot_retreat',   shake: 0.0},
  mounted_move:     {clip: 'run',       pose: 'gallop_pass',    fx: 'hoof_dust',      accent: '#b89452', audio: 'hoof_gallop',    shake: 0.05},
  victory:          {clip: 'pray',      pose: 'raise_weapon',   fx: 'gold_flare',     accent: '#cba964', audio: 'victory_chord',  shake: 0.0},
  defeat:           {clip: 'idle',      pose: 'fall_kneel',     fx: 'slate_fade',     accent: '#4a1d1f', audio: 'defeat_toll',    shake: 0.0},
});

// Map a single authoritative act from Clive's 10v10 company skirmish replay (`replayVersion: 1`, `kind: 'skirmish'`)
// into a pure visual cue. Zero client-side damage calculation: on `result === 'parried'`, the attacker (`act.by`)
// is the one struck (`act.struck.id`), taking the exact authoritative counter-blow damage.
export function cueForCompanyAct(act, {roundIndex = 0, actIndex = 0, startMs = 0, durationMs = 520, reducedIntensity = false} = {}) {
  const action = String(act?.action ?? 'attack').toLowerCase();
  const result = String(act?.result ?? 'ready').toLowerCase();
  const cueKind = result === 'parried' ? 'parry'
    : result === 'blocked' ? 'block'
    : result === 'dodged' ? 'dodge'
    : result === 'yielded' ? 'surrender'
    : result === 'withdrew' ? 'retreat'
    : result === 'hit' ? (action === 'heavy' ? 'heavy' : 'impact')
    : (PERSONAL_EVENT_CUES[action] ? action : 'recover');
  const spec = PERSONAL_EVENT_CUES[cueKind] ?? PERSONAL_EVENT_CUES.attack;
  const struckId = typeof act?.struck === 'string' ? act.struck : (act?.struck?.id ?? null);
  const struckHp = typeof act?.hp === 'number' ? act.hp : (act?.struck?.hp ?? null);
  const struckStatus = typeof act?.status === 'string' ? act.status : (act?.struck?.status ?? null);
  return {
    roundIndex,
    actIndex,
    by: act?.by ?? null,
    target: act?.target ?? null,
    action,
    result,
    damage: Number(act?.damage ?? 0),
    struckId,
    struckHp,
    struckStatus,
    counterBlowToAttacker: result === 'parried',
    cueKind,
    clip: spec.clip,
    pose: spec.pose,
    fx: spec.fx,
    accent: spec.accent,
    audio: spec.audio,
    cameraShake: reducedIntensity ? 0 : spec.shake,
    startMs,
    durationMs,
  };
}

// Map an authoritative personal combat event record into a pure synchronized cue timeline entry.
// Throws nothing on unknown kinds; falls back safely to neutral idle cue without mutating state.
export function cueForPersonalEvent(ev, {index = 0, reducedIntensity = false} = {}) {
  const kind = String(ev?.kind ?? ev?.type ?? 'attack').toLowerCase();
  const spec = PERSONAL_EVENT_CUES[kind] ?? PERSONAL_EVENT_CUES.attack;
  const startMs = Number.isFinite(ev?.atMs) ? ev.atMs : index * 520;
  return {
    index,
    kind,
    actorId: ev?.actorId ?? ev?.attacker ?? null,
    targetId: ev?.targetId ?? ev?.defender ?? null,
    // Damage, wounds & stamina strictly mirrored from server payload (never computed client-side!).
    authoritativeDelta: ev?.delta ?? null,
    authoritativeOutcome: ev?.outcome ?? null,
    clip: spec.clip,
    pose: spec.pose,
    fx: spec.fx,
    accent: spec.accent,
    audio: spec.audio,
    cameraShake: reducedIntensity ? 0 : spec.shake,
    startMs,
    durationMs: kind === 'victory' || kind === 'defeat' ? 1400 : 620,
  };
}

export function buildPersonalCombatTimeline(authoritativeEvents = [], {format = '1v1', reducedIntensity = false} = {}) {
  const list = Array.isArray(authoritativeEvents) ? authoritativeEvents : [];
  const cues = list.map((ev, index) => cueForPersonalEvent(ev, {index, reducedIntensity}));
  const totalMs = cues.reduce((m, c) => Math.max(m, c.startMs + c.durationMs), 0);
  return {
    v: PERSONAL_COMBAT_FX_VERSION,
    format: SUPPORTED_DUEL_FORMATS.includes(format) ? format : '1v1',
    eventCount: list.length,
    totalMs,
    reducedIntensity: Boolean(reducedIntensity),
    cues,
    authoritativeOnly: true,
  };
}
