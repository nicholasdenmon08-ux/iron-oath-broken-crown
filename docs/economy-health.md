# Economy health: food, treasuries and unrest (branch `overnight-economy`, 2026-12-20)

Nothing here touched the live world. Every number comes from offline, seeded simulations:
`scripts/economy-health.mjs <days> <npcs> <seed> [--json out] [--bare]`.

- It builds `seedWorld(npcs)`, then calls `initializeStrategy`. The live server does the same on every `/state`
  request: it sets region neighbours. `--bare` skips that step, as the old soak scripts did.
- It ticks with a fixed secret.
- Through the `tick(w, secret, observe)` checkpoints, it attributes every change to the subsystem that made it.
  The tracked quantities are total gold, regional granary (`foodSupply`), market food, grain reserve, household
  food, treasury and unrest.
- "Before" is `875268c`, the deployed commit, run from a `git archive`. "After" is this branch (`bff73e1`).

The live alpha is at world day 6, so it cannot show long-run symptoms yet. Its state endpoints require a login,
so only `/world-clock` was probed, read-only.

## Symptoms reproduced

These counts are region-days, before the fixes. Each run has 6 regions.

| run | treasury < 50 | treasury < reserve | granary < 1 day of demand (famine) | market food < 200 | unrest ≥ 60 / ≥ 80 |
|---|---|---|---|---|---|
| 600 NPCs, 365 days, seed 1 | 719 (33 %) | 1367 | 10 | 0 | 0 / 0 |
| 600 NPCs, 730 days, seed 2 | 2165 (49 %) | 3511 | 26 | 0 | **43 / 23** (Yamamah, days 124–167 and 374–377) |
| 3000 NPCs, 150 days | 239 | 327 | 6 | 3 | 0 / 0 |
| 10k NPCs, 30 days | 56 | 76 | 0 | 64 (every region, weekly) | 0 / 0 |
| 10k NPCs, 120 days | 232 | 287 | 2 | **346** (markets at 0–85 by day 120) | 0 / 0 |

Other symptoms:

- Total regional treasury fell from 29k to 1.1k within a year at 600 NPCs. This matches the 29,021 → 1,181 reported
  in `docs/engines-evaluation.md`.
- Granaries grew from 34k to 984k.
- Total gold was **conserved** in every run, with zero drift on every day. Nothing leaked; the money and food were in
  the wrong places.

`--bare` (no neighbours) gave identical figures for seed 1. Grain relief never fired there anyway, because the
deficit region's treasury was empty.

## Root causes, with evidence

### 1. Treasuries: the daily wage drained the whole treasury, and the order of `w.actors` decided who was paid

`world.js tick` paid every living NPC or player `min(treasury, 3)` gold a day from the region treasury. Taxes
brought back only 0.5 % of a person's purse a day, about 1 gold on 200. The treasury's real income is weekly:
`intentionTick` "build reputation" payments and household food purchases in `livelihoodTick`.

The result was a weekly sawtooth. Weekly inflows refilled the treasury, and the daily wage emptied it within a few
days. Once it was empty, only the residents listed first in `w.actors` were paid.

Attribution, before, at 600 NPCs over 365 days (all regions, gold):

| subsystem | treasury change |
|---|---|
| regional step (wage − tax) | −298 599 |
| `intentionTick` (build reputation, study) | +278 290 |
| `careerTick` (professional pay) | −123 134 |
| `livelihoodTick` (household food purchases) | +60 743 |
| `advancementTick` | +41 400 |
| `npcDecisions` | +33 038 |

Total gold was conserved, with no drift on any day. The money did not vanish; it sat in purses. With an empty
treasury, everything paid from the treasury stalled:

- weekly estate revenue: `min(treasury, …)`, so estate owners, including players, often received nothing;
- grain relief imports (`treasury*10` cap);
- the emergency fiscal levy, which raises unrest.

**Fix** (`public-finance.js wagePlan`, used by `world.js`):

- The wage pool for a day is one seventh of the treasury above its reserve. The reserve is the fiscal target,
  `max(300, ⌈population/20⌉)`, the same level `fiscal.js` levies towards.
- The pool is shared equally, at most 3 gold each, as before.
- Leftover single coins rotate with the day, so nobody is permanently last in line.

In steady state, aggregate wages still equal the treasury's net income. What changes is that the treasury keeps a
buffer and the pay is fair. No gold is created.

