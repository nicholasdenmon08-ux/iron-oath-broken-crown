# Gravity Asset Library Audit (Lane 4 — Existing Local Assets & Metadata)

Generated `2026-12-22` (Gravity, `antigravity-standby`). **Read-only audit — zero downloads, zero spend, zero deletions, zero promotions to approved.**

All items below remain **UNAPPROVED** unless explicitly marked otherwise (`2/30` equipment items release-approved via `coordination/equipment-render-manifest.json`). Listing is never approval: Rowan/Merlin approve assets; Nicholas gives final artistic acceptance.

## Summary Totals (Existing Disk Only)
- **Local Inbox manifest (`ASSET-MANIFEST-2026-12-21.json`):** `263` items (`2,655.4 MB`):
  - **By category:** `textures-pbr` (`53`), `buildings-props` (`46`), `vegetation` (`33`), `buildings` (`26`), `ships` (`17`), `textures-pbr (armour/clothing)` (`15`), `knights-soldiers` (`14`), `3d` (`14`), `castles` (`13`), `lighting-hdri` (`12`), `derived` (`12`), `horses` (`5`), `civilians` (`3`).
  - **By licence:** `CC0 1.0` (`191`), `CC0` (`45`), `CC-BY 3.0` (`13`), `CC-BY 4.0` (`7`), `see source` (`7`).
- **External archive copy:** `/Volumes/Seagate Backup Plus Drive/Iron Oath/Assets/{originals,optimized,approved}` — verified copy-only archive (`275 GiB` free / `931 GiB`). `approved/` remains empty until approvals are copied in.
- **Sketchfab comparison sheets (`Inbox/sketchfab-2026-12-21/sheet-*.md`, metadata only — NOT downloaded):** `620` qualifying `CC0`/`CC BY 4.0` candidates across 9 sheets.

## Classification by Required Role

