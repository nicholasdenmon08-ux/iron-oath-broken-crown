// SETTLEMENT-3D-ENTRY-78 verification suite:
// 1. "Walk around town" automatically enters 3D mode ONLY when state.preview3d === true AND
//    placeId is a supported Delmont location (Castle Delmont / approach), with zero separate preview button.
// 2. Unsupported locations explicitly retain the existing 2D settlement fallback with clear notice.
// 3. Preserves authoritative character location, equipment, horse, companions, world day, and
//    restores either Strategic Atlas or active Road Journey on exit.
// 4. Loading, WebGL, unauthorized/404, and missing-asset errors cleanly recover to 2D fallback.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel} from '../exploration.js';
import {
  SUPPORTED_3D_SETTLEMENTS, isSupported3dSettlement, resolveSettlementEntry,
  buildTransitionContext, classifyTransitionError,
  captureSceneSnapshot, createMapOverlayController, buildLeaveTownPlan,
} from '../settlement-3d-entry.js';

test('automatic 3D settlement entry triggers ONLY for Nicholas-gated supported Delmont locations', () => {
  assert.ok(SUPPORTED_3D_SETTLEMENTS.includes('region-5-p0-c0-f0-fort'));
  assert.equal(isSupported3dSettlement('region-5-p0-c0-f0-fort'), true);
  assert.equal(isSupported3dSettlement('region-0-p0-c0-f0-city'), false);

  // Non-Nicholas / disabled flag -> always 2D
  const off = resolveSettlementEntry({state: {preview3d: false}, placeId: 'region-5-p0-c0-f0-fort'});
  assert.equal(off.mode, '2d');
  assert.equal(off.reason, 'not-enabled');

  // Nicholas enabled + Castle Delmont -> automatic 3D entry (no separate preview button required)
  const auto3d = resolveSettlementEntry({state: {preview3d: true}, placeId: 'region-5-p0-c0-f0-fort'});
  assert.equal(auto3d.mode, '3d');
  assert.equal(auto3d.configUrl, '/preview/delmont-3d/config');
  assert.equal(auto3d.modelsUrl, '/preview/delmont-3d/models');

  // Nicholas enabled + unsupported town -> explicit 2D fallback
  const unsup = resolveSettlementEntry({state: {preview3d: true}, placeId: 'region-1-p0-c0-f0-city'});
  assert.equal(unsup.mode, '2d');
  assert.equal(unsup.reason, 'unsupported-location');
  assert.match(unsup.label, /Castle Delmont only/i);

  // Explicit user 2D toggle or WebGL unavailable -> clean 2D fallback
  assert.equal(resolveSettlementEntry({state: {preview3d: true}, placeId: 'region-5-p0-c0-f0-fort', force2d: true}).reason, 'user-fallback-2d');
  assert.equal(resolveSettlementEntry({state: {preview3d: true}, placeId: 'region-5-p0-c0-f0-fort', webglSupported: false}).reason, 'webgl-unavailable');
});

test('transition context preserves authoritative location, gear, horse, companions, time & Atlas vs Road Journey exit', () => {
  const baseState = {
    day: 71,
    actor: {id: 'delmont', name: 'Lord Delmont', regionId: 'region-5', gold: 320, soldiers: 45},
    service: {followers: [['mccray', {role: 'Protector'}]]},
  };
  const wardrobe = {owned: [{id: 'w1', type: 'surcoat', slot: 'body', name: 'Delmont Surcoat', worn: true}, {id: 'w2', type: 'cloak', slot: 'cloak', name: 'Wool Cloak', worn: false}]};

  // Standing in town -> exit restores Strategic Atlas
  const atTown = buildTransitionContext({state: baseState, exploration: {location: 'region-5-p0-c0-f0-fort', journey: null}, wardrobe, placeId: 'region-5-p0-c0-f0-fort'});
  assert.equal(atTown.actorId, 'delmont');
  assert.equal(atTown.day, 71);
  assert.equal(atTown.wornItems.length, 1);
  assert.equal(atTown.companions.length, 1);
  assert.equal(atTown.returnTarget, 'atlas');
  assert.equal(atTown.returnLabel, 'Exit to Strategic Atlas');

  // On the road -> exit restores active Road Journey
  const onRoad = buildTransitionContext({
    state: baseState,
    exploration: {location: 'region-5-p0-c0-f0-fort', journey: {destination: 'region-5-p1-c0-f0-city'}},
    wardrobe,
    placeId: 'region-5-p0-c0-f0-fort',
  });
  assert.equal(onRoad.journeyActive, true);
  assert.equal(onRoad.returnTarget, 'road-journey');
  assert.equal(onRoad.returnLabel, 'Return to Road Journey');
});

