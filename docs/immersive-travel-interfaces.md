# Immersive travel view: interfaces (lane #25)

These are the stable interfaces for building on the immersive travel view. Lane #26 (the cinematic benchmark) builds on them. Change them only together with this note and the tests named below.

## 1. `model3d-gate.js`: live 3D models (owner decision 8)

Models live in their **own manifest section**, `models: [...]`, beside `entries` in `assets/manifest.json` or Merlin's `game-manifest.json`. `asset-manifest.js` never reads this section, and the 2D art path is unchanged.

**Record shape:**

```
{id: 'model:figure:mannequin', category: 'model3d', format: 'glb', use, version,
 file: 'models/x.glb', sha256, bytes, triangles, textureBytes, maxTextureEdge,
 tier: 'hero'|'npc'|'mount'|'prop'|'foliage'|'building-hero'|'building'|'tree'|'hedgerow',
 licence: {id: 'CC0-1.0'|'MIT'|'own', name, commercialUse: true, webglDelivery: true},
 provenance: {method, source, url: 'https://…'} (or {author} for 'own'),
 approval: {status: 'approved'|'pending'|'rejected', by: 'Nicholas'|'Rowan'|'Merlin', date: 'YYYY-MM-DD'}}
```

**Exports:**

| Export | What it does |
|---|---|
| `validateModel3d(e)` | Returns a list of problems with one record. |
| `validateModels(m)` | Validates a manifest's whole `models` section. |
| `glbStats(buf)` | Returns `{triangles}` or `{error}`. |
| `verifyModelFile(e, bytes, hash)` | Checks a file on disk against its record. |
| `approvedModelRecords(m)` | Returns the approved records that pass every gate. |
| `loadModelLibrary({repoDir, merlinRoot, readFile, exists, hash})` | Returns `{models: {id: {file, path, tier, group, cinematicOnly, triangles, bytes, textureBytes, maxTextureEdge, sha256, version}}, problems}`. |

**Constants:** `BUDGETS`, `LIVE_LICENCES`, `APPROVERS`, `REQUIRED_EXTENSIONS`.

**Tiers (`BUDGETS`):**

| Tier | Group | Triangles | File | Textures | Largest edge | Source |
|---|---|---|---|---|---|---|
| hero | figure | 12k | 3 MiB | 2.5 MiB | 1024 px | design |
| npc | figure | 3k | 1 MiB | 768 KiB | 512 px | design |
| mount | figure | 5k | 2 MiB | 1.5 MiB | 1024 px | design |
| prop | prop | 1.5k | 256 KiB | 192 KiB | 512 px | provisional |
| foliage | environment | 800 | 128 KiB | 96 KiB | 256 px | provisional |
| building-hero | building | 120k | 40 MiB | 32 MiB | 4096 px | #26 §2.4 |
| building | building | 30k | 12 MiB | 8 MiB | 2048 px | #26 §2.4 |
| tree | environment | 40k (Cinematic only) | 8 MiB | 4 MiB | 2048 px | #26 §2.4 |
| hedgerow | environment | 4k | 1 MiB | 512 KiB | 1024 px | #26 §2.4 |

- The building and environment tiers were approved by Nicholas on 2026-12-21.
- Their triangle figures are the LOD0 maxima in #26's spec. All byte, texture and edge figures are PROVISIONAL.
- `textureBytes` and `maxTextureEdge` are measured from the embedded images (PNG, KTX2 or JPEG; any other format is refused) and must equal the record.
- **Adding a tier:** add one row to `BUDGETS` and a test. Every check reads that table.

**Refused:**
- TurboSquid, Fab, Quixel, Megascans and the Unity Asset Store.
- CODEMA, until its licence is verified.

**Not served yet:** there is no route for models.

**Tests:** `tests/model3d-gate.test.js`.

## 2. `travel-scene.js` and `GET /travel/scene`

**Request:** signed in (Bearer). It describes only the caller's own journey or march. A query that names another actor (`actor`, `actorId`, `id`, `viewer`, `journey` or `account`) gets a 403.

