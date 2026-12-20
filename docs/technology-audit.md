# Graphical technology audit and research programme (render-audit-001)

Status: **research and prototypes only.** No game file, dependency, save, route or deployment was changed; this document is the only file added to the repository. Nothing was purchased, no account was created and no paid generation was used. Prototype art is temporary CC0 (KayKit) and **not production-approved**. For architectural review by Claude, Rowan and Nicholas. Items needing Nicholas's approval are collected in §15.
Date: 2026-12-19. Baseline: worktree `atlas-interactive-v0.40` (package `0.39.7-5`; Phaser 4.3.0, MapLibre GL 5.24.2).

Labels used throughout: **[measured]** = observed in this audit with the method in §4; **[estimate]** = judgement, not measured; **[emulated]** = headless Chrome emulating a phone, never a physical device.

## 1. Summary recommendation

1. **Do not migrate engines.** Keep Phaser 4 for settlements and interiors and MapLibre 5 for the atlas. Both already ship, both are MIT/BSD, and the prototypes show they can carry far better art than the game currently gives them. **[measured: §4]**
2. **Change the art pipeline, not the engine: "3D master → baked 2.5D".** Merlin authors (or licenses) each asset family once as a glTF master in Blender; an automated, headless bake produces isometric colour + normal-map + shadow atlases, walk/idle sheets (prototype: 2 facings mirrored to 4; production: 8), portraits, equipment renders and atlas icons. Prototype A proves the whole chain in 11 s for 28 objects and 5 characters (120 frames) and renders it in Phaser with normal-mapped lights, filters and particles at 60 fps with 200 walking NPCs on desktop. **[measured]**
3. **Add a small Three.js layer only where 3D is the feature** — the equipment/character screen (rotate, zoom, live armour swaps) and, later, portrait rendering — lazy-loaded (~172 KB gz tree-shaken) **[measured]**. This is an *evaluate-further* item, not a migration.
4. **Defer a fully 3D settlement (Babylon.js).** Prototype C is the most immersive, but it multiplies Merlin's production cost (every building, interior and character must be a game-ready 3D asset with LODs), downloads ~8.4 MB on first visit, and loses the frame budget with 200 NPCs. **[measured]** Revisit only after the 2.5D pipeline exists, and only with Nicholas's approval (engine migration).
5. **Atlas:** keep MapLibre 5.x; replace the single server raster with a pre-generated DEM pyramid (hillshade + colour-relief) and illustrated overlays, symbol layers for the 2,832 settlements and data-driven heraldry. Prototype measured 60 fps desktop with static DEM tiles. **[measured]** Do not bump to MapLibre 6 casually (breaking).
6. **Narrative:** evaluate inkjs **server-side** (MIT, ~31 KB gz, runs in Node) for authored dialogue; the server stays authoritative and the free-text lock is untouched.
7. **Caveats:** the prototypes use stylised low-poly CC0 art, far from the visual master's painterly targets — they compare *pipelines and engines*, not final looks. 2.5D keeps a fixed camera angle; no physical phone was measured.
8. **Reject** Godot web export, Spine (paid editor per user), Rive for characters, DragonBones (dead), Heraldicon (GPL) as code.

**Headline numbers** (Apple M1 GPU, headless Chrome; phone = 390×844 **[emulated]** with CPU ×4; 40 NPCs unless stated) **[measured]**:

| | A Phaser 2.5D | B Three.js hybrid | C Babylon full 3D |
|---|---|---|---|
| Desktop FPS at 40 / 200 NPCs | 60 / 60 | 60 / 27 | 60 / 28 |
| Phone FPS at 40 / 200 NPCs [emulated] | 60 / 60 | 31 / 6 | 24 / 3.5 |
| First-visit download | 4.5 MB (≈1.2 MB with WebP atlases [estimate from measured WebP sizes]) | 6.6 MB | 8.4 MB |
| JS heap (40 NPCs, desktop) | 7 MB | 59 MB | 163 MB |
| Tap → panel painted, median after warm-up, desktop / phone | 90 / 149 ms | 197 / 551 ms | 195 / 528 ms |

## 2. What was built (all outside the repository)

Root: `/private/tmp/claude-501/-Users-nicholasdenmon-Documents-GitHub-iron-oath-broken-crown/31a777f5-bd7a-4148-9e51-0bc2834d4d54/scratchpad/techaudit/` (a session scratchpad; copy it somewhere durable if it should be kept).

| Path | What |
|---|---|
| `CONTRACT.md`, `shared/village-layout.json`, `shared/make-layout.mjs` | One shared scene contract and one deterministic village (tavern, abbey, smithy, market, well, 10+20 houses, 90+210 trees, 42 props, 12 persistent NPCs + 188 decorative inhabitants, a tavern interior) used by all three prototypes — a stand-in for `GET /settlement` |
| `shared/assets/` | KayKit CC0 packs (Medieval Hexagon, Adventurers characters, Furniture Bits) with their `LICENSE-*.txt` copied from the upstream GitHub repositories |
| `serve.mjs` | Static server with gzip + ETag (production-like); `node serve.mjs 8790` |
| `proto-a-phaser/` | **A. Enhanced 2.5D, Phaser 4.3** — `bake/` (three.js baker), `baked/` (atlases), `main.js`, `manifest.json`, `README.md` |
| `proto-b-three/` | **B. Hybrid 3D, Three.js r187** — DOM UI over WebGL; `manifest.json`, `README.md`, `smoke/` |
| `proto-c-babylon/` | **C. Full 3D, Babylon.js 9.40** — third-person; `index-treeshake.html` (ES-module build), `manifest.json`, `README.md`, `smoke/` |
| `proto-atlas/` | MapLibre 5.24.2 atlas: DEM hillshade + colour-relief from the game's own `elevation()`, 2,832 canonical settlements, moving armies |
| `bench/run.mjs`, `bench/atlas.mjs`, `bench/probe.mjs` | Shared CDP benchmark/screenshot harness (no dependencies) |
| `bench/results-metal/`, `bench/results-atlas/` | Results JSON + screenshots (desktop 1440×900 and emulated 390×844) |
| `research/citations.md` | Licence/maintenance citation table with the URL each fact was checked at |

