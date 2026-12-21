# Acquisition-first shortlist: six categories (2026-12-21)

**Status: research only.** Nothing was bought, downloaded for pay, signed up for or approved. Claude never accepts art: Rowan and Merlin approve assets, and Nicholas gives final artistic acceptance. This is a public repo, so the doc contains links only, no images.

**The request.** Nicholas, via Rowan (mailbox 7899082212): "I want to see the options before we buy anything." Each category compares three paths:
- **Buy or download:** an existing high-quality asset.
- **Adapt what we own:** CODEMA, Town House, Quaternius, Kenney, Poly Haven, MPFB, and our `hd.py`/`kit.py` recipes.
- **Custom:** build it from scratch.

**Labels.**
- **QUOTED:** copied from the listing or the licence.
- **LISTING:** a figure the seller states.
- **MEASURED:** counted by us.
- **SNIPPET:** the page was blocked to tools; the figure comes from a search summary and is unverified.
- **ESTIMATE:** my judgement. All hours are ESTIMATE.

**Shipped sprite sizes.** 96 × 128 and 48 × 92 px, about 1.7–2.4 cm per px for a standing figure. At that size only these read:
- silhouette;
- large value and colour groups (including the House heraldic field and charge);
- posture and motion.

Fine detail and textures above 1K matter only for portraits (≥ 256 px), close-ups, plates and TV. Buildings and ships are drawn larger on the atlas, but stay far from close-up.

**Canon kept.**
- Stevenson locs (the in-house generator) and House heraldry are inputs to every path.
- Named minors are never depicted.

## Licence key (applies to every category; quoted in full in `docs/knight-comparison-2026-12-21.md` §1)

| Licence | (a) Baked imagery (sprites, portraits, plates, TV) | (b) Live mesh in the browser (GLB/WebGL) |
|---|---|---|
| CC0 (Poly Haven, Quaternius pack pages, Kenney, OGA CC0) | ✅ | ✅ |
| CC-BY 3.0/4.0 (Sketchfab, OGA) | ✅ with credit | ✅ with credit ("all media and formats") |
| Fab Standard (Personal = Professional rights) | ✅ ("Commercially distribute your Projects with the Fab assets incorporated") | ⚠️ needs the seller's written permission. The licence bars standalone redistribution, and the full licence (as quoted in forum posts) bars attempts to "derive … data". A served GLB is extractable. |
| TurboSquid Standard | ✅ | ❌ (II.7(b): real-time only through Unity, Unreal or Lumberyard exports) |
| CGTrader Royalty Free §21A | ✅ (§21A.2: "rendered still images or moving images … broadcast") | ⚠️ only "inside a proprietary format" plus "all commercially reasonable measures to prevent the end user from gaining access" |
| Sketchfab Store Standard | ✅ | ❌ (§2.2(b): no availability "in a way that allows third parties to … extract … as a stand-alone file") |
| Editorial, NC, ND, "free for personal use" | ❌ | ❌ |

**Correction (2026-12-21, after reading the full Fab licence; see `docs/knight-comparison-2026-12-21.md` §10):** the Fab Standard License text permits a game Distributed "on a network" provided "you must restrict end users from extracting or otherwise using Content outside of the Project". So for every Fab row in this document:
- (b) protected, packed in-game delivery = ✅ **if extraction is restricted**. Whether browser protection is adequate is unresolved.
- A directly downloadable GLB = ❌.
- The "written permission needed" wording above is superseded. Asking the seller remains an optional comfort step.

---

## 1. Soldiers and knights (posted to mailbox #14)

The full table and sources are in `docs/knight-comparison-2026-12-21.md` (commit 0e28a76).

| Path | Best option | (a) / (b) | Hours, sprite / +live | Note |
|---|---|---|---|---|
| Buy | Novozhilov 3D "European Knight 05", https://www.fab.com/listings/b4e4563d-825d-4c35-9b2b-e6b9d210192a, $59.99 | ✅ / ⚠️ | 18–30 / +12–20 | Mail or gambeson outfit; cross masks for cloth and shields; separate parts; Epic skeleton |
| Free | everlastinggrey Templar (CC-BY), https://sketchfab.com/3d-models/e57edad1bb8e4dbd8573f85695ceecde | ✅ / ✅ credit | 15–25 / +10–16 | Needs a free Sketchfab account; quality unverified |
| Adapt | MPFB + MakeHuman CC0 helmet and tunics + UAL1 | ✅ / ✅ | 30–50 (sprite quality only) | Native rig; no mail; not cinematic |
| Custom | Lane #9 master | ✅ / ✅ | 120–220 | Lane #9 says it can't reach cinematic cloth, armour, animation or face |