### 2. Food: the harvest went into a granary that never reached the market households buy from

There are two separate food pools:

- the regional granary, `r.foodSupply`, which receives the harvest and pays the population's abstract demand;
- the market, `r.market.food`, which named NPCs buy from weekly.

Nothing moved food from the granary to the market. At 600 NPCs the granaries grew without limit: 34k → 984k in a
year, more than 150 days of demand per region. At 10k NPCs the markets emptied every week: 64 region-days below 200
food in 30 days. Named-NPC purchases scale with the NPC count, but market production scales with the abstract
population.

Yamamah, the arid region (harvest factor .14 against .18; drought harvest 45 %), has no granary surplus at all. Its
market and granary ran low while every neighbour held months of grain. Grain relief between regions existed, but
the deficit region paid from a treasury that the wage drain kept near zero.

**Fixes** (`public-finance.js releaseGranary`, `provisions.js`). All of them are transfers:

- **Daily:** a granary that cannot cover the next day's demand draws on its own grain reserve. Before, it waited for
  the weekly pass, so Yamamah went hungry with a full reserve.
- **Weekly:** a granary releases its stock above 14 days of demand into its own market, up to twice the market target of
  1000.
- **Weekly:** a market below its target buys spare grain from a neighbour's granary (above the neighbour's 14 days) at the
  public-grain rate of 1 gold per 10, paid treasury to treasury. Enemies at war do not trade.

### 3. Unrest

Unrest is reset by the regional step each day: +4 when the granary cannot meet demand, −1 otherwise, and +2 when tax
is above 12. Three other drivers add to it:

- `fiscal.js`: an emergency levy whenever the treasury is below half its target. It adds +1 to +3 unrest plus
  half the fiscal pressure, and the pressure ratchets up by +1 a week while it fires.
- `engine.js advance`: **+5 per expired military, governance or survival mission**.
- Smaller deltas from courts, Rowan and religion.

In the first year, no seeded run went above 60 (600, 3000 and 10k NPCs). The persistent high unrest appears in the
second year (seed `economy-health-2`, 600 NPCs, 730 days): Yamamah held 60–100 for over 40 days (days 124–167).
Attribution over the 2 years:

- mission expiry +1151 (before) / +1226 (wage fix only);
- the fiscal levy +442 before, 0 after the treasury fix, because the levy no longer fires;
- the regional step −1551.

The episode began with a famine. Yamamah's arid harvest could not be covered by relief: the neighbours had grain,
but Yamamah's treasury was empty. Two drivers then kept it high:

- **Fiscal ratchet.** With treasuries empty, weekly levies fired, and fiscal pressure (up to 11 in Valewood in year
  2) raised each levy's unrest. The treasury fix removes this: the levy never fired in any "after" run.
- **Mission-expiry pile-up.** Personal offers to NPCs (up to 24 a day, scaling with the NPC count) and the weekly
  regional crisis missions all lapse on their own schedules, and each lapse added +5. On some days a region took
  +30 or more at once (Yamamah 60 → 97 on day 132). The 1-a-day recovery cannot keep up, and unrest of 65 or more
  itself issues another military mission, which is a feedback loop. **Fix:** lapsed crises add +5 to a region at
  most once per day. A single lapse behaves exactly as before; trust penalties and escrow refunds stay per mission.

### 4. Smaller structural leaks found on the way

- **Heirless NPC gold was frozen.** `world.js death()` passed gold only to a child. Otherwise the gold stayed on the
  dead actor forever: still counted in total gold, but out of circulation. It now escheats to the regional
  treasury through `transferGold` (ledger reason `escheat: no heir`). Players are untouched.
- **NPC sovereigns never settled inheritance disputes,** so land with several heirs stayed frozen. Fixed; see
  Society below.

## Before and after

"Before" is `875268c`. "After" is `fb07507` (all fixes), except for the 10k × 120 run, which is `bff73e1`. That
commit includes the wage, granary and market fixes but not the daily reserve draw or the cap on unrest from lapsed
missions.

Column key:

- **treasury / granary / market:** sums over the 6 regions;
- **min…:** the worst region;
- **yFood / yDays:** Yamamah's granary, and the same in days of demand;
- **maxUnrest / avgUnrest:** across the regions.

### 600 NPCs, 730 days, seed `economy-health-2` (the run with persistent unrest)