Every prototype implements the same requirements, including the owner's live acceptance feedback: named persistent NPCs are selectable by mouse and touch, **stop and turn to the player and stay highlighted while selected** (no walking away), show an illustrated panel (portrait rendered from the same master, name, profession, household, public information) with contextual actions (Approach, Talk — which may decline with a stated reason — Trade, Ask for work, Befriend); **decorative inhabitants are never selectable or named**; buildings have names, marked entrances and **building-specific actions** (the abbey offers prayer, counsel, scriptorium study and alms — no Fealty redirect); the tavern can be entered through a door with a fade transition and left again.

Screenshots: `bench/results-metal/{a,b,c}-{desktop,phone}-village.png`, `…-npc-selected.png`, `…-building-selected.png` (A, B), `…-interior.png`; atlas: `bench/results-atlas/atlas-{desktop,phone}.png`; extra variants (rain, low quality, 200 NPCs, SwiftShader) in `proto-b-three/smoke/` and `proto-c-babylon/smoke/`.

## 3. Current state (what the game does today)

- **Settlement:** `iso-town.js` + `iso-painter.js` paint every building, tree, prop and the ground in Canvas 2D at runtime, upload them to Phaser 4 as textures, and draw them with Phaser images, tweens and three particle emitters (`game-engine.js`: rain/snow, chimney smoke, hearth fire). Lighting is three full-screen tinted rectangles with blend modes; shadows are baked into the painted ground. Hit areas come from layout geometry (good: art never moves gameplay). Merlin art can already replace any painted piece by stable asset key (`asset-manifest.js`, `/assets/overrides.json`) — this contract is sound and the recommendation keeps it.
- **Phaser features not used:** texture atlases/multiatlas with normal maps, `setLighting(true)` lights and self-shadow, the Filters system (vignette, colour matrix, bloom, glow, blur, ImageLight), `SpriteGPULayer` (GPU-animated crowds), `TilemapGPULayer`, Tiled JSON maps (iso/hex/object layers), compressed textures (KTX/PVR), pixel-perfect input, render textures, World3D. **[measured: present in `node_modules/phaser` 4.3.0]**
- **Characters:** `paperdoll.js` draws a procedural Canvas 2D layered figure (96×128 frame, shared rig, ANIMS) — a good *contract* (frame, joints, attachment points) but procedural art cannot reach the benchmark; NPCs use older generated figures.
- **Atlas:** MapLibre with one server-rendered terrain raster (750/1125/1500 px wide image source), GeoJSON overlays and canvas-drawn settlement icons.
- **Interaction defect behind the owner's report** (as read in the current working tree): `iso-town.js` pauses a walking figure on `pointerdown`, but opens the panel only on `pointerup` and only if the camera rig did not classify the gesture as a drag (>6 px). A small finger movement on a phone therefore resumes the walk and opens nothing, and a tap landing just beside a moving 16–24 px figure falls through to the ground handler, which walks the player instead — matching "the figure moves away or no panel appears". Prototypes A–C avoid this with (a) a generous tap target (A: 68×100 px box; B: 22 px mouse / 40 px touch radius; C: 1.3×2.3 m proxy), (b) picking on press and holding the figure still until release (C) or stopping it on selection, (c) letting a named person near the tap win over the building behind. This should be ported to `iso-town.js` regardless of any other decision.

## 4. Benchmarks

### Method
- Same scene contract and layout for A, B and C; same harness (`bench/run.mjs`) driving headless Chrome 160 over CDP; static server with gzip + ETag.
- GPU: `--use-angle=metal` on an Apple M1 (WebGL renderer string recorded in results). SwiftShader (software) runs were done in the forks' smoke tests only.
- **Desktop:** 1440×900, DPR 1, no throttling. **Phone [emulated]:** 390×844, DPR 2, touch emulation, CPU throttled ×4 (`Emulation.setCPUThrottlingRate`). GPU is **not** throttled — a real phone GPU is far weaker than an M1, so phone FPS here is optimistic for GPU-bound scenes (B, C) and closer to real for CPU-bound ones.
- Cold load: fresh profile, cache cleared, time from navigation to `__proto.ready` (all assets loaded and first full frame). Cached load: reload in the same profile (ETag revalidation). Download = encoded bytes from `Network.loadingFinished`.
- Frame times: rAF deltas over 10 s after 2.5 s settle (6 s for the scaling runs); FPS = 1000/mean; p50/p95/p99; % frames over 33 ms. Browsers cap at 60 fps, so 16.7 ms is the floor.
- Memory: `Performance.getMetrics` JSHeapUsedSize (JS heap only; GPU memory is not observable here — see texture budgets in §8 for estimates).
- Interaction latency: the harness arms a MutationObserver on `#panel`, dispatches a real CDP mouse click (desktop) or touch (phone) at the entity's screen position, and records time to the first animation frame after the panel changed (includes CDP dispatch, a few ms).
- **Limitations:** single machine, single run per configuration; other agents were using the same machine (load average recorded in `bench/full-run.log`); headless compositor; 60 fps cap hides headroom; emulated phone ≠ physical phone. Real-device runs (a mid-range Android and an iPhone) are required before any decision is final.

### Results at 40 NPCs, density 1, quality high [measured]

