# Iron Oath - The Broken Crown: Living Mission Engine
Version 0.2.0, standalone alpha prototype. Node.js 22+, no external dependencies. Run `npm test`.

## Files
- catalog.js: 100 mission templates across 12 categories (count determined by catalog).
- engine.js: in-memory authoritative simulation, escrow, decisions, deterministic server-secret-based resolution, NPC choice, and journal.
- generation.js: five regional triggers with duplicate suppression.
- tests/: automated unit tests.
- .github/workflows/test.yml: CI on push and pull request.

## Integration contract and limitations
This is not a deployed service. Existing Supabase NPCs, characters, clock and treasuries need a verified mapping. The world object is in memory; production requires durable transactional storage, authenticated actor ownership, server-only secret, per-command idempotency, locking and rollback, and access policies. Do not expose engine functions directly to clients. The game clock should call generation, NPC choice and settlement from a single authoritative scheduler. The mission journal can feed the mobile dispatch screen. Generic templates share resolution rules; bespoke category effects, succession, notifications, subscriptions, moderation and UI are not implemented. NPC selection is deterministic and simple. Costs are consumed, not transferred to an economic counterparty; a future economy must account for these sinks. Trust represents the actor's standing with the issuer. No real account or credentials are included.

Suggested repository: iron-oath-broken-crown, private, with this module under packages/missions. No remote repository has been created.

## v0.3.0 expansion
275 general, 100 Rowan and 700 divine templates. The expansion uses authored objective families combined with ten operational contexts, not 975 individually authored narratives. Divine issuers require matching authority; divine rewards record bounded favor and temporary blessing metadata, without gold creation. Rowan commissions use ordinary treasury escrow and trust. Blessing effects on other simulation systems, autonomous authority issuance, context validation, specialized outcomes, and database integration remain pending. Divine actors are represented by ordinary actor records in this prototype; production authorization must be server controlled.

## Contextual variation (0.4.0)
Pass a server-only secret (at least 16 characters) to `decide` and `npcDecisions` to enable contextual variation. Acceptance records deterministic actor-specific events, world pressure, trust and divine favor. Resolution incorporates changes in regional unrest, approach-specific skills and a seeded twist. Legacy calls without a secret retain old behavior. Event labels are narrative hooks, not separate event simulations. Production must enforce server-only secrets and persist assignment snapshots atomically.

## v0.5.0 - Ancestral summons
The cumulative catalog now contains 1,275 templates, including 200 ancestral templates. `ancestralOffer(world, actorId, secret)` selects a deceased direct ancestor from parent links, uses ambition or unfinishedTheme, preserves finalWish or latest memory, and returns an optional targeted offer for `issue`. The engine validates ancestry, tracks ancestor-specific favor and temporary blessings. NPC descendants are supported by the same interface. Parent links and memories must be supplied by the trusted world service. The offer generator must be called by a future scheduler; no automatic ghost issuance, conflicting-wish resolution, estate transfer, or persistent database integration is implemented. Blessings are records, not yet applied to the wider economy. Templates combine authored objectives and contexts.

Run `npm test` before committing. This archive is cumulative and supersedes earlier mission releases. No secrets or production credentials are included.

## Master alpha 0.6.0 (local prototype)
Run `npm test`, then `WORLD_SECRET=$(openssl rand -hex 32) node server.js` and open http://127.0.0.1:8080. Set RUN_CLOCK=yes to enable hourly ticks while the process runs. State is saved in world-state.json; keep the secret stable. This is a separate synthetic world, not the live database. The server binds to loopback intentionally. Do not expose it publicly.

New layers: world.js (recruitment, market trades, tax policy, training, marriage, births, inheritance, hourly simulation, authority offers and branching decisions); safety.js (age-band separation, basic text filter, blocking, membership metadata and chronicle); server.js (local API, session tokens, atomic file replacement); mobile.html (responsive character creation and mission board). Existing 1,275 mission templates retained.

Limitations: no real authentication or persistent sessions, no verified age, no public chat endpoint, no payments, no native apps or installable PWA, no database migration or multi-process concurrency. Military unit counts are not reconciled with mission casualties; combat, movement, supply and siege systems remain incomplete. Birth and marriage are callable functions, not autonomous or exposed to players. Authority offers are periodic randomized selections rather than strategic reasoning. Blessings are not fully integrated. Branches adjust generic scores; no full chained story engine. No production deployment. The six realm names and initial economy are provisional synthetic fixtures. Do not use this as a public multiplayer service.

