// ASSET-INTEGRATION-126 (DEV / PRIVATE FLAG-OFF ONLY — PROVISIONAL):
// Unified private asset-integration, handoff-124 candidate validation, licensed System G6 modular
// equipment/socket controller, mounted rider pose, coherent cinematic PBR/lighting normalizer,
// and distance-based LOD/budget manager shared across Delmont 3D and Tactical 3D scenes.
//
// Rules enforced by construction:
// 1. Existing approved art ALWAYS takes precedence over private candidates.
// 2. Private-only candidates (including b61 knight derivative) are strictly restricted to
//    context === 'private-dev' (flag-off development scenes) and refused for public/production.
// 3. Every candidate must pass licence, provenance, sha256, valid GLB and runtime budget checks.
// 4. Zero placeholder primitive stand-ins: all equipment/character/mount roles resolve to real GLBs.

export const ASSET_INTEGRATION_VERSION = 1;

// Private-only candidate IDs (e.g. b61 knight derivative) — NEVER permitted in public/release delivery.
export const PRIVATE_ONLY_CANDIDATES = Object.freeze(new Set([
  'slice:handoff-124:knight_b61',
]));

// Mirrors model3d-gate.js BUDGETS so browser and Node callers enforce identical runtime ceilings.
const MiB = 1024 * 1024, KiB = 1024;
export const RUNTIME_BUDGETS = Object.freeze({
  hero: Object.freeze({group: 'figure', triangles: 12000, bytes: 3 * MiB, textureBytes: 2.5 * MiB, maxTextureEdge: 1024}),
  npc: Object.freeze({group: 'figure', triangles: 3000, bytes: 1 * MiB, textureBytes: 768 * KiB, maxTextureEdge: 512}),
  mount: Object.freeze({group: 'figure', triangles: 5000, bytes: 2 * MiB, textureBytes: 1.5 * MiB, maxTextureEdge: 1024}),
  prop: Object.freeze({group: 'prop', triangles: 1500, bytes: 256 * KiB, textureBytes: 192 * KiB, maxTextureEdge: 512}),
  foliage: Object.freeze({group: 'environment', triangles: 800, bytes: 128 * KiB, textureBytes: 96 * KiB, maxTextureEdge: 256}),
  'building-hero': Object.freeze({group: 'building', triangles: 120000, bytes: 40 * MiB, textureBytes: 32 * MiB, maxTextureEdge: 4096}),
  building: Object.freeze({group: 'building', triangles: 30000, bytes: 12 * MiB, textureBytes: 8 * MiB, maxTextureEdge: 2048}),
  tree: Object.freeze({group: 'environment', triangles: 40000, bytes: 8 * MiB, textureBytes: 4 * MiB, maxTextureEdge: 2048}),
  hedgerow: Object.freeze({group: 'environment', triangles: 4000, bytes: 1 * MiB, textureBytes: 512 * KiB, maxTextureEdge: 1024}),
});

export const ALLOWED_PRIVATE_LICENCES = Object.freeze(new Set([
  'CC0-1.0', 'MIT', 'CC-BY-3.0', 'CC-BY-4.0', 'own', 'private-derivative',
]));

export const REFUSED_VENDOR_PATTERNS = Object.freeze([
  [/turbo\s*squid/i, 'TurboSquid models are refused for live WebGL delivery'],
  [/\bfab\b|fab\.com|unreal\s*(engine\s*)?marketplace|quixel|megascans/i, 'Fab / Unreal Marketplace models are refused for live WebGL delivery'],
  [/unity\s*asset\s*store|assetstore\.unity/i, 'Unity Asset Store models are refused for live WebGL delivery'],
  [/cgtrader/i, 'CGTrader models are refused for live WebGL delivery'],
  [/codema/i, 'CODEMA is refused until its licence is verified'],
  [/\b(gpl|lgpl|agpl)\b|share-?alike|\bby-sa\b/i, 'GPL and share-alike assets are refused'],
]);

const HEX64 = /^[0-9a-f]{64}$/;
const SLICE_ID_RE = /^slice:[a-z0-9-]+(:[a-z0-9._-]+)+$/;
const REL_GLB_RE = /^[a-z0-9][a-z0-9/_-]*\.glb$/;

