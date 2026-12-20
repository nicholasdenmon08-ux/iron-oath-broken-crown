# Economic audit: catalogue, purchasing power, money flows and economies of scale (branch `phase3-economy`)

Nothing here touched the live world. Every number comes from offline, seeded simulations:

```
scripts/economic-audit.mjs <days> <npcs> <seed> [--json out] [--perf]
```

- "Before" is `910b673`, the branch base, run from a `git archive` with the same probe script.
- "After" is this branch.
- Seed: `economic-audit-1`. Both runs call `initializeStrategy`, as the live server does.
- Heavy runs went one at a time through `scripts/heavy.sh`.

## Contents

1. Machine-readable catalogue (`data/economic-catalogue.json`)
2. Purchasing power by archetype, in game days and real time
3. Money flows: sources, transfers and sinks
4. Exploits found and fixed (E1–E9)
5. Economies of scale (`commerce.js`)
6. Before and after: 600 NPCs × 730 days, and 10k NPCs
7. Performance
8. Decisions for Nicholas
9. Outstanding limitations

## 1. Catalogue

`node scripts/economic-catalogue.mjs` writes `data/economic-catalogue.json` from the code itself. It has two parts.

**Structured entries (125).** Each is computed from exported constants and formulas. They cover:

- the market goods and processed goods;
- property;
- trading houses, branches, storage, freight and supply contracts;
- wages;
- taxes;
- recurring expenses;
- the 30 wardrobe items and the crafted items;
- recruitment;
- healers;
- companions;
- gatherings;
- library fees;
- mission and other rewards.

Each entry carries whichever of these apply:

- base and regional prices;
- purchase and resale prices at target stock;
- materials and labour;
- production time;
- supply and demand;
- scarcity;
- transport and storage;
- profitability;
- acquisition time for the five archetypes, in days of gross income and in days of savings.

A game day is one real hour, so days of savings are also real hours.

**Literal price sites (262 sites in 85 groups).** `scripts/economic-sites.mjs` scans the server code
for every literal gold amount: debits, credits, wealth thresholds, named prices and price tables. Each group
(file, function and case) has a reviewed category and description in `scripts/economic-site-notes.mjs`.

`tests/economic-catalogue.test.js` fails in two cases:

- a new literal price appears in code without a note;
- a price changes and the catalogue was not regenerated.

The same file also checks that no economic module reads billing state, so subscriptions cannot buy economic
advantage.

The world clock was verified in `world-clock.js`: `DAY_MS = 3 600 000`, so one game day passes per real hour.
`npc-schedule.js` uses the same constant.

## 2. Purchasing power

`node scripts/purchasing-power.mjs <audit.json>` measures income and savings for each archetype. The archetypes are
classified from existing state by `economic-archetypes.js`:

- **ruler:** holds a region;
- **noble:** rank 3 or higher, or two or more estates;
- **merchant:** an active merchant, or the owner of a trading house;
- **skilled professional:** an active profession past apprentice level;
- **ordinary worker:** everyone else.

It reports two measures:

- **Gross inflow:** each person's daily gain, netted once per day.
- **Savings:** the cohort's median purse change since day 0.

#### Income by archetype (after: 600 NPCs × 730 days, seed economic-audit-1)

| archetype | mean gross inflow / person-day | mean outflow | mean net | largest named flows (gold per person-day) |
|---|---|---|---|---|
| ordinary worker | 1.081 | 0.838 | 0.243 | daily wage 0.7029; goods sale 0.2643; estate purchase -0.2406; daily tax -0.2133 |
| skilled professional | 1.457 | 1.378 | 0.079 | daily tax -1.0973; professional:artisan 0.5855; daily wage 0.5151; estate revenue 0.4865 |
| merchant | 1.54 | 1.5 | 0.04 | daily tax -0.8532; professional:merchant 0.8486; daily wage 0.6852; estate revenue 0.6331 |
| noble | 1.18 | 1.29 | -0.11 | daily wage 0.6969; estate revenue 0.2995; daily tax -0.2843; professional:artisan 0.2487 |
| ruler | 95.336 | 205.992 | -110.655 |  |

