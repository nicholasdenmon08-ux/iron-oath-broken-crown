// ASSET-INTEGRATION-126 test suite:
// Verifies private flag-off handoff-124 candidate validation (including private-only b61 knight
// derivative isolation, licence/provenance, GLB integrity, and runtime budgets), existing approved
// art precedence, licensed System G6 modular mesh separation/socket compatibility & relaxed grips,
// seated mounted rider pose, coherent cinematic materials/lighting/LODs, and route gating.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {
  PRIVATE_ONLY_CANDIDATES, HANDOFF_124_ROLES, G6_RELAXED_GRIPS, RIDER_POSE,
  validateHandoffCandidate, resolveSceneAssetId, inspectRigSockets,
  applyModularEquipmentToRig, applyRiderPoseToRig, applyCinematicMaterials,
  configureCinematicLighting, applySceneLods,
} from '../dev/slice/asset-integration.js';
import {syncTacticalViewToFormations} from '../dev/slice/tactical-formations.js';
import {sliceLibrary, sliceRoute} from '../slice-dev.js';
import {preview3dRoute, preview3dLibrary} from '../preview-3d-gate.js';
import {objToGlb, parseMtl} from '../scripts/slice/obj2glb.mjs';
import {glbStats} from '../model3d-gate.js';

const sha = b => createHash('sha256').update(b).digest('hex');
const OBJ = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvn 0 0 1\nusemtl Armor\nf 1//1 2//1 3//1 4//1\n';
const MTL = 'newmtl Armor\nKd 0.65 0.55 0.45\n';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

function makeFakeG6Rig() {
  const mkBone = name => ({isBone: true, name, rotation: {x: 0, y: 0, z: 0}, children: [], add(c) { c.parent = this; this.children.push(c); }});
  const mkMesh = (name, matName = 'steel') => ({
    isMesh: true, name, visible: true, castShadow: false, receiveShadow: false,
    quaternion: {x: 0, y: 0, z: 0, w: 1, set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; }},
    material: {name: matName, color: {r: 0.9, g: 0.7, b: 0.55, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; }}, roughness: 0.9, metalness: 0.1},
  });
  const nodes = [
    mkBone('pelvis'), mkBone('torso'), mkBone('head'), mkBone('wep_pos_R'), mkBone('wep_pos_L'),
    mkBone('leg_upper_L'), mkBone('leg_upper_R'), mkBone('leg_lower_L'), mkBone('leg_lower_R'),
    mkMesh('head_default', 'skin_face'),
    mkMesh('heavy_helmet', 'steel_helm'),
    mkMesh('heavy_armor', 'steel_plate'),
    mkMesh('heavy_gloves', 'leather_gloves'),
    mkMesh('heavy_boots', 'leather_boots'),
    mkMesh('wep_main_hand_sword_old', 'steel_blade'),
    mkMesh('wep_two_handed_sword', 'steel_greatsword'),
    mkMesh('wep_shield_old', 'steel_shield'),
  ];
  return {nodes, byName: Object.fromEntries(nodes.map(n => [n.name, n])), traverse(fn) { nodes.forEach(fn); }};
}