// Ordered candidate precedence per scene role:
//   1) Any explicitly approved record in manifest for that role (evaluated first by resolveSceneAssetId)
//   2) Verified handoff-124 private candidates (b61 private-only, horse, sword/shield, env, villagers)
//   3) Verified CC0/G6 library assets already in dev/slice/models.json
export const HANDOFF_124_ROLES = Object.freeze({
  knight: Object.freeze([
    'slice:handoff-127:knight_hero',
    'slice:handoff-124:knight_b61',
    'slice:g6-walk:g6_male_loadout',
    'slice:g6-walk:g6_male_guard_heavy',
    'slice:quaternius-knight:quaternius_knight',
  ]),
  commander: Object.freeze([
    'slice:handoff-127:knight_hero',
    'slice:handoff-124:knight_b61',
    'slice:g6-walk:g6_male_loadout',
    'slice:g6-walk:g6_male_guard_heavy',
  ]),
  horse: Object.freeze([
    'slice:handoff-127:horse',
    'slice:handoff-124:horse',
    'slice:quaternius-horse:quaternius_horse',
  ]),
  sword1h: Object.freeze([
    'slice:handoff-127:sword_1h',
    'slice:handoff-124:sword_1h',
    'slice:g6-modular:wep_main_hand_sword_old',
  ]),
  sword2h: Object.freeze([
    'slice:handoff-127:sword_2h',
    'slice:handoff-124:sword_2h',
    'slice:g6-modular:wep_two_handed_sword',
  ]),
  shield: Object.freeze([
    'slice:handoff-127:shield',
    'slice:handoff-124:shield',
    'slice:g6-modular:wep_shield_old',
  ]),
  guardHeavy: Object.freeze([
    'slice:handoff-127:guard_heavy',
    'slice:handoff-124:guard_heavy',
    'slice:g6-walk:g6_male_guard_heavy',
    'slice:g6-crowd:g6_male_guard_heavy',
  ]),
  guardFemale: Object.freeze([
    'slice:handoff-127:guard_female',
    'slice:handoff-124:guard_female',
    'slice:g6-walk:g6_female_guard_heavy',
    'slice:g6-crowd:g6_female_guard_heavy',
  ]),
  soldierMedium: Object.freeze([
    'slice:handoff-127:soldier_medium',
    'slice:handoff-124:soldier_medium',
    'slice:g6-walk:g6_male_soldier_medium',
    'slice:g6-crowd:g6_male_soldier_medium',
  ]),
  villagerMaleA: Object.freeze([
    'slice:handoff-127:villager_male_a',
    'slice:handoff-124:villager_male_a',
    'slice:g6-walk:g6_male_villager_a',
    'slice:g6-crowd:g6_male_villager_a',
  ]),
  villagerMaleB: Object.freeze([
    'slice:handoff-127:villager_male_b',
    'slice:handoff-124:villager_male_b',
    'slice:g6-walk:g6_male_villager_b',
    'slice:g6-crowd:g6_male_villager_b',
  ]),
  villagerFemaleA: Object.freeze([
    'slice:handoff-127:villager_female_a',
    'slice:handoff-124:villager_female_a',
    'slice:g6-walk:g6_female_villager_a',
    'slice:g6-crowd:g6_female_villager_a',
  ]),
  villagerFemaleB: Object.freeze([
    'slice:handoff-127:villager_female_b',
    'slice:handoff-124:villager_female_b',
    'slice:g6-walk:g6_female_villager_b',
    'slice:g6-crowd:g6_female_villager_b',
  ]),
  blacksmith: Object.freeze([
    'slice:handoff-127:blacksmith',
    'slice:handoff-124:blacksmith',
    'slice:quaternius-village:blacksmith',
  ]),
  marketStand: Object.freeze([
    'slice:handoff-127:marketstand',
    'slice:handoff-124:marketstand',
    'slice:quaternius-village:marketstand-1',
  ]),
  stoneWall: Object.freeze([
    'slice:handoff-127:castle_wall_stone',
    'slice:handoff-124:castle_wall_stone',
    'slice:polyhaven:castle_wall_slates',
    'slice:polyhaven:castle_wall_slates_512',
  ]),
  cobbleGround: Object.freeze([
    'slice:handoff-127:cobblestone_ground',
    'slice:handoff-124:cobblestone_ground',
    'slice:polyhaven:cobblestone_floor_08',
  ]),
  dirtGround: Object.freeze([
    'slice:handoff-127:dirt_ground',
    'slice:handoff-124:dirt_ground',
    'slice:polyhaven:dirt_floor',
  ]),
});