| Prototype · view | Cold ready | Cached ready | Cold download | FPS | p50 / p95 / p99 ms | Frames >33 ms | JS heap | Draw calls / triangles | Interior FPS |
|---|---|---|---|---|---|---|---|---|---|
| A Phaser · desktop | 2.3 s | 0.7 s | 4,524 KB (23 req) | 60 | 16.7 / 16.8 / 16.8 | 0 % | 7.4 MB | not exposed by Phaser | 60 |
| A Phaser · phone [emulated] | 1.4 s | 1.5 s | 4,524 KB | 60 | 16.7 / 16.7 / 16.8 | 0 % | 8.0 MB | — | 60 |
| B Three · desktop | 2.0 s | 1.5 s | 6,563 KB (78 req) | 59.9 | 16.7 / 16.8 / 16.8 | 0 % | 58.7 MB | 647 / 492k | 60 |
| B Three · phone [emulated] | 3.8 s | 4.7 s | 6,563 KB | 30.5 | 33.3 / 50.0 / 50.1 | 5.9 % | 45.6 MB | 546 / 429k | 57.8 |
| C Babylon · desktop | 2.4 s | 2.2 s | 8,411 KB (120 req) | 60 | 16.7 / 16.7 / 16.8 | 0 % | 162.8 MB | 271 / 535k | 60 |
| C Babylon · phone [emulated] | 9.5 s | 8.7 s | 8,411 KB | 23.6 | 33.4 / 66.6 / 83.4 | 45.1 % | 167.5 MB | 238 / 481k | 36.7 |

Cached loads revalidate with ETag (2–17 KB transferred); they remain parse/decode/GPU-upload bound, which is why cached ≈ cold here.

### Scaling — FPS (p95 frame ms) [measured]

| Prototype · view | 10 NPCs | 40 | 100 | 200 | density 2 (30 houses, 300 trees) | quality=low | rain |
|---|---|---|---|---|---|---|---|
| A · desktop | 60 (16.7) | 60 (16.8) | 60 (16.7) | 60 (16.7) | 60 (16.7) | 60 | 60 |
| A · phone [em.] | 60 (16.7) | 60 (16.7) | 58.5 (16.8) | 60 (16.7) | 60 (16.8) | 60 | 60 |
| B · desktop | 60 (16.7) | 59.9 (16.8) | 51.4 (33.4) | 27.4 (50.0) | 60 (16.8) | 60 | 60 |
| B · phone [em.] | 56.2 (16.8) | 30.5 (50.0) | 12.1 (100) | 5.8 (216.7) | 28.7 (50.0) | 51.4 (33.4) | 29.7 (50.0) |
| C · desktop | 60 (16.8) | 60 (16.7) | 56.0 (33.3) | 28.4 (50.0) | 60 (16.7) | 60 | 60 |
| C · phone [em.] | 40.2 (33.4) | 23.6 (66.6) | 10.3 (149.9) | 3.5 (466.6) | 21.3 (66.6) | 31.6 (33.5) | 19.9 (66.7) |

JS heap at 200 NPCs: A 9–10 MB, B 61–69 MB, C 273–280 MB. Interpretation: A's per-frame CPU is tiny (sprites + frame swaps), so CPU throttling barely affects it; B and C animate a skeleton per character on the CPU (B: ~13 draws and ~7k triangles per KayKit NPC), so NPC count, not buildings or trees, is the limiter. Decorative crowds in 3D would need baked vertex animation or impostors; in 2.5D they are already cheap (Phaser `SpriteGPULayer` would remove even the per-sprite cost).

### Interaction latency — real CDP click/touch on a moving named NPC → panel painted [measured]

| Prototype · view | First tap (warm-up) | Median of next taps | Panel opened | Panel showed the intended person |
|---|---|---|---|---|
| A · desktop | 250 ms | 90 ms | 6/6 | 5/6 |
| A · phone [em.] | 524 ms | 149 ms | 6/6 | 5/6 |
| B · desktop | 416 ms | 197 ms | 6/6 | 6/6 |
| B · phone [em.] | 1,273 ms | 551 ms | 6/6 | 5/6 |
| C · desktop | 246 ms | 195 ms | 6/6 | 6/6 |
| C · phone [em.] | 880 ms | 528 ms | 3/3 | 3/3 |

Times include the harness's press duration (50 ms mouse, 60 ms touch). First-tap cost is warm-up (A: first pixel-perfect hit test reads texture pixels; B/C: shader compilation on first highlight). Every tap opened a panel, but in crowds a neighbouring named person was sometimes chosen: production needs a disambiguation step (when two named people are within the tap radius, show a small chooser) as well as the hold-still behaviour.

### Atlas prototype — automated pan/zoom tour, 10 s [measured]

| View | Armies/caravans animated | FPS | p95 / p99 ms | Ready | Download | JS heap |
|---|---|---|---|---|---|---|
| desktop | 0 / 60 / 600 | 56.8 / 59.9 / 59.7 | 16.8 / 16.8 · 16.7 / 16.8 · 16.7 / 16.8 | 1.0–2.8 s | 834 KB | 14–40 MB |
| phone [em.] | 0 / 60 / 600 | 54.9 / 39.6 / 22.8 | 33.3 / 33.4 · 49.9 / 66.7 · 66.7 / 166.7 | 1.5–2.6 s | 483 KB | 27–43 MB |

Static pre-generated DEM tiles (z0–7, 221 tiles, 5.7 MB total, only what the view needs is fetched). Generating the same tiles in the browser main thread instead took 0.4–2.1 s per tile and gave 3–13 fps on the emulated phone (that earlier run was also contended by a stray headless Chrome, so treat it only as "not viable"). The per-frame `setData` of all army positions is the phone bottleneck: throttle to ~10 Hz and interpolate.

### Download and code size [measured]

| | JS as served (gzip) | Tree-shaken/minified (gzip -9) | Art on first visit |
|---|---|---|---|
| A Phaser 4.3 | 409 KB (`phaser.esm.min.js`, already shipped by the game) + prototype code | — (Phaser ships as one module) | 4.1 MB PNG atlases (colour + normal + shadow + people); 0.74 MB as WebP q0.85 |
| B Three r187 | 472 KB (three.module + three.core + GLTFLoader + SkeletonUtils + utils) | 172 KB | 19 MB raw GLB/textures (5 character GLBs × 3.6 MB each carry all 76 clips) |
| C Babylon 9.40 | 2.18 MB (UMD `babylon.js` 1.98 MB + loaders 0.22 MB) | 439 KB entry (+ shaders on demand) / 947 KB as measured in `index-treeshake.html` | 5.7 MB gz character models + 0.42 MB geometry |
| Atlas MapLibre 5.24.2 | 276 KB (already shipped) | — | DEM tiles on demand (0.5–0.8 MB per view) |
| Others measured | inkjs 31 KB (61 KB with compiler); easystar 4 KB; navmesh 6 KB; recast-navigation WASM 131 KB + glue 237 KB; lottie light 46 KB; Rive 160 KB + 1.0 MB WASM | | |

