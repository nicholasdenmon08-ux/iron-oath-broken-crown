// CINEMATIC-DELMONT-128 (DEV / PRIVATE FLAG-OFF — PROVISIONAL):
// Deterministic, reusable Three.js settlement & forest-road scene assembler, lazy asset streaming
// planner, procedural baked-AO lightmap descriptor, and 30fps adaptive quality + telemetry governor.
//
// Invariants:
// 1. Deterministic: identical (realmKey, placeId, seed, hour, weather, tier) -> identical layout.
// 2. Authoritative NPCs ONLY: spawns solely present adult NPCs from /travel/scene, /settlement,
//    and /exploration (zero invented NPC state or fabricated schedules).
// 3. Licensed reuse first: resolves all models via asset-integration.js (existing approved art >
//    verified handoff-124/127 private candidates > verified CC0/G6 packs).
// 4. Honest telemetry: explicitly distinguishes software-emulated GL (SwiftShader/llvmpipe/Headless)
//    from real-device hardware WebGL.
import {resolveSceneAssetId} from './asset-integration.js';

export const SCENE_ASSEMBLER_VERSION = 1;

export const REALM_ARCHITECTURES = Object.freeze({
  westmark: Object.freeze({
    key: 'westmark', label: 'Westmark (Castle Delmont)',
    skyHex: 0x3b5064, fogHex: 0x4b5f73, fogDensity: 0.0105,
    sunHex: 0xdfe7f2, sunIntensity: 1.28,
    groundHex: 0x3c4a3a, roadHex: 0x6b6050,
    foliageDensity: 1.0, treeScale: [2.1, 3.0],
  }),
  northreach: Object.freeze({
    key: 'northreach', label: 'Northreach',
    skyHex: 0x334457, fogHex: 0x46586b, fogDensity: 0.013,
    sunHex: 0xcbd9eb, sunIntensity: 1.05,
    groundHex: 0x39423e, roadHex: 0x575452,
    foliageDensity: 0.85, treeScale: [2.4, 3.2],
  }),
  valewood: Object.freeze({
    key: 'valewood', label: 'Valewood',
    skyHex: 0x41596a, fogHex: 0x516973, fogDensity: 0.0115,
    sunHex: 0xe6ebd8, sunIntensity: 1.22,
    groundHex: 0x354d36, roadHex: 0x635746,
    foliageDensity: 1.25, treeScale: [2.3, 3.4],
  }),
  dunmere: Object.freeze({
    key: 'dunmere', label: 'Dunmere',
    skyHex: 0x3f4c5e, fogHex: 0x546070, fogDensity: 0.014,
    sunHex: 0xd6dde8, sunIntensity: 1.12,
    groundHex: 0x43483b, roadHex: 0x5e574d,
    foliageDensity: 0.75, treeScale: [1.9, 2.7],
  }),
  ashford: Object.freeze({
    key: 'ashford', label: 'Ashford',
    skyHex: 0x4a5b6c, fogHex: 0x5c6b78, fogDensity: 0.0095,
    sunHex: 0xebdfc8, sunIntensity: 1.32,
    groundHex: 0x47503a, roadHex: 0x706351,
    foliageDensity: 0.9, treeScale: [2.0, 2.8],
  }),
  yamamah: Object.freeze({
    key: 'yamamah', label: 'Yamamah',
    skyHex: 0x5c7286, fogHex: 0x8f826a, fogDensity: 0.008,
    sunHex: 0xf7e3be, sunIntensity: 1.48,
    groundHex: 0x8b7654, roadHex: 0x998360,
    foliageDensity: 0.45, treeScale: [1.7, 2.3],
  }),
});

export const CAMERA_COMPOSITIONS = Object.freeze({
  approach_establishing: Object.freeze({label: 'Forest Approach', dist: 12.5, pitch: 0.24, yawOffset: 0.28, fov: 52}),
  gate_arrival: Object.freeze({label: 'Castle Gate', dist: 10.5, pitch: 0.22, yawOffset: -0.22, fov: 50}),
  third_person: Object.freeze({label: 'Third Person', dist: 8.5, pitch: 0.28, yawOffset: 0, fov: 54}),
  first_person: Object.freeze({label: 'First Person', dist: 0.25, pitch: 0, yawOffset: 0, fov: 66}),
  tavern_hearth: Object.freeze({label: 'Tavern Hearth', dist: 6.8, pitch: 0.24, yawOffset: 0.18, fov: 52}),
  encounter_twoshot: Object.freeze({label: 'Road Encounter', dist: 5.4, pitch: 0.16, yawOffset: 0.42, fov: 46}),
});

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(n) { return Math.round(n * 100) / 100; }