| day | treasury (before → after) | minTreasury (before → after) | granary (before → after) | market (before → after) | minMarket (before → after) | yFood (before → after) | yDays (before → after) | maxUnrest (before → after) | avgUnrest (before → after) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 29168 → 29168 | 4830 → 4830 | 34290 → 34290 | 6474 → 6474 | 986 → 986 | 4635 → 4635 | 4.6 → 4.6 | 34 → 34 | 34 → 34 |
| 90 | 6793 → 11164 | 224 → 1487 | 343001 → 342036 | 43342 → 44238 | 3207 → 4163 | 6341 → 6341 | 6.3 → 6.3 | 5 → 5 | 2 → 2 |
| 180 | 1117 → 9292 | 120 → 1506 | 570976 → 570021 | 66715 → 67650 | 4501 → 5510 | 4884 → 4884 | 4.8 → 4.8 | 44 → 0 | 7 → 0 |
| 270 | 858 → 8957 | 120 → 1290 | 900163 → 899208 | 100789 → 101780 | 7433 → 8472 | 6642 → 6632 | 6.6 → 6.5 | 0 → 0 | 0 → 0 |
| 360 | 1353 → 7994 | 120 → 1227 | 965260 → 964315 | 109432 → 110554 | 8842 → 9940 | 1633 → 1633 | 1.6 → 1.6 | 25 → 2 | 5 → 1 |
| 450 | 996 → 6648 | 100 → 1013 | 1314452 → 1313512 | 145540 → 146941 | 10238 → 11422 | 2043 → 2043 | 2.0 → 2.0 | 2 → 2 | 1 → 1 |
| 540 | 1644 → 5736 | 162 → 809 | 1581048 → 1579977 | 173217 → 175290 | 11766 → 13290 | 6523 → 6523 | 6.4 → 6.4 | 19 → 3 | 6 → 1 |
| 630 | 2335 → 5277 | 323 → 668 | 1905066 → 1903995 | 208336 → 211141 | 14842 → 16488 | 7724 → 7724 | 7.5 → 7.5 | 4 → 4 | 1 → 1 |
| 720 | 569 → 5662 | 80 → 795 | 2013576 → 2010508 | 222808 → 226448 | 17141 → 18948 | 5319 → 3322 | 5.1 → 3.2 | 12 → 5 | 4 → 1 |
| 730 | 117 → 4663 | 0 → 626 | 2048013 → 2044945 | 226492 → 230318 | 17394 → 19236 | 5670 → 3673 | 5.5 → 3.5 | 8 → 2 | 3 → 0 |

Region-day counts over the run:

```
before {"famineRegionDays":26,"treasuryBelow50":2165,"treasuryBelowReserve":3511,"marketBelow200":0,"unrestOver60":43,"unrestOver80":23,"goldStart":234920,"goldEnd":234920,"msPerDay":673,"worstDayMs":1399}
after  {"famineRegionDays":0,"treasuryBelow50":1,"treasuryBelowReserve":17,"marketBelow200":0,"unrestOver60":0,"unrestOver80":0,"goldStart":234920,"goldEnd":234920,"msPerDay":670,"worstDayMs":1374}
```

### 600 NPCs, 365 days, seed `economy-health-1`

| day | treasury (before → after) | minTreasury (before → after) | granary (before → after) | market (before → after) | minMarket (before → after) | yFood (before → after) | yDays (before → after) | maxUnrest (before → after) | avgUnrest (before → after) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 29215 → 29215 | 4830 → 4830 | 34290 → 34290 | 6474 → 6474 | 986 → 986 | 4635 → 4635 | 4.6 → 4.6 | 34 → 34 | 34 → 34 |
| 60 | 16813 → 17167 | 1062 → 1288 | 248838 → 247873 | 31884 → 32833 | 2608 → 3569 | 7423 → 7423 | 7.4 → 7.4 | 10 → 10 | 3 → 2 |
| 120 | 4145 → 10580 | 490 → 1505 | 409219 → 408254 | 50070 → 50937 | 2833 → 3776 | 1641 → 1641 | 1.6 → 1.6 | 19 → 3 | 4 → 1 |
| 180 | 884 → 8673 | 120 → 1227 | 570981 → 570026 | 66880 → 67750 | 4506 → 5459 | 4884 → 4884 | 4.8 → 4.8 | 0 → 0 | 0 → 0 |
| 240 | 1436 → 8525 | 140 → 1111 | 793802 → 792847 | 89664 → 90574 | 6551 → 7510 | 8999 → 8999 | 8.9 → 8.9 | 2 → 2 | 1 → 1 |
| 300 | 416 → 7509 | 0 → 1023 | 931500 → 930545 | 105430 → 106406 | 8606 → 9586 | 8160 → 8160 | 8.0 → 8.0 | 5 → 5 | 2 → 2 |
| 360 | 1114 → 7860 | 120 → 1207 | 965255 → 964305 | 109906 → 111042 | 8673 → 9666 | 1633 → 1633 | 1.6 → 1.6 | 36 → 13 | 6 → 3 |
| 365 | 1487 → 6939 | 126 → 976 | 983956 → 983006 | 111842 → 112985 | 8722 → 9714 | 1651 → 1651 | 1.6 → 1.6 | 34 → 12 | 6 → 3 |