## 5. Technology assessment

Licences were read from LICENSE files, the npm registry or official pages (URLs in `research/citations.md`); where an official page refused automated fetching this is stated. Effort in engineer-days **[estimate]**.

| Technology | Licence (source) | Maintenance | Fit / evidence | Effort | Verdict |
|---|---|---|---|---|---|
| **Phaser 4.3** (atlases + normal maps, lights, filters, particles, SpriteGPULayer, pixel-perfect input) | MIT (`node_modules/phaser/LICENSE.md`; github.com/phaserjs/phaser) | 4.3.0 released 2026-12-10, very active | Prototype A: 60 fps desktop at 200 NPCs; already shipped; no new download | 8–15 | **Adopt now** |
| Phaser World3D (4.3) | MIT | new in 4.3 | Primitive meshes, lights, fog; no glTF loader or skinning in source; self-described "not a full 3D engine" | — | **Reject** for characters; watch |
| **Tiled** + Tiled JSON | Editor GPL, libtiled BSD-2 (github.com/mapeditor/tiled COPYING); map files are ours | v1.12.2 (2026-05) | Phaser parses orthogonal/isometric/hex maps and object layers natively; ideal for hand-authored interiors and settlement templates with door/NPC-spawn/furniture objects | 3–5 | **Adopt now** (as a free tool for Merlin) |
| **MapLibre GL 5.x** hillshade, color-relief, raster-dem, symbol/sprites, feature-state | BSD-3 (`node_modules/maplibre-gl/LICENSE.txt`) | 6.23.0 current; we pin 5.24.2 | Atlas prototype: 60 fps desktop with static DEM tiles; one terrain-RGB pyramid replaces the single raster | 6–10 | **Adopt now** (stay on 5.x) |
| MapLibre 6 | BSD-3 | 2026-12 | ESM-only, WebGL2-only, API breaks | 3–5 | **Evaluate further** (later) |
| PMTiles | BSD-3, spec CC0 (github.com/protomaps/PMTiles) | 4.5.0 (2026-08) | One file holds the DEM/overlay pyramid; served by our own Node server with range requests | 1–2 | **Adopt with the DEM pyramid** |
| tippecanoe / GDAL | BSD-2 / MIT-style | active | Offline tools to build vector/raster pyramids | 1–2 | Evaluate further |
| **Three.js r187** | MIT (github.com/mrdoob/three.js LICENSE) | releases every 1–3 months, no semver | Prototype B; best glTF ecosystem; 172 KB gz tree-shaken; 600 draws at 40 skinned NPCs | 5–8 for an equipment viewer | **Evaluate further** (character/equipment screen, bake tool) |
| **Babylon.js 9.40** | Apache-2.0 (github.com/BabylonJS/Babylon.js license.md) | ~weekly releases | Prototype C: most built-in (CSM shadows, pipeline, highlight, thin instances, VAT, nav plugin); 439 KB–947 KB gz tree-shaken, 1.98 MB gz UMD | 40–80 for a 3D settlement | **Evaluate further / defer** (needs approval: migration) |
| PlayCanvas engine 2.25 | MIT (engine); editor paid/public-only (playcanvas.com/plans) | active | 773 KB gz full; fewer built-ins than Babylon for this use | — | **Reject** (no advantage; editor costs) |
| Godot 4 web export | MIT | active | WebGL2 only, tens of MB, threads need COOP/COEP, C# unsupported on web, Safari issues, second client stack outside the DOM UI | — | **Reject** for the browser client |
| glTF 2.0 / GLB | Khronos royalty-free | living | Master format for all 3D assets, read by Blender, three, Babylon and our baker | — | **Adopt now** (as the master format) |
| glTF-Transform | MIT | 4.5.1 (2026-09) | Prune/dedup/meshopt/KTX2/resize in Node; splits shared animation libraries out of character files (each KayKit character GLB carries all 76 clips: 3.6 MB) | 2–3 | **Adopt now** (offline tool) |
| meshoptimizer / Draco | MIT / Apache-2.0 | active | Geometry compression; meshopt decoder is small; prefer meshopt | 1 | Adopt with 3D |
| KTX2 / Basis Universal (KTX-Software) | Apache-2.0 | 4.4.2 / v2_50 | GPU-compressed textures: ~4–8× less GPU memory than RGBA **[estimate]**; Phaser loads KTX/PVR; three/Babylon load KTX2 | 3–5 | **Evaluate further** (measure on real phones) |
| WebP atlases | browser built-in | — | Prototype A atlases: 4.1 MB PNG → 0.74 MB WebP q0.85 (−82%) **[measured]** | 0.5 | **Adopt now** |
| Workbox (service-worker caching) | MIT | 7.4.1 | `sw.js` exists; precache engine + atlases per settlement | 1–2 | Evaluate further (or hand-written SW) |
| recast-navigation-js (Recast/Detour) | MIT (wrapper), zlib (Recast) | 0.44.0 (2026-10) | Needed only for free 3D movement and crowds; ~368 KB gz WASM+glue **[measured]** | 3–5 | **Defer** (only with full 3D) |
| navmesh (mikewesthad) | MIT | npm 2021, repo active | 6 KB gz 2D polygon navmesh with Phaser plugin | 1–2 | Evaluate further (if lanes become free-form) |
| easystarjs / PathFinding.js | MIT | 2020 / 2016 (stale) | Our lane-first BFS / road-graph Dijkstra already suffice (A: ~120 nodes, microseconds) | — | **Reject** |
| Spine (incl. official `spine-phaser-v4`) | Spine Runtimes Licence: each user needs a paid Spine Editor licence (node_modules/@esotericsoftware/spine-core/LICENSE; esotericsoftware.com/spine-purchase) | 4.3.14 | Best-in-class 2D skeletal | — | **Reject unless Nicholas approves a purchase** |
| DragonBones | runtime MIT | no release since 2018 | effectively discontinued | — | **Reject** |
| Rive | runtime MIT; editor free tier adds splash screen; paid seats (rive.app/pricing) | active | ~160 KB JS + ~1 MB gz WASM **[measured]**; suited to UI, not characters | — | **Reject** for characters; evaluate for UI later only with approval |
| lottie-web | MIT | 5.13.0 | 46 KB gz light build; authoring needs After Effects (paid) | — | Reject (UI icons only if ever) |
| Mixamo | Adobe terms: royalty-free in games; raw files may not be redistributed; Adobe account required (Adobe FAQ; read through search — direct fetch refused) | live service | Large humanoid animation library | — | **Needs approval** (account); prefer CC0 libraries first |
| Blender | GPL for the program; output is the artist's property (Blender licence page, read through search) | active | Master authoring, rigging, baking, portrait renders | — | **Adopt now** (free tool) |
| **Ink / inkjs** | MIT (github.com/inkle/ink; npm inkjs; Inky MIT) | inkjs 2.4.0 (2026-02) | Runs in Node, so story state can live on the server; 31 KB gz runtime | 5–8 | **Evaluate further** (server-side) |
| Yarn Spinner JS | core MIT; no official JS runtime | — | community ports only | — | Reject |
| Web Audio API (PannerNode) | W3C standard | built-in | Spatial ambience (forge, tavern, rain) without a dependency | 2–3 | **Adopt now** |
| Howler.js / Tone.js | MIT / MIT | Howler stalled since 2023 | Not needed beyond Web Audio | — | Reject |
| Armoria (heraldry) | code MIT; simple charges CC0; **WappenWiki charges CC BY-NC** (README) | active | Good reference/partial code for the Hall of Arms; ship only MIT code + CC0 charges | 3–5 | Evaluate further (with exclusions) |
| Heraldicon / DrawShield | GPL-3.0 / unclear code licence | active | — | — | **Reject** as code (reference only) |
| free-tex-packer | MIT | 2021 | Atlas packing; our baker already packs (A) | — | Optional |
| TexturePacker / Aseprite | proprietary, paid | active | Not needed | — | **Needs approval** if ever wanted |
| CC0 asset libraries: Kenney, KayKit, Poly Haven, ambientCG; Quaternius (CC0 **or** QAL per kit) | CC0 (official pages; KayKit LICENSE.txt in each repo) | active | Prototyping and filler; never identity art | — | **Adopt now** for prototypes and greybox |

