# Delegated work (Royal Council)

Rules for `royal-council.js`. Figures are provisional balance for Nicholas and Sid.

## Three separate things

| | What it is | Limit |
|---|---|---|
| Daily turns | what a character does in person | 3 a day; delegation never uses them |
| Officials | people in office who can carry one operation each | appointed officers, and stewards and captains of castles |
| Operations | work that runs weekly in world time | 2 per kingdom, plus 1 per 25 road condition |

## Kinds

| `kind` | Offices | Fields | Ends when |
|---|---|---|---|
| `patrol` | marshal, captain | `budget`, `weeks` (0 = until cancelled) | term served |
| `provision` | steward, castellan, regent | `budget`, `weeks` | term served |
| `works` | steward, castellan, regent | `work` (road, bridge, walls), `place` | the work finishes |
| `guard` | captain, marshal, castellan | `place`, `target` | the guard is at strength |
| `envoy` | chancellor, steward, regent | `to`, `accord`, `gold` | the offer is delivered |

## States

`active`, `waiting` (no official, no gold, siege; cancelled after 8 weeks), `escalated` (budget spent, waiting for the ruler),
`done`, `failed`, `cancelled`.

## API contract (for Gravity)

`state.royalCouncil`:

```
{kinds, patrolWeek, most, domains: [{region, name, used, capacity, spare,
  officials: [{id, name, office, busy}], castles: [{id, name, guards, most}],
  operations: [{id, kind, title, official, status, why, priority, budget, spent, steps, weeks, starts}]}]}
```

`POST /council`:

- `{action:'order', kind, region, official, priority, ...fields}` returns `{message, operation}`
- `{action:'approve', operation, budget}` (the new total)
- `{action:'priority', operation, priority}` (1 first, 3 last)
- `{action:'cancel', operation}`

Every refusal is an error with a sentence that can be shown to the player.

## Loyalty and theft

A non-player official who trusts the ruler less than 35 and wants wealth or influence takes 15% of each payment, and patrols
clear less. After 12 gold the ruler is told the accounts do not add up (`suspected`), not how much. `POST /council
{action:'audit', operation}` costs 10 gold: what the official still holds returns, they lose the task and it is recorded. An
audit of an honest official lowers their trust.

## Rules that protect players

- Orders already given continue while the ruler is away, never beyond their budget.
- Only the ruler, or their regent within the appointment limit, can give or raise an order.
- Nothing here fights, moves a throne, or spends the ruler's own purse.

## Not yet covered

Lords who own a castle but rule no kingdom cannot yet give orders from their own purse; treasurers and subordinate administrators
are not separate offices.

`{action:'reassign', operation, official}` puts another free official of a suitable office over a live operation; budget, spending
and progress stay. A suspected shortfall has to be audited before the work can be handed on.
