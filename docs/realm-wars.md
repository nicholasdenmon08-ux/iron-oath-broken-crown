# Wars between kingdoms (Sprint 141, phase 2)

`realm-wars.js` covers a war from its cause to its settlement. Marches, sieges and battles stay where they were (`strategy.js`,
`layers.js`, `tactical/`). Player route: `/realm-war`. The old `/war` route now makes the same formal declaration. The page shows a
"War and peace" panel.

- **Cause.** Recovering a lost kingdom, a claim of blood, a broken peace, defence of an ally, or piled-up injuries (outlaws from
  across the border, iron withheld, herds driven off, a kingdom under occupation). War without a cause is allowed; every ruler and
  the declarer's own vassals think less of them, and their people grow restless.
- **Occupation is not sovereignty.** `region.owner` is who holds a kingdom; `region.occupation.sovereign` is whose right it is.
  People, institutions, estates and markets are not touched by capture. The holder chooses to garrison, conciliate (costs gold) or
  requisition. Consent at 80 after a year makes the rule accepted; consent at 10 with unrest at 70 and fewer than 50 soldiers there is
  a rising that restores the sovereign.
- **Peace.** Reparations (paid weekly from treasury to treasury), cession, restoration, prisoners freed, a truce of 360 days. Breaking
  the truce, attacking an ally or defaulting is a recorded betrayal and gives the wronged kingdom a cause.
- **Vassals.** Loyalty 70 and over come freely, 40-69 ask two gold a man, below 40 refuse.
- **Supply and attrition.** A kingdom at war feeds its armies from its granary, 25% dearer abroad, and sends nothing while besieged.
  Men unfed or unpaid go home alive, 5% a week, 10% if both.
- **War damage** falls only where enemy soldiers stand. Before, both kingdoms lost roads and food every day wherever the war was.
- **Crowns without a player** begin wars only with a cause, 90 days of food, unrest under 45, 1,500 gold in the crown's purse, no
  truce and no war within a year. They swear in a real captain, enlist up to 60 real men, pay them, offer terms, answer terms, and
  send everyone home afterwards.
- **Player protection.** No crown declares war on a kingdom a player's character rules. No rising unseats an absent player. No peace
  binds a player who has not accepted it.

Known limits: a crown's own wars are small (one captain, 60 men a side). Trade agreements and marriages as peace terms are not
offered. The consequences of capturing single castles, as opposed to kingdoms, are unchanged. The numbers in `WAR` are provisional
balance for Nicholas and Sid.