**Recommendation.** Buy Novozhilov for sprites and portraits (Nicholas decides). For the live mesh, use MPFB, or the CC-BY Templar, or get written permission first.

---

## 2. Horses (mounts, gaits, rider)

**Sources reused:**
- `docs/acquisition-castle-horse-2026-12-21.md` §3;
- review #20 §8 (FeralMotion, 3D Bear);
- the benchmark gap G7 (custom: **30 / 45 / 70 h**).

**At sprite size:** a horse is about 2.4 m long and ≈ 2.5 m to the rider's head.
- **Reads:** gait rhythm (foot-fall timing), mane and tail silhouette, coat colour and caparison or heraldic colour.
- **Doesn't read:** hair-card detail, muscle normal maps, textures above 1K.

Mounted-rider clips are the one place where acquisition changes the result, because hand-keyed riding is our weakest craft.

| Path | Candidate (preview) | Price and contents | (a) Baked | (b) Live | Fit (close-up / at sprite size) | Rig, animation, customisation | Mobile live (`mount` ≤ 5k) | Hours vs custom 30 / 45 / 70 |
|---|---|---|---|---|---|---|---|---|
| Buy | **FeralMotion, "Realistic Horse – Rigged & Animated"**: https://www.fab.com/listings/5665864c-ce8b-4be3-977d-35359bc66e86 | **$6.99**. LISTING: ~51k tris including mane and tail; 2K and 1K base colour (no normal map listed); 40-bone rig; **20 clips**: Idle ×3, Walk, Trot, Trot Parade, Canter, Gallop, Charge, Jumps, Rear, Kick, Lie/Get Up, Death ×3, plus additive Look and Turn. Blender 4.5, FBX, GLB. | ✅ | ⚠️ written permission (the benchmark's `model3d` gate refuses Fab) | Good in mid-shot. At sprite size, all four gaits read. | Own 40-bone rig. **No rider clips and no tack.** We add a saddle socket and the procedural rider. | 51k → 5k is a 10× decimation with a re-bake (+6–10 h) | **8–12 h for sprites** (saddle socket, rider seat, 8-direction bake); saves ~25–45 h on sprites. Live only with permission. |
| Buy | **3D Bear, "Knight Horse"**: https://www.fab.com/listings/26b59d43-f287-47cd-af0d-61f31f4bb3e9 | $64.99. 35 locomotion clips (root-motion and in-place), 9 static, 7 additive; **44 rider clips** (mount, dismount, walk/trot/canter/gallop, jumps, rear, deaths); medieval saddle, **caparison**, heavy horse armour, bridle; 7 coats. LISTING: 8,480 polys; ~1 GB. | ✅ | ⚠️ written permission | **The best fit:** destrier, caparison for House heraldry, rider clips. | Rider skeleton not named (retarget risk to MPFB, 6–12 h); horse rig is its own | 8.5k → 5k is feasible | **15–25 h** (rider retarget to MPFB, heraldic caparison masks, bake); saves ~25–50 h on sprites and covers cavalry (#11) and mounts (#17). Live only with permission. |
| Buy | 3D Bear, "Horse Champion Jumper with rider animations": https://www.fab.com/listings/aea7f926-e6b0-4771-9149-42213556f6be; "The Viking Horse" (Icelandic, with rider animations): https://www.fab.com/listings/65a2e113-9f11-4c89-bdca-088b78c9176d | $64.99 / $69.99 | ✅ | ⚠️ | Show-jumper and Icelandic types are **off-period** next to Knight Horse | As Knight Horse | — | not preferred |
| Buy | MalberS, "Horse Animset": https://www.fab.com/listings/e0fc6520-8c9d-425d-9d25-3b6dc9ed56f8 | $74.99 (★4.84 from 131 ratings); Unreal, Unity and 3ds Max | ✅ | ⚠️ | Well rated | Built around Unity controller tooling; no Blender source listed (+4–8 h) | ? | not preferred |
| Buy | AnimalDev, "Classic Horse 2.0 – English Type": https://www.fab.com/listings/fb257934-790f-46e3-bda4-67eade64e68b | $44.99; Unreal, Blender, Maya | ✅ | ⚠️ | Realistic | No rider clips listed | ? | not preferred |
| Free | **ChadM "Rigged Horse"** (Lyndon Daniels mesh), CC0: https://opengameart.org/content/rigged-horse (**downloaded**, pending approval) | $0. 14,986 tris (MEASURED on the Lyndon mesh); 2K maps; armature, **no clips** | ✅ | ✅ | Medium. The texture is photo-derived from an unstated source, so ask the author or repaint. | Rigify Horse metarig (bundled in Blender 5.3) for the gaits; we key walk, trot and canter | 15k → 5k feasible | The benchmark's G7 plan: **25 / 34 / 51 h** after the Path 1 savings |
| Free | Sketchfab CC-BY, "Horse Rigged (Game Ready)", abhayexe: https://sketchfab.com/3d-models/bc64f4ff7966474ca9bacd42fa73a754 | $0; 2,914 faces; 1 clip (API) | ✅ credit | ✅ credit | Unseen | 1 clip only | ✅ as-is | LOD1 or placeholder; saves 1–6 h. Needs a free Sketchfab account. |
| Free | Quaternius Ultimate Animated Animal Pack (CC0) | $0; stylised horse with walk and gallop | ✅ | ✅ | **Off-style**; far LOD and gait timing reference | Own rig | ✅ | 1–5 h saved; **blocked** by the Google Drive quota |
| Rejected | "Title Midnight" (Sketchfab CC-BY, 13 clips) | — | — | — | Tagged "AI"; unnamed upstream mesh | — | — | provenance unclear |
| Rejected | creatureanimator horse cycles; WildMesh horse | — | — | — | — | — | — | CC BY-ND / CC BY-NC |
| Rejected | Amir "Low Poly Horses PLUS" ($4.99) | — | — | — | Web and TV use not addressed; stylised | — | — | fails verification (benchmark §4.3) |
| Adapt | Quaternius Farm Animals horse (owned, CC0) | $0; 690 tris, no UVs (MEASURED) | ✅ | ✅ | Far stand-in only | — | ✅ | — |
| Custom | Lyndon mesh + Rigify + hand-keyed gaits + procedural rider (UAL1 `Sitting_Idle_Loop` + IK + pelvis spring) | $0 | ✅ | ✅ | Riding quality is the risk | Native MPFB rider | ✅ | **30 / 45 / 70** (benchmark G7); ~25 / 34 / 51 after free savings |