Region-day counts over the run:

```
before {"famineRegionDays":10,"treasuryBelow50":719,"treasuryBelowReserve":1367,"marketBelow200":0,"unrestOver60":0,"unrestOver80":0,"goldStart":234920,"goldEnd":234920,"msPerDay":397,"worstDayMs":953}
after  {"famineRegionDays":0,"treasuryBelow50":0,"treasuryBelowReserve":0,"marketBelow200":0,"unrestOver60":0,"unrestOver80":0,"goldStart":234920,"goldEnd":234920,"msPerDay":388,"worstDayMs":861}
```

### 3000 NPCs, 150 days

| day | treasury (before → after) | minTreasury (before → after) | granary (before → after) | market (before → after) | minMarket (before → after) | yFood (before → after) | yDays (before → after) | maxUnrest (before → after) | avgUnrest (before → after) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 24550 → 29698 | 4030 → 4879 | 34290 → 34290 | 6474 → 6474 | 986 → 986 | 4635 → 4635 | 4.6 → 4.6 | 34 → 34 | 34 → 34 |
| 30 | 21183 → 45563 | 1369 → 6059 | 139361 → 131547 | 8507 → 16050 | 917 → 2246 | 6166 → 6166 | 6.2 → 6.2 | 28 → 28 | 12 → 11 |
| 60 | 3753 → 31105 | 100 → 2633 | 248838 → 241024 | 9441 → 15876 | 414 → 1556 | 7428 → 7428 | 7.4 → 7.4 | 18 → 18 | 4 → 3 |
| 90 | 2284 → 25358 | 120 → 2438 | 343001 → 334102 | 12202 → 18194 | 1769 → 732 | 6341 → 6341 | 6.3 → 6.3 | 5 → 5 | 2 → 2 |
| 120 | 25897 → 45143 | 1344 → 5032 | 409214 → 398138 | 7877 → 15993 | 919 → 2085 | 1641 → 1641 | 1.6 → 1.6 | 19 → 3 | 4 → 1 |
| 150 | 6808 → 30069 | 100 → 3224 | 481085 → 468222 | 7299 → 16165 | 865 → 1474 | 7447 → 7475 | 7.4 → 7.4 | 24 → 1 | 4 → 0 |

Region-day counts over the run:

```
before {"famineRegionDays":6,"treasuryBelow50":239,"treasuryBelowReserve":327,"marketBelow200":3,"unrestOver60":0,"unrestOver80":0,"goldStart":714920,"goldEnd":714920,"msPerDay":714,"worstDayMs":1808}
after  {"famineRegionDays":0,"treasuryBelow50":0,"treasuryBelowReserve":0,"marketBelow200":0,"unrestOver60":0,"unrestOver80":0,"goldStart":714920,"goldEnd":714920,"msPerDay":691,"worstDayMs":1553}
```

### 10k NPCs, 30 days

| day | treasury (before → after) | minTreasury (before → after) | granary (before → after) | market (before → after) | minMarket (before → after) | yFood (before → after) | yDays (before → after) | maxUnrest (before → after) | avgUnrest (before → after) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 10477 → 36625 | 1698 → 6045 | 34290 → 34290 | 6474 → 6474 | 986 → 986 | 4635 → 4635 | 4.6 → 4.6 | 34 → 34 | 34 → 34 |
| 10 | 43735 → 110382 | 1363 → 14341 | 67840 → 67840 | 1601 → 1601 | 0 → 0 | 2535 → 2535 | 2.5 → 2.5 | 33 → 33 | 24 → 24 |
| 20 | 107 → 70517 | 0 → 8502 | 104750 → 95930 | 3003 → 11664 | 273 → 832 | 2120 → 2120 | 2.1 → 2.1 | 31 → 31 | 19 → 18 |
| 30 | 58037 → 136508 | 3410 → 15843 | 139361 → 113488 | 930 → 13259 | 116 → 2116 | 6166 → 6166 | 6.2 → 6.2 | 29 → 29 | 15 → 13 |

