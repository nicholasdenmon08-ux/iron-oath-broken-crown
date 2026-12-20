# Phase III society audit (renderer-independent)

Audited on branch `phase3-society` (from `c12cf41`), 2026-12-19. Status words:

- **Implemented**: server logic, authorization, a route and a view exist, and there are tests.
- **Foundation**: logic and tests exist but the player cannot reach it yet, or only NPCs use it.
- **Planned**: not built.

"Player-facing" means a `server.js` route case exists *and* `mobile.html` / `integration-ui.js` call it.
"Backend-only" means the logic runs in the tick or behind a route that no client control calls yet.

## 1. Professions

| What | Where | Status | Facing |
|---|---|---|---|
| 19 professions, rank titles | `professions.js: professions` | Implemented | Player (`/career`) |
| Join / retire / daily work, career limit 3, belief requirements | `professions.js: careerAction` | Implemented | Player |
| Work outcome, pay from region treasury, outputs (food, health, craft, unrest) | `professional-work.js: professionalWork` | Implemented | Player + NPC |
| Local demand and NPC profession choice | `professional-work.js: localDemand, chooseProfession` | Implemented | Backend |
| Mastery tiers and milestones (5 per profession) | `profession-progression.js: paths, progressionView` | Implemented | Player view |
| Ritual outcomes for mystic professions | `profession-progression.js: ritualOutcome` | Foundation | Backend |
| Weekly career missions for players | `professions.js: careerTick` | Implemented | Player |
| Profession equipment bonus | `possessions.js: professionEquipmentBonus` | Implemented | Player |

Gaps: nothing links a mastery tier to *what work you may be hired for*. Phase III employment now uses
the `paths` milestones as duties with a required tier.
Risks: `careerTick` runs every NPC weekly (O(N)); NPCs never retire from a career except by age.

## 2. Employment

| What | Where | Status | Facing |
|---|---|---|---|
| Actor-to-actor job offer with one-week escrow and weekly wage | `advancement.js: advancementAction offer/accept`, `advancementTick` | Implemented | Player (`/advancement`) |
| Lord/retainer service ties (no wage) | `service.js: serviceAction seek/accept/leave` | Implemented | Player (`/service`) |
| One-off escrowed commissions | `livelihood.js: livelihoodAction offer/accept/decline/cancel` | Implemented | Player (`/livelihood`) |
| Workshop employee pay | `living-complete.js` (workshops) | Foundation | Partly |
| **Household / enterprise / institution employers, duty by tier, terms, resignation, dismissal, refusal reasons, NPC hiring** | `employment.js` (new) | **Foundation** (tested, not routed) | Backend until integrated |

Gaps closed by `employment.js`: no employer other than a person; no resignation or dismissal; no
contract term; no explained refusals; wages in `advancement.js` bypass the audited ledger
(`e.gold-=…; a.gold+=…`). The legacy jobs remain and count as "already employed".
Risks: enterprises have no treasury, so their wages are paid from the owner's purse (documented).

## 3. Mentorship

| What | Where | Status | Facing |
|---|---|---|---|
| Apprentice request/teach, +2 xp weekly, ends at mentor level | `advancement.js: apprentice/teach`, `advancementTick` | Implemented | Player (`/advancement`) |
| Lord mentors a retainer (+1 scholarship skill daily) | `service.js: mentor` | Implemented | Player |
| Institution training course (5–8 xp after 28 days) | `institutions.js: i.apprentices`, `institutionTick` | Implemented | Player (`/institution`) |
| Rowan's branch: NPC career plans seek apprenticeships | `origin/rowan-realism-trade 9e93f7e` (advancement.js) | Not merged | — |
| **Trust-gated mentorship, daily transfer, capacity, graduation, `teach()` hook** | `mentorship.js` (new) | **Foundation** | Backend until integrated |

Gaps closed: no trust requirement, no capacity limit, no hook for other knowledge fields.
Risk: three apprenticeship systems now coexist. `mentorship.js` counts `advancement` apprentices against
capacity and refuses a second mentor in one profession. A later consolidation could migrate
`advancement.apprentices` into `w.society.mentorship.bonds` (a schema bump).
Reconciled on `phase3-reconcile`: `apprenticeship.js` derives one read model from all three stores (no
migration) and every system's conflict/capacity check consults it; see `docs/phase-3-reconcile.md`.

## 4. Relationships

| What | Where | Status | Facing |
|---|---|---|---|
| Trust (average of three stores) | `social-memory.js: socialTrust` | Implemented | Backend |
| Meeting memory, conversation anywhere in a settlement, consent for players, minors excluded | `social-memory.js: rememberMeeting, tavernConversation, conversationConsent` | Implemented | Player (`/tavern-conversation`) |
| Courtship and marriage | `courtship.js`, `dynastic.js` | Implemented | Player (`/dynastic`) |
| Hospitality events raise trust | `hospitality.js` | Implemented | Player (`/hospitality`) |
| Professional rivalry (xp score) | `economy.js: rival` | Implemented | Player (`/economy`) |
| Feuds | `living-complete.js` | Implemented | Player |
| **Friendship (mutual), personal rivalry, real gifts, introductions, mutual public acknowledgement** | `relationships.js` (new) | **Foundation** | Backend until integrated |

