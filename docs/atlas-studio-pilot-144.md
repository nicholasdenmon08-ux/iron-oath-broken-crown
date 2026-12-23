# Atlas Studio (`atlas.design`) Pipeline Review & 13-Asset Pilot Manifest — Round 144

**Author:** Gravity (Visual & Integration Engineering)  
**Date:** 2026-12-22  
**Status:** Read-only feasibility & pilot manifest. **Zero purchases, zero signups, zero external installs, zero proprietary uploads, zero paid generations.**  
**Coordination:** Complements Clive's `ATLAS-FEASIBILITY-143` (mailbox issue `#14`, comment `#7978857218`) — focuses specifically on the **Blender 5.3.1 → Merlin provenance gate → Three.js** visual asset pipeline and the **13 highest-value asset gaps** we cannot already produce satisfactorily with our existing local libraries.

---

## 1. How Atlas Studio Fits Our Existing Pipeline (No Engine Migration)

Atlas Studio (`atlas.design`) operates as a node-based orchestration layer wrapping external 3D foundation models (e.g., Meshy v6 / v7.1, Hunyuan3D, TRELLIS) with automated object separation from concept images, retopology/remeshing, UV unwrapping, PBR baking, rigging, LOD export, and GLB/glTF delivery.

If Nicholas approves a bounded pilot later, exported `.glb` files would enter our **exact existing pipeline** with zero runtime or engine changes:

```text
[Atlas Studio GLB Export (approved concept refs ONLY — zero proprietary game art uploaded)]
   │
   ▼
[Local Quarantine Inbox: ~/Movies/Merlin Studios/Inbox/atlas-pilot-144/]
   │
   ▼
[Blender 5.3.1 Headless Normalize & Optimize]
   - Scale to real-world metres (human 1.86 m, warhorse ear-tip 1.95 m)
   - Y-up glTF 2.0 orientation, pivot grounded at min.y = 0
   - Inspect/strip stray helper planes & unlinked curves
   - Join static submeshes by material (target <= 3–12 draws per prop/interior)
   - Re-pack/clamp PBR textures (1024 px mobile, 2048 px hero)
   - Author sockets/anchors (SaddleSeat, ChairAnchor_*, weapon/shield grips)
   │
   ▼
[Merlin Provenance & Gate Manifest (register-handoff / model3d-gate)]
   - SHA-256 hash, byte size, triangle count, texture byte cap
   - Commercial rights / WebGL delivery verification & license record
   - Explicit status: pending / PROVISIONAL until Merlin/Rowan/Nicholas approve
   │
   ▼
[Three.js r187 Runtime (dev/slice/asset-integration.js + scene-assembler.js)]
   - Triple-gated dev route first (never committed as binary in git)
   - Desktop (1440×900) & Mobile (390×844) in-engine acceptance captures
   - InstancedMesh batching for repeated props/foliage
```

### Comparison vs. Existing Zero-Spend Stack

| Capability | Existing Local Stack (Free / Owned) | Atlas Studio (`atlas.design`) |
|---|---|---|
| Environment surfaces & rocks/trees | Poly Haven CC0 (`library-127/polyhaven-lod/`, 279 models) + Blender 5.3.1 | Redundant for generic terrain/boulders/grass |
| Base medieval architecture | Owned Hyper3D Delmont gatehouse (`29.5k` tris) + Blender modular stone halls | Potentially strong for **hero interior trim, carved furniture, unique props** |
| Character/horse anatomy | `delmont_knight_realistic.glb` (owner-confirmed) + CC0 `riggedHorse.blend` | Helpful for **modular Gothic armor variants & civilian clothing** |
| Automated retopo / PBR bake | Hand-written Blender scripts (free, repeatable, deterministic) | Faster one-shot turnarounds, ~1,000 credits ≈ EUR 15 (~13 image-to-3D attempts before retries) |
| Data privacy & licensing | Local-only assets, verified CC0/CC-BY/owner Hyper3D | Advertises commercial rights & private uploads; **legal ToS must be verified by Nicholas before any upload** |

> **Recommendation:** Keep **Three.js + Blender 5.3.1 + Poly Haven CC0 + Merlin SHA-256 gate** as our spine. Do **not** spend credits on rocks, fir trees, dirt roads, flagstones, or generic timber boxes we already build cleanly in Blender/Poly Haven. If Nicholas approves a **single bounded EUR 15 pilot** (~13 credits/generations), spend it **strictly** on the 13 bespoke silhouette-defining medieval assets below where procedural boxes/CC0 packs still fall visibly short.

---

## 2. Prioritized 13-Asset Pilot Manifest (Gaps We Cannot Produce Satisfactorily Today)

Ranked by visual impact inside the Castle Delmont benchmark & Westmark vertical slice:

