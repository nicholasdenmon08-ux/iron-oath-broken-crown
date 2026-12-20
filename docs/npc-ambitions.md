# NPC long-term aims, claims and wills (branch `overnight-ambitions`)

## Aims (`ambition.js lifeAimTick`, daily, each NPC reviewed on one fixed weekday)
Autonomous NPC adults only (`kind==='npc'`, no `accountId`, not Rowan, 18+, not captive). Players choose for
themselves; Rowan acts only on Rowan's own motives (`rowan.js`), so neither ever receives an aim.

Each NPC holds one aim at a time (`a.intentions.aim`) for up to two years (`AIM_DAYS = 730`), taken from their
lifelong ambition:

| ambition | aim | what it changes (all through existing validated actions) | met when |
|---|---|---|---|
| wealth, independent_fortune | wealth | weekly intention becomes **save** (no 10-gold reputation spending) | purse ≥ max(300, 1.5 × purse at adoption) |
| security | land | buys a free farm (120) or home (60) in their own region via `estateAction 'buy'`, keeping 100 in hand | owns any estate record |
| influence | office | joins their profession's guild (`advancementAction 'guild'`, 5 gold); guild votes favour the able | holds a court office, guild or institution leadership |
| knowledge | mastery | weekly intention becomes **study** | best active profession +60 xp |
| family | standing | `chooseSpouse` looks first for a local partner of higher rank | spouse is noble or of higher rank |
| military_glory | renown | (renown comes from real battles) | +5 renown |

Land, office and standing are states: an NPC who already holds one when adopting an aim turns to wealth instead,
so a held state is not re-won (and rewarded) every week.

Closing an aim: achieved → +1 influence; unmet after two years → thwarted, +1 grievance. The last 10 are kept in
`a.intentions.aims` (goal, since, closed, outcome).

## Claims founded by NPCs
A noble (rank 3+) whose office, land, standing or renown aim is thwarted, and who has a bloodline basis
(`succession.claimBasis`), founds a claim (`successionAction 'claim'`, `foundedBy: 'thwarted ambition'`) on a region
whose ruler is neither a player nor Rowan. Weekly, NPC vassals of the incumbent in that region whose loyalty is under
40 or who carry 2+ grievances recognise it. The claimant presses it only through `enforceClaim`, whose existing
rules apply unchanged: claimant present, two or more supporters forming a majority of local vassals, more soldiers
than the loyal side, a 50-gold fee to the region's treasury.

## Wills (`wills.js`)
* Autonomous NPCs of 35+ write a will when they have none, and revise it a year later or when the heir dies: the
  living child they trust most (eldest on a tie), with a third of the purse to a living spouse; a childless NPC
  names a living spouse.
* Player-written wills (`advancementAction 'will'`) are never written or altered by the system.
* `death()` honours a valid will among the deceased's own children (a player's will too: before this, death
  ignored it for gold and items, while estates and enterprises already honoured it). Without a valid will the
  eldest child inherits, as before; an heirless NPC's purse escheats, as before. A spouse-heir receives purse and
  items, never regions.
* Conservation: coins only move from the deceased to living people (tested).

## Evidence
Lean runs (`scratchpad` script `aims-stats.mjs`; tree 1bad238; seed `aims-check-secret-0001`; `initializeStrategy`):

| run | gold conserved | aims achieved (by goal) | aims open | estates bought | NPC wills | claims from aims | players/Rowan with aims |
|---|---|---|---|---|---|---|---|
| 600 NPCs × 365 days | yes | wealth 252, land 98, mastery 208, renown 145, standing 83, office 7 | 677 | 263 | 96 (92 spouse, 3 most-trusted child, 1 eldest) | 0 | 0 |
| 3000 NPCs × 120 days | yes | land 491, standing 205, wealth 38, renown 37, office 11, mastery 11 | 2980 | 605 | 224 | 0 | 0 |

* Only 2 deaths happen in either run, so the inheritance path is evidenced by `tests/npc-wills.test.js`, not by these
  runs. No claims are founded in the first year because a claim needs a two-year aim to fail.
* Office is the hardest aim (7 of ~100 in a year), because court offices and guild or institution leadership are scarce.
* An earlier tree (6f070d4) showed 1008 land "achievements" among about 600 NPCs: a state already held was re-adopted
  and re-won every week. Fixed in 1bad238, with a regression test.

Performance at 10k NPCs × 30 days (`econ-perf.mjs`, run through heavy.sh):

| pair | baseline dfd453e (days/s, mean, worst) | with aims and wills | mean change |
|---|---|---|---|
| 1 | 1.18, 851 ms, 2051 ms | 1.15, 867 ms, 2090 ms (6f070d4) | +1.9% |
| 2 | 1.16, 863 ms, 2082 ms | 1.15, 868 ms, 2012 ms (1bad238) | +0.6% |
| 3 (gc'd heap) | 1.18, 850 ms, 2024 ms | 1.12, 890 ms, 2091 ms (1bad238) | +4.7% |

After a forced GC, the heap is 158 MB on the baseline and 160 MB with aims and wills; the serialised world is 76 MB
in both. A raw end-of-run `heapUsed` of 346 MB was GC timing, not retained state.
