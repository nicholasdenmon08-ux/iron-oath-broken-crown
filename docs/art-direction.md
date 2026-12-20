# Art direction: from placeholder tiles to a painterly isometric strategy RPG

Status: evaluation and architecture plan (graphics-011, phase 2). The Kenney pixel tiles that ship today are
**placeholders**. Phaser, the simulation integration and every gameplay path stay; only the presentation changes.

Target (Nicholas): high-resolution painterly or realistic isometric medieval environments in the spirit of
Manor Lords, Crusader Kings III, Stronghold and Pillars of Eternity. No pixel art, cartoon styling, repeated
finished buildings or repeated portraits. Six regional identities (Ashford, Yamamah, Northreach, Valewood,
Dunmere, Westmark), natural light, shadows, organic layout, readable labels, animated real inhabitants,
weather and seasons from the weather engine.

## 1. Asset search (December 2026)

| Source | Licence | Style / resolution | Fit | Notes |
|---|---|---|---|---|
| Kenney Tiny Town / Tiny Dungeon (in use) | CC0 | 16 px pixel art | **No**: wrong direction | Placeholder only; keep until replaced |
| Kenney Medieval RTS, Kenney isometric packs | CC0 | flat, cartoon | No | Clean licence, wrong style |
| Quaternius, KayKit medieval 3D models | CC0 | low-poly stylised glTF | Partial | Usable for grey-box massing and lighting, not a finished look |
| rubberduck isometric buildings (OpenGameArt) | CC0 | rendered 3D, 128×64 grid, sun/cloud shadows, snow variants | Partial | Low resolution for HD screens |
| Bleed "Medieval Building" series | CC-BY 3.0 | painted, front view | Partial | Attribution required; not isometric-consistent |
| SketchyLogic isometric medieval city sim | CC-BY 3.0 | isometric | To inspect | Resolution unknown |
| Clint Bellanger medieval building tiles | GPL-2/3 | rendered 3D, 64×32 | **Reject** | GPL art; low resolution |
| 0 A.D. art | CC-BY-SA 3.0 | realistic 3D | **Reject** for bundling | Share-alike conflicts with our licensing |
| Polyy.AI City Builder: Village Buildings | CC0 | isometric sprites, 25 buildings | Provenance check | Listing declares AI-assisted graphics |
| dotPLAYS Medieval Colony HD | free tier: custom, commercial OK, no redistribution | painterly HD, 256×128 tiles | Provenance check; tiny free set | Declares generative-AI painting over grey-boxes; full set is paid (~$6–9) |

Conclusion: no free, clearly licensed, human-made pack reaches the target quality. The painterly HD packs
found are either paid or declare generative-AI art. Both need Nicholas's decision (expense; AI-art policy).

## 2. Options

1. **Licensed paid packs** (needs an expense authorisation): fastest route to painterly HD; still needs
   regional variation and our own compositing so finished buildings do not repeat.
2. **Commissioned art** (expense): the only route to a truly distinct, canonical look across six kingdoms.
3. **Generative-AI art** (policy decision): fast, but needs a written provenance and licence policy, and an
   artist pass for consistency. Not used until Nicholas decides.
4. **Free route (no expense, no policy change)**: modular CC0 3D kits plus our own painterly in-engine
   rendering. Buildings are assembled from parts (footprint, walls, roof, timbering, chimneys, signs,
   annexes) per region and per household wealth, so no two finished buildings match. A lighting pass (sun
   direction from time of day and season, cast shadows, ambient occlusion, colour grading per weather)
   and painted ground textures (noise-blended grass, mud, snow, sand; organic splines for roads and
   rivers). Quality ceiling: good, coherent, not Manor Lords.

All routes share the architecture below, so work can start now and art can be swapped in later.

## 3. Architecture (asset-agnostic)

- **Isometric projection layer** in `game-engine.js`: 2:1 diamond grid, depth sorting by footprint base,
  world ↔ screen ↔ tile conversions; the simulation and its tile walk graph stay as they are.
- **Regional style registry** (`regional-styles.js`, pure data): materials, roof shapes and colours,
  vegetation, ground palette, clothing palette and prosperity tiers per kingdom, keyed by canonical
  region, never by invented geography.
- **Asset registry** (`assets/registry.json`): every file with source URL, author, licence, version,
  hash, attribution text and AI-provenance flag; a test fails if an asset is served without an entry.
- **Organic layout**: roads as splines between real buildings, plots and gardens, fields at the edge,
  watercourses from atlas data where the place has one.
- **Lighting**: sun angle from the day, overcast or rain from `region.weather` (now one object), snow
  cover from season.
- **Inhabitants**: layered character sprites (body, clothing by region and calling, hair), driven by
  persistent characters only; portraits stay unique per person.

## 4. Order of work

1. Done: canvas follows its container (no empty band, no stretching); wide stage on desktop.
2. Isometric layer, regional registry and asset registry, with the current placeholders behind them.
3. One exceptional settlement (Ashford capital first) on the chosen art route.
4. Interiors, profiles, equipment, markets, estates; then the atlas (organic roads and rivers, varied
   woodland, distinct settlement markers, from canonical geography).
5. Desktop and real-device mobile benchmarks per milestone.

## Character art canon (owner-set)
Family and character appearance canon set by Nicholas lives in `coordination/character-art-canon.json` and is part of
art QA for portraits, rigged masters, atlas figures and tactical and settlement representations. The first rule,
2026-12-20, is that **House Stevenson is a Black family**. Nathaniel Stevenson and his heirs wear locs in adulthood,
and each has a distinct face with a family resemblance. IDs, genealogy, names, stats and histories are unchanged,
and appearance never implies gameplay traits.
