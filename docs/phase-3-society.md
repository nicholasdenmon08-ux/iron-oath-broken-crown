# Phase III society systems

These systems do not depend on any renderer. They run on the server: every action is authorized
there, every view is built per character, and they run in the daily tick. No `server.js` or
tick-orchestrator edits were made. The exact integration lines are at the end of this document.

| System | File | Status |
|---|---|---|
| Shared store, refusals, trust, gold movement | `society-common.js` | Foundation (tested) |
| Employment | `employment.js` | Foundation (tested; not routed) |
| Mentorship and `teach()` hook | `mentorship.js` | Foundation (tested; not routed) |
| Friendship, rivalry, gifts, introductions | `relationships.js` | Foundation (tested; not routed) |
| Templated correspondence | `correspondence.js` | Foundation (tested; not routed) |
| Materials wood/iron/straw/stone, components | `society-materials.js` | Foundation (flag off) |
| Single tick, view and route entry | `society.js` | Foundation |
| Free-text letters, manuscripts, quarry depletion, construction using components | — | Planned |

None of these systems is deployed or live-verified.

## Store and migration

Everything lives under `w.society`, which `society(w)` creates lazily:

```
w.society = {
  version: 1,
  employment:     {contracts:{}, serial, lastDay, lastHiring},
  mentorship:     {bonds:{}, serial, lastDay, taught:{}},
  relationships:  {requests:{}, serial, lastDay, gifts:{}},
  correspondence: {letters:{}, serial, lastDay, sent:{}},
  materials:      {enabled:false, version:1, stock:{[regionId]:{straw, stone}}, lastDay},
  ledger: [ {day, from, to, amount, reason} ]   // last 2000 society payments
}
```

- **Additive only.** No existing field is renamed, moved or deleted. Actor identities, geography, the
  world clock and canon are untouched (`tests/society-migration.test.js`).
- **Idempotent.** `society(w)` fills only missing sub-stores. A JSON round trip preserves state.
- Bond markers and preferences are kept on the existing actor stores:
  `a.relationships[other].bond|since|acknowledged`, `a.socialPreferences.acceptIntroductions` and
  `a.mentorshipHonours`. Trust is written through `adjustTrust` into the same three stores that
  `socialTrust` reads.
- Closed records are pruned 180 days after closing (employment, mentorship), 60 days (requests) or
  365 days (lost, undeliverable or archived letters). Delivered, unarchived letters stay in the inbox.

## Money

- Wages, final wages, gifts and courier fees move through `moveGold`. Between actors and regions this
  delegates to `integration.transferGold`, the audited ledger. For an institution treasury it
  debits and credits the treasury directly and logs the payment in `w.society.ledger`.
- There is **no escrow and no money creation**. A wage is paid only when it falls due, from the
  employer's real balance. If the employer cannot pay, employment ends with the reason `unpaid`.
- Tests and the simulations check that `financialSnapshot(w).trackedTotal` is unchanged after every society tick.

## Employment (`employment.js`)