// Validate a handoff-124 candidate record before private flag-off registration or serving.
export function validateHandoffCandidate(rec, {context = 'private-dev'} = {}) {
  const at = `handoff candidate ${rec?.id ?? '(no id)'}`;
  const errs = [];
  if (!SLICE_ID_RE.test(rec?.id ?? '')) errs.push(`${at}: id must match slice:<kit>:<piece>`);
  if (!REL_GLB_RE.test(rec?.file ?? '') || String(rec?.file).includes('..')) errs.push(`${at}: file must be a relative .glb path`);
  if (!HEX64.test(rec?.sha256 ?? '')) errs.push(`${at}: missing 64-char sha256`);

  const isPrivateOnly = Boolean(rec?.privateOnly) || PRIVATE_ONLY_CANDIDATES.has(rec?.id);
  if (isPrivateOnly && context !== 'private-dev') {
    errs.push(`${at}: private-only candidate is strictly refused in ${context} context`);
  }

  const lic = rec?.licence ?? {};
  const prov = rec?.provenance ?? {};
  if (!ALLOWED_PRIVATE_LICENCES.has(lic.id)) {
    errs.push(`${at}: unsupported licence.id ${lic.id ?? 'none'}`);
  }
  if (lic.id === 'private-derivative') {
    if (context !== 'private-dev' || !isPrivateOnly) {
      errs.push(`${at}: private-derivative licence requires privateOnly=true and private-dev context`);
    }
  } else {
    if (lic.commercialUse !== true) errs.push(`${at}: licence must grant commercialUse`);
    if (lic.webglDelivery !== true) errs.push(`${at}: licence must grant webglDelivery`);
  }
  if ((lic.id === 'CC-BY-3.0' || lic.id === 'CC-BY-4.0') && !(typeof lic.credit === 'string' && lic.credit.length > 8)) {
    errs.push(`${at}: CC-BY candidate requires visible credit line`);
  }

  const auditBlob = JSON.stringify([lic, prov]);
  for (const [re, why] of REFUSED_VENDOR_PATTERNS) {
    if (re.test(auditBlob)) errs.push(`${at}: ${why}`);
  }
  if (!prov.method || !prov.source) errs.push(`${at}: provenance requires method and source`);
  if (lic.id !== 'own' && lic.id !== 'private-derivative' && !/^https:\/\//.test(prov.url ?? '')) {
    errs.push(`${at}: third-party provenance requires an https URL`);
  }

  const budget = RUNTIME_BUDGETS[rec?.tier];
  if (!budget) {
    errs.push(`${at}: tier must be one of ${Object.keys(RUNTIME_BUDGETS).join(', ')}`);
  } else {
    if (!(Number.isInteger(rec?.triangles) && rec.triangles > 0)) errs.push(`${at}: missing positive triangles`);
    else if (rec.triangles > budget.triangles) errs.push(`${at}: triangles ${rec.triangles} exceeds ${rec.tier} budget ${budget.triangles}`);
    if (!(Number.isInteger(rec?.bytes) && rec.bytes > 0)) errs.push(`${at}: missing positive bytes`);
    else if (rec.bytes > budget.bytes) errs.push(`${at}: bytes ${rec.bytes} exceeds ${rec.tier} budget ${budget.bytes}`);
    if (!(Number.isInteger(rec?.textureBytes) && rec.textureBytes >= 0)) errs.push(`${at}: missing textureBytes`);
    else if (rec.textureBytes > budget.textureBytes) errs.push(`${at}: textureBytes ${rec.textureBytes} exceeds ${rec.tier} budget ${budget.textureBytes}`);
    if (!(Number.isInteger(rec?.maxTextureEdge) && rec.maxTextureEdge >= 0)) errs.push(`${at}: missing maxTextureEdge`);
    else if (rec.maxTextureEdge > budget.maxTextureEdge) errs.push(`${at}: maxTextureEdge ${rec.maxTextureEdge} exceeds ${rec.tier} budget ${budget.maxTextureEdge}`);
  }

  const status = typeof rec?.approval === 'string' ? rec.approval : rec?.approval?.status;
  if (!['approved', 'pending'].includes(status)) {
    errs.push(`${at}: approval status must be pending or approved (rejected assets never served)`);
  }
  return errs;
}

