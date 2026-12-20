# Phase III reconciliation: one apprenticeship model, and the realism-trade review

Branch `phase3-reconcile`, 2026-12-19. Nothing here is deployed, pushed or merged.

## A. Unified apprenticeship model (`apprenticeship.js`)

### The three stores (unchanged)

| Kind | Store | Shape | Personal mentor | Ends |
|---|---|---|---|---|
| `advancement` | `w.advancement.apprentices[student]` | `{mentor, profession, status: pending\|active}` | yes | at the mentor's level, or when either party is unavailable |
| `institution` | `w.institutions.records[id].apprentices[student]` | `{profession, due}` (a 5-gold, 28-day course) | no (the institution) | at `due` |
| `mentorship` | `w.society.mentorship.bonds[id]` | `{mentor, student, profession, status, ...}`; live = `proposed\|active` | yes | graduation, end, expiry |

No field was renamed, moved or deleted and there is no schema bump. `service.js`'s lord→retainer "mentor"
(+1 scholarship) is not an apprenticeship in a profession and stays outside the model.

### The read model

`apprenticeships(w)` returns every live arrangement as
`{kind, key, student, mentor|null, institution|null, profession, status: active|pending, since}`.
It is read-only: it never creates a store, so reading a legacy save changes nothing.

Two rules are now decided in one place and consulted by every system:

1. **One live apprenticeship per student per profession**, whatever the system
   (`apprenticeshipConflict(w, student, profession, except)`). Different professions remain independent.
2. **Mentor load** = the mentor's live mentorship bonds + advancement apprentices (any profession)
   (`mentorLoad`), compared with `mentorCapacity = min(3, 1 + mastery/40)` (moved from `mentorship.js`, still
   re-exported there). Institution courses have no personal mentor and do not count.

| System | Check before (own store only) | Check now |
|---|---|---|
| `advancement.apprentice` | student has no advancement apprenticeship | + no live apprenticeship in that profession elsewhere; + mentor has room (shared capacity) |
| `institutions.train` | not already in *this* institution's course | + no live apprenticeship in that profession anywhere (other institutions, advancement, mentorship) |
| `mentorship` request/offer | duplicate = mentorship bond or advancement entry in that profession | duplicate = unified conflict (now also institution courses); load = unified load (same numbers as before) |
| `mentorship` accept | duplicate filtered out (the bond itself) | conflict check excluding the bond itself, so a course started after the proposal blocks acceptance |

Error messages are unchanged (`mentor unavailable`, `training unavailable`, refusal code `duplicate`/`capacity`),
so clients need no change. `mentorshipView` gains an `apprenticeships` field (`apprenticeshipView`: everything the
viewer is in as student or mentor, from all three systems). It shows nothing the viewer could not already see in
their own advancement / institution / mentorship views.

### Legacy conflicts

Old saves load untouched. The only saves that change are ones that already hold a genuine conflict (one
student, one profession, two live arrangements). Before this branch these could arise from advancement +
institution, institution + mentorship, or two institutions. `reconcileApprenticeships(w)` runs once per world day
(in `world.js tick`, just before `advancementTick`). It is O(number of apprenticeships), idempotent and deterministic.

Precedence (the first entry is kept):

1. `active` before `pending`/`proposed`;
2. `institution` (a paid course) before `advancement` before `mentorship`;
3. the earliest start (`due - 28`, bond `started`/`day`; advancement has no start day);
4. the key.

Closing the others:

- advancement: the entry is removed and the chronicle gets `apprenticeship superseded`.
- institution: the course is withdrawn. The 5-gold fee goes back from the treasury when it can pay; this is a transfer, so gold is conserved. The history gets `training withdrawn`.
- mentorship: the bond becomes `superseded` and the normal 180-day cleanup applies.

Every resolution is logged in `w.society.apprenticeshipConflicts`: `{day, student, profession, kept, closed}`, at most 500.
That array is created only when a conflict exists.

### Performance

