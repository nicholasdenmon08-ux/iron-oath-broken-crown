# Evaluating open-source components (engines-012)

Status: evaluation only. No dependency was added, no existing file was changed, and nothing here is approved.
Date: 2026-12-18. Baseline: worktree at `637ac3b` (package `0.39.7-5`; runtime dependencies are only `maplibre-gl` and `phaser`).

Already decided, so not argued again here: **Phaser 4.3 (MIT)** runs the graphical settlement client (`game-engine.js`, `settlement-client.js`, `settlement-map.js`; see `docs/graphics-architecture.md` and `docs/asset-licenses.md`). **MapLibre GL (BSD-3)** stays for the atlas.

Rules for every option below: the server's rules stay authoritative, saves keep the same shape (JSON world in `node:sqlite`, see `persistence.js`), geography and privacy are preserved, nothing costs money, no GPL code is incorporated, and a working module is replaced only when a measurement shows an improvement.

## 0. What I measured

All measurements come from in-memory probes run with `node --input-type=module` against `seedWorld(600)` and `tick(w,'metrics-soak-fixed-seed')`. They used no server and no save, and wrote no file. Each was a single run on the development machine. Treat them as sizing hints, not benchmarks.

| Observation | Value |
|---|---|
| Regions / actors / places / province trade links | 6 / 688 / 7,303 / 36 |
| `region.neighbors` after the first tick | the complete graph (every region lists the other 5), set by default in `strategy.js` `initializeStrategy` |
| Average tick time over days 1–3 | ~51 ms |
| Per-actor `trust` map entries at day 90 | 60,297 (`relationships` has 11 and `travelContacts` has 2) |
| `w.journal` entries at day 90 | 5,098 (grep found no cap) |
| Serialized world at day 90 | ~12.5 MB of JSON |
| Type of `region.weather` at the end of a tick | **string**: the `weather.js` object is overwritten (see §1.3) |
| Days on which region-1's end-of-tick weather matched `weather.js` | 8 of 60 |

Soak inputs supplied by the coordinator (365 days, from `scripts/world-metrics-soak.mjs`): 0 armed actors, 0 trade routes, 0 sieges, 0 wars; regional treasuries fall from 29,021 to 1,181; regional food rises from 34k to 988k. These are the inputs for **war-009** and **economy-010**.

## 1. Existing modules by domain

"Deterministic" here means the module draws its randomness from `draw(secret,…)` (`variation.js`, SHA-256 based) or from a fixed FNV hash. Only two files call `Math.random`: `game-engine.js` (a cosmetic timing jitter in the client) and `soundtrack.js` (the default shuffle when picking a track, which can be injected). Neither affects simulation state.

### 1.1 Economy, markets and trade

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `economy.js` | Leases, parcels, claims and rivals; `marketPrice` is a stock-versus-target curve clamped to 2–50 | yes, no randomness | The price floor of 2 hides gluts, so food piling up produces no price signal |
| `layers.js` (`openRoute`, `commerceTick`) | Player caravans (land or sea) and per-region market production and consumption from population | yes | Only players can call `openRoute`, and the soak shows 0 routes |
| `production-chain.js` (`autonomousProduction`, freight) | Weekly NPC crafting, selling, and merchant buy-and-ship to a `neighbors` region at a better price | yes | Merchant shipping needs `professions.merchant.active`; seeded NPCs have no professions |
| `enterprise.js`, `property-production.js`, `livelihood.js`, `professions.js`, `professional-work.js` | Businesses, shares, worksites, wages and careers | yes (`draw`) | Mostly player-driven; economy-010 is auditing them |
| `world.js` (`trade`, `recruit`, `taxPolicy`) | Buying and selling at the region market, recruitment and tax | yes | — |
| `fiscal.js` | Weekly emergency levy from crown and residents when the treasury falls below `population/20` | yes | Responds to the drain; it does not cause it |
| `provisions.js`, `logistics.js` | Public grain relief between neighbours; province stockpiles and shipments along `geography.tradeLinks` | yes | `logistics.js` compares `weather==='storm'` (see §1.3) |
| `civilization.js` (`civilizationTick`) | Each day changes `foodSupply` by a seasonal amount (+5, +15, −10, or −20 in a storm) | yes (`draw`) | Adds food with no matching consumption. It may contribute to the food build-up, but I have **not verified** that |

