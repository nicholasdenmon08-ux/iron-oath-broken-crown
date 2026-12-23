// TACTICAL-CINEMATIC-AUDIO-84 (DEV / PRIVATE BENCHMARK — PROVISIONAL):
// Binds authoritative tactical combat replay cues to layered spatial audio beds & volleys.
// Strictly pooled voices (NEVER one voice per soldier at mass scale), stereo panning,
// distance attenuation, master limiter, independent music/effects/voice controls, mute,
// mobile autoplay gesture unlock, and reduced-intensity accessibility mode.
import {createHash} from 'node:crypto';

export const TACTICAL_AUDIO_VERSION = 1;

export const VOICE_POOL_CAPS = Object.freeze({
  mobile: 8,
  standard: 14,
  high: 20,
  reducedIntensityMax: 4,
});

export const PRIORITY = Object.freeze({
  ability: 100,
  voice: 85,
  impact: 75,
  volley: 65,
  charge: 70,
  movement: 40,
  ambience: 20,
});

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;

export function createAudioMixerState(init = {}) {
  return {
    musicVolume: clamp(Number(init.musicVolume ?? 0.7), 0, 1),
    effectsVolume: clamp(Number(init.effectsVolume ?? 0.85), 0, 1),
    voiceVolume: clamp(Number(init.voiceVolume ?? 0.9), 0, 1),
    muted: Boolean(init.muted ?? false),
    reducedIntensity: Boolean(init.reducedIntensity ?? false),
    unlocked: Boolean(init.unlocked ?? false),
  };
}

// Compute stereo pan [-1, 1], inverse-distance attenuation [0, 1], and logarithmic crowd-layer gain.
// Never spawns per-individual voices: 25..1000 soldiers scale smoothly via a single crowd-bed layer!
export function spatialMix(sourcePos, cameraPos = {x: 0, z: 0}, {maxDist = 110, formationSize = 25, reducedIntensity = false} = {}) {
  const dx = (sourcePos?.x ?? 0) - (cameraPos?.x ?? 0);
  const dz = (sourcePos?.z ?? 0) - (cameraPos?.z ?? 0);
  const dist = Math.hypot(dx, dz);
  if (dist >= maxDist) return {pan: 0, gain: 0, distance: Number(dist.toFixed(2)), audible: false};

  const pan = Number(clamp(dx / Math.max(12, maxDist * 0.35), -1, 1).toFixed(3));
  const atten = Math.pow(1 - dist / maxDist, 1.35);
  // Logarithmic formation-size boost so large ranks sound fuller without linear clipping
  const sizeBoost = clamp(0.75 + Math.log10(Math.max(1, formationSize)) * 0.32, 0.75, 1.55);
  const intensityScale = reducedIntensity ? 0.55 : 1.0;
  const gain = Number(clamp(atten * sizeBoost * intensityScale, 0, 1).toFixed(3));
  return {pan, gain, distance: Number(dist.toFixed(2)), audible: gain > 0.01};
}

// Bounded voice pool with priority stealing (guarantees O(1) mobile voice budget regardless of troop count).
export function createVoicePool({tier = 'standard', reducedIntensity = false} = {}) {
  const baseCap = VOICE_POOL_CAPS[tier] ?? VOICE_POOL_CAPS.standard;
  const maxVoices = reducedIntensity ? Math.min(baseCap, VOICE_POOL_CAPS.reducedIntensityMax) : baseCap;
  const active = [];

  function allocate(cue) {
    if (active.length < maxVoices) {
      active.push(cue);
      return {granted: true, evicted: null};
    }
    // Steal lowest-priority slot only if incoming cue has strictly higher priority
    let lowIdx = -1, lowP = Infinity;
    for (let i = 0; i < active.length; i++) {
      if (active[i].priority < lowP) { lowP = active[i].priority; lowIdx = i; }
    }
    if (lowIdx >= 0 && cue.priority > lowP) {
      const evicted = active[lowIdx];
      active[lowIdx] = cue;
      return {granted: true, evicted};
    }
    return {granted: false, evicted: null};
  }

  return {maxVoices, active, allocate, count: () => active.length};
}