## 6. Recommended graphical architecture

```
Simulation (unchanged, authoritative)              Renderer-independent view-models (server)          Replaceable views (client)
accounts · persistent characters · dynasties   →   GET /settlement  (place, buildings+entrances,   →   Phaser 2.5D settlement/interior scene
politics · economy/inventories · armies             people present, persistent vs decorative,          MapLibre atlas
geography · world clock · saves · permissions       directory, building actions)                       DOM ui-kit panels (inspect, dialogue, wardrobe)
concealed info · multiplayer                        GET /inspect?id=  (illustrated identity, eligible   optional Three.js character/equipment viewer
                                                    actions, decline reasons)                          (all read the same view-models; none owns state)
                                                    GET /appearance?id= (identity + equipment keys)
                                                    GET /exploration, /atlas/* , /wardrobe
                                                    POST existing action routes (server validates)
```

Rules:
1. **View-models are the only contract.** A renderer receives stable ids, positions in the layout's own coordinates, asset keys and *eligible* actions; it never computes eligibility, never reveals concealed data and never writes state. Swapping Phaser for Three.js in one scene must not touch the server.
2. **Asset keys, not files.** Keep `asset-manifest.js` keys (`building:<Kingdom>:<kind>:<n>`, …) and extend the key space with `figure:`, `item:`, `portrait:`, `interior:`; every key resolves to *representations* (2.5D atlas frame, normal frame, shadow frame, portrait, icon, optional GLB). Missing art falls back to the procedural painter, as today.
3. **Gameplay geometry never comes from art** (footprints, entrances, hit areas, nav graph) — already the rule; Tiled maps add authored geometry as data reviewed like code.
4. **Quality tiers** chosen on the client from measured frame time: High (lights + filters + particles), Medium (no filters), Low (no lights, half particles, 1× atlases). Targets: 60 fps desktop, 30 fps phone.
5. **Shared engine layer** (`game-engine.js`) grows: atlas loading with normal maps, light rig, filter presets per weather/season, crowd layer (SpriteGPULayer for decorative inhabitants), selection/hold-still input module, scene directory/navigation.

## 7. Character presentation and animation pipeline

Compared (benchmark targets Bannerlord / Kingdom Come II are full 3D native games; the browser target is "recognisable, consistent, equipment-accurate", not their fidelity):

| Approach | Quality ceiling in browser | Mobile cost | Equipment swaps | Identity consistency | Merlin effort | Verdict |
|---|---|---|---|---|---|---|
| Modular 3D characters at runtime (B, C) | Highest; rotate/zoom live | High: 13 draws + 7k tris per KayKit NPC in B; 200 NPCs CPU-bound in C **[measured]** | Native (bone attachment demonstrated: `handslot.r/l`) | Exact (same mesh everywhere) | Highest (game-ready meshes, LODs, rig, textures) | Use for **one** close-up view (equipment/character screen), not crowds |
| Layered 2D skeletal (Spine-like) | High for 2D | Low | Good (slot swaps) | Good | High (rigging per part) | Spine costs money per user; free runtimes are dead → **reject for now** |
| **Pre-rendered 3D → 2.5D sprites (A)** | High, art-directable (paint-over possible) | Lowest at scale: 200 NPCs at 60 fps desktop **[measured]** | Bake per equipment set *or* layer baked part-sheets on the existing paperdoll contract | Exact (portrait, sheet, icon from one master) | Medium: one master, automated bake | **Recommended for settlements** |

