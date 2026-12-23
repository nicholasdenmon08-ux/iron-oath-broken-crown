# Tactical field battle and storied arms (overnight-battle)

Builds on Rowan's prototype (branch `rowan-tactical-battlefield`, 785942f and 6c4768a). The pure engine,
its order rules and its tests were ported; the fictional training preview was not, because the live battle
replaces it.

## Modules
- `tactical/engine.js`: the pure, deterministic engine. It has no world access and no clock. From Rowan:
  the grid, terrain costs, facing and rear attacks, brace, charge, ammunition, line of sight, command aura,
  the one-use rally, morale shock and AI orders. Added here: terrain drawn from the real place's landform,
  deployment zones with a reserve, four formations, reinforcements, flight and pursuit, retreat, surrender,
  captures, personal combat between named people, fog of war, and `tacticalView` (one side only, no seed).
- `tactical/encounter.js`: the world side. Engagement follows the rules of `strategy.js battle()`: hostile,
  at war or civil enemies, same kingdom, adult, no truce, not marching or captive. Both armies, and up to two
  allies (sworn officers, vassals or the liege), are held in escrow with `detach` and returned with `restore`.
  Settlement writes fallen men through `militaryDemographicLoss` and pledged losses, prisoners to
  `warLedger.prisoners`, and captive commanders to `warLedger.captives`. It also records injuries (`life.js
  injure`), NPC officer deaths (`world.js death`; never players, rulers or canonical characters), item wear
  and capture, renown, `recordMilitaryResult`, deeds and distinctions, `strategyJournal`, and a `battle`
  chronicle event. `tacticalTick` runs at the start of the daily tick and settles unfinished battles from the
  day before by standing orders.
- `tactical/heirlooms.js`: item history in the existing `a.items[id].history`. Verified events come only from
  resolved events. Legends live in `item.legends`, always marked unverified. Fame is earned and never bought.
- `tactical/heirloom-view.js`: views of the house's heirlooms, a single item and the Grand Library's armoury
  roll. Protected heirs and minors are redacted.
- `tactical-ui.js`: the Phaser battlefield, the deployment and orders panel (a side panel on desktop, a
  bottom panel on phones), and the heirlooms sheet.

## Routes
- `GET /tactical`
- `POST /tactical/engage {defender}`: costs one daily activity turn.
- `POST /tactical {action: deploy|orders|retreat|surrender|release}`
- `GET /heirlooms?view=house|item|roll`

While an actor is in the field, their other army orders are refused.

## Invariants (tests)
- For each side, `initial = survivors + fallen + captured`.
- Across the world, soldiers before = soldiers after + dead + wounded sent home + prisoners.
- A battle creates no gold and no items. The world clock never moves. Minors are never attached to a battle.
- Personal kills come only from `personal-combat` actions, never from formation losses.

## Known gaps
- The defender always fights with server standing orders, including when the defender is a player, so live
  PvP orders are not built yet.
- Battles between two NPC armies still use the abstract `strategy.js battle()`.
- Rank-and-file soldiers are counts, not named people. Only commanders and sworn officers have names.
- The AI reads the full battle state; only the player's view applies fog.
- Battlefield art is procedural, drawn in Phaser. Nobody has approved production sprites.

# Round 2: terrain, sieges, standing orders, NPC war (phase3-tactical)