The index is O(apprenticeships), never O(actors), and the model has no `Object.values(w.actors)` scan.
Loops that check many people build it once and keep it exact through `noteApprenticeship` /
`forgetApprenticeship`:

- `mentorshipTick`, which covers autonomous weekly mentoring and NPC acceptance;
- the 28-day institution recruitment pass.

The batch is built by `withApprenticeshipIndex`. A single player action builds a fresh index.
This replaces mentorship's old per-call scans of all bonds in `load()` and in the duplicate check.

### Knowledge through mentorship

`knowledge.js` now registers all 16 knowledge fields with `mentorship.registerTeachingField`. There is no import
cycle, because `mentorship.js` does not reach `knowledge.js`. `teach(w, mentor, student, 'history')` works like this:

1. `teach` checks the active bond, adulthood, captivity, co-location, the per-pair daily limit and the level gap (≥ 10, using `knowledgeOf`).
2. It then calls `teachKnowledge`. That function keeps its own rules: availability and travel, the once-per-student-per-field-per-day limit, and the gain curve.
3. If `teachKnowledge` refuses (for example, another mentor already taught the student today), `teach` returns `{ok:false, code:'refused'}` instead of throwing.
4. `amount` is the knowledge actually gained.

`teachKnowledge` itself is unchanged and still callable directly; no route exposes it.

### Tests (`tests/apprenticeship-unified.test.js`, 7)

- A conflict-free legacy save, which has no `w.society`, is deep-equal after reconcile and views. It also progresses as before: +2 xp a week, and a due course completes.
- A genuine legacy conflict is resolved deterministically and logged. The resolution is idempotent and conserves gold, including the two-institution fee refund.
- Conflicts across all three systems are prevented in every order. Different professions are still allowed.
- Mentor capacity is shared between mentorship and advancement.
- The batch index stays exact as arrangements are created and ended.
- The unified view lists all three kinds.
- Knowledge is taught through a mentorship bond, including the refusal from a second mentor on the same day.

## B. `origin/rowan-realism-trade` review

Merge base `053045d`. The branch has 7 commits, all on 2026-12-18, and was **not merged**. It touches
`advancement.js`, `economy.js`, `enterprise.js` and a new file, `unique-art.js`.

| Commit | Change | Class | Decision |
|---|---|---|---|
| `8acb40b` | Prevents enterprise cargo `buy`/`sell` while the owner is travelling (`w.travel`) or on an exploration journey | **Safe and valuable**: a validation fix that cannot move gold | **Ported by hand.** The upstream diff sits on top of `74b489f`'s `purchasedDay`, so I re-applied only the two guards. Covered by `tests/realism-port.test.js`, which fails without the port. |
| `74b489f` | Records `purchasedDay` on cargo. NPC merchants sell cargo aged ≥ 28 days even at a loss, then reinvest in the same tick (`held.length` → `held.some(status==='held')`). | **Risky**: an economic behaviour change; it also lazily writes `purchasedDay` into legacy cargo inside a tick | Not ported. It is a trading-policy change that needs a balance run and an owner's decision. The `purchasedDay` part alone could be ported later with a test. |
| `cd6fecf` | Sends merchants with aged cargo to "recovery" markets even when the margin is negative | **Conflicts** with current work, and risky | Not ported. It rewrites the route-target block that HEAD already replaced with `travel-network.planRoute` / tolls (commit `b601c8f`); a cherry-pick would undo terrain-aware routing. It depends on `74b489f`. |
| `7c6ad4b` | Keeps NPC merchant gold back for active rent and arrears before speculative cargo | Valuable idea, but **risky as written** | Not ported. It scans `Object.values(w.economy.leases)` inside the per-merchant loop: the quadratic per-actor scan that `97cf19d` removed. A port should index leases by tenant once per tick. It also changes merchant behaviour, so it needs an owner decision. |
| `9e93f7e` | NPC career plans (weekly, `advancementTick`) automatically start an advancement apprenticeship with the best local mentor and approve it on the mentor's behalf at once | **Conflicts** with Task A | Not ported. See below. |
| `b732d55` | New `unique-art.js`: `w.uniqueArt` registry (entity→approved asset by sha256), no callers | **Conflicts**: a second source of truth | Not ported. `cinematic-assign.js` already owns unique, stable portrait assignment through the manifest ("one portrait entry may be assigned to at most one actor"). A world-state registry would duplicate it, and art approval belongs to Rowan/Merlin. |
| `f506a2a` | Food demand `pop/90` → `pop/65` (+38%), plus 2.5% daily spoilage of market food above a reserve of `max(1000, 45 days of demand)` | **Risky**: an uncontrolled economic change | Not ported. See the measured effect below. |

