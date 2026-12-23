// CINEMATIC-DELMONT-128 test suite:
// 1. Deterministic reusable settlement + forest-road scene assembly across realms, instanced
//    vegetation groups, schedule-only NPC placement (zero invented NPCs), and lazy streaming bytes.
// 2. Adaptive 30fps quality governor & honest emulated vs real-device runtime telemetry.
// 3. Complete isolated-world authoritative playable loop: equip (/wardrobe) -> ride forest road ->
//    gate -> dismount -> enter populated tavern -> speak (/tavern-conversation) -> trade (/trade) ->
//    recruit (/recruit) -> return to road -> resolve encounter (/road-encounter) -> save/reload.
// 4. Route serving for scene-assembler.js under dev slice & authenticated Nicholas preview gates.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld, recruit, trade} from '../world.js';
import {wardrobeAction, wardrobeView} from '../apparel.js';
import {settlementView} from '../settlement-view.js';
import {tavernConversation} from '../social-memory.js';
import {resolveEncounter} from '../exploration.js';
import {sliceRoute} from '../slice-dev.js';
import {preview3dRoute} from '../preview-3d-gate.js';
import {
  PLACE_ID, ANCHORS,
  createSliceState, stepMovement, toggleMount, enterTavern, exitTavern,
  bindCompanion, nearbyInteraction, cinematicLoopOf,
} from '../dev/slice/delmont-core.js';
import {
  REALM_ARCHITECTURES, CAMERA_COMPOSITIONS,
  assembleSettlementScene, detectRuntimeEnvironment, createAdaptiveQualityGovernor,
} from '../dev/slice/scene-assembler.js';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('128 deterministic reusable assembly: identical layout, instanced forest road, schedule-only NPCs & streaming bytes', () => {
  const manifest = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8'));
  const byId = new Map(manifest.models.map(m => [m.id, m]));
  // Inject a private handoff-127 hero knight to verify rolling delivery pickup
  byId.set('slice:handoff-127:knight_hero', {id: 'slice:handoff-127:knight_hero', bytes: 980000, triangles: 4800, approval: 'pending'});

  const opts = {
    realmKey: 'westmark',
    placeId: PLACE_ID,
    seed: 128,
    hour: 18,
    weather: 'clear',
    tier: 'standard',
    settlement: {
      tavern: {keeper: {id: 'npc-keep', role: 'Innkeeper'}},
      people: [
        {id: 'npc-keep', name: 'Bramwell', age: 44, kind: 'npc', present: true, talk: {allowed: true}},
        {id: 'npc-minor', name: 'Young Elswyth', age: 12, kind: 'npc', isMinor: true, present: true, talk: {allowed: true}},
        {id: 'rowan', name: 'Rowan', age: 35, kind: 'npc', present: true, talk: {allowed: true}},
      ],
    },
    livingScene: {
      here: {
        household: [
          {id: 'hh-1', displayName: 'Ser Gareth', role: 'Castellan', zone: 'great_hall', present: true, schedule: {start: 6, end: 22}},
          {id: 'hh-off', displayName: 'Night Watch', role: 'Guard', zone: 'exterior', present: true, schedule: {start: 22, end: 24}},
        ],
      },
    },
    exploration: {
      encounter: {contact: 'npc-road', name: 'Wandering Pedlar', kind: 'traveling merchant', place: PLACE_ID, day: 12},
    },
    availableById: byId,
    context: 'private-dev',
  };

  const a1 = assembleSettlementScene(opts);
  const a2 = assembleSettlementScene(opts);
  assert.deepEqual(a1, a2, 'same seed/state produces bit-identical deterministic scene assembly');

  assert.equal(a1.heroModelId, 'slice:handoff-127:knight_hero', 'picks up rolling handoff-127 candidate');
  assert.equal(a1.lighting.phase, 'golden', 'hour 18 uses golden-hour sun & fog');
  assert.equal(Object.keys(REALM_ARCHITECTURES).length, 6, 'reusable across all 6 canonical realms');
  assert.ok(CAMERA_COMPOSITIONS.approach_establishing && CAMERA_COMPOSITIONS.encounter_twoshot);

  // Instanced forest road groups target O(1) draw calls per vegetation type
  const forestGroup = a1.instancedGroups.find(g => g.id === 'forest-trees-large');
  assert.ok(forestGroup && forestGroup.instances.length >= 6 && forestGroup.drawCallTarget === 1);

  // Authoritative NPCs only: minors, Rowan, and off-duty household are strictly excluded
  const npcIds = a1.npcs.map(n => n.id);
  assert.ok(npcIds.includes('npc-keep'));
  assert.ok(npcIds.includes('hh-1'));
  assert.ok(!npcIds.includes('npc-minor'), 'minors never spawned');
  assert.ok(!npcIds.includes('rowan'), 'Rowan never spawned as tavern NPC');
  assert.ok(!npcIds.includes('hh-off'), 'off-duty household excluded at hour 18');
  assert.equal(a1.roadEncounter?.id, 'npc-road');

  // Empty server data spawns ZERO invented NPCs or encounters
  const empty = assembleSettlementScene({realmKey: 'northreach', placeId: 'north-1', availableById: byId});
  assert.equal(empty.npcs.length, 0, 'zero invented NPCs when settlement/livingScene empty');
  assert.equal(empty.roadEncounter, null, 'zero invented road encounters');

  // Lazy streaming separates critical first-paint assets from deferred background assets and tracks bytes
  assert.ok(a1.streaming.critical.length > 0 && a1.streaming.deferred.length > 0);
  assert.ok(a1.streaming.criticalBytes > 0 && a1.streaming.totalAssetBytes > a1.streaming.criticalBytes);
});