Region-day counts over the run:

```
before {"famineRegionDays":0,"treasuryBelow50":56,"treasuryBelowReserve":76,"marketBelow200":64,"unrestOver60":0,"unrestOver80":0,"goldStart":2114920,"goldEnd":2114920,"msPerDay":1270,"worstDayMs":2415}
after  {"famineRegionDays":0,"treasuryBelow50":0,"treasuryBelowReserve":0,"marketBelow200":16,"unrestOver60":0,"unrestOver80":0,"goldStart":2114920,"goldEnd":2114920,"msPerDay":1197,"worstDayMs":2349}
```

### 10k NPCs, 120 days (after = `bff73e1`)

| day | treasury (before → after) | minTreasury (before → after) | granary (before → after) | market (before → after) | minMarket (before → after) | yFood (before → after) | yDays (before → after) | maxUnrest (before → after) | avgUnrest (before → after) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 10477 → 36625 | 1698 → 6045 | 34290 → 34290 | 6474 → 6474 | 986 → 986 | 4635 → 4635 | 4.6 → 4.6 | 34 → 34 | 34 → 34 |
| 30 | 58037 → 136508 | 3410 → 15843 | 139361 → 113488 | 930 → 13259 | 116 → 2116 | 6166 → 6166 | 6.2 → 6.2 | 29 → 29 | 15 → 15 |
| 60 | 6757 → 89693 | 0 → 10242 | 248838 → 197773 | 1481 → 11476 | 0 → 0 | 7423 → 7423 | 7.4 → 7.4 | 33 → 33 | 7 → 7 |
| 90 | 1317 → 70296 | 120 → 8400 | 343006 → 266655 | 1890 → 11909 | 0 → 0 | 6341 → 6341 | 6.3 → 6.3 | 5 → 5 | 2 → 2 |
| 120 | 70659 → 161392 | 6421 → 18126 | 409219 → 292324 | 340 → 12582 | 0 → 1985 | 1641 → 1641 | 1.6 → 1.6 | 19 → 19 | 4 → 4 |

Region-day counts over the run:

```
before {"famineRegionDays":2,"treasuryBelow50":232,"treasuryBelowReserve":287,"marketBelow200":346,"unrestOver60":0,"unrestOver80":0,"goldStart":2114920,"goldEnd":2114920,"msPerDay":2074,"worstDayMs":6118}
after  {"famineRegionDays":2,"treasuryBelow50":0,"treasuryBelowReserve":0,"marketBelow200":28,"unrestOver60":0,"unrestOver80":0,"goldStart":2114920,"goldEnd":2114920,"msPerDay":2074,"worstDayMs":6331}
```

### Reading the results

- **Treasuries.** No region falls below its reserve in any "after" run; the 2-year run has 17 region-days below
  it, from other outflows. Treasuries are no longer empty, but they do not grow either. They settle near the
  reserve plus about a week of net income, and the opening endowment of 5,000 a region passes to residents over
  the first year. If larger standing treasuries are wanted, the reserve or the pool fraction is the knob (see
  Decisions).
- **Estate revenue.** Weekly estate revenue (`min(treasury, …)`) is now actually paid: treasury outflow to estate
  owners rose from about 20k to about 100k a year at 600 NPCs. Owners, including players, were often unpaid
  before.
- **Famine.** 26 → 0 and 10 → 0 region-days. The cause was the reserve sitting idle between weekly passes, plus
  relief the deficit region could not pay for.
- **Unrest.** The 2-year run went from 43 days at 60 or more (23 at 80 or more) to 0. With only the wage and market
  fixes (`bff73e1`), it was still 42 / 16. The mission-lapse cap and the daily reserve draw removed the rest; this
  run does not separate their shares.
- **Markets at 10k.** Days with market food below 200 fell from 64 to 16 (30 days) and from 346 to 28 (120 days).
  The remainder is Yamamah between weekly relief passes, and the first week before any granary has a surplus.
- **Gold.** Unchanged at every checkpoint (2,114,920 at 10k; 234,920 at 600).