#### Purchasing power (after)

| horizon (real time) | archetype | people | median purse | median saved since day 0 | gross income | affordable from purse |
|---|---|---|---|---|---|---|
| 7 days (7 hours) | ordinary worker | 364 | 218 | 0 | 8 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 7 days (7 hours) | merchant | 158 | 199 | -1 | 11 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 7 days (7 hours) | noble | 153 | 199 | -1 | 8 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 7 days (7 hours) | ruler | 6 | 6666 | -3334 | 667 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop, branch + a year of upkeep, estate, ten levy soldiers |
| 30 days (30 hours) | ordinary worker | 364 | 223 | 8 | 32 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 30 days (30 hours) | merchant | 158 | 198 | -2 | 46 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 30 days (30 hours) | noble | 153 | 202 | 3 | 35 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 30 days (30 hours) | ruler | 6 | 6210 | -3790 | 2860 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop, branch + a year of upkeep, estate, ten levy soldiers |
| 90 days (3.8 days) | ordinary worker | 80 | 265 | -29 | 97 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop, branch + a year of upkeep |
| 90 days (3.8 days) | skilled professional | 284 | 261 | 63 | 131 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop, branch + a year of upkeep |
| 90 days (3.8 days) | merchant | 158 | 233 | 33 | 139 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 90 days (3.8 days) | noble | 153 | 181 | -19 | 106 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 90 days (3.8 days) | ruler | 6 | 7246 | -2754 | 8580 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop, branch + a year of upkeep, estate, ten levy soldiers |
| 365 days (15.2 days) | ordinary worker | 81 | 195 | -57 | 395 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 365 days (15.2 days) | skilled professional | 284 | 255 | 61 | 532 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 365 days (15.2 days) | merchant | 158 | 211 | 11 | 562 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 365 days (15.2 days) | noble | 153 | 85 | -115 | 431 | a week of food (7 units), arming sword, home, horse |
| 365 days (15.2 days) | ruler | 6 | 832 | -9168 | 34798 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop, branch + a year of upkeep, estate, ten levy soldiers |
| 730 days (30.4 days) | ordinary worker | 80 | 95 | -112 | 789 | a week of food (7 units), arming sword, home, horse |
| 730 days (30.4 days) | skilled professional | 285 | 217 | 27 | 1064 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 730 days (30.4 days) | merchant | 158 | 198 | -2 | 1124 | a week of food (7 units), arming sword, home, horse, trading house, farm, shop |
| 730 days (30.4 days) | noble | 153 | 87 | -113 | 861 | a week of food (7 units), arming sword, home, horse |
| 730 days (30.4 days) | ruler | 6 | 164 | -9836 | 69595 | a week of food (7 units), arming sword, home, horse, trading house, farm |


What this means:

- **Days are hours.** 7 game days are 7 real hours, 30 days are 30 hours, 90 days are 3.8 real days, a year is 15.2
  real days and two years are 30.4 real days.
- **Everyone starts with 200 gold.** That already buys a home, farm or trading house (the "affordable from purse"
  column). The difference between archetypes is what they can *save*:
  - **skilled professionals** save about 60 gold in the first year;
  - **merchants** about 10;
  - **ordinary workers and nobles** lose purse over two years (−112 and −113 median).

  At the simulated mean saving rates, a farm (120) takes these times from savings:
  - an ordinary worker: about 494 game days (20 real days);
  - a skilled professional: about 1,519 days, because tax on a larger purse eats most of the gain;
  - a merchant: about 3,000 days;
  - a noble: it is never reached from savings.

  From gross income, a farm takes 78 to 112 days.
- **Ordinary workers mostly don't stay workers.** 364 adults start as ordinary workers; by day 90, 284 have become
  skilled professionals.
- **Rulers.** A ruler's purse in this world is a crown's, which funds mission escrow and declines. What a ruler
  commands is the regional treasury: about 95 gold a day in and 206 out per region, net −110. Treasuries draw down
  the opening 5,000 towards their reserve (`docs/economy-health.md`, Decision 7).
