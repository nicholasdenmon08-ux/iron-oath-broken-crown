# Graphical client architecture (graphics-011, revised)

Direction from Nicholas and Rowan (2026-12-18):
- Do not build a proprietary engine.
- Use a mature open-source game engine, with Phaser as the first choice.
- Keep the Iron Oath simulation authoritative, and keep MapLibre for strategic geography unless something is demonstrably better.

## Engine evaluation

| Engine | Licence | Fit for Iron Oath's browser client | Verdict |
|---|---|---|---|
| **Phaser 4.3** | MIT | Browser-native 2D/2.5D game framework with built-in scenes and transitions, tilemaps (Tiled JSON or arrays), sprites and animations, tweens, particles, cameras (follow, pan, zoom, fade), multi-touch input, a WebGL renderer with Canvas fallback, and asset loading. Ships as one ES module (1.56 MB, 411 KB gzipped), with no build step needed for our plain-ESM client. | **Chosen** for settlement, interior, market, court and estate scenes |
| Babylon.js 9 | Apache-2.0 | Full 3D engine (PBR, physics, WebGPU). Strong when 3D is required, but heavy for 2D tile scenes and costly on low-end phones. | **Reserved** for a 3D feature that justifies it, such as a siege or battlefield view |
| Godot 4 (web export) | MIT | Excellent editor and 2D tooling, but the web export is a WASM build that would need a second client-server protocol, has large downloads (tens of MB), weaker mobile-Safari support and threading constraints, and would sit outside our accessible DOM UI. | **Not used** for the alpha web client; reconsider for a native or desktop client |
| PixiJS 8 | MIT | A renderer, not a game engine: scenes, tilemaps, input, cameras and tweens would all be ours to write. That is what the direction rules out. | **Trialled and removed** |
| MapLibre GL 5 | BSD-3 | Vector-tile world atlas with our canonical coordinates, already integrated and tested. | **Retained** for strategic geography; nothing evaluated is better at that job |

## Layers

| Layer | File | Responsibility |
|---|---|---|
| Authority (server) | `settlement-view.js` → `GET /settlement?place=` | One canonical place: condition, real establishments (venues and property sites only), adult residents, physical presence, viewer presence. Read-only; enforces observed regions; hides minors and concealed heirs. |
| Authority (server) | `gear-view.js` → `/state.gear` | Read-only equipment view over `possessions.js`. Equipping stays on `POST /equip`. |
| Scene data (pure) | `settlement-art.js`, `settlement-map.js` | Deterministic town plan, tilemap layers from CC0 sheets, lane-first walking paths, spawn point, interiors, sprite choice, portraits. Shared with the Node tests. |
| Engine layer (reusable) | `game-engine.js` | Phaser boot; camera rig (drag, pinch, wheel, scoped keyboard); walkers; weather, smoke and fire particles; tile-sheet filtering; metrics. Future scenes reuse it. |
| Settlement client | `settlement-client.js` | Town and interior scenes, the player's avatar, selection, the encounter prompt, the equipment interface, an accessible DOM mirror, and a fallback. |
| Integration | `integration-ui.js` | Mounts on Daily life; settlement picker; "Walk the streets of…" from the atlas popup. |

## What the first milestone does

All of the following goes through existing routes, and every consequence persists in the simulation and the action journal.

- **The town is a real place.** You walk a tilemap of a real settlement. Its buildings come from the town plan, and its establishments are the canonical venues and property sites.
- **Real people walk the lanes.** Everyone present is a real resident or visitor. Selecting one shows their unique portrait and public description, and the scene offers hospitality and, for eligible partners, a proposal.
- **Physical presence is enforced.** Viewed from afar, the scene offers only travel. Travel takes simulated days and food (`/personal-travel`), and the header shows the arrival day.
- **Encounters come first.** A road encounter on arrival (`/road-encounter`) must be answered before anything else, exactly as the simulation requires.
- **Going inside is a walk.** Entering the tavern or library is a walk that takes the rest of the day, followed by a faded scene transition into the interior.
- **Interiors have their own actions.** Inside are patrons (`/tavern-conversation`, with consent where needed), meals, lodging and research (`/venue`), and a way back out.
- **Equipment is real.** The equipment interface lists real items with slot, bonus, condition and requirement, and equips through `/equip`.
- **The world shows its state.** Weather and season come from the region (rain, snow, winter light, autumn trees). Chimneys smoke and a hearth burns.

**Accessibility:** a keyboard user can focus the stage and use the arrow keys or WASD to walk (or to pan when not present), +/− to zoom, and Enter for the nearest door. Every object is also a button in the "Places and people here" list.

## Rules kept
- **No invented NPCs.** There are no ambient crowds. Only real, present people walk.
- **No repeated identity art.** Unique procedural portraits are the identity art; body sprites are shared but tinted per identity.
- **No paid art.** Only CC0 sheets are used, as recorded in `docs/asset-licenses.md`.
- **No simulation rewrite.** Saves, accounts, coordinates and mechanics are unchanged; the only server additions are two read-only views.

## Measured
See the playtest report: load from mount to first frame, frames per second, JS heap, and object count, on a phone-sized viewport in headless Chrome. Real-device mobile figures still need a run on hardware.

## Next scenes on the same layer
Market (trade and caravans), court (fealty, petitions, offices), estate (property production), then the war-009 and economy-010 visualisations: armies and caravans moving between settlements.