## Conservation tests (`tests/economy-health.test.js`)

- **Gold.** Over 21 simulated days at 600 NPCs, the tracked total (purses, treasuries, institutions, escrows,
  guilds) is identical at the end of every day.
- **Food.** A registry names the 14 subsystems allowed to create or destroy food: harvest and consumption, market
  production, seasonal gathering, worksite recipes, meals, feasts and so on. Any other subsystem that changes the
  world's total food (granary + reserve + market + households) fails the test. `provisionsTick`, which now moves
  grain to markets and between regions, must net to zero.
- **Unit tests:**
  - the wage pool never takes a treasury below its reserve; shares are equal and capped at 3;
  - the granary release keeps 14 days of demand;
  - grain relief and market relief conserve food and gold, and enemies do not trade;
  - escheat applies to NPCs only;
  - the daily reserve draw happens only when the next day's demand is not covered.
- **Checked against the deployed code.** I swapped in `875268c`'s versions of `world.js`, `provisions.js`,
  `employment.js` and `engine.js` and confirmed that these tests fail: the wage reserve, escheat, provisions
  conservation, competing offers and mission-lapse tests. The market-relief and reserve-draw tests were not run
  against the old code; they test behaviour that `875268c` does not have.

## Decisions left to Nicholas (not decided here)

1. **Granary growth and spoilage.** With the market linked, granaries in temperate regions still grow without
   limit: about 160 days of demand per region after a year at 600 NPCs. The market also gluts at 600 NPCs, and
   the price floor of 2 hides it. A spoilage sink above a strategic reserve (the idea in `rowan-realism-trade`
   `f506a2a`) would be an explicit sink. It is a balance decision. At 2.5 % a day it destroyed 98 % of market
   food in an earlier measurement.
2. **Household food is barely eaten.** NPCs buy 1+ food a week from the market. Their meals (`npcDecisions`) use
   about 0.08 food per person per day, so household stocks grow (+15k over a year at 600 NPCs). Should NPC
   households eat daily?
3. **Wages for children.** The daily subsistence wage still goes to every living NPC or player of any age (the
   original eligibility, kept unchanged). Should it be adults only?
4. **Yamamah's harvest factor.** The harvest factor is .14 against .18 elsewhere, with drought at 45 %. At that
   factor Yamamah depends on imports by design. Relief now reaches it; whether it should be self-sufficient is a
   world-design call.
5. **Unrest recovery rate.** Shortage gives +4 a day and recovery is −1 a day, a 4:1 asymmetry. It was left
   unchanged. Only the pile-up of lapses was fixed.
6. **Heirless players.** A dead player character without children keeps their gold on the dead actor, as before.
   Escheat was applied to NPCs only.
7. **Treasury level.** Treasuries now sit near their reserve (`max(300, population/20)`) plus about a week of net
   income, instead of at zero. Should regions accumulate standing treasuries instead? That would mean a higher
   reserve or a smaller daily pool. It would also leave less in purses: the opening 5,000 a region flows to
   residents over the first year.
8. **Mission-lapse unrest.** Lapsed crises now add at most +5 a region a day. A gentler option would be +5 for the
   first lapse and +1 for each further one that day.

## Society (same branch)

All of these extend existing modules; no new stores were added.

- **Employment with competing offers** (`employment.js`):
  - Weekly hiring lets two different employers make offers to the same seeker; before, there was one offer per
    week.
  - An NPC with several offers weighs them together and considers the most attractive first: wage above the fair
    wage, then trust in the employer.
  - Accepting any offer, by a player or an NPC, lapses the worker's other pending offers as "accepted elsewhere",
    which frees those employers' places.
- **Inheritance disputes** (`estates.js settleEstateDispute`):
  - NPC heirs lodge their claims.
  - After 28 days, an NPC sovereign rules for the eldest claimant and logs the basis. The sovereign is never Rowan
    and never a player.
  - A dispute with a player heir is logged once ("dispute awaits sovereign") and waits for the sovereign, as
    before.
  - No gold moves.
- **Guilds** (`economy.js npcGuildVotes`):
  - All 42 guilds in a 60-day run were leaderless, because only players voted.
  - Now each NPC member who has not voted that month votes for the most experienced practising member other than
    themselves. Player votes are never overridden.
  - Counted ballots are deleted, so the save does not grow.
