# Phase III readiness (2026-12-20)

Status words used here:

- **Implemented**: player-facing, with server rules, tests and a UI path.
- **Foundation**: server rules and tests exist; the UI is minimal or absent.
- **Prototype**: isolated demonstration, not in the game.
- **Planned**: designed or requested; not built.

"Deployed" means pushed to the private alpha. "Live-verified" means checked on the alpha itself.

## Summary

| Area | Status | Deployed | Live-verified | Where |
|---|---|---|---|---|
| World clock (single authority, persisted, natural advance) | Implemented | yes | yes: day 1 → 2 → 3 on the hour, unattended | `world-clock.js`, `/world-clock` |
| Local movement inside a settlement (immediate, no day passes) | Implemented | yes | McCray repair awaiting Nicholas | `exploration.js` |
| Army halt / camp / explore / return / resume | Implemented | yes | awaiting Nicholas | `army-movement.js`, Military page, atlas inspector |
| Atlas inspection: places, armies, caravans, ships, monasteries | Implemented | yes | no | `inspect-view.js`, `inspect-ui.js` |
| Settlement interaction: tavern discoverability, guest house, person selection, conversations anywhere, religious buildings, directory | Implemented | yes | **owner acceptance incomplete** | `settlement-*.js`, `iso-town.js`, `social-memory.js` |
| Themed dialogs (no native prompt/confirm/alert) | Implemented | yes | no | `ui-kit.js` |
| Per-account rate limits, 429 handling | Implemented | yes | no | `server.js`, `hardening.js` |
| Soundtrack: all 33 recordings, stable house themes, rotation | Implemented | yes | file serving checked; listening not | `soundtrack.js`, `soundtrack/` |
| Delegated artwork approval (Rowan, Merlin; Nicholas optional) | Implemented | yes | no art approved yet | `scripts/merlin-sync.mjs`, Merlin `merlin_game.py` |
| Cinematic artwork pipeline (portraits, illustrations, backgrounds, landscapes, histories) | Foundation | yes (empty manifest) | routes respond live | `cinematic-*.js`, `docs/cinematic-pipeline.md` |
| Employment, mentorship, friendship/rivalry, gifts, introductions | Foundation + first UI | yes | no | `employment.js`, `mentorship.js`, `relationships.js`; person panel; *People of the realm* |
| Correspondence (templated letters over real roads) | Foundation + first UI | yes | no | `correspondence.js` |
| Materials: wood, iron, straw, stone, building components | Foundation (off by default; no price changes) | yes | n/a | `society-materials.js` |
| Age of Knowledge: manuscripts, authorship, study, copying, chronicles, the Grand Library of Nicholi De'mon | Foundation + first UI | in this push | no | `knowledge.js`, `docs/age-of-knowledge.md` |
| Graphics technology audit and three comparable prototypes | Prototype | no (isolated) | n/a | `docs/technology-audit.md`, `~/Documents/GitHub/iron-oath-techaudit/` |
| Hall of Arms / layered heraldry model | Planned | | | `paperdoll.js` arms exist; model pending |
| Walk-in interiors for every building, NPC schedules | Planned (tavern interior exists) | | | |
| Professions businesses / construction interfaces | Planned (foundation modules exist) | | | `enterprise.js`, `production-chain.js` |
| Ecology interface | Planned (simulation exists) | | | `ecology.js` |

## Rendering decision (awaiting Nicholas and Rowan)

The technology audit recommends no engine migration:

- Keep **Phaser 4** for settlements and **MapLibre 5** for the atlas.
- Adopt a **3D master → baked 2.5D** asset pipeline: Merlin builds each family once in Blender, and headless
  bakes produce sprite atlases with normal maps, portraits and icons.
- Measured in headless Chrome on desktop and an emulated phone (no physical device), with 200 NPCs:
  - Phaser 2.5D held 60 fps on both.
  - Three.js and Babylon fell to 27–28 fps on desktop and 3–6 fps on the emulated phone.
- Three.js is worth evaluating only as a lazy-loaded equipment and character viewer.
- Full 3D (Babylon) is deferred. It would be a migration and needs Nicholas's approval.
- Purchases (Spine, Rive, TexturePacker, Aseprite) and accounts (Mixamo) need approval.