function isApprovedRec(rec) {
  return rec && (rec.approval === 'approved' || rec.approval?.status === 'approved');
}

// Resolve the best available model ID for a scene role.
// Precedence: 1) existing approved art first; 2) verified private handoff-124 candidate (if private-dev);
// 3) verified CC0/G6 fallback present in availableById.
export function resolveSceneAssetId(role, availableById, {context = 'private-dev', preferApprovedFirst = true} = {}) {
  const candidates = HANDOFF_124_ROLES[role];
  if (!candidates?.length || !availableById) return null;
  const get = id => (availableById instanceof Map ? availableById.get(id) : availableById[id]) ?? null;
  const usable = id => {
    const rec = get(id);
    if (!rec) return null;
    const priv = Boolean(rec.privateOnly) || PRIVATE_ONLY_CANDIDATES.has(id);
    if (priv && context !== 'private-dev') return null;
    const status = typeof rec.approval === 'string' ? rec.approval : rec.approval?.status;
    if (status === 'rejected') return null;
    return rec;
  };
  if (preferApprovedFirst) {
    for (const id of candidates) {
      const rec = usable(id);
      if (rec && isApprovedRec(rec)) return id;
    }
  }
  for (const id of candidates) {
    if (usable(id)) return id;
  }
  return null;
}

// ---------- Licensed System G6 Modular Mesh Separation & Socket Compatibility ----------

export const G6_SOCKETS = Object.freeze({
  mainHand: Object.freeze(['wep_pos_R', 'palm_R', 'hand_r', 'RightHand']),
  offHand: Object.freeze(['wep_pos_L', 'palm_L', 'hand_l', 'LeftHand']),
  head: Object.freeze(['head', 'Head']),
  torso: Object.freeze(['torso', 'spine_03', 'Spine2']),
  pelvis: Object.freeze(['pelvis', 'Hips']),
  legUpperL: Object.freeze(['leg_upper_L', 'thigh_l', 'Thigh.L']),
  legUpperR: Object.freeze(['leg_upper_R', 'thigh_r', 'Thigh.R']),
  legLowerL: Object.freeze(['leg_lower_L', 'calf_l', 'Shin.L']),
  legLowerR: Object.freeze(['leg_lower_R', 'calf_r', 'Shin.R']),
});

export const G6_MODULAR_SLOTS = Object.freeze({
  helmet: /heavy_helmet|medium_helmet|light_helmet|helmet|helm/i,
  armour: /heavy_armor|medium_armor|light_armor|cuirass|plate|mail/i,
  gloves: /heavy_gloves|medium_gloves|gloves|gauntlet/i,
  boots: /heavy_boots|medium_boots|boots|greave/i,
  sword1h: /wep_main_hand_sword_old|sword_1h|longsword|arming_sword/i,
  sword2h: /wep_two_handed_sword|sword_2h|greatsword|claymore/i,
  shield: /wep_shield_old|heater_shield|kite_shield|shield/i,
  cloak: /cloak|cape|mantle|surcoat/i,
});

// Derived by scripts/slice/grip-fit.mjs on slice27d-g6-walk-r5/g6_male_loadout.glb (10 deg shield splay;
// worst clipping over idle + 16 walk frames: shield 1, sword 0 body vertices).
export const G6_RELAXED_GRIPS = Object.freeze({
  wep_shield_old: Object.freeze([0.09574, 0.47195, 0.55319, 0.67976]),
  wep_main_hand_sword_old: Object.freeze([-0.62354, -0.66892, -0.35922, -0.18628]),
});

export const RIDER_POSE = Object.freeze({
  seatOffsetY: 0.62,
  horseScale: 0.65,
  thighPitch: -1.35,
  shinPitch: 1.25,
});

function findNamedBone(bones, aliases) {
  for (const alias of aliases) {
    const exact = bones.get(alias);
    if (exact) return exact;
  }
  const lower = aliases.map(a => a.toLowerCase());
  for (const [k, b] of bones.entries()) {
    if (lower.includes(k.toLowerCase())) return b;
  }
  return null;
}