**Recommended:** one rigged glTF master per body type (Blender), shared skeleton and shared animation library; equipment as separate GLBs attached to named sockets; a headless bake renders (a) 8-direction settlement sheets per body + per visible equipment layer on the paperdoll frame (96×128 @1x, feet at y=116, 2× source), (b) portraits at fixed camera presets for ages/expressions, (c) wardrobe full-body renders, (d) atlas/army icons. The Three.js viewer is the live "inspect" view for the equipment screen (rotation/zoom) using the same GLBs.

Customisation: face/hair/beard as morph targets or swappable head meshes on the master; colour via material parameters (skin, hair, cloth tinctures from heraldry); ageing via 3–4 age morph presets (youth/adult/middle/elder) baked separately (minors' visibility rules unchanged); mounted animation needs a horse rig with a `saddle` socket and paired clips. Rider + horse sheets are baked as one composite.

## 8. Merlin asset specifications (proposed contract)

| Item | Spec |
|---|---|
| Master format | glTF 2.0 binary (`.glb`), Y-up, metres, characters and building fronts facing +Z after import (as KayKit), origin at footprint centre on the ground; PBR metallic-roughness |
| Naming | `kingdom_kind_variant_season.glb` mapped to asset keys, e.g. `building:Westmark:tavern:0`, `figure:Westmark:body:adult-m`, `item:sword:arming:0`, `interior:tavern:taproom:0` |
| Buildings | 3–8k triangles (2.5D bake source can be 20k+; only runtime 3D needs the budget); 1×2048² or 2×1024² texture set; footprint in cells recorded; entrance socket `door_main` (empty) |
| Props / furniture | 200–1,500 tris; share a 1024² trim/atlas per kit |
| Characters (runtime 3D) | LOD0 8–15k tris, LOD1 3–5k, LOD2 ≤1k (or impostor); ≤60 bones; one 2048² (hero) / 1024² (NPC) texture set; shared skeleton |
| Skeleton naming | `root, hips, spine, chest, neck, head, upperarm.L/R, lowerarm.L/R, hand.L/R, upperleg.L/R, lowerleg.L/R, foot.L/R, toes.L/R`; sockets `socket_hand.R` (weapons), `socket_hand.L`, `socket_forearm.L` (shield), `socket_back`, `socket_hip.L` (scabbard), `socket_head` (helmet), `socket_saddle` — maps 1:1 to the paperdoll joints in `docs/character-rendering.md` |
| Animations | Separate shared library GLB per skeleton (not embedded in each character — KayKit embeds 76 clips: 3.6 MB per character **[measured]**); clip names `idle, walk, run, talk, work_<trade>, gesture_<n>, sit, kneel_pray, draw, sheathe, attack_<n>, block, mount, ride_walk, ride_trot`; 30 fps; root motion off |
| 2.5D bake output | Dimetric 2:1 (azimuth 45°, elevation 30°), 48 px/m at 2× (1× = 24 px/m), sun from the south-west, colour + view-space normal (OpenGL, green up) + half-resolution shadow; transparent PNG → WebP/KTX2; 2048² atlas pages; anchor = ground origin in pixels; characters 96×128 per frame at 1×, feet at y=116, 8 directions (or 5 + mirroring), walk 8 frames, idle 4, talk 6, work 8 |
| Portraits | 512² source, 192² and 96² derived; fixed camera presets (3/4 left, front); neutral background; per age preset |
| Textures | sRGB albedo, linear normal/ORM; power-of-two; KTX2 (UASTC for normals/heroes, ETC1S for bulk) once measured on devices |
| Provenance | Existing Merlin rules unchanged: PNG/WebP/GLB with sha256, provenance, commercial-use licence, Nicholas's approval per key |
| Tools (free first) | Blender (GPL tool; output is ours), glTF-Transform, KTX-Software, our headless baker (three.js, MIT), Tiled for interiors; Krita/GIMP for paint-over. Paid tools (Spine, TexturePacker, Aseprite, Substance) only with approval |

## 9. Settlements and interiors

- **Modular kits, not bespoke towns.** Per kingdom: ~12 building families (house S/M/L, tavern, smithy, chapel/abbey, hall, market stall, mill, tower, wall run/gate/tower, well) × 3–4 variants × seasonal material sets; trees (6 species × 3 sizes × 4 seasons as material swaps); props (~40). The existing deterministic layout (`iso-layout.js`, `settlement-art.js`) keeps choosing variants by design seed, so 2,832 settlements reuse ~150 masters per kingdom **[estimate]**.
- **Organic generation** stays in our code (lane-first layout, regional style); art only supplies families.
- **Interiors:** author 6–10 interior templates in **Tiled** (taproom, chapel nave, cloister, scriptorium, smithy, hall, cottage, market hall) with object layers for entrances, NPC anchors (work/sit/serve), furniture and light sources; furniture from baked kits. Door transitions as in A–C.
- **Navigation:** keep the lane-first grid/road graph; add per-interior walk masks from Tiled; navmesh only if free movement in 3D is adopted.
- **NPC schedules / environmental storytelling:** a server-side `schedule(person, hour)` view-model field (where a persistent character is and what they do) drives anchors; decorative inhabitants are client-only crowd (SpriteGPULayer) with no names — consistent with "no invented NPC activity".
- **Dynamic lighting/weather:** Phaser lights + normal maps (A) for doors/forges/hearths/lanterns; filter presets per weather and season; particles for rain/snow/smoke/fire (already in `game-engine.js`); a day-night ambient curve from the world clock.
- **Persistent damage/repair:** bake `intact/damaged/ruined` variants per building family (KayKit ships `building_destroyed`/`scaffolding` stages as a model); the server's building state selects the variant key.

## 10. Strategic atlas

- **Keep** canonical coordinates (`coord(x,y) = [(x-150)*.12, (100-y)*.12]`), place ids, ownership and simulation untouched; the atlas remains a view.
- **Relief:** pre-generate a terrain-RGB DEM pyramid from `atlas-terrain.js elevation()` at build time (prototype: 221 tiles z0–7, 5.7 MB PNG, 66 s in Node **[measured]**; WebP/terrarium or maxzoom 6 would shrink it), pack into PMTiles, render with `hillshade` + `color-relief`. Generating tiles in the browser main thread is not viable (0.4–2 s per tile, 9 fps emulated phone **[measured]**).
- **Illustrated terrain:** Merlin paints overlay tiles (forests, mountains, coasts) as a raster pyramid or as symbol-placed sprites by terrain class; keep the current raster as the fallback.
- **Settlements:** 2,832 points as one GeoJSON source → `circle` layer for villages from z4.5 and collision-managed `symbol` layer for seats with icons per type × region (heraldry atlas from Merlin); feature-state for hover/selection.
- **Armies/caravans/fleets:** GeoJSON `setData` per animation frame was smooth on desktop at 60–600 markers **[measured]**; on the emulated phone it dropped frames — throttle position updates to 10 Hz and interpolate, or use a custom layer later.
- **Borders/fog of war/seasons:** borders as vector lines from `territory()`; fog of war as a fill layer masking unobserved regions (respects existing visibility rules server-side); seasons by swapping the colour-relief ramp and overlay set.

- **Implemented 2026-12-20 (overnight atlas, v0.40.43):** one server-side sight model (`atlas-sight.js`) used by `/atlas/live` and `/inspect`: own; allied (fealty lord/vassal or an alliance treaty with the viewer's kingdom); observed by the party's *current* position; reported (court scout reports for 14 days, agent reports until they expire) drawn faded at the last known region with the report day. Movers are only persistent state: armies (marching, holding, encamped), merchant caravans (`enterprise.js` commercial travel), trade shipments (`w.routes`), adult NPC travellers (`w.travel`, `exploration.journeys`), reinforcement columns (`greatHouses.convoys`) and fleets (`maritime.fleets`). Enemy destinations are sent only when the destination is observed; other players' journeys are never sent to anyone else; minors and concealed heirs are never named. Between world days each party moves along today's leg of its stored route by the real time to the next tick (`motion.segment`, `t0`, `t1`); with the clock stopped nothing moves. `atlas-season.js` sends a 300×200 ground grid (snowline by season everywhere; live snow, mud, drought and fog only over observed regions) and an inked coastline. Client: heraldic shields on commanders and realm labels, continent / kingdoms / local zoom bands with HTML settlement names at local zoom, Travellers and Seasons toggles, and a hand-off to the Military page (`io:military-encounter` event, detail `{opponent, region, from: 'atlas'}`).
- **Implemented 2026-12-20 (atlas round 2, v0.40.47):** *Sea lanes* (`atlas-sea.js`): ships, war fleets, sea marches and sea trade flows follow a least-cost route over the canonical elevation field (sea = elevation 0, two to six cells off the shore preferred, never across land; a two-cell sea margin joins the ocean where the north coast and a southern island touch the map edge). Ports are each region's most coastal place; fleets in port ride at anchor offshore. Deterministic, cached per port pair; only today's leg (at most 24 points) is ever sent, and the fog-of-war rules above are unchanged (tests: `tests/atlas-round2.test.js`). *Labels* (`atlas-client.js placeLabels`): HTML labels (no glyph server) placed greedily by priority (realms, then cities, fortresses, shrines and manors, then villages), each on the first free side of its icon (below, right, left, above), clear of the search bar, legend, compass, layer buttons, zoom control, movers and the icons of other named places, and inside the view; names appear by zoom tier relative to the fitted-continent zoom, phones 0.6 later. *Hillshade* (`atlas-relief.js`): the DEM pyramid above remains the long-term plan; meanwhile the server shades the same `elevation()` (north-west sun, shadow and a faint warm light, sea untouched, fading over the shore ramp) on a 600 x 400 grid once (about 0.4 s) and bakes it into the painted raster it already serves (`/atlas/raster.png?v=3`, ETag carries the relief version). A separate overlay layer was measured first and cost about 10% of the frame rate on the emulated phone (17 vs 19 fps, swiftshader, loaded machine); baked in it costs nothing per frame. No tiles, tile server or external service; relief softens at high zoom (one raster, not a pyramid). *Markers*: every live update replaced each mover's `className`, stripping MapLibre's `maplibregl-marker` classes (absolute position), so every marker after the first fell into the normal flow and was drawn tens to hundreds of pixels sideways from its real position (wrapping onto a second row on phones). Found by the round-2 visual check, which compares each marker with the server's position; classes are now swapped with `classList` and a regression test guards it. *Built-in MapLibre options considered (acquisition review §4)*: `symbol-sort-key`, `text-variable-anchor` and `text-optional` apply to symbol `text-*` layers, which need a glyph endpoint (PBF fonts); the game serves none and may not use an external font provider, so names stay HTML labels and `placeLabels` reproduces the same rules (sort key = rank, variable anchors bottom/right/left/top, optional = hidden when no side is free). Adopting symbol text later means bundling self-hosted glyph PBFs. `raster-dem` + `hillshade` needs DEM tiles (on-demand tiles from `elevation()` would be feasible); an extra full-screen relief layer of either kind cost about 10% of phone frame rate here, so relief is baked into the raster for now. Clustering, feature-state highlights, sky/fog and `line-gradient` routes were outside round 2's scope and remain open. *Seasons*: the in-game season (`atlas-season.js seasonOf`) adds a light wash over the remaining land (spring green, summer gold, autumn russet; winter keeps frost and snow). *Network layers*: seven road and river layers (banks, reeds, reflection, worn road edges, wheel ruts) had been rejected by the MapLibre validator (two zoom interpolations in one expression) and never drawn; expanded stop by stop and covered by a validator test.

## 11. Asset production economics (estimates)

| Asset | Bespoke 2D painting (today's route) | 3D master + bake |
|---|---|---|
| Building family (1 master + 3 variants) | 3–5 artist-days per variant × directions/seasons | 2–4 days master + 0.5 day per variant; seasons/damage/lighting by material swaps; all views re-bake in seconds |
| Character body + animation set | Every frame/direction painted: 10–20 days | 5–10 days master + rig; animations shared across all bodies (CC0 or authored once) |
| Equipment item | Drawn per frame/direction/layer | 0.5–2 days per item; attaches to sockets; baked to every representation |
| Interior | 3–5 days painted | 2–3 days in Tiled from kit furniture |
| Portraits | per character painted | rendered from the master per age preset; paint-over optional |

**One master → many representations:** a character master yields portrait (ages, expressions), wardrobe full-body, 8-direction settlement sheet, atlas/army icon and (optionally) the live 3D viewer; a building master yields settlement sprite (all seasons, damage states, night-lit normal map), interior shell reference and atlas icon. Storage: masters in Merlin; only derived WebP/KTX2 atlases ship. Free commercial-use libraries (Kenney, KayKit, Poly Haven, ambientCG, CC0 Quaternius kits) for greybox, filler props and placeholder animation only — never identity art.

## 12. Effort estimates and phased roadmap ([estimate], engineer-days, excluding art production)

| Phase | Work | Effort | Exit criterion |
|---|---|---|---|
| 0 (now) | Port the NPC-selection fix (tap radius, press-pick + hold, person-over-building priority) and building-specific actions into `iso-town.js`/`settlement-client.js`; real-device benchmark of A/B/C on one Android + one iPhone | 2–3 | Owner's selection/Cloister acceptance passes on phone |
| 1 | Asset pipeline: headless baker as a repo script (from `proto-a-phaser/bake`), glTF-Transform step, WebP output, manifest keys for derived representations | 5–8 | One building family + one body baked from a master and swapped in by key |
| 2 | Phaser upgrade of the settlement: atlas + normal-map loading, light rig, filter presets, SpriteGPULayer crowd, quality tiers, interior scenes from Tiled | 10–15 | 60 fps desktop / 30 fps phone (real device) at 40 NPCs, density 2 |
| 3 | Character pipeline: shared skeleton + animation library, equipment sockets, bake to paperdoll frames and portraits; optional Three.js equipment viewer (lazy) | 10–15 (+5–8 viewer) | Equip/unequip shows in wardrobe, settlement and portrait from one master |
| 4 | Atlas: DEM pyramid → PMTiles, hillshade/colour-relief, seat symbols + heraldry atlas, 10 Hz army interpolation, fog of war | 6–10 | Continental/kingdom/local views coherent; 30 fps emulated phone tour |
| 5 | Dialogue: inkjs server-side pilot for one NPC | 5–8 | Choices persist consequences; free-text lock intact |
| 6 (optional, approval) | Revisit full 3D settlement (Babylon) once masters exist | 40–80 | Only if Phase 2 cannot meet the visual bar |

## 13. Migration risks

- **Art-direction risk:** prototypes use stylised KayKit art; the visual master's targets (Manor Lords, CK3) are painterly/realistic. The pipeline is style-neutral, but Nicholas must approve a style frame before Merlin scales production.
- **2.5D limits:** fixed camera angle; depth sorting of large footprints needs split sorting (already solved in `iso-town.js`); 8 directions of baked frames multiply atlas memory per equipment layer — budget it (§8) and use KTX2.
- **3D risks (B/C):** download (8.4 MB first visit in C), GPU memory and thermal throttling on phones, shader-compile stalls (B measured 2.8 s first-selection stall until warmed), skinned-NPC CPU cost, Safari WebGL quirks, three.js API churn (no semver).
- **Atlas:** MapLibre 6 breaking changes; DEM pyramid size; keep raster fallback for no-WebGL.
- **Process:** none of this may change saves, routes or the authority model; each phase lands behind the existing tests plus new view-model tests.

## 14. Graphical vertical slice proposal

One Westmark settlement, one tavern, one McCray character, one persistent NPC, one equipment interface — all through existing view-models:
1. **Westmark settlement:** Phaser 2.5D with baked Merlin building families (Westmark kit: 6 families × 2 variants), normal-mapped lights, late-afternoon grade, chimney smoke, crowd layer, directory panel listing institutions with "walk to" (no world day consumed).
2. **Atmospheric tavern:** Tiled taproom, baked furniture kit, hearth light + flicker, patrons from `/settlement` presence, real `/tavern-conversation` and `/venue` actions.
3. **McCray character:** one body master + shared animation library + 6 equipment items; portrait, wardrobe render and settlement sheet from the same master.
4. **Interactive persistent NPC:** selection fix, illustrated `/inspect` panel, approach + talk with eligibility and decline reasons; optional Ink-driven conversation server-side.
5. **Equipment interface:** existing `wardrobe-ui.js` with baked full-body renders; optional Three.js live viewer (rotate/zoom) using the same GLBs.
Acceptance: desktop + real-phone screenshots against the visual master; 60/30 fps; persistence after relog; Nicholas approves the art separately.

## 15. Requires Nicholas's approval

- Any **engine migration** (moving settlements to Three.js or Babylon.js; adding Three.js as a shipped dependency for the equipment viewer).
- Any **purchase or subscription**: Spine editor licences, Rive seats, TexturePacker, Aseprite, PlayCanvas editor, Substance or similar; any paid asset pack.
- **Accounts:** Mixamo (Adobe account).
- The **art style frame** for Merlin's production (and each approved asset, as today).
- Bumping MapLibre to 6.x.
- Shipping any third-party CC0 asset in the game (prototype assets are not approved).

## 16. Measured vs estimated

Measured: everything in §4 tables, bundle sizes, WebP savings, DEM tile counts/sizes/generation time, KayKit model sizes and clip counts, Phaser feature presence. Estimated: effort, production days, GPU memory with KTX2, kit counts, real-phone performance. Unverified: physical-device performance (none run), Safari/iOS behaviour, licences of pages that refused automated fetch (Mixamo FAQ, Blender licence page, Aseprite, TexturePacker store — recheck in a browser).