## Rules (tactical/engine.js, state version 4; older saved battles keep their rules)
- **Rivers**: two fords (y=2, y=9) and a bridge (y=5) cross a winding river (`riverX`, `bankOf`). Men standing in a ford take ×1.35 damage and strike at ×.75; the bridge has no flanks. The AI forces a crossing only when it is clearly stronger (×1.1 attacking, ×1.4 defending side) and spreads to the least-defended crossing; holders stay on their bank. **Deadline**: from turn 10, three turns with no crossing contested end the day: a *stand-off* (draw) if no crossing was ever fought over, otherwise *crossing held* by the side on its bank (unless one side is ≥1.25× the other). This fixes river battles dragging to nightfall.
- **Sieges** (`createBattle({siege: {gateHp, ladders}})`): a wall column with two towers and a gate. Garrison deploys on the wall (`view.zone`); the gate is impassable until rammed (`kind: 'assault'`; engineers ram hardest, murder holes cost 4%); ladders (engineers or siege equipment) take unmanned wall at 5% loss, 14% beside a defender. Walls halve shot and blunt melee, towers more; archers on walls reach +1. Not inside by dusk: *repulsed*; attackers inside: *stormed*.
- **Supply**: `supply: [a, b]` 0–100 from food against soldiers. Under 40 a host starts tired; under 20 it loses heart every turn.
- **Standing orders** per formation: `{posture: auto|hold|defend|advance|skirmish, withdrawAt: null|%, pursue: bool}`, set in advance (actor defaults) or mid-battle (no turn passes); hidden from the enemy; an untouched formation follows them; `pursue: false` takes fewer prisoners and spares the beaten.
- Troops carry `kit {owner, colours, tier}` (the lord who brought them) and `veteran`; mixed allied columns now restore to their owners by kind (fix: `mixed` was dropped).

## Routes and actions
- `POST /tactical {action: 'storm'}`: the besieger storms the town. One of the day's activities. Hostile garrisons go into escrow (`'garrison:'+placeId`); gate = clamp(100−85·progress/fortification, 15, 100); garrison supply from regional food minus blockade. Carried: the region passes as `siegeTick` would. Repulsed: `sieges[r].assaults++` (+5 progress if the gate fell). Route `/tactical/storm` was left out of server.js on purpose so the merge with phase3-absence stays clean.
- `{action: 'standing', unit, posture, withdrawAt, pursue}` and `{action: 'standing-defaults', standing}`.
- The overview adds `siege` (the storm offer: garrison as a rough word, never a number), `standing`, `supply` and `record.battles` (service record, ≤40).

## NPC military life (tactical/npc-war.js, from campaignTick)
Each natural day, autonomous NPC lords (never players, accounts, Rowan, canon figures, minors, captives or anyone travelling or in battle) storm a besieged town at ≥2.5× its garrison, fight a weaker hostile autonomous lord (≥1.2×) **headless through the same engine** (`fieldBattleHeadless`, `stormHeadless`), sue for a 30-day truce when outnumbered 2.5× (at most monthly), mobilise sworn vassals, recruit while at war (sworn lords only), and demobilise after 30 days of peace. Caps: 2 battles and 24 acts a day, 60 ms budget; measured in `w.npcWar.perf`. `scripts/npc-war-perf.mjs` (8 lords a side, 10 days): headless battle median 8.6 ms, max 30 ms; whole tick median 16 ms, max 26 ms.

## Death hook (Right of Absence)
Every battlefield death, including headless NPC battles and storms, settles through `settle()` in tactical/encounter.js, which has exactly two kill sites (lost single combat; fell with a broken formation). Round 2 leaves them textually unchanged so phase3-absence's `hostileDeath(w, …, {cause: 'personal-combat' | 'battle'})` merges cleanly. A battle is server state in `w.tactical.active`; a player leaving does not cancel it: `tacticalTick` settles it by standing orders at the turn of the day (tested). `tests/tactical-war.test.js` fails if any tactical file adds another kill site.

## Records and storied arms
`combatRecord(item)` (heirlooms.js): battles by outcome, confirmed kills, single combats won and lost, generations inherited, each wielder's share and the line of keepers, from the verified history only; `itemEpithet` states documented fact only; legends are counted apart and never shown as fact. Losing duelists' weapons get a `personal-defeat` event. Commanders carry `record` and `storied` gear with epithets into the battle view.

## Balance (scripts/tactical-balance.mjs, 12 seeds)
Strong win / weak win / draw %, with % ending at nightfall; before = engine at 519b17d, after = round 2. 288 battles per open-field row, 96 per river row, 24 per siege row.