test('128 adaptive 30fps governor & honest emulated vs real-device telemetry', () => {
  const emu = detectRuntimeEnvironment({rendererInfo: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))', userAgent: 'HeadlessChrome/130'});
  assert.equal(emu.runtimeKind, 'emulated');
  const realMob = detectRuntimeEnvironment({rendererInfo: 'Apple GPU', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'});
  assert.equal(realMob.runtimeKind, 'real-device');
  assert.equal(realMob.deviceClass, 'mobile');

  const gov = createAdaptiveQualityGovernor({initialTier: 'standard', targetFps: 30, windowSize: 10, runtime: realMob});
  gov.recordAssetBytes(4 * 1024 * 1024);

  // Sustained slow frames (42ms -> ~23.8 fps) trigger automatic downgrade to mobile tier
  let last = null;
  for (let i = 0; i < 10; i++) last = gov.recordFrame(42, {drawCalls: 48, triangles: 52000, heapBytes: 64 * 1048576});
  assert.equal(last.changed, true);
  assert.equal(last.tier, 'mobile');
  assert.equal(last.settings.shadows, false);
  const snapDown = gov.snapshot();
  assert.equal(snapDown.meetsTarget, false);
  assert.equal(snapDown.drawCalls, 48);
  assert.equal(snapDown.memoryMB, 64);
  assert.equal(snapDown.assetBytesLoaded, 4 * 1024 * 1024);

  // Sustained fast frames (14ms -> ~71 fps) recover quality back up to standard
  for (let i = 0; i < 10; i++) last = gov.recordFrame(14, {drawCalls: 26, triangles: 28000, heapBytes: 58 * 1048576});
  assert.equal(last.changed, true);
  assert.equal(last.tier, 'standard');
  assert.equal(gov.snapshot().meetsTarget, true);
});

test('128 full isolated-world playable loop: ride forest road -> gate -> tavern -> speak/trade/recruit -> road encounter -> persistence', () => {
  const w = seedWorld(600);
  const id = 'delmont';
  w.actors[id].gold = 500;
  (w.exploration ??= {}).locations ??= {};
  w.exploration.journeys ??= {};
  w.exploration.encounters ??= {};
  w.exploration.locations[id] = PLACE_ID;

  // Seed a real adult NPC encounter on the Westmark road (mirrors explorationTick output)
  const settle = settlementView(w, id, PLACE_ID);
  const adults = settle.people.filter(
    p => p && p.id && p.id !== id && p.id !== 'rowan' && p.kind !== 'player' && !p.isMinor && !p.requiresConsent && (p.age == null || p.age >= 18) && p.present !== false && p.talk?.allowed !== false,
  );
  assert.ok(adults.length >= 2, 'Castle Delmont has real adult NPCs for tavern and road encounter');
  const tavernNpc = adults[0];
  const roadNpc = adults[1];
  w.exploration.encounters[id] = {day: w.day, place: PLACE_ID, contact: roadNpc.id, name: roadNpc.name, kind: 'traveling merchant'};

  // 1. Authoritative equip (/wardrobe)
  const w0 = wardrobeView(w, id);
  const item = w0.catalogue.find(c => c.price > 0 && c.price <= w0.gold);
  wardrobeAction(w, id, {action: 'buy', type: item.type});
  const owned = wardrobeView(w, id).owned.find(o => o.type === item.type);
  wardrobeAction(w, id, {action: 'wear', item: owned.id});

  // 2. Runtime spatial loop: mount on forest road -> ride through gate -> dismount -> enter tavern
  const st = createSliceState({hour: 14});
  st.milestones.equipped = true;
  st.roadEncounter = {contact: roadNpc.id, name: roadNpc.name, kind: 'traveling merchant', place: PLACE_ID, x: ANCHORS.roadEncounter.x, z: ANCHORS.roadEncounter.z};
  st.npcs.push({id: tavernNpc.id, name: tavernNpc.name, role: 'Innkeeper', isKeeper: true, x: -2.4, z: -1.5, yaw: 0, talked: false, recruited: false});

  st.player.x = ANCHORS.horseStart.x + 1.0; st.player.z = ANCHORS.horseStart.z + 1.0;
  assert.equal(toggleMount(st).ok, true);
  st.player.x = 0; st.player.z = 12.5;
  for (let i = 0; i < 20; i++) stepMovement(st, {forward: true}, 0.05);
  assert.equal(st.milestones.enteredGate, true);

  st.player.x = ANCHORS.tavernDoor.x - 1.2; st.player.z = ANCHORS.tavernDoor.z;
  assert.equal(enterTavern(st).ok, true);
  assert.equal(st.horse.mounted, false, 'dismounted at tavern');

  // 3. Authoritative speak (/tavern-conversation), trade (/trade), and recruit (/recruit)
  const conv = tavernConversation(w, id, tavernNpc.id);
  assert.equal(conv.other, tavernNpc.id);
  st.milestones.spokeNpc = true;

  const goldBeforeTrade = w.actors[id].gold;
  const good = Object.keys(w.regions[w.actors[id].regionId].market ?? {})[0] ?? 'grain';
  trade(w, id, good, 1, true);
  assert.ok(w.actors[id].gold < goldBeforeTrade, 'authoritative /trade deducted gold');
  assert.ok((w.actors[id].inventory?.[good] ?? 0) >= 1, 'authoritative /trade added inventory');
  st.milestones.traded = true;

  const troopsBefore = w.actors[id].soldiers;
  recruit(w, id, 'levy', 1);
  assert.equal(w.actors[id].soldiers, troopsBefore + 1);
  bindCompanion(st, st.npcs[0]);

  // 4. Exit tavern with companion -> return to forest approach road -> resolve authoritative /road-encounter
  assert.equal(exitTavern(st).ok, true);
  st.player.x = ANCHORS.roadEncounter.x - 1.0; st.player.z = ANCHORS.roadEncounter.z;
  stepMovement(st, {back: true}, 0.05);
  assert.equal(st.milestones.returnedToRoad, true);
  assert.equal(nearbyInteraction(st)?.kind, 'road-encounter');

  const insightBefore = w.actors[id].insight ?? 50;
  const encRes = resolveEncounter(w, id, 'listen');
  assert.equal(encRes.contact, roadNpc.id);
  assert.ok(encRes.dialogue.length >= 2, 'authoritative road encounter returned dialogue');
  assert.equal(w.exploration.encounters[id], undefined, 'resolved encounter cleared on server');
  assert.ok((w.actors[id].insight ?? 50) >= insightBefore);
  st.roadEncounter = null;
  st.milestones.resolvedEncounter = true;

  const loop = cinematicLoopOf(st);
  assert.equal(loop.length, 10);
  assert.ok(loop.every(m => m.done), 'all 10 CINEMATIC-DELMONT-128 vertical slice milestones complete');

  // 5. Save/reload persistence roundtrip
  const reloaded = JSON.parse(JSON.stringify(w));
  assert.equal(reloaded.actors[id].soldiers, troopsBefore + 1);
  assert.ok((reloaded.actors[id].inventory?.[good] ?? 0) >= 1);
  assert.ok(reloaded.actors[id].travelJournal?.some(j => j.contact === roadNpc.id && j.choice === 'listen'));
});

test('128 route serving: scene-assembler.js served under dev slice and authenticated preview gates only', () => {
  const devRes = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/scene-assembler.js'}, devRes, {env: {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'development'}, json: jsonFn});
  assert.equal(devRes.status, 200);

  const prevEnv = {NODE_ENV: 'production', RAILWAY_SERVICE_ID: 'prod', IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'delmont'};
  const prevOk = fakeRes();
  preview3dRoute({method: 'GET', url: '/preview/delmont-3d/scene-assembler.js'}, prevOk, {env: prevEnv, accountId: 'acc-n', actorId: 'delmont', json: jsonFn});
  assert.equal(prevOk.status, 200);

  const prevDeny = fakeRes();
  preview3dRoute({method: 'GET', url: '/preview/delmont-3d/scene-assembler.js'}, prevDeny, {env: prevEnv, accountId: null, actorId: null, json: jsonFn});
  assert.equal(prevDeny.status, 404);
});