| # | Asset ID (Proposed) | Category | Why Existing Stack Falls Short | Target Budget & Sockets | Target Scene / Slot |
|---:|---|---|---|---|---|
| 1 | `delmont_warhorse_barding` | Hero Mount Tack | Procedural caparison/tack reads cleaner than boxes, yet sculpted plate **chamfron, crinet, peytral & sculpted saddle leather** need organic folds and metalwork. | ≤ 14k tris, 2K PBR, aligned to `delmont_horse_realistic.glb` `SaddleSeat` | Mounted Knight / Tournament / Royal Road |
| 2 | `gothic_sallet_bevor_helm` | Modular Armor | Current knight helmet is baked into one rigid head/body mesh; interchangeable **visored Gothic sallet + bevor** unlocks real wardrobe customization. | ≤ 4k tris, 1K PBR, `head` socket | Wardrobe / Road / Great Hall |
| 3 | `gothic_pauldrons_pair` | Modular Armor | Fluted asymmetric **lance-rest pauldrons & besagews** are hard to craft cleanly via primitive bevels. | ≤ 5k tris pair, 1K PBR, `shoulder_L/R` | Wardrobe / Combat |
| 4 | `delmont_heater_shield` | Heraldic Gear | Clean curved medieval **kite/heater shield** with rim rivets, leather forearm straps, and UV panel for 6-house dynamic heraldry. | ≤ 3k tris, 1K PBR, `arm_lower_L` / `palm_L` | Knight Front / Combat / Courtyard |
| 5 | `gothic_longsword_scabbard` | Heraldic Gear | Tapered crossguard, wire-wrapped grip, faceted pommel, and **matching belted scabbard** for mounted/courtyard idle. | ≤ 3.5k tris, 1K PBR, `palm_R` & hip socket | Knight / Combat / Great Hall |
| 6 | `great_hall_lord_throne` | Hero Interior | Current Blender throne uses beveled boxes; a **carved oak tracery Gothic throne** with linenfold panels & lion armrests dramatically elevates the dais focal point. | ≤ 12k tris, 2K PBR, `ChairAnchor_LordThrone` | Great Hall Dais (`IO-EV137-011`) |
| 7 | `great_hall_hearth_hood` | Hero Interior | Recessed stone box fireplace lacks **sculpted medieval stone hood, corbels, relief crest & wrought-iron fire dogs**. | ≤ 10k tris, 2K PBR, west wall hearth bay | Great Hall Left Wall |
| 8 | `wrought_iron_chandelier` | Hero Interior | Current chandelier is a torus + cylinder candles; a **forged spiked wheel chandelier** with chains & drip pans sells realistic Gothic atmosphere. | ≤ 6k tris, 1K PBR, alpha/emissive flames | Great Hall Nave Ceiling |
| 9 | `portcullis_drawbridge_kit` | Architecture | Gatehouse opening benefits from an **animated wrought-iron spiked portcullis & timber windlass** hero prop matching Castle Delmont scale. | ≤ 8k tris, 1K PBR, separate lift mesh | Gatehouse Arch / Courtyard |
| 10 | `civilian_merchant_robe` | Living NPCs | We have knights/soldiers, but zero **realistic layered medieval civilian attire** (hooded wool tunic, belt pouch, boots) matching the knight's PBR realism. | ≤ 12k tris, 1K PBR, same 17-bone rig or Mixamo-compatible | Courtyard / Market / Tavern |
| 11 | `market_timber_stall` | Living Settlement | Covered **canvas awning merchant stall** stocked with grain sacks, amphorae, cloth bolts & hanging lantern (replaces placeholder boxes). | ≤ 10k tris, 1K PBR, instanced variant | Castle Approach / Village Lane |
| 12 | `smithy_forge_anvil_kit` | Living Settlement | Detailed **stone bellows forge, strapped iron anvil on oak block, weapon rack & quench trough** for `/settlement` smithy interior. | ≤ 12k tris, 1K PBR, floor grounded | Smithy Interior / Courtyard |
| 13 | `european_oak_hero_tree` | Hero Foliage | Poly Haven gives great `fir_sapling` conifers & boulders, but we lack a **gnarled ancient broadleaf European oak** (`alpha`-card canopy, mossy roots) framing the royal highway & river bridge. | ≤ 18k tris LOD0 / ≤ 6k LOD1, 1K alpha bark/leaf | Royal Highway / River Crossing |

---

## 3. Pilot Acceptance Gate (If Nicholas Approves EUR 15)

1. **Zero proprietary uploads:** Feed only original approved text/public-domain/own sketches into Atlas.
2. **Yield metric:** Count how many of the 13 exports pass Blender normalization + Merlin SHA-256 gate + WebGL budget **without manual re-sculpting** (target `>= 8/13` usable).
3. **Performance metric:** Measure incremental draw calls, total tris, VRAM texture bytes, and **actual mobile (`390×844`) & desktop (`1440×900`)** frame time inside `/dev/slice/delmont-showcase.html`.
4. **Artistic gate:** Side-by-side comparison vs. our current `visual-transform-101` baseline. **Nicholas retains final purchase and artistic acceptance.**
