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

## 3. Increment 2: compositional grammar (C). Proposed.

`dialogue-grammar.js` will replace the body of `renderConversation` and keep its signature, so road encounters benefit too.

- **Slots:** an utterance is a sequence of slots: opener, address, observation, work or trade, topic, memory callback, and closer.
- **Clause banks:** each slot has an authored bank of clauses. Every clause has:
  - an id;
  - guards over real state: register and tier, personality bands, profession, rank gap, kinship, allegiance, trust band, unrest band, place type, weather and season, hour phase, war or peace, recent ACTUAL events (chronicle, region and settlement records, this person's own travel journal), and individual memories (`a.conversations`, `travelContacts`);
  - a template with typed holes. Holes are filled only from state (names via `displayName`, places, professions, event types and days).

  A clause whose guard fails, or whose hole has no real value, cannot be chosen. That is how the grammar invents nothing.
- **Selection:** `draw(seed, speaker, listener, day, turn, slot)` gives a weighted pick among the eligible clauses. The seed is server-side.
- **Suppression:**
  - Per speaker, a ring of the last 48 clause ids they said.
  - Per listener, a ring of the last 96 utterance fingerprints they heard (stored compactly on `travelContacts` and the actor; no new top-level store).
  - Suppressed clauses are skipped while an alternative exists.
- **Voice:** `character-voice.js` style (measured, warm, reserved, formal, direct) and personality pick the sub-bank, so one person keeps one voice.
- **Measurement:** `scripts/dialogue-variety.mjs`.
  - **Distinct outputs:** walk REACHABLE contexts. These are real (speaker, listener, day, weather, place) tuples taken from seeded worlds advanced by the real tick, not the Cartesian product of all fields. For each context, enumerate every eligible clause combination. Add a 64-bit hash of each rendered string to a Set. Report how many distinct, valid strings there are.
  - **Repetition:** run a long simulation (365 or more days, many pairs, daily talks). Report the exact-utterance repeat rate within a 30-day window per pair, and the clause-repeat rate.
  - **Coherence:** tests assert:
    - every hole is filled;
    - no clause contradicts state (no war line in peace, no weather line indoors with the wrong weather, no named minor or concealed heir);
    - all text is authored.
  - **Performance:** report the time to render 10,000 utterances, as a budget check for phones.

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
