# Acquisition-first review: castle gate and curtain, horse with rider (2026-12-21)

**Status: research only.** Nothing was bought, no account was created, and nothing was approved or integrated. Every downloaded candidate sits in `~/Movies/Merlin Studios/Inbox/acquisition-2026-12-20/` as **pending visual approval** (Rowan and Merlin). Claude never approves art.

**What this answers.** Nicholas asked whether acquiring assets could cut the cinematic benchmark's **≈ 210 h** net estimate (`docs/cinematic-benchmark.md` §4.2, branch `benchmark-26` at c8bfc9a). This review covers the two gaps where acquisition might help most:

- **G1:** castle gate, curtain and drum towers as a cinematic master (30 / 45 / 70 h);
- **G7:** horse mesh, rig, gaits, saddle socket and rider (30 / 45 / 70 h).

**Labels.**
- **MEASURED:** I counted or read it myself this session, from a downloaded file or a public API.
- **QUOTED:** licence text copied from the source page.
- **ESTIMATE:** my judgement.
- Hours saved are always ESTIMATE, low / base / high, against the benchmark's G1 or G7 base.

---

## 0. Answer in one paragraph

**On these two gaps, acquisition saves about 8.5 / 17 / 29 h at no cost and without accounts (Path 1). It does not move the 210 h estimate much.**

- No free asset with a web-and-TV licence reaches Board C (cinematic close-up) for a stone gatehouse.
- No free asset with a web-and-TV licence provides a horse with rider clips.
- I searched the Sketchfab public API, Fab's public search, OpenGameArt, Poly Haven's API and the web.
- The best single find is Poly Haven's **Large Castle Door**: CC0, 12,640 tris MEASURED, separate left and right leaves, 2K/4K PBR textures. It replaces the "gate leaves with strap iron" part of G1.
- Two more things are worth adding, both as recommendations only:
  - **One free Sketchfab account.** This is Nicholas's decision; the brief forbids sign-ups. It unlocks CC0 Irish heritage scans of castle gates for detail baking, plus several CC-BY horses. Path 2 adds about +3 / 7 / 14 h.
  - **No purchase for the live game.** Every horse-with-rider pack (3D Bear, MalberS, AnimalDev) and every castle kit is Fab Standard or Unreal-only. They can be used as baked imagery only, so they don't remove live-game work.

**Scope cuts save more than any acquisition.** §5 lists them: fewer gaits, a procedural rider, a single gatehouse module and plates for close-ups. They total about 20–35 h (ESTIMATE).

---

## 1. Licence rules applied (QUOTED)

| Licence | Live browser/WebGL delivery | TV/broadcast reuse | Text relied on |
|---|---|---|---|
| **CC0 1.0** (Poly Haven, Quaternius pack pages, OGA CC0, Sketchfab CC0) | Yes | Yes | CC0 §2: the waiver covers use "in any medium … and (iv) for any purpose whatsoever, including without limitation commercial, advertising or promotional purposes". Poly Haven (polyhaven.com/license): "Our assets are all licensed as CC0 … You can use our assets for any purpose, including commercial work. You do not need to give credit". |
| **CC-BY 4.0** (Sketchfab "CC Attribution") | Yes, with attribution | Yes, with attribution | CC BY 4.0 §2(a)(4): "The Licensor authorizes You to exercise the Licensed Rights in all media and formats whether now known or hereafter created". **Attribution plan:** a credits line in the in-game credits page, in the asset manifest's `attribution` field, and in TV end credits. |
| **CC-BY 3.0** (OGA) | Yes, with attribution | Yes, with attribution | CC BY 3.0 §3: "The above rights may be exercised in all media and formats whether now known or hereafter devised." |
| **Quaternius Asset License (QAL) v1.0** (8/28/2026, quaternius.com/license) | Yes, inside a Product | Yes, inside a Product | "Incorporate the Assets … into a Product; Publish, distribute, sell … that Product"; "You may not … redistribute the Assets … as a standalone asset". This applies only if a pack page says QAL. Every pack cited here says CC0 on its own page. |
| **Fab Standard License** | **No.** It isn't explicitly granted, so these items are **baked imagery only**. | Rendered linear media only | As established in review #20 §8. |
| **TurboSquid Standard** | **No**, unless Unity, Unreal or Lumberyard; II.7(b). **Baked imagery only.** | Rendered media only | As established in review #20. |
| **CC BY-NC, CC BY-ND, "Free Standard" (Sketchfab)** | Rejected | Rejected | The NC and ND terms rule these out. |

