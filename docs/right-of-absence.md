# The Right of Absence and the Law of the Displaced Crown

Code: `absence.js` (rules, configuration, state, guard, council procedure, exile), wired into `world.js`
(`death`, `marry`, daily `tick`), `tactical/encounter.js` (field-battle deaths), `autonomy.js` (NPC
matchmaking), `succession.js` (renounced claims), `alpha-integrity.js` (migration), `server.js` (presence and
routes) and `integration-ui.js` (the "Absence and standing orders" card on Overview).
Tests: `tests/right-of-absence.test.js`, `tests/absence-http.test.js`.

## 1. The rule

**A player-controlled character cannot be killed by hostile action while their player is absent.** The rule is
the same for paying and non-paying players.

| May still happen while absent | Never happens while absent |
|---|---|
| injury, captivity, military defeat and battle losses | murder, assassination |
| financial loss, political setbacks | execution |
| lawful removal from office (section 4) | forced marriage |
| loss of territory through governed conflict (sieges, claims) | forced permanent-death duels |

Natural ageing and mortality are unchanged and remain governed by the dynasty system (the old-age roll in the
daily tick). Every death now carries `actor.deathRecord = {kind, cause, by, battle, day}` with `kind`
`natural`, `hostile` or `unattributed` (operator repairs and tests), so hostile and natural deaths are
auditable apart.

### Who counts as absent

Presence is server-authoritative. Every authenticated request records `w.absence.presence[account].lastActive`
(a timestamp only, nothing about the request). A character is **absent** unless its account was active within
`afkMinutes` (default 10) **and** it is the character currently selected on that account; other characters of a
multi-character account are always absent. An open client that is polling counts as present. Accounts from
before this system are counted from the moment of migration, never from the past.

### The central guard

`hostileDeath(w, id, {cause, by, battle, fallback, severity, captor})` is the only way to kill someone by
another's hand. Causes are fixed (`HOSTILE_CAUSES`): personal-combat, battle, duel, assassination, execution,
intrigue, captivity, murder. For a protected character the death becomes the fallback: **injury** (default),
**captivity** (only with a living adult captor, otherwise injury) or **defeat**. A journal note visible only to
that character's player records the survival; it says nothing about presence, schedules or the player. A
server-side audit list (`w.absence.audit`, last 1000) records cause and outcome.

`death()` itself refuses any `kind: 'hostile'` death that did not come through the guard.

### Paths covered (as of this commit)

Grep for `death(`, `alive=false`, assassin, execut, duel, captiv and marriage found these. The test
`enumeration: only the guard and natural mortality call death()` fails if a new unguarded path appears.

| Path | File | Treatment |
|---|---|---|
| Single combat between named people in a field battle | `tactical/encounter.js` | `hostileDeath(cause: 'personal-combat')`, falls back to injury |
| Officer falling with a destroyed formation | `tactical/encounter.js` | `hostileDeath(cause: 'battle')`, falls back to injury |
| Old age | `world.js` tick | natural death, tagged `natural / old age`, unaffected |
| Marriage by autonomy or any caller of `marry()` | `world.js`, `autonomy.js` | refused for an absent player; autonomous matchmaking never picks a player character |
| Proposals (`/dynastic`) | `dynastic.js` | already consent-based: only the recipient can accept |
| Trials (`succession.js` `trial`) | | verdicts are pardon, fine, imprison, confiscate: no execution exists |
| Captivity (`warLedger.captives`) | | ransom and release only: no execution exists |
| Plots, intrigue, assassin profession | `succession.js`, `intrigue.js`, `professions.js` | no killing exists (plots erode loyalty; assassin contracts are fictional) |
| Pets and animal formations | `household.js`, `formations.js` | animals only, not people |

The tactical paths already excluded player characters through `killable()`; the guard adds protection for the
exiled household's non-player members and is the required route for any future killing mechanic.

Disconnecting mid-combat does not cancel an engagement: battles resolve on their own schedule and every other
consequence (losses, captures, equipment, reputation) stands. Only a death is converted.

## 2. Standing orders, delegation and vacation

