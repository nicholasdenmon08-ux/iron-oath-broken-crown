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
