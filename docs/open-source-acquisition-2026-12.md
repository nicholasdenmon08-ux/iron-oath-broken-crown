# Open-source acquisition review (acquire-20, 2026-12-20)

Status: **research, downloads to the Merlin inbox, metadata only in this repository.** Nothing was bought, no account
was created, no cloud job was started, nothing was deployed or pushed, and **no art was approved or integrated**. Art
approval belongs to Rowan and Merlin. Every downloaded candidate sits in
`~/Movies/Merlin Studios/Inbox/acquisition-2026-12-20/<source>/<asset>/` as *pending visual approval*, next to a
`provenance.json` (source page, author, licence and evidence, retrieval date, sha256) and a `LICENSE.txt`. The
manifest of those files is `coordination/acquisition-inbox-2026-12-20.json`. No image, model or texture is committed here.

This review builds on `docs/technology-acquisition-review.md` (TECH-ACQ-013), `docs/technology-audit.md`,
`docs/asset-first.md` (on the asset-first #9 branch), `docs/art-direction.md` and `docs/westmark-baked-kit.md`, and
does not repeat what they settled: MPFB2 + MakeHuman CC0 system assets + Quaternius UAL + Poly Haven are the
character stack, `building_tools` is the adopted building generator, and Three.js stays an offline baker only.

**Priority order (re-ranked by Nicholas, mailbox #14, relayed by the coordinator during this review):**
1. cinematic-quality, commercially reusable **master** models and materials (architecture first) that could also
   serve a possible animated TV series, with TV reuse mandatory;
2. one automated Blender LOD and texture-bake path from each master to the walkable close-up, the tactical and
   settlement views and the atlas and mobile sprites, extending `tools/blender/`, not a new pipeline;
3. whether better masters exist before the provisional Westmark kit is replicated to the other kingdoms;
4. then armour and clothing, **locs for House Stevenson** (hard requirement), horses, wagons and carts, and animal rigs.

Labels: **[verified]** = checked on the official page or in the downloaded file on 2026-12-20; **[measured]** =
measured from a downloaded file (OBJ parse, image headers or viewing; the Blender audit is pending, see §1.6); **[estimate]** = judgement.

---

## 1. Architecture masters and LOD pipeline

### 1.1 Finding: no free, provenance-clean, cinematic medieval building library exists

Every free building source was checked against the master bar (real geometry at close-up, scanned or physically
plausible PBR, clean provenance, CC0 or CC-BY with TV rights):

| Source | What it really is | Master-grade? |
|---|---|---|
| Quaternius Medieval Village MegaKit (CC0; free Standard = 176 of 300+ pieces, 100 MB on OGA, 153 MB on itch) [verified] | Stylised low-poly, flat-colour atlas textures, Unity/Unreal-style grid | **No.** Good modular *grid conventions*; wrong fidelity and style. Not downloaded (cap). |
| Kenney Castle Kit (CC0) [verified on itch: "License: CC0 1.0 Universal"] | Cartoon low-poly | **No** (and duplicates our Kenney placeholders) |
| KayKit packs (CC0, already in the prototypes) | Stylised low-poly | **No** |
| System G6 *Medieval Buildings Pack* / *Props Pack* (OGA, CC0) [downloaded, measured §1.6] | Hand-made game props, 52–600 tris, 256–1024 px diffuse only | **No** (mobile filler at most) |
| Stuffin3D / Sketchfab `noobozkurt` (CC0, e.g. *Medieval Watermill*, *Charrette médiévale*, 2K PBR) [verified] | Product pages state **"Créé avec des outils d'IA (Z-Image, TRELLIS.2)"**. TRELLIS.2 depends on NVIDIA nvdiffrast (non-commercial) per TECH-ACQ-013 #13 | **Reject**: AI provenance, licence-chain risk |
| CC0 heritage photogrammetry on Sketchfab (museums and councils) [verified via the Sketchfab API: licence label "CC0 Public Domain"] | Real buildings: *Galway City – Spanish Arch* (258k faces, galway3d), *Browne Doorway* (421k, galway3d), *Heiligenkreuzerhof* (915k, noe-3d.at, Vienna), Faroese sites *Velbastaður*/*Norðradalur* (1M, Savn = Faroe Islands National Museum), *Carving – Gate Jamb – Roscommon Castle* (549k) | **Hero/reference masters only**: cinematic and TV-safe, but single buildings, lighting baked into albedo, not modular, 0.25–1M faces. **Download needs a free Sketchfab login** (blocker: an account is an owner decision) |
| BlenderKit free plan ("Royalty Free" or CC0) [verified licence page] | Mixed user uploads, some high quality | Needs a (free) account and the add-on; per-asset provenance; only the CC0 subset would meet the TV bar. Owner decision |
| Quixel Megascans via Fab | Scans of cinematic quality | **Reject for now**: needs an Epic account and the current Fab licence terms were not verified for non-Unreal and broadcast use |
| Blender Studio open-movie production files | CC-BY, cinematic | **Reject**: production files sit behind a paid subscription |

**Conclusion.** The architecture master should stay *our own* Blender geometry — the `kit.py`/`hd.py` recipes, with
`building_tools` (MIT, adopted by TECH-ACQ-013) for new footprints — because it is the only route that is cinematic,
modular, regionally canonical and 100 % owned (TV-safe with no attribution). What we should **acquire** is the
*materials*: Poly Haven's CC0 photoscans, which are first-party, author-named, up to 8K, and already pinned by the
character bake. Heritage scans are worth fetching only as hero set-dressing and look references once someone signs in to Sketchfab.

### 1.2 Recommended master materials (all CC0, TV-safe, no attribution) [verified via api.polyhaven.com]

Sizes are the JPG sum of diffuse + OpenGL normal + roughness + displacement + AO + ARM per resolution.

| Use (kingdom) | Poly Haven asset | Physical size | 2K | 4K | Texel density at 4K |
|---|---|---|---|---|---|
| Thatch (Ashford, Dunmere, Westmark cottages) | `thatch_roof_angled` (Rob Tuytel, Dimitrios Savva) **[downloaded 2K, inspected]** | 5.4 × 5.4 m | 18.2 MB | 62.9 MB | 758 px/m |
| Reed thatch (Dunmere) | `reed_roof_04`, `riet_01` | — | 12.1 MB | 39.9 MB | — |
| Rubble / coursed stone (Westmark, Northreach) | `castle_wall_slates`, `medieval_wall_01/02`, `medieval_blocks_02..06`, `defense_wall` | — | 8–12 MB | 29–45 MB | — |
| Slate roofs (Westmark, Northreach) | `roof_slates_02/03`, `red_slate_roof_tiles_01` | — | 8.9 MB | 32.5 MB | — |
| Clay tile (Ashford, Yamamah) | `clay_roof_tiles`, `_02`, `_03`, `ceramic_roof_01` | — | — | — | — |
| Timber, planks (all) | `medieval_wood`, `weathered_planks`, `weathered_peeling_timber`, `wood_shutter`, `wooden_gate` | — | 10–12 MB | 36–52 MB | — |
| Plaster / limewash / mud (Ashford, Dunmere, Yamamah) | `clay_plaster`, `beige_wall_001/002`, `blue_plaster_weathered`, `brown_mud_dry` | — | — | — | — |
| Streets | `cobblestone_floor_0x`, `medieval_blocks_*`, `brown_mud*` | — | — | — | — |

The 2K thatch sample was opened and checked: seamless, evenly lit (no baked sun), weathered grey reed strands,
2048² maps, 11.9 MB for the four maps fetched. ambientCG (CC0, [verified] "All ambientCG assets are provided under
the Creative Commons CC0 1.0 Universal License") **duplicates** this set; use it only for a gap Poly Haven lacks
(e.g. its four `ThatchedRoof001A/B`, `002A/B` variants, 9 MB each at 1K-JPG) so kingdoms do not share one thatch.

Storage: keep one shared **material library** in Merlin (not in git) at 4K for masters (~40 MB per material, ~25
materials ≈ 1 GB) and pull 2K by default (≈ 0.3 GB). The game never ships these maps; it ships bakes (§1.4).

### 1.3 The provisional Westmark summer kit

`assets/baked/westmark/manifest.json` records its only approval as *atlas landmarks, summer variants: "not close-up
or interior fidelity ... no claim of cinematic parity"*. Its materials are procedural (granite with per-stone
colour, limewash, oak, strand thatch, per-slate geometry), which reads well at atlas zoom and as CG at close range.

**Recommendation: do not replicate it to the other four kingdoms as is.** First:
1. **Promote the recipes to masters**: export each family once as a `.blend` master (full geometry, modifiers kept,
   real UVs) with `--export-master` (§1.4), so later re-bakes never rebuild geometry by hand.
2. **Swap close-up albedo, roughness and normal for scan-based materials** where the procedural look fails:
   thatch → `thatch_roof_angled`/`reed_roof_04`; rubble → `castle_wall_slates`/`medieval_wall_01`; timber →
   `medieval_wood`/`weathered_planks`; slates → `roof_slates_02` on the existing per-slate geometry. Keep `hd.py`'s
   procedural *weathering masks* (edge-AO limewash flaking, damp band, lichen) as overlays, which scans lack.
3. **One close-up style frame per material family**, approved by Rowan/Merlin, before other kingdoms are built.
4. Then derive Ashford (closest to Westmark's kit) and the others from the same masters with the regional
   palettes in `regional-styles.js`.

Named reference masters to fetch after a Sketchfab sign-in (CC0, look and proportion references and hero dressing,
never identity art): *Spanish Arch* and *Browne Doorway* (Westmark and Ashford town walls and gates),
*Heiligenkreuzerhof* (Ashford courtyard and gate), Savn's Faroese sites (Northreach turf and stone longhouses),
*Roscommon Castle gate jamb* (castle carving detail).

### 1.4 One master → every view: extend `hd.py`, not a new pipeline

What exists: `kit.py` (recipes, projection, Eevee), `hd.py` (Cycles, procedural PBR, four light sets, 2x + 1x WebP
colour and a separate shadow sprite per sprite, manifest), `ground.py`/`ground_tiles.py` (ground), `contact_sheet.py`
and `compare_sheet.py` (review), the RunPod runner (accepts `hd.py` and `ground.py` only), and on the asset-first
branch `tools/blender/character/bake_master.py` (MPFB masters → layered sprites). Nothing today exports a master or
a mesh LOD; sprites are rendered straight from the in-memory scene.

Proposed additions to `hd.py` (same recipes, same manifest, same `heavy.sh`/pod flow):

| Flag / stage | Output | Contract |
|---|---|---|
| `--export-master DIR` | `DIR/<family>/<variant>.blend` (+ `.glb` with modifiers applied) | LOD0: full geometry, real UVs (Smart UV + per-material box mapping), scan materials at 4K, procedural masks kept. Stored in Merlin, never in git |
| `--lod 1` | `<variant>.lod1.glb` | Walkable close-up: Decimate (planar, then collapse) to 15–30k tris for a house; Cycles selected-to-active bake of base colour, normal, ORM at **2048²** into one atlas; KTX2/WebP |
| `--lod 2` (existing path) | the current 2x/1x sprites + shadow sprites, per light set | Tactical and settlement views: unchanged |
| `--lod 3` | 128 and 256 px icons from the 1x sprite | Atlas markers and mobile |

The bake stage is ~120 lines (duplicate → decimate → UV → bake passes → save), reusing `framing`, `save_webp`,
`write_manifest` and `pick_device`. Each derived file is listed in the manifest under the master's key with its own
sha256, so the existing start-up validation covers it. Owner of the change: the Westmark/architecture lane.

**Costs** (measured where marked; local Mac M-series 8 GB, Blender 5.3.1):

| Step | Time per asset | Storage per asset |
|---|---|---|
| LOD0 master export (.blend + .glb) | seconds (no render) [estimate] | 5–40 MB `.blend` (per-slate roofs dominate), textures shared |
| LOD1 decimate + 2K bake (colour + normal) | ~0.5–2 min per house incl. decimate [estimate; probe not yet run] | 1.5–4 MB WebP/KTX2 per house [estimate] |
| LOD2 sprites (existing) | RunPod 4090: 27 sprites in 90 s (≈ 3.3 s each, `westmark-baked-kit.md`) ; local keep, summer day: 39 s including start-up (heavy log, 2026-12-20 20:32) [measured] | 20 KB average per WebP (1,110 files, 24 MB for the whole kit) [measured] |
| LOD3 icons | < 1 s | 2–8 KB |

Six kingdoms × 196 families × ~3 variants ≈ 600 masters [estimate]: LOD0 ≈ 10–20 GB in Merlin (external disk, not
this Mac), LOD1 ≈ 1.5 GB, LOD2 is the existing ~25 MB per kingdom. LOD0 storage is the real constraint on this
disk; keep masters as recipe + seed (regenerable) and only hero buildings as saved `.blend` files.

### 1.5 Architecture verdicts

- **Adopt** Poly Haven scan materials as the master material library (already in the stack; extend from the
  character bake to `hd.py`).
- **Adopt** `building_tools` (unchanged verdict) and the `hd.py` master/LOD extension above.
- **Trial** CC0 heritage scans as hero references (needs a Sketchfab sign-in).
- **Trial (gap only)** ambientCG.
- **Reject** for masters: Quaternius MegaKit, Kenney, KayKit, System G6, Stuffin3D, Megascans, Blender Studio files.

### 1.6 Measured samples

Measured from the downloaded files (Python OBJ parse, image headers, or direct viewing) [measured]:

| Sample | Geometry | Materials and UVs | Verdict |
|---|---|---|---|
| Lyndon Daniels horse (`LD_HorseRtime02.obj`) | 14,986 tris, 7,524 verts | UVs present; 2048² diffuse, normal and AO; 2048² mane/tail card + normal; 400² eye. Diffuse is photo-derived | Best free realistic horse; needs a rig |
| Quaternius Farm Animals `Horse.obj` | 690 tris, 347 verts | **no UVs** (flat material colours) | Atlas icon fidelity only |
| tiko479 *Toon Dread Ponytail* (`.obj`) | 87,999 tris | UVs; three 1024² diffuse bakes, no normal or roughness | Blockout and reference only |
| System G6 buildings pack | 52–600 tris per item (README: "52-600 tris and textures 256x256 - 1024x1024 png"); preview viewed: weathered wooden huts, palisade, well, watchtower, stone gate | diffuse PNGs only | Mobile filler; not master grade |
| System G6 props pack | 12–336 tris per item; 256–512 px diffuse | diffuse only | Filler |
| Poly Haven `thatch_roof_angled` 2K | — | four 2048² maps, 11.9 MB; seamless, evenly lit, weathered grey reed | Master-grade material |

**Not measured, so the figures below are estimates:**
- **Blender audit.** It covers *Short Dreads* FBX, the `.blend` files (WOZ, carts, System G6, the Quaternius horse
  rig and clips) and the LOD-bake timing probe. The script is ready
  (`scratchpad/tools/inspect_assets.py`: read-only, `--disable-autoexec`). Two gated runs failed on my script's
  bugs: a mesh with no active UV layer, then a non-UTF-8 image name in `WOZ.blend`. The fixed third run was stopped
  unrun when the coordinator asked for this report. Each run takes seconds once the heavy queue is free.
- **LOD1 bake cost** in §1.4 (2–6 s per 2K colour+normal pass on Metal, ~10–30 s on the M-series CPU).

### 1.7 The two purchased packs as baselines (CODEMA, Town House)

Nicholas bought these on 2026-12-20 ($17.99 in total). They were not downloaded again. The figures come from the
coordinator's gated read-only inspection (`*.inspect.json`, Blender 5.3.1) and from each pack's own files.
**Both licences are UNVERIFIED**: neither archive has a terms file, so nothing derived from them may ship or be
reused on TV until the store licence text is on record.

| | CODEMA Medieval Fantasy Village V3 ($9.99) | Medieval Modular Town House Asset Set ($8, "Standard license") |
|---|---|---|
| Geometry [measured] | 65 asset meshes / 201 objects in the scenes, 505,028 tris in the file (188,064 in the asset export); tavern 43,400, House_A 29,040 | 162 objects, 199,707 tris; a modular timber-frame kit (walls, beams, overhangs, roof ends, chimneys, doors 8–9k tris, windows 6–7k, balconies, sign, tower) |
| Construction | "Models consist of joined procedural parts and may intersect"; planar UVs "can show seams or overlap" (its README) | 142 of 162 objects use Geometry Nodes modifiers; all have UVs |
| Materials [measured] | 48 baked **512²** PNG maps (16 materials × colour, roughness, normal); "some roughness maps are uniform" | 26 image references, 25 missing from the `.blend` at inspection time (brick, plaster, rock-wall, roof-tile and window PNGs); the rest procedural. **Update:** the 25 texture files arrived afterwards (381 MB, `…/Purchased/Medieval_Modular_Town_House/Textures/`, not re-inspected here) |
| LODs | none | none |
| Provenance | README: "a **reconstruction** from the supplied V2 generation script, not an edit of the original project file"; QA: "Do not market this as reference-quality"; its `summary.json` lists $25 against the $9.99 paid | Blender 3.1 file; no author or terms in the file; the store page is the only record |
| Verdict for cinematic architecture | **Below** our own `hd.py` output (which already has per-slate geometry, edge-driven limewash and Cycles light sets) and below Poly Haven materials. Keep it as a layout and scale reference only | **The best modular timber-frame geometry we hold**, and a credible *master* starting point for Ashford and Westmark town houses **if** (a) the store licence allows commercial game and broadcast use and (b) its delivered textures (now present, 381 MB) are judged at close range against Poly Haven scans (`medieval_wall_01`, `clay_roof_tiles_02`, `medieval_wood`). Then run it through the same `--export-master`/`--lod` path |

**Do free masters beat them?** For *materials*, yes: Poly Haven's 2–4K scans beat CODEMA's 512² bakes and fill the
Town House's missing maps. For *modular geometry*, no free CC0 source found matches the Town House kit at master
fidelity. The kit is worth keeping as a baseline, and only its licence text blocks it. For complete buildings,
CODEMA does not beat what `hd.py` already renders.

---

## 2. Ranked shortlist

"TV reuse" means the licence permits use in film, television or broadcast without further permission. CC0 waives
all rights; CC-BY 3.0/4.0 permit any medium with credit. Hours are integration hours; "time saved" is against
building the equivalent ourselves [estimate].

| # | Asset or library | URL | Exact licence | Commercial game | TV reuse | Attribution needed | Provenance check | Performance notes | Integration hours | Est. time saved | Recommendation |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Poly Haven scan materials (thatch, stone, slate, timber, plaster) | https://polyhaven.com/textures · licence https://polyhaven.com/license | CC0 1.0 ("Our assets are all licensed as CC0") | yes | yes | no | First-party; authors named per asset in the API; already pinned by the character bake | Masters only; game ships bakes. 2K ≈ 8–18 MB, 4K ≈ 30–63 MB per material; 758 px/m at 4K for thatch | 8–12 (node group + bake in `hd.py`) | 10–15 days of material authoring | **adopt** |
| 2 | `hd.py` master export + LOD1 bake (in-house, extends existing) | `tools/blender/hd.py` | original work | yes | yes | no | ours | LOD1 15–30k tris + one 2K atlas; LOD2 unchanged | 16–24 | avoids building architecture twice (weeks) | **adopt** |
| 3 | building_tools (Blender add-on) | https://github.com/ranjian0/building_tools | MIT (tool; output ours) | yes | yes | no | Settled by TECH-ACQ-013 | offline | 3–5 days (prior estimate) | 10–20 days | **adopt** (unchanged) |
| 4 | Locs generator (Geometry Nodes, in-house) | §3 | original work | yes | yes | no | ours | ~20–50k tris master; baked into the `hair` layer | 16–24 | none exists to buy free; unblocks a hard canon rule | **adopt** |
| 5 | MakeHuman system assets: african skins (`young/middleage/old_african_male/female`), `afro01` hair | https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html | CC0 1.0 | yes | yes | no | Already pinned in `tools/blender/character/sources.json` (sha256 b542127a…); **no new download** | MPFB masters, baked | 1–2 | 2–3 days of skin authoring | **adopt** (deep-brown skin base for House Stevenson) |
| 6 | MakeHuman Skins 02: `mindfront_skin_male_african_middleage` | https://static.makehumancommunity.org/assets/assetpacks/skins02.html | CC0 (pack table) | yes | yes | no | Community author Mindfront; asset-repo pages now return 404, so the pack table is the record | baked | 1 | 0.5–1 day | **trial** |
| 7 | Lyndon Daniels' realistic horse (Realtime Rancher's pack) | https://opengameart.org/content/realtime-ranchers-3d-model-pack | CC0 (OGA) | yes | yes | no | Uploaded by the author (`lyndon`). Texture is photo-derived; the photo source is not stated (flag; ask the author). Rigged derivative by ChadM, CC0: https://opengameart.org/content/rigged-horse | **[measured]** 14,986 tris, 7,524 verts, UVs; 2048² diffuse, normal, AO + 2048² mane/tail card; unrigged OBJ | 12–20 (rig to a horse skeleton, `saddle` socket, retarget clips) | 6–10 days of horse modelling | **trial** (best realistic free horse found) |
| 8 | Quaternius Ultimate Animated Animal Pack (Horse, Horse_White, Donkey, Bull, Cow, Deer, Stag, Wolf, Fox, Alpaca, Husky, Shiba) | https://quaternius.com/packs/ultimateanimatedanimals.html | CC0 (pack page "License CC0") | yes | yes | no | First-party. **Download blocked**: the official Google Drive returned "Quota exceeded" | stylised low-poly glTF, 12+ clips each (gallop, walk, attack, death) | 4–8 (as a clip and rig reference) | 3–5 days of quadruped animation | **trial** (rigs and clips; meshes too stylised for masters) |
| 9 | CC0 heritage scans (Spanish Arch, Browne Doorway, Heiligenkreuzerhof, Savn Faroese sites, Roscommon) | e.g. https://sketchfab.com/3d-models/none-6f5b10dbb7744ee1a68564fe80055630 | CC0 (Sketchfab licence field) | yes | yes | no | Institutional uploaders (Galway3D, noe-3d.at, Faroe Islands National Museum); per-model check before use | 0.25–1M faces, baked lighting; retopo/bake only | 4–8 each | reference and hero dressing | **trial** (needs a Sketchfab sign-in) |
| 10 | MakeHuman Suits 02: monk robes ×4, `rehmanpolanski_viking_tunic/pants/boots` | https://static.makehumancommunity.org/assets/assetpacks/suits02.html | CC0 | yes | yes | no | Community authors (Donitz, RehmanPolanski) | MPFB-fitted clothing; pack is 192 MB (not downloaded) | 4–6 | 3–5 days of tailoring | **trial** (fetch only the needed `.mhclo` sets when room allows) |
| 11 | MakeHuman Hats 02: `culturalibre_warrior_helmet` | https://static.makehumancommunity.org/assets/assetpacks/hats02.html | CC0 | yes | yes | no | Community author | MPFB-fitted; pack 24 MB | 2 | 1 day | **trial** |
| 12 | MakeHuman CC-BY packs: `punkduck_medieval_boots`, `maciekg_leather_boots` (Shoes 03), `drednicolson_asymmetric_tunic_and_sash`, `elvs_ruffle_sleeve_peasant_blouse_1` (Shirts 03), `elvs_ladies_apron` (Dress 02), `maciekg_leather_helmet` (Hats 04) | https://static.makehumancommunity.org/assets/assetpacks.html | "CC-BY" (version not stated on the pack pages; read the `.mhclo` header) | yes | yes | **yes**, per author | asset repo 404; version unconfirmed | MPFB-fitted | 3–5 + credits entry | 2–4 days | **trial** with an attribution plan |
| 13 | tiko479 *Short Dreads* and *Toon/Low Poly Dread Ponytail* | https://opengameart.org/content/short-dreads · https://opengameart.org/content/toonlow-poly-dread-ponytail | CC0 | yes | yes | no | Author = uploader; "Made from scratch in Blender" | **[measured]** ponytail 87,999 tris, 1024² diffuse only; short dreads not yet measured (Blender audit pending) | 2–4 (as blockout) | 0.5–1 day of blockout | **trial** (reference and blockout for §3 only; stylised) |
| 14 | Lotnik *horse drawn carriage* (`WOZ.blend`) | https://opengameart.org/content/horse-drawn-carriage | CC0 | yes | yes | no | Author = uploader; body text is one word; inspect packed textures (same uploader reused a third party's texture elsewhere) | not yet measured (Blender audit pending) | 4–8 | 1–2 days | **trial** (wagon blockout) |
| 15 | cemkalyoncu *Carts* (`cart.blend`, two-wheeled, rigged wheels) | https://opengameart.org/content/carts | CC-BY 3.0 | yes | yes | **yes**: "Carts by cemkalyoncu, CC-BY 3.0" | Author = uploader | author: 2.7k tris without subsurf; not yet measured | 4–6 + credits | 1–2 days | **trial** |
| 16 | Quaternius UAL 1/2 (prior) | https://quaternius.com/packs/universalanimationlibrary.html | CC0 | yes | yes | no | Settled | baked | — | — | **adopt** (unchanged) |
| 17 | ambientCG | https://ambientcg.com · https://docs.ambientcg.com/license/ | CC0 1.0 | yes | yes | no | First-party | as Poly Haven | 1 | small | **trial** (gaps only; duplicates Poly Haven) |
| 18 | Quaternius Medieval Village MegaKit (Standard) | https://quaternius.com/packs/medievalvillagemegakit.html | CC0 (pack page); note Quaternius also issues the non-CC0 "QAL" for some packs | yes | yes | no | First-party (also on OGA by the `quaternius` account) | stylised, 100–153 MB | — | — | **reject** for masters (style, fidelity) |
| 19 | Quaternius Farm Animal Pack (downloaded) | https://opengameart.org/content/lowpoly-animated-farm-animal-pack | CC0 (`License.txt` in the zip: "CC0 1.0 Universal") | yes | yes | no | Author's own OGA account | **[measured]** horse 690 tris, **no UVs** (flat material colours) | — | — | **reject** (atlas-icon fidelity at best) |
| 20 | System G6 Medieval Buildings / Props packs (downloaded) | https://opengameart.org/content/medieval-buildings-pack · /medieval-props-pack | CC0 | yes | yes | no | Author = uploader ("props that I made for my game") | README: 12–600 tris, 256–1024 px diffuse; preview viewed | — | — | **reject** for masters; mobile filler only |
| 21 | Quaternius Modular Character Outfits – Fantasy, Universal Base Characters | https://quaternius.com/packs/modularcharacteroutfitsfantasy.html | CC0 | yes | yes | no | First-party | stylised humanoid rig ≠ MPFB | — | — | **reject** (duplicates MPFB masters; style) |
| 22 | OGA *Iron armor set* (rogerdv), *Knight* (piacenti) | https://opengameart.org/content/iron-armor-set | CC-BY 3.0 | yes | yes | yes | Author = uploader | fitted to another armature; low-res | — | — | **reject** (rig mismatch; our modelled equipment layers are better) |
| 23 | OGA *Armor Set* (yd), *hand cart* (Renderwahn), *Cart* (sandsound) | https://opengameart.org/content/armor-set etc. | GPL 2.0 / GPL+CC-BY-SA / CC-BY-SA 3.0 | — | — | — | — | — | — | — | **reject** (GPL or share-alike art) |
| 24 | OGA *Anglo-Saxons helmets and spears* (Lotnik) | https://opengameart.org/content/anglo-saxons-helmets-and-spears | CC-BY 3.0 listed, but "chainmail texture made by Dejawolf" and a Mediafire link | — | — | — | **unclear**: third-party texture, off-site download | — | — | — | **reject** (unclear provenance) |
| 25 | Open Source Afro Hair Library | https://afrohairlibrary.org/license/ | "Black Open Source Software (BOSS) License v1.0": licence to "you, an individual human"; no redistribution of models, even modified; prohibits AI training sets, military and law-enforcement use; includes subjective eligibility clauses | unclear for a studio | unclear | encouraged | Commissioned by the library; high quality, includes natural locs | — | — | — | **reject for shipping** (custom, non-standard terms). Use the related style guide as a reference; any use of the models needs written permission (owner decision) |
| 26 | Stuffin3D (`noobozkurt` on Sketchfab) | https://stuffin3d.com/license | CC0 | — | — | — | **AI-generated** (Z-Image, TRELLIS.2) per each product page | — | — | — | **reject** |
| 27 | BlenderKit free plan | https://www.blenderkit.com/docs/licenses/ | "Royalty Free" or CC0 per asset | yes | CC0 subset only (RF broadcast use not confirmed) | no | user uploads; per-asset check | varies | — | — | **trial only after** Nicholas decides on a free account |

---

## 3. Locs for House Stevenson

**Requirement** (`coordination/character-art-canon.json`): Nathaniel Stevenson and his adult heirs wear locs, with
deep-brown skin and distinct faces with a family resemblance, identical across every representation.

**What exists, free** [verified]:
- MakeHuman Hair 01 (CC0, 25 styles), Hair 02 (CC-BY, 21) and Hair 03 (CC-BY, 14): **no locs**. Nearest: system
  `afro01` (CC0), `elvs_micky_afro` and `elvs_braided_rows` (CC-BY). The MPFB hair-editor pack (`haireditor.zip`,
  18 MB) gives Geometry Nodes hair templates, but its page states no licence and names no locs style.
- OpenGameArt: tiko479's *Short Dreads* and *Toon/Low Poly Dread Ponytail* (CC0, author-made, stylised): usable
  as blockout and proportion reference only. The ponytail measures 88k tris with a 1K diffuse and a toon look.
- Open Source Afro Hair Library: has natural locs of high quality, but its BOSS licence is custom and restricts
  redistribution, users and fields of use. **Not usable** without written permission.
- Paid packs (Superhive, CGTrader, Fab) are out of scope.

**Best concrete path: an in-house locs generator in Blender Geometry Nodes, fitted to the MPFB scalp.** It is
original work, so the game and any TV series own it outright.
1. **Root layout:** scatter roots on the MPFB scalp region by a parting pattern (square, brick or diamond grid,
   3–4 cm cells), with per-person seed, density and hairline.
2. **Guides:** grow 8–20 guide curves per style (shoulder-length loose, tied back, high bun or updo under a helmet,
   cropped) and use *Interpolate Hair Curves* so each loc follows its nearest guide; gravity and comb with the
   hair-curve tools.
3. **Loc geometry:** *Curve to Mesh* with a 6–8 sided profile, radius 4–7 mm with per-loc variation, a slight
   helical twist, taper at the tips, swelling and noise displacement for texture, and a few flyaway strands.
4. **Material:** a dark-brown to black hair shader with a fine noise normal and soft sheen; tinted at runtime through
   the existing `hair` layer of the paperdoll contract (`docs/asset-first.md`).
5. **Variants:** each Stevenson adult gets a recorded seed and style (length, thickness, tied or loose, grey for
   elders), stored with their master so every representation matches. Children keep age-appropriate styles, as the canon says.
6. **Bake:** `bake_master.py` renders the hair layer as it does today; a 120-loc master is ~25–50k tris before
   baking [estimate] and costs nothing at runtime.
7. **Reference:** *More Than Killmonger Locs: A Style Guide for Black Hair (in Computer Graphics)* by A.M. Darke,
   Isaac Olander and Theodore Kim (SIGGRAPH 2024 course; https://par.nsf.gov/servlets/purl/10637184) for authentic
   styles and to avoid the copied "Killmonger locs" cliché. Read it as a reference; no assets are taken from it.

**Effort:** 16–24 hours for the generator and three styles, then about 1–2 hours per family member [estimate]. This
is a prerequisite already named in `docs/asset-first.md` follow-on 8; `CANON_HOUSES` keeps generic masters off
Stevenson actors until it exists. Approval of the result belongs to Rowan and Merlin.

---

## 4. Horses, wagons and carts, and animal rigs

- **Horses:** the Lyndon Daniels horse is the best free realistic mesh (CC0, 15k tris, 2K maps). Pair it with a
  quadruped rig (ChadM's CC0 rig on the same mesh, or Rigify's horse metarig, which ships with Blender) and the
  Quaternius Ultimate Animated Animals clips as timing reference. This is the `animal:all:horses` P0 family
  (2,423 uses) and the `saddle` socket for mounted riders (`docs/technology-audit.md` §8).
- **Wagons and carts:** no master-grade free wagon was found. Lotnik's carriage (CC0) and cemkalyoncu's carts
  (CC-BY 3.0) are blockouts; `kit.py` already models carts procedurally. Build the master wagon in `hd.py` with
  Poly Haven timber and iron, and keep the OGA files as proportion references.
- **Animal rigs:** Rigify (part of Blender) supplies quadruped metarigs; Quaternius Ultimate Animated Animals
  (CC0) gives twelve animals with clips once its download quota resets. MakeHuman *Animal 01* targets (CC0) are
  for furry human morphs, not livestock.

---

## 5. Not recommended (duplicates our stack)

| Candidate | Licence [verified] | Duplicates | Verdict |
|---|---|---|---|
| Three.js (mrdoob/three.js) | MIT | MapLibre (atlas) + Phaser (scenes); already the offline baker in the prototypes | No game dependency. Only the lazy equipment viewer remains *evaluate-further* (audit), not part of this acquisition |
| Rapier (dimforge/rapier.js) | Apache-2.0 | Nothing in the game needs rigid-body physics; movement is server-authoritative on tile and travel graphs (`travel-network.js`, `tactical/engine.js`, `army-movement.js`) | **Reject**: no concrete gain; adds WASM weight |
| Recast/Detour, recast-navigation-js | Zlib / MIT | Existing graph pathing (`travel-network.js`, settlement walk graph, tactical grid) | **Reject / defer** (unchanged): only with free 3D movement, which is not planned |
| Babylon.js, PlayCanvas | Apache-2.0 / MIT | Phaser + MapLibre | Engine migration; not in scope |
| Kenney 3D kits (Castle Kit, Fantasy Town Kit) | CC0 | Kenney placeholders already in `assets/kenney`; KayKit prototypes | Wrong style; no gain |
| Quaternius MegaKit, Character Outfits, Base Characters | CC0 | `kit.py`/`hd.py` recipes; MPFB masters | Stylised; no gain at master grade |
| ambientCG (bulk) | CC0 | Poly Haven | Gaps only |

---

## 6. Downloads (pending visual approval; nothing integrated)

All under `~/Movies/Merlin Studios/Inbox/acquisition-2026-12-20/`; each folder has `provenance.json` and
`LICENSE.txt`. Total **75 MB** of the 300 MB cap. Archives were extracted only into a scratch directory for the
read-only audit and are not kept. SHA-256 values are in `coordination/acquisition-inbox-2026-12-20.json`.

| Folder | File | Size |
|---|---|---|
| `opengameart/short-dreads` | `low_poly_dreads.zip` | 0.8 MB |
| `opengameart/toon-dread-ponytail` | `toon_dread_ponytail.zip` | 20.2 MB |
| `opengameart/realtime-ranchers-horse` | `horse.zip` | 18.1 MB |
| `opengameart/quaternius-farm-animals` | `Farm_Animals_by_Quaternius.zip` | 7.0 MB |
| `opengameart/horse-drawn-carriage` | `WOZ.blend` | 0.8 MB |
| `opengameart/cemkalyoncu-carts` | `cart.blend` | 2.9 MB |
| `opengameart/system-g6-medieval-buildings` | `medieval_buildings_pack.7z` | 8.4 MB |
| `opengameart/system-g6-medieval-props` | `medieval_props_pack.7z` | 6.3 MB |
| `polyhaven/thatch_roof_angled` | 2K diffuse, normal (GL), roughness, displacement | 11.9 MB |

**Integration:** none. Nothing was wired into the code, so no gate was touched. When Rowan/Merlin approve any of
these, the route is the existing one: Blender master → bake → `assets/.../manifest.json` entry with licence,
sources and sha256 (validated at start-up) → for CC-BY items, a credit in `docs/asset-licenses.md` and in-game
credits. `coordination/imported-collection-approval.json` covers only the RunPod image collection and must not be
extended to these files.

## 7. Blockers and owner decisions

1. **Sketchfab sign-in** (free account) to download the CC0 heritage scans: owner decision.
2. **Quaternius Ultimate Animated Animals**: the official Google Drive returned "Quota exceeded"; retry later.
3. **BlenderKit** (free account) and **Open Source Afro Hair Library** (written permission): owner decisions.
4. **MakeHuman CC-BY version**: the asset-repository pages return 404; confirm from the `.mhclo` headers on download.
5. **Lyndon Daniels horse texture**: photo-derived; the photo source is unstated. Ask the author before shipping.
6. **Disk**: Suits 02 (192 MB) and the MegaKit (100–153 MB) were not fetched to stay within the cap.

## 8. Paid options (research only; nothing bought, no account, no download)

Scope (Nicholas, mailbox #14): minor one-time purchases, preferably $5–10 each, that would significantly
accelerate a named bottleneck. **The owner approves any purchase.** Evidence comes only from public product pages
opened on 2026-12-20 (Fab listing pages and the Fab search API). Superhive (formerly Blender Market) pages returned
Cloudflare 403 to every automated fetch. Its items appear below only where search results quoted them, and are
labelled as such.

**Licence (Fab "Standard License", every Fab item below) [verified, summary page https://www.fab.com/eula]:**
- You may use the assets commercially and distribute Projects that include them, "not limited to Unreal Engine".
- You may not "resell or redistribute the asset ... on a standalone basis".
- "Both pricing tiers (Personal and Professional) grant you the same scope of rights."
- The summary does not mention TV or browsers. Epic's licence text, as quoted in search results, lets you freely
  distribute "a rendered linear media product" (TV and film: **yes, to confirm in the full EULA**), and games
  "subject to conditions".
- **Browser / WebGL delivery of the mesh: not explicitly granted.** The summary allows any engine but does not
  address shipping a live mesh in a web page. A GLB served to a browser is extractable, which risks the
  "standalone redistribution" ban. **Every Fab item below is therefore marked "baked imagery only"**: sprites,
  portraits and plates rendered in Blender may ship; live meshes may not, unless the full EULA or the seller
  confirms otherwise in writing. Our pipeline only ships baked derivatives, so this costs nothing today.
- **TurboSquid Standard License (effective 2023-03-16, https://www.turbosquid.com/licensing)**, text supplied by
  Nicholas: II.7(b) allows real-time and WebGL delivery only through named Unity, Unreal or Lumberyard exports and
  prohibits other open formats, so GLB/glTF in our browser game needs advance written approval. II.6(d) forbids use
  in ML or AI-generated content. TurboSquid items are therefore **"baked imagery only"**. None are shortlisted.
- **Prefer** licences that allow real-time web delivery where a live mesh is ever needed: CC0 (Quaternius, Kenney,
  Poly Haven, ambientCG) or CC-BY. CGTrader Royalty Free and Sketchfab Standard have not been verified in this
  review and must be checked per item.
- Each page's own "License terms" field was empty ("-"). Every item below shows "Generated with AI: No".

Web delivery for every row: **baked imagery only** (Fab Standard License, see above). Columns: **E** = seen on the page; **est.** = my estimate. "Net hours" = hours saved minus integration hours,
measured against the best free option in §2.

| Rank (net h/$) | Option | Price (E) | Quality evidence (E) | Compatibility (E) | Size (E) | Integration h (est.) | Net hours saved (est., confidence) | Milestone |
|---|---|---|---|---|---|---|---|---|
| **1** | **Realistic Horse – Rigged & Animated (20 animations + Look & Turn)**, FeralMotion. https://www.fab.com/listings/5665864c-ce8b-4be3-977d-35359bc66e86 | **$6.99** | ~51k tris incl. mane and tail; 2K and 1K base-colour textures (no normal map listed); 40-bone rig (38 deform, jaw and ears); 20 clips: Idle, Idle Graze, Idle Alert, Walk, Trot, Trot Parade, Canter, Gallop, Charge, Jump Running/Standing, Rear, Kick, Lie Down/Idle/Doze, Get Up, Death ×3; additive Look (9 poses) and Turn (3) | Blender 4.5 sources (one `.blend` per clip), FBX, GLB (all clips) | not stated | 8–12 (saddle socket, rider pose, 8-direction bake) | **40–60 h** vs the free Lyndon Daniels horse, which has no rig or clips (medium) ≈ 6–9 h/$ | #17 mounts; `animal:all:horses` (P0, 2,423 uses) |
| 2 | **Medieval Covered Wagon with Rear Door – Rigged & Animated**, DeepWork 3D Studio. https://www.fab.com/listings/dc5d59b5-2c87-4e7a-be4e-77984ea73191 | $18.99 | 96,000 tris; one material, 4096² PNG PBR (base colour, normal GL/DX, ORM, AO, roughness, metallic); 9 bones (4 wheels, axle, tongue and shafts, door, lid); 3 clips (drive loop, door open, lid open); UE5 Nanite build with 4 LODs | Blender 4.2 `.blend`, FBX, GLB, glTF | Fab API: ~230 MB | 6–10 (regional retint, decimate, bake) | **15–25 h** vs Lotnik/cemkalyoncu blockouts (medium) ≈ 0.8–1.3 h/$ | #17 caravans and party movement |
| 3 | **Simple Sword and Shield Animation Pack**, CG When Free. https://www.fab.com/listings/a4a670ab-3b2d-4028-8e3b-aa1fb24c2b3e | $19.99 | 178 clips: guard walk and jog sets, guard and parry, guard hits, 24 attacks (13 standard, 4 charge, 2 air, 3 plunge, 2 run-to-attack), 18 hurt, 3 die, dodge, roll, equip and unequip, sit | **UE5 Manny skeleton** (UE4 mannequin needs retargeting); FBX; root motion not stated | Fab API: ~26 MB | 10–16 (retarget Manny → MPFB `game_engine` rig in Blender) | **10–30 h** beyond Quaternius UAL1/2's free melee clips (low–medium) ≈ 0.5–1.5 h/$ | #11 tactical, battle commanders |
| 4 | **Short Dreadlocks 6**, Tiko. https://www.fab.com/listings/0f806e9c-f5cf-4154-b2ce-cf264f88c3e6 | $1.99 | No polycount, maps or fit on the page (the Fab API reports ~718 polys); same author as the CC0 OGA dreads | FBX, GLB, glTF | Fab API: ~8 MB | 2–3 | **0–2 h** (low): blockout only; does not meet the per-person canon | #18 (reference only) |
| 5 | **11th Century Norman Nasal Helmet**, Davicolt. https://www.fab.com/listings/ee1f78a9-8413-4092-832f-39525b0b1614 | $19.99 | "historically researched ... based on archaeological references" (no sources named); polished and worn PBR variants; chainmail coif included; no polycount or texture size | Blender, GLB, glTF | Fab API: ~111 MB | 3–4 | **4–8 h** (low) ≈ 0.2–0.4 h/$; "nasal helm" is on the asset-first equipment list | #9 masters (equipment layer) |
| 6 | **Medieval Wooden Wagon**, Abhinay R S. https://www.fab.com/listings/3b8a9ddf-3023-4d03-a277-3c206116133f | $9.99 | no polycount or texture size; "non-overlapping UVs", "no LODs"; UE 5.6/5.7 Blueprint | FBX, GLB, glTF; Blender named | Fab API: ~194 MB | 4–6 | 8–12 h (low) | #17; **duplicate of rank 2**, buy one at most |
| 7 | **Dreadlocks hairstyle (game ready)**, Domindik. https://www.fab.com/listings/e0ed9f67-a79c-4598-8998-9d25f8ad4636 | $9.99 | no polycount, cards-or-strands or map info; fitted to the seller's pirate character | FBX, GLB | Fab API: ~247 MB | 4–8 (refit to MPFB) | 0–4 h (low) | #18; **not recommended** over the generator in §3 |

**Exceptional higher-cost options (flagged, not in the $5–10 band):**

| Option | Price (E) | Evidence (E) | Net hours (est.) | Notes |
|---|---|---|---|---|
| **Knight Horse**, 3D Bear. https://www.fab.com/listings/26b59d43-f287-47cd-af0d-61f31f4bb3e9 | $64.99 | 35 horse locomotion clips (root-motion and in-place), 9 static, 7 additive; **44 rider clips** incl. mount, dismount, walk/trot/canter/gallop, jumps, rear, deaths; tack: medieval saddle, caparison, heavy horse armour (neck, chest, sides, back), bridle; 7 coat colours | 80–150 h (medium) ≈ 1.2–2.3 h/$ | The only listing found with **mounted-rider** clips. Rider skeleton not named (retarget risk). Fab API ~1 GB download, which would need the external disk. Unlocks #17 mounts and #11 cavalry |
| Medieval Castle Keep – 65-Piece Modular Castle Kitbash, 3D Tudor. https://www.fab.com/listings/1f99c8f8-75d9-4a16-bf13-03c7914fe571 | $39.99 | 65 modular pieces incl. gate, towers, arrow-slit walls, "interior buildings" in timber framing and wattle and daub; Blender and FBX; no polycount or texture size | 20–40 h (low) | **2.6 GB** download (Fab API). Not furnished interiors: does not solve #4 |
| FANTASTIC – Interior Pack, Tidal Flask Studios. https://www.fab.com/listings/7d0ca8e2-459f-447e-afd1-26051cf1cab2 | $69.99 | Blender, FBX, Unity, UE; ~865 MB | — | Stylised: wrong look for the painterly-realistic target. **Reject** |

**Rejected or duplicates:**
- **Rigged humans:** MPFB2 masters already cover them.
- **MetaHuman-fitted clothing and armour** (PolyWear, Quantum Assets, Meta Clothes Designer, $9.99–49.99): wrong
  skeleton and topology for MPFB. Refitting costs more than it saves.
- **NoEdge MetaHuman dread hair cards** ($18.99) and the Superhive dread hair cards (search results: $18.99–19,
  pages not openable): a MetaHuman or other head fit, one generic style each. They cannot give each Stevenson their
  own persistent locs. The in-house generator (§3) is still the path for #18.
- **SimpleBake** (Superhive; search results show $20–80, page not openable): duplicates the ~120-line bake stage
  in §1.4.
- **Auto-Rig Pro and its Horse Animations Pack** (Superhive; not openable): duplicates MPFB + UAL retargeting;
  the FeralMotion horse brings its own rig.
- **Animal bundles** (KasitStudio 125 animals, $54.99, ~8 GB; ithappy low-poly, $99.99): stylised or too large;
  Quaternius CC0 covers the rigs.
- **Browser-performance tools:** none paid is needed. glTF-Transform and KTX-Software (free) remain the
  recommendation of `docs/technology-audit.md`.
- **The two purchases already made:** CODEMA does not beat our renders (§1.7). Don't buy another stylised village kit.

**Before any purchase:**
1. Read the full Fab EULA for broadcast and web wording.
2. Check whether the store licence behind the Town House "Standard license" allows commercial game and TV use, and browser delivery of derived assets.
3. Check disk space: the Knight Horse needs ~1 GB and the Castle Keep 2.6 GB.

## 9. Method

Licences were read on each official page on 2026-12-20: quaternius.com pack pages and `license.html` (QAL v1.0),
the Quaternius and Kenney itch.io pages, Poly Haven `/license` and `api.polyhaven.com`, ambientCG docs, MakeHuman
asset-pack pages, each OpenGameArt item page (licence field, author and submitter, body text), the Sketchfab v3 API
(licence label, uploader, face count), stuffin3d.com product and licence pages, afrohairlibrary.org/license,
BlenderKit's licence page, and the GitHub API for Three.js, Rapier and Recast. Nothing was inferred from a file name
or an image. Downloaded files were not executed. `.blend` files were opened only by the gated read-only audit, with `--disable-autoexec`.