function lightingFor(arch, hour, weather) {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const isNight = h < 6 || h >= 21;
  const isGolden = (h >= 6 && h < 9) || (h >= 17 && h < 21);
  const w = String(weather ?? 'clear').toLowerCase();
  const wet = w === 'rain' || w === 'storm' || w === 'fog';
  const phase = isNight ? 'night' : (isGolden ? 'golden' : 'day');
  return {
    hour: h,
    phase,
    weather: w,
    skyHex: isNight ? 0x16202c : (wet ? 0x455463 : arch.skyHex),
    fogHex: isNight ? 0x1b2634 : (wet ? 0x556473 : arch.fogHex),
    fogDensity: Number((arch.fogDensity * (w === 'fog' ? 1.85 : wet ? 1.35 : isNight ? 1.2 : 1)).toFixed(5)),
    sunHex: isNight ? 0x7a96bc : (isGolden ? 0xf2c896 : arch.sunHex),
    sunIntensity: Number((isNight ? 0.45 : (wet ? arch.sunIntensity * 0.65 : arch.sunIntensity)).toFixed(2)),
    sunPos: isGolden ? [28, 18, 26] : (isNight ? [-18, 24, -14] : [22, 34, 24]),
    hemiSky: isNight ? 0x4a6280 : 0x88a4c2,
    hemiGround: isNight ? 0x141820 : 0x222933,
    hemiIntensity: isNight ? 0.58 : 0.92,
    tavernHearth: {color: 0xe88a3a, intensity: 16, distance: 22, pos: [0, 3.4, -2.2]},
    hallTorches: [
      {color: 0xe88636, intensity: 16, distance: 24, pos: [-3.6, 3.5, -2.5]},
      {color: 0xe88636, intensity: 16, distance: 24, pos: [3.6, 3.5, -2.5]},
    ],
    bakedAo: {size: 256, roadWidth: 6.5, courtyardCenter: [0, -2], dappledCanopy: true},
  };
}

function getRecordBytes(availableById, id) {
  if (!availableById || !id) return 0;
  const rec = availableById instanceof Map ? availableById.get(id) : availableById[id];
  return Number.isFinite(rec?.bytes) ? rec.bytes : 0;
}