Why `9e93f7e` was not ported:

- `mentorship.js` already generates NPC apprenticeships, and that generator is bounded (≈5% of learners, at most 4 per region per week) and gated by trust and the mentor's acceptance roll. A second generator would roughly double NPC apprenticeships and bypass trust and consent.
- Its mentor check `Object.values(s.apprentices).filter(q=>q.mentor===t.id)` runs inside a `local.filter` per actor. That is a per-actor scan, and it would be quadratic within each region at 10k NPCs.
- Its cap of 3 ignored mentorship bonds.
- If wanted, it can be rebuilt on the unified model: mentor choice from a per-region, per-profession index, `apprenticeshipConflict` and `mentorHasRoom`, and the mentor's consent decided by the same draw as mentorship. That is a design decision for the branch owner, Rowan.

Measured effect of `f506a2a`, applied to this branch in a scratch copy and not committed. The run used the
same 3000-NPC, 120-day seed as "Verification". By day 120 the market food stock across regions fell from 8476
to **194** (−98%). Total gold fell by 25 318 instead of 24 004, and there was a single 10.1 s day (day 83).
Re-tuning consumption needs a balancing pass and an owner's decision, so it is not ported.

## Verification

`npm test`, Node v26.15.0: **423/423 pass**. That is the 415 baseline, plus 7 apprenticeship tests and 1 realism-port test.

Endurance: `seedWorld(3000)` + `initializeStrategy`, 120 days, secret `test-world-secret-123456789`, `nice -n 10`.
There is no server and no saves. "HEAD" is `ff97c68` from `git archive`. Each tree was run twice; the timing
differences are within run-to-run noise.

| | avg ms/day | max ms/day | total gold start → end | live same-profession conflicts at day 120 |
|---|---|---|---|---|
| HEAD `ff97c68` | 989 / 910 | 2308 / 2139 | 714 920 → 690 916 | 80 |
| this branch | 1074 / 746 | 3932 / 1881 | 714 920 → 690 916 | **0** |

Total gold (actors + regions + institutions + guild treasuries + offer escrow) ends identical to HEAD. The
−24 004 is the world's existing sinks, which are the same on both. Only the distribution moves slightly,
because fewer NPCs pay for a guild course they could not hold alongside a mentorship. At day 120 there are
2536 institution courses and 67 live mentorships, against 2583 and 99 on HEAD. Nothing reached
`reconcileApprenticeships` during the run: prevention works, so it only acts on old saves.

## Player safeguard (added at integration)

- **Players are never closed out automatically.** Existing apprenticeships that a player character takes part in
  (as student or mentor) are not closed by the daily reconcile, even if they conflict. Each such conflict is logged
  once in `w.society.apprenticeshipPending` with the arrangement the rules would keep, and awaits a decision.
  This is how existing saves are preserved.
- **NPC conflicts are resolved automatically.** Conflicts between NPCs only are resolved by the deterministic order
  above, the way any daily simulation change is.
- **New conflicts are refused for everyone.**
- **Rule change for new player apprenticeships.** New advancement apprenticeships now count against the mentor's
  shared capacity (1 to 3 by mastery). Existing arrangements are untouched.