test('126 candidate gate: approves valid private handoff-124 candidates (incl. b61 private-only) and blocks public/unverified', () => {
  const glb = objToGlb(OBJ, parseMtl(MTL));
  const st = glbStats(glb);
  const b61 = {
    id: 'slice:handoff-124:knight_b61',
    dir: 'handoff-124',
    file: 'knight_b61.glb',
    tier: 'hero',
    privateOnly: true,
    sha256: sha(glb),
    bytes: glb.length,
    triangles: st.triangles,
    textureBytes: st.textureBytes,
    maxTextureEdge: st.maxTextureEdge,
    licence: {id: 'private-derivative', name: 'Private dev derivative (handoff-124 b61)', commercialUse: false, webglDelivery: false},
    provenance: {method: 'Merlin handoff-124 derivative', source: 'b61-private-knight'},
    approval: {status: 'pending'},
  };

  assert.ok(PRIVATE_ONLY_CANDIDATES.has(b61.id));
  assert.deepEqual(validateHandoffCandidate(b61, {context: 'private-dev'}), [], 'b61 allowed in private-dev');
  assert.ok(validateHandoffCandidate(b61, {context: 'public'}).length > 0, 'b61 refused in public context');
  assert.ok(validateHandoffCandidate(b61, {context: 'production'}).length > 0, 'b61 refused in production context');

  // Refused vendors, over-budget triangles, and rejected status are always blocked
  assert.ok(validateHandoffCandidate({...b61, id: 'slice:handoff-124:horse', privateOnly: false, triangles: 99999, tier: 'mount', licence: {id: 'CC0-1.0', commercialUse: true, webglDelivery: true}, provenance: {method: 'dl', source: 'pack', url: 'https://example.org/p'}}, {context: 'private-dev'}).length > 0);
  assert.ok(validateHandoffCandidate({...b61, id: 'slice:handoff-124:sword_1h', privateOnly: false, licence: {id: 'CC0-1.0', commercialUse: true, webglDelivery: true}, provenance: {method: 'dl', source: 'TurboSquid', url: 'https://example.org/p'}}, {context: 'private-dev'}).length > 0);
  assert.ok(validateHandoffCandidate({...b61, approval: {status: 'rejected'}}, {context: 'private-dev'}).length > 0);

  // Precedence: existing approved art FIRST > private handoff-124 > verified CC0/G6 fallback
  const byId = new Map([
    ['slice:handoff-124:knight_b61', {...b61, approval: 'pending'}],
    ['slice:g6-walk:g6_male_loadout', {id: 'slice:g6-walk:g6_male_loadout', approval: 'pending'}],
  ]);
  assert.equal(resolveSceneAssetId('knight', byId, {context: 'private-dev'}), 'slice:handoff-124:knight_b61');
  assert.equal(resolveSceneAssetId('knight', byId, {context: 'preview'}), 'slice:g6-walk:g6_male_loadout', 'preview context skips private-only b61');

  // When an existing asset is approved, approved art strictly wins over pending private handoff-124
  byId.set('slice:g6-walk:g6_male_loadout', {id: 'slice:g6-walk:g6_male_loadout', approval: 'approved'});
  assert.equal(resolveSceneAssetId('knight', byId, {context: 'private-dev'}), 'slice:g6-walk:g6_male_loadout', 'existing approved art takes precedence');
});

test('126 G6 modular sockets, relaxed grips, two-hand fallback, external weapon attachment & rider pose', () => {
  const rig = makeFakeG6Rig();
  const info = inspectRigSockets(rig);
  assert.equal(info.compatible, true);
  assert.equal(info.missingSockets.length, 0);
  assert.equal(info.boneCount, 9);

  // Walking with a two-handed sword falls back honestly to 1H sword + shield with grip-fit relaxed quaternions
  const walkRes = applyModularEquipmentToRig(rig, {
    equipped: {
      helm: {name: 'Great Helm'},
      armour: {name: 'Plate Cuirass'},
      weapon: {name: 'Two-Handed Greatsword'},
      shield: {name: 'Heater Shield'},
      count: 4,
    },
  }, {gait: 'walk', hasTwoHandStance: true, hasWardrobeSync: true});
  assert.equal(walkRes.twoHandFallback, true);
  assert.equal(rig.byName.heavy_helmet.visible, true);
  assert.equal(rig.byName.wep_main_hand_sword_old.visible, true);
  assert.equal(rig.byName.wep_two_handed_sword.visible, false);
  assert.equal(rig.byName.wep_shield_old.visible, true);
  assert.equal(rig.byName.wep_shield_old.quaternion.x, G6_RELAXED_GRIPS.wep_shield_old[0]);
  assert.equal(rig.byName.wep_main_hand_sword_old.quaternion.x, G6_RELAXED_GRIPS.wep_main_hand_sword_old[0]);

  // External handoff-124 sword/shield attach cleanly to wep_pos_R / wep_pos_L and hide built-in duplicates
  const extSword = {name: 'handoff_sword', visible: false, parent: null};
  const extShield = {name: 'handoff_shield', visible: false, parent: null};
  const attRes = applyModularEquipmentToRig(rig, {
    equipped: {helm: {name: 'Great Helm'}, armour: {name: 'Mail'}, weapon: {name: 'Longsword'}, shield: {name: 'Kite Shield'}, count: 4},
  }, {gait: 'idle', hasWardrobeSync: true, externalAttachments: {mainHand: extSword, offHand: extShield}});
  assert.equal(attRes.attached, 2);
  assert.equal(extSword.parent, rig.byName.wep_pos_R);
  assert.equal(extShield.parent, rig.byName.wep_pos_L);
  assert.equal(rig.byName.wep_main_hand_sword_old.visible, false, 'built-in sword hidden when external weapon socketed');
  assert.equal(rig.byName.wep_shield_old.visible, false, 'built-in shield hidden when external shield socketed');

  // Mounted rider pose bends thighs & shins astride saddle
  const ride = applyRiderPoseToRig(rig, {mounted: true});
  assert.equal(ride.applied, true);
  assert.equal(ride.bonesAdjusted, 4);
  assert.equal(rig.byName.leg_upper_L.rotation.x, RIDER_POSE.thighPitch);
  assert.equal(rig.byName.leg_lower_R.rotation.x, RIDER_POSE.shinPitch);
  assert.ok(ride.seatOffsetY > 1.0 && ride.seatOffsetY < 1.3);
});

