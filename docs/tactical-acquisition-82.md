# TACTICAL-ACQUISITION-82 — Free CC0 Military Asset Inventory & Crowd Rendering Evaluation

> **Status:** Research, Zero-Duplication Merlin Inventory & Private Benchmark Engine Complete (queued behind priority RC-77/78/79; zero paid assets, zero production deploy, zero unapproved artwork published).

---

## 1. Existing Verified Inventory vs Missing CC0 Gaps (Zero Duplicate Downloads)

Checked all **77 SHA-256-verified CC0-1.0 GLBs** in [dev/slice/models.json](../dev/slice/models.json) against Nicholas's target Quaternius CC0 sources:

| Source / Pack | License | Already Owned? | Action / Coordination with Merlin |
|---|---|---|---|
| **Quaternius — Lowpoly Animated Knight** (`https://quaternius.com/packs/knightcharacter.html`) | `CC0-1.0` | **YES** (`free-quaternius-lowpoly-animated-knight/quaternius_knight.glb`, `5,058 tris`, `657 KB`, SHA-256 `3cd6f3010bce`) | **Reuse directly — DO NOT re-download.** |
| **Quaternius — Universal Animation Library** | `CC0-1.0` | **YES** (already retargeted onto all 9 `slice27d-g6-walk-r5/*.glb` bodies) | **Reuse directly — DO NOT re-download.** |
| **System G6 — Modular RPG Characters** (`slice27d-g6-walk-r5` + `slice27b-g6-crowd`) | `CC0-1.0` | **YES** (`17` verified GLBs: `g6_male_loadout`, `g6_{male,female}_guard_heavy`, `g6_{male,female}_soldier_medium`, villagers, `2,794–3,776 tris`) | **Reuse directly** for heavy infantry, spearmen, levies, skirmishers, and commander rig. |
| **Quaternius — Farm Animals (Horse)** (`free-quaternius-farm-animals-horse/quaternius_horse.glb`) | `CC0-1.0` | **YES** (`690 tris`, `330 KB`, `28` joints, `6` clips, SHA-256 `bf0a4232392a`) | **Reuse directly** for cavalry wedges & columns. |
| **Kenney Castle Kit 2.0** (`32` pieces) + **Quaternius Medieval Village** (`22` pieces) | `CC0-1.0` | **YES** (flags, long banners, gates, towers, walls, carts/props) | **Reuse directly** for realm banners, siege battlefield props, and fortifications. |
| **Quaternius — Modular Character Outfits: Fantasy** (`https://quaternius.com/packs/modularcharacteroutfitsfantasy.html`) | `CC0-1.0` | **MISSING** (12 outfits / 62 modular `.glTF` parts: knight plate/pauldrons/helmets, ranger/archer tunics, 3 color variants, Humanoid rig compatible with Universal Animation Library) | **Acquire ONCE via Merlin Inbox (zero cost)** when unsandboxed network pass runs; record exact version, `.glTF` conversion, and SHA-256 in `dev/slice/models.json`. |
| **Missing dedicated weapon meshes** (longbow, crossbow, pike/halberd, kite/tower shield, battering ram) | `CC0-1.0` | **MISSING** (`g6_male_loadout` currently carries 1H sword, 2H sword, and round shield only) | Check Merlin's Seagate/Inbox archives first before downloading Quaternius free CC0 Medieval Weapons Pack (`.glTF`); zero paid packs. |

---

## 2. Three.js Crowd Rendering Evaluation (`SkinnedMesh` vs `InstancedMesh + Baked Animation / VAT`)

Implemented & evaluated in [dev/slice/tactical-crowd-bench.js](../dev/slice/tactical-crowd-bench.js) across **`25`, `100`, `500`, and `1,000`** authoritative troops (with pooled parabolic arrows, 4 heraldry banners, and strict **`soldierScale === 1.0`** invariant — **ranks and files scale, never individual soldier size**):

| Troop Scale | Strategy | Mobile (`rendered` / `drawCalls` / `estTris`) | Desktop High (`rendered` / `drawCalls` / `estTris`) | Budget Verdict |
|---:|---|---|---|---|
| **25** | Instanced + Baked VAT | `25` / **`8`** / `~34k` | `25` / **`8`** / `~42k` | **PASS (1:1 exact)** |
| **25** | Skinned per soldier | `25` / `35` / `~97k` | `25` / `35` / `~97k` | Fails mobile draw cap |
| **100** | Instanced + Baked VAT | `100` / **`8`** / `~126k` | `100` / **`8`** / `~161k` | **PASS (1:1 exact)** |
| **100** | Skinned per soldier | `100` / `121` / `~382k` | `100` / `121` / `~382k` | Fails mobile & standard |
| **500** | Instanced + Baked VAT | `120` / **`8`** / `~151k` | `450` / **`8`** / `~722k` | **PASS (`O(1)` draw calls)** |
| **500** | Skinned per soldier | `120` / `144` / `~458k` | `450` / `524` / `~1.71M` | Fails all tiers |
| **1,000** | Instanced + Baked VAT | `120` / **`8`** / `~151k` | `450` / **`8`** / `~722k` | **PASS (`O(1)` draw calls)** |
| **1,000** | Skinned per soldier | `120` / `144` / `~458k` | `450` / `524` / `~1.71M` | Fails all tiers |

### Architecture Decision
- **Rank-and-file soldiers (25–1,000+ troops):** Use **`THREE.InstancedMesh` + Baked Vertex Animation Textures (VAT) / keyframe pose buffers** (`8` total draw calls regardless of army size, per-instance `setColorAt` realm livery, per-instance staggered `animPhase` so troops don't move in robotic lockstep, and 3-band distance LOD).
- **Commanders & single-combat heroes:** Use full `SkinnedMesh` (`g6_male_loadout` + `quaternius_horse`) with equipped gear slots (`extras.io_slot`) and heroic ability FX (`<= 2–4` skinned heroes per battle).
- **Losses & Reinforcements:** Mutate only `instancedMesh.count` and rear/flank slot matrices — zero GPU buffer reallocation, `soldierScale` remains fixed at `1.0`.