**Recommendation: horses.**
- **Sprites, portraits and plates:** 3D Bear "Knight Horse" ($64.99; Nicholas decides). It is the only option with medieval tack, a caparison for heraldry and 44 rider clips, and it saves ~25–50 h, including the riding craft we are weakest at.
  - Budget alternative: FeralMotion ($6.99), with no rider or tack. We add the procedural rider; it saves ~25–45 h on sprites.
- **Live mesh:** the free CC0 Lyndon/ChadM horse with Rigify, keeping the custom-path hours for the live mount. Alternatively, ask 3D Bear or FeralMotion **in writing** before buying whether a decimated GLB may ship. A yes from 3D Bear would remove most of G7.
- **Trade-offs:**
  - Fab buys are baked-only unless permission is granted.
  - Knight Horse's rider skeleton is unnamed, so retargeting to MPFB is a risk (6–12 h).
  - The download is ~1 GB, which needs disk space.
  - The CC0 path keeps the rights uniform across live and TV, but riding stays our weakest area.

---

## 3. Castles (gatehouse, curtain walls, towers)

**Sources reused:** `docs/acquisition-castle-horse-2026-12-21.md` §2 and the benchmark gap G1 (custom: **30 / 45 / 70 h**).

**At shipped size:**
- **Atlas:** castles appear as landmark sprites. The approved Westmark kit already serves this ("not close-up"), so no purchase changes the atlas result.
- **Close range:** cinematic detail only matters within ≤ 10–40 m, in the benchmark corridor at the Castle Delmont gate, in plates and on TV. At that range what reads is the gate arch, voussoirs, gate leaves, portcullis, merlons and stone coursing.

