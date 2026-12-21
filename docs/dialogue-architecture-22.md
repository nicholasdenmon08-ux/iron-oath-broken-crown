# Dialogue architecture (lane #22): conversation canon and dialogue variety

Owner canon of 2026-12-20, relayed by Rowan: (A) own-realm conversation, (B) lordship and rank, (C) very
varied, state-grounded NPC dialogue with no runtime AI, (D) reciprocal sharing that builds lasting bonds.
This note records what already exists, what is added, and in what order.

## 1. Existing systems (reused, not duplicated)

| Concern | Where | Notes |
|---|---|---|
| Conversation action | `social-memory.js` `tavernConversation` | Route `/tavern-conversation {other}`. Checks co-location, travel and captivity, minors, player/Rowan consent, once a day, and trust ≥ 25. Stores `a.conversations` (last 100). |
| Trust | `socialTrust` (social-memory.js), averaging `relationships[x].trust`, `trust[x]` and `travelContacts[x].trust` | No parallel store. `adjustTrust` is in society-common.js. |
| Familiarity | `travelContacts[x].meetings`, `lastDay`, `conversationDay` | Written by `rememberMeeting`. |
| Bonds | `relationships[x].bond` = friend or rival (relationships.js) | Gated by `FRIEND_TRUST` 55 and `INTRODUCER_TRUST` 50. |
| Dialogue text | `renderConversation` (social-memory.js) | About 25 authored lines, an FNV pick per day and person. Also used by road encounters (exploration.js `resolveEncounter`). |
| Life news | `news()` and the `shareLifeNews` opt-in | Real chronicle and travel-journal events only. |
| Settlement UI | settlement-view.js `people[].talk`; settlement-client.js `talkBlocked` and `speakButton` | Delmont slice #4: named people, a persistent acquaintance card and a journal entry (action-journal.js). |
| Lordship records | `w.fealty[vassal].lord` (fealty.js), `geography.places[].owner/governor`, `regions[].owner`, household contracts (employment.js), `fiefdoms[].lords` | Rank is `actor.rank` (0 to 3). Citizenship is `actor.realm`. |
| Hostility | `rebelAgainst`, `w.rebellions` coalitions, `civilEnemies` (rebellion.js), `w.treaties` war, rival bonds | |
| Unrest | `regions[].unrest`; `fealty.grievances` and `loyalty`; estate loyalty | |
| Safety | society-common.js `isMinor`; heir-privacy.js `hiddenHeirs` and `redactLineage`; safety.js (verified age bands for player-to-player text); voice-policy.js | Accounts register as `ageBand 'unknown'`, so `isMinor` would lock every player out. The conversation gate keeps the recorded-age rule and adds `provisionalAge`. |
| Privileged actions | employment.js `MIN_TRUST` 30; relationships.js friendship and introduction; intelligence.js recruit (≥ 50); dynastic, succession and alliances (≥ 45–60) | All left untouched. |
| Seeded randomness | variation.js `draw(secret, ...parts)` (sha256) | |

## 2. Increment 1: conversation access (A and B). Implemented.

There is one function, `conversationAccess(w, viewerId, otherId, {residence})`, in the new leaf module
`conversation-access.js`. It returns:

```
{allowed, tier: refused|guarded|conversation|official, code, reason, needed, relation, lordship[], trust,
 unrest:{region, level, high, relevant}, register, address, deference, privileged:{audience, employ, friendship,
 introduction, recruit, favour, secret, sensitive, petition, lawfulRequest}}
```

### Relation

The relation is always from the viewer's side. It is checked in this order:

1. **rebel:** `rebelAgainst`, a coalition against you, or `civilEnemies`.
2. **subject:** you are their rightful lord. That means one of:
   - an oath;
   - you hold the place they live, but only for citizens;
   - you rule their region, but only for citizens;
   - they serve in your household.
3. **liege:** the same test, reversed.
4. **fellow-noble or citizen:** the same `realm`.
5. **foreign-lord or foreign.**