### 1.2 Military, war, sieges and battles

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `strategy.js` | `declareWar`, `march` (with a weather delay and food cost), `battle`, and `strategyTick` (arrivals and army upkeep) | yes (`draw`) | `initializeStrategy` makes every region adjacent to every other |
| `army.js`, `military-command.js`, `formations.js` | Unit mixes, casualty apportioning, doctrine and terrain modifiers, animal formations | yes | — |
| `campaigns.js` | Scripted McCray regional defence (musters levies), rebellions | yes | The only autonomous recruitment is defensive and limited to McCray |
| `layers.js` (`startSiege`, `siegeTick`) | Siege progress, tactics and garrisons | yes | Needs ≥20 soldiers, so the soak never starts one |
| `alliances.js` | Weekly NPC peace or alliance offers; NPC siege candidates | yes | The siege branch needs `soldiers>=20`, but no NPC ever recruits |
| `warplus.js`, `battle-command.js`, `naval.js`, `maritime.js`, `great-houses.js`, `rebellion.js` | Garrisons, captives and ransom, equipment, truces, fleets | yes | `naval.js` compares `dest.weather==='storm'` |

**war-009 gap:** the combat pieces exist, but **no NPC decides to recruit, declare war or march**. The decision layer is missing, not the combat resolution.

### 1.3 Weather and seasons

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `weather.js` | `regionalWeather`: one condition per region per 3-day block from an FNV hash, with harvest, travel, trade and visibility modifiers; weather rituals (`applyWeatherMagic`) | yes | Not spatial: regions are independent, and there is nothing at place level and no fronts |
| `civilization.js` | A **second** generator: a daily `draw` gives storm, rain, snow, dust or clear, written as a **string** to `r.weather`, plus `r.season` | yes | **Overwrites the `weather.js` object on every tick** |
| `atlas-terrain.js` | Private, unseeded 2-D value noise (`hash`, `noise`) for elevation, rivers and road shapes | yes | Not exported and has no seed or time axis |

**Finding (verified in memory, §0):** `world.js` `tick` sets `r.weather` to the `weather.js` object. Later in the same tick, `civilizationTick` replaces it with a string. Three things follow:

- Modules that run before `civilizationTick` see one condition. `logistics.js` and player actions between ticks see another.
- Readers of `weather?.travel`, `.harvest` or `.visibility` outside the tick get `undefined` and fall back to defaults: `exploration.js`, `enterprise.js`, `institutions.js`, `production-chain.js`, `intelligence.js`, `visibility.js`.
- `settlement-view.js` maps the string to `weather: null`, so the Phaser settlement probably shows no weather after a normal tick. `atlas-live.js` handles both shapes.

Weather magic is overwritten too. This is a correctness problem inside our own code, not something a library fixes.

### 1.4 Navigation, travel and geography

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `geography.js` | Canonical place hierarchy (kingdom → province → county → fief and sites; 7,303 places), roads, offices | yes | — |
| `strategy.js` / `exploration.js` | Region `neighbors`, used for marches and `personalTravel` (adjacency check plus a day cost) | yes | The graph is complete, so nobody needs a route search |
| `atlas-terrain.js` `routeTerrain`, `atlas-cache.js` `roadPath` | Visual road polylines that follow elevation, using a greedy local search; memoized | yes | Display only, which is fine |
| `settlement-map.js` `walkPath` | Grid BFS that prefers lanes and falls back to any tile | yes | Fine at town-tile scale |

### 1.5 NPC decisions and autonomy

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `intentions.js` | Weekly goal ladder (save, security, study, reputation) with small gold effects | yes | No military or commercial goals |
| `autonomy.js` | `familyTick` (marriage and conception), `rowanCouncil` | yes | Partner search is a linear `find` inside the adult loop, which is fine at ~1% trigger rate |
| `layers.js` `agendaTick`, `diplomacy.js` (staged plan: assessment → proposal → …), `alliances.js`, `campaigns.js`, `production-chain.js`, `rebellion.js`, `politics.js`, `rowan.js` | Hand-written if/else decisions, each in its own tick | yes | None decides to arm, march or trade. The flows are short, not tangled |

