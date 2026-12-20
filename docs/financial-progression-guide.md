# Making your fortune in the Broken Crown

A plain-language guide to how money works and how a character realistically goes from a few coins to a trading
dynasty. Every number here comes from the game's rules (the full list is in `data/economic-catalogue.json`).

## Time

One game day passes every real hour. A game week is about 7 real hours, a game month about a real day and a
game year about two real weeks. Anything that "pays weekly" pays roughly three times per real day.

## The money supply is fixed

The kingdoms never print coins. Every coin you earn was paid by someone: a regional treasury, an employer, a
customer or a market. Every coin you spend goes to someone too: a treasury, a seller or a worker. So:

- **Prices move with stock, not with time.** A market full of grain sells it cheaply; a market that has run short
  pays well for it.
- **Treasuries are the big counterparty.** When you sell to a market, the region's treasury pays you; when you buy,
  it is paid. A poor region cannot buy your goods.
- **Nobody can buy advantage with real money.** Patron and royal subscriptions change nothing in the economy.

## Stage 1: getting by (your first week)

- Every adult receives up to **3 gold a day** from the regional treasury while it holds more than its reserve.
- You pay **0.5 % of your purse each day** in tax (at the usual tax rate of 5), so idle wealth slowly returns to
  the treasury.
- A household eats about one unit of food a week, plus one per child. Food usually costs **2 to 5 gold** a unit.

At this stage you can afford food, a training lesson (5 gold), a linen coif (4 gold) or a simple tool.

## Stage 2: a trade (your first month)

Take up a profession: farmer, artisan, merchant, soldier and so on.

- Practising pays a daily professional wage from the treasury that grows with your level.
- Employers offer weekly wages: a fair wage is **3 + 2 × your tier + local demand ÷ 20** gold a week.
- Artisans can craft gear; the workshop charges at least 10 gold, or the market value of three units of iron or
  wood if that is more.
- Commissions pay you a fee up front. If the work needs goods from the market, you buy them out of that fee.

A skilled worker can afford a home (60 gold) within a few weeks and a farm (120 gold) within a couple of months.

## Stage 3: property (months 1 to 6)

| Property | Price | Revenue a week (before estate tax) | Pays for itself in |
|---|---|---|---|
| Home | 60 | 1 | about 60 weeks |
| Farm | 120 | 8 | about 15 weeks |
| Shop | 180 | 12 | about 16 weeks |
| Estate | 400 | 20 | about 21 weeks |

Revenue comes from the regional treasury and is paid only while that treasury can afford it. Each place sells
one property of each kind, so good sites go to whoever buys first.

## Stage 4: a trading house (from about 300 gold)

Founding a trading house costs **100 gold**. You then buy cargo in one market and sell it in another.

- **The price moves as you trade.** Each unit you buy makes the next one dearer, and each unit you sell makes the next
  one cheaper. A huge order is not proportionally cheap: it walks the price against you.
- **You cannot sell where you bought.** Goods must reach a different market.
- **Freight** for the first 20 units is 1 gold per 5 units per three days on the road. After that it is 1 gold per
  8 units, so bulk consignments are cheaper per unit.
- **Market toll:** each sale pays the region's tax rate (usually 5 %) to the region where you sell.
- Buying and immediately selling back, or looping goods between two markets, always **loses** money. The game charges
  the spread on every round trip.

## Stage 5: growing the house (economies of scale)

Bigger houses earn more per unit, but every advantage has a running cost:

| What you add | What it does | What it costs |
|---|---|---|
| **Branch** in another region | A warehouse and a factor. The factor buys, stores, ships and sells there without you travelling. | 100 gold charter, then 3 gold a week. Three unpaid weeks close it. |
| **Merchant or sailor staff** | +50 units per order each (up to 300). Freight falls with your house's efficiency. | Weekly wages (payroll) |
| **Artisan staff** (coopers) | Halve food spoilage | Weekly wages |
| **Soldier or swordsman staff** (guards) | Lower the chance of losing a consignment on the road | Weekly wages |
| **Your own merchant expertise** | Each merchant tier adds 10 % efficiency | Time spent practising |
| **Merchant guild membership** | Store goods in the guild warehouse at half rate | 5 gold to join, plus 1 gold a week in dues while you use it |
| **Supply contract** with a short market | A fixed price for up to 8 weekly deliveries, with no need to be there | 10 % penalty on each missed week; two misses break the contract |

Risks to plan for:

- **Storage:** 1 gold a week per 50 units.
- **Spoilage:** stored or shipped food loses 3 % a week.
- **Road losses:** about 2 % of consignments are lost, and more near a war.
- **Saturation:** when everyone sells iron into one market, its price falls for all of them.
- **Competition:** only one house can hold the supply contract for a region and good.

A contract's price is the average the market would pay for the whole contract volume on the day you sign. You
can't lock in a shortage price and then keep delivering after the shortage has passed.

## Stage 6: nobility and rule

- Nobles live on estate revenue, which is paid while treasuries can afford it.
- Rulers set the regional tax rate (0 to 20). A higher rate fills the treasury, which funds wages, estate revenue
  and relief. A rate above 12 raises unrest every day.
- Treasuries keep a reserve. Above it, they pay wages first.

## How long things take

The table shows typical times measured in the 600-person, two-year simulation. Exact figures for every item are in
`data/economic-catalogue.json` under `acquisition`.

See "Purchasing power" in `docs/economic-audit.md` for the measured table: how many game days, which are also real
hours, of median savings each kind of character needs for each purchase.

## Things that do not work

- Buying a lot and selling it straight back, in the same market or round a loop of markets.
- Borrowing from an institution you lead: the leader cannot lend to themselves.
- Borrowing again after defaulting on a loan from the same institution.
- Commissioning goods to get market stock for free: the worker pays the market for the materials out of your fee.