test('126 cinematic materials, lighting, LOD budgets & tactical commander b61 resolution', () => {
  const rig = makeFakeG6Rig();
  const matRes = applyCinematicMaterials(rig, {kind: 'character', tier: 'standard'});
  assert.ok(matRes.updated >= 6);
  assert.ok(rig.byName.heavy_armor.material.metalness >= 0.72);
  assert.ok(rig.byName.heavy_armor.material.roughness <= 0.36);
  assert.equal(rig.byName.head_default.material.metalness, 0.1, 'skin material skipped');

  // Castle stone grading cools warm pinkish plaster toward neutral stone
  const wall = {isMesh: true, name: 'wall_stone', castShadow: false, receiveShadow: false, material: {name: 'plaster', color: {r: 0.91, g: 0.69, b: 0.54, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; }}, roughness: 0.5, metalness: 0.3}};
  applyCinematicMaterials({traverse: fn => fn(wall)}, {kind: 'castle', tier: 'standard'});
  assert.ok(wall.material.color.r - wall.material.color.b < 0.15, 'warm plaster cooled to neutral castle stone');
  assert.equal(wall.material.roughness, 0.9);

  // Lighting disables shadows on mobile tier and enables ACESFilmic
  const renderer = {toneMapping: 0, toneMappingExposure: 1, shadowMap: {enabled: true, type: 0}};
  const mobLight = configureCinematicLighting({ACESFilmicToneMapping: 4, PCFSoftShadowMap: 2}, renderer, {}, {tier: 'mobile', zone: 'exterior'});
  assert.equal(mobLight.shadows, false);
  assert.equal(renderer.shadowMap.enabled, false);
  assert.equal(renderer.toneMapping, 4);

  // Distance LOD culls far non-essential props on mobile while keeping essential keep visible
  const nearProp = {obj: {position: {x: 4, z: 4}, visible: true}, tris: 1200, essential: false};
  const farProp = {obj: {position: {x: 80, z: 80}, visible: true}, tris: 5000, essential: false};
  const farKeep = {obj: {position: {x: 90, z: 90}, visible: true}, tris: 3000, essential: true};
  const lod = applySceneLods([nearProp, farProp, farKeep], {x: 0, z: 0}, {tier: 'mobile'});
  assert.equal(nearProp.obj.visible, true);
  assert.equal(farProp.obj.visible, false, 'far non-essential prop culled on mobile');
  assert.equal(farKeep.obj.visible, true, 'essential keep stays visible');
  assert.equal(lod.culled, 1);
  assert.equal(lod.withinBudget, true);

  // Tactical formations select private b61 commander when present in private-dev manifest
  const plan = syncTacticalViewToFormations({
    turn: 1, side: 'attacker', width: 10, height: 10,
    commanders: [{id: 'delmont', side: 'attacker', name: 'Lord Delmont', mounted: true}],
    units: [{id: 'u1', name: 'Westmark Knights', side: 'attacker', type: 'cavalry', formation: 'wedge', x: 2, y: 2, facing: [1, 0], count: 20, initial: 20, morale: 90}],
  }, {
    tier: 'standard',
    availableById: new Map([
      ['slice:handoff-124:knight_b61', {id: 'slice:handoff-124:knight_b61', privateOnly: true, approval: 'pending'}],
      ['slice:handoff-124:horse', {id: 'slice:handoff-124:horse', approval: 'pending'}],
    ]),
    context: 'private-dev',
  });
  const cmdExtra = plan.formations[0].extras.find(e => e.role === 'commander');
  assert.equal(cmdExtra.modelId, 'slice:handoff-124:knight_b61');
  assert.equal(cmdExtra.mountModelId, 'slice:handoff-124:horse');
});