// Inspect a loaded Three.js rig for System G6 / Quaternius socket & modular mesh compatibility.
export function inspectRigSockets(rootObject) {
  const bones = new Map();
  const modularMeshes = {helmet: [], armour: [], gloves: [], boots: [], sword1h: [], sword2h: [], shield: [], cloak: []};
  let meshCount = 0;
  if (rootObject?.traverse) {
    rootObject.traverse(obj => {
      if (obj?.isBone && obj.name) bones.set(obj.name, obj);
      if (obj?.isMesh && obj.name) {
        meshCount++;
        for (const [slot, re] of Object.entries(G6_MODULAR_SLOTS)) {
          if (re.test(obj.name)) modularMeshes[slot].push(obj);
        }
      }
    });
  }
  const sockets = {};
  for (const [key, aliases] of Object.entries(G6_SOCKETS)) {
    sockets[key] = findNamedBone(bones, aliases);
  }
  const missingSockets = ['mainHand', 'offHand', 'head', 'torso', 'pelvis'].filter(k => !sockets[k]);
  return {
    boneCount: bones.size,
    meshCount,
    sockets,
    modularMeshes,
    missingSockets,
    compatible: missingSockets.length === 0,
  };
}

function isTwoHandedWeaponName(name) {
  return /two[- ]?hand|greatsword|claymore|halberd|poleaxe|pike|lance/i.test(String(name ?? ''));
}

// Apply authoritative wardrobe equipment state onto a System G6 (or compatible) modular rig:
// - toggles modular armor/helm/sword/shield sub-meshes cleanly
// - applies grip-fit.mjs relaxed palm quaternions so sword/shield align naturally in idle/walk/run
// - handles two-handed weapon stance vs honest walking fallback
// - optionally attaches separate modular sword/shield GLB nodes to wep_pos_R / wep_pos_L
export function applyModularEquipmentToRig(
  rootObject,
  appearance = null,
  {gait = 'idle', hasTwoHandStance = false, hasWardrobeSync = false, externalAttachments = null} = {},
) {
  const info = inspectRigSockets(rootObject);
  const eq = appearance?.equipped ?? {};
  // When wardrobe hasn't synced (e.g. unauthenticated preview), show default knight arms so the knight is equipped.
  const defaultLoadout = !hasWardrobeSync && (eq.count ?? 0) === 0;
  const wantHelm = defaultLoadout || Boolean(eq.helm);
  const wantArmour = defaultLoadout || Boolean(eq.armour);
  const wantSword = defaultLoadout || Boolean(eq.weapon);
  const wantTwoHand = Boolean(eq.weapon && isTwoHandedWeaponName(eq.weapon.name ?? eq.weapon.type));
  const useTwoHandStance = wantTwoHand && gait !== 'walk' && gait !== 'run' && hasTwoHandStance;
  const twoHandFallback = wantTwoHand && !useTwoHandStance;
  const wantShield = !useTwoHandStance && (defaultLoadout || Boolean(eq.shield) || !wantTwoHand);

  let toggled = 0, gripped = 0, attached = 0;
  const setGroupVis = (list, vis) => {
    for (const m of list) {
      m.visible = vis;
      toggled++;
    }
  };

  setGroupVis(info.modularMeshes.helmet, wantHelm);
  setGroupVis(info.modularMeshes.armour, wantArmour);
  setGroupVis(info.modularMeshes.gloves, wantArmour);
  setGroupVis(info.modularMeshes.boots, true);
  setGroupVis(info.modularMeshes.cloak, defaultLoadout || Boolean(eq.cloak));

  const extMain = externalAttachments?.mainHand ?? null;
  const extOff = externalAttachments?.offHand ?? null;

  // Hide built-in weapon mesh if a verified external handoff-124 / separated GLB weapon is attached on that socket.
  setGroupVis(info.modularMeshes.sword1h, wantSword && !useTwoHandStance && !extMain);
  setGroupVis(info.modularMeshes.sword2h, useTwoHandStance && !extMain);
  setGroupVis(info.modularMeshes.shield, wantShield && !extOff);

  // Apply relaxed palm socket quaternions (from scripts/slice/grip-fit.mjs) for idle/walk/run gaits.
  if (gait === 'idle' || gait === 'walk' || gait === 'run' || gait === 'mounted') {
    for (const m of info.modularMeshes.shield) {
      const q = G6_RELAXED_GRIPS.wep_shield_old;
      if (m.quaternion?.set) { m.quaternion.set(q[0], q[1], q[2], q[3]); gripped++; }
    }
    for (const m of info.modularMeshes.sword1h) {
      const q = G6_RELAXED_GRIPS.wep_main_hand_sword_old;
      if (m.quaternion?.set) { m.quaternion.set(q[0], q[1], q[2], q[3]); gripped++; }
    }
  }

  // Attach standalone modular weapon/shield meshes to wep_pos_R / wep_pos_L when provided.
  const mountExt = (socketBone, node, tag) => {
    if (!socketBone?.add || !node) return;
    if (node.parent && node.parent !== socketBone && node.parent.remove) node.parent.remove(node);
    if (node.parent !== socketBone) socketBone.add(node);
    node.name = node.name || tag;
    node.visible = true;
    attached++;
  };
  if (extMain && wantSword) mountExt(info.sockets.mainHand, extMain, 'io_attached_main_hand');
  if (extOff && wantShield) mountExt(info.sockets.offHand, extOff, 'io_attached_off_hand');

  return {
    compatible: info.compatible,
    toggled,
    gripped,
    attached,
    twoHandFallback,
    slots: {helm: wantHelm, armour: wantArmour, sword1h: wantSword && !useTwoHandStance, sword2h: useTwoHandStance, shield: wantShield},
  };
}