- **Employers**: `{type:'household', id:actorId}` (that actor), `{type:'enterprise', id}` (the owner of
  an active enterprise; wages come from the owner's purse because enterprises keep no treasury) and
  `{type:'institution', id}` (its leader; wages come from `i.treasury`).
- **Contract**: `{id, employer, worker, profession, duty, wage (1–100/week), term (28|91|182|364), status, offered, expires, start, ends, nextPay, paid, reason, history}`.
- **Duties** come from `profession-progression.paths[profession]`. Duty `p:k` requires mastery tier ≥ k.
- **Statuses**: offered → active → completed | resigned | dismissed | ended (unpaid, absent, worker unavailable, employer dissolved).
  Offers can also end as declined, withdrawn or expired.
- **Refusal codes**: `minor, captive, self, profession, skill, duty, wage, term, distance, trust (<30), funds, capacity (household 3 / enterprise 5 / institution 10), duplicate, employed` (this includes an `advancement.js` job), `authority`.
  `employmentEligibility()` returns every reason at once, so the UI can hide or explain a control.
- **Daily tick**: on pay day the wage is paid and the worker gets `careerCredit(+2)`. A worker away from
  the employer's region for more than 7 days loses the post. A captive worker's contract is suspended without pay.
  Minors, including accounts flagged `minor` or `unknown`, cannot hold a post.
- **NPCs**: an NPC accepts if the wage is at least 75% of `fairWage` (3 + 2×tier + demand/20). The final
  choice is a deterministic draw weighted by trust and wage. Every week, up to 3 offers per region come from
  NPC institutions (treasury ≥ 40), NPC enterprises (owner gold ≥ 80) and rank-3+ NPC households
  (gold ≥ max(150, 2×reserve)). Rowan and players never act automatically.
- Views: `employmentView(w,id)` is private to the worker and the employer's authority.
  `publicEmployment(w,id)` gives only the employer name, type and profession, with no wage.

## Mentorship (`mentorship.js`)

- **Bond**: `{id, mentor, student, profession, status: proposed|active|graduated|ended|declined|withdrawn|expired, proposer, day, expires, progress, xpGiven, days}`.
- **Requirements**: both adults, free and in the same region. Both practise the profession, and the mentor's
  mastery is at least the student's + 10. Trust: student→mentor ≥ 40, mentor→student ≥ 30. Capacity is
  `min(3, 1 + mastery/40)`, and it counts `advancement.js` apprentices. A student holds one live apprenticeship per
  profession across mentorship, advancement and institution courses (unified model: `apprenticeship.js`, see
  `docs/phase-3-reconcile.md`).
- **Transfer**: on each co-located day, progress grows by `0.25 + mentorMastery/400`. Each whole point is
  `careerCredit(student, p, 1)`: about 1.75–3.5 xp a week, against 2 for an advancement apprenticeship.
  The mentor gains 1 xp every 28 days. Mutual trust rises by 1 every 14 days. The bond graduates when
  the student's mastery is within 5 of the mentor's.
- **NPCs**: each week about 5% of NPC learners (mastery < 20) ask a local NPC with mastery ≥ 20 who is at least 10 ahead.
  There are at most 4 requests per region. The mentor accepts with probability 0.7 if eligible.
- **Hook for the knowledge module**: `teach(w, mentorId, studentId, field)` returns `{ok, amount}` or `{ok:false, code, reason}`.
  Its rules: an active bond, adults, co-located, one lesson per pair per field per day, and a level gap of at least 10.
  The amount is `clamp(gap/15, 1, 4)`. Profession fields go to `careerCredit`. Any other field must first be
  registered with `registerTeachingField(field, {level(w,actor), apply(w,actor,amount,meta)})`.
  `knowledge.js` registers all 16 knowledge fields: a lesson runs `teachKnowledge` (its own gain curve and
  once-per-student-per-day rule); an applier refusal comes back as `{ok:false}` and the returned amount is the gain.
  Manuscripts are not implemented here.

## Relationships (`relationships.js`)

- **befriend**: an NPC accepts at once if its trust in you is ≥ 55; otherwise you get the refusal `trust`.
  A player gets a request to accept or decline, which expires after 14 days. Rivals refuse.
- **rival** is one-sided (−10 trust, and it breaks their friendship marker). **reconcile** and **unfriend** end a bond.
- **gift**: gold (1–1000) moves between purses. An item moves with its full record: the `items` entry, inventory
  counts and a history entry. Equipped items and items marked `bound` or `heirloomLocked` are refused.
  One gift per pair per day. Trust gain is `min(10, 1 + worth/10)`.
- **introduce**: all three people are in one region, and both introduced people trust the introducer ≥ 50.
  Players must opt in (`relationships`/`preference {acceptIntroductions:true}`). The pair must not be rivals
  or already acquainted. Their trust starts at 60% of their average trust in the introducer, and a meeting is recorded.
- **acknowledge**: a friend can make the friendship public. It is shown only when *both* acknowledge it.
- **Minors**: no friendships, rivalries or introductions with minors. Gifts involving a minor are allowed only
  between kin: parents, children, siblings, spouse, or a protected heir's guardian or parent.
- **Privacy**: `relationshipView` is private. `publicRelationships(w, viewer, target)` lists only friendships
  both people acknowledged, never trust, rivalries, requests or gifts, and drops protected heirs and minors.
  Blocked accounts cannot befriend, gift or introduce each other.

## Correspondence (`correspondence.js`)

- **Templates**: greeting, news (topic), gratitude (for), condolence, alliance (terms), aid (resource, scale) and reply (answer).
  Every option is a closed list. The server renders the text with `renderLetter`.
  **No free text**: a request with a `text/body/message/content/note/subject` field is refused (`free-text`).
- **Delay**: `planRoute(w, from, to, {mode:'foot'})` from the travel network. From is the sender's
  exploration location or regional seat; to is the recipient's. A mounted courier takes
  `max(1, ceil(days × 0.6))`. Without geography, the courier takes 3 days per region hop.
  Routes are cached per world per day.
- **Interception** happens only when the planned route carries a real risk: bandits (region `banditStrength` > 40) at 5%,
  or a hostile border at war at 15%. The draw is deterministic. A lost letter reveals nothing to anyone.
- **Limits**: a 1-gold courier fee to the sender's region treasury, 5 letters a day, and 30 letters on the road at once.
- **Minors**: alliance and aid are adult-only. A letter involving a minor must be family-safe and pass between kin.
  An account flagged `minor` or `unknown` counts as a minor.
- **Privacy**: the inbox shows delivered letters only. The outbox shows "on the road" or "should have arrived"
  and never reveals interception or death. Protected heirs cannot be addressed, except by their parent or guardian.
  Blocked accounts cannot write to each other.
- **NPCs**: an NPC may reply ("thanks", or "consider" for alliance and aid). Each week about 1% of NPCs, at most 60,
  write. They send news to a spouse, parent or friend in another region. Failing that, an NPC noble (rank ≥ 3) sends a
  formal greeting to a noble of another realm.
- **Diplomacy**: an alliance or aid letter changes no treaty and moves no goods. The real actions remain
  `/compact`, `/diplomacy/respond` and `/dynastic` (see the audit, §10).

## Materials (`society-materials.js`)

- Stable IDs: `wood`, `iron` (existing market goods, described only), `straw` and `stone` (alias `rock`).
- Components: `timber-frame{wood4}`, `plank-floor{wood2}`, `iron-fittings{iron2}`, `thatch-roof{straw6,wood1}`,
  `stone-foundation{stone8}`, `rubble-wall{stone5}`, `daub-wall{wood1,straw2}`.
- **Zero impact by default**: `w.society.materials.enabled = false`. When the flag is on, a weekly tick adds
  straw (`population/500 × harvest × fertility`) and stone (one load per quarrying place, at most 50) to a
  **separate stockpile**. Neither good is ever put in `r.market`, so `marketPrice` and the `economicTick`
  loop are unchanged (tested).
- **Migration and balance**: no save change until the flag is on. Before straw and stone become tradeable,
  decide a price target, a demand and quarry depletion, then move them into `r.market` behind a schema bump.

## Performance

Simulations ran on a seeded world, in an isolated scratch process, with no production data:

Script: a scratch `society-sim.mjs` (not committed). It loads `seedWorld(10000)` with secret `society-sim-seed-0001`
and checks `financialSnapshot().trackedTotal` before and after every society tick.

| Run | Employment (active / completed / declined) | Mentorships (active / graduated / total) | Letters (delivered / lost / in transit) | Gold drift days | Society tick ms mean / max | Heap |
|---|---|---|---|---|---|---|
| 30 days, full `world.tick` + society, 10,000 NPCs | 21 / 0 / 32 | 0 / 0 / 0 (no NPC reaches mastery 20 in 30 days) | 120 / 0 / 20 | 0 | 95 / 675 (before the seat-cache and hiring-sort optimisations) | 265 MB |
| 365 days, `careerTick` weekly + society, 10,000 NPCs | 63 / 141 / 120 | 83 / 9 / 125 | 2058 / 0 / 26 | 0 | 36 / 1297 (the max is the one-off transport-graph build on the first courier route) | 56 MB |

- The full `world.tick` itself averaged about 17 s per day at 10,000 NPCs, with the machine shared. That cost
  existed before this work; the society tick adds less than 1% to it.
- Every active employer was a household, because the seeded world has no enterprises or institutions
  until players or later systems found them.
- No letters were lost, because seeded regions have `banditStrength` 25 (below the threshold of 40) and no wars.
  Interception is covered by `tests/society-correspondence.test.js`.
- At 365 days the society store is about 0.9 MB of JSON (2084 letters are kept for a year).

## Integration lines (for the owner of server.js and world.js)

The imports, the action route, the view key and the tick call are listed in the final report and repeated here:

```js
// server.js imports
import {societyAction, societyView} from './society.js';
import {publicEmployment} from './employment.js';
import {publicRelationships} from './relationships.js';
// server.js POST switch (next to case '/livelihood')
case '/society':societyAction(w,id,body);break;
// server.js private state view object (next to livelihood:livelihoodView(w,id))
society:societyView(w,id),
// person panel / inspect view of another character (public facts only)
employment:publicEmployment(w,targetId),friends:publicRelationships(w,id,targetId).friends,
// world.js tick, right after livelihoodTick(w);checkpoint('livelihoodTick(w)');
societyTick(w,secret);checkpoint('societyTick(w,secret)');
// world.js import
import {societyTick} from './society.js';
```

Request bodies:
- `{system:'employment', action:'offer', employer:{type,id}, worker, profession, duty:'artisan:0', wage, term}`, then `accept|decline|withdraw|resign|dismiss` with `{contract}`.
- `{system:'mentorship', action:'request'|'offer', other, profession}`, then `accept|decline|end` with `{bond}`.
- `{system:'relationships', action:'befriend'|'rival'|'reconcile'|'unfriend'|'gift'|'introduce'|'acknowledge'|'accept'|'decline'|'preference', ...}`.
- `{system:'correspondence', action:'send', to, template, choices, replyTo?}`, plus `read` and `archive` with `{letter}`.
