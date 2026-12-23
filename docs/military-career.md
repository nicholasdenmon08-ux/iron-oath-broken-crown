# Military careers

Provisional balance for Nicholas and Sid. Rules in `military-career.js`.

| Title | Earned by |
|---|---|
| Soldier | any service or battle |
| Veteran | 180 days of service, or 3 battles, or 20 experience |
| Officer | captain of a castle guard, or 40 experience |
| Commander | leading 20 or more soldiers |
| Knight, Knight commander | the accolade of the kingdom's ruler (veterans only) |

Guards, captains and paid soldiers gain 1 experience every 28 days up to 30. The captain of the side that wins a war gains 10
experience and 5 renown. A crown without a player knights at most one person a year. A knight is preferred for leadership posts. The accolade gives 20 gold from the ruler's purse.

State: `soldiering: {own, gift, worthy}`. Action: `POST /knight {other}`.

A captain who wins a war leaves that deed in the history of the gear they had equipped. The history passes with the item when it
is inherited, and is shown beside the item (`gearView(actor).items[].provenance`). It names kingdoms, not people.