**Rigify** ships with Blender (MEASURED: `/Applications/Blender.app/Contents/Resources/5.3/scripts/addons_core/rigify/metarigs/Animals/horse.py`; SPDX header `GPL-2.0-or-later`).
- The metarig is a tool. The rig we generate and the animation we key are our own work.
- We export only bones and actions to glTF, never Rigify's `rig_ui.py` script, so GPL doesn't reach the shipped asset (ESTIMATE of legal effect; this is the same position as MPFB2 in `sources.json`).

**Real landmarks.** Several scans show real, named sites (Menlo Castle, Roscommon Castle, Pembroke, the Tower of London).
- Use them only as **detail sources** (sculpted stone, worn jambs baked into trim normals). Never use a scan as a recognisable building.
- The CC licence covers the scanner's copyright, not any site-owner's image policy. That needs a check before any TV use (ESTIMATE of risk: low for detail trims, higher for whole buildings).

---

## 2. Investigation A: castle gate, curtain walls and towers

### 2.1 What we already hold (reused)

- **`tools/blender/hd.py`** has `wall_run()` (plinth, string course, wall walk, merlons, an arched gateway with nine voussoirs, oak leaves and three iron straps) and `drum_tower()` (a 28-sided drum, corbelled ring, parapet, a conical roof slated slate by slate) (MEASURED, read).
  - These are built from sprite-grade boxes. At 2:1 iso, 1–2 px per 5 cm, they read well. At ≤ 10 m they won't.
  - They are the right **recipes**, but the geometry has to be rebuilt as a master: real voussoir wedges, ashlar coursing, a portcullis groove, murder holes, battered plinth stones, and arrow loops with splays.
- **Westmark kit approval** is "not close-up … no claim of cinematic parity" (REUSED). Do not replicate it as the master.
- **Poly Haven CC0 textures** already in the plan, with exact slugs MEASURED from the API:
  - stone: `castle_wall_slates`, `castle_wall_varriation`, `defense_wall`, `defense_wall_02`, `medieval_blocks_02/03/05/06`, `medieval_wall_02`, `mossy_stone_wall`, `old_stone_wall`, `old_stone_wall_02`, `rustic_stone_wall_02`;
  - wood: `medieval_wood`, `oak_wood_planks`, `rough_pine_door`;
  - iron: `rusty_metal_02`, `metal_grate_rusty`;
  - ground: `cobblestone_floor_0x`, `mossy_cobblestone`;
  - all 8K maximum (MEASURED).
- **TurboSquid Town House:** timber-framed and baked-only, so it doesn't apply to a stone gatehouse. **CODEMA:** excluded until its licence is verified.

### 2.2 Candidates

