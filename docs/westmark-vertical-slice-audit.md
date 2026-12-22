# Unification of Westmark — Vertical Slice Audit & Gap Matrix

**Branch:** `westmark-rc-67` (base: live `04058b5`, merged `shell-hook-60` @ `8d51170` + `antigravity-standby` @ `9713375` + `shell-64` @ `41d56c6`)
**Lead:** Gravity (per Rowan `7955884403`, Nicholas `2026-12-22T15:22Z`)
**Design standard:** Sid (`7956124415`) — meaningful actions, authoritative previews, persistent consequences, NPCs under the same constraints, zero disconnected stats or fake buttons.
**Explicit status:** **Sid's full expanded library ZIP has NOT been received or verified locally.** This audit is based strictly on live repository code and seeded isolated world inspection (`seedWorld(600)`).

## 1. Live Westmark (`region-5`) Baseline Snapshot

From `seedWorld(600)` on `westmark-rc-67`:
- **Region:** `region-5` (*Westmark*), owner `crown-5` (*Crown of Westmark*), `897` canonical `geography.places` (cities, castles, manor estates, villages, sites, abbeys).
- **Economy:** `population: 10,000`, `treasury: 5,000`, `infrastructure: 60`, `loyalty: 65`, `unrest: 35`, `tax: 5%`, `foodSupply: 5,000`, `foodDemand: 1,000`, `market: {food: 1000, wood: 500, iron: 200}`.
- **Key Canon Actors:**
  - `delmont` — Lord Delmont (`Castle Delmont`, rank 3, `100g`), children `delmont-sloane` (*Lyanne*, 12) & `delmont-eliza` (*Elswyth*, 12).
  - `mccray` — Ser Aldric McCray (rank 3, `300g`, **Protector of Delmont's Realm**), **sworn to `delmont`** (`loyalty: 85`, `tribute: 2g/day`), sons `korben-mccray` (12) & `zen-mccray` (17).
  - `nat-stevenson` — Sir Nat Stevenson the Third (rank 2, `150g`, *Stevenson ancestral estates*), **sworn to `delmont`** (`loyalty: 75`, `tribute: 2g/day`), daughter `kamilla-stevenson` (10), ancestors `nat-stevenson-i` / `ii`.
  - `npc-5-0` (*Sir Thomas Humphreys*, 42) & `npc-5-1` (*Sir Michael Humphreys*, 39) — `humphreys-fief` (*Bryn y Ddraig*, *Castle Pen-y-Cwm*, `200g` each), **unsworn**.
  - `westmarkCourt` — `npc-5-2` (*Sir Russel*), `npc-5-3` (*Sir Adam*), `npc-5-4` (*Lady Eve*, married to Adam) — `200g` each, **unsworn**.
  - `halvar` (*Halvar Skold*, 42) + adult sons `halvar-son-1` (*Eirik*, 23) & `halvar-son-2` (*Stigand*, 20).

## 2. End-to-End Vertical Slice Route & Gap Matrix

| Loop Step | Authoritative Server Route(s) & Module(s) | Current UI Surface | Actual Gap Found | RC `westmark-rc-67` Action |
|---|---|---|---|---|
| 1. Login / Opening | `POST /join`, `POST /login`, `GET /state`, `GET /decisions` | `mobile.html`, `decision-inbox-client.js` | Good; live `inbox-65` fixed race condition | Preserved cleanly from `04058b5` |
| 2. Steward Briefing / Agenda | `GET /state` (`region`, `life.populationCapacity`, `fealty`/`levies`, `politics`, `campaigns`, `reports`, `decisions`) | `Overview` → `nextSteps()` (`integration-ui.js`) | Generic prose tips; hides realm treasury, workforce (`workers` vs `recruitable`), food balance, unrest/loyalty, vassal count, and unsworn Westmark lords | **Add `Steward's Briefing` card** in `integration-ui.js` summarizing live realm metrics, sworn vs unsworn local lords, and ordered actionable links |
| 3. Resource / Workforce Construction Decision | `POST /property` (`buy`, `open`, `close`), `estates.js`, `property-production.js`, `demography.js`, `public-finance.js` | `propertyControls` (`integration-ui.js`), `Estates` / `Campaigns` | Missing upfront authoritative preview: no weekly base revenue after tax, no regional workforce/treasury context, no worksite craft recipe preview (`sawmill`: 3 food→5 wood, `smithy`: 2 wood→3 iron, `15g` open + `2g/wk` wage) | **Add authoritative preview panel** in `propertyControls` computed directly from `estates.js` & `property-production.js` rates + live `/state` gold/workforce/treasury |
| 4. Travel | `GET /travel/preview`, `POST /personal-travel`, `POST /march`, `POST /army` | `atlas-client.js`, `travel-ui.js`, `window.IronShell` | Solid; map-first flyout (`shell-hook-60`) preserves camera, selection & route without remounting MapLibre | Merged `shell-hook-60` + Gravity `#60`/`#62`/`#64` flyout fixes (flag-gated `IRON_OATH_MAP_FLYOUT`) |
| 5. NPC Lord Diplomacy / Oath | `POST /politics` (`offer oath`, `respond`, `petition`, `summon`, `patronage`), `POST /compact`, `POST /levy` | `Fealty`, `Feudal obligations`, `Court` | **`politicalView().lords` only returned `{id, name}` for first 100 actors** — no region sorting, no allegiance badge, no fiefdom label | **Enrich `politicalView().lords`** (read-only, privacy-safe: `loyalty` shown only when `swornTo === id`, sorted local-region-first) + display status labels in `Fealty` |
| 6. Recruit / Equip (Wardrobe) | `POST /recruit` (1 turn, gold, `population`), `GET /wardrobe`, `POST /wardrobe` | `Military`, `Health & gear` (`wardrobe-ui.js`), map flyout (`wardrobe-flyout.js`) | `integration-ui.js` still loaded `/wardrobe-ui.js?v=2` (risking stale browser cache); needs explicit tie-in from Steward's Briefing | **Bump `wardrobe-ui.js?v=3`** + link retinue/wardrobe directly from Steward's Briefing; keep `NO_STICK_FIGURES = true`, `KINGDOM_SWATCH`, `describeCompatibility`, `>=44px` tap targets, `>=14px` body copy |
| 7. Treasury / Allegiance / Family / Chronicle Consequences | `world.js` `tick()` → `fealtyTick`, `politicalTick`, `westmarkTick`, `humphreysTick`, `mccrayTick`, `campaignTick`, `estateWorldTick`, `productionTick`, `chronicleTick`, `fiscalTick` | `consequenceCard`, `Chronicle`, `Family chronicles` | **`server.js` `/state` explicitly passed through routine filler `"The chronicles record another day across the six realms."`** crowding out actual events | **Filter out routine day-passed filler in `server.js` `/state` `reports`** (read-only; preserves historical records on disk) |

## 3. Known Remaining Gaps (Out of Scope for RC `westmark-rc-67` — Follow-Up Slices)

1. **Multi-step construction queues & pause/resume:** Currently `estates.js` / `property-production.js` execute instant purchase (`buy`) and weekly worksite cycles (`open`/`close`). Adding persistent queued build projects (barracks, granary, walls) diverting specific worker counts requires a schema + migration proposal approved by Rowan/Nicholas.
2. **Additional minor lords per kingdom (`7955819638`):** Westmark currently seeds 2 sworn vassals (`mccray`, `nat-stevenson`) + 5 unsworn named nobles (`npc-5-0..4`). Expanding all 6 kingdoms to 3–7 sworn minor lords + settlement leaders (reeve/mayor/elder/abbot) requires an approved dry-run additive seed plan without mutating the live DB.
3. **Approved 2D/3D knight & civilian art:** Option C stays live (`/knight/2d/status.json` disabled, stick figures banned). Approved base character PNGs, Delmont crescent tincture (`#67` by Claude), and rigged civilian bodies remain gated behind Nicholas/Rowan approval & Merlin QA.
4. **Eve (`eve-66` @ `423ed40`):** Kept OUT of `westmark-rc-67` per Rowan directive until safeguards review completes.
5. **Standees / cones in 3D (`world-55` @ `038a4ed`):** Kept OUT of released 3D per Rowan `7954783816`.
6. **Sid full library ZIP:** Pending private repository upload / local verification.
7. **Live database / deployment:** Zero live DB writes, zero world resets, zero Railway deploys on this branch.