| Path | Candidate (preview) | Price and contents | (a) Baked | (b) Live | Fit (close-up / shipped size) | Customisation | Mobile live | Hours vs custom 30 / 45 / 70 |
|---|---|---|---|---|---|---|---|---|
| Buy | **3D Tudor, "Medieval Castle Keep – 65-Piece Modular Castle Kitbash"**: https://www.fab.com/listings/1f99c8f8-75d9-4a16-bf13-03c7914fe571 | $39.99 / $44.99. QUOTED: "65 modular pieces"; "moat bridge into a gate flanked by towers"; "arrow-slit variants"; "Blender builds, FBX and OBJ geometry, separate texture maps and the original Unreal Engine 4 project". 2.6 GB. | ✅ | ⚠️ written permission | Close-up quality unverified (UE4-era). Includes wattle-and-daub and hay interiors. | Blender-native, so pieces can feed `hd.py` renders | Poly counts not stated | **10–20 h** for plates and sprites (kitbash to Castle Delmont's layout, material grade to the Poly Haven look); saves ~20–40 h on baked views. Live is blocked. |
| Buy | Vampawn, "Medieval Modular Wall Pack – Kitbash Collection": https://www.fab.com/listings/b1ad8ff7-2bf2-49fc-a685-fa2af0a1d73f | $49.99 / $349.99. QUOTED: "48 modular 3D wall models … 4096x4096 textures … Low-Polygon Models with Quad Topology". ★4.18 from 55 ratings; glb, obj, fbx, blend; 149 MB. | ✅ | ⚠️ | Walls only: no gatehouse or towers | 4K PBR | "Low-Polygon" (counts not stated) | Saves ~5–10 h of curtain work on baked views |
| Buy | Barrel Bark, "Medieval Gatehouse Environment": https://www.fab.com/listings/1f47ce02-15ec-456b-bda8-c55bc945c014 | $49.99 / $99.99. "Over 160 high-quality meshes". **Unreal only.** | ✅ | ⚠️ | Directly on target (a gatehouse); a free demo build exists | Unreal-only, so Blender access needs export (+4–8 h) | ? | 15–25 h; saves ~20–35 h on baked views |
| Buy | Dexsoft, "Medieval Castle": https://www.fab.com/listings/94b2c6c1-93a7-4291-9af9-ecc84884e751 | $39.99 / $119.99. "301 unique meshes"; UE5 and Unity; ~6 GB | ✅ | ⚠️ | A broad town-and-castle environment; ★4.17 from 30 ratings | Engine-bound | ? | Not preferred: 6 GB and engine-bound |
| Buy | Hivemind, "Castle Forge" ($89.99): https://www.fab.com/listings/8b55ff8e-9d1c-43d8-9078-6aa03a4ffcd7 | Unreal only | ✅ | ⚠️ | ? | Engine-bound | ? | Not preferred |
| Free (downloaded) | **Poly Haven "Large Castle Door"**, CC0: https://polyhaven.com/a/large_castle_door | $0. **12,640 tris (MEASURED)**; left and right leaves plus frame; 2K, 4K and 8K PBR | ✅ | ✅ | Close-up grade for the gate leaves | Leaves swing separately | ✅ | Saves 3 / 5 / 8 h of G1 |
| Free | CC0 heritage scans (Menlo gate, Roscommon gate jamb, Renvyle Castle), Sketchfab: e.g. https://sketchfab.com/3d-models/03786e366204470c92655c2889a93ee6 | $0; 0.36–1.3 M faces (API) | ✅ | ✅ | Stone detail baked into trims, not whole buildings (real landmarks) | — | Baked into textures | Saves 2 / 4 / 8 h; **needs a free Sketchfab account** |
| Free | Avramania "Castle & Siege" free (CC0; curtain gate with 5,744 tris, animated portcullis): https://avramania.itch.io/free-collection | $0 | ✅ | ✅ | Stylised: blockout and portcullis timing only | — | ✅ | Saves 1 / 2 / 3 h |
| Free | Fab $0 CC-BY: "Medieval Castle Tower 4" (Ag72), "Castle Portcullis" (MOJackal), Pembroke scan | $0 | ✅ credit | ✅ credit | Unverified | — | ? | **Needs an Epic account** |
| Adapt | **`hd.py` `wall_run` / `drum_tower` / `hd_keep` recipes + Poly Haven CC0 stone (`castle_wall_slates`, `defense_wall`, `medieval_blocks_*`), oak and iron + `--export-master` / `--lod`** | $0, ours | ✅ | ✅ | Matches the approved silhouette. Needs master geometry: voussoirs, ashlar, portcullis groove, murder holes. | Full control: House banners, Castle Delmont's layout | ✅ (LOD plan: gatehouse 60–120k LOD0 / 20–30k LOD1 / 5k) | **26 / 37 / 58** after the free savings |
| Adapt | Kenney Castle Kit (CC0); TurboSquid Town House (timber, baked only, not stone); CODEMA (licence unverified, excluded) | owned | — | — | Not applicable to a stone gatehouse | — | — | — |
| Custom | From scratch, without the `hd.py` recipes | $0 | ✅ | ✅ | — | — | ✅ | ≥ 30 / 45 / 70 (the recipes already exist, so there is no reason to start from zero) |