## v0.7.0 incremental development
Adds strategy.js (declared wars, travel, abstract battles, morale and daily food supply) and autonomy.js (NPC family formation and Rowan's regional priority journal). These are local simulation primitives, not authenticated player endpoints. Army composition is not yet reconciled with aggregate casualties; sieges, political authorization for war, travel-aware mission eligibility, full succession, and production multiplayer remain unfinished. Rowan's agenda is recorded but does not yet drive commission selection. No live database or billing changes.

## v0.8.0
Unit-level casualty accounting for battles and mission detachments, agenda-filtered Rowan commissions, and authenticated prototype march/battle endpoints with mobile controls. Existing saved active assignments without unit details are treated as levy detachments; older inconsistent army inventories require migration. Local tests pass; browser end-to-end, live persistence, war authorization UI and production security remain pending.

## v0.9.0 checkpoint
Regional production and caravan settlement, succession claim records, siege progression, Rowan-funded mediation and relief, deity agenda records, hashed persistent bearer sessions, internal billing entitlement event adapter, and PWA shell. These are local prototype implementations. No payment webhook verification, push delivery, production database, native apps, verified age assurance, or production load/security audit. Divine agendas are records, not competing autonomous decisions. Single-process JSON storage is not a distributed multiplayer database. Siege mechanics are simplified. The billing adapter must only be invoked after external provider verification. No live deployment.

## v0.10.0 scale checkpoint
- Fresh server worlds default to 10,000 NPCs across six existing synthetic regions; set NPC_COUNT=600 for smaller development runs. Existing saves are not automatically expanded.
- Contextual generator combines 1,275 templates with three life stages, four world pressures, five relationship classes and six terrains: 459,000 unique theoretical keys. Not all combinations are eligible or narratively distinct. Live contextual issuance currently selects adult general missions only, up to 24 candidate actors per day, with treasury escrow and actual cost/difficulty changes. History is captured, not yet used to branch outcomes. Youth missions, richer maps and authority-specific contextual issuance remain pending.
- Tests enumerate keys and advance a 10,000-NPC fixture for three days. This is not a concurrency or long-duration load test. Existing local persistence, payment and moderation limitations remain.

## v0.11.0 — life and legacy prototype
Adds 15 childhood templates (ages 6–17), lasting skill/trait effects, daily social edges, condition-based factions, war attrition, regional divine influence, Rowan 30-day plans, mission memories and unresolved legacy thread records. Existing 1,275 templates retained. Legacy threads are records, not yet automatically issued descendant missions. Social relationships and faction membership are simplified; no production database or deployment. Existing contextual capacity remains 459,000 theoretical combinations excluding childhood.

## v0.12.0 - Upbringing and Rite of Becoming
Five choice-based childhood encounter families, repeatable encounters with distinct peers, persistent traits and friendships, four sequential adulthood rite choices, and optional parent-issued noncombat scholarly or warrior training duties. Childhood onboarding and choice endpoints are exposed in the prototype. Guardian issuance is a simulation API only; autonomous issuance and full browser testing remain pending. Character age is independent of account safety. No child recruitment through the recruitment function. Full military endpoint age audit remains pending.

## v0.13.0 - Childhood parity
Adds 1,260 generated objective/context templates to the existing 15 childhood templates (1,275 total; 2,550 overall). Age eligibility is enforced at acceptance. Childhood missions cannot commit troops. Youth offers are generated at world ticks and childhood signup. Living co-located parents can automatically offer noncombat duties; NPC children respond autonomously. Mobile dispatches filter by age and hide military controls for children. These are compositional templates, not 1,275 individually written stories. Remaining: guardian assignment for orphan/player characters, full browser interaction tests, early childhood under six, richer individualized consequences, production persistence and deployment. Existing synthetic seed population remains adult-heavy.

## v0.14.0
Shared health, injury, recovery and mission item rewards; single-use household invitations and mobile controls. Household membership is not verified real-world identity or genealogy. No cross-age communication exception. Duplicate independent accounts cannot yet be reliably identified.

### v0.15.0 — Dynasties and heirlooms
Individual items, durability, equipment bonuses, inheritance, mutually approved family links and account-bound descendant creation/switching. 41 unit tests passed. Chromium smoke test attempted but local navigation was blocked by environment policy. Separate real-world accounts cannot be reliably deduplicated without identity verification; production deployment and richer treatment mechanics remain outstanding. Descendant creation is capped at five characters per account.

## v0.16.0
Adds bounded request throttling, registration throttling, logout revocation, security headers, request timeouts, injury classification and slower fracture recovery. Local prototype only; identity verification and production infrastructure remain external dependencies.

### v0.17.0 — The Humphreys fiefdom
Bryn y Ddraig is a named estate within Westmark, with Castle Pen-y-Cwm and two recurring NPC lords. Five rotating, funded comic commissions reuse existing mission mechanics. Existing saves initialize the estate once by renaming two seed NPCs; the six-kingdom and NPC-count invariants remain unchanged. The state API exposes estate records. Independent estate taxation, local travel and succession are not yet implemented.

## v0.18.0
House Humphreys estate economy, wool commerce, tax policy authorization, succession and regency. Estate tax is an engine function, not yet exposed in the client.

### v0.19.0
Three fictional Westmark courtiers, Adam and Eve marriage, recurring adult court commissions. Existing NPC slots reused; migration of established saves may overwrite those three NPC profiles.

### v0.20.0 — Interface navigation
Mobile sections now cover overview, life, health and gear, family, military, missions, market, training, realm, estates, faith and council, dispatches, account and chronicle. Added authenticated caravan, siege, ruler war/tax and estate tax actions. Chat and checkout remain unavailable pending verified age and payment integration. Browser rendering and concurrent production testing remain outstanding.

### v0.21.0 — House McCray
Adds Sir McCray and his sons Korben and Zen in Westmark, with persistent genealogy, youth eligibility and recurring adult court commissions. Fresh seeds reserve three NPC slots; existing worlds add three new actors without overwriting histories. Romantic attention is narrative only, not a relationship simulation. Ages and personalities are provisional fictional defaults.

## v0.22.0 — Courtship and houses
Adult NPC courtship uses charm, wit, loyalty, openness and preferences; acceptance is probabilistic and recorded. No autonomous player courtship. Related, married, underage and provisional-age characters are excluded. Adds Delmont and Halvar households; unspecified children use provisional age 12 and Halvar's sons use placeholder names. Existing Zen age is adjusted by eight years once to preserve elapsed aging. Fresh population remains at target; old saves gain six named NPCs. Existing autonomous marriage logic is separate and still needs integration with courtship. Player-facing courtship controls and preference customization are not yet implemented.

## v0.25.0
Screenplay names take precedence: Eirik Halvarsson (23 at start), Stigand Halvarsson (20 at start), Ser Aldric Mcray. Existing save migration preserves ages and IDs.

## v0.26.0
Feudal petitions, summons, oath offers, confiscation, parcel grants, conditional settlements, title inheritance and claimant factions. Protection and military service are status records, not yet combat integration. Parcels use abstract acres; title authority and regencies need deeper validation. Browser interaction not verified.

### v0.27.0
Stevenson household, reciprocal patronage, seven-day troop loans and conditional grant expiration. Research: Koei Tecmo RTK XIV official manual https://www.koeitecmoamerica.com/manual/rtk14/en/6100.html and https://www.koeitecmoamerica.com/rtk14/system-domestic.html. Troop loans currently return available units by type, not individually tracked soldiers; protection, rebellion wars, geographic parcels, regencies, faction recruitment and full career paths remain incomplete. Browser and concurrent production tests outstanding. New-world population reserves two slots; existing saves add the household without deleting characters.

### v0.28.0 — Stevenson military legacy
Adds two deceased ancestors, genealogical links, historical memories and final wishes. Battle losses are allocated against pledged detachments; return is deferred during travel or active missions. Fixes automatic recreation of Mcray's founding oath after renunciation in initialized worlds. Remaining: mission casualty attribution, multi-detachment rounding fairness, legacy oath migration, protection campaigns, independence wars, faction recruitment, geographic holdings, jurisdiction, regencies, service conditions, career progression and browser/load testing.

### v0.29.0 Geographic foundation
Deterministic hierarchy: 6 kingdoms, 48 provinces, 192 counties, 576 fiefdoms, 96 cities, 288 fortresses, 1728 villages, 144 religious sites, 2304 local sites. Coordinates and terrain are provisional; roads are parent-child links, not a routed road network. Authenticated GET /map?parent=ID and mobile drill-down. Mcray holds the distinct Protector office; vacancy on death or broken fealty. Existing saves initialize geography without replacing existing geography. No migration of legacy abstract holdings into parcels yet. Remaining: mission pledge casualties, protection intervention, independence wars, faction recruitment and diplomacy, title jurisdiction, land transactions/subdivision, regencies, conditional service/revocation, career progression, terrain effects, weather, fog, supply, refugees, conquest, festivals, regional cultures, cartographic rendering and browser/multiplayer QA.

## v0.30
Twelve regional religious institutions issue optional funded missions and provide food relief. Map has coordinate-based navigation and zoom, not polygon borders. Remaining strategic backlog from v0.29 is not complete.

### v0.31 Faith and independent traditions
Adds 2,500 generated faith/civic/mystic commissions (250 per tradition or interfaith track), 60 new regional authorities alongside 12 legacy councils, belief selection with a 30-day cooldown, optional Sufi affiliation, server-side eligibility and mobile Beliefs panel. NPC starting beliefs are provisional deterministic simulation assignments, not screenplay canon. Institutional sites and duties are distinct catalog metadata, not yet separate legal or property engines. Existing active commissions survive changes in belief. Mystical missions are fictional and do not yet implement a spell combat system. New institutions start with seed treasuries; sustainable endowment income and richer autonomous policy remain outstanding.

## v0.32 — Civilization and autonomy
Procedural names, rectangular kingdom/province bounds, six river polylines, terrain resource labels, settlement road connections, provincial trade links, seasonal weather and food effects. NPC intentions persist principles, fears, lifelong goals and weekly action history. Trade links do not yet move goods; resources are labels, not extraction; weather is not yet connected to travel or battle. Rowan is not yet integrated into the new NPC intention loop. Visual map does not yet render the new boundaries or rivers.

## Permanent roadmap
- 0.33: campaigns, protector defense, vassal mission casualties, rebellion, sieges, supply and conquest.
- 0.34: appointments, councils, factions, espionage, diplomacy, political marriages and claims.
- 0.35: geographic property transfers, titles, conditional grants, taxes, regencies and succession.
- 0.36: religious careers, politics, conversion, endowments, pilgrimage, magic and artifacts.
- 0.37: complete profession progression.
- Across releases: individual memory-driven decisions, relationships, mortality, multi-stage plans, Rowan autonomy; realistic geography, fog of war, refugee logistics, browser/multiplayer testing and production persistence remain open.

### v0.32.1
Provincial extraction and in-transit stock redistribution, weather-dependent march costs and duration, SVG river and rectangular border overlays, Rowan weekly intentions and funded stabilization. Provincial stocks are not yet connected to regional market prices or consumption; trade is redistribution rather than paid commerce. Weather is sampled at departure. Browser visual QA and advanced Rowan planning remain outstanding.

## v0.33.0 War and Conquest
Daily campaign engine: protector threat detection, treasury-funded muster, loyal NPC troop pledges, defensive battles, market provisioning, rebellion supporter records and holding siege claims. Campaign records exposed in state API. Existing kingdom siege awards ownership to immediate sworn lord. Limitations: rebellion supporters do not yet commit armies; rebel siege uses simplified progress without defender combat; no campaign UI, peace negotiations, mission pledge casualty accounting, or browser/multiplayer validation. Muster and siege values provisional.

### 0.34.0 Court and campaign foundations
Court appointments, faction funding and invitations, bilateral peace/alliance offers, private scouting reports, persuasion, council proposals and Rowan's four-stage funded plan. Rebel NPC supporters can pledge troops; local defending lords inflict siege losses. Mission losses reduce pledged troop balances proportionally (not exact per-detachment provenance). Court and campaign panels are basic; browser testing outstanding. Remaining: prisoners/ransom, surrender, naval warfare, garrisons, siege equipment, veteran honors, full fog of war, counterintelligence, marriage diplomacy, claims, defections, conspiracies, full Mcray scenario tests and richer Rowan negotiations. No live deployment.

### v0.35.0
Property purchases, economic share subdivision, transfers, conditional service and revocation, minor inheritance and regency, treasury-funded revenue. Military surrender, troop escrow, ransom, garrison deposits, equipment and ship construction records, battle honors. Authenticated controls and partial intelligence masking. Equipment and ships do not affect battles yet; garrisons do not resist sieges yet; captive NPC autonomy remains incomplete. Title jurisdiction, contested succession, dowries, political marriage, defections and conspiracies remain outstanding. Mcray invasion engagement tested, not full lifecycle. Browser test did not complete. Roadmap 0.36 through 0.40 remains pending.

### 0.36.0
Household service requests, NPC patron acceptance, player consent, wages, mentoring and loyalty; faith careers, donations, local pilgrimage, institutional mediation and leadership, talisman crafting and morale spell. Coastal ship combat bonus and siege equipment/garrison progress modifiers; captive restrictions in mission decisions, campaigns and intentions. Remaining: full naval simulation, captivity across all NPC subsystems, full campaign lifecycle and browser tests, property resale/rental/boundaries, regency disputes, political marriage/dowry/claims/defections/conspiracies, office powers, faith conversion/festivals and geographically routed pilgrimage, distinct ordination and endowment accounting. Service roles and magic are initial foundations, not complete career trees.

### v0.37.0 professions
15 career tracks, 250 generated templates each, up to three active careers, retirement and retained XP, funded daily work, weekly NPC career selection/work, targeted player commissions and mission XP. Career labels do not confer legal titles or offices. Guilds, apprenticeship, professional inheritance, competing offers, specialized economic output, NPC career commissions and advanced autonomy remain pending. v0.38 autonomy and v0.39 Supabase/security integration are not complete; prior military, political, property, religion, magic, geography and economy backlog remains open. No live deployment.

### v0.38.0 acceptance ledger (partial)
Implemented: regional guild membership and dues; mutually accepted apprenticeships; competing escrowed employment offers and recurring wages; child heir nominations for purchased property; consensual property resale; weekly NPC opportunity selection and two-year plan review; bounded private decision chronicles. Authenticated `/advancement` actions and `/state` advancement view. No new browser controls yet.
Open: professional rivalries and inherited businesses/guild positions; autonomous employment offer acceptance, mentorship, religious advancement, courtship integration, adaptive multi-stage strategy and political conspiracies; Rowan household, correspondence, intelligence network and live chat connector; naval battles/blockades and full campaign lifecycle; throne claims, defections, council voting; dynastic marriage/dowry; rentals and physical boundaries; disputed regencies; conversion/festivals/jurisdiction; spell trees/encounters; patronage promotions; natural borders/fog of war; market consumption and merchant profits. Existing foundations are not acceptance-complete. No hosted deployment or browser validation. 

### 0.38.1 interface pass
Adds authenticated local contact selection and dedicated guild, apprenticeship, employment, resale and heir nomination controls. Existing backend eligibility rules remain authoritative. Browser interaction not verified. Artwork remains placeholder-level; political, military, religious, economic, autonomy and hosted integration backlog remains open. This is an interface increment, not the previously proposed complete political release.

### 0.38.2
Voluntary dynastic proposals and dowries, authenticated endpoint and NPC response. Dedicated UI and broader political backlog remain open.

### 0.38.3 political succession
Bloodline claims and recognition, consent-based defection, funded three-stage secret plots, majority council recommendations, and mobile succession and dynastic controls. Claims do not transfer sovereignty; approved council recommendations do not enact policy. Plot discovery, counterintelligence, richer autonomous strategies and browser interaction remain outstanding. Four regression tests added.

### 0.38.4 Economic intelligence foundation
Adds consent-based weekly leases, arrears, tenant termination and landlord termination after two unpaid weeks; leases follow inherited or sold ownership. Adds rectangular parcel subdivision with conserved shares, parent regency petitions and sovereign adjudication, monthly guild voting, professional rivalry XP records, stock-based bid/ask pricing and daily market production/consumption. Authenticated /economy actions and private view; basic mobile controls. Existing estate inheritance covers shops, not independent business entities. Remaining: reconcile legacy share subdivision with parcel geometry, map parcel rendering, tenant occupancy benefits, competing ownership claims, merchant transport profit accounting, autonomous investment strategy, guild powers and rivalry consequences, NPC voting, full UI coverage and browser testing. Pricing and production are provisional.

### v0.38.5 Naval warfare
Adds regional coastal voyages with capacity, food and weather delay, ship-count combat, blockade upkeep and termination on peace, trade shipment delays, siege assistance, authenticated fleet controls and participant battle history. Tests cover voyages, combat, blockade lifecycle, shipment settlement and Mcray invasion-to-peace campaign closure. Simplifications: ships are actor inventory rather than independent fleets; existing trade routes have no transport mode so blockades delay all incoming route shipments; no at-sea interception, crew casualties, or comprehensive fog of war. Browser and hosted multiplayer remain unverified.

### 0.38.7
Adds weekly Rowan planning, relief budget, household roster derived from service ties, outgoing correspondence records, regional assessment and chronicle in authenticated state; fleet command consent, provisional child inheritance and one interception per fleet per day; initial fleet and sacred study controls. Correspondence is not yet delivered to recipients; intelligence is regional assessment, not an agent network. Full fog of war, magical combat, encounters, inheritance schema validation, appointment UI, live chat integration and browser testing remain outstanding. 104 tests passed.

### v0.38.8 consolidation
17 original distinct vector UI illustrations served by an allowlisted endpoint; themed mobile interface and opt-in synthesized ambient drone. Not production cinematic art or music. Regional economic/military statistics and remote map ownership details are restricted; private Rowan household state is no longer exposed to ordinary players. This is partial fog of war, not a comprehensive information-flow audit. Existing gameplay backlog remains open, including magical combat, encounters, contested inheritance, deeper autonomy, browser tests, hosted persistence and age assurance. 106 automated tests passed. No deployment.

### 0.38.9 consolidation
Canonical parentIds fleet inheritance, oath revalidation on command acceptance, one interception per opposing fleet per voyage, reduced ship loss rounding, crew attrition, nomination UI, supernatural encounters and war-only morale dispel, Rowan simulated letter replies, and additional state visibility filtering. Scouting reports no longer unlock live remote regional data. These are incremental protections, not a comprehensive security audit. Production artwork, hosted multiplayer, extended multi-year simulation and browser QA remain pending.

### 0.39.0 incremental persistence and households
Optional `WORLD_DB=/private/world.sqlite` uses Node 22 SQLite WAL and revision-checked transactions. Run a single server process; a stale writer fails closed and must reload by restarting. Existing JSON can seed an empty database. `RUN_CLOCK=yes` advances hourly while the process is alive; no downtime catch-up. `HOST` defaults to loopback. Do not expose without TLS and production review. Pets have care, training, loyalty, lifespan and inheritance; cats provide morale, other species bonuses are pending. Structured NPC letters only, with paid courier watches and probabilistic interception; no free-text player communication added. Production database hosting, comprehensive fog audit, extended simulations, and final artwork remain pending.

### 0.39.1
23 companion species, rare animal leadership gate, annual unicorn quest, breeding with parent records and cooldown, capped trained companion bonuses for marching and combat. Existing pets without sex metadata cannot breed yet. Scout, courier and mystic bonuses are catalogued but not connected. No hosted deployment or production art/audio in this release.

### v0.39.2
Animal genes, regional availability, paid handlers, facility capacity, courier and scouting bonuses, counterintelligence watches. Regional restrictions and costs are provisional; facilities are capacity upgrades, not physical buildings.

### v0.39.3
Trading houses, cargo purchase and cross-region resale, realized profit, competing business heirs and local sovereign adjudication. Monthly NPC merchant founding. Cargo follows its owner; transport-specific costs and loss are not implemented.

## 0.39.3.2
Fixed duplicate sovereign panel declaration. Cargo resale now charges one gold per five units (rounded up), credited to destination treasury and deducted from realized profit. This is a flat freight approximation, not distance-based shipping.

### v0.39.3.3
Military animal formations cost 10 gold, require trained loyal animals and five soldiers, add combat strength, and record battles. Defeat reduces loyalty. Sovereigns can spend 15 gold once daily to expose local active plots that have reached stage one. NPC enterprises evaluate commodity spreads weekly, buy ten units when a profitable destination exists and sell after independently relocating. They do not yet plan transport routes. All three additions have focused regression tests. Remaining departmental backlog, hosted deployment and production media are not completed.

### v0.39.3.4
NPC commercial routes select profitable peaceful neighboring markets, consume provisions and use delayed travel. Animal formations sustain deterministic seeded battle injuries and casualties; health below 50 disables combat contribution. Three regression tests added. Rates provisional; no hosted deployment.

## v0.39.3.5
Forced bloodline claims require local vassal majority and superior military strength; supporting vassals transfer allegiance. Exposed conspiracies permit sovereign pardon or fine. Two regression tests added (129 total). Thresholds provisional; imprisonment, contested land and NPC claim decisions remain pending.

### v0.39.3.6 — Dynastic wealth
Consensual commercial share sales, capital reserves and proportional dividends; disputed land inheritance freezes estate income until sovereign adjudication. Existing businesses migrate shares lazily. Minority share succession, automatic investment portfolios, physical facilities and employee expansion remain pending. Capital reserves are funded by shareholders, not automatically from trading profits. Browser interaction not verified.

### v0.39.3.7
Higher sacred authority: eligible institutional deputies, funded relief, temporary wards, charged inheritable relics, branching grove/ruins expeditions, and rare trust-driven NPC belief changes. Authenticated `/higher-sacred` actions and mobile controls. Costs and probabilities provisional. Full spell trees, unicorn powers, counterspells and browser testing remain pending.

## v0.39.3.8
Independent intelligence agents with consent, escrow, paid assignments and expiring private reports; regional household building records and staffing from existing service ties; Rowan ranks competing stability and provisions objectives and recruits agents. Forgery, physical map placement, agent travel, strategic execution and hosted integration remain pending.

### v0.39.3.9
Minority shares pass to surviving children with deterministic integer remainder allocation. NPCs evaluate existing share offers monthly against realized profits and cash reserves. Unicorn healing costs four provisions, once daily. Intelligence report verification compares reported unrest to current conditions; Rowan distributes assignments across objectives and funds local relief. These are initial mechanics, not a complete deception or justice system.

### Alpha v0.39.4.0
Political trials support fourteen-day captivity and confiscation of half the accused's gold. Political captivity cannot be ransomed and expires automatically. Veterinary care restores animal health; ready elephants contribute to siege progress and defended sieges risk injuries. Staffed regional animal facilities add capacity. Learned dispel can remove an active enemy ward during war. Costs and thresholds are provisional. Forgery, double agents, full investment portfolios, religious trials, production art/audio and hosted synchronization remain outstanding.

### v0.39.4.1 - The Shadow Courts
Covert agent recruitment, consent and escrow, fabricated intelligence, private patron reports, and paid exposure. Verification uses report provenance rather than current unrest. Two regression tests added. Forged letters and autonomous investment portfolios remain pending.

### v0.39.4.2
Monthly autonomous NPC share purchases (10% stakes, 200 gold reserve, up to three existing investments before purchase); unclaimed commercial shares revert to a living adult regional sovereign. Existing player share controls retained. 145 regression tests passed. Land confiscation and forged correspondence remain outstanding.

### v0.39.4.3
Forged NPC correspondence and seal authentication; verdict-bound land confiscation; religious deputy discipline; Rowan autonomous report verification. 147 regression tests pass. Religious trials and political effects of forged messages remain incomplete.

### v0.39.4.4 Sacred Orders
Religious hearings require a prior warning, local jurisdiction and a three-day hearing period. Accused deputies can submit a plea; leaders can acquit, censure or dismiss. Senior deputies require career level four and thirty days of service. Each magical discipline has a third-tier spell requiring nine experience and both earlier spells. Hearing controls are available in the mobile interface. Redistribution and diplomatic consequences of forged letters remain pending.

### v0.39.4.5 — Kingdoms in Motion
Seized estates can be redistributed by the local sovereign to eligible local adults, preserving shares. Minority investors can offer consensual exits; cash-poor NPCs seek monthly buybacks from profitable NPC enterprises. Siege tactics include assault, blockade and engineer-led sapping with different provision costs and progress. Three regression tests cover these mechanics. Existing forged-letter diplomatic consequences and adaptive Rowan political strategy remain pending. Balance and browser QA remain provisional.

### v0.39.4.6 — The Living Kingdoms
NPCs authenticate sensitive correspondence and update personal trust once per delivered letter. Rowan reassesses competing regional needs weekly and transfers actual provisions to shortage regions. NPC defendants and judges resolve existing religious trials using conservative default verdicts. No automatic treaties or new trials are created by this layer.

### v0.39.4.7 — The Age of Alliances
Weekly NPC diplomacy proposes peace under military or economic pressure and alliances based on trust. NPC acceptance evaluates current relations and conditions; player consent remains explicit. A 28-day pair cooldown limits repeated offers. Eligible NPC armies initiate sieges and choose tactics according to engineers, supplies and troop strength. Religious leaders may promote deputies and initiate trials after warnings. Two regression tests cover diplomacy and siege selection; religious autonomy needs dedicated coverage. Existing court and siege interfaces are reused. Long-term political ambitions and tactical casualties remain outstanding.

### v0.39.4.8 - The Bonds of Kingdoms
Weekly allied wartime provision assistance, alliance dissolution records, conditional Rowan alliance proposals, and tactic-dependent defended siege casualties with pledged troop accounting. 157 regression tests passed. Relief transfers are immediate; military reinforcement and treaty enforcement remain pending.

### v0.39.4.9 — The Age of Great Houses
Weekly NPC allied reinforcement dispatches detach up to 20 troops, consume five provisions, and arrive after three days. Invalidated alliances return detachments. Siege tactics now also inflict actual garrison casualties. Three regression tests cover arrival, cancellation, and defender losses. Reinforcements are abstract transit records, not routed map armies; dynastic ambitions and household production remain pending.

### v0.39.5.0
Five-year inherited house ambitions, monthly NPC family support and Rowan relief, weekly staffed facility provision transfers with wages, private house ambition view. Two regression tests.

### v0.39.5.1
Persistent marriage-derived dynastic bonds, inherited representation and monthly local NPC family aid. Private bond view and mobile display.

### v0.39.5.7 — Living World batch (partial)
Adds unanimous inheritance settlements and withdrawal, dead-claimant resolution, inherited feuds and mutual reconciliation, convoy ambush losses, staffed resource workshops, magical ingredient gathering and restorative brewing, and monthly Rowan relief. Authenticated `/living-complete` actions and private state view. Four new regression tests. Convoys still use delayed transit rather than mapped routes; workshops consume two regional inputs for one inventory output; religious hierarchy, advanced portfolio risk, formal dynastic treaties, deeper political manipulation and extended simulation remain open. No hosted deployment.

### 0.39.5.8 — Living world follow-up
Mutual family assistance pacts, same-faith interregional councils, distinct spring and crypt encounters, and regional reinforcement route progress/interception. Pacts and councils end on representative changes. Council formation is available through the authenticated API; mobile displays existing councils. Route fallback is abstract if no graph path exists. Remaining: full institutional hierarchy, portfolio risk, physical facilities, flexible inheritance, advanced espionage and Rowan negotiations.

### 0.39.6.0 player experience preview
Personalized origin narrative, 24 original vector portrait variants, optional synthesized four-chord score. Production cinematic art and full soundtrack remain open.

### 0.39.6.1 — Original soundtrack integration (local continuation)
Three supplied original Iron Oath compositions are included as compressed MP3 playback copies. The soundtrack catalog supports adaptive selection, manual selection, volume and opt-in playback with crossfades. Adaptive selection currently uses troop count and health as provisional signals. Audio streaming supports byte ranges. Original master recordings remain outside the archive. Browser playback and remaining Batch 1 mechanics are not certified complete.

### 0.39.6.2 — Multiplayer groundwork
Server-only age verification primitive, participant-only verified inbox, message IDs, participant-only reports and plan price catalog. Verification provider, moderation operations, hosted authentication, payment webhooks and database synchronization are not yet connected. Do not expose the prototype publicly.

### 0.39.6.3
Persistent Rowan diplomacy: two-year deadline, staged NPC consent, bounded relief, private chronicle. Human consent workflow and hosted infrastructure remain pending.

### v0.39.6.4
Verified age required at message send; authenticated sovereign diplomacy response API and private proposal view. 178 tests pass. Mobile consent UI and external age provider remain pending.

### 0.39.6.5
Private portfolio risk reporting and expanded onboarding prose. Hosted integration and cinematic assets remain pending.

### v0.39.6.6
Account-scoped notices, mobile portfolio and diplomatic consent controls, operator moderation primitive. See continuation.json for unfinished acceptance criteria. No hosted integration or public deployment.

## v0.39.6.7
NPC investment eligibility now protects cash reserves and rejects concentrated or distressed portfolios. See continuation.json for open criteria.

### v0.39.6.8
Adult heirs can unanimously allocate integer estate shares; active family pacts support voluntary local troop transfers. API primitives tested; mobile controls and autonomous obligations remain open.

### 0.39.6.9
Council leadership elections, annual terms, private views and NPC voting. Mobile controls and leadership powers remain open.

### v0.39.7.0
Mobile controls for fractional inheritance, troop aid and council elections; opt-in adaptive procedural ambience. 185 regression tests passed. Browser navigation blocked by administrator policy; interactive verification pending.

### v0.39.7.1
Operator report API: GET /operator/reports and POST /operator/review (reportId, decision). Disabled unless OPERATOR_SECRET is configured with at least 32 characters; use a separate random secret and private TLS access. Shared operator identity is alpha-only. 187 regression tests passed.

### v0.39.7.2
Elected religious leaders can fund local relief; sovereigns can fund seven-day counterintelligence. 189 tests passed. Mobile controls and counterintelligence outcome tests remain open.

### v0.39.7.3
Site-linked staffed production for farms, estates and shops; weekly wages and provisions; 191 regression tests. Physical parcel layout and browser QA remain open.

## v0.39.7.4
Test-only signed Stripe subscription webhook at POST /billing/test-webhook. Disabled unless STRIPE_TEST_WEBHOOK_SECRET, STRIPE_TEST_PATRON_PRICE and STRIPE_TEST_ROYAL_PRICE are configured. Requires server-owned billingCustomer mapping. No checkout or live billing; stale or same-second events require reconciliation. 193 regression tests passed.

### v0.39.7.5
Specialized sawmills and smithies supply regional markets; mobile opening controls. No hosted changes.

### v0.40.0 development — gameplay integration and default atlas (atlas-001)
The interactive terrain atlas is now the default world map (classic map remains as a fallback) with ownership-driven borders, live armies and caravans under fog of war, settlement search and contextual actions. Existing routes without controls were connected, players now receive contextual missions, static assets no longer exhaust the API rate limit, internal-id inputs became pickers and a consequences feed shows what changed. Browser playtest: `node scripts/browser-playtest.mjs` (needs local Chrome; isolated server and temporary world). Operator QA clock `POST /operator/alpha/advance` is disabled unless `ALPHA_QA_CLOCK=yes`. Full findings, including what remains partial or inaccessible: docs/integration-audit.md. Open decision: NPCs never recruit, trade or march, so the world shows no military or commercial motion without players. 260 regression tests pass. No hosted changes.
