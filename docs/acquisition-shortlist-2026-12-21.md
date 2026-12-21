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