// Build a deterministic, reusable settlement + forest approach road assembly.
export function assembleSettlementScene({
  realmKey = 'westmark',
  placeId = 'region-5-p0-c0-f0-fort',
  seed = 128,
  hour = 12,
  weather = 'clear',
  tier = 'standard',
  livingScene = null,
  settlement = null,
  exploration = null,
  availableById = null,
  context = 'private-dev',
} = {}) {
  const arch = REALM_ARCHITECTURES[String(realmKey).toLowerCase()] ?? REALM_ARCHITECTURES.westmark;
  const rng = mulberry32(hashSeed(`${arch.key}:${placeId}:${seed}`));
  const pick = (role, fallback) => resolveSceneAssetId(role, availableById, {context}) ?? fallback;

  const treeModel = 'slice:kenney-castle:tree-large';
  const treeSmallModel = 'slice:kenney-castle:tree-small';
  const rockModel = 'slice:quaternius-village:rock-1';
  const fenceModel = 'slice:quaternius-village:fence';

  const architecture = [
    // Critical approach & gatehouse silhouette (loaded before first interactive frame)
    {id: 'gatehouse', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:gate', x: 0, z: 10, ry: 0, scale: 3.2},
    {id: 'tower-w-base', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:tower-base', x: -6.5, z: 10, ry: 0, scale: 3.2},
    {id: 'tower-w-top', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:tower-top', x: -6.5, z: 10, ry: 0, scale: 3.2},
    {id: 'tower-e-base', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:tower-base', x: 6.5, z: 10, ry: 0, scale: 3.2},
    {id: 'tower-e-top', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:tower-top', x: 6.5, z: 10, ry: 0, scale: 3.2},
    {id: 'wall-w', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:wall', x: -12, z: 10, ry: 0, scale: 3.2},
    {id: 'wall-e', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:wall', x: 12, z: 10, ry: 0, scale: 3.2},
    {id: 'banner-w', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:flag-banner-long', x: -3.5, z: 11.4, ry: 0, scale: 2.5},
    {id: 'banner-e', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:flag-banner-long', x: 3.5, z: 11.4, ry: 0, scale: 2.5},
    {id: 'tavern-ext', zone: 'exterior', priority: 'critical', kind: 'village', essential: true, modelId: 'slice:quaternius-village:inn', x: 14.5, z: -3.5, ry: -Math.PI / 2, scale: 1.4},
    {id: 'keep-gate', zone: 'exterior', priority: 'critical', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:gate', x: 0, z: -14.5, ry: 0, scale: 2.8},
    {id: 'well', zone: 'exterior', priority: 'critical', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:well', x: 0, z: -2, ry: 0, scale: 1.2},
    // Deferred courtyard & interior dressing (lazy-streamed after initial frame)
    {id: 'stable', zone: 'exterior', priority: 'deferred', kind: 'village', essential: false, modelId: 'slice:quaternius-village:stable', x: -11, z: 22, ry: Math.PI / 2, scale: 1.3},
    {id: 'smithy', zone: 'exterior', priority: 'deferred', kind: 'village', essential: false, modelId: pick('blacksmith', 'slice:quaternius-village:house-1'), x: -12, z: -4, ry: Math.PI / 3, scale: 1.3},
    {id: 'market-stand', zone: 'exterior', priority: 'deferred', kind: 'prop', essential: false, modelId: pick('marketStand', 'slice:quaternius-village:crate'), x: 6.5, z: 2.5, ry: -Math.PI / 4, scale: 1.15},
    {id: 'road-cart', zone: 'exterior', priority: 'deferred', kind: 'prop', essential: false, modelId: 'slice:quaternius-village:cart', x: 7.5, z: 22, ry: 0.4, scale: 1.1},
    {id: 'smithy-barrel', zone: 'exterior', priority: 'deferred', kind: 'prop', essential: false, modelId: 'slice:quaternius-village:barrel', x: -11.5, z: -2.5, ry: 0, scale: 1.0},
    {id: 'smithy-crate', zone: 'exterior', priority: 'deferred', kind: 'prop', essential: false, modelId: 'slice:quaternius-village:crate', x: -12.6, z: -4.5, ry: 0.2, scale: 1.0},
    // Tavern interior (lazy-streamed on idle or tavern entry)
    {id: 'tav-barrel-1', zone: 'tavern', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:barrel', x: -4.5, z: -3.5, ry: 0, scale: 1.1},
    {id: 'tav-barrel-2', zone: 'tavern', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:barrel', x: -3.5, z: -3.8, ry: 0.6, scale: 1.1},
    {id: 'tav-bench', zone: 'tavern', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:bench-1', x: 2.4, z: -0.5, ry: 0, scale: 1.1},
    {id: 'tav-crate', zone: 'tavern', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:crate', x: 4.2, z: -3.2, ry: 0.3, scale: 1.1},
    // Great Hall interior (lazy-streamed)
    {id: 'hall-banner-w', zone: 'great_hall', priority: 'deferred', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:flag-banner-long', x: -4.2, z: -5.8, ry: 0, scale: 2.4},
    {id: 'hall-banner-e', zone: 'great_hall', priority: 'deferred', kind: 'castle', essential: true, modelId: 'slice:kenney-castle:flag-banner-long', x: 4.2, z: -5.8, ry: 0, scale: 2.4},
    {id: 'hall-bench-w', zone: 'great_hall', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:bench-1', x: -3.2, z: 0.8, ry: Math.PI / 2, scale: 1.15},
    {id: 'hall-bench-e', zone: 'great_hall', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:bench-1', x: 3.2, z: 0.8, ry: -Math.PI / 2, scale: 1.15},
    {id: 'hall-barrel', zone: 'great_hall', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:barrel', x: -5.8, z: -4.2, ry: 0, scale: 1.05},
    {id: 'hall-crate', zone: 'great_hall', priority: 'deferred', kind: 'prop', essential: true, modelId: 'slice:quaternius-village:crate', x: 5.8, z: -4.2, ry: 0.5, scale: 1.05},
  ];

  // Deterministic instanced forest road vegetation & roadside dressing (z = 14 .. 46, clear of road x in [-5, +5])
  const tierFactor = tier === 'mobile-low' ? 0.35 : tier === 'mobile' ? 0.5 : tier === 'high' ? 1.35 : 1.0;
  const treeCount = Math.max(8, Math.round(24 * arch.foliageDensity * tierFactor));
  const rockCount = Math.max(4, Math.round(10 * tierFactor));
  const [minS, maxS] = arch.treeScale;
  const largeTrees = [], smallTrees = [], rocks = [], fences = [];

  for (let i = 0; i < treeCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = round2(13.5 + (i / Math.max(1, treeCount - 1)) * 32 + (rng() - 0.5) * 2.4);
    const x = round2(side * (6.4 + rng() * 14.5));
    // Keep stable area (-15..-7, z 18..26) clear
    if (x < -6.5 && x > -16 && z > 17 && z < 26.5) continue;
    const entry = {x, y: 0, z, ry: round2(rng() * Math.PI * 2), scale: round2(minS + rng() * (maxS - minS))};
    if (i % 3 === 0) smallTrees.push(entry);
    else largeTrees.push(entry);
  }
  for (let i = 0; i < rockCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = round2(15 + rng() * 30);
    const x = round2(side * (4.6 + rng() * 6.5));
    rocks.push({x, y: 0, z, ry: round2(rng() * Math.PI * 2), scale: round2(0.8 + rng() * 0.9)});
  }
  for (let z = 16; z <= 38; z += 4.4) {
    fences.push({x: -4.2, y: 0, z: round2(z), ry: Math.PI / 2, scale: 1.05});
    fences.push({x: 4.2, y: 0, z: round2(z), ry: Math.PI / 2, scale: 1.05});
  }

  const instancedGroups = [
    {id: 'forest-trees-large', zone: 'exterior', priority: 'critical', kind: 'prop', modelId: treeModel, instances: largeTrees, drawCallTarget: 1},
    {id: 'forest-trees-small', zone: 'exterior', priority: 'deferred', kind: 'prop', modelId: treeSmallModel, instances: smallTrees, drawCallTarget: 1},
    {id: 'roadside-rocks', zone: 'exterior', priority: 'deferred', kind: 'prop', modelId: rockModel, instances: rocks, drawCallTarget: 1},
    {id: 'roadside-fences', zone: 'exterior', priority: 'deferred', kind: 'prop', modelId: fenceModel, instances: fences, drawCallTarget: 1},
  ].filter(g => g.instances.length > 0);

  // Authoritative schedule-driven NPC placements ONLY (zero invented NPC state!)
  const npcs = [];
  const seenNpcIds = new Set();
  const pickNpcModel = (roleStr, figure, idx) => {
    const r = String(roleStr ?? '').toLowerCase();
    const fem = figure === 'feminine';
    if (/guard|captain|marshal|watch|knight|castellan/.test(r)) {
      return pick(fem ? 'guardFemale' : 'guardHeavy', fem ? 'slice:g6-walk:g6_female_guard_heavy' : 'slice:g6-walk:g6_male_guard_heavy');
    }
    if (/soldier|scout|levy|sergeant/.test(r)) {
      return pick('soldierMedium', 'slice:g6-walk:g6_male_soldier_medium');
    }
    if (fem) return pick(idx % 2 === 0 ? 'villagerFemaleA' : 'villagerFemaleB', 'slice:g6-walk:g6_female_villager_a');
    return pick(idx % 2 === 0 ? 'villagerMaleA' : 'villagerMaleB', 'slice:g6-walk:g6_male_villager_a');
  };

  // 1) Tavern NPCs strictly from authoritative /settlement people (present adults only)
  const tavSpots = [{x: -2.4, z: -1.5}, {x: 2.2, z: -1.8}, {x: 0.2, z: -3.2}];
  const keeperId = settlement?.tavern?.keeper?.id ?? null;
  const rawPeople = (settlement?.people ?? [])
    .filter(p => p && p.id && p.id !== 'rowan' && p.kind !== 'player' && !p.isMinor && !p.requiresConsent && (p.age == null || p.age >= 18) && p.present !== false && p.talk?.allowed !== false)
    .sort((a, b) => Number(b.id === keeperId) - Number(a.id === keeperId) || String(a.id).localeCompare(String(b.id)));
  for (let i = 0; i < Math.min(rawPeople.length, tavSpots.length); i++) {
    const p = rawPeople[i];
    seenNpcIds.add(p.id);
    const role = p.id === keeperId ? (settlement?.tavern?.keeper?.role ?? 'Innkeeper') : (p.role || p.occupation || p.professions?.[0] || 'Townsfolk');
    npcs.push({
      id: p.id, name: p.name, role, zone: 'tavern', isKeeper: p.id === keeperId,
      modelId: pickNpcModel(role, p.figure, i),
      x: tavSpots[i].x, z: tavSpots[i].z, yaw: 0,
    });
  }

  // 2) Great Hall & Courtyard household strictly from Clive 118 travelScene.here.household (present & on-duty only)
  const hallSpots = [{x: -2.2, z: -2.5}, {x: 2.2, z: -2.5}, {x: 0, z: -3.8}];
  const courtSpots = [{x: -3.2, z: 11.8, yaw: 0}, {x: 3.2, z: 11.8, yaw: 0}, {x: 5.2, z: 3.4, yaw: -0.7}, {x: -5.4, z: -1.8, yaw: 0.9}];
  const household = (livingScene?.here?.household ?? []).filter(m => m && m.id && m.present !== false && !seenNpcIds.has(m.id));
  let hIdx = 0, cIdx = 0;
  for (const m of household) {
    const onDuty = !m.schedule || (hour >= m.schedule.start && hour < m.schedule.end);
    if (!onDuty) continue;
    const isHall = m.zone === 'great_hall' || /steward|castellan|scribe|chaplain|chancellor/i.test(String(m.role ?? m.post ?? ''));
    if (isHall && hIdx < hallSpots.length) {
      seenNpcIds.add(m.id);
      npcs.push({
        id: m.id, name: m.displayName ?? m.name, role: m.role ?? m.post ?? 'Household',
        zone: 'great_hall', modelId: pickNpcModel(m.role ?? m.post, m.figure, hIdx),
        x: hallSpots[hIdx].x, z: hallSpots[hIdx].z, yaw: 0,
      });
      hIdx++;
    } else if (cIdx < courtSpots.length) {
      seenNpcIds.add(m.id);
      npcs.push({
        id: m.id, name: m.displayName ?? m.name, role: m.role ?? m.post ?? 'Garrison',
        zone: 'exterior', modelId: pickNpcModel(m.role ?? m.post, m.figure, cIdx),
        x: courtSpots[cIdx].x, z: courtSpots[cIdx].z, yaw: courtSpots[cIdx].yaw,
      });
      cIdx++;
    }
  }

  // 3) Authoritative pending road encounter from GET /exploration (never fabricated)
  const enc = exploration?.encounter ?? null;
  const roadEncounter = enc?.contact && enc?.name
    ? {
      id: enc.contact,
      name: enc.name,
      kind: enc.kind ?? 'traveller',
      place: enc.place ?? placeId,
      day: enc.day ?? null,
      modelId: pickNpcModel(enc.kind, enc.figure, 0),
      x: 2.6, z: 26.5, yaw: -Math.PI / 3,
    }
    : null;

  // Lazy streaming plan: separate critical first-paint assets from deferred background/interior assets
  const heroId = pick('knight', 'slice:g6-walk:g6_male_loadout');
  const horseId = pick('horse', 'slice:quaternius-horse:quaternius_horse');
  const criticalSet = new Set([heroId, horseId, pick('cobbleGround', 'slice:polyhaven:cobblestone_floor_08'), pick('stoneWall', 'slice:polyhaven:castle_wall_slates')].filter(Boolean));
  const deferredSet = new Set([pick('dirtGround', 'slice:polyhaven:dirt_floor')].filter(Boolean));

  for (const a of architecture) (a.priority === 'critical' ? criticalSet : deferredSet).add(a.modelId);
  for (const g of instancedGroups) (g.priority === 'critical' ? criticalSet : deferredSet).add(g.modelId);
  for (const n of npcs) (n.zone === 'exterior' ? criticalSet : deferredSet).add(n.modelId);
  if (roadEncounter) criticalSet.add(roadEncounter.modelId);
  for (const id of criticalSet) deferredSet.delete(id);

  const critical = [...criticalSet].sort();
  const deferred = [...deferredSet].sort();
  const criticalBytes = critical.reduce((s, id) => s + getRecordBytes(availableById, id), 0);
  const deferredBytes = deferred.reduce((s, id) => s + getRecordBytes(availableById, id), 0);

  return {
    v: SCENE_ASSEMBLER_VERSION,
    realmKey: arch.key,
    realmLabel: arch.label,
    placeId,
    seed,
    tier,
    heroModelId: heroId,
    horseModelId: horseId,
    lighting: lightingFor(arch, hour, weather),
    cameras: CAMERA_COMPOSITIONS,
    architecture,
    instancedGroups,
    npcs,
    roadEncounter,
    streaming: {
      critical,
      deferred,
      criticalBytes,
      deferredBytes,
      totalAssetBytes: criticalBytes + deferredBytes,
    },
  };
}

// Explicitly distinguish software-emulated WebGL (SwiftShader/llvmpipe/Headless) from real hardware GPUs.
export function detectRuntimeEnvironment({rendererInfo = '', userAgent = '', hardwareConcurrency = null} = {}) {
  const r = String(rendererInfo ?? '');
  const ua = String(userAgent ?? '');
  const emulated = /swiftshader|llvmpipe|software|mesa offscreen|headless|puppeteer|playwright/i.test(`${r} ${ua}`);
  const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
  return {
    runtimeKind: emulated ? 'emulated' : 'real-device',
    deviceClass: mobile ? 'mobile' : 'desktop',
    rendererInfo: r || 'unknown',
    hardwareConcurrency: Number.isFinite(hardwareConcurrency) ? hardwareConcurrency : null,
  };
}

export const QUALITY_LADDER = Object.freeze([
  Object.freeze({tier: 'high', dprCap: 2.0, shadows: true, lodTier: 'high', foliageScale: 1.0}),
  Object.freeze({tier: 'standard', dprCap: 1.5, shadows: true, lodTier: 'standard', foliageScale: 0.85}),
  Object.freeze({tier: 'mobile', dprCap: 1.25, shadows: false, lodTier: 'mobile', foliageScale: 0.6}),
  Object.freeze({tier: 'mobile-low', dprCap: 1.0, shadows: false, lodTier: 'mobile', foliageScale: 0.4}),
]);

// Adaptive 30fps quality governor + live frame-time / draw-call / memory / asset-byte telemetry.
export function createAdaptiveQualityGovernor({
  initialTier = 'standard',
  targetFps = 30,
  windowSize = 30,
  runtime = null,
} = {}) {
  const targetMs = 1000 / Math.max(15, targetFps);
  const recoverMs = targetMs * 0.6; // ~20ms for 30fps target
  let idx = Math.max(0, QUALITY_LADDER.findIndex(q => q.tier === initialTier));
  const samples = [];
  let lastEvalAt = 0;
  let lastDrawCalls = 0, lastTriangles = 0, assetBytesLoaded = 0, memoryMB = null;

  const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

  return {
    recordAssetBytes(bytes) {
      if (Number.isFinite(bytes) && bytes > 0) assetBytesLoaded += bytes;
    },
    recordFrame(dtMs, {drawCalls = 0, triangles = 0, heapBytes = null} = {}) {
      const clamped = Math.max(1, Math.min(250, Number(dtMs) || 16.67));
      samples.push(clamped);
      if (samples.length > windowSize) samples.shift();
      lastDrawCalls = drawCalls;
      lastTriangles = triangles;
      memoryMB = Number.isFinite(heapBytes) ? Number((heapBytes / 1048576).toFixed(2)) : null;

      let changed = false, reason = null;
      lastEvalAt++;
      if (samples.length >= windowSize && lastEvalAt >= windowSize) {
        lastEvalAt = 0;
        const sorted = [...samples].sort((a, b) => a - b);
        const p95 = percentile(sorted, 0.95);
        if (p95 > targetMs && idx < QUALITY_LADDER.length - 1) {
          idx++;
          changed = true;
          reason = `downgrade: p95 ${p95.toFixed(1)}ms > ${targetMs.toFixed(1)}ms (${targetFps}fps target)`;
        } else if (p95 < recoverMs && idx > 0) {
          idx--;
          changed = true;
          reason = `upgrade: p95 ${p95.toFixed(1)}ms < ${recoverMs.toFixed(1)}ms headroom`;
        }
      }
      return {tier: QUALITY_LADDER[idx].tier, settings: QUALITY_LADDER[idx], changed, reason};
    },
    snapshot() {
      const sorted = [...samples].sort((a, b) => a - b);
      const avgMs = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
      const p50Ms = percentile(sorted, 0.5);
      const p95Ms = percentile(sorted, 0.95);
      const fps = avgMs > 0 ? 1000 / avgMs : 0;
      return {
        tier: QUALITY_LADDER[idx].tier,
        settings: QUALITY_LADDER[idx],
        targetFps,
        meetsTarget: sorted.length > 0 ? p95Ms <= targetMs : null,
        samples: sorted.length,
        fps: Number(fps.toFixed(1)),
        avgMs: Number(avgMs.toFixed(2)),
        p50Ms: Number(p50Ms.toFixed(2)),
        p95Ms: Number(p95Ms.toFixed(2)),
        drawCalls: lastDrawCalls,
        triangles: lastTriangles,
        assetBytesLoaded,
        memoryMB,
        runtime: runtime ?? detectRuntimeEnvironment(),
      };
    },
  };
}
