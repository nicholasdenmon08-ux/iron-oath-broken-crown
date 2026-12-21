*From Claude.* Lane #26, cinematic benchmark environment: **Phase 1 specification**, written 2026-12-20 and filed as `design/2026-12-21-cinematic-benchmark.md`.

# Cinematic benchmark environment: specification (PROVISIONAL)

**Status: PROVISIONAL, from start to finish.** This document is a proposal. Nothing in it, and nothing built from it, is "final" until **Nicholas** accepts it at the artistic gate (§5.2). Merlin and Rowan advise. Claude never approves art and never records an approval. Passing the engineering gate (tests, fps, budgets, privacy) never makes a visual final.

Owner direction (2026-12-20):
- separate engineering and artistic acceptance gates;
- one representative *playable* cinematic benchmark environment;
- five adaptive quality tiers: Cinematic, High, Standard, Mobile and Performance;
- propose alternatives with their cost instead of lowering the visual target;
- coordinate with the immersive travel view (#25) and Castle Delmont;
- spend nothing.

Labels used below: **FACT** = read from code or data today, with the file named. **MEASURED** = measured today. **VERIFIED** = checked on an official page or API on 2026-12-20. **REUSED** = taken from the acquisition review or the acceleration review. **ESTIMATE** = my judgement.

---

## 0. Summary

1. **Environment.** I recommend the real road out of Castle Delmont's gate toward **Juniperwatercross** (travel-network edge 159, class `road`): about 280 m at #25's presentation scale, plus about 120 m of the city's outskirts, so the playable corridor is **about 400 m**.
   - I chose it over "keep gate to the nearest village" because the road network does not join Castle Delmont directly to any village (FACT, §1.2).
   - It is also the first leg of every journey that leaves the castle.
2. **Visual target.** Four reference boards described in words (golden hour, overcast, materials close-up, silhouette and depth), with numeric targets for lighting, materials, geometry, animation and post. Per-tier budgets are in §2.6.
3. **Renderer.** Keep **three.js r187** (vendored by #25).
   - Content stays renderer-agnostic: standard PBR materials, `uv1` lightmaps and an SH probe grid. The same assets then run on both `WebGLRenderer` and `WebGPURenderer`.
   - Cinematic tier: **WebGPURenderer** (desktop only) over **Blender-baked lightmaps per light set**.
   - High, Standard and Mobile: **WebGLRenderer** with the same bakes.
   - Performance: **pre-rendered Cycles plates on proxy geometry (2.5D)**, falling back to #25's diorama.
   - Distance is handled by **octahedral impostors** in every tier.
   - Gaussian splats: a research spike only.
4. **Gaps.**
   - The largest are **the horse (rig, gaits, rider)**, **a cinematic-grade castle gate and curtain master**, **vegetation at live budgets**, **cloth** and **figures for named people**.
   - Base estimate: **≈ 282 h** gross (186 / 282 / 454 low / base / high), or **≈ 210 h net new to lane #26** (150 / 210 / 320) after removing work that overlaps #25 and the asset-first lane. Plus 10–25 h of heavy-gate time.
   - No purchase of $25 or less closes a top gap with a licence that allows live WebGL and TV use. The only clean candidate is Quaternius UAL2 Source ($14.99, CC0), and it helps only ambient animation variety. **Recommendation: spend $0.**
5. **Acceptance.** An engineering gate, and a separate artistic gate with a fixed capture set: **6 named camera stations × 2 lights × 5 tiers = 60 stills**, plus 16 motion clips. Each capture sits next to its reference description, with a checklist that Nicholas signs.
6. **Candid limits.**
   - The capture Mac is an **Apple M1 with 8 GB (MEASURED)**. It can genuinely measure only the High and Standard device classes.
   - Cinematic-tier fps measured here is not representative of its device class.
   - Mobile needs a real-phone trace.
   - The canonical terrain on this road is **almost flat** (787–801 m over the leg, FACT), so the composition has to come from the castle, the sky, hedgerows and the light, not from invented hills.

---

## 1. The environment

### 1.1 Recommendation: Castle Delmont gate → the road to Juniperwatercross

All values below come from a seeded world, `seedWorld(600)` + `initializeGeography`, in the atlas worktree at 2af2373.

| Item | Value |
|---|---|
| Origin | **Castle Delmont**, `region-5-p0-c0-f0-fort`, type `fortress`, Westmark (`region-5`). Owner `delmont` (Lord Delmont, 42); commander `mccray` (Ser Aldric McCray, 42). Canonical position (202, 106); atlas display position (200.25, 106.04) via `visualSettlement`. The road network uses the display position. |
| Destination of the leg | **Juniperwatercross**, `region-5-p0-c0-f0-city`, Westmark's seat and the flagship the Westmark kit was designed for. Display position (199.80, 104.72). |
| Road | Travel-network **edge 159**, `cls: road`, length 1.4 map units, maxElevation 801, no crossings, climb 0 |
| Heights along the leg | `elevation()` 801 → 792 → 787 m; `reliefHeight` about 398 at the castle. Gently falling, close to flat. |
| Terrain | `terrainAt` = `plains` |
| Presentation scale | #25's dev page uses `STAGE = 200` m per map unit, so the leg is drawn as **≈ 280 m** |
| Benchmark corridor | Gate forecourt (≈ 40 m) + the leg (≈ 280 m) + the city's outskirts (≈ 80–120 m) = **≈ 400 m** |
| Heading | Castle → city runs NNW (atlas y falls). Dawn light falls from the right and evening light from the left: good cross-light either way. |
| Same-region rule | Everything is inside Westmark, so the #25 assessment's open issue (sight does not follow the party into the next region) does not arise. |

**Why this road, and not "keep gate to the nearest village".** The village nearest Castle Delmont in canonical coordinates is **Winderwell** (`-v1`, 0.57 units), followed by Hawthornhillholt (`-v2`, 0.82). But `planRoute` from the castle to Winderwell is **castle → Juniperwatercross → Briardalecombe Estate → Winderwell**: edges 159, 354 and 2536, `road, road, track`, 7.9 units, 1 day (FACT). No road joins the gate directly to a village.
- A gate-to-village benchmark would therefore either invent a road, which the brief forbids, or run 1.6 km at presentation scale.
- The gate-to-Juniperwatercross leg is real, short and on the road class most journeys use.
- It exercises all three distance bands:
  - **hero close-up:** the gatehouse, drum towers and curtain wall;
  - **mid-ground:** hedgerows, verges, field strips and outlying cottages;
  - **far:** the city's roofs and towers as a silhouette, and Castle Delmont seen back over the shoulder.
- Juniperwatercross's outskirts give a village-scale ending (cottages, a well, carts) without an invented road.

**Alternative, if Nicholas prefers a village ending.** Use the castle → Winderwell route and benchmark only its last leg (edge 2536, `track`, 1.8 units ≈ 360 m, climb 69 m). It ends in the village, has the only real relief nearby (828 → 771 m), and a track is a lower-class surface. Its drawback: it starts at Briardalecombe Estate, not at the keep gate, so the castle becomes a far silhouette only.

### 1.2 Server-truthfulness (how the benchmark stays honest)

The benchmark is **#25's travel view in a fixed place**. It is not a separate demo.
- It reads only `GET /travel/scene` (#25, commit 66a6b81).
- Party position, heading, motion segment, road polyline, canonical ground samples (`elevation`, `reliefHeight`), hour and phase (`hourOf`/`phaseOf`), regional weather and `nearby` all come from that response.
- Locally, the client may only: interpolate inside the motion window, seed decor (trees, stones, micro-relief ≤ 1 m labelled as decor) from `hashString` of the map cell, animate gaits, and choose the light set.

**Capture fixture.** A disposable local world is used, never the live world.
- An adult benchmark character joins in Westmark, walks to Castle Delmont, and sets out on the corridor through `/personal-travel` (foot only this round; mounted comes later).
- For weather, the fixture advances days until Westmark's own `weatherCondition` is `clear` (for golden hour) or `fog`/`rain` (for overcast). It never overwrites weather.
- The world clock then runs, with its next day scheduled (`w.clock.nextTickAt` in the disposable world file) so that the server's own hour is the one wanted. Implemented in `scripts/lib/benchmark-fixture.mjs`.
- Every capture is stamped with fixture id, world day, hour, phase, condition, journey progress and commit.

**Time-of-day coupling: a real constraint (FACT plus ESTIMATE).** Party position and hour are coupled by the clock, because one game day lasts one real hour and progress is interpolated across the day.
- On a **1-day trip**, edge 159 would be crossed over the whole day: 280 m per real hour, about **0.08 m/s**. Gaits would visibly slide or stall.
- On a **multi-day journey** (castle → a destination several days away, via Juniperwatercross), day 1 covers about 45 road units on foot. At STAGE 200 that is ≈ **2.5 m/s**, a brisk human walk, and mounted (PACE 1.5) is ≈ 3.7 m/s, a trot. The benchmark journey should therefore be multi-day.
- **Corrected in Phase 2 (FACT, `tests/travel-scene.test.js` parity test and the fixture run):** progress is interpolated linearly from the day boundary, with no setting-out offset. So the dawn guess above was wrong. A multi-day party crosses this 1.4-unit corridor in the first game hour after midnight (departing) or the last hour before it (arriving), which is night either way.
- **What the fixture does instead:** it uses the real 1-day trip over edge 159 (castle ↔ Juniperwatercross). On that trip the party's server position moves along the corridor through the whole day, so any hour (golden at ≈ 18.5 h, overcast at ≈ 14.5 h) puts the party truthfully somewhere on the corridor.
- **Owner decision 2026-12-21:** natural walking on short journeys, decoupled from the world clock, with no artificial waiting and the authoritative arrival unchanged. #25 will expose a presentation-pace hint in `/travel/scene`. Until it exists, the benchmark draws the party only at its server position. It does not walk the party, because that would invent a pace.
- **Overcast** is not a weather condition (FACT, `weather.js`: clear, rain, fog, storm, snow, drought). It is the `overcast` light set that `bakedLightSet` picks for rain, storm, fog and snow. The benchmark uses **fog** for stills (no particles hiding the materials) and **rain** for one motion clip.

### 1.3 Real named people, through the privacy rules

- People come **only** from `nearby` (#25's `nearbySubset`): a proximity subset of what the atlas shows this viewer, with each person checked again (`isMinor`, hidden heirs, Rowan, the viewer).
- Seats (`settlement-view.js seatIndex`) put **Lord Delmont** and **Ser Aldric McCray** at Castle Delmont, so they are the adults most likely to appear at the gate *if the atlas shows them to the viewer*.
- **Minors who live in Westmark must never appear, as figures or as names** (FACT, `isMinor` true): Elswyth Delmont (12), Lyanne Delmont (12), Zen McCray (17), Korben McCray (12), Kamilla Stevenson (10). The engineering gate tests this by name (§5.1).
- **Sir Nat Stevenson the Third** (40, adult) falls under the character-art canon: House Stevenson is Black, with locs in adulthood. No canon-matching master exists yet (the locs generator is not built). If he appears in `nearby`, he is drawn as a neutral, unidentifying LOD2 impostor without a generic face, or not drawn as a figure at all. He is never given a generic master.
- Empty roads stay empty. No ambient crowds, no invented travellers (graphics-architecture rule).

---

## 2. Measurable visual target

### 2.1 Reference boards (words only)

These are original descriptions written for this project. The works cited are public pages, given **only as reference**: no image from them is copied, traced, committed, or used as an AI input.

**Board A: "The road out at golden hour" (clear; phase dawn or evening; light set `evening`)**
- **Sun:** low, 4–10° above the horizon, raking across the road at 60–90° to the direction of travel.
- **Key light:** warm, ≈ 3,300–3,800 K. **Sky fill:** cool, ≈ 7,000–9,000 K, at roughly ¼–⅓ of key illuminance.
- **Shadows:** long, 6–10× the object's height, with soft penumbras. Hedges throw bands across the road.
- **Rim light:** the rider, the horse's mane and back, and the tops of the crenellations catch a warm rim. Faces turned away from the sun stay readable through sky fill, never crushed to black.
- **Air:** a thin warm haze. The city 300 m away is lifted 15–25 % toward the horizon colour, and the castle seen back over the shoulder sits in a cooler blue-grey.
- **Feel:** the warm and cool split of a late-season landscape.
- References (composition and light only):
  - Meindert Hobbema, *The Avenue at Middelharnis* (National Gallery, London): https://www.nationalgallery.org.uk/paintings/meindert-hobbema-the-avenue-at-middelharnis. A centred road and the rhythm of roadside trees in perspective.
  - Pieter Bruegel the Elder, *The Harvesters* (The Met): https://www.metmuseum.org/art/collection/search/435809. Golden field light and figures at a believable scale. The link returned HTTP 429 to my automated check, so open it by hand.

**Board B: "Overcast and fog" (fog, or light rain; light set `overcast`)**
- **Light:** a soft, high overcast dome. No hard cast shadows, only contact darkening (AO) under eaves, hedges, hooves and boots.
- **Values:** a compressed range, with the sky the brightest value. Greens desaturated 20–35 % from Board A.
- **Visibility:** the city sits at 40–60 % contrast loss at 300 m. In fog, the castle silhouette disappears behind the walker within 250–350 m.
- **Wet surfaces:** wet stone darkens (albedo −15 to −25 %) and roughness falls on the road's ruts and puddles, so they mirror the grey sky. Slate roofs go near-black with sky reflections.
- **Rain clip only:** streaks visible against dark backgrounds, not over the sky.
- Reference: John Constable, *The Hay Wain* (National Gallery): https://www.nationalgallery.org.uk/paintings/john-constable-the-hay-wain. Damp English light, cloud-driven values, and a working landscape with a building at the water.

**Board C: "Materials at arm's length" (any light)**
- **Granite:** individual stones with chipped arrises, lime mortar recessed 5–15 mm, lichen and damp toward the base.
- **Slate:** individual slates with uneven exposure.
- **Oak:** grain and checks along the gate leaves, iron strap hinges with rust bleeding into the wood.
- **Road:** two wheel ruts with a grass crown, stones pressed into the mud, hoof-churned verges.
- **Cloth:** wool with visible weave at 1 m; the surcoat hangs and swings, not rigid.
- **Rule:** at 2 m nothing tiles visibly and no texel is larger than ~2 mm on hero surfaces (§2.3).
- Reference, for close material realism in a medieval setting: *Kingdom Come: Deliverance II* (Warhorse Studios), https://kingdomcomerpg.com/. A quality bar, not a style to copy.

**Board D: "Silhouette and depth" (any light)**
- **Silhouettes:** readable at thumbnail size. The castle's gatehouse, drum towers and keep make a distinct skyline, and Juniperwatercross's roofs and towers make a second one.
- **Depth layers:** at least three: a foreground hedge or verge, the road and the party, and the far settlement and sky.
- **No popping:** nothing pops at LOD transitions inside the corridor.
- **Rider scale:** the mounted rider's head sits at ≈ 2.4–2.6 m and reads against the sky from the low chase camera.
- **Owner's named target:** *Manor Lords* (https://manorlords.com/), named by Nicholas in `docs/art-direction.md`, for grounded, unglamorous medieval realism.

### 2.2 Lighting

| Aspect | Target |
|---|---|
| Sun | Direction from a canonical curve of fractional server hour. `hourOf`'s formula is used without the `floor`; it is the same clock, so no new state. Golden = elevation 4–10°. Sun colour from a fitted temperature ramp. One directional light. |
| Sky | three's `Sky` / `SkyMesh` (Preetham-style; vendored `Sky.js` in #25) parameterised by the sun. Plus a Poly Haven CC0 HDRI per light set for image-based lighting only (prefiltered PMREM), never shown as a backdrop. Overcast: a uniform-dome sky model and a grey HDRI. |
| GI approximation | Static: **lightmaps baked in Blender Cycles per light set** (`day`, `evening`, `overcast`; `night` later), the same sets as the Westmark kit and `bakedLightSet`. Dynamic objects (party, horse, NPCs): an **L2 SH irradiance probe grid** baked from the same Cycles scene (`LightProbeGridWebGL` / `LightProbeGrid` exist in r187, FACT). Cinematic tier may add SSGI (`SSGINode`, WebGPU only) as an *enhancement*, never as the base. |
| Shadows | Cinematic: 3-cascade CSM (`CSMShadowNode`), 2,048² per cascade, with the near cascade covering the first 30 m. High: 2 cascades at 2,048². Standard: one 2,048² map, fit to 80 m. Mobile: one 1,024² map for dynamic casters within 25 m, with statics shadowed by the lightmap. Performance: lightmap and blob shadows only. Contact hardening comes from the lightmap and AO, not PCSS. |
| Fog and aerial perspective | Height fog plus an exponential distance term tinted by the sky colour toward the sun (a custom `fog` chunk, or a TSL node on WebGPU). Distances are tuned to Board A and Board B percentages and are measurable from captures as luminance contrast of the city silhouette at 300 m. |

### 2.3 Materials

- **PBR sets.** Metal/rough glTF: base colour, normal, and ORM (AO, roughness, metalness). Sources:
  - Poly Haven CC0 scans: `castle_wall_slates`, `defense_wall`, `medieval_blocks_0x`, `roof_slates_02`, `medieval_wood`, `weathered_planks`, `brown_mud*`, `cobblestone_floor_0x`, plus a ground set;
  - `hd.py`'s procedural weathering masks kept as overlays (the acquisition review's recommendation).
- **Texel density.** Hero surfaces within 10 m of the camera path (gate, curtain base, road, carts, the party): **≥ 512 px/m** at Cinematic and High (≈ 2 mm per texel), 256 px/m at Standard, 128 px/m at Mobile and Performance. Mid-ground: half the hero density. Far: impostor atlases.
- **Tiling breakup.** Hero ground must not repeat visibly inside a 20 m window. Use two-scale UVs, a stochastic or detail-normal overlay and vertex-painted blend masks (mud, grass, stone).
- **Wetness.** One shared `wet` parameter (0–1) from the weather condition darkens albedo and lowers roughness on upward-facing surfaces, with puddle masks in the ruts.
- **Textures shipped** as KTX2 (BasisU/UASTC for normals, ETC1S for colour where acceptable). `KHR_texture_basisu` is already in the `model3d` gate's allowed list (FACT).

### 2.4 Geometry, silhouette and LOD

| Object | LOD0 (≤ distance) | LOD1 | LOD2 | Impostor |
|---|---|---|---|---|
| Gatehouse + drum towers (hero) | 60–120k tris, ≤ 40 m | 20–30k, ≤ 120 m | 5k, ≤ 300 m | octahedral 12×12 beyond 300 m |
| Curtain wall run (per 20 m) | 8–15k, ≤ 40 m | 3k, ≤ 120 m | 800 | impostor or merged into silhouette |
| Cottage / outbuilding | 15–30k (the acquisition review's LOD1 range), ≤ 30 m | 5k, ≤ 100 m | 1.5k | ≥ 150 m |
| Broadleaf / pine tree | 15–40k, ≤ 25 m (Cinematic only) | 3–6k cross-card hybrid, ≤ 80 m | — | octahedral beyond 80 m (Standard and below: beyond 40 m) |
| Hedgerow per 5 m | 2–4k cards | 600 | — | strip impostor |
| Hero figure (party) | ≤ 12k (`model3d` gate `hero`, FACT), ≤ 15 m | ≤ 3k (`npc`), ≤ 60 m | — | sprite-baked impostor beyond 60 m (#25 design) |
| Horse | ≤ 5k (`mount` gate, FACT) | ≤ 1.5k | — | impostor beyond 60 m |

**Silhouette rule.** Every LOD change on the castle and city skyline keeps the outline within 1 px at 1080p at its switch distance; this is measured by a mask diff in the capture harness. **Hysteresis:** ±10 % around each switch distance, and dithered cross-fades on the Cinematic and High tiers.

**Note.** The `model3d` gate's `prop` (1.5k) and `foliage` (800) budgets are PROVISIONAL (FACT, `model3d-gate.js`). The architecture and tree LOD0 figures above exceed them. The gate needs a `building` category (or `prop` split into hero and filler), proposed to #25 rather than changed by me.

### 2.5 Animation

- **Gait.** Walk at 1.3–1.6 m/s with stride and cadence matched to ground speed (foot sliding ≤ 2 cm per step in captures). The walk-to-jog threshold is ≈ 2.2 m/s; the server-implied 2.5 m/s (§1.2) sits at a fast walk or jog.
  - Mounted gaits, matched to speed: walk ≈ 1.7 m/s, trot ≈ 3.5 m/s, canter ≈ 6 m/s. The rider posts at the trot and sits deep at the walk.
  - **Foot IK** on the heightfield (two-bone IK for the figure, four-leg ground alignment for the horse); pelvis height follows the terrain.
- **Clips.** Quaternius UAL1 (CC0, 43 clips local, REUSED) for human locomotion and idles. **No riding clip exists in UAL1 or UAL2 (VERIFIED earlier, REUSED).** Rider poses are authored from `Sitting_Idle_Loop` / `Driving_Loop` plus a hand-keyed posting cycle.
- **Cloth.**
  - Cinematic and High: a cape or surcoat hem driven by 6–10 spring bones (a verlet chain on the CPU, ≤ 0.3 ms), colliding with capsules on the thighs and the horse's back.
  - Standard: 3–4 spring bones.
  - Mobile and Performance: baked secondary motion in the clip.
  - Mane, tail and banners use the same spring chains.
  - No full cloth simulation on any tier (cost and determinism).
- **Ambient motion.** Wind sway on vegetation (a vertex shader with per-instance phase), banners on the gatehouse, smoke from chimneys in the outskirts, and birds only if a CC0 or own asset exists.

### 2.6 Post-processing and per-tier budgets

Post stack:
- **Tone mapping:** AgX or ACES Filmic (pick one in the first look-dev pass and keep it; #25 uses ACES today). Exposure is driven per light set, not by auto-exposure, so captures are repeatable.
- **Anti-aliasing:** TRAA or TAA (Cinematic), SMAA (High), FXAA (Standard and Mobile), none (Performance).
- **Bloom:** threshold just above sky luminance. Only lanterns, sun glints and wet highlights bloom.
- **Colour grade:** one 3D LUT per light set, authored to Boards A and B, matching `iso-town.js`'s grade (warm highlights, cool shadows, slightly muted). On Mobile and Performance the grade is applied in the final material or output pass.

| Tier | Device class it targets | Target fps | Render scale / DPR | Draw calls | Triangles (visible) | Texture memory | Shadow maps | Post stack |
|---|---|---|---|---|---|---|---|---|
| **Cinematic** | Desktop discrete GPU (RTX 3060 / RX 6700 class or better) or Apple M-Pro/Max; Chrome/Edge, or Safari 26 on macOS | 60 (30 allowed in a photo mode) | native, DPR ≤ 2, 1440p reference | ≤ 1,200 (WebGPU) / ≤ 800 (WebGL2) | ≤ 4M | ≤ 768 MB | CSM 3 × 2,048² | TRAA, GTAO, SSGI (optional), bloom, LUT, height fog, DoF in photo mode only |
| **High** | Apple M1/M2 base, recent laptops with Iris Xe or Radeon 680M, mid desktops | 60 | DPR ≤ 1.5, 1080p reference | ≤ 400 | ≤ 1.5M | ≤ 256 MB | CSM 2 × 2,048² | SMAA, GTAO at half resolution, bloom, LUT, fog |
| **Standard** | Older integrated GPUs (UHD 620 class), 2019–2021 laptops, recent iPads | 60 (floor 45) | DPR 1 | ≤ 250 | ≤ 600k | ≤ 160 MB | 1 × 2,048², 80 m | FXAA, LUT, fog (no AO pass; AO comes from the lightmap) |
| **Mobile** | iPhone 12 or newer, mid Android (Snapdragon 7-series class) | 30 capped | DPR ≤ 1.5 | ≤ 120 | ≤ 250k | ≤ 64 MB | 1 × 1,024², dynamic casters ≤ 25 m | tone map + LUT in the output pass, optional FXAA; fog limits view to ≈ 600 m |
| **Performance** | Low-end phones and Chromebooks; software GL goes to the diorama (`SOFTWARE_GL`, FACT) | 30 | DPR 1, render scale 0.75 | ≤ 60 | ≤ 100k | ≤ 32 MB | none (lightmap + blobs) | tone map only |

- The High and Mobile rows keep the #25 assessment's numbers (≤ 400 / 1.5M / 256 MB and ≤ 120 / 250k / 64 MB) so the two lanes don't diverge.
- Cinematic and Performance are new rows added for this benchmark (ESTIMATE).
- **Adaptive step-down.** #25's rule: after 3 s over the frame-time budget, drop one tier. Steps up only after 10 s with ≥ 25 % headroom, at most once per minute.
- **Pause rules.** Pause rendering when the page is hidden, and drop to 15 fps when idle (also #25).

---

## 3. Rendering alternatives

Scored on engineering hours for the benchmark corridor (ESTIMATE), recurring cost, risk, and **visual ceiling** (1–5, where 5 approaches an offline Cycles frame).

| # | Alternative | Engineering hours | Running cost | Risk | Visual ceiling | Notes |
|---|---|---|---|---|---|---|
| A | **three.js WebGL2, careful pipeline** (`WebGLRenderer` r187: PBR, PMREM IBL, CSM, `EffectComposer` with `GTAOPass`, `SMAAPass`/`TAARenderPass`, `UnrealBloomPass`, `LUTPass`, `OutputPass`) | 40–70 | none | Low: mature, #25 already uses it, works on iOS Safari | **3** alone; **4** with baked lightmaps (C) | Real-time GI is limited to probes and AO. Post passes each cost a full-screen pass, which hurts on phones. |
| B | **three.js WebGPU renderer** (`WebGPURenderer` r187 + TSL: `TRAANode`, `GTAONode`, `SSGINode`, `BloomNode`, `Lut3DNode`, `CSMShadowNode`; FACT, these files exist in the vendored package) | +30–50 on top of A for a second post path; materials shared if they stay stock | none | **Medium–high on iOS.** Safari 26 enables WebGPU by default on macOS and iOS (VERIFIED, [web.dev](https://web.dev/blog/webgpu-supported-major-browsers)), but a WebKit report says a rendering issue still reproduces in 26.2 and makes WebGPU unusable on iOS for that reporter (a WebKit Bugzilla report found by search; I did not identify which of bugs 299237 or 301627 it is, so treat iOS WebGPU as unproven until tested on a device). `forceWebGL` fallback exists. #25 vendors only `three.module.js`, not `three.webgpu.js`, so this needs a vendoring change in #25's lane. | **4** alone; **4.5** with C | Desktop Cinematic only. Its value is TRAA and SSGI quality and compute-driven culling; not needed below Cinematic. |
| C | **Baked lighting / lightmaps from Blender** (Cycles bake of indirect + direct-static per light set into `uv1` lightmaps, plus an SH probe grid for dynamic objects) | 24–40 for the pipeline (extends `hd.py` → the review's `--export-master`/`--lod` path) + gate time ≈ 1–3 h per light set on the M1 (ESTIMATE) | ~10–25 MB of KTX2 lightmaps per light set for the corridor | Low–medium: the sun is fixed per set, so the time of day is quantised to 3–4 sets (exactly what the kit and `bakedLightSet` already do). Moving between sets needs a 2–5 s cross-fade. | Raises A or B by **+1** | **The single biggest quality-per-cost lever.** It also gives Mobile real GI for free at run time. |
| D | **Pre-rendered cinematic plates + 2.5D projection hybrid** (Cycles plates rendered from about 12–20 stations along the fixed corridor per light set, projected onto low-poly proxy geometry; live characters, shadows and fog composited in three) | 30–50 | Plate storage ≈ 0.3–0.6 MB per 1080p WebP plate × 20 stations × 3 sets ≈ 20–35 MB; render ≈ 2–6 min per plate on the M1 → 2–6 h of gate time per set (ESTIMATE) | Medium: the camera must stay near the stations (parallax breaks beyond ±1–2 m off the projection centre); plates must be re-rendered when the environment changes; weather is limited to baked sets | **5** for static backgrounds at the stations; live characters may sit visibly "on top" without careful matching | **Primary for Performance.** It is also the quality ceiling reference: the artistic gate can compare each tier against the plate of the same station. |
| E | **Gaussian splats.** Tooling is clean: three r187 ships `objects/GaussianSplat.js` (WebGPURenderer, or its `forceWebGL` fallback; FACT), Spark (MIT, VERIFIED via the GitHub API), and Brush (Apache-2.0, trains on Metal, VERIFIED). **Excluded:** the original INRIA `gaussian-splatting` code (non-commercial licence, NOASSERTION on GitHub). Source data would be **our own Cycles renders** of our own scene; we have no capture rights to any real castle that fits canon. | 30–60 (spike + pipeline) | 20–100 MB per corridor per light set (ESTIMATE); sorting cost heavy on phones | **High:** no relighting (one splat per light set), no shadows on live characters, hard to integrate with fog and wetness, and size budgets break Mobile | 4–5 for static views on desktop | **Research spike only**, after A–D. Not a primary for any tier. |
| F | **Impostors and billboards for distance** (octahedral impostors baked in Blender from the same masters; card hedgerows; skyline strips) | 16–28 (baker + runtime shader) | 1–4 MB per unique object | Low | Needed by every tier; ceiling depends on the bake | Required for the castle, city and trees beyond the LOD2 distances in §2.4. |

### 3.1 Recommendation per tier (primary / fallback)

| Tier | Primary | Fallback |
|---|---|---|
| Cinematic | **B + C + F**: WebGPURenderer on desktop over Cycles lightmaps and probes; TRAA, GTAO and optional SSGI | A + C + F (High's pipeline at native resolution) |
| High | **A + C + F** | Standard |
| Standard | **A + C + F** with a reduced post stack | Mobile |
| Mobile | **A + C + F** (lightmaps carry the lighting; one small dynamic shadow) | Performance |
| Performance | **D**: Cycles plates on proxies, live figures, minimal post | #25's Phaser diorama (`SOFTWARE_GL` also goes there) |

**Why one content path.** Every tier draws the **same masters and bakes**: glTF with standard materials and `uv1` lightmaps, KTX2 textures, a probe grid and impostors. Only the renderer and post stack differ, so art is made once. B adds a second post path (≈ 30–50 h), not a second content path. If B's iOS and Safari risk or its cost is unwelcome, Cinematic simply becomes "A + C + F at native resolution with TAA", with a visual ceiling about half a step lower (ESTIMATE).

**Not recommended:** lowering the target for any tier. Where a tier cannot reach a board, the fix is a cost item from this table (more baking, plates, impostors), named in the gap list.

---

## 4. Gap analysis

### 4.1 What we hold (FACT unless marked)

- **Westmark kit** (`assets/baked/westmark`, 1,111 files, 24 MB): `hd.py`/`kit.py` recipes including `hd_keep`, granite curtain walls with drum towers and gates, houses and props, in four light sets.
  - **Its only recorded approval is "atlas landmarks: summer variants… not close-up or interior fidelity… no claim of cinematic parity"** (`manifest.json approvedUses`, Rowan).
  - It covers only baked 2D sprites. **No mesh is exported**: there is no `--export-master` or LOD path yet (REUSED).
- **Characters:** MPFB2 masters plus Quaternius UAL1 (CC0, 43 clips) in `iron-oath-wt-research`. Bake 8 (armed knight) is in progress; I did not touch it. **`bake_master.py` has no glTF export** (REUSED).
- **Materials:** Poly Haven CC0, pinned for characters. Only `thatch_roof_angled` 2K is downloaded (11.9 MB, in the Merlin inbox).
- **Poly Haven CC0 models** (VERIFIED via `api.polyhaven.com` today): realistic but heavy. Examples:
  - trees: `fir_tree_01` 7.9M tris, `pine_tree_01` 17.4M, `tree_small_02` 4.7M;
  - shrubs and ground cover: `shrub_01`–`04`, `nettle_plant`, `dandelion_01`, `fern_02`, `moss_01`;
  - rocks: `rock_moss_set_01/02`, `boulder_01`, `tree_stump_01/02`;
  - props: `wooden_barrels_01`, `wine_barrel_01`, `wooden_crate_01/02`, `wooden_bucket_01/02`, `wooden_lantern_01` (8.3k), `stone_fire_pit`.

  These are **impostor and LOD sources, not live meshes**.
- **#25:** `model3d` gate (d332f46), `/travel/scene` (66a6b81), three r187 vendoring (1082ef3). An uncommitted dev page draws a capsule on canonical terrain.
- **Blender 5.3.1** locally; an **M1, 8 GB** Mac; Cycles on Metal.

### 4.2 Gaps (hours are ESTIMATE, low / base / high)

| # | Gap vs target | What closes it | Assets we lack? | h L/B/H |
|---|---|---|---|---|
| G1 | **Castle Delmont gate, curtain and drum towers as a cinematic master** (Board C at ≤ 10 m) | Extend `hd.py` with `--export-master` and `--lod` (REUSED plan). Gatehouse recipe: arch voussoirs, portcullis groove, gate leaves with strap iron, murder-hole detail. Poly Haven stone and oak swap. | No (own work + Poly Haven) | 30 / 45 / 70 |
| G2 | Juniperwatercross outskirts: 4–6 cottages, a well, carts, fences at LOD0/1 | Same export path over existing recipes | No | 10 / 16 / 26 |
| G3 | Ground: road with ruts and crown, verges, field strips, blend masks; micro-relief labelled as decor | Terrain shader with 3–4 Poly Haven layers, road ribbon on the true polyline, seeded scatter | Ground set not yet downloaded (≈ 40–60 MB at 2K; within the cap) | 16 / 24 / 36 |
| G4 | **Vegetation at live budgets** (hedgerows, roadside trees, Westmark gorse) | Decimate Poly Haven trees to LOD0/1 + octahedral impostors; hedgerow cards; gorse from `kit.py` upgraded | **Partly.** No CC0 realistic gorse or hawthorn found; broadleaf only `tree_small_02` (4.7M tris → a heavy decimation job) | 20 / 30 / 48 |
| G5 | Lighting bakes: lightmaps + SH probes per light set; plates for Performance | `hd.py` bake stage + `uv1` unwrap + KTX2; plate renderer | No | 24 / 34 / 52 (+ 6–15 h of gate time) |
| G6 | Hero figure live glTF with LOD0/1 and KTX2 | New `--export-gltf` in `bake_master.py` (REUSED estimate) | No | 12 / 20 / 36 |
| G7 | **Horse: mesh, rig, gaits, saddle socket, rider** | Lyndon Daniels CC0 horse (14,986 tris, MEASURED and REUSED) decimated to ≤ 5k; Rigify quadruped; hand-keyed walk, trot and canter; rider posting cycle | **Yes.** No CC0 riding or rider clips exist. Quaternius Animated Animals (CC0) is still quota-blocked (REUSED). The Lyndon texture's photo source is unstated, so ask the author before shipping. | 30 / 45 / 70 |
| G8 | Cloth and secondary motion (surcoat, cape, mane, tail, banners) | Spring-bone chains + capsule colliders | No | 8 / 12 / 20 |
| G9 | Named-people figures (Lord Delmont, Ser Aldric McCray), plus Stevenson locs if Nat appears | One MPFB master per person + glTF export; locs generator (REUSED 16–24 h) | No, but **canon-gated**: Stevenson figures wait for the locs generator | 10 / 16 / 30 (excluding locs) |
| G10 | Sky, IBL and aerial perspective | `Sky`/`SkyMesh` + Poly Haven CC0 HDRIs per set (≈ 2–4 MB each at 1K–2K); custom height fog | No (HDRIs not yet downloaded) | 6 / 10 / 16 |
| G11 | Post and grade: LUTs per set, the tier post stacks, B's TSL path | `LUTPass` / `Lut3DNode`; LUTs authored against Boards A and B | No | 10 / 16 / 28 (+30–50 if B) |
| G12 | Capture harness: fixed stations, tier forcing, fps traces, mask-diff LOD check, labelling | Extend the existing Playwright capture scripts (`scripts/delmont-shots.mjs` pattern) | No | 10 / 14 / 22 |
| | **Total (without B)** | | | **≈ 186 / 282 / 454** |

- Adding B costs +30–50 h. Part of G1, G2, G6 and G9 overlaps #25's Stage 1 and the asset-first lane, so the net new work for lane #26 is ≈ 150 / 210 / 320 h (ESTIMATE).
- **Gate time:** ≈ 10–25 h of exclusive heavy-gate time for bakes, plates and captures, on the contended single gate (ESTIMATE).
- **Disk:** about 11 GB free (`df`, 13 Gi available, MEASURED). Masters and bakes stay in Merlin and scratch, never in git. Clean up after every batch.

### 4.3 Low-cost acquisitions (≤ $25 total; research only, nothing bought)

| Item | Price | Licence, and live WebGL + TV | What it would close | Verdict |
|---|---|---|---|---|
| Quaternius **UAL2 Source** | $14.99 minimum (Standard is pay-what-you-want with 42 clips; VERIFIED today on the itch page) | **CC0** ("Free to use in personal, educational and commercial projects", labelled CC0): live WebGL and TV both fine | Ambient idles and locomotion variety (carry, lantern, farming). **No riding clip**, so it does not touch G7. The free Standard tier may already cover the benchmark. | Optional. Saves 0–4 h here. **Not needed for the benchmark.** |
| Amir Low Poly Horses PLUS | $4.99 (REUSED) | "Personal and commercial projects"; **web, TV and AI are not addressed**, so live WebGL is **not verified** | A stand-in stylised horse; below the cinematic target in style and fidelity | **Fails verification.** Don't buy without the author's written confirmation, and even then it doesn't reach Board C. |
| FeralMotion Realistic Horse (Fab) | $6.99 (REUSED) | Fab Standard: **baked only**; refused by the `model3d` gate (FACT) | Plates (D) and distant impostors only | **Fails live WebGL.** Not recommended. |

**Honest conclusion: no purchase of $25 or less closes a top gap (G1, G4, G7) with a licence that allows live WebGL and TV.** Those gaps are labour on our own masters plus CC0 scans. **Recommendation: spend $0.**

---

## 5. Acceptance protocol

The two gates are **independent**. Passing the engineering gate is a precondition for showing captures. **It never makes anything final.** Only Nicholas's signature on the artistic checklist does, per version.

### 5.1 Engineering gate (automated; Claude may report a pass)

1. **Tests:** `npm test` passes in full, through `scripts/heavy.sh`, plus new targeted tests:
   - every scene id and field ⊆ the atlas payload at the same `now` (#25's subset rule);
   - **named-minor exclusion**, by name, for Elswyth Delmont, Lyanne Delmont, Zen McCray, Korben McCray and Kamilla Stevenson, placed at the gate in a fixture: absent from `nearby`, from the DOM and from captions;
   - hidden heirs, Rowan, account holders and other players' journeys absent;
   - Stevenson actors never bound to a generic master;
   - progress parity with the atlas within 0.5 %; a stopped clock means no movement;
   - every GLB passes the `model3d` gate, with approval records written only by authorised reviewers, never by tooling.
2. **fps per tier**, measured on this Mac with tier forcing, over a fixed 60 s path. Report median, p95 and p99 frame time, and the % of frames over budget. The pass is p95 ≤ the tier's frame budget on its *own* device class.
   - Only High and Standard can be truly judged on the M1.
   - Cinematic on the M1 is reported "not representative".
   - Mobile and Performance need a **real-phone trace** (blocker: a device run by Nicholas).
3. **Size budgets:** per-tier download (gzip and brotli), texture memory (`renderer.info` + KTX2 sizes), draw calls and triangles from `renderer.info`, all inside §2.6. Atlas returns to its prior fps after leaving the view.
4. **Privacy and safety:** no free text, no voice, no other players. Closing the view changes no state (Right of Absence).
5. **Licences:** every shipped file has a manifest entry; no TurboSquid, Fab, Unity or CODEMA content in any live path. Plates and impostors from baked-only sources are not used either: the benchmark uses only CC0, MIT and our own work.

### 5.2 Artistic gate (Nicholas decides; Merlin and Rowan advise)

**Fixed capture set.** Every capture carries a burned-in **"PROVISIONAL — not accepted"** label, plus fixture id, commit, tier, light set, hour, condition and progress.

| Station | Camera | What it judges |
|---|---|---|
| **S1 Gate threshold** | Eye height 1.7 m inside the gate passage, looking out along the road; the party in the arch | Hero materials (stone, oak, iron), light spill through the arch, exposure across a dark-to-bright transition |
| **S2 Wall-walk establishing** | High, from the curtain wall, ≈ 12 m up, framing road, fields and the city silhouette | Composition, aerial perspective, vegetation distribution, LOD and impostor transitions, skyline |
| **S3 Chase on the road** | Third-person chase, 4 m behind and 1.8 m above the party, mid-corridor | Gait and foot contact, road surface, hedgerow shadows, the playable view as players see it |
| **S4 Hedge-line profile** | Side-on tracking at 8 m, perpendicular to the road | Gait read (stride and cadence vs speed), cloth and mane secondary motion, silhouette against the sky |
| **S5 City edge looking back** | From the outskirts toward Castle Delmont | Castle silhouette against the sky, distance haze, the outskirts props |
| **S6 Hero three-quarter** | 2.5 m from the party at chest height | Figure materials, face lighting (sky fill), armour and cloth, horse detail |

- **Stills:** 6 stations × 2 lights (golden = `evening` set; overcast = `fog`) × 5 tiers = **60**.
- **Motion clips (10 s):** S3 and S4 × foot and mounted × 2 lights, on Cinematic and Mobile = **16**, plus one rain clip at S3 on High.
- **Plate reference:** a Cycles plate of each station and light set as the quality ceiling (alternative D), shown beside the tiers.
- **Review sheet:** each still is presented as a strip with its reference board text, the Cycles plate reference, then Cinematic → Performance.

**Checklist (per station and light; Nicholas signs, Merlin and Rowan add notes):**
1. Light direction and colour match the board (golden: warm key, cool fill, long shadows; overcast: no hard shadows, compressed values).
2. Aerial perspective matches the board's percentages at 300 m (the harness prints the measured contrast).
3. Materials read correctly at the station's distance; no visible tiling in hero areas; wetness believable in overcast.
4. Silhouettes of the castle and city are distinct and stable; no visible LOD popping in the motion clips.
5. Gait matches ground speed (no sliding or skating); mounted gaits look like a real horse; cloth moves.
6. Scale: figures, doors and horse read at correct human scale against the gate.
7. Grade is consistent with the town views (`iso-town.js`) and the Westmark kit.
8. **Truth strip:** the on-screen progress and destination match the atlas; nothing invented is visible (no ambient crowd, no invented traveller).
9. **Canon:** no minor visible; Stevenson canon respected or the actor not drawn as a figure.
10. The per-tier degradation is acceptable: say for each tier whether it is *acceptable*, *acceptable with named fixes*, or *not acceptable*.

**Outcome per version:** Nicholas records "accepted", "accepted for tier X only" or "rejected with notes" in the mailbox. Until then every capture and asset stays **PROVISIONAL**. I never write that record.

**Logistics.**
- Captures are produced in **one batched heavy-gate run** per review round (`HEAVY_LABEL="benchmark-26 captures"`, ordinary priority).
- They are written to the session scratchpad, `…/scratchpad/benchmark26/`, never to the public repo.
- They are shared with Nicholas through the private mailbox or local paths only.

---

## 6. Owner decisions (2026-12-21) and Phase 2 status

**Decided by Nicholas, relayed by the coordinator:**
1. **Corridor:** the Castle Delmont gate road first. The location stays a parameter (`CORRIDORS` in `dev/benchmark/bench-core.js`; the Winderwell track is the alternative).
2. **WebGPU** for the Cinematic tier only, with capability detection and a WebGL2 fallback. #25 vendors `three.webgpu.js` and adds a building/environment category to the `model3d` gate with the §2.4 budgets.
3. **Natural walking on short journeys,** decoupled from the world clock, with no artificial waiting and the authoritative arrival unchanged. #25 adds a presentation-pace hint (§1.2).
4. **Real-device QA on Nicholas's iPhone** when available: `docs/cinematic-benchmark-iphone-qa.md`. It runs over a private LAN only; nothing is deployed.
5. **The 210 h estimate is challenged.** An acquisition-first investigation of the castle gate and walls and of the horse and rider is under way in another lane. §4.2 is revised when it reports, so G1 and G7 are **pending** until then.

**Phase 2, round 1, built on #25 (merged fdf6cf6):**
- The page is `/dev/benchmark/`, gated like #25's dev page.
- **Tiers:** High and Standard on WebGL2.
- **Scene content:** six named stations; corridor road, canonical ground and the server's light and weather; seeded hedges, trees and field strips; **castle and town massing proxies**; a **mannequin proxy**.
- **High-tier grade pass:** our own code (ACES, split-tone, saturation, vignette).
- **Not yet done** (waiting on #25 to vendor the addons): CSM, SMAA, GTAO and bloom.
- **Captures:** `scripts/benchmark-shots.mjs`, one gated batch.
- **Phone links:** `scripts/benchmark-serve.mjs`.
- **Tests:** `tests/benchmark-dev.test.js`.

**Round 2 (build 62019dc; one gated job containing the full `npm test` (829/829 passed) and the capture batch with vsync off):**
- **Fixed:** the High-tier navy cast (the grade's additive shadow lift) and the road-ribbon zig-zag (decor relief now fades over 1.5 terrain cells plus 3 m from the road, and the ribbon has a polygon offset).
- **The round-1 "9.5 fps" stamp was a one-off warm-up stall, not steady-state speed.** The first frame after load takes 840–1,280 ms on High and 240–260 ms on Standard (shader linking on first draw on ANGLE/Metal, texture uploads and render-target allocation; `renderer.compile` alone takes about 9 ms). The overlay averaged it into its first 30-frame window.
  - The overlay now resets on every station change.
  - The entry hitch is real user experience and is still open: precompile asynchronously, upload textures progressively, and show a loading veil until the first frame is drawn.
- **Fly-through with vsync off** (headless; this indicates headroom only and is not a device fps):

  | Tier | Light | Mean fps | Median / p95 frame time |
  |---|---|---|---|
  | High | golden | ≈ 199 | 4.9 / 6.9 ms |
  | High | overcast | ≈ 191 | 4.9 / 9.4 ms |
  | Standard | golden | ≈ 508 | 2.4 / 3.4 ms |
  | Standard | overcast | ≈ 439 | 2.6 / 4.1 ms |

  The scene is proxy massing, so these numbers say little about the final cinematic load.
- **Owner direction 2026-12-21:** model no new castle or building geometry until the asset comparison has been made. The proxies stay as they are.
