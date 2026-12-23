# Worksites (farms, estates, shops)

Provisional balance for Nicholas and Sid. Extends `property-production.js`; with no extra hands, ordinary skill and sound
buildings the yield is what it was.

- **Foreman:** a follower in the owner's service. Stewardship sets the yield, 70% to 140%.
- **Hands:** free adults of the kingdom who trust the owner (40+): farm 3, estate 6, shop 2. Each adds half a measure of work,
  uses half a measure of stores, and is paid 2 gold a week. Unpaid hands leave.
- **Upkeep:** repair falls 5 every four working weeks; below 50 the yield is halved. A repair buys 5 timber from the kingdom's
  market for 30 points.
- **One job each:** worksite staff cannot also take a castle post, an army office, a mission or a second worksite.
- **State:** `properties[].crew` = `{foreman, yield, hands, most, wage, repair, repairWood, last:{output,wages,why}, candidates}`.
- **Actions:** `POST /property` `{action:'hire'|'release', property, worker}`, `{action:'repair', property}`.

Not covered: crowns and other non-player owners do not yet run worksites; no migration or unemployment effects.

## Standing orders

`{action:'orders', property, hands, repair, budget}` leaves the foreman in charge: before each week's work they hire up to
`hands`, repair at 70 or below if asked, and production carries on while the owner is travelling or in another kingdom. Wages
and timber count against `budget` (at most 2000); when it is spent the orders end and the owner is told. `budget: 0` ends them.
State: `crew.orders`.