### 1.6 Social graph, relationships, trust and memory

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `legacy.js` `legacyTick` | Daily pair edges in `w.social[JSON.stringify([a,b].sort())]` = `{affinity,type}`, mirrored into `a.trust[b]` | yes (`draw`) | The edge set grows each day (60k trust entries by day 90) and makes saves bigger |
| `social-memory.js` | `socialTrust` averages `relationships`, `trust` and `travelContacts`; meetings; tavern conversations with consent | yes | Trust is stored in four places (`w.social`, `trust`, `relationships`, `travelContacts`) |
| `upbringing.js` | Finds friends by scanning all of `Object.values(w.social)` | yes | O(E) for each query, the only full graph scan found |
| `courtship.js`, `hospitality.js`, `patronage.js`, `obligations.js`, `intrigue.js`, `grants.js`, `service.js`, `succession.js`, `mccray.js`, `westmark.js` | Change `a.trust[b]` directly | yes | — |

### 1.7 Event history, chronicles and journals

| File | What it does | Deterministic | Known gaps |
|---|---|---|---|
| `chronicles.js` | Infers births, deaths, coming of age and marriages by comparing state; `familyChronicle` walks the family tree | yes | No war or trade events |
| `action-journal.js` | Per-player action journal (120 entries), no free text | yes | — |
| `integration.js` + `persistence.js` | `integration.archive` is copied into the SQLite `historical_events` table (indexed by region, type and day); `searchHistory` | yes | Already a durable, queryable history store |
| `w.journal`, `w.reports`, `strategyJournal`, `rowanJournal`, `campaigns.history`, `economy.history` (cap 1000) | Ad-hoc logs | yes | `w.journal` reached 5,098 entries by day 90 and grep found no cap |

## 2. Candidates compared

GPL projects (OpenRA, 0 A.D.) may be **read** to learn algorithms and design. **No code, data or art from them may be copied, translated line by line, or bundled.** Licence and maintenance details come from my knowledge as of 2026. Each needs a second check against the upstream LICENSE file before any adoption.