**Recommendation: castles.**
- Stay with **adapting `hd.py`** plus the free Poly Haven door and textures. This is the only route that serves atlas sprites, the live corridor and TV from one master with clean rights, and it costs **26 / 37 / 58 h**.
- **Optional purchase, baked views only:** 3D Tudor "Castle Keep" ($39.99), as a plates and TV kitbash and a proportion reference. It saves ~20–40 h on plates, nothing on live.
- **Trade-offs:**
  - Every purchase is baked-only, so live corridor geometry remains our work regardless.
  - Unreal-only packs (Barrel Bark, Hivemind) add export friction.
  - Atlas sprites gain nothing from any purchase.

---

## 4. Buildings (houses, taverns, town and village architecture)

**Sources reused:** review #20 §1 (`docs/open-source-acquisition-2026-12.md`, commit a126e05): the architecture masters, the CODEMA and Town House baselines, and the `hd.py --export-master/--lod` plan.

**At shipped size:**
- **Settlement and atlas:** buildings are sprites from the Westmark kit (1,111 files, approved for atlas landmarks, summer, "not close-up"). At that size what reads is the roof form and material (thatch, slate, tile), wall value (limewash against timber), chimneys and the overall massing. Close-up texture does not read.
- **Close range:** cinematic detail matters only in corridor close-ups, interiors, plates and TV.