- **Players do better than the NPC median** when they take missions: mission escrow pays outside the ledger flows
  measured here. A player who trades does better still: trade is the only route whose return grows with scale.
- Per-item times for every archetype are in `data/economic-catalogue.json` → `entries[].acquisition`:
  - `grossIncomeDays`;
  - `savingDays`, which are also real hours;
  - `null` with a note when savings never reach the price.

## 3. Money flows

**The money supply is fixed.** No code path creates or destroys gold. The tracked total stayed exactly constant
on every checkpoint of every run below:

- 234,920 gold at 600 NPCs;
- 2,114,920 gold at 10k NPCs.

The tracked total covers purses, treasuries, institutions, guilds, fiefdoms and escrows. It now also covers
enterprise cash, court faction funds and intelligence escrows.

This changes what "sources" and "sinks" mean here:

- a **source**, for a purse, is a flow from a public or institutional holder (a treasury, guild or institution) to
  a person;
- a **sink** is the reverse;
- **transfers** are person to person.

Inflation of money is therefore impossible. Price levels move only with market stocks. The flows below are
measured on the integration ledger over 730 days at 600 NPCs. Flows that bypass the ledger appear only in the
per-subsystem attribution in the JSON, for example mission escrow, which moves directly between purses and
`m.escrow`.

Integration-ledger flows over 730 days at 600 NPCs (gold):

| flow [from→to] | before gold | after gold |
|---|---|---|
| daily tax [actor→region] | 357027 | 354044 |
| daily wage [region→actor] | 299176 | 308280 |
| estate revenue [region→actor] | 206448 | 202936 |
| professional:artisan [region→actor] | 142080 | 142580 |
| professional:merchant [region→actor] | 124829 | 124192 |
| professional:soldier [region→actor] | 40471 | 40982 |
| estate purchase [actor→region] | 37560 | 36480 |
| goods sale [region→actor] | 29533 | 28699 |
| materials purchase [actor→region] | 21417 | 24510 |
| wage:artisan [actor→actor] | 26004 | 19855 |
| wage:merchant [actor→actor] | 22297 | 18067 |
| professional:household [region→actor] | 17389 | 17528 |
| professional:swordsman [region→actor] | 14494 | 15091 |
| professional:farmer [region→actor] | 13419 | 13552 |
| wage:soldier [actor→actor] | 6838 | 11911 |
| professional:physician [region→actor] | 3689 | 3710 |
| wage:household [actor→actor] | 2897 | 3107 |
| remote goods sale [region→actor] | 1644 | 4155 |
| wage:farmer [actor→actor] | 2820 | 2508 |
| wage:swordsman [actor→actor] | 0 | 2610 |
| research [actor→region] | 1052 | 1036 |
| fertility service [actor→actor] | 820 | 800 |
| professional:scholar [region→actor] | 538 | 538 |
| freight [actor→region] | 126 | 411 |
| copying materials [actor→region] | 243 | 240 |
| courier [actor→region] | 212 | 212 |
| household provisions [actor→region] | 230 | 180 |
| writing materials [actor→region] | 178 | 176 |
| branch upkeep [actor→region] | 0 | 174 |
| branch charter [actor→region] | 0 | 100 |


Findings that are not exploits, with measurements:

- **Goods inflation.** Market stocks grow without limit and every price sits at the floor of 2 after about 90 days
  in every region. Two separate daily passes add market production:
  - `economy.js economicTick`;
  - `layers.js commerceTick`, which adds a net +17 food, +8 wood and +5 iron per region per day at population
    10,000.

  With no price gap between markets, trade is dead: in the baseline, 118 trading houses sold 3 cargoes in two
  years. This is the main reason the new scale mechanics rarely fire at 600 NPCs (see section 6). See Decision 9.
- **Estate revenue is a public subsidy.** In the baseline it paid 206,448 gold over two years from treasuries to
  estate owners, equal to 58 % of all professional pay (about 356,000) and two-thirds of the daily wage. A farm returns
  about 350 % a year (120 gold for 8 a week), so the first buyers capture it. See Decision 10.