| Role | Local Disk (Existing, UNAPPROVED unless noted) | Rig / Quality Tier | Rights & Safety | Sketchfab Sheet Metadata (NOT downloaded) | Gap / Merlin Priority |
|---|---|---|---|---|---|
| **Knights & soldiers** | `knight_rigged_lod0.glb` / `knight-sprites46/body.png` (**APPROVED appearance**, 2/30 wardrobe items); `system-g6-modular-rpg-characters` (`CC0`); `quaternius-lowpoly-animated-knight` (`CC0`); `psx-medieval-soldier` (`CC0`); `low-poly-knight-defecaterainbows` (`CC0`); `animated-knight-botanic` (`CC-BY 3.0`); `armored-knight-piacenti` (`CC-BY 3.0`); `brigand-anthonymyers` (`CC-BY 3.0`) | Approved knight is Hero (being re-decimated + tabard fixed in Claude `#61`); G6/Quaternius/PSX are Tier C low-poly ref only | **QUARANTINED — DO NOT USE:** `knight-rigged-mid-poly` (rights uncleared). `CC-BY 3.0` requires attribution. | `sheet-knights.md`: `90` (`30` rigged/likely, `1` CC0 / `89` CC BY 4.0); `sheet-warriors.md`: `90` (`28` rigged/likely, `90` CC BY 4.0) | Good coverage; `#61` addresses knight beauty limit. |
| **Merchants** | *None standalone on disk* | — | — | `sheet-civilians.md`: `3` keyword hits (metadata only) | **GAP — Merlin priority** (realistic merchant/trader rigs or portraits) |
| **Farmers & peasants** | `peasant-0` (`CC0` — **Blender verified: `303,580` polys, `0` bones, HEAD-ONLY SCULPT, NOT a full body!**); `villager-germany-low-poly` (`CC-BY 3.0`); G6 `g6_{male,female}_villager_{a,b}.glb` (`CC0`) | `peasant-0` unusable as body; G6 low-poly ref only | `CC0` / `CC-BY 3.0` (credit required) | `sheet-civilians.md`: `6` keyword hits (`70` total civilians, `27` rigged/likely) | **Full gap** — no cinematic-grade peasant/farmer body on disk |
| **Blacksmiths** | *No character on disk* (buildings only: `medieval-blacksmith`, `medievalblacksmith1`) | — | — | `sheet-civilians.md`: `2` character hits; `sheet-buildings.md`: `Asset Pack - Blacksmith Equipment` (`CC BY 4.0`, `37k` faces) | **GAP — Merlin priority** |
| **Tavern owners / barkeeps** | `bartender` (`CC0` — **Blender verified: `1,950` polys, `62` bones, full-body A-pose rigged female tavernkeeper!** Legacy internal material renders clay-white; ready for AmbientCG 2K fabric texturing) (building: `medieval-tavern`) | Cleanest existing civilian rig on disk (`62` bones, `1.95k` polys) | `CC0` | `sheet-civilians.md`: `1` character hit; `sheet-buildings.md`: `10` tavern prop/building hits | **Ready for material pass / Merlin review** |
| **Clerics, monks, priests & nuns** | *None on disk* | — | — | `sheet-clergy.md`: `40` (`7` rigged/likely, `4` CC0 / `36` CC BY 4.0; e.g. `Monk Circle Walking`, `Sleepy Monks Model Unrigged And Rigged`) | **GAP — Merlin priority** |
| **Witches, sorcerers & mages** | *None on disk* | — | — | Only **`3`** keyword hits across all 9 sheets (e.g. `Cultist Mage`, `CC BY 4.0`, `3.1k` faces, `4` anims) | **MAJOR GAP — Merlin priority** (no grounded dark-medieval witch/sorcerer/herbalist/alchemist) |
| **Horses & mounts** | `chadm-rigged-horse` (`CC0 1.0` — **Blender verified: `7,558` polys, `19` bones, well-proportioned rigged horse!** Legacy white clay material, ready for coat bake); `realtime-ranchers-horse` (`CC0 1.0`); `horse` (`CC0`); `quaternius-farm-animals` (`CC0 1.0`); `waylow-horse-rig-alex` (`CC-BY 3.0`); `pony-horse` (`CC-BY 3.0`); `horse-lowpoly` (`CC-BY 3.0`); `saddle-with-bedroll` (`CC-BY 3.0`); `3d-horse-rigged-laking-textures` (`CC-BY 3.0`) | **`chadm-rigged-horse` far stronger than Quaternius low-poly** (`7.5k` polys, `19` bones) | `CC0` / `CC-BY 3.0` (credit required) | `sheet-horses.md`: `40` (`34` rigged/likely, `40` CC BY 4.0; e.g. `Horse Rigged(Game Ready)` `2.9k` faces, `Animated Rigged Horse With Saddle` `32k` faces) | **Texture/review `chadm-rigged-horse` before any new horse acquisition** |
| **Equipment & weapons (Tier A)** | Poly Haven `.gltf` (**queued for transparent Blender thumbnails via `scripts/heavy.sh`**): `antique_estoc_1k`, `kite_shield_2k`, `hatchet_1k`, `wooden_axe_1k`, `ornate_medieval_dagger_1k`, `ornate_medieval_mace_1k`, `ornate_war_hammer_1k`, `wooden_handle_saber_1k` (plus `wooden_axe_02_1k`, `wooden_axe_03_1k`). | **Tier A** photoscanned realistic PBR | **`CC0 1.0`** (commercial OK, attribution optional) | `sheet-props.md`: `80` (`1` CC0 / `79` CC BY 4.0; e.g. crossbow, scalemail, bow & arrow) | **Missing standalone items:** helms, pauldrons, bracers, gauntlets, hose, boots, cloaks, spear, pollaxe, round shield, signet ring |
| **Armour & clothing PBR textures** | `15` AmbientCG 2K sets: `Chainmail001`, `Chainmail004`, `Fabric018/019/031/032/061`, `Leather014/030/037`, `Metal041A/041B/052C/053C`, `Rope001` | **Tier A** 2K PBR materials | **`CC0 1.0`** | — | Ready to feed kingdom/material swatches & Blender bakes |

## Kingdom Identity Alignment Note
- Existing local character kits are **kingdom-neutral** (grey/iron/brown base materials); kingdom identity currently comes from **runtime heraldry tinting** (`paperdoll.js` woven-gold cloth shading & `#56` continuous-mesh region mask).
- Do **not** acquire duplicate base knights before Claude `#61` finishes re-decimation + corrected black-skirt/white-pale/crescent tabard.

## Coordination Rules
- **Quarantine enforced:** `free-review-2026-12-21/opengameart/knight-rigged-mid-poly` is excluded from all renders, manifests, and UI references.
- **No redundant discovery:** Merlin should focus acquisition review ONLY on the genuine gaps above (**witches/sorcerers, clerics/monks, merchants, blacksmiths, varied civilians, and standalone armor/polearm/ring thumbnails**).
- **Public repo boundary:** No proprietary binaries, `.glb`, or `Inbox/` art committed to this public repository.