Routes (all need a session; 401 otherwise; they always act on the session's own character):

| Route | Body |
|---|---|
| `GET /absence` | presence state, protection, orders, delegate, vacation, sovereign stage, council matters, exile and return paths |
| `POST /absence/orders` | `{military: hold\|retreat\|defend, economic: trade\|pause\|sellSurplus, household: maintain\|provide}` |
| `POST /absence/delegate` | `{delegate, scope: regent\|steward, limit}` or `{action: 'revoke'}` |
| `POST /absence/vacation` | `{days}` or `{action: 'end'}` |
| `POST /absence/council` | `{action: openReview\|proposeRemoval\|vote\|enactRemoval, ...}` |
| `POST /absence/exile` | `{action: petitionReturn\|offerSettlement\|answer, ...}` |

Standing orders run in the daily tick while the account is absent (idle over `absentMinutes`, default 60) or on
vacation:

- **military** `hold` changes nothing; `retreat` recalls an army marching on another realm; `defend` recalls
  any march away from the player's own holdings and switches active marshal/castellan/regent appointments to
  defensive orders. Orders can never start an attack.
- **economic** `trade` and `pause` make no new trades (existing arrangements continue); `sellSurplus` sells goods
  above a reserve of 20, at most 10 a day per good, through the normal market (gold conserved).
- **household** `maintain` changes nothing; `provide` pays a weekly allowance (5 gold) from the player's own purse
  to dependent children with under 20 gold.

**Delegation**: a regent or steward chosen by the player. For a ruler this creates the existing governance
appointment (`governance.js`) for each held region where the delegate lives, with all its existing rules
(acceptance, spending limits, risk of independent influence).

**Vacation**: declared for 1 to 30 days, taking effect after a 12-hour response window. It pauses the sovereign
inactivity clock, which resumes from the vacation's end. Anti-exploitation rules:

- it cannot be declared during a battle, a siege of or by the player, an army march on another realm, or council
  proceedings concerning the player;
- a 14-day cooldown after a vacation that took effect (a vacation cancelled during its notice window has none);
- while it is in effect, aggressive requests are refused (`/battle`, `/tactical/engage`, `/siege`, `/war`,
  `/rebellion`, succession claims, enforcement, plots and defections, court factions).

## 3. Configuration

All in `absence.js` (`ABSENCE_DEFAULTS`, `absenceConfig()`), with environment overrides:

| Setting | Default | Environment |
|---|---|---|
| afkMinutes | 10 | `ABSENCE_AFK_MINUTES` |
| absentMinutes | 60 | `ABSENCE_ABSENT_MINUTES` |
| regencyDays | 7 | `ABSENCE_REGENCY_DAYS` |
| reviewDays | 14 | `ABSENCE_REVIEW_DAYS` |
| removalDays | 21 | `ABSENCE_REMOVAL_DAYS` |
| removalNoticeHours | 72 (minimum; can only be raised) | `ABSENCE_REMOVAL_NOTICE_HOURS` |
| voteHours | 48 | `ABSENCE_VOTE_HOURS` |
| **competitiveRemoval** | **off** | `ABSENCE_COMPETITIVE_REMOVAL=on` (exactly `on`) |
| vacationNoticeHours / MaxDays / CooldownDays | 12 / 30 / 14 | `ABSENCE_VACATION_*` |
| exileStipendGold / exileFood | 50 / 10 | `ABSENCE_EXILE_STIPEND_GOLD`, `ABSENCE_EXILE_FOOD` |
| graceGameDays | 168 (about 7 real days) | `ABSENCE_GRACE_GAME_DAYS` |

Inactivity windows use real-world time (`Date.now()`). The world clock (one game day per real hour) is not read
or changed; the successor's grace period is counted in game days because the conflicts it pauses are game actions.

## 4. Sovereign inactivity

A sovereign is a player character who owns regions. Real days since the account's last activity, excluding
vacation:

- **7 days: routine regency.** The realm's report notes a regency; the player's chosen regent (if any) governs
  through their appointment. Nothing is transferred.
- **14 days: council review available.** A member of the sovereign's council (court officers they appointed,
  active governance appointees, sworn vassals; living free adults) may open a review.
- **21 days: removal proceedings eligible.** A councillor in an open review may propose removal, naming a
  legitimate successor: a free adult with a lawful claim on every held region (`claimBasis`: the bloodline, a
  recorded rival claim, or a displaced dynasty), and not an absent player.
- Council vote, 48 hours: needs at least two votes in favour and more than half of the council (the successor
  does not vote). NPC councillors vote by their fealty loyalty (under 50 votes for removal).