- **Crown purses only spend.** The six crowns fund mission escrow from their purses and have no income. Crown gold
  falls from 10,000 to about 265 by day 730, and a crown that cannot cover a template's reward stops issuing those
  missions. See Decision 11.
- **Ordinary workers and nobles get poorer.** In the baseline, the median ordinary worker ends 124 gold below their
  starting purse after two years, and the median noble 117 below. Skilled professionals gain. Daily tax (0.5 % of
  the purse) and household food outweigh the subsistence wage once the treasury reserve binds. See Decisions 3 and 7
  in `docs/economy-health.md`.
- **Resource accumulation.** Each place sells one property of each kind. The largest holding in either run is
  1 estate(s) per person, so there is no concentration of land. Household food stocks grow (Decision 2 in
  `docs/economy-health.md`).
- **Market manipulation.** Under the old pricing, one actor could move a market's whole price curve with one order
  and be paid at the old price (E1–E4). Lots are now priced unit by unit. A contract locks the average price of its
  whole volume, so a shortage price cannot be captured for goods delivered after the shortage.

## 4. Exploits found and fixed

Each was written as a failing test first (`tests/economic-exploits.test.js`; it failed on `910b673`), then fixed.

| # | Exploit | Effect before | Fix |
|---|---|---|---|
| E1 | `/trade`: buy a large lot, sell it straight back in the same market | +2,280 gold per round trip on 190 iron (from 20,000) | `marketQuote` prices each unit along the curve. Any round trip now loses the spread. |
| E2 | `/production-chain`: buy and sell in lots of 100 / 10 in one market | profit per round trip | same price list |
| E3 | `/route` used its own cheaper price list (`1000/(stock+100)`). Buy by route, then sell to the market. | +1,200 on 300 food | routes buy and sell at `marketQuote` |
| E4 | Caravan loop A→B→A with markets back where they began | +1,060 per loop on 100 iron | unit pricing; the loop loses the spread twice |
| E5 | Capital paid into an enterprise left the conservation books | `capitalize` removed gold from the tracked total | `financialSnapshot` counts `enterpriseCash` |
| E6 | An institution leader could lend its treasury to themselves (up to 500), default, and borrow again | embezzlement without consequence | no self-loans; no new loan to a defaulter at that institution |
| E7 | Commissions (farmer or merchant food, artisan products) and self-crafting took market goods without paying | 3 iron worth up to 150 gold for a 10-gold craft | the materials are bought at the market quote out of the fee, and crafting costs `max(10, quote)` |
| E8 | A lord granting protection paid 10 gold that went nowhere | 10 gold destroyed per grant | a named transfer, `protection garrison`, to the lord's region |
| E9 | Court faction funds and spy-recruitment escrow were held outside the books | gold vanished from the tracked total while held | `financialSnapshot` counts `factionFund` and `intelligenceEscrow` |

A guard test (E1b) also checks that splitting the sale into single units does not beat the spread. A property test
checks for every good and stock level that `quote(buy n) − quote(sell n back) ≥ n`.

Existing test changed: `tests/enterprise.test.js` "freight is paid to destination treasury" hard-coded the old lot
revenue of 190 (10 × 19). It now computes the revenue with `marketQuote`. The freight and profit assertions are
unchanged.

Duplicated rewards were checked and are not exploitable:

- mission rewards are escrowed and paid once (`m.escrow = 0`);
- estate division only loses to rounding;
- the tournament prize (20) is below the hosting cost (50 or more);
- commission and offer escrows refund once.

## 5. Economies of scale (`commerce.js`)

One rule set applies to everyone:

- players call `/enterprise` actions;
- autonomous NPC owners call the same `enterpriseAction` from `autonomousCommerce`;
- `businessTick` settles every house the same way.

Every payment is a named transfer on the integration ledger:

- `branch charter`;
- `branch upkeep`;
- `storage`;
- `freight`;
- `factor sale`;
- `supply contract delivery`;
- `contract penalty`.

Guild dues go to the guild treasury.

