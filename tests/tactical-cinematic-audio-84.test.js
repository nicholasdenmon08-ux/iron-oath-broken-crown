// TACTICAL-CINEMATIC-AUDIO-84 verification suite:
// 1. Authoritative archer volley + cavalry charge bind to layered spatial audio cues (NEVER 1 voice
//    per individual soldier at mass scale), bounded by tier voice pool & limiter.
// 2. Spatial panning (left < 0 < right), inverse-distance attenuation, logarithmic formation-size
//    scaling, independent music/effects/voice controls, mute silence & reduced-intensity accessibility.
// 3. Merlin acquisition manifest covers all 15 required categories, forbids paid generation, commits
//    zero binaries, and stays 404 in production / Railway (triple dev gate).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBattle, deploy, resolveTurn, tacticalView, WIDTH, HEIGHT} from '../tactical/engine.js';
import {sliceRoute} from '../slice-dev.js';
import {buildTurnReplayTimeline} from '../dev/slice/tactical-combat-fx.js';
import {
  VOICE_POOL_CAPS, createAudioMixerState, spatialMix,
  createVoicePool, planBattleAudioEvents,
} from '../dev/slice/tactical-audio.js';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('spatial panning, distance attenuation & logarithmic formation-size crowd layering (no per-soldier voices)', () => {
  const cam = {x: 50, z: 50};
  const left = spatialMix({x: 20, z: 50}, cam, {formationSize: 50});
  const right = spatialMix({x: 80, z: 50}, cam, {formationSize: 50});
  const far = spatialMix({x: 170, z: 50}, cam, {formationSize: 50});
  assert.ok(left.pan < 0 && right.pan > 0, 'stereo pan matches left/right camera side');
  assert.equal(far.audible, false, 'attenuates cleanly to silent beyond maxDist');

  const small = spatialMix({x: 60, z: 50}, cam, {formationSize: 25});
  const large = spatialMix({x: 60, z: 50}, cam, {formationSize: 1000});
  assert.ok(large.gain >= small.gain && large.gain <= 1.0, 'crowd bed scales smoothly without clipping');

  const reduced = spatialMix({x: 60, z: 50}, cam, {formationSize: 100, reducedIntensity: true});
  assert.ok(reduced.gain < small.gain, 'reduced-intensity accessibility softens peak gain');
});

test('archer volley vs shield infantry + cavalry charge binds strictly to authoritative turn & respects mobile voice pool', () => {
  let b = createBattle({
    seed: 'audio-84-bench',
    sides: [
      [
        {id: 'arc', name: 'Delmont Archers', type: 'archers', count: 200},
        {id: 'cav', name: 'Westmark Knights', type: 'cavalry', count: 120},
      ],
      [
        {id: 'inf', name: 'Shield Foot', type: 'infantry', count: 300, formation: 'shieldwall'},
      ],
    ],
  });
  b = deploy(deploy(b, 0, []), 1, []);
  b.terrain = Array(WIDTH * HEIGHT).fill('plain');
  b.units.find(u => u.id === 'arc').x = 2; b.units.find(u => u.id === 'arc').y = 4;
  b.units.find(u => u.id === 'cav').x = 2; b.units.find(u => u.id === 'cav').y = 3;
  b.units.find(u => u.id === 'inf').x = 5; b.units.find(u => u.id === 'inf').y = 4;

  const beforeView = tacticalView(b, 0);
  const next = resolveTurn(
    b, 1,
    [{unit: 'arc', kind: 'attack', target: 'inf'}, {unit: 'cav', kind: 'charge', x: 4, y: 4, target: 'inf'}],
    [{unit: 'inf', kind: 'brace'}],
  );
  const afterView = tacticalView(next, 0);
  const replay = buildTurnReplayTimeline(beforeView, afterView, {tier: 'mobile', cellSize: 10});

  // Plan audio on mobile tier -> strict <= 8 pooled voices even with 620 authoritative soldiers!
  const mixer = createAudioMixerState();
  const plan = planBattleAudioEvents(replay, {cameraPos: {x: 35, z: 40}, tier: 'mobile', mixer});
  assert.equal(plan.limiterEnabled, true);
  assert.ok(plan.voicesUsed > 0 && plan.voicesUsed <= VOICE_POOL_CAPS.mobile, `mobile voices ${plan.voicesUsed} <= ${VOICE_POOL_CAPS.mobile}`);
  const cats = new Set(plan.events.map(e => e.category));
  assert.ok(cats.has('bow_draw_release') && cats.has('arrow_volley_flight') && cats.has('arrow_shield_impact'), 'layered volley cues bound');
  assert.ok(cats.has('cavalry_charge_thunder') && cats.has('pike_lance_impact'), 'cavalry charge cues bound');

  // Accessibility reduced-intensity caps voices <= 4
  const redPlan = planBattleAudioEvents(replay, {cameraPos: {x: 35, z: 40}, tier: 'high', mixer: createAudioMixerState({reducedIntensity: true})});
  assert.ok(redPlan.voicesUsed <= VOICE_POOL_CAPS.reducedIntensityMax);

  // Mute emits 0 events; independent SFX=0 silences SFX while keeping voice bus active
  const mutedPlan = planBattleAudioEvents(replay, {tier: 'standard', mixer: createAudioMixerState({muted: true})});
  assert.equal(mutedPlan.events.length, 0);
  const noSfx = planBattleAudioEvents(replay, {tier: 'standard', mixer: createAudioMixerState({effectsVolume: 0, voiceVolume: 1})});
  assert.ok(noSfx.events.every(e => e.bus !== 'sfx'));

  // Priority voice stealing works cleanly when pool is full
  const vp = createVoicePool({tier: 'mobile', reducedIntensity: true});
  for (let i = 0; i < 4; i++) vp.allocate({category: 'low', priority: 20});
  const stolen = vp.allocate({category: 'ability_heroic_cue', priority: 100});
  assert.equal(stolen.granted, true);
  assert.equal(vp.count(), 4);
});

test('Merlin audio acquisition manifest covers all required categories, forbids paid generation & stays 404 in prod', () => {
  const manifest = JSON.parse(readFileSync(new URL('../dev/slice/tactical-audio-manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.policy.paidGenerationForbidden, true);
  assert.equal(manifest.policy.committedBinaries, false);
  const ids = new Set(manifest.categories.map(c => c.id));
  for (const req of ['bow_draw_release', 'arrow_volley_flight', 'arrow_shield_impact', 'shield_collision', 'sword_clash', 'pike_lance_impact', 'marching_boots_bed', 'armor_movement_bed', 'horse_hoofbeats_bed', 'cavalry_charge_thunder', 'siege_machinery', 'banners_wind_ambience', 'rally_voice_call', 'rout_voice_cry', 'ability_heroic_cue']) {
    assert.ok(ids.has(req), `manifest includes ${req}`);
  }

  for (const url of ['/dev/slice/tactical-audio.js', '/dev/slice/tactical-audio-manifest.json']) {
    const resProd = fakeRes();
    sliceRoute({method: 'GET', url}, resProd, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'production'}, json: jsonFn});
    assert.equal(resProd.status, 404);
    const resDev = fakeRes();
    sliceRoute({method: 'GET', url}, resDev, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'development'}, json: jsonFn});
    assert.equal(resDev.status, 200);
  }
});
