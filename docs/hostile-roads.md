# Robbers on the road (CLIVE-CONTINUATION-131)

Off by default. `ROAD_HOSTILE=on` turns it on, and only where `ROAD_ENCOUNTERS_V2` is on. Turning either on anywhere live is Nicholas's
decision. Without the switch the approved road-encounter rules are unchanged.

- **When.** No extra roll: a stop that would have happened anyway is robbers with a chance of bandit strength / 200, at most 40%.
- **Who.** Real adults of the region under the party who are destitute (under 75 gold) or bear the traveller a grudge, and have no
  duty, soldiers or tie of kin or friendship. Never minors, players, Rowan or the Brotherhood. Nobody is created. A band is never
  larger than the party it stops. The penniless and the badly hurt are left alone.
- **Answers.** Pay a tenth of your purse (1-25 gold); try once to get away (40% on foot, 75% if all are mounted; caught, the price
  doubles); or fight with the companions travelling with you. A fight uses no activity turn.
- **Nobody dies.** Wounds use `life.js`, which cannot kill. No new path to `hostileDeath` exists.
- **What stays.** Wounds that take days to heal, worn equipment, moved gold (single price if you break away, double if you yield or
  lose), companions' loyalty, the robbers' distrust, the region's bandit strength, and the verdict on those caught: let go, they keep
  off the road for 112 days; handed over, they are the crown's prisoners for 28.
- **Bandit strength can rise again.** It only ever fell before. While the switch is on it creeps up weekly towards a level set by
  destitution, unrest and hunger (at most 60). Convoys already use the same number, so they feel it too.
- **Right of Absence.** Absent players are never stopped. One who leaves while held, even mid-fight, rides on unharmed and unrobbed.

Known limits: a present player who answers nothing is released after the usual hold (one day) without paying, because the approved
rule is that a stop never traps anyone; this also abandons a fight under way. One against one, a player who only attacks wins about
95% of fights between ordinary people (300 seeded fights); three a side 71%, five a side 57%. The numbers in `HOSTILE` are provisional
balance for Nicholas and Sid. Not checked in a real browser.