| Mechanic | Benefit | Cost or risk that balances it |
|---|---|---|
| Bulk purchasing | Lot cap 100 → up to 300 with staff. Freight per unit falls after 20 units (1 per 5, then 1 per 8). | The price curve: big lots walk the price |
| Specialised workers (via `employment.js`) | Merchant and sailor staff: +0.1 × (tier+1) efficiency and +50 lot each. Artisans halve spoilage. Soldiers and swordsmen cut road risk. | Weekly payroll |
| Shared infrastructure | The local merchant guild's warehouse at half the storage rate | Guild dues, 1 a week while in use |
| Commercial contracts | A fixed price for up to 8 weekly deliveries to a short market, by a factor | Price = the average quote of the whole volume. 10 % penalty on a miss; two misses breach. One house per region and good. |
| Regional distribution | A factor buys at one location, ships between locations over real route days, and sells | Freight + route toll. 2 % loss risk, +10 % at war. Food spoils 3 % a week in store and in transit. |
| Multiple business locations | Up to 3 branches besides the seat | 100 charter + 3 a week each. Three unpaid weeks close a branch. |
| Storage and transport efficiency | Efficiency up to ×2 divides freight | Storage: 1 gold a week per 50 units |
| Guild membership and expertise | Each owner merchant tier: +10 % efficiency | Time spent practising |
| Taxation | — | Market toll: the region's tax rate on every enterprise sale |

Defaults keep the old behaviour. With no staff, a short road and 20 units or fewer, freight is exactly the original
`ceil(count/5)`, and the seat has no upkeep.

NPC policy (`autonomousCommerce`):

- open a branch where the owner stands, if the purse holds at least 500;
- have the factor sell stored goods that clear their cost, or that have waited 4 weeks;
- sign a 4-week contract with a short market at one of its locations, when a cheaper location can supply it at a
  margin of at least 2 a unit;
- buy at one location and ship to another when the margin clears cost, freight, toll, storage and a minimum.

NPC houses may also hire soldiers and swordsmen as guards.

Tests (`tests/commerce-scale.test.js`, 8):

- conservation through branch, factor, shipment and sale;
- the bulk freight curve;
- staff effects and payroll;
- storage, the guild rate, dues, spoilage and upkeep;
- branch closure;
- contract rules (short market only, average price, first come, origin rule, penalties, fulfilment);
- NPCs using the same actions;
- no billing reads.

UI: `integration-ui.js` 0.40.52 adds a "locations and trade" card to each trading house. It offers:

- open a branch here;
- buy in bulk, here or by a factor at a location;
- store;
- factor sale;
- ship to another location;
- list and offer supply contracts.

## 6. Before and after

### 600 NPCs × 730 days

| day | tracked gold (b → a) | purse Gini (b → a) | top 1 % share (b → a) | richest purse (b → a) | food / wood / iron avg price (b → a) | active houses (b → a) | cargo sold (b → a) | branches / contracts (after) | treasuries (b → a) | max unrest (b → a) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 234920 → 234920 | 0.01 → 0.01 | 0.011 → 0.011 | 300 → 300 | 4/4/4 → 4/4/4 | 0 → 0 | 0 → 0 | 0 / 0 | 30000 → 30000 | 35 → 35 |
| 7 | 234920 → 234920 | 0.08 → 0.08 | 0.015 → 0.015 | 360 → 360 | 3.33/4.67/4.5 → 3.33/4.67/4.5 | 0 → 0 | 0 → 0 | 0 / 0 | 28050 → 28170 | 36 → 36 |
| 30 | 234920 → 234920 | 0.173 → 0.17 | 0.02 → 0.02 | 400 → 401 | 2/4.17/3.33 → 2/4.17/3.33 | 1 → 1 | 0 → 0 | 0 / 0 | 29501 → 29275 | 5 → 5 |
| 90 | 234920 → 234920 | 0.212 → 0.209 | 0.057 → 0.057 | 1838 → 1840 | 2/2.67/2 → 2/2.67/2 | 29 → 23 | 3 → 2 | 0 / 0 | 9306 → 9574 | 5 → 5 |
| 180 | 234920 → 234920 | 0.335 → 0.326 | 0.085 → 0.083 | 2971 → 2990 | 2/2.17/2 → 2/2.17/2 | 71 → 68 | 3 → 2 | 0 / 0 | 7596 → 7745 | 0 → 0 |
| 365 | 234920 → 234920 | 0.448 → 0.439 | 0.096 → 0.093 | 3518 → 3582 | 2/2/2 → 2/2/2 | 92 → 92 | 3 → 0 | 1 / 0 | 4509 → 4592 | 0 → 0 |
| 540 | 234920 → 234920 | 0.466 → 0.467 | 0.106 → 0.102 | 3832 → 3972 | 2/2/2 → 2/2/2 | 109 → 104 | 3 → 0 | 1 / 0 | 3764 → 3350 | 24 → 10 |
| 730 | 234920 → 234920 | 0.454 → 0.445 | 0.083 → 0.084 | 2721 → 3072 | 2/2/2 → 2/2/2 | 118 → 114 | 3 → 0 | 1 / 0 | 3368 → 3036 | 57 → 57 |


