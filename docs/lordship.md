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

## Works and travel (approved by Nicholas, 2026-12-23; GAMEPLAY-DECISIONS-150)

A finished **road** makes trail legs that touch its village as fast as a cart track (18 to 34 km a day, before pace and weather). A
finished **bridge** removes ford delays on legs that touch its village. Both lapse while the kingdom's road condition is under 45 and
return when it is repaired. No route, road class, drawn line or place changes, so only the time differs, and only for journeys planned
afterwards. **For Gravity:** `improvedNodes(w)` in `travel-network.js` gives the villages whose works are in force, if they should be drawn.

Limits: no separate castle guard is recruited (patrols are paid, not enlisted); numbers
are provisional balance for Nicholas and Sid.

## Feuds

If two of a ruler's own sworn people living in the kingdom are already rivals, one petitions about it. The ruler may make peace (20 gold
to each from the treasury; both gain a little loyalty and the rivalry ends), find for either side (that one gains loyalty and trust, the
other loses more), or refuse. A crown without a player answers peace or refusal by its nature, as with other petitions.
