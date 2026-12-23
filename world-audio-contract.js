// WORLD-AUDIO-GRAVITY-85: Shared World Audio Event & Scene Contract foundation
// (queued behind priority journey RC; pending 1:1 diff sync against coordination/world-audio-bible-v1.md
// @ cb83bcc4e7a134b22c925b2d3b9ba51b6196a3f3 once fetched outside sandbox).
//
// Unifies Atlas, Road Travel, Settlement Exterior, Enterable Locations (Tavern, Smithy, Chapel,
// Library, Barracks, Keep, Abandoned/Wilderness), and Tactical Battle audio on top of existing
// browser Web Audio API + soundtrack (preserving musicHouse, mute, independent buses, ducking,
// mobile autoplay gesture unlock, and reduced-intensity accessibility).
import {phaseOf} from './npc-schedule.js';
import {createAudioMixerState, createVoicePool, PRIORITY} from './dev/slice/tactical-audio.js';

export const WORLD_AUDIO_CONTRACT_VERSION = 1;
export const WORLD_AUDIO_SPEC_PENDING_SHA = 'cb83bcc4e7a134b22c925b2d3b9ba51b6196a3f3';

export const AUDIO_BUSES = Object.freeze(['master', 'music', 'ambience', 'sfx', 'voice']);
export const SCENE_KINDS = Object.freeze([
  'atlas', 'road', 'settlement', 'tavern', 'smithy', 'chapel',
  'library', 'barracks', 'keep', 'hall', 'stable', 'house',
  'abandoned', 'wilderness', 'tactical',
]);

export const WEATHER_BEDS = Object.freeze({
  clear: 'wind_soft_bed',
  rain: 'rain_steady_bed',
  storm: 'storm_thunder_bed',
  snow: 'winter_wind_bed',
  fog: 'mist_hush_bed',
});

const LOCATION_BEDS = Object.freeze({
  atlas:      {bed: 'realm_wind_bed', musicMood: 'peace', duckDb: 0},
  road:       {bed: 'road_travel_bed', musicMood: 'travel', duckDb: 0},
  settlement: {bed: 'town_murmur_bed', musicMood: 'peace', duckDb: 0},
  tavern:     {bed: 'tavern_hearth_murmur_bed', musicMood: 'tavern', duckDb: -2},
  smithy:     {bed: 'forge_bellows_anvil_bed', musicMood: 'peace', duckDb: -2},
  chapel:     {bed: 'chapel_reverb_hush_bed', musicMood: 'sacred', duckDb: -4},
  library:    {bed: 'library_pages_quiet_bed', musicMood: 'study', duckDb: -4},
  barracks:   {bed: 'garrison_drill_bed', musicMood: 'martial', duckDb: -1},
  keep:       {bed: 'stone_hall_ambience_bed', musicMood: 'court', duckDb: -2},
  hall:       {bed: 'stone_hall_ambience_bed', musicMood: 'court', duckDb: -2},
  stable:     {bed: 'stable_horses_straw_bed', musicMood: 'peace', duckDb: 0},
  house:      {bed: 'hearth_quiet_bed', musicMood: 'peace', duckDb: -3},
  abandoned:  {bed: 'ruin_wind_hollow_bed', musicMood: 'ominous', duckDb: -3},
  wilderness: {bed: 'wilderness_fauna_wind_bed', musicMood: 'travel', duckDb: -2},
  tactical:   {bed: 'banners_wind_ambience', musicMood: 'battle', duckDb: 0},
});

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// Pure deterministic scene audio descriptor consumed by browser Web Audio / soundtrack controller.
export function resolveWorldAudioScene({
  sceneKind = 'atlas',
  kingdom = 'Westmark',
  hour = 12,
  weather = 'clear',
  musicHouse = null,
  tavernOpen = true,
  lateNight = false,
  inDialogue = false,
  reducedIntensity = false,
} = {}) {
  const kind = SCENE_KINDS.includes(sceneKind) ? sceneKind : 'atlas';
  const base = LOCATION_BEDS[kind] ?? LOCATION_BEDS.atlas;
  const phase = phaseOf(Number.isFinite(hour) ? hour : 12);
  const wKey = Object.hasOwn(WEATHER_BEDS, String(weather ?? 'clear').toLowerCase())
    ? String(weather).toLowerCase()
    : 'clear';
  const indoor = ['tavern', 'smithy', 'chapel', 'library', 'keep', 'hall', 'house'].includes(kind);

  const beds = [];
  if (kind === 'tavern' && !tavernOpen) {
    beds.push({id: 'tavern_closed_embers_bed', bus: 'ambience', gain: 0.35, loop: true});
  } else {
    beds.push({
      id: kind === 'tavern' && lateNight ? 'tavern_midnight_hearth_bed' : base.bed,
      bus: 'ambience',
      gain: reducedIntensity ? 0.35 : 0.65,
      loop: true,
    });
  }
  // Weather bed attenuates indoors (muffled roof/walls) and softens in reduced-intensity mode
  beds.push({
    id: WEATHER_BEDS[wKey],
    bus: 'ambience',
    gain: Number(clamp((indoor ? 0.25 : 0.6) * (reducedIntensity ? 0.55 : 1), 0, 1).toFixed(3)),
    muffled: indoor,
    loop: true,
  });

  // Preserve existing house soundtrack & duck gracefully during dialogue/voice cues
  const musicDuck = inDialogue ? 0.45 : 1.0;
  return {
    v: WORLD_AUDIO_CONTRACT_VERSION,
    specPendingSha: WORLD_AUDIO_SPEC_PENDING_SHA,
    sceneKind: kind,
    kingdom,
    phase,
    weather: wKey,
    indoor,
    music: {
      house: musicHouse,
      mood: base.musicMood,
      duckFactor: musicDuck,
      preserveSoundtrack: true,
    },
    ambienceBeds: beds,
    reducedIntensity: Boolean(reducedIntensity),
  };
}