Archetypes on day 730:

| archetype | people (before → after) | median purse (before → after) | median saved since day 0 (before → after) |
|---|---|---|---|
| worker | 80 → 80 | 95 → 95 | -124 → -112 |
| professional | 285 → 285 | 215 → 217 | 28 → 27 |
| merchant | 158 → 158 | 198 → 198 | -2 → -2 |
| noble | 153 → 153 | 84 → 87 | -117 → -113 |
| ruler | 6 → 6 | 265 → 164 | -9735 → -9836 |



Reading:

- **Gold.** Exactly conserved on every checkpoint, before and after (drift 0).
- **The fixes change little at 600 NPCs, and that is expected.** Every market sits at the price floor of 2 from
  about day 90, so the old lot pricing rarely paid (the baseline's 3 cargo sales, profit 24, all before day 90).
  After the change, the same houses made 2 sales (profit 14). The probe counts only records still held, so the
  0 shown from day 365 onwards is the 180-day pruning of closed consignments, not an absence of trade.
- **Inequality.** The Gini coefficient on day 730 is 0.454 → 0.445. The median ordinary worker ends at −112
  instead of −124. Nobles are unchanged within noise.
- **Wages.** `wage:soldier` and `wage:swordsman` rise (6,838 → 11,911 and 0 → 2,610), because NPC trading houses now
  hire guards. Merchant and artisan staff wages fall correspondingly, as hiring is capped per region.
- **Economies of scale.** One NPC house opened a branch (charter 100, upkeep 174 over the run). No NPC contracts
  were signed: no market was short (contracts need `stock + volume ≤ target`, and every market was glutted).
  The NPC behaviour is evidenced by `tests/commerce-scale.test.js` on a world with a price gap. See Decision 9.
- **Remote production sales** rose (1,644 → 4,155). Merchants now sell processed goods remotely at the unit-priced
  quote.
- **Max unrest** is the same on the final day (57). In the year-2 checkpoints it was lower after (10 against 24 on
  day 540). This is not attributed to the economy changes.

### 10k NPCs × 60 days (audit mode)

| day | tracked gold (b → a) | purse Gini (b → a) | top 1 % share (b → a) | richest purse (b → a) | food / wood / iron avg price (b → a) | active houses (b → a) | cargo sold (b → a) | branches / contracts (after) | treasuries (b → a) | max unrest (b → a) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 2114920 → 2114920 | 0.001 → 0.001 | 0.01 → 0.01 | 300 → 300 | 4/4/4 → 4/4/4 | 0 → 0 | 0 → 0 | 0 / 0 | 30000 → 30000 | 35 → 35 |
| 7 | 2114920 → 2114920 | 0.042 → 0.042 | 0.012 → 0.012 | 343 → 343 | 18/11.5/5.5 → 18/11.5/5.17 | 0 → 0 | 0 → 0 | 0 / 0 | 183517 → 183925 | 36 → 36 |
| 30 | 2114920 → 2114920 | 0.049 → 0.048 | 0.013 → 0.012 | 310 → 310 | 2.83/16.83/3.33 → 2.83/16.83/3.33 | 0 → 0 | 0 → 0 | 0 / 0 | 115960 → 115412 | 21 → 21 |
| 60 | 2114920 → 2114920 | 0.147 → 0.139 | 0.099 → 0.091 | 29248 → 29278 | 5.33/13/2.67 → 2.5/12.5/2.67 | 4 → 2 | 0 → 0 | 0 / 0 | 67732 → 71621 | 17 → 17 |



## 7. Performance

| run | before (`910b673`) | after | change |
|---|---|---|---|
| 10k NPCs × 30 days, `--perf` (no probes) | 1.17 days/s, 853 ms/day, worst 2,098 ms, heap 223 MB | 1.18 days/s, 845 ms/day, worst 2,082 ms, heap 190 MB | none (−0.9 % ms/day) |
| 600 NPCs × 730 days, audit probes on | 2.18 days/s, 459 ms/day, worst 1,148 ms | 2.18 days/s, 459 ms/day, worst 1,260 ms | none |
| 10k NPCs × 60 days, audit probes on | 0.87 days/s, 1,152 ms/day | 0.87 days/s, 1,154 ms/day | none |

The overnight figure was 1.22 days/s; this machine was shared with other workers' jobs, so only the paired runs
here are comparable.

Costs of the new code:

- `marketQuote` walks at most one step per unit traded, and lots are capped at 100 to 300 (`/trade` lots are
  uncapped, as before).
- `businessTick` is one pass over cargo daily, and over houses and contracts weekly.
- The NPC planner indexes cargo per house and runs weekly.

All runs went one at a time through `scripts/heavy.sh`.

## 8. Decisions for Nicholas

The eight decisions from `docs/economy-health.md` stand unchanged. They are not decided here:

1. granary growth and spoilage;
2. whether households eat daily;
3. wages for children;
4. Yamamah's harvest factor;
5. the unrest recovery rate;
6. heirless players;
7. the treasury level;
8. mission-lapse unrest.

New, from this audit (options only):

9. **Duplicate market production (goods inflation).** `economicTick` and `layers.js commerceTick` both add daily
   market production, and prices sit at the floor everywhere after about 90 days. Options:
   - (a) remove the `layers.js` production pass;
   - (b) keep both but add spoilage above a market ceiling (this overlaps with Decision 1);
   - (c) leave it.

   Trade, contracts and branches are inert while every market is glutted.
10. **Estate revenue.** Estates pay a fixed weekly sum from the treasury (home 1, farm 8, shop 12, estate 20),
    about a 250–350 % annual return. Options:
    - (a) tie revenue to the region's harvest or market sales;
    - (b) raise prices;
    - (c) leave it as a deliberate incentive to own land.
11. **Crown income.** The crowns' purses fund missions and have no income, so they decline to near zero. Options:
    - (a) a civil list from the regional treasury above its reserve;
    - (b) issue missions from the treasury directly;
    - (c) leave it.
12. **Scale constants** in `commerce.js COMMERCE` were chosen, not calibrated against real play:
    - branch 100 + 3 a week;
    - storage 1 per 50 units;
    - spoilage 3 % a week;
    - road risk 2 % (+10 % at war);
    - lot cap 100 to 300.

    Nicholas or Rowan may want them tuned once players use them.
13. **Market toll on caravan sales.** The toll (the region's tax rate) now applies to every enterprise sale,
    including the original owner-carried caravan, which cuts NPC caravan margins by about 5 %. The alternative is to
    charge it only on factor sales and contracts.

## 9. Outstanding limitations

- At 600 NPCs the scale mechanics are tested, but rarely used by NPCs: with every market at the floor price there is
  no margin. Most NPC merchants also hold under the 500 gold needed to open a branch. The 10k run shows where they do
  appear.
- Some older flows still move gold directly rather than through the integration ledger. They are conserved, and
  covered by `financialSnapshot`. Examples:
  - mission escrow;
  - rent;
  - enterprise founding;
  - hospitality.
- The purchasing-power figures are medians from one seed. Players who trade actively do better than the NPC median.
- The browser UI for commerce was not exercised in a browser tour in this workstream; it was checked by import only.