function busGain(bus, mixer) {
  if (mixer.muted) return 0;
  if (bus === 'music') return mixer.musicVolume;
  if (bus === 'voice') return mixer.voiceVolume;
  return mixer.effectsVolume;
}

// Bind authoritative tactical-combat-fx.js replay timeline into bounded, spatially mixed audio events.
// Never invents combat damage or spawns per-soldier individual audio voices!
export function planBattleAudioEvents(replay, {cameraPos = {x: 30, z: 40}, tier = 'standard', mixer = createAudioMixerState()} = {}) {
  if (!replay || mixer.muted) {
    return {v: TACTICAL_AUDIO_VERSION, muted: !!mixer.muted, reducedIntensity: !!mixer.reducedIntensity, maxVoices: 0, voicesUsed: 0, events: []};
  }
  const pool = createVoicePool({tier, reducedIntensity: mixer.reducedIntensity});
  const formMap = new Map((replay.beforeSync?.formations ?? []).map(f => [f.unitId, f]));
  const raw = [];

  const pushCue = ({category, bus, priority, atMs, pos, size, seed}) => {
    const bg = busGain(bus, mixer);
    if (bg <= 0) return;
    const sp = spatialMix(pos, cameraPos, {formationSize: size, reducedIntensity: mixer.reducedIntensity});
    if (!sp.audible) return;
    const pitch = Number((0.94 + hash(`pitch:${seed}`) * 0.12).toFixed(3));
    const variation = Math.floor(hash(`var:${seed}`) * 4);
    raw.push({
      category, bus, priority, atMs,
      pan: sp.pan,
      gain: Number(clamp(sp.gain * bg, 0, 1).toFixed(3)),
      pitch, variation, formationSize: size,
    });
  };

  for (const [idx, c] of (replay.cues ?? []).entries()) {
    if (c.kind === 'volley') {
      const att = formMap.get(c.attackerId), def = formMap.get(c.targetId);
      const attPos = att?.soldiers?.[0] ?? {x: 20, z: 40};
      const defPos = def?.soldiers?.[0] ?? {x: 50, z: 40};
      const size = att?.counts?.authoritativeCount ?? 40;
      // Layered volley: draw/release + flight whoosh + impact on target shields (NEVER 1 voice per arrow!)
      pushCue({category: 'bow_draw_release', bus: 'sfx', priority: PRIORITY.volley, atMs: c.startMs, pos: attPos, size, seed: `b:${idx}`});
      pushCue({category: 'arrow_volley_flight', bus: 'sfx', priority: PRIORITY.volley, atMs: c.startMs + 140, pos: {x: (attPos.x + defPos.x) / 2, z: (attPos.z + defPos.z) / 2}, size, seed: `f:${idx}`});
      pushCue({category: 'arrow_shield_impact', bus: 'sfx', priority: PRIORITY.impact, atMs: c.impactMs, pos: defPos, size, seed: `i:${idx}`});
    } else if (c.kind === 'charge') {
      const att = formMap.get(c.attackerId), def = formMap.get(c.targetId);
      const pos = att?.soldiers?.[0] ?? {x: 30, z: 30};
      const size = att?.counts?.authoritativeCount ?? 25;
      pushCue({category: 'cavalry_charge_thunder', bus: 'sfx', priority: PRIORITY.charge, atMs: c.startMs, pos, size, seed: `ch:${idx}`});
      pushCue({category: 'pike_lance_impact', bus: 'sfx', priority: PRIORITY.impact, atMs: c.impactMs, pos: def?.soldiers?.[0] ?? pos, size, seed: `ci:${idx}`});
    } else if (c.kind === 'melee') {
      const att = formMap.get(c.attackerId);
      const pos = att?.soldiers?.[0] ?? {x: 30, z: 40};
      const size = att?.counts?.authoritativeCount ?? 50;
      pushCue({category: 'sword_clash', bus: 'sfx', priority: PRIORITY.impact, atMs: c.startMs, pos, size, seed: `sw:${idx}`});
      pushCue({category: 'shield_collision', bus: 'sfx', priority: PRIORITY.impact - 2, atMs: c.startMs + 160, pos, size, seed: `sh:${idx}`});
    } else if (c.kind === 'move') {
      const f = formMap.get(c.unitId);
      const size = f?.counts?.authoritativeCount ?? 30;
      const mounted = c.unitType === 'cavalry' || c.unitType === 'lightCavalry';
      pushCue({category: mounted ? 'horse_hoofbeats_bed' : 'marching_boots_bed', bus: 'sfx', priority: PRIORITY.movement, atMs: c.startMs, pos: c.from, size, seed: `mv:${idx}`});
      if (!mounted && !mixer.reducedIntensity) {
        pushCue({category: 'armor_movement_bed', bus: 'sfx', priority: PRIORITY.movement - 5, atMs: c.startMs + 80, pos: c.from, size, seed: `ar:${idx}`});
      }
    } else if (c.kind === 'siege_strike') {
      const att = formMap.get(c.attackerId);
      pushCue({category: 'siege_machinery', bus: 'sfx', priority: PRIORITY.impact, atMs: c.impactMs, pos: att?.soldiers?.[0] ?? {x: 40, z: 40}, size: 20, seed: `sg:${idx}`});
    } else if (c.kind === 'ability_rally' || c.kind === 'commander_duel') {
      const target = formMap.get(c.targetUnitId ?? c.formationId);
      pushCue({category: 'rally_voice_call', bus: 'voice', priority: PRIORITY.voice, atMs: c.startMs, pos: target?.soldiers?.[0] ?? cameraPos, size: 1, seed: `rl:${idx}`});
      pushCue({category: 'ability_heroic_cue', bus: 'voice', priority: PRIORITY.ability, atMs: c.startMs + 50, pos: target?.soldiers?.[0] ?? cameraPos, size: 1, seed: `ab:${idx}`});
    } else if (c.kind === 'morale_rout') {
      const f = formMap.get(c.unitId);
      pushCue({category: 'rout_voice_cry', bus: 'voice', priority: PRIORITY.voice - 5, atMs: c.startMs, pos: f?.soldiers?.[0] ?? cameraPos, size: f?.counts?.authoritativeCount ?? 20, seed: `rt:${idx}`});
    }
  }

  // Always reserve at most 1 low-priority ambience bed if voice budget allows
  if (!mixer.reducedIntensity) {
    pushCue({category: 'banners_wind_ambience', bus: 'sfx', priority: PRIORITY.ambience, atMs: 0, pos: cameraPos, size: 10, seed: 'amb'});
  }

  // Enforce strict bounded voice pool (highest priority cues win)
  raw.sort((a, b) => b.priority - a.priority || a.atMs - b.atMs);
  for (const ev of raw) pool.allocate(ev);
  const granted = [...pool.active].sort((a, b) => a.atMs - b.atMs);

  return {
    v: TACTICAL_AUDIO_VERSION,
    tier,
    muted: false,
    reducedIntensity: mixer.reducedIntensity,
    limiterEnabled: true,
    maxVoices: pool.maxVoices,
    voicesUsed: granted.length,
    events: granted,
  };
}

// Browser Web Audio API runtime with DynamicsCompressorNode limiter + mobile gesture unlock.
export function createBrowserBattleAudio(mixer = createAudioMixerState()) {
  let ctx = null, limiter = null, masterGain = null;

  async function unlock() {
    if (typeof globalThis.AudioContext !== 'function' && typeof globalThis.webkitAudioContext !== 'function') {
      mixer.unlocked = false;
      return false;
    }
    const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!ctx) {
      ctx = new Ctor();
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;
      masterGain = ctx.createGain();
      masterGain.gain.value = mixer.muted ? 0 : 1;
      masterGain.connect(limiter);
      limiter.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') await ctx.resume();
    mixer.unlocked = ctx.state === 'running';
    return mixer.unlocked;
  }

  function syncMute() {
    if (masterGain) masterGain.gain.value = mixer.muted ? 0 : 1;
  }

  return {mixer, unlock, syncMute, isUnlocked: () => mixer.unlocked};
}
