# Agreements between rulers (Sprint 141, phase 5)

`accords.js`, route `/accord`, on the page "War and peace". Needs an offer and the other ruler's answer.

- **Redress**: treasury to treasury; five gold settles one point of injury (`realm-wars.js` grievances).
- **Trade**, a year: each is served first when it buys iron or timber from its neighbours, with twice the wagons. Prices are unchanged.
- **Peace**, a year: a sworn truce. War on the partner is a recorded betrayal.
- **Defence**, two years: when one is attacked the other owes help within 28 days: 100 gold, 500 food, or war on the attacker.
  Sending nothing ends the alliance and is a betrayal. A kingdom with nothing to spare is excused.

Breaking an agreement costs trust with every ruler and loyalty among one's own vassals. An agreement ends without blame when a throne
changes hands. Crowns weigh offers by trust, injury, need and past breaches, and make at most one offer each 28 days.

**Right of absence.** Nothing binds a player who has not accepted it; an unseen offer lapses; an absent ally is excused.
**Privacy.** A ruler sees only the agreements of their own kingdom. The chronicle records redress, treaties and kept or broken faith
between rulers, never offers that were declined.

Not covered here: marriages between houses (`dynastic.js`, with both people's consent) are not yet terms of an agreement; crowns have
no families, so they cannot marry; regency and competing claims are unchanged (`governance.js`, `succession.js`).

## Marriage

A marriage between two ruling houses (ruler, spouse, parents, children) adds 15 to how a crown weighs an offer from that house,
and declaring war on such kin is a broken faith, remembered like a broken truce. No marriage can be bought or ordered by a treaty.
