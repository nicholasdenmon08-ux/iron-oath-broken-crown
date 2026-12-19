# Asset and engine licence audit (graphics-011)

Audited 2026-12-18. **Rule:** every file the client ships must have a licence on record that allows commercial use. `tests/settlement.test.js` fails if a shipped tile sheet is missing from this file or loses its licence text.

## Engines and libraries (served to players)

| Package | Version | Licence | Use | Served as |
|---|---|---|---|---|
| phaser | 4.3.0 | MIT (`node_modules/phaser/LICENSE.md`) | Game client: settlement and interior scenes | `/vendor/phaser.esm.min.js` (1.56 MB, 411 KB gzipped), loaded only when a scene opens |
| maplibre-gl | 5.24.2 | BSD-3-Clause (`node_modules/maplibre-gl/LICENSE.txt`) | Strategic world atlas | `/vendor/maplibre-gl*.js` |

PixiJS was trialled and removed from the dependencies.

## Art added by graphics-011

| File | Source | Licence | SHA-256 |
|---|---|---|---|
| `assets/kenney/tiny-town.png` | *Tiny Town* 1.1 by Kenney (kenney.nl), `Tilemap/tilemap_packed.png`, 12×11 tiles of 16 px | CC0 1.0 (`assets/kenney/LICENSE-tiny-town.txt`) | `3a54d99ecde790d4fdea207a3644cf130fc56fa838f1beb1507c185a95b8e902` |
| `assets/kenney/tiny-dungeon.png` | *Tiny Dungeon* by Kenney (kenney.nl), `Tilemap/tilemap_packed.png`, 12×11 tiles of 16 px | CC0 1.0 (`assets/kenney/LICENSE-tiny-dungeon.txt`) | `d24e60a41e4ac7a745c0304dfde121143688557f40215f23221c29cfe683825f` |

- **Licence:** CC0 allows personal, educational and commercial use, with no attribution or permission required. Kenney asks for credit voluntarily, which we give in this file and in the credits.
- **Cost:** none. The free download was used and no donation was made, so no expense was incurred.
- **Monster figures:** the Tiny Dungeon sheet includes monsters, which are excluded. Only its 12 human figures (`PEOPLE_FRAMES` in `settlement-map.js`) are used for people.
- **Procedural art:** portraits, the item-free scene effects (smoke, fire, rain, snow) and selection markers are drawn in code. They are deterministic, and no generation service is used.

## Identity art
- **Portraits:** each portrait is generated from the character's id (`settlement-art.js`). Tests check that every actor in a seeded world, and 20,000 synthetic ids, produce distinct portrait fingerprints.
- **Street figures:** these share 12 body sprites, so a tint derived from each id tells them apart. The figures are not identity art. The portrait shown on selection is the identity art, which satisfies the "no repeated identity art" rule.

## Pre-existing assets: provenance to confirm
These shipped before graphics-011 and are unchanged. Their licences are not recorded in the repository, so **Nicholas should confirm their provenance** and record it here:

| Asset | Where | Notes |
|---|---|---|
| 13 cinematic scene illustrations (JPEG, about 411 KB) | Embedded in `mobile.html` as `cinematicArt` | Described in the baseline as approved art; no source or licence recorded |
| Original soundtrack: 33 catalogued tracks, 3 MP3s in the repo | `soundtrack/`, `soundtrack-catalog.json` | Owner's original music per AGENTS.md ("preserve soundtrack"); the catalogue records source file and SHA-256 but no rights statement |
| `icon.svg` | repository root | No licence recorded |
| `docs/screenshots/**` | documentation only, not served | Our own screenshots |

## Not shipped
- `location-art` is served only when `MERLIN_ART_ROOT` points at a local folder outside the repository. It is not part of the alpha deployment and is not audited here.