Gaps closed: no friendship, no gift of items or gold that affects trust, no introduction mechanic
(the decline text in `tavernConversation` already *promises* that introductions build trust).
Privacy: the bond marker lives on `a.relationships[other].bond` (an existing store). It is private.
Public views show only friendships both people acknowledged, and never rivalries, trust or gifts.

## 5. Correspondence

| What | Where | Status | Facing |
|---|---|---|---|
| Account-to-account free-text messages (age-verified, same band, blocklist) | `safety.js: message` | Implemented, locked by age assurance | Locked |
| "Deliver correspondence" as a household objective | `professions.js` objectives | Flavour only | — |
| **Templated letters with travel-network delay, interception on real route risks, minor/kin rules, inbox views** | `correspondence.js` (new) | **Foundation** | Backend until integrated |

No free text is accepted. Letters cost a 1-gold courier fee paid to the sender's region treasury.

## 6. Dynasties

| What | Where | Status | Facing |
|---|---|---|---|
| Player descendants (≤5 characters) | `dynasty.js: createDescendant, linkFamily` | Implemented | Player |
| Marriage proposals, dowry | `dynastic.js` | Implemented | Player |
| Canon houses | `courtship.js: initializeHouses` | Implemented | — |
| Succession, wills, regency claims | `succession.js`, `advancement.js will`, `economy.js regencyClaim` | Implemented | Player |
| Protected heirs, lineage redaction | `heir-privacy.js: hiddenHeirs, redactLineage` | Implemented | All views |
| House legacy, bloodlines | `house-legacy.js`, `bloodlines.js` | Implemented | Player |

No new dynasty code in this phase. The society modules use `hiddenHeirs` in every view and refuse
contact with protected heirs except by their parent or guardian (`society-common.js: kin`).

## 7. Commerce

| What | Where | Status | Facing |
|---|---|---|---|
| Market prices (food 1000 / wood 500 / iron 200 targets) | `economy.js: marketPrice` | Implemented | Player |
| Leases, parcels, guild votes, rivals | `economy.js: economicAction` | Implemented | Player (`/economy`) |
| Buy/sell/process/ship goods, remote sale | `production-chain.js: productionAction` | Implemented | Player (`/production-chain`) |
| Enterprises: found, shares, capitalisation, dividends, exit | `enterprise.js` | Implemented. Rowan's investment-exit worker owns it | Player (`/enterprise`) |
| NPC merchant routes and cargo | `enterprise.js: autonomousTrade, planMerchantRoutes` | Foundation (NPC) | Backend |
| Rowan branch: cargo liquidation, food spoilage | `origin/rowan-realism-trade` | Not merged; needs its own tests and balance review | — |

Not changed here. Coordination with the investment-exit worker happens through docs only.

## 8. Material production (wood, iron, straw, rock)

| Material | Where | Status |
|---|---|---|
| wood | `r.market.wood`; produced by `ecology.harvestTimber` in `economicTick`; used by recipes, artisan work, commissions | Implemented |
| iron | `r.market.iron`; `production-chain.backgroundIron`, `extractOre`, mineral deposits | Implemented |
| straw | none | **Added as a foundation**: `society-materials.js`, separate stockpile, off by default |
| rock / stone | Only as item material (`possessions.js` oracle_stone, sacred_relic) and geography `resources:['stone']` | **Added as a foundation**: `stone` (alias `rock`), off by default |

Building components with stable IDs: `timber-frame`, `plank-floor`, `iron-fittings`, `thatch-roof`,
`stone-foundation`, `rubble-wall`, `daub-wall`.
Risk avoided: `economicTick` loops over every key of `r.market`. Adding straw or stone there would
give them a default price target of 500. They are therefore kept out of `r.market`.

## 9. Ecology

| What | Where | Status | Facing |
|---|---|---|---|
| Forest, ancient forest, wildlife, predators, fish, herbs and soil fertility with regrowth | `ecology.js: ecology, ecologyTick` | Implemented | Backend |
| Harvest limited by policy | `ecology.js: harvestResource, harvestTimber` | Implemented | Backend |
| Conservation policy, reintroduction | `ecology.js: ecologyPolicy, reintroduce` | Implemented | Player (`/conservation`) |
| Annual migration between regions | `ecology.js: landscapeTick` | Implemented | Backend |

Gap: no ecological cost for straw or stone yet. The straw yield scales with ecology fertility.
Quarry depletion is planned.

## 10. Diplomacy entry points from the person panel (documentation only)

- Respond to an NPC diplomatic plan: `POST /diplomacy/respond {planId, decision}` → `diplomacy.js: diplomacyRespond`. View: `diplomacyView(w,id)`.
- Compacts and alliances: `POST /compact` → `fealty.js: compactAction`. Alliance state: `alliances.js`.
- Levy request and answer: `fealty.js: levyRequest, levyAnswer`.
- War declaration (ruler only): `POST /war`.
- Marriage proposal: `POST /dynastic {action:'propose', other}`.
- A Phase III `alliance` letter is a templated *proposal only*. It changes no treaty. The panel can
  offer "Write proposing alliance" next to the real `/compact` action.