test('loading & runtime errors classify cleanly to automatic 2D recovery', () => {
  assert.equal(classifyTransitionError(new Error('HTTP 404')).code, 'unauthorized-or-disabled');
  assert.equal(classifyTransitionError(new Error('WebGL context lost')).code, 'webgl-error');
  assert.equal(classifyTransitionError(new Error('0 models configured on server (assetRoot)')).code, 'assets-unavailable');
  assert.equal(classifyTransitionError(new Error('network timeout')).fallback, '2d');
});

test('SETTLEMENT-MAP-EXIT-79: Open Map -> Close Map preserves exact character position, mount & interior state', () => {
  let scene = {
    zone: 'tavern', px: 2.35, pz: -1.75, yaw: 1.42,
    mounted: false, hx: 9.1, hz: -0.7,
    companion: {id: 'npc-1', x: 3.1, z: -1.2},
    placeId: 'region-5-p0-c0-f0-fort', day: 71,
  };
  let restored = null;
  const ctrl = createMapOverlayController(() => scene, snap => { restored = snap; scene = {...snap}; });

  assert.equal(ctrl.isOpen(), false);
  const snap = ctrl.openMap();
  assert.equal(ctrl.isOpen(), true);
  assert.deepEqual(snap, captureSceneSnapshot(scene));

  // Mutate live vars while map is open to prove closeMap restores exact snapshot
  scene.px = 99; scene.zone = 'exterior';
  const back = ctrl.closeMap();
  assert.equal(ctrl.isOpen(), false);
  assert.equal(back.zone, 'tavern');
  assert.equal(back.px, 2.35);
  assert.equal(back.pz, -1.75);
  assert.equal(back.yaw, 1.42);
  assert.equal(back.hx, 9.1);
  assert.equal(back.companion.id, 'npc-1');
  assert.deepEqual(restored, back);
});

test('SETTLEMENT-MAP-EXIT-79: Leave Town exits sub-venue authoritatively to World Atlas & respects travel rules', () => {
  // 1. Inside a tavern sub-venue -> plan requires zero-day authoritative exit to town, then allows onward journey
  const planInTavern = buildLeaveTownPlan({
    state: {actor: {regionId: 'region-5'}},
    exploration: {location: 'region-5-p0-c0-f0-city-tavern', venue: 'tavern', journey: null},
    placeId: 'region-5-p0-c0-f0-city',
  });
  assert.equal(planInTavern.needsVenueExit, true);
  assert.deepEqual(planInTavern.venueExitPayload, {destination: 'region-5-p0-c0-f0-city'});
  assert.equal(planInTavern.atlasTarget, 'Strategic atlas');
  assert.equal(planInTavern.allowOnwardJourney, true);

  // Verify authoritative zero-day personalTravel exit from tavern -> town in real world state
  const w = initializeStrategy(seedWorld(600));
  initializeGeography(w);
  const city = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'city');
  const me = w.actors.delmont;
  me.kind = 'player'; me.gold = 200; me.food = 80;
  explorationMap(w, me.id);
  w.exploration.locations[me.id] = city.id;
  personalTravel(w, me.id, city.id + '-tavern');
  assert.equal(w.exploration.locations[me.id], city.id + '-tavern');
  const dayBefore = w.day;
  const exitStep = personalTravel(w, me.id, city.id);
  assert.equal(exitStep.days, 0);
  assert.equal(w.day, dayBefore, 'leaving tavern to town gate spends no days');
  assert.equal(w.exploration.locations[me.id], city.id, 'authoritative settlement location restored for onward travel');

  // 2. Active road journey -> onward journey blocked with clear reason respecting travel rules
  const planOnRoad = buildLeaveTownPlan({
    state: {actor: {regionId: 'region-5'}},
    exploration: {location: 'region-5-p0-c0-f0-fort', venue: null, journey: {destination: 'region-5-p1-c0-f0-city'}},
    placeId: 'region-5-p0-c0-f0-fort',
  });
  assert.equal(planOnRoad.needsVenueExit, false);
  assert.equal(planOnRoad.allowOnwardJourney, false);
  assert.match(planOnRoad.journeyBlockedReason, /already underway/i);

  // 3. Desktop & mobile Open Map + Leave Town controls exist in both embedded & standalone 3D views (>= 44px)
  const entrySrc = readFileSync(new URL('../settlement-3d-entry.js', import.meta.url), 'utf8');
  const htmlSrc = readFileSync(new URL('../dev/slice/delmont.html', import.meta.url), 'utf8');
  assert.match(entrySrc, /Open Map \(Tab\)/);
  assert.match(entrySrc, /Leave Town/);
  assert.match(entrySrc, /min-height:44px/);
  assert.match(htmlSrc, /Open Map \(Tab\)/);
  assert.match(htmlSrc, /Leave Town/);
});