- **At least 72 hours' notice** to the sovereign (in-game notice and journal). Any authenticated activity by the
  sovereign sets the proceeding aside.
- **Enactment** after the notice must be performed by a councillor who voted for removal, and re-checks
  absence, the majority and the successor's eligibility at that moment.

**A timer alone never transfers a crown.** Without a councillor opening a review, a proposal, a majority vote
and an explicit enactment after the notice, nothing changes however long the absence (tested over 200 days).
With `competitiveRemoval` off (the default), reviews and removals cannot be opened or enacted at all; only the
regency note and standing orders operate.

## 5. The Law of the Displaced Crown

Enactment calls `displaceCrown()`:

- **Transfers to the successor:** every region the former sovereign held (through `recordDisplacement`, so the
  existing displaced-dynasty system records it), the region treasuries with them, court offices tied to those
  regions, the fealty of vassals living there, and ends governance appointments there.
- **Preserved:** personal gold, items and heirlooms, estates and other private property, name and identity,
  deeds and history, and dynastic claims (relatives keep `claimBasis` through the displaced-dynasty record).
- **Protected exile household:** the former sovereign, a spouse who is not another player's character, and minor
  children; the successor never. Independent adult relatives are not moved and keep their agency. A player spouse
  of another account is not moved.
- **Safety:** they travel to a safe haven (their current region if it is not being transferred and not besieged,
  otherwise the best-fed, calmest neighbour not held by the successor). Household members are protected from
  hostile death while the former sovereign is absent; minors are protected throughout.
- **Provisions without creating anything:** a stipend of at most 50 gold and at most 10% of the treasury, moved by
  `transferGold` (recorded as `exile provision`), and up to 10 food each, moved from the transferred regions'
  public stores. Tests check gold and food totals are unchanged.
- **Privacy:** public reports name the successor and the former ruler only, never children; minors have no
  council controls; protected heirs (`heir-privacy.js`) are not exposed by any new view.
- **Grace period:** for 168 game days the former sovereign, their household and any character of the same
  account cannot take aggressive actions (the vacation list above). Restoration is paused, not removed.

**Return paths**, listed in `GET /absence` for the exile:

| Path | Mechanism |
|---|---|
| Negotiated return | new: `petitionReturn`, answered by the current ruler |
| Foreign patronage | existing `succession.js` `asylum`, `sponsor`, `sponsorTroops` |
| Founding a new household | existing household and family pages |
| Peaceful settlement of claims | new: `offerSettlement {gold}`; on acceptance the successor pays from their own purse and the former ruler's personal claim on those regions is renounced (descendants' claims are untouched) |
| Restoration movement | existing `succession.js` `claim`, `recognize`, `enforceClaim` and `rebellion.js`, after the grace period |
| Commercial or political reinvention | existing enterprise, livelihood, professions and court systems |

## 6. Persistence

State lives in `w.absence` (`presence`, `orders`, `delegates`, `vacations`, `proceedings`, `exiles`, `stages`,
`audit`). `migrateWorld()` calls `migrateAbsence()`: idempotent and without a schema bump. A save from before
this system loads exactly as it was; the state is created on first use (the first request or tick), and
inactivity counts from then. A save that already has the state gets missing or malformed parts repaired, with its
history kept. Tested with JSON round-trips, repeated migration and a damaged save.

## 7. Off by default, and decisions for Nicholas

1. **Competitive removal** (`ABSENCE_COMPETITIVE_REMOVAL=on`) is off. Turning it on lets councils remove
   long-absent player sovereigns.
2. **NPC-only councils** can vote but cannot open reviews or enact removals; only player councillors can. Should
   NPC councils take the initiative?
3. **The AFK threshold** (10 minutes) decides when protection starts. Present players are still never chosen
   for death by the current tactical rules; should present players ever be killable in personal combat?
4. **Polling counts as presence.** A client left open keeps its player present. Should only deliberate actions
   count?
5. **Exile stipend and grace length** (50 gold, 168 game days) are placeholders.
6. **Dynastic proposals** made before going absent can still be accepted by the other party. They are treated as
   consent, not forced marriage.
7. **Fiefdoms and estates** are treated as private property and stay with the former sovereign. Should crown
   fiefdoms transfer?