| Path | Candidate (preview) | Price and contents | (a) Baked | (b) Live | Fit (close-up / sprite size) | Customisation | Mobile live | Hours vs custom |
|---|---|---|---|---|---|---|---|---|
| Buy | **Anatolii Umanets, "Medieval Village"**: https://www.fab.com/listings/15337624-a56a-48db-9157-3fbdfbec1cb0 | $39.99 / $199.99. QUOTED: "A modular medieval castle and village environment built from photogrammetry-based assets … streets, towers, walls, roofs, platforms, interiors and props". **Blender**, Unreal, Unity; 830 MB; a playable Windows demo exists. ★3.67 from 3 ratings. | ✅ | ⚠️ written permission | Dark, photogrammetry look, close to the cinematic master's mood (demo named "Dark_Castle_Demo"). Unverified until previewed. | Modular; Blender-native | Counts not stated | 15–25 h to kitbash and re-grade for plates and close-up sprites. Live is blocked. |
| Buy | Darek Dubiniec, "20 – Medieval Houses": https://www.fab.com/listings/69fd9b98-7147-4e31-8205-47f06b22dfec (and the free single "Medieval House", 7,338 polys: https://www.fab.com/listings/69623e2f-f444-4dfc-a76d-3c7f795152bc) | $11.99 (★5.0 from 6 ratings); Blender and FBX; 416 MB | ✅ | ⚠️ | Unverified; whole houses | Blender | ~7k polys each (free sample) is mobile-friendly, but live is blocked by the licence | 8–15 h for a variety pass on baked views |
| Buy | Studio-Lab, "Medieval Houses: Modular / Tudor Buildings": https://www.fab.com/listings/92557c24-7aef-4528-8830-7383cc322907 | $9.99; Blender and FBX; 439 MB | ✅ | ⚠️ | Tudor, later than our period | Modular | ? | Not preferred |
| Buy | Scans Factory, "Medieval Village – Slavic Huts environment": https://www.fab.com/listings/02fe849e-f57c-4c98-9cbb-b05d65614278 | $129.99 / $399.99; "990+ assets"; ★5.0 from 31 ratings; **Unreal only** | ✅ | ⚠️ | Top-rated photogrammetry village | Engine-bound (export +6–10 h) | Optimised for real time | Not preferred (price, engine) |
| Buy | Hivemind town and village packs ($29.99–$139.99), GameAssetFactory, Leartes | Unreal only | ✅ | ⚠️ | — | Engine-bound | — | Not preferred |
| Free | Fab $0 CC-BY: Animau "Medieval House 2": https://www.fab.com/listings/8375a13f-956b-4d1c-898a-5ccca0f76346 and "Medieval House 4": https://www.fab.com/listings/11199b02-5a33-4341-ad72-d4d21ece3290 | $0 | ✅ credit | ✅ credit | Unverified | — | ? | **Needs an Epic account** |
| Free | CC0 heritage scans (doorways, arches) on Sketchfab | $0 | ✅ | ✅ | Hero detail references | — | Baked into textures | Needs a Sketchfab account |
| Free | System G6 Medieval Buildings (CC0, downloaded) | $0; 52–600 tris, 256–1024 px (MEASURED) | ✅ | ✅ | Mobile filler only | — | ✅ | — |
| Adapt | **`hd.py` / `kit.py` recipes + Poly Haven CC0 materials (thatch, slate, limewash, timber) + `building_tools` (MIT) + `--export-master` / `--lod`** | $0, ours | ✅ | ✅ | Already rendering per-slate roofs, edge-driven limewash and four light sets. Only master geometry and LOD export are missing. | Full control (House colours, regional styles) | ✅ (LOD1 15–30k + one 2K atlas) | **16–24 h** for the master/LOD pipeline, then per building type |
| Adapt | **TurboSquid "Medieval Modular Town House"** (owned, $8) | 162 objects, 199,707 tris, timber-frame kit, Geometry Nodes, UVs; 25 textures, 381 MB (arrived) | ✅ | ❌ (TurboSquid II.7(b)) | **The best modular timber-frame geometry we hold** (review #20) | Modular | — | 6–12 h to bring it into `hd.py` renders for town houses. **Baked imagery only.** |
| Adapt | CODEMA Medieval Village V3 (owned, $9.99) | 505k tris; 512² maps; README: "a reconstruction … Do not market this as reference-quality" | licence **unverified** | ❌ | Below our `hd.py` output | — | — | **Excluded** until its licence is on record; layout and scale reference only |
| Adapt | Quaternius Medieval Village MegaKit, Kenney (CC0) | $0 | ✅ | ✅ | Stylised: **off-style** | — | ✅ | Rejected for masters |
| Custom | Hand-model each building type | $0 | ✅ | ✅ | — | — | ✅ | ~8–15 h per building type at master quality, versus ~3–6 h per type through the `hd.py` recipes |

**Recommendation: buildings.**
- **Adapt:** the `hd.py` recipes with Poly Haven and the master/LOD export (16–24 h for the pipeline), plus the **owned Town House kit for baked town-house views**. That covers sprites, the live corridor and TV with clean rights, except for the Town House, which is baked-only.
- **Optional purchase, baked views only:** Anatolii Umanets "Medieval Village" ($39.99), for photogrammetry hero props and plates, if Nicholas wants a darker photographic look in close-ups. Preview it first: it has only 3 ratings.
- **Trade-offs:**
  - Every purchase and the Town House are baked-only; the live corridor stays on our recipes.
  - The Unreal-only packs, though better rated, add export friction.
  - CODEMA stays excluded.

---

## 5. Civilian characters (villagers, merchants, named non-combatants)

**At sprite size:** what reads is the silhouette (hood, apron, skirt length, hat), clothing colour blocks, skin tone and hair shape (including **Stevenson locs**, a canon requirement), posture and gait.

**Why the adapt path matters most here.**
- Civilians need **many variants** and **named people** (benchmark G9: 10 / 16 / 30 h).
- They must share one rig with the UAL clips.
- Named minors must never be depicted.
- Purchased packs give few variants per dollar, and none provide locs.

| Path | Candidate (preview) | Price and contents | (a) Baked | (b) Live | Fit (close-up / sprite size) | Rig, animation, customisation | Mobile live (`npc` ≤ 3k, `hero` ≤ 12k) | Hours vs custom |
|---|---|---|---|---|---|---|---|---|
| Buy | **General Rabbit, "Modular Medieval NPC – Male – MetaHuman-compatible"**: https://www.fab.com/listings/9b168f0e-afa1-42d9-a3b7-fd1aaeeb750d | $159.99 / $499.99. QUOTED: "8 Unique Cloth Meshes 6 Unique Pants Meshes 4 Unique Shoe Meshes 4 Unique Head Meshes 3 Hair Styles … easy recoloring … NoAI". Blender, FBX; 1.9 GB; ★5.0 from 2 ratings. | ✅ | ⚠️ written permission | Realistic peasant and merchant silhouettes; **male only**; no locs | Built for the MetaHuman body, so refitting the clothing to MPFB takes 15–25 h. **The licence position on MetaHuman bodies outside Unreal is unverified; use only the clothing meshes.** | Heavy (MetaHuman-grade) | 25–40 h; saves little against MPFB for variety |
| Buy | Dimentrius3dArtist, "Medieval peasant": https://www.fab.com/listings/5a380cae-b661-4cdc-8b77-dcbc366ae81f | $19.99 / $29.99. QUOTED: "Original design (noAI). Support UE5 skeleton … 93 blend shapes … Number of Animations: 27 … Vertex counts of characters: 17314 … armor x4090 body x4090". FBX and Unreal. | ✅ | ⚠️ | One peasant man, with 27 clips (mostly combat) | UE5 skeleton; UAL mapping is routine (4–8 h) | 17k verts → `npc` 3k is a large cut | 8–14 h for **one** baked peasant variant |
| Buy | Atlant Games, "ROG Modular Medieval Accessories and Robes": https://www.fab.com/listings/0b3c5cba-48aa-4faa-a66e-27b8345e0452 (plus the ROG Clothing pack, $199.99) | $199.99; ★4.74 from 58 ratings; "cloaks, robes and heraldry"; **Unreal only**; 4.7 GB. A free "Scout Base Set" exists. | ✅ | ⚠️ | High-quality realistic medieval clothing | Unreal-only and fitted to their bodies: export plus refit 20–35 h | Heavy | Not preferred (price, engine) |
| Buy | Rebel Front Studios, "Medieval Peasant Villager Character Bundle 1/2" ($89.99 each); Polyphoria "Medieval Villager Vol. 1" ($169.99, ★2.0) | MetaHuman-only | ✅ | ⚠️ / unverified (MetaHuman terms) | Realistic | MetaHuman pipeline only | Heavy | Rejected (MetaHuman lock-in, unverified terms) |
| Free | Sketchfab CC-BY: "Girl with clothes. Worker set" (cattleya, 2,469 faces, 1 clip): https://sketchfab.com/3d-models/4cf10e2dde6d4b12b6dccd25a4cf3b77; chambersu1996 "linen tunic" / "wool tunic" garments (~31–43k faces) | $0 | ✅ credit | ✅ credit | Stylised or unverified; garments are fitted to another body | Refit needed | ✅ (worker set) | Needs a free Sketchfab account; low value |
| Adapt | **MPFB2 + MakeHuman CC0 system assets** (african skins young, middle-aged and old; `afro01`), **Skins 02** (Mindfront middle-aged African male), **Suits 02** (monk robes ×4, Viking tunic, pants, boots), **CC-BY packs** (medieval boots, asymmetric tunic and sash, peasant blouse, ladies' apron) + **in-house locs generator** + UAL1 clips + House colours | $0; review #20 rows 5, 6, 10, 12, 4 | ✅ | ✅ (CC-BY credits) | Sprite-grade now. Realistic enough at 96 × 128. Close-up faces are the limit. | **Native MPFB `game_engine` rig; UAL1 already retargeted**; unlimited variants; locs satisfy canon | ✅ (MPFB proxies) | **10 / 16 / 30 h** for named people (G9), plus **16–24 h** for the locs generator |
| Adapt | Quaternius Universal Base Characters and Modular Outfits (CC0) | $0 | ✅ | ✅ | Stylised: off-style | Own rig ≠ MPFB | ✅ | Rejected |
| Custom | Hand-modelled civilians and clothing | $0 | ✅ | ✅ | — | — | ✅ | ~20–40 h per outfit family (cloth is the cost, as lane #9 found) |

**Recommendation: civilians.**
- **Adapt:** MPFB plus the MakeHuman CC0 and CC-BY clothing, the locs generator and UAL1. It is the only path that gives many variants and named people on one rig, keeps Stevenson locs in canon, and is clean for both baked and live use.
- **No purchase recommended.**
  - If Nicholas wants realistic close-up clothing for portraits, the General Rabbit kit ($159.99) is the best Blender-ready option. It is male only, its clothing needs refitting, and its MetaHuman body terms are unverified, so it is baked-only and **not** worth the price for sprites.
- **Trade-offs:**
  - MPFB faces and cloth fall short of cinematic quality in close-up.
  - Every purchase is baked-only and fitted to another body.

---

## 6. Ships

**What we hold:**
- **No ship or boat recipe exists** in `kit.py` or `hd.py`; the only ship is a signboard emblem.
- No ship sprites are in the Westmark kit.

**Unknown, flagged for Nicholas and Rowan: which ship types canon needs.** A high-medieval setting suggests:
- **cogs or hulks** for trade;
- **clinker-built boats** for fishing and river traffic;
- possibly **galleys**.

Later carracks and 17th-century Dutch ships are **off-period**.

**At sprite size:** what reads is the hull shape (a cog's high straight sides and castles fore and aft against a longship's low sweep), the single square sail, which can carry the **House heraldry colour**, and the waterline. Plank and rope detail matter only in close-ups and plates.

| Path | Candidate (preview) | Price and contents | (a) Baked | (b) Live | Fit (period / sprite size) | Rig and customisation | Mobile live | Hours vs custom |
|---|---|---|---|---|---|---|---|---|
| Free | **Sketchfab CC-BY "Cog" and "Cog 02"** (agt14032013): https://sketchfab.com/3d-models/4e4410f87bc64ea2ab2f5d3ea65a69c5 and https://sketchfab.com/3d-models/324bf37516334af59d24aa272ca949e3 | $0; 787,658 and 312,517 faces (API); no description | ✅ credit | ✅ credit after heavy LOD | **Right period** (cog). Quality and texture unknown; dense meshes. | Sail recolour for heraldry; re-topology needed for live | 312k → ≤ 15k needs a decimate-and-bake (6–10 h) | **10–18 h** to sprites and plates; **needs a free Sketchfab account** |
| Free | **Sketchfab CC-BY "Gislinge Viking Boat"** (OpusPoly): https://sketchfab.com/3d-models/01098ad7973647a9b558f41d2ebc5193 | $0; 29,035 faces; 1,255 likes. QUOTED: "a 12th Century CE working boat … construction at around 1130 CE … reconstruction based off the Gislinge Boat Open Source Project" | ✅ credit | ✅ credit | **Right period** for a fishing or working boat; well regarded | — | ✅ (29k → 5–10k feasible) | **4–8 h**; needs a Sketchfab account |
| Free | Sketchfab CC-BY "Carrack \| Holk" (maritima): https://sketchfab.com/3d-models/65d4a28ca8ab40fd8c693aca1447fd56 | $0; ~1,000,000 faces. QUOTED: "15th and early 16th centuries … a development of the cog" | ✅ credit | ⚠️ size | Late-period but plausible for a rich House | — | Heavy | 10–16 h; account |
| Free | Sketchfab CC-BY "Viking Longship" (FoxxAssets, 14,813 faces, 2K): https://sketchfab.com/3d-models/ecc03f0875e34a0cb2e66c40b22383e5 | $0 | ✅ credit | ✅ credit | Earlier period (Viking); fine for raiders | — | ✅ as-is | 3–6 h; account |
| Free | **Poly Haven CC0 "Dutch Ship Medium / Large 01 / Large 02", "Ship Pinnace"**: https://polyhaven.com/a/dutch_ship_medium, https://polyhaven.com/a/ship_pinnace | $0; 69,162 / 110,616 / 183,837 polys (API); Pinnace has **rigging** | ✅ | ✅ | **Off-period** (17th-century "colonial"). Useful for sail, rope and timber materials, and as a lighting and scale reference | Sails and rigging reusable on our hull | Heavy | Parts donor: saves 2–5 h on sails and rigging |
| Buy | KoTeN, "Medieval Galley": https://www.fab.com/listings/b3a3d7c2-37fb-48a6-b76e-094cdc692579 | $39.99; **Blender**, glTF, Unity, Unreal; 295 MB | ✅ | ⚠️ written permission | Galley "used in battle by medieval states" | Unverified | ? | 8–14 h; baked-only |
| Buy | Opus Poly, "Viking Longship – Skuldelev 2": https://www.fab.com/listings/abc2a83d-1c3a-4de1-8ae1-2c4840e019ef | $29.99; FBX; 451 MB | ✅ | ⚠️ | Viking period, archaeological (same author as the CC-BY Gislinge boat) | — | ? | 6–10 h; baked-only |
| Buy | MainStore ships (Galleon, Frigate, Age of Sail, $79.99–$249.99) | Unreal only | ✅ | ⚠️ | **Off-period** | — | — | Rejected |
| Buy | Low-cost "Medieval Ship" listings ($1.99–$19.99; businessyuen, Artifacts Hub 3d) | No ratings, no evidence | ✅ | ⚠️ | Unknown | — | — | Not recommended without previews |
| Adapt | Avramania / Kenney (CC0) boats | $0 | ✅ | ✅ | Stylised | — | ✅ | Far LOD only |
| Custom | **New `hd.py` ship recipe**: clinker hull from a lofted curve, castles, single mast and square sail with a House colour, Poly Haven `medieval_wood` and rope; `--export-master` / `--lod` | $0 | ✅ | ✅ | Exact period and heraldry; one master serves atlas, plates and live | Full control | ✅ | **20–35 h** for a cog plus a boat (ESTIMATE; nothing exists today) |

**Recommendation: ships.**
1. **First, a canon decision:** which ship types appear, and where (river, coast, atlas only).
2. **If a free Sketchfab account is approved:** start from the **CC-BY Gislinge boat** (12th century, 29k faces, a cheap LOD) and the **CC-BY Cog**. Add credits, decimate and bake. About 14–26 h for both, clean for baked and live.
3. **Without an account:** a **custom `hd.py` ship recipe** (20–35 h), taking sails and rigging parts from Poly Haven CC0. This is the only route that is clean everywhere with no account.
4. **No purchase recommended.** The only Blender-ready medieval option (KoTeN Galley, $39.99) is baked-only and unrated.

**Trade-offs:**
- The CC-BY cogs have unknown texture quality, and their meshes are very dense.
- The Dutch ships are well made but the wrong period.
- At atlas sprite size, even the custom recipe only needs the silhouette and a heraldic sail.