| # | Candidate | Licence (QUOTED/verified) | Web | TV | Evidence | Fit for Board C | Hours saved vs G1 (L/B/H, ESTIMATE) | Status |
|---|---|---|---|---|---|---|---|---|
| A1 | **Poly Haven "Large Castle Door"** (polyhaven.com/a/large_castle_door, author Tina) | CC0 (Poly Haven licence, above) | ✅ | ✅ | MEASURED from the downloaded 2K glTF: **12,640 tris**, 3 nodes (`frame`, `right`, `left`) so the leaves can swing; 1 material; diffuse, normal (GL) and ARM at 2K; 4K and 8K available. Size 2.01 × 0.34 × 2.96 m (API). Tagged "fort, castle, gate, fortified gate". | **Yes for the leaves and frame** at ≤ 10 m. It is 2.96 m high, so for a 4.2 m gate arch either scale it ≈ 1.35× (texel drops to ≈ 70 %) or use it as the wicket door inside a larger leaf. | 3 / 5 / 8 (replaces modelling and texturing gate leaves with strap iron and their hinges) | **Downloaded**, 10.9 MB, with provenance.json. Pending visual approval. |
| A2 | Poly Haven `gate_latch_01` | CC0 | ✅ | ✅ | 5,480 polys, 0.21 m (API) | Close-up prop for the wicket | 0 / 0.5 / 1 | Listed, not downloaded |
| A3 | **CC0 heritage scans on Sketchfab:** "Entrance Gates to Menlo Castle" (galway3d, 1,322,564 faces), "Carving – Gate Jamb – Roscommon Castle" (roscommon3d, 549,151), "Renvylle Castle" (galway3d, 362,673), "Castillo de Montroi" (riberana, 560,370) | Sketchfab API `license.label` = "CC0 Public Domain", "Commercial use is allowed" (MEASURED via api.sketchfab.com/v3) | ✅ | ✅ | Face counts from the API. Photogrammetry of real Irish and Spanish castle stonework. | **Detail source** only: bake worn jambs, chamfers and voussoir surface into tiling trim normals or height for our own gatehouse. Not a usable building: 0.3–1.3 M faces, real landmarks. | 2 / 4 / 8 (stone detail that reads at ≤ 2 m without hand sculpting) | **Blocked:** downloading needs a Sketchfab login (free account, so it's Nicholas's decision). |
| A4 | CC-BY scans on Sketchfab: "Medieval Postern Gate (Tower of London)" (nate_sid, 578,526), "Wood Door Old 3D Scan" (zdenkoroman, 60,907 and 28,411), "Pembroke Castle" (333DDD-oficial, 1,422,109) | "CC Attribution", CC BY 4.0 (API) | ✅ with credit | ✅ with credit | API metadata | Detail source, as A3. Prefer A3, which needs no attribution. | 0 / 1 / 2 on top of A3 | Same blocker. Needs an attribution entry. |
| A5 | **Avramania "Castle & Siege" free edition**: Curtain Gate (5,744 tris), Portcullis (870, **1 animation**), Gate Doors (1,464, 1 anim), Round Tower Base/Mid/Roof/Door | Model page: "Licence: CC0. Use it in anything, including games you sell. No credit needed." (QUOTED); API "CC0 Public Domain" | ✅ | ✅ | API face counts. "Flat shaded … same 256 × 256 palette texture". | **No.** Stylised and low-poly. Useful for **blocking out proportions** and the portcullis lift rig and timing; also usable as a far LOD silhouette check. | 1 / 2 / 3 | Listed. Free on itch (avramania.itch.io/free-collection); not downloaded. |
| A6 | Kenney Castle Kit | CC0 (verified in review #20) | ✅ | ✅ | Review #20 | No: stylised | 0 / 0.5 / 1 (blockout only) | Listed |
| A7 | **building_tools** (github.com/ranjian0/building_tools) | MIT (MEASURED via the GitHub API; v1.0.13, pushed 2026-09-24) | n/a (a tool) | n/a | 1,562 stars | Generates floors, openings and arches. It isn't castle-specific; it may speed up arrow loops and doorways. | 0 / 1 / 3 | Listed. An optional `hd.py` dependency; would need pinning in `sources.json`. |
| A8 | Fab, $0, **CC-BY**: "Medieval Castle Tower 4" (Ag72, glb/blend, 164 MB), "Free Fantasy Castle Towers" (LapaModels), "Castle Portcullis" (MOJackal, obj), Eilan Donan, Pembroke, Mirwart | Fab listing licence "CC-BY" (MEASURED from Fab search JSON) | ✅ with credit | ✅ with credit | Listing metadata only; no quality evidence | Unknown; most are drone photogrammetry, soft at ≤ 10 m (ESTIMATE) | 0 / 1 / 3 | **Blocked:** needs an Epic account. |
| A9 | Fab, $0, **Fab Standard**: "Monzie castle gate house" (94 MB fbx), "Tower and Castle Walls" (Lucas Leme Presoto) | Fab Standard | ❌ (baked only) | Rendered only | Listing metadata | Plates only | 0 for the live game | Rejected for live; account needed |
| A10 | Paid, recommendation only: 3D Tudor "Medieval Castle Keep – 65-Piece" $39.99; Vampawn "Medieval Modular Wall Pack" $49.99 (★4.18, 55 ratings, glb/blend); Barrel Bark "Medieval Gatehouse Environment" $49.99 (Unreal only); Hivemind "Castle Forge" $89.99 (Unreal only) | Fab Standard | ❌ (baked only) | Rendered only | Public listing pages | Plates and TV stills only | 0 for live; 5–15 h for plates only (ESTIMATE) | **Not recommended** |
| A11 | Cheap Fab gatehouses ($2.99–$4.99, several sellers, glb, "0–1" poly bucket in the listing) | Fab Standard | ❌ | — | Listing metadata | Unknown quality; prices this low with uniform glb exports can indicate AI-generated content (unverified) | 0 | Rejected |

### 2.3 Free procedural baseline (our own)

**`hd.py --export-master gatehouse`** (the plan from review #20 §1.4, REUSED):

- Massing from the existing `wall_run(gate=True)` and `drum_tower()` parameters, so the master matches the approved silhouette and the kit's proportions.
- New geometry functions (ESTIMATE ≈ 70 % of G1):
  - `voussoir_arch()`: true wedge stones with a keystone, chamfer and joint gaps, 1.5–3k tris per arch;
  - `ashlar_course()`: stones as instanced bevelled blocks with per-stone jitter, via Geometry Nodes or Python, used on the jambs and plinth; plain coursed rubble elsewhere through the Poly Haven `castle_wall_slates` / `defense_wall` displacement baked to normal;
  - `portcullis()`: an oak-and-iron grid, 1.2–2k tris, with a groove cut in the jambs (a boolean, then cleanup);
  - `murder_holes()`, `arrow_loop(splay)`, `machicolation()`;
  - curtain module: a 20 m run at 8–15k tris (the benchmark target);
  - drum tower: 28→48 segments, with a coursed ring texture.
- Gate leaves: **A1** (Poly Haven door), scaled, or with A1 as the wicket.
- LOD1 and the bake: the `--lod 1` path from review #20 (decimate plus Cycles selected-to-active, 2K).
- Detail: Poly Haven scans now. **A3** scan-baked trims later, if Nicholas approves an account.

---

## 3. Investigation B: horse with rider, gaits, retargetable to MPFB/UAL1

### 3.1 What we already hold (reused)

- **Lyndon Daniels "Realtime Rancher's" horse** (OGA, CC0): **14,986 tris**, 7,524 verts, UVs, 2048² diffuse, normal and AO, plus a hair card (MEASURED in #20). The texture is photo-derived from an unstated source, so ask the author before shipping it (REUSED).
- **Quaternius Farm Animals horse** (CC0): **690 tris, no UVs** (MEASURED in #20). A far-LOD stand-in only.
- **UAL1** (CC0, 43 clips local): `Sitting_Idle_Loop` and `Driving_Loop` are the closest rider bases. **UAL1 and UAL2 have no riding clip** (REUSED, verified earlier).
- **MPFB2 rig** (game_engine / default skeleton) is already the retarget target for UAL1 in `tools/blender/character`.

### 3.2 Candidates

| # | Candidate | Licence (QUOTED/verified) | Web | TV | Evidence | Fit | Hours saved vs G7 (L/B/H, ESTIMATE) | Status |
|---|---|---|---|---|---|---|---|---|
| B1 | **ChadM "Rigged Horse"**, Lyndon's mesh with an armature (opengameart.org/content/rigged-horse) | OGA: "License(s): CC0"; submitter: "The license is same as Lyndon's" (QUOTED) | ✅ | ✅ | 20,194,164 bytes downloaded. The author says the rig is "ready to be animated" (**no actions**). Bone count and weights: §3.4 audit. | The same mesh as the benchmark plan, already skinned. The rig is a 2012 hobby armature, so for the gaits a Rigify rig is still better (ESTIMATE). | 1 / 2 / 4 (skin weights to transfer or use as a starting point) | **Downloaded**, with provenance.json |
| B2 | **Rigify Horse metarig**, bundled with Blender 5.3 | Tool, GPL-2.0-or-later (MEASURED header); output is ours | ✅ | ✅ | `metarigs/Animals/horse.py` present (MEASURED) | The control rig for hand-keying gaits, with IK legs and spine. **Already assumed** by the benchmark. | 0 (already in the baseline) | Bundled |
| B3 | waylow **"Alex" horse rig** (opengameart.org/content/blender-horse-rig-alex) | OGA: "License(s): CC-BY 3.0"; author: "any of my rigs are free to use for whatever you feel like (commercial or non-commericial) you can credit me if you feel like it, but it's not necessary" (QUOTED) | ✅ with credit | ✅ with credit | 204,111 bytes downloaded; Blender 2.5 file | A reference for the control layout (hoof roll, fetlock). Probably needs conversion for 5.3. | 0 / 1 / 2 | **Downloaded**, credit planned |
| B4 | **Quaternius Ultimate Animated Animal Pack** (horse with "Gallops, Walk, Jump …") | Pack page: "License CC0" (QUOTED from the saved page) | ✅ | ✅ | Page text: "12 different animals, each with more than 12 unique animations" | Low-poly and stylised. Gait **timing and foot-fall reference**, and a far LOD. Retargeting onto a realistic horse is poor because the proportions differ (ESTIMATE). | 1 / 3 / 5 | **Blocked:** the Google Drive download returned "Quota exceeded" (REUSED). Retry another day. |
| B5 | Sketchfab, **CC-BY 4.0**: "Horse Rigged (Game Ready)" (abhayexe, **2,914 faces**, 1 anim, 445 likes); "Horse" (MAXDESIGN, 14,646 faces, 1 anim); "Low Poly Horse" (Ravenlilli, 4,236, 2 anims); "Toon Horse with Saddle (Rigged, Animated)" (flairetic, 4,052, 4 anims) | API `license.label` "CC Attribution", "Commercial use is allowed" (MEASURED) | ✅ with credit | ✅ with credit | API metadata; animation names not exposed | abhayexe fits the `mount` ≤ 5k budget as-is and could serve as LOD1 or a placeholder. Fidelity is unknown until seen. Toon is the wrong style. | 1 / 3 / 6 (abhayexe as LOD1 or placeholder, if it passes visual review) | **Blocked:** Sketchfab login. Needs attribution. |
| B6 | Sketchfab "Title Midnight – Rigged & Animated Western Horse" (Hoodbooger420, 77,037 faces, **13 anims**: trot 320 cm/s, gallop 671 cm/s, harness walk/trot, turns, rear …) | CC BY 4.0 on its face, **but** tagged "AI", uploaded 2026-12-18, and the description says "The original mesh is CC BY, so the whole package has to stay CC BY" without naming the original | ⚠️ | ⚠️ | API metadata, QUOTED description | It would cover gaits, but **provenance is unclear** (an unnamed upstream, possibly AI-generated). Western saddle. | 0 until the upstream is identified | **Rejected for now**, under the rule "never infer rights; reject unclear terms". |
| B7 | WildMesh "Realistic Animated Donkey" (CC-BY, 19,399 faces, **117 anims**) | CC BY 4.0 (API); description: "contains known rigging problems" | ✅ with credit | ✅ with credit | API | It's a donkey, and the rig is flagged as faulty. Gait reference only. WildMesh's horse is **CC BY-NC**, so rejected. | 0 / 0.5 / 1 | Listed |
| B8 | creatureanimator "Horse Walk / Horse Trot / Horse Run Cycle" (≈ 20k faces) | **CC BY-ND**, so rejected | ❌ | ❌ | API | — | 0 | Rejected (ND) |
| B9 | Truebones free animal mocap (Gumroad) | No licence text found. The free codes reportedly ended in Dec 2025, and a Gumroad email is needed. | ? | ? | Web search only | — | 0 | Rejected (unclear terms; needs an account) |
| B10 | Equine mocap research sets (Vienna Horse Data Collection, PFERD) | No licence found; the site timed out | ? | ? | Web search | Research data, not for redistribution (ESTIMATE) | 0 | Rejected (unclear) |
| B11 | Bandai Namco Research Motion dataset | CC BY-NC (as recalled in a forum post; not verified) and no riding clips | ❌ | ❌ | Web search | — | 0 | Rejected |
| B12 | Paid, recommendation only: 3D Bear "Knight Horse" $64.99 (8,480 polys in the listing; 44 rider clips per review #20), "Horse Champion Jumper with rider animations" $64.99, "The Viking Horse … with Rider Animations" $69.99; MalberS "Horse Animset" $74.99 (★4.84, 131 ratings; Unreal, Unity and Max); AnimalDev "Classic Horse" $39.99 | Fab Standard | ❌ (baked only) | Rendered only | Public listing pages | The only rider-and-horse clip sets found. Usable for **plates, trailers and TV** only. | 0 for the live game; 10 / 15 / 25 h for TV and plates only (ESTIMATE) | **Not recommended for the live game.** Recommendation only: if TV work starts before our own horse exists, 3D Bear Knight Horse (the most medieval). Or ask 3D Bear for written browser/WebGL permission before any purchase. |
| B13 | Superhive "Horse Skeleton Rigged for Blender Animated Set" | "Royalty Free" per a search snippet; page blocked (403) | ? | ? | Snippet only | A skeleton, not a horse | 0 | Unverified |

**No free rider-on-horse clip under CC0 or CC-BY was found** (Sketchfab API "horse rider" results are statues, drone-show and frog-rider models; OGA has only 2D LPC sprites). The rider has to be our own work.

### 3.3 Free procedural and our-own baseline (rider)

The plan: a rider built from UAL1 sitting clips plus IK, retargeted on MPFB (ESTIMATE where marked).

1. **Saddle socket.** Put a `saddle` bone on the horse rig (Rigify `spine` chain) with a fixed offset. Parent the rider's MPFB `root` to it at runtime. In three r187 this is plain object parenting, with no new dependency.
2. **Base pose.** Take UAL1 `Sitting_Idle_Loop`, retargeted to MPFB as for the other UAL1 clips, and widen the hips 18–25° with a single pose-layer offset clip (`Ride_Seat_Offset`, ESTIMATE 1–2 h).
3. **Gait coupling, procedural rather than hand-keyed.**
   - The rider's pelvis follows the saddle bone's vertical and pitch motion with a damped spring (lag 60–90 ms).
   - Posting at the trot is a sine of the trot phase, with a 2-beat rise of 6–8 cm.
   - Canter is a seated rock: pelvis pitch follows the horse's back.
   - Gallop is a two-point seat: a fixed pose offset plus spring.
   - All of this runs in the client's animation update and uses the horse clip's normalised phase. It replaces the benchmark's "hand-keyed posting cycle" (ESTIMATE: saves 3 / 5 / 8 h; the visual ceiling is slightly lower than mocap, so the artistic gate must judge it).
4. **Hands and feet.** Two-bone IK: hands to the rein targets on the bridle, feet to the stirrup bones. This is the same solver #25 needs for foot IK, so there is nothing extra.
5. **Horse gaits.** Rigify Horse on the Lyndon mesh, with weights started from **B1**. Hand-key walk, trot and canter from the published foot-fall orders:
   - walk: 4-beat, lateral sequence;
   - trot: 2-beat diagonal;
   - canter: 3-beat;
   - gallop: 4-beat with suspension.
   - Timing comes from B4 when it downloads, and from equine-locomotion references (text only).
   - Add gallop only if the benchmark keeps it. The benchmark speeds list walk, trot and canter only (§2.5).

### 3.4 Blender audit (through the heavy gate, ordinary priority)

MEASURED on 2026-12-21. The read-only audit ran through the heavy gate (`acquire20: castle/horse candidate audit (no bake probe, brief)`, rc 0, Blender 5.3.1) with scripts disabled.

| File | Tris | Rig | Actions | Materials and texture | Notes |
|---|---|---|---|---|---|
| `riggedHorse.blend` (B1, ChadM / Lyndon) | **14,986**: body `Plane` 7,390 (armature-skinned), two mane/tail curve meshes 3,920 + 1,756, eyes 2 × 960 | `Armature`, **19 bones** | **none** | 3 materials (Diffuse and Principled). **The packed 2048² body, AO, normal and hair maps are not wired to the mesh materials** (texel density reads as none), so they must be rewired. Three body reference images are missing (`HorseBod.PNG`, `horseHeadFront/Side.png`); these are modelling references, not maps. | 19 bones is too coarse for gaits (no fetlock or hoof roll measured). **This confirms Rigify Horse as the rig.** B1's value falls to its mesh and the 2K maps: saves **0.5 / 1 / 2 h** (down from 1 / 2 / 4). |
| `alex.2.5.2.blend` (B3, waylow) | 22,988 (subdivided legs, head, body, tail, neck) | `Alex_Rig`, **95 bones**, with control widgets (knee, hoof, elbow, pelvis, torso) | 1 (`Action`) | Flat white and black materials, **no UVs**; reference drawing missing | A full animator's control rig. Use it as a **reference for the control layout** (hoof and knee controls), not as a mesh. The 0 / 1 / 2 h estimate stands. |
| `large_castle_door_2k.gltf` (A1, Poly Haven) | **12,640** = right leaf 6,321 + left leaf 5,439 + frame 880 | none | none | 1 Principled material: 2048² diffuse, ARM (metal and rough) and GL normal, all wired | **Texel density 480 px/m on the leaves and 424 px/m on the frame at 2K**, just under the benchmark's hero target of ≥ 512 px/m. **The 4K maps (≈ 960 px/m) meet it.** Use 4K for Cinematic/High and 2K for Standard. |

---

## 4. Ranking (net hours saved per gap, ESTIMATE; all $0)

| Rank | Option | Gap | Saved L/B/H | Blocker | Confidence |
|---|---|---|---|---|---|
| 1 | **A1** Poly Haven Large Castle Door as the gate leaves and wicket | G1 | 3 / 5 / 8 | None (downloaded) | High: geometry MEASURED, CC0 |
| 2 | **Procedural rider coupling** (§3.3 step 3) instead of a hand-keyed posting cycle | G7 | 3 / 5 / 8 | None (own work) | Medium: depends on the artistic gate |
| 3 | **A3** CC0 heritage scans as bake sources for stone detail | G1 | 2 / 4 / 8 | A free Sketchfab account (Nicholas) | Medium |
| 4 | **B5** abhayexe CC-BY horse (2,914 faces) as LOD1 or placeholder | G7 | 1 / 3 / 6 | Sketchfab account + attribution; visual approval | Low: unseen |
| 5 | **B4** Quaternius animated horse for gait timing and far LOD | G7 | 1 / 3 / 5 | Drive quota (retry) | Medium |
| 6 | **B1** ChadM mesh and 2K maps (rig too coarse: 19 bones, MEASURED) | G7 | 0.5 / 1 / 2 | None (downloaded) | Medium: see the audit |
| 7 | **A5** Avramania portcullis and curtain gate for blockout and lift timing | G1 | 1 / 2 / 3 | itch download (no account required for free items; not tried) | High |
| 8 | **A7** building_tools for openings | G1 | 0 / 1 / 3 | Pin in `sources.json` | Low |
| 9 | **B3** waylow Alex rig reference | G7 | 0 / 1 / 2 | None (downloaded) | Low |
| — | All Fab Standard and TurboSquid packs | — | 0 for live | Baked only | High |

Ranks 1, 2, 5, 6, 7 and 9 need no account. Ranks 3, 4 and 8 depend on a decision (an account or a new dependency).

---

## 5. Proposed paths

### Path 1: $0, no accounts (recommended now)

**What it uses.** A1, A2, A5 (blockout), B1, B2, B4 (when the quota clears), and the procedural rider coupling. Everything else is the benchmark's G1/G7 plan.

**Saved (ESTIMATE):**
- G1: 4 / 7.5 / 12 (A1, A2, A5)
- G7: 4.5 / 10 / 17 (B1, B3, procedural rider, B4 if it arrives; without B4: 3.5 / 7 / 12)
- **Total: ≈ 8.5 / 17 / 29 h** (B1 revised down after the audit) (the sum of the rank 1, 2, 5, 6, 7 and 9 rows; no account needed)

**Remaining work after adoption (ESTIMATE):**
- **G1 ≈ 26 / 37 / 58 h:**
  - extend `hd.py` with `--export-master` and `--lod`;
  - `voussoir_arch`, `ashlar_course`, `portcullis` with its groove, murder holes, arrow loops and machicolation;
  - 20 m curtain module, 48-segment drum tower, Poly Haven material swap;
  - LOD1 bake;
  - captures for the artistic gate.
- **G7 ≈ 25.5 / 35 / 53 h:**
  - Rigify horse on the Lyndon mesh, decimated to ≤ 5k;
  - re-weighting;
  - hand-keyed walk, trot and canter (gallop optional);
  - saddle and bridle meshes with the saddle socket;
  - rider seat-offset clip and IK;
  - the procedural coupling code and its tests;
  - glTF export through the `model3d` `mount` and `hero` gates;
  - asking Lyndon Daniels about the texture source, or repainting it from Poly Haven hide/leather references (+3–6 h if the answer is no).

### Path 2: $0, plus one free Sketchfab account (Nicholas decides)

**What it adds to Path 1.** A3 CC0 scans (Menlo gate, Roscommon gate jamb, Renvyle) baked into stone trims, and B5 abhayexe as LOD1 or placeholder after visual approval.
- Extra saving: **+3 / 7 / 14 h**.
- **Total ≈ 11.5 / 24 / 43 h**.
- Each CC-BY item adds a credits entry (attribution plan, §1).
- The account itself costs nothing, but the standing brief forbids sign-ups, so this needs Nicholas.

### Path 3: TV and plates only, an optional purchase (recommendation only; nothing bought)

**What it adds.** One 3D Bear horse with rider clips (Knight Horse, $64.99), used **only** for Cycles plates (benchmark alternative D) and TV.

**Saving.** 0 h on the live game. About 10 / 15 / 25 h on TV and plate production, if those are scheduled before our own horse exists.

**Conditions.**
- **This does not shorten the 210 h live estimate.**
- Ask the seller in writing for browser/WebGL permission before buying. Only a yes would make it count toward G7.
- It is above the $5–10 preference.
- **Not recommended** unless TV work is imminent.

### Scope cuts that save more than any acquisition (ESTIMATE; Nicholas decides; not acquisitions)

1. **Gaits: walk, trot and canter only.** Gallop becomes a cut-away. Saves 4–6 h, and gallop is already outside the benchmark's speed table.
2. **Procedural rider** (§3.3) as the default, with hand-keyed or mocap riding only if the artistic gate rejects it. Its 3–8 h saving is already counted in Path 1.
3. **One gatehouse plus one curtain module plus one drum-tower module**, instanced along the 40 m forecourt. No unique towers. Saves 6–10 h.
4. **Plates (alternative D) at the two closest gate stations**, with the live mesh at LOD1 quality. Saves 8–15 h of close-up modelling, at the cost of camera freedom at those stations.

Together these save about 20–35 h (cut 2 overlaps Path 1). That is more than any acquisition does.

---

## 6. Downloads this task (all pending visual approval; none committed)

| Path under `acquisition-2026-12-20/` | Bytes | Licence |
|---|---|---|
| `opengameart/chadm-rigged-horse/riggedHorse.blend` | 20,194,164 | CC0 |
| `opengameart/waylow-horse-rig-alex/alex.2.5.2.blend` | 204,111 | CC-BY 3.0 |
| `polyhaven/large_castle_door/` (2K glTF, `.bin`, 3 × 2K JPG) | 11,539,413 | CC0 |

- Each folder has `provenance.json` (with sha256) and `LICENSE.txt`.
- The inbox now holds **108,363,384 bytes** in total, against a 300 MB cap (MEASURED).

## 7. Blockers

1. **Sketchfab login** (free account) is needed for A3, A4, B5 and B6. The **Epic/Fab account** is needed for the A8 CC-BY items. Both are Nicholas's decision; nothing was signed up.
2. **Quaternius Google Drive quota** still blocks B4 (REUSED). Retry later.
3. **Lyndon horse texture provenance:** the photo source is unstated. Ask the author, or repaint.
4. **Real-landmark scans:** before TV use, check the site-owner's image policy (Historic Royal Palaces for the Tower of London; Irish OPW/council sites for the Galway and Roscommon scans).
5. **Vienna Horse Data Collection:** the site timed out, so its licence is unverified.

## 8. Method

- **Sketchfab:** `api.sketchfab.com/v3/search` (public, no login) with `license=cc0|by`, `downloadable=true` and `animated=true`. Then `/v3/models/{uid}` for licence objects and descriptions.
- **Fab:** public `fab.com/i/listings/search`.
- **Poly Haven:** `api.polyhaven.com/assets`, `/info`, `/files`.
- **OpenGameArt:** pages fetched with curl.
- **GitHub API:** for building_tools.
- **CC legal code:** fetched from creativecommons.org.
- **Blender:** the audit is queued through `scripts/heavy.sh` (gate v2) at ordinary priority.
