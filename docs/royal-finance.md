# Rulers' money, and why kingdoms go to war

All figures are provisional balance for Nicholas and Sid. Gold only moves between owners.

## Four separate purses

| Purse | Held as | Comes from | Goes to |
|---|---|---|---|
| Kingdom treasury | `region.treasury` | taxes, markets, fees | wages, works, soldiers, the royal household, war |
| Ruler's household | the ruler's `gold` | weekly household income | rewards the ruler offers, the ruler's part in war |
| Promised rewards | mission `escrow` | the household | whoever succeeds; back to the ruler if the offer lapses |
| War funds | a captain's `gold` | household above its floor, treasury above its reserve | recruiting and army pay; what is left goes back |

- **Household income** (`royalHouseholdTick`, weekly): one gold per 100 people, only from treasury money above the reserve, until purse plus promised rewards reach 4,000.
- **Household floor** (1,000): automatic personal offers never take a ruler below it. Regional crisis commissions are not limited.
- **War funds** (`warFunds`): a crown needs 1,500 available to begin a war and commits at most half of each source.

## Causes of war

Injuries build up between neighbours and fade by one a week; at 100 they are a lawful cause. Sources: border raids (a wronged
kingdom raids back more often), outlaws crossing, iron or grain withheld from a kingdom that lacks it, distrust between rulers,
and occupation. Rulers can settle injuries with redress or a pact of peace (accords.js) before they become a war.

## What was measured (2026-12-23)

Before: a ruler had no income. In one year six crowns put about 920,000 gold into offers and got about 880,000 back, ending
nearly empty, and no war started in ten years.

After, eight years, 600 people, seeds `ten-year-1` and `war-seed-2`: gold unchanged, no audit issues; 5 and 8 wars; occupations
occurred and ended; no kingdom short of food at year eight.

## Limits

- Kingdom treasuries fall over the eight years (from 2,500-7,000 in year one to 570-2,300). They stayed above the reserve of 500,
  but a longer run is needed to show where they settle.
- One pair of kingdoms can fight repeatedly over the same lost land once each year's truce ends.
- Only two seeds, at 600 people. Not yet tested at the live population, or with players choosing to fight.