Presence alone never creates a subject.

### Order of rules

1. Unavailable: the person is dead, is yourself, or is a concealed heir. A concealed heir gets the same generic answer as nobody, and the reply discloses nothing.
2. Minor: by recorded age or `provisionalAge`.
3. Players and Rowan: consent plus the existing trust gate of 25. Realm and rank never compel them.
4. Relevant hostility:
   - rebel, unless trust ≥ 60;
   - war between the realms, unless trust ≥ 60;
   - a rival, unless trust ≥ 25.
5. Relevant unrest:
   - your own vassal has at least 2 grievances and loyalty ≤ 30 (the rebellion.js thresholds);
   - regional unrest is ≥ 70 and you hold authority there (their lord, the ruler, the holder of a place in the region, or an estate lord).

   Unrest that you have no part in does not refuse. The reason says the person does not hold you to blame.
6. Subject: tier `official`, at any trust. Petitions and lawful requests open; confidences stay closed.
7. Liege, fellow noble or citizen: allowed at any trust. Below 25 the tier is `guarded`.
8. Foreigner: needs trust ≥ 25. Below 45 the tier is `guarded`.

### Privileged requests

Each privileged request keeps a trust gate. Rank never lowers it.

The values mirror the systems that act on them, and a test keeps them in step:

| Request | Trust needed |
|---|---|
| employ | 30 |
| friendship | 55 |
| introduction | 50 |
| recruit | 50 |
| audience | 45 |
| favour | 60 |
| secret | 70 |
| sensitive | 75 |

Two exceptions follow lordship rather than trust:
- An audience is open to a lord's own sworn people and to fellow nobles of the realm.
- Petitions and lawful requests are open only to the person's rightful lord.

### Where it plugs in

- **Server:** `tavernConversation` calls the gate and throws `reason` when the answer is no. The result carries `access {tier, code, reason, relation, address}`.
- **View:** settlement-view.js `people[].talk` carries the same decision, so the UI never re-derives it.
- **Client:** settlement-client.js `talkBlocked` shows the server's `reason`. The Speak button's title shows it too, and the conversation output opens with it.