- **Marriage and political marriages** (`autonomy.js chooseSpouse` and `bindHouses`):
  - The partner is an unrelated adult within 15 years of age, from the same region where possible. Nobles (rank 3
    or more) prefer nobles. The choice within the preferred group is a seeded draw.
  - Before, the partner was the first unmarried adult of the realm in `w.actors` order.
  - A noble match is journalled as a "political marriage" and raises trust between each spouse and the other's
    living parents.
- **Time.** Conversations and walking about a settlement do not advance the world. The new test in
  `tests/settlement-interaction.test.js` asserts that `w.day`, the clock state and the journey records are
  unchanged after real conversations and repeated local walks. The only writers of `w.day` are `world-clock.js`
  (the natural clock) and the operator QA route `/operator/alpha/advance`, which is gated by `ALPHA_QA_CLOCK=yes`.

## Outstanding Rowan branches

| Branch / commit | Decision | Why |
|---|---|---|
| `rowan-realism-trade` `8acb40b` | already ported (Phase III) | — |
| `74b489f` aged-cargo liquidation | not ported | It changes trading behaviour. None of these runs showed stuck cargo as a cause of the food, treasury or unrest symptoms. It needs its own balance run. |
| `cd6fecf` recovery-market routing | not ported | It conflicts with terrain-aware routing (`travel-network.planRoute`) and depends on `74b489f`. |
| `7c6ad4b` rent reserve for merchants | not ported | It has no effect today: a lease starts only when the tenant accepts it themselves, and no NPC tick does that, so NPC merchants never owe rent. It also has the quadratic lease scan. |
| `9e93f7e` NPC career → apprenticeship | not ported | A second apprenticeship generator. It bypasses consent and the shared capacity of the unified apprenticeship model. |
| `b732d55` `unique-art.js` | not ported | A second source of truth for portrait assignment (`cinematic-assign.js` already owns it). Art approval belongs to Rowan and Merlin. |
| `f506a2a` demand ÷65 + 2.5 % spoilage | not ported | It destroyed 98 % of market food in measurement. This branch fixes the market shortage by moving granary grain instead. Spoilage is listed as a decision. |
| `rowan-queue` (`rowan-task.json` only) | **ported as tests** | The task investment-exit-004 asked for three portfolio tests and no production change. All three pass on the current `investmentTick`. |
| `rowan-npc-activity-audit-005` | nothing to port | Its tip `0d8e41c` is already an ancestor of the deployed commit. |

## Performance (10k NPCs, 30 days, no instrumentation, `nice -n 10` under `heavy.sh`)

| tree | days/s | mean ms/day | worst ms/day | heap |
|---|---|---|---|---|
| `875268c` (deployed) | 1.21 | 825 | 1901 | 248 MB |
| `fb07507` (this branch) | 1.22 | 821 | 1952 | 248 MB |

There is no regression; the new work is O(actors) once a day (the wage plan) or O(regions). The probe's own
per-checkpoint snapshots roughly double the ms/day figures in the tables above.

## Reproduce

```
scripts/heavy.sh node scripts/economy-health.mjs 730 600 economy-health-2 --json /tmp/y2.json
scripts/heavy.sh node scripts/economy-health.mjs 120 10000 economy-health-1
```

# Economic stability (CLIVE-ECONOMIC-STABILITY-119, 2026-12-22)

Offline and seeded, like everything above. Tools:

- `scripts/treasury-flows.mjs <days> <npcs> [--from=DAY] [--levy=SHARE] [--tax=RATE] [--json=FILE]` runs the whole game and
  attributes every change of every treasury, by ledger reason or by tick step.
- `scripts/demographic-sim.mjs <years> [--war] [--levy SHARE]` runs the aggregate rules only, a century in under a minute.
- `scripts/castle-staffing-bench.mjs <npcs> [days]` measures castle staffing and tick cost.

## Why treasuries fell from 5,000 to 600-1,150 in a year

Income was never the problem: a kingdom took in about 85,000 gold a year and paid out about 89,000.

1. **The daily wage spent the balance, not the income.** `wagePlan` paid out a seventh of everything above the 500-gold reserve
   every day, so any balance decayed to the reserve. It was half of all spending. `budgetTick` now counts each week's income net of
   duties and pays out that surplus. The goal is ten reserves (5,000 for 10,000 people).
2. **Professional pay was a second payroll that grew with mastery**, from 21,000 a year to a pace of 37,000 in year two, and estate
   revenue was paid the same way. Below half the goal both now shrink in step with the balance (`affordable`).
