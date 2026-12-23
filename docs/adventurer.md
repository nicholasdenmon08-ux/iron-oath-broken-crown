# The adventurer's living (Sprint 141, phase 6)

Page "Work and companions"; route `/society` with `system: 'employment'`. Contracts, wages and professions are `employment.js`, as before.

- **Work** (`apply`): positions open today with real non-player employers in your kingdom, for a craft you practise, where the employer
  trusts you and can pay four weeks. Sir Rowan and players hire only by their own offer.
- **Companions**: offer a 28-day household contract to a swordsman, soldier, explorer or physician standing beside you. They answer on
  their own judgement. Once hired they can be asked along (the Map's "who travels with you"), take your road and arrive with you.
- **Standing**: a term served out adds renown and the employer's trust; being dismissed costs renown. Both are kept in the character's
  service record.

Limits: missions are unchanged and are on their own page; wages and renown values are provisional balance.

## Escort work

Someone in your town may want to reach a village or city of the kingdom (at most three offers, changing weekly). Taking one on
(`POST /escort {action:'accept', client}`) brings them along when you set out, as a companion would. They pay
4 + 3 gold a day of road, plus up to 10 for your renown, from their own purse on arrival; renown +1 and their trust +8. Giving
up (`{action:'release'}`) or missing 30 days costs both. State: `escort: {contract, offers, completed, onRoad}`.