**Exports:** `travelScene(w, viewerId, {now, clockRunning, radius})`, `nearbySubset(w, viewerId, live, at, radius)`, `groundSamples(x, y, radius, step)`, `presentationPace(own, running)`, `SCENE_VERSION`, `SCENE_RADIUS` (4), `GROUND_STEP` (1), `WALK_SPEED`, `STAGE_DEFAULT` (200), `STAGE_MIN` (20) and `STAGE_MAX` (2000).

**Payload (v1):**

```
{v: 1, day, serverNow, clock: {running, nextDayAt}, travelling: false, journey: null, nearby: {items: [], people: []}}   // not travelling
{v: 1, day, serverNow, clock, travelling: true, radius: 4,
 journey: {kind: 'traveller'|'caravan'|'army', progress, heading, x, y, position: [lng, lat], motion?: {t0, t1, segment: [[lng, lat]…≤24]},
           from, to, destinationName, eta, region, regionName, roadClass: 'highway'|'road'|'trail'|…|null, road: [[x, y]…],
           mode: 'foot'|'mounted'|null},
 presentation: {moving, gait: 'walk'|'ride'|'idle', walkSpeed: m/s, stageMetresPerUnit, animationRate, trueUnitsPerHour, arrivesAt: ms|null},
 light: {hour, phase: 'night'|'dawn'|'morning'|'midday'|'afternoon'|'evening'},
 weather: {condition, season, visibility},
 ground: {origin: [x0, y0], step, cols, rows, elevation: [m…], relief: [atlas-dem relief…], terrain},
 nearby: {items: [atlas mover fields only], people: [atlas person fields only]}}
```

**Coordinate systems:**
- `x`, `y`, `road` and `ground` use canonical map units on the 300×200 grid. One map unit is about 13 km.
- `position` and `motion.segment` use atlas `[lng, lat]`. Convert back with `x = lng/0.12 + 150` and `y = 100 − lat/0.12`.

**Guarantees** (tested in `tests/travel-scene.test.js`):
- **Parity:** progress, heading and motion are the atlas's own, at the same `now`.
- **Stopped clock:** when the clock is stopped, `motion` is absent and the position does not move.
- **Subset:** `nearby` is a subset of the atlas payload for this viewer, within `radius`. It adds no field and drops `actorId`.
- **Exclusions:** minors, provisional ages, minor or unknown accounts, concealed heirs, Rowan and other players' journeys never appear. Any entry the scene cannot resolve fails closed.