3. **Army pay went into the treasury**, so soldiers were income to the ruler. It now goes to the common purse of the soldiers' people.
4. **A crown's own levy cost nothing**, because `authority` rulers are skipped by the daily upkeep. The kingdom now pays it, one gold
   a week for four men. Men whose commander pays them are not paid twice.

## Yamamah

Its fields yield less and drought or storm is common, so it never held more than two weeks of food and its people left.

- A fifth of its hands keep flocks that survive a drought; paid crews dig wells and canals (`r.irrigation`, 0-80) that spare fields
  up to 60% of a drought's loss. They silt up without gold, hands and timber.
- Any kingdom short of its food store (30 days, 60 in dry country) buys ahead from neighbours holding more than 60 days.
- Kingdoms with sound treasuries buy the iron or timber they lack from the best supplied neighbour. War or siege closes the road.

## Resources

The daily market tick and the weekly regional specialties made iron and timber from nothing. Iron now comes out of the kingdom's
deposit, and hearth wood falls off once less than two fifths of the forest stands. Foresters stop at 45% until it recovers. Founding a
fleet takes its crew from the kingdom's workers, as replacing crew already did.

## Evidence (600 named people unless noted; total gold 234,920 throughout, audit clean)

| | before | after |
|---|---|---|
| treasuries after year 1 | 605-1,148 | 3,089-4,487 |
| treasuries after year 2 | 140-710 | 472-3,594 |
| treasuries after year 3 | 47-685 | 359-2,604 |
| treasuries after year 4 | 40-701 | 611-2,634 |
| Yamamah granary, year 1 / year 4 | 21 / 7 days | 72 / 151 days |
| Yamamah people, year 100, aggregate rules | 8,703 | 30,095 |
| the same with a permanent 15% levy | 553 | 4,275 |

Castle staffing, 288 castles, 8 days (measured while other jobs ran, so times are rough):

| named people | castles staffed | posts filled | wages a week, all kingdoms | median day | save size |
|---|---|---|---|---|---|
| 600 | 23 | 91 | 227 | 56 ms | 4.7 MB |
| 2,500 | 89 | 353 | 881 | 159 ms | 10.3 MB |
| 5,000 | 174 | 692 | 1,728 | 277 ms | 17.2 MB |
| 10,000 | 263 | 1,048 | 2,618 | 1,819 ms | 30.4 MB |

## Circulation (CLIVE-CONTINUATION-131)

- **Buyers pay sellers** (`market-funds.js`). When a merchant or craftsman sells to a kingdom, the people pay first, from up to a
  quarter of their common purse, and the treasury pays the rest. It never spends the last quarter of its goal on goods: a poor
  kingdom refuses dear cargo instead of emptying itself.
- **Institutions spend what they pile up** (`institutionUpkeep`). Weekly, a house led by an autonomous character spends a thirteenth
  of what it holds above 200 gold: half as stipends to members serving there, half to the people for servants, repairs and supplies.
  Houses led by players, and the Grand Library, spend only by their leader's decision.
- **Fiefs do the same above 500 gold**, unless a player is among their lords.

600 named people, same seed, gold 234,920 throughout, audit clean:

| | before (119) | after (131) |
|---|---|---|
| treasuries after year 1 | 3,089-4,487 | 3,447-4,748 |
| treasuries after year 2 | 472-3,594 | 2,052-4,716 |
| treasuries after year 3 | 359-2,604 | 2,254-4,854 |
| gold in institutions after year 3 | about 47,000 | 6,979 |
| gold in fiefs after year 3 | about 12,800 | 1,502 |

Ten years without this change (119 code) ended at 368-1,569 gold a treasury, against 4-439 on the code before 119. The 131 code has
been run for three years, not ten.

## Remaining structural defects

1. **Daily use of food, timber and iron by the people is still unpaid.** Only sales by merchants and craftsmen are.
2. **About a third of revenue is a weekly gift** ("build reputation"), so even a tax of 0 only lowers treasuries slowly, and a crown
   levy of 15% did not visibly lower them within 180 days with named people. Its cost shows in food and, over decades, in people.
3. **People with under 200 gold pay no daily tax** at 5%, because the tax is rounded down.
4. Ore does not grow with population: by year 100 the six kingdoms hold almost no iron.
5. Crowns and other authorities hold about 51,000 gold after three years and spend little of it.
