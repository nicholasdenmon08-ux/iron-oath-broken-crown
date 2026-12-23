# Lordship: budget, works and petitions (Sprint 141, phase 4)

`lordship.js`, route `/lordship`, page "Household and works". Castle posts (`castles.js`) and offices (`governance.js`) are unchanged
and are used here.

- **Budget** (rulers): patrols, castle repairs and bread, 0-60 gold a week each. Paid from the treasury to the working people, never
  out of half the reserve. Patrols ride only if a castle in the kingdom has a captain in post.
- **Works** (rulers, or the owner of the land from their own purse): road 160 gold, bridge 300, castle walls 120, with timber from
  the market, paid week by week. Without gold, timber or hands, or under siege, the work waits; after eight such weeks it is abandoned.
- **Petitions** come from a real inhabitant, about bread, tax, robbers or roads, only while the complaint is true. Granting does the
  thing. A promised road that is abandoned costs the ruler that person's trust.
- **Delegation.** A steward in office may answer petitions left to the last day, within the spending limit of their appointment.
- **Right of absence.** A petition an absent player never answered lapses without blame.
- **Crowns** answer for themselves, and mend roads under 60 when their treasury allows it.

**Renderer contract (Gravity).** The settlement response has `works`: `{kind, title, place, week, weeks, status, why}` with status
`building`, `waiting` or `done`. Draw a site or a finished bridge from this list only.

## Proposed, not active: works and travel

Works raise the kingdom's road condition (`infrastructure`) and nothing else. Routes, road classes and travel days are untouched, and a
test holds them so. Proposal for Rowan and Nicholas: a finished `road` could raise one local leg from trail to track (18 to 34 km a
day), and a finished `bridge` could remove a river delay at that place, while the work is maintained. It would need approval of the
geography, a check of every route's days before and after, and a rule for decay.

Limits: no separate castle guard is recruited (patrols are paid, not enlisted); feuds between vassals are not yet petitions; numbers
are provisional balance for Nicholas and Sid.

## Feuds

If two of a ruler's own sworn people living in the kingdom are already rivals, one petitions about it. The ruler may make peace (20 gold
to each from the treasury; both gain a little loyalty and the rivalry ends), find for either side (that one gains loyalty and trust, the
other loses more), or refuse. A crown without a player answers peace or refusal by its nature, as with other petitions.