test('126 route serving: dev slice serves asset-integration.js & private b61 GLB; preview-3d serves modular JS & blocks b61', () => {
  const devEnv = {IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes', NODE_ENV: 'development'};
  const devRes = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/asset-integration.js'}, devRes, {env: devEnv, json: jsonFn});
  assert.equal(devRes.status, 200);

  // Preview 3D serves all Delmont ESM imports cleanly for authenticated allowlisted Nicholas, 404 otherwise
  const prevEnv = {NODE_ENV: 'production', RAILWAY_SERVICE_ID: 'prod', IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'delmont'};
  for (const p of ['/preview/delmont-3d/asset-integration.js', '/preview/delmont-3d/character-appearance.js', '/preview/delmont-3d/living-scene-adapter.js']) {
    const okRes = fakeRes();
    preview3dRoute({method: 'GET', url: p}, okRes, {env: prevEnv, accountId: 'acc-n', actorId: 'delmont', json: jsonFn});
    assert.equal(okRes.status, 200, `authenticated preview serves ${p}`);
    const denyRes = fakeRes();
    preview3dRoute({method: 'GET', url: p}, denyRes, {env: prevEnv, accountId: null, actorId: null, json: jsonFn});
    assert.equal(denyRes.status, 404, `unauthenticated preview blocks ${p}`);
  }

  // Disk-backed sliceLibrary serves verified private b61 in private-dev, while preview3dLibrary refuses b61
  const root = mkdtempSync(join(tmpdir(), 'handoff124-'));
  const glb = objToGlb(OBJ, parseMtl(MTL)), st = glbStats(glb);
  try {
    mkdirSync(join(root, 'handoff-124'));
    writeFileSync(join(root, 'handoff-124/knight_b61.glb'), glb);
    const b61Rec = {
      id: 'slice:handoff-124:knight_b61', dir: 'handoff-124', file: 'knight_b61.glb', tier: 'hero',
      privateOnly: true, sha256: sha(glb), bytes: glb.length,
      triangles: st.triangles, textureBytes: st.textureBytes, maxTextureEdge: st.maxTextureEdge,
      licence: {id: 'private-derivative', commercialUse: false, webglDelivery: false},
      provenance: {method: 'handoff-124', source: 'b61-knight'},
      approval: {status: 'pending'},
    };
    const devLib = sliceLibrary({manifest: {models: [b61Rec]}, root});
    assert.equal(devLib.models.length, 1);
    assert.equal(devLib.models[0].privateOnly, true);

    const prevLib = preview3dLibrary({manifest: {models: [b61Rec]}, root});
    assert.equal(prevLib.models.length, 0, 'preview3dLibrary never serves private-only b61');
  } finally {
    rmSync(root, {recursive: true, force: true});
  }

  // Verify G6 modular split script exists and references required sockets
  const py = readFileSync(new URL('../scripts/slice/g6-modular-split.py', import.meta.url), 'utf8');
  assert.match(py, /wep_pos_R/);
  assert.match(py, /wep_pos_L/);
  assert.match(py, /g6-modular-report\.json/);
  assert.ok(Object.keys(HANDOFF_124_ROLES).length >= 16);
});