| Candidate | Licence | Runtime | Runs in our Node server / browser | Maintenance (as known) | Determinism | Mobile impact | Persistence fit | Integration cost | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| **Phaser 4** | MIT | JS (WebGL/Canvas) | browser only | active (Phaser Studio) | client only; the server stays authoritative | already measured in the graphics-011 playtest; still needs real-device runs | none (stateless view) | already paid | **Adopted** (graphics-011) for the client only. Not for simulation |
| **Mesa** | Apache-2.0 | Python 3 | neither (offline) | active (3.x line) | seeded RNG available | none (offline) | none; would read exported soak JSON | medium: rewriting rules in Python risks divergence from the JS rules | **Offline reference only.** For war-009 and economy-010 the existing `tick(w,secret,observe)` checkpoint hook plus `world-metrics-soak.mjs` gives the true model, not a copy |
| **AgentPy** | BSD-3-Clause | Python 3 | neither | little or no release activity since ~2022 (uncertain) | seeded | none | none | medium | **Reject** (overlaps with Mesa and is less maintained) |
| **OpenRA** | GPL-3.0 | C# (.NET) | no | active | lockstep deterministic | n/a | n/a | n/a | **Offline reading reference only**: order and lockstep design, harvester and economy loops, AI "squad" managers. No code copied |
| **0 A.D.** | code GPL-2.0-or-later (some libraries MIT); art and data CC-BY-SA 3.0 | C++ engine with a SpiderMonkey-JS simulation | no | active (alpha releases continue; latest version unverified) | deterministic lockstep simulation | n/a | n/a | n/a | **Offline reading reference only**: Petra AI (attack plans, economy and military managers), formation and supply ideas. No code or CC-BY-SA art incorporated |
| **FastNoise Lite** | MIT | single-file JS port (also C, C++, C#, …) | both | stable, slow-moving | seeded and hash-based; float output is reproducible on one JS engine (the server) | small if used on the server only | stateless: seed plus coordinates, nothing stored | low: one vendored file of tens of KB | **Prototype adapter, low priority.** Fix the dual weather source first (§1.3). Prefer reusing or exporting `atlas-terrain.js` `noise` with a seed and time axis. Adopt only if we need spatial weather fronts and the in-house noise falls short |
| **Recast/Detour** (recastnavigation) | zlib | C++; community WASM port `recast-navigation-js` (MIT) | WASM in both | active | yes | heavy WASM download and memory | navmesh would be derived data | high | **Reject**: a navmesh is for continuous 3-D or 2-D movement. The region graph has 6 complete nodes and settlement tiles already have BFS (`settlement-map.js`) |
| **XState v5** | MIT | JS/TS | both | active (Stately) | deterministic if delayed transitions and clock-based actors are avoided; the simulation day must be passed as an event | none on the server | `getPersistedSnapshot()` gives JSON that fits the save, but adds a versioned machine schema | medium: wraps decisions that today are short if/else blocks | **Reject for now.** Existing flows (`intentions.js`, `diplomacy.js`, `campaigns.js`) are short, not tangled. Revisit only if the war-009 commander AI grows beyond about 6 interacting states |
| **Graphology** | MIT | JS | both | active | insertion-ordered and deterministic; random layouts are opt-in | none on the server | `export()` and `import()` JSON; would **not** shrink saves | low as a read-only index | **Prototype adapter, optional.** The only full scan is `upbringing.js` over `w.social`, and a 20-line `Map<id,Set>` index solves that. Graphology is justified only if we need graph algorithms (communities, shortest social path, centrality) for intrigue or factions |

## 3. Recommended next steps, in priority order

Each step is small and runs on its own branch (for example `proto/engines-012-<name>`) on top of the current baseline. Each must keep `npm test` green on Node 22+, add a test, and leave save shape and routes unchanged unless stated.

### P1. Single weather source (in-house fix, no dependency)
- **Gap:** the two weather generators disagree on 52 of 60 days. Structured modifiers are lost between ticks, the settlement client shows `weather: null`, and weather magic is overwritten. This affects war-009 (march delay, supply), economy-010 (harvest and trade modifiers) and graphics-011.
- **Plan:** `civilizationTick` keeps season and food effects but **reads** `r.weather.condition` instead of drawing its own. Map `dust` into `weather.js` pools for arid regions. Change the `=== 'storm'` comparisons in `logistics.js`, `naval.js` and `civilization.js` to read `.condition`. `alpha-integrity.js` `migrateWorld` converts any string `r.weather` saved earlier.
- **Proof:** a new test asserts that after `tick`, every `r.weather` is an object, `settlement-view` returns a non-null condition, and a weather-magic effect survives a tick. The existing `weather.test.js` and `intelligence-weather.test.js` stay green. Rerun the 30-day soak and confirm a non-zero count of storm-delayed shipments.
- **Risk:** low to medium. Weather outcomes change for existing worlds (a gameplay change). This needs owner sign-off as a bug fix, not a new mechanic.

### P2. Attribute soak flows to subsystems (in-house; replaces the Mesa idea)
- **Gap:** treasuries drain from 29,021 to 1,181 and food grows from 34k to 988k (economy-010); 0 armies (war-009).
- **Plan:** add `scripts/flow-attribution.mjs`, which uses the existing `tick(w,secret,observe)` checkpoint callback to record the change in Σtreasury, ΣfoodSupply, Σgold and soldiers per subsystem checkpoint over 30 and 365 days. Output JSON. Optionally load it into Mesa or pandas offline for charts, without porting any rules.
- **Proof:** a table ranking each subsystem's net contribution. Success means the sources of the drain and the build-up are named, with numbers, before economy-010 changes any rule.
- **Risk:** low (a read-only script). The `civilization.js` food increase is the first suspect to check, but this document does not claim it is the cause.

### P3. NPC military decision layer for war-009 (in-house, informed by 0 A.D. Petra and OpenRA as reading)
- **Gap:** 0 armed actors, 0 wars, 0 sieges, even though `recruit`, `declareWar`, `march`, `startSiege` and `battle` all exist.
- **Plan:** one weekly `militaryAgendaTick`. Ruling NPCs score threat and opportunity from existing fields (`unrest`, `enemyStrength`, treasury, `trust` of rival rulers, food) and call the **existing** validated functions. Use a plain data table of states (`peace → mustering → marching → besieging → demobilizing`) persisted on the actor, so XState is not needed. Address the complete `neighbors` graph separately: real adjacency is a geography decision.
- **Proof:** a 365-day soak with armed actors > 0, wars ≥ 1, sieges ≥ 1, battles ≥ 1, no growth of NaN or negative stock, and determinism (the same seed gives an identical world hash). Rowan's autonomy, human sovereigns and accounts are never auto-committed, and tick time stays within ~10% of the current figure.
- **Risk:** medium. Balance problems such as runaway wars could depopulate regions. Mitigate with caps and truces.

### P4. NPC merchant decision layer for economy-010 (in-house)
- **Gap:** 0 trade routes. NPC merchant code in `production-chain.js` exists but needs `professions.merchant.active`, which no seeded NPC has.
- **Plan:** deterministically assign the merchant profession (or a merchant ambition) to a seeded share of NPCs through `draw`, migration-safe. Let them use `openRoute` and production freight under the existing price checks, and add a price signal for surplus food below the current floor of 2 (a design decision).
- **Proof:** a 365-day soak with trade routes > 0, the gap between regional prices narrowing over time, treasury no longer falling monotonically, and total gold plus stock conserved across a route (the deterministic test economy-010 already requires).
- **Risk:** medium. It interacts with P2 findings, so run it after P2.

### P5. Social index, then Graphology only if needed (optional)
- **Gap:** the O(E) scan of `w.social` in `upbringing.js`, trust held in four places, and saves growing (~12.5 MB at day 90).
- **Plan:** first, an in-memory `Map<actorId, Set<edgeKey>>` index rebuilt on load, so the save is unchanged. Separately, measure save growth per day from `w.social` and `a.trust` and propose a retention or decay rule. Try Graphology only if intrigue or faction work needs graph algorithms. If so, vendor nothing; add it as an npm dependency after owner approval and compare against the plain index.
- **Proof:** a micro-benchmark of the friend lookup before and after at day 365, and save size per day before and after any retention rule.
- **Risk:** low for the index. A retention rule changes game state, so it needs canon and owner sign-off.

### P6. Spatial weather field (optional, after P1)
- **Gap:** weather is per region, with no fronts and no place-level variation for the atlas or settlement scenes.
- **Plan:** export a seeded version of `atlas-terrain.js` noise with a time axis, and keep region conditions as the authority. Compare it with a vendored FastNoise Lite (MIT) file only if the in-house value noise looks blocky.
- **Proof:** the same seed gives an identical field, neighbouring regions agree more often than independent draws, no change to `regionalWeather` results for region seats, and a measurable cost under 1 ms per tick for 7,303 places.
- **Risk:** low. It is cosmetic unless wired into the rules, which needs owner approval.

## 4. Not recommended

- **Recast/Detour.** A navmesh solves a problem we do not have: a 6-node region graph plus tile BFS in settlements.
- **Copying from OpenRA or 0 A.D.** GPL code and CC-BY-SA art are incompatible with keeping our code closed and with our asset licensing (`docs/asset-licenses.md`). Use them as reading references only.
- **AgentPy.** Mesa covers the same offline need and is better maintained, and P2 makes even Mesa optional.
- **Running Python ABM (Mesa or AgentPy) as part of the server.** It would be a second, divergent rules engine and break server authority.
- **XState for the current NPC flows.** It adds snapshot schema migration cost to short if/else logic. A persisted plain state field covers war-009.
- **Game engines as simulation hosts** (Phaser, Godot, Babylon.js, Bevy and similar). They stay presentation-only. `world.js` `tick` remains authoritative.
- **Replacing `persistence.js` or `chronicles.js`.** SQLite `historical_events` already gives indexed, durable history. Extend the event types (war and trade) rather than adopting an event-sourcing library.