// Unified event emitter contract across settlement, travel, narrative, and tactical battle cues.
export function createWorldAudioController({tier = 'standard', mixer = null} = {}) {
  const state = {
    mixer: createAudioMixerState(mixer ?? {}),
    masterVolume: clamp(Number(mixer?.masterVolume ?? 1.0), 0, 1),
    ambienceVolume: clamp(Number(mixer?.ambienceVolume ?? 0.75), 0, 1),
    currentScene: null,
    log: [],
  };

  function setBusVolume(bus, value) {
    const v = clamp(Number(value), 0, 1);
    if (bus === 'master') state.masterVolume = v;
    else if (bus === 'music') state.mixer.musicVolume = v;
    else if (bus === 'ambience') state.ambienceVolume = v;
    else if (bus === 'sfx') state.mixer.effectsVolume = v;
    else if (bus === 'voice') state.mixer.voiceVolume = v;
    else throw Error('Unknown audio bus: ' + bus);
  }

  function effectiveGain(bus) {
    if (state.mixer.muted || state.masterVolume <= 0) return 0;
    const busVal = bus === 'music' ? state.mixer.musicVolume
      : bus === 'ambience' ? state.ambienceVolume
      : bus === 'voice' ? state.mixer.voiceVolume
      : state.mixer.effectsVolume;
    const red = state.mixer.reducedIntensity && (bus === 'sfx' || bus === 'ambience') ? 0.55 : 1;
    return Number(clamp(state.masterVolume * busVal * red, 0, 1).toFixed(3));
  }

  function setScene(params) {
    state.currentScene = resolveWorldAudioScene({...params, reducedIntensity: state.mixer.reducedIntensity});
    return state.currentScene;
  }

  function emitEvent({category, bus = 'sfx', priority = PRIORITY.impact, pan = 0, gain = 1, atMs = 0} = {}) {
    if (!category) throw Error('Audio event category required');
    if (state.mixer.muted || !state.mixer.unlocked) {
      return {queued: false, reason: state.mixer.muted ? 'muted' : 'locked-awaiting-gesture'};
    }
    const pool = createVoicePool({tier, reducedIntensity: state.mixer.reducedIntensity});
    const finalGain = Number(clamp(gain * effectiveGain(bus), 0, 1).toFixed(3));
    if (finalGain <= 0) return {queued: false, reason: 'bus-zero'};
    const ev = {category, bus, priority, pan: clamp(pan, -1, 1), gain: finalGain, atMs};
    pool.allocate(ev);
    state.log.push(ev);
    if (state.log.length > 200) state.log.shift();
    return {queued: true, event: ev, maxVoices: pool.maxVoices};
  }

  function unlock() {
    state.mixer.unlocked = true;
    return true;
  }

  return {
    state,
    setBusVolume,
    effectiveGain,
    setScene,
    emitEvent,
    unlock,
    setMuted(v) { state.mixer.muted = Boolean(v); },
    setReducedIntensity(v) {
      state.mixer.reducedIntensity = Boolean(v);
      if (state.currentScene) state.currentScene = resolveWorldAudioScene({...state.currentScene, reducedIntensity: state.mixer.reducedIntensity});
    },
  };
}