// Apply mounted saddle leg posture onto the knight skeleton after mixer.update(dt) so the rider sits astride.
export function applyRiderPoseToRig(rootObject, {mounted = false} = {}) {
  const info = inspectRigSockets(rootObject);
  const {legUpperL, legUpperR, legLowerL, legLowerR} = info.sockets;
  let bonesAdjusted = 0;
  const setX = (bone, val) => {
    if (!bone?.rotation) return;
    bone.rotation.x = val;
    bonesAdjusted++;
  };
  if (mounted) {
    setX(legUpperL, RIDER_POSE.thighPitch);
    setX(legUpperR, RIDER_POSE.thighPitch);
    setX(legLowerL, RIDER_POSE.shinPitch);
    setX(legLowerR, RIDER_POSE.shinPitch);
  }
  return {
    applied: mounted && bonesAdjusted > 0,
    bonesAdjusted,
    seatOffsetY: mounted ? RIDER_POSE.seatOffsetY + 0.53 : 0,
  };
}

// ---------- Coherent Cinematic Materials, Lighting & Distance LODs ----------

// Neutral cool stone grade (mirrors slice-core.js stoneGrade) so flat-coloured castle walls read as stone.
export function gradeCastleStoneRgb([r, g, b], amount = 0.7) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const grey = [l * 0.96, l * 0.99, l * 1.05];
  return [r, g, b].map((v, i) => Math.max(0, Math.min(1, v * (1 - amount) + grey[i] * amount)));
}

// Normalize PBR material properties across mixed licensed kits (Kenney, Quaternius, System G6, Poly Haven)
// so scenes read as one coherent cinematic film world rather than mismatched plastic kits.
export function applyCinematicMaterials(rootObject, {kind = 'prop', stoneMap = null, tier = 'standard'} = {}) {
  if (!rootObject?.traverse) return {updated: 0};
  const allowShadows = tier !== 'mobile';
  let updated = 0;
  rootObject.traverse(obj => {
    if (!obj?.isMesh) return;
    obj.castShadow = allowShadows && kind !== 'ground';
    obj.receiveShadow = allowShadows;
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    for (const mat of mats) {
      const tag = `${obj.name ?? ''} ${mat.name ?? ''}`.toLowerCase();
      if (kind === 'castle') {
        const isAccent = /flag|banner|roof|window|dark|wood|door/.test(tag);
        if (!isAccent && mat.color && typeof mat.color.r === 'number') {
          const [nr, ng, nb] = gradeCastleStoneRgb([mat.color.r, mat.color.g, mat.color.b], 0.72);
          mat.color.setRGB ? mat.color.setRGB(nr, ng, nb) : Object.assign(mat.color, {r: nr, g: ng, b: nb});
          if (stoneMap && !mat.map) { mat.map = stoneMap; mat.needsUpdate = true; }
        }
        if (typeof mat.roughness === 'number') mat.roughness = isAccent ? 0.82 : 0.9;
        if (typeof mat.metalness === 'number') mat.metalness = /gate|metal|iron/.test(tag) ? 0.65 : 0.04;
        updated++;
      } else if (kind === 'character') {
        if (/skin|face|hair|eye|mouth/.test(tag)) continue;
        if (/armou?r|helm|plate|mail|steel|iron|sword|blade|shield|metal/.test(tag)) {
          if (typeof mat.metalness === 'number') mat.metalness = Math.max(mat.metalness, 0.72);
          if (typeof mat.roughness === 'number') mat.roughness = Math.min(mat.roughness, 0.36);
          updated++;
        } else {
          if (typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.78);
          if (typeof mat.metalness === 'number') mat.metalness = Math.min(mat.metalness, 0.12);
          updated++;
        }
      } else if (kind === 'mount') {
        if (typeof mat.roughness === 'number') mat.roughness = /saddle|bridle|tack|leather/.test(tag) ? 0.56 : 0.8;
        if (typeof mat.metalness === 'number') mat.metalness = /bit|stirrup|metal/.test(tag) ? 0.7 : 0.05;
        updated++;
      } else {
        if (typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.8);
        if (typeof mat.metalness === 'number') mat.metalness = Math.min(mat.metalness, 0.15);
        updated++;
      }
    }
  });
  return {updated};
}

