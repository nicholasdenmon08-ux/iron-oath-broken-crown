// WORLD-AUDIO-GRAVITY-85 verification suite:
// 1. Shared audio scene contract covers Atlas, Road, Settlement, Enterable Locations (open/closed/
//    late-night tavern, smithy, chapel, library, abandoned, wilderness) and Tactical Battle.
// 2. Preserves existing musicHouse soundtrack, ducks music cleanly during dialogue, muffles weather
//    indoors, and supports independent master/music/ambience/sfx/voice buses.
// 3. Enforces mobile autoplay gesture unlock, mute silence, and reduced-intensity accessibility.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_BUSES, SCENE_KINDS, WORLD_AUDIO_SPEC_PENDING_SHA,
  resolveWorldAudioScene, createWorldAudioController,
} from '../world-audio-contract.js';

test('shared audio scene contract resolves all world/location/battle scenes and preserves musicHouse soundtrack', () => {
  assert.deepEqual([...AUDIO_BUSES], ['master', 'music', 'ambience', 'sfx', 'voice']);
  assert.equal(WORLD_AUDIO_SPEC_PENDING_SHA, 'cb83bcc4e7a134b22c925b2d3b9ba51b6196a3f3');

  for (const kind of SCENE_KINDS) {
    const s = resolveWorldAudioScene({sceneKind: kind, kingdom: 'Westmark', hour: 12, weather: 'rain', musicHouse: 'delmont'});
    assert.equal(s.sceneKind, kind);
    assert.equal(s.music.house, 'delmont', 'preserves existing soundtrack house');
    assert.equal(s.music.preserveSoundtrack, true);
    assert.ok(s.ambienceBeds.length >= 2);
  }

  // Indoor vs outdoor weather muffling & tavern open/closed/late-night ambience distinction
  const roadRain = resolveWorldAudioScene({sceneKind: 'road', weather: 'storm', hour: 14});
  const tavRain = resolveWorldAudioScene({sceneKind: 'tavern', weather: 'storm', hour: 22, tavernOpen: true, lateNight: true});
  const tavClosed = resolveWorldAudioScene({sceneKind: 'tavern', weather: 'storm', hour: 2, tavernOpen: false});
  assert.equal(roadRain.ambienceBeds[1].muffled, false);
  assert.equal(tavRain.ambienceBeds[1].muffled, true);
  assert.ok(tavRain.ambienceBeds[1].gain < roadRain.ambienceBeds[1].gain, 'indoor storm is muffled');
  assert.equal(tavRain.ambienceBeds[0].id, 'tavern_midnight_hearth_bed');
  assert.equal(tavClosed.ambienceBeds[0].id, 'tavern_closed_embers_bed');

  // Dialogue ducks music cleanly
  const talk = resolveWorldAudioScene({sceneKind: 'tavern', inDialogue: true, musicHouse: 'delmont'});
  assert.ok(talk.music.duckFactor < 0.6);
});

test('world audio controller enforces mobile gesture unlock, independent buses, mute & reduced-intensity accessibility', () => {
  const ctrl = createWorldAudioController({tier: 'mobile'});

  // Locked until mobile/desktop user gesture unlocks AudioContext
  const locked = ctrl.emitEvent({category: 'bow_draw_release', bus: 'sfx'});
  assert.equal(locked.queued, false);
  assert.equal(locked.reason, 'locked-awaiting-gesture');

  ctrl.unlock();
  const ok = ctrl.emitEvent({category: 'bow_draw_release', bus: 'sfx', pan: -0.4});
  assert.equal(ok.queued, true);
  assert.equal(ok.maxVoices, 8, 'mobile voice cap enforced');

  // Independent bus controls
  ctrl.setBusVolume('sfx', 0);
  assert.equal(ctrl.emitEvent({category: 'sword_clash', bus: 'sfx'}).reason, 'bus-zero');
  assert.equal(ctrl.emitEvent({category: 'rally_voice_call', bus: 'voice'}).queued, true);

  // Reduced-intensity accessibility reduces gain & tightens voice cap
  ctrl.setBusVolume('sfx', 1);
  const normalGain = ctrl.effectiveGain('sfx');
  ctrl.setReducedIntensity(true);
  assert.ok(ctrl.effectiveGain('sfx') < normalGain);
  assert.equal(ctrl.emitEvent({category: 'sword_clash', bus: 'sfx'}).maxVoices, 4);

  // Mute silences all buses
  ctrl.setMuted(true);
  assert.equal(ctrl.effectiveGain('voice'), 0);
  assert.equal(ctrl.emitEvent({category: 'rally_voice_call', bus: 'voice'}).reason, 'muted');
});