**Presentation pace** (owner approval, 2026-12-21, short journeys): the party walks naturally, decoupled from the world clock.
- `walkSpeed` is the on-screen pace: foot 1.4, caravan 1.2 and army 1.3 m/s. A traveller riding their own horse (`journey.mode: 'mounted'`, the stored route mode) is staged at 2.1 m/s (foot × `PACE.mounted` 1.5) with `gait: 'ride'` (lane #27). `journey.mode` is null for caravans and armies.
- `stageMetresPerUnit` is how many stage metres one map unit is drawn as. It is chosen so the true rate along the road (`trueUnitsPerHour`, from the server's own leg) appears as `walkSpeed`, clamped to 20–2000 m. Only the picture's scale changes.
- `animationRate` is the on-screen ground speed divided by `walkSpeed`. It is 1 unless the scale is clamped; scale the gait cycle by it so feet never slide.
- When the clock is stopped, or there is no leg today: `moving: false`, `gait: 'idle'`, `stageMetresPerUnit: 200`, `arrivesAt: null`. The party rests and no motion is invented.
- `arrivesAt` is the server time of the world day the journey is due. Progress and arrival are always the server's; there is no artificial waiting.
- When the server reports the journey has ended (`travelling: false` on a poll or the day-tick notification), end the walk at once. Never hold it for an animation, and never end it on a client timer.

**Client rules (design §3):**
- The client may interpolate inside `[t0, t1]` and must snap to the server on every poll.
- The client never moves the party and never places anything that is not in `nearby`.

## 3. three.js r187 and the lazy loader

- **`three-vendor.js`:** serves `/vendor/three/{three.module.js, three.core.js, three.webgpu.js, three.tsl.js, addons/objects/Sky.js, addons/objects/SkyMesh.js, addons/loaders/GLTFLoader.js, addons/utils/BufferGeometryUtils.js, addons/utils/SkeletonUtils.js}`.
  - Each file is served only if it matches its pinned sha256.
  - In addons, the bare specifiers `three`, `three/webgpu` and `three/tsl` are rewritten to the served module paths.
  - Exports: `THREE_VERSION`, `THREE_FILES`, `threeAsset(name)`, `immersiveDevEnabled(env)` and `immersiveDevFile(url, env)`.
- **`three-loader.js`** (browser; no page imports it yet):
  - `loadThree({addons: ['sky'|'gltf'], probe, importer})` returns `{tier: 'three', THREE, addons}` or `{tier: 'diorama'|'atlas', reason}`.
  - `loadRenderer({quality, addons, probe, nav, importer})` adds `renderer: 'webgpu'|'webgl2'` and `webgpuReason`.
    - **WebGPU for the Cinematic quality only** (owner approval, 2026-12-21). `three.webgpu.js` is requested only after `detectWebGPU()` passes: `navigator.gpu` exists, an adapter is granted, it is not a fallback adapter, and the WebGL probe shows hardware.
    - The WebGPU path loads `THREE_WEBGPU_ADDONS` (`SkyMesh`, not `Sky`).
    - Every failure falls back to the WebGL2 path, with `webgpuReason` set to `no-webgpu`, `no-adapter`, `fallback-adapter`, `software-gl`, `webgpu-error` or `load-failed`.
    - Software GL still goes to the diorama.
  - Also exports `probeGraphics()`, `chooseTier(probe)`, `detectWebGPU(nav, probe)`, `SOFTWARE_GL`, `THREE_MODULE`, `THREE_WEBGPU_MODULE`, `THREE_ADDONS` and `THREE_WEBGPU_ADDONS`.
- **Tests:** `tests/three-vendor.test.js`.

## 4. Dev page (Stage 0 spike)

- **Served only** when `IMMERSIVE_DEV=yes` and no Railway variable is set. The files are `/dev/travel-scene.html`, `/dev/travel-scene.js`, `/dev/travel-scene.css` and `/dev/three-loader.js`.
- **Session:** it reuses the main page's `localStorage.token`.
- **What it draws:** a heightfield from `ground`, a road ribbon from `journey.road`, a capsule party, a chase camera, and `Sky.js` driven by `light` and `weather`.
- **Presentation scale:** `STAGE` is 200 m per map unit and `RELIEF` is 0.12.
- **Measurement hook:** `window.__travelStats = {tier, fps, frames, renderer, triangles, calls, scene}`.
- **Scope:** lighting and material polish are lane #26's work, not this page's.

## 5. Vertical slice (lane #27)

- **Switch:** `slice-dev.js` answers 404 for everything under `/dev/slice/` unless `IRON_OATH_DEV_SLICE=1`, `NODE_ENV` is not `production`, and #25's immersive switch holds (`IMMERSIVE_DEV=yes`, no Railway variable).
- **Page:** `/dev/slice/` (`dev/slice/slice.js`, pure core `dev/slice/slice-core.js`, layered 2D fallback `dev/slice/fallback.js`). It reuses #26's `/dev/benchmark/corridor` and `bench-core.js`.
- **Models (dev only, PROVISIONAL):** `GET /dev/slice/models` and `GET /dev/slice/model/<id>`. Records live in `dev/slice/models.json` (metadata only); files are read from `SLICE_ASSET_DIR` (absolute; unset = nothing served). Every model3d gate applies except approval (`pending` allowed, `rejected` never): CC0, MIT or CC-BY (with credit line), never encrypted, provenance with an https URL, refused marketplaces, budgets, and on disk the exact sha256, bytes, triangles and textures (`verifyModelFile`). The live `model3d-gate.js` is unchanged.
- **Kit tooling:** `scripts/slice/embed-glb-textures.mjs` (embed external textures; geometry untouched), `scripts/slice/obj2glb.mjs` (flat-colour OBJ+MTL to GLB), `scripts/slice/manifest.mjs` (measure files, write records; always `pending`).
- **Captures:** `scripts/slice/slice-shots.mjs` (one heavy-gate job).
- **Tests:** `tests/slice-dev.test.js`, plus the mounted case in `tests/travel-scene.test.js`.