`integration-ui.js` (lane #21) imports `settlement-client.js?v=43`. That version needs a bump for browsers to fetch the new client. Old clients keep working, because they only read `trust` and `needed`.

## 2b. Owner answers of 2026-12-20, folded in (increment 1b)

1. **Unrest, legitimacy and loyalty all affect access to a lord.** The thresholds are provisional.
   - **Unrest:** a refusal at ≥ 70 (`UNREST_REFUSE`), in lands you hold authority over.
   - **Loyalty:** the region's `loyalty` ≤ 25 (`LOYALTY_REFUSE`) refuses, with the code `loyalty`. Loyalty also shifts deference by ±10.
   - **Legitimacy:** this is the lordship record (oath, holding, crown or household). A renounced oath or a rebel coalition is the `rebel` relation, which has no lordship.
   - **Vassal grievances:** 2 or more grievances together with loyalty ≤ 30 still refuse (the rebellion.js thresholds).
   - `scripts/lord-access-sim.mjs` reports how often these thresholds refuse on seeded worlds. The results are in section 2c.
2. **Enemy parley depends on context.** The tested threshold is trust 60 (`HOSTILE_PARLEY`). The contexts are:
   - **A rebel against you:** below 60 they refuse (`rebel`). At 60 or above they parley in the guarded tier (`parley`). They bring no petitions, and privileged requests keep their own trust gates.
   - **Your realm and theirs are at war:** below 60 they refuse (`war`). At 60 or above they parley in the guarded tier. This applies to commoners and lords alike.
   - **Rebellion or war that is not about you:** no effect. A commoner can still talk to someone in rebellion against another lord.
3. **Rivals are no longer refused.** They talk in the guarded tier at any trust, and the reason names the rivalry. Trust still governs privileged requests. Foreign rivals still meet the foreigner trust gate first.
4. **Titles** are approved as they are.
5. **Concealed heirs** stay unreachable. Confirmed.

### 2c. Simulated refusal frequency

These figures come from `node scripts/lord-access-sim.mjs 180`. Three seeded worlds (600 actors on two secrets, and 2,000 actors) each ran for 180 ticked days. Every day, a hypothetical player ruler of each region asked 20 of that region's adult citizens to talk.

| Run | Checks | Refused | Unrest p50 / p90 / max | Loyalty p10 / min |
|---|---|---|---|---|
| 600 actors, secret A | 21,600 | 0 (0%) | 0 / 14 / 40 | 85 / 61 |
| 600 actors, secret B | 21,600 | 0 (0%) | 0 / 21 / 39 | 79 / 62 |
| 2,000 actors, secret A | 21,600 | 0 (0%) | 0 / 21 / 40 | 79 / 61 |

Undisturbed seeded worlds never reach unrest 70 or loyalty 25. Unrest peaks at 40 and loyalty bottoms out at 61. So the provisional thresholds never refuse in normal play. They act only in a real crisis: punitive taxes, famine, war or rebellion.

If the owner wants lord access to feel the strain sooner, the simulation suggests unrest around 40–45, or loyalty around 60. Those levels are at the edge of what seeded worlds reach. Nothing is changed until the owner decides.


## 3. Increment 2: compositional grammar (C). Implemented.

`dialogue-grammar.js` is a pure, authored, deterministic module. There is no runtime AI and no generated text.

- **Slots, in order:** greeting, memory, observation, work, local matters, news, closer.
  - Each slot has clauses. A clause is a sequence of PARTS, and each part is a list of interchangeable authored phrases.
  - Holes (`{address}`, `{realm}`, `{place}`, `{lord}`, `{profession}`, `{lastPlace}`) are filled only from the context. A missing value makes the clause ineligible.
- **Guards over real state** decide which clauses are eligible:
  - register and tier, from `conversationAccess`;
  - voice style (character-voice.js style, computed without writing to the actor) and personality;
  - active profession;
  - sworn lord, from `w.fealty`. A concealed heir is never named;
  - realm, place type and town;
  - the region's weather condition, season and `trade` and `harvest` effects;
  - the hour phase (npc-schedule.js `phaseOf`);
  - war between the speaker's realm and any other;
  - the regional unrest band;
  - bandits (`banditStrength` ≥ 30);
  - food shortage or plenty;
  - the opt-in life news (`shareLifeNews`, real events only);
  - meeting history (first meeting, days since you last spoke, the town of the last talk).
- **Context:** `social-memory.js` `dialogueContext(w, listener, speaker, …)` builds it, and `speak()` composes and remembers. `tavernConversation` uses it.
- **Road encounters:** `renderConversation` keeps its signature for `exploration.js` and now uses the same grammar.
- **Selection:** a sha256 seeded walk over every eligible fragment, keyed on (world seed, speaker, listener, day, meeting, slot). Optional slots are kept by a seeded coin; guarded people say less.
- **Suppression:** the line fingerprints (6-character hashes) a speaker SAID (last 64) and a listener HEARD (last 160) are kept on the actors as `dialogueMemory.said` and `dialogueMemory.heard`.
  - A fragment in either ring is skipped.
  - If an optional topic has nothing new, it is left out rather than repeated. Only the greeting may repeat.
- **Measurement:** `scripts/dialogue-variety.mjs [days] [pairs]`. Results are in section 3a.

### 3a. Measured (`node scripts/dialogue-variety.mjs 120 40`, seeded world of 600, real daily tick)

These figures come from the 2026-12-21 run on commit `dialogue-canon-22`, after the hour-of-day greetings were added.

| Measure | Value |
|---|---|
| Contexts measured (from 9 sampled days of a 120-day ticked world) | 51,840 (31,824 distinct after normalisation) |
| **Reachable distinct valid outputs, proven lower bound** (disjoint family of 8 contexts) | **672,060,207** |
| Distinct outputs per context: minimum / median / maximum | 163,170 / 19,797,960 / 202,434,960 |
| Distinct slot strings across contexts | greeting 1,357, memory 22, observation 698, work 184, local 44, closer 31 |
| Daily talks over 120 ticked days (40 pairs, 3,655 talks), suppression ON | exact whole-dialogue repeat within 30 days 0.05%; topic-line repeat within 30 days **0%** |
| The same run, suppression OFF | exact repeat 0.25%; topic-line repeat 57% |
| Composition time | 0.08 ms per dialogue (desktop Node, server-side); the phone only renders the lines |

The 30-day line suppression holds because a topic with nothing new to say is left out. In very long daily runs this makes talk shorter rather than repetitive.

Before the hour-of-day greetings, the same run measured a lower bound of 455,613,717 and an exact repeat rate of 8.9%. Those repeats were greeting-only dialogues.


### How the measurement counts

- **Contexts** come from the real world every 15 days. Each one combines:
  - a real speaker: adult, not concealed, with their real profession, oath and region state;
  - a viewer in a real relation (fellow citizen, lord of the speaker's home, trusted foreigner, fellow noble), allowed by `conversationAccess`;
  - an hour of the day;
  - a meeting history that every pair can reach.
- **Normalisation:** each context's slot strings are enumerated by the grammar itself, so only valid output is counted. Names, places, realms and numbers are then replaced by placeholders, so outputs that differ only by a name count once.
- **Within one context,** the number of distinct dialogues is the product of each slot's distinct strings (lines are separate).
- **Across contexts,** the figure reported is a proven LOWER BOUND: the sum over a greedily chosen family of contexts whose outputs are pairwise disjoint.
- **Repetition:** the same pairs talk every day while the world ticks. Two rates are reported:
  - the exact whole-dialogue repeat rate within 30 days;
  - the topic-line repeat rate within 30 days (greeting excluded).

  Each is reported with suppression on and off.
- **Performance:** composing happens on the server. The phone receives only the finished lines (well under 1.2 KB) and renders them.

## 4. Increment 3: reciprocal sharing and bonds (D). Proposed.

- **Choice-based intents** on the same route: `/tavern-conversation {other, intent, about?}`.
  - **Intents:** share-family, share-history, share-grief, share-achievement, ask-after, listen.
  - **Responses** to what they share: empathise, ask-more, change-subject, make-light.
  - **`about`** is an id of a REAL fact: a chronicle event, a family member or a journey. It is never text. Free text stays locked.
- **Bond dimensions,** kept where existing data allows:
  - trust: the existing three stores, via `adjustTrust`;
  - familiarity: `travelContacts.meetings`;
  - affection and respect: new numeric fields on the existing `relationships[other]` record. There is no parallel store, and old saves default to absent, which reads as neutral.
- **Gains:** they depend on context and personality. For example, a compassionate listener values grief shared with care. Gains have diminishing returns per (pair, fact) and per day. A fact already shared yields nothing, which is the novelty gate. Daily caps stop farming. Nothing grants intimacy, courtship or loyalty automatically.
- **Insensitive responses** cost affection and trust. An example is making light of grief.
- **Memory:** `relationships[other].remembered` is capped. NPCs open later conversations by recalling:
  - prior topics;
  - family milestones: a birth or a marriage seen in the chronicle since you last met;
  - shared experiences.
- **Privacy:** only actual, known, permitted facts.
  - `shareLifeNews` stays an opt-in.
  - `redactLineage` and `hiddenHeirs` are applied.
  - Minors are never named. A minor appears at most as "your child", and only between kin.
  - There is no adult–minor conversation at all.

## 5. Phases and reports

1. Architecture note and Increment 1, with tests (`tests/conversation-access.test.js`). Stop and report.
2. Increment 2: grammar, suppression and the measurement script. Report the measured distinct outputs and the repeat rate.
3. Increment 3: sharing, bonds and memory. Tests for positive, negative, farming and safety cases.