// Configure cohesive cinematic ACESFilmic tone mapping and tier-safe shadow pipeline.
export function configureCinematicLighting(THREE, renderer, scene, {tier = 'standard', zone = 'exterior'} = {}) {
  const isMobile = tier === 'mobile';
  if (renderer) {
    if (THREE?.ACESFilmicToneMapping !== undefined) renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = zone === 'exterior' ? (isMobile ? 1.02 : 0.94) : 1.06;
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = !isMobile;
      if (!isMobile && THREE?.PCFSoftShadowMap !== undefined) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
  }
  if (scene?.fog && zone === 'exterior') {
    scene.fog.density = isMobile ? 0.0085 : 0.0105;
  }
  return {
    tier,
    zone,
    shadows: !isMobile,
    exposure: renderer?.toneMappingExposure ?? 0.94,
  };
}

export const SCENE_LOD_BUDGETS = Object.freeze({
  mobile: Object.freeze({lodNear: 14, lodMid: 28, cullDist: 44, shadowDist: 0, maxSceneTris: 65000}),
  standard: Object.freeze({lodNear: 24, lodMid: 48, cullDist: 76, shadowDist: 28, maxSceneTris: 140000}),
  high: Object.freeze({lodNear: 34, lodMid: 68, cullDist: 110, shadowDist: 44, maxSceneTris: 220000}),
});

// Distance-based LOD, shadow shedding, and frustum culling over registered scene objects.
// Each entry: {obj, x, z, tris, essential?: boolean}
export function applySceneLods(entries, cameraPos, {tier = 'standard'} = {}) {
  const cfg = SCENE_LOD_BUDGETS[tier] ?? SCENE_LOD_BUDGETS.standard;
  const cx = cameraPos?.x ?? 0, cz = cameraPos?.z ?? 0;
  let visible = 0, culled = 0, castShadowCount = 0, estimatedTris = 0;

  for (const e of entries ?? []) {
    if (!e?.obj) continue;
    const ox = e.obj.position?.x ?? e.x ?? 0;
    const oz = e.obj.position?.z ?? e.z ?? 0;
    const dist = Math.hypot(ox - cx, oz - cz);
    const show = Boolean(e.essential) || dist <= cfg.cullDist;
    e.obj.visible = show;
    if (!show) { culled++; continue; }
    visible++;
    const lod = dist <= cfg.lodNear ? 'high' : (dist <= cfg.lodMid ? 'mid' : 'low');
    const factor = lod === 'high' ? 1 : (lod === 'mid' ? 0.7 : 0.45);
    estimatedTris += Math.round((e.tris ?? 500) * factor);
    const cast = cfg.shadowDist > 0 && dist <= cfg.shadowDist;
    if (cast) castShadowCount++;
    if (e.obj.traverse) {
      e.obj.traverse(m => { if (m?.isMesh) m.castShadow = cast; });
    }
  }
  return {
    tier,
    visible,
    culled,
    castShadowCount,
    estimatedTris,
    budgetTris: cfg.maxSceneTris,
    withinBudget: estimatedTris <= cfg.maxSceneTris,
  };
}