| Bucket | Before | After |
|---|---|---|
| Open field 1:1 | 47/44/9, nightfall 13 | 43/41/15, nightfall 5 |
| Open field 1.3:1 | 91/6/3, nightfall 8 | 89/10/1, nightfall 3 |
| Open field 1.6:1 | 97/3/0 | 99/1/0 |
| Open field 2:1 | 100/0/0 | 100/0/0 |
| Led 80 vs 50 at 1:1 | 61/18/21, nightfall 42 | 74/11/15, nightfall 18 |
| River 1:1 | 42/25/33, **nightfall 52**, 21 turns | 20/24/56 (mostly stand-offs), **nightfall 1**, 11 turns |
| River 1.3:1 | 91/5/4, **nightfall 42** | 92/7/1, **nightfall 7** |
| River 2:1 | 100/0/0, nightfall 1 | 100/0/0, nightfall 1 |
| Siege 1.5:1, gate intact | (no sieges) | attacker 8 / garrison 83 / 8 |
| Siege 1.5:1, gate battered (40) | | 29/71/0 |
| Siege 2:1, gate intact / 40 | | 96/4/0 · 100/0/0 |
| Siege 3:1, gate intact / 40 | | 100 · 100 |
| Siege 2:1, starving garrison | | 100/0/0 (12 turns instead of 17) |

Every bucket conserves men (survivors + fallen + prisoners). Engine cost rose from about 3 ms to 8 ms a battle (path-aware AI).

## Screenshots
`scripts/battle-shots-r2.mjs --scenario river|siege` → `docs/screenshots/battle/round2-*` (desktop 1440×900, phone 390×844, commander close-up).

## Remaining gaps
- NPC lords do not yet negotiate terms beyond truces, nor march between kingdoms to start campaigns; they fight where they stand.
- No sally-out by garrisons; no mining; siege towers are not modelled (ladders and rams only).
- Officers are named per formation but have no separate delegation UI beyond standing orders.

## Woodland, concealment and cover (Sprint 141, phase 3)

`GROUND_RULES` in `tactical/engine.js` is the authority for what each kind of ground does. Concealment is not cover.

- **Woods conceal.** A formation there is hidden while no enemy is within two cells (three for light horse) and it struck no blow last
  turn. Hidden formations cannot be targeted, are missing from the enemy's view, and leave no gap in the ground an enemy may enter.
  The computer opponent is bound by the same rule and has to search.
- **Ambush.** A hidden formation that strikes without moving first hits a fifth harder, counts as a flank attack, ignores brace and
  shield wall, and shakes the enemy's morale. It is then seen.
- **Woods are always passable.** They cost two moves a cell, undo shield walls and wedges while a formation stands in them, weaken
  horse by a quarter and forbid a charge that ends in them. They do not shelter anyone in hand-to-hand fighting.
- **Solid cover** is a wall, a tower or a slope: it shelters men whom everyone can see.

**Contract for the renderer (Gravity).** Draw from the player's `tacticalView` only. `units` holds exactly what that player may see;
`hiddenEnemy` says how many enemy formations are unseen, never where. `hidden: true` on a unit of the player's own means the enemy
cannot see it. `terrain[y * width + x]` names the ground. The line "X sprang an ambush on Y" in `log` marks an ambush. Never draw hidden
enemies, never infer them, and never block movement through `woods`.

## Companies that remember (Sprint 141, phases 3 and 7)

`companies.js`. Ten or more men of one arm who fight under the same commander become a company, named for the place of their first
victory. Cohesion (0-100) grows with each battle, falls with losses, and is diluted by recruits. Its only effect is that losses shake
the company up to a quarter less. A destroyed company keeps its record and is not replaced. Numbers in `COMPANY` are provisional.

For the renderer: a unit in `tacticalView` has `company` (its name or null), seen by both sides; `cohesion` is only on one's own units.
Limits: an ally's column fights under its largest arm; prisoners who return count as new men.