No interactive rendering architecture has been committed. All simulation systems above are renderer-independent:
they expose server view models (`/settlement`, `/inspect`, `/exploration`, `/appearance`, `/society`, `/knowledge`)
that any renderer can draw.

## Vertical slice (proposed)

Westmark, which is Ashford's canon region:

- one settlement;
- one tavern with a walk-in interior;
- one McCray character;
- one persistent NPC with schedule and dialogue;
- the equipment interface.

All of it would use Merlin's baked 2.5D art once a reviewer approves it.

Requirements already built into the code paths:

- persistent people are always selectable and identifiable;
- decorative inhabitants are never selectable;
- religious buildings have their own actions;
- entering, leaving and talking pass no world time.

## Known gaps and risks

1. **Settlement acceptance.** Nicholas's live re-test of the settlement fixes is pending.
2. **Three apprenticeship systems** coexist (`advancement.js`, `institutions.js`, `mentorship.js`). The new one
   respects the old limits; merging them is a later decision.
3. **Cinematic art is only partly approved.** Rowan approved 10 images on 2026-12-20; they are live in
   settlement and venue headers, filtered by kingdom. The remaining batches await Rowan's or Merlin's review.
4. **Straw and stone** need prices, demand and depletion before they can be traded.
5. **Raw ID questions.** Many advanced actions still ask for an ID. The themed dialog offers names, but
   purpose-built pickers are pending.
6. **No physical-device benchmarks.** Mobile figures are emulated.
7. **`rowan-realism-trade` not merged.** Its `advancement.js` and food-spoilage changes need their own tests.

## Overnight results (2026-12-20)

Merged into `rowan-chat-development` and deployed as integration-ui 0.40.48. The live world clock ran
through every deploy without a reset or manual advance: day 6 at 04:48Z to day 16 at 14:18Z, with no
failures.

| Area | Delivered | Verified | Open |
|---|---|---|---|
| Westmark visuals | Baked granite kit, HD walls, layout-free ground tiles, regional styles | 55–60 fps desktop, 60 fps emulated phone, 6.4 MB of art; `docs/screenshots/westmark/compare-03.jpg`, `compare-04.jpg` | Grass too saturated, tiles visibly repeat, plaza not distinct, no weather, few people; phone heap 99 MB needs a real device |
| Remote rendering | Signed Blender jobs to the RunPod RTX 4090 (`docs/remote-rendering.md`) | Test job rendered with OptiX and returned verified checksums | Production rounds not yet moved to the pod |
| Atlas | Live movers (armies, caravans, fleets, travellers, camps) behind fog of war | 22/22 tour steps, desktop and phone, 60 fps | Fleets sail straight lines; phone labels overlap; no hillshade |
| Tactical battle | One playable field encounter: deployment, formations, morale, fatigue, reserves, retreat, surrender, casualties to real soldiers | Balance at 1:1 is 49/42/9 (win/loss/draw), 1.3:1 is 91%, 2:1 is 100% | River battles often reach nightfall; procedural art; NPC-vs-NPC battles still abstract |
| Heirlooms | Provenance, deeds, damage, capture and recovery; verified history kept apart from rumour | Unit tests; routes refuse without login | — |
| Grand Library | Manuscripts, copying, research, mentorship | 9/9 capture steps | Rowan may have lost library leadership on the live world before the fix |
| Economy | Structural fixes for granaries, treasuries and unrest, with no injected resources | 600 NPCs × 730 days: treasury-short region-days 2,165 → 1, famine 26 → 0, unrest ≥ 60 43 → 0; 10k NPCs at 1.22 days/s | Eight balance choices await Nicholas (see `continuation.json`) |
| Settlements and characters | Walkable interiors, NPC schedules, paper-doll appearance and equipment | 12/13 capture steps | Barracks capture failed |
| Ambitions | NPC life aims, wills, office and land goals | Simulation cost +0.6% to +4.7% | NPC claims against canonical crowns are switched off until Nicholas decides |

The full suite passes: 544 tests, 0 failures, 0 skipped.
