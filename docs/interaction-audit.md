# Interaction audit — mailbox task #5 (P1 interaction recovery)

Branch `interaction-recovery-5`, based on `cb35669` (the build being deployed on 2026-12-20). Everything was measured in an
isolated local world: a temporary world file, the QA clock, no billing and no network services. Nothing touched production.

## How it was measured

* `scripts/interaction-audit.mjs` drives headless Chrome through the real UI and does three things:
  * **Inventory:** every visible control on every reachable page, plus the navigation shell. Each control is classified as:
    * has a handler (its own or delegated);
    * native (summary, link or submit);
    * disabled with a reason;
    * disabled silently;
    * missing handler;
    * covered by another element.
  * **Probe:** presses up to 3 safe controls per page and records what the player sees:
    * feedback (a toast or message);
    * a dialog;
    * a route change;
    * rejected (a refusal is shown);
    * silent-refresh (the page re-rendered with no message);
    * no-effect;
    * exception.
  * **First-player loop:** 11 steps, each asserting server state rather than clicks: destination → journey preview → set out → arrive (QA clock) → enter → speak to a named resident → walk into the tavern → buy a meal (gold and journal change, with a visible message) → step out → market purchase → Back.
* `scripts/conversation-check.mjs` reproduces the live "Listen" bug. It travels until a named person stops the player, presses Listen, and then asserts:
  * same page, same hash and one view throughout;
  * the speaker's name and what they said;
  * the next choices and an explicit way back;
  * the server resolved and journaled the encounter;
  * the conversation survives a full game refresh;
  * Back returns to the same settlement.
* `scripts/music-continuity.mjs` checks that the soundtrack's `<audio>` stays the **same object**, with `currentTime` increasing, across:
  * refreshes and taps;
  * page changes;
  * an action;
  * entering and leaving a tavern;
  * a burst of simultaneous refresh and poll calls.

  It also checks that mute does not force playback and that unmute resumes the same element. A deliberate track change must crossfade to exactly one playing track.
* Viewports: desktop 1440×900 and phone 390×844 (touch emulation). Heavy runs went through `scripts/heavy.sh`.

## Counts

Desktop (phone in brackets where it differs):

| | before (cb35669) | after |
|---|---|---|
| Controls inventoried | 289 (311) | 290 (285) |
| Missing handler | 0 | 0 |
| Disabled with no reason | 1 | 1 → fixed after the run (609c92b, title added) |
| Disabled with a reason and unlock route | 0 | 4 |
| Controls pressed by the probe | 69 | 69 |
| → visible feedback | **0** | **23** |
| → re-rendered silently (player sees "nothing happened") | **25** | **1** |
| → refused after the press (reason shown) | 28 | 29 (in this run 6 said "choose a person first" before sending; a113b39 narrowed the guard to the 4 actions on a chosen person) |
| → dialog / route | 10 / 0 | 10 / 0 |
| → no observable effect | 3 | 3 (wardrobe pose previews: they change the canvas only) |
| First-player loop | **6/11** desktop, 9/11 phone | **11/11** desktop; phone see below |

The overlay check in these runs over-counted ("covered": 176 before, 180 after). A routine refresh had detached elements after they were listed, so they reported as covered by the top bar at y=0. The audit now ignores detached elements. Real overlays in the after run: 2 on desktop and 1 on phone (listed under Remaining).

**Totals: 359 controls and steps audited** (290 inventory + 69 probe on desktop; the phone pass repeated both).

* **Failures found: 66.** That is 25 silent re-renders, 28 refused after the press, 3 with no observable effect, 1 disabled silently, 5 loop failures, the live "Listen" reroute, the music cut-outs, an internal id shown as a button label (guild vote), and no Back on desktop.
* **Fixed: 42.** That is 24 silent re-renders, 4 refusals turned into disabled-with-reason, 4 person-choice refusals caught before sending, 5 loop failures, 1 silently disabled control, plus "Listen", music, the guild-vote id and desktop Back.
* **Remaining: 24.** That is 20 refusals after the press, 1 silent action and 3 canvas-only pose previews, listed below with owner and priority, together with content and overlay findings.

## What changed

1. **The "Listen" reroute (top priority).** This covers both the road encounter's "Listen to …" and "Stop and listen".
   * **Before:** pressing it returned nothing. The handler then re-rendered the whole game page and the encounter box vanished. Nothing the person said was ever shown.
   * **Now:** `resolveEncounter` returns the speaker's id, name, kind and place, and their dialogue in the same voice as street conversations (`renderConversation`). `/road-encounter` replies with it.
   * The settlement scene keeps a conversation card with:
     * the speaker's portrait, shown prominently beside their name;
     * the place you arrived at, taken from the server's encounter record rather than whichever settlement is on screen;
     * what they said;
     * real next steps only: *Keep talking* (the person's panel, with speak, friendship, gift and teaching) when they are here. When they have moved on, it says so and offers *Trade at the market →* and *People you have met →*;
     * *Farewell — back to …*.
   * The card survives scene re-reads and full renders. The header says a traveller has stopped you instead of "0 people here".
   * The portrait comes from the approved person → portrait contract (`cinematic-ui.portraitImage`) when one is assigned. Otherwise it falls back to the roster's procedural face for the same id and age. Names always come from the server.
2. **One action wrapper** (`ioAct` in mobile.html), used by every `button()` in mobile.html and integration-ui (several hundred controls):
   * the button is disabled and `aria-busy` while pending, so there is no double submission;
   * success shows a toast with the server's own journal entry, plus the change in gold, provisions, soldiers or day;
   * refusals show as error toasts;
   * nothing is shown when nothing was sent (a cancelled dialog).
   * Settlement action messages also go to the toast, so they outlive the re-render.
   * Setting out shows the destination and arrival day.
3. **Navigation.**
   * Desktop now has the Back control and a breadcrumb (`World › Settlements › Current settlement`).
   * The breadcrumb also names where the character actually stands, e.g. "Your character is at Windmerecross Estate, Ashford", or shows the current journey or march.
4. **Unavailable actions are disabled with the rule and how to unlock it.**
   * **Buy property:** each kind you cannot afford is marked with how much more gold it needs.
   * **Appoint officer, peace and alliance:** disabled for players who hold no realm, mirroring `intrigue.js`.
   * **Person pickers:** actions on "the chosen ruler/patron" or "them" ask for a choice before anything is sent.
   * **Account menu:** the current or a deceased character says why it cannot be chosen.
5. **Soundtrack cut-outs.**
   * **Cause:** every tap and every game refresh called `playMusic()`. While a track was still starting (its `play()` promise pending), the next call saw it as paused and started a *different* track. The first track's fade loop then paused both, and an interrupted `play()` surfaced as "Music unavailable".
   * **Now:** one single-flight controller. It keeps the playing element (same object and position) while its track suits the moment. A blocked or interrupted element is resumed rather than replaced. Mood changes crossfade once, and failed loads skip to another track. Mute and volume are still honoured, and playback is never forced.

## Files and cache versions

* `mobile.html`: action wrapper, toasts, single-flight soundtrack, setting-out toast, guild vote label. Import bumps: `integration-ui.js?v=0.40.60` (was 0.40.57) and `nav-shell.js?v=5` (was 4).
* `nav-shell.js` (v5): desktop Back and breadcrumb, location context, account menu reasons.
* `integration-ui.js` (0.40.60): property affordability, `gate()` / `gateKnownRules()`, person-picker guard, `whereAmI()`. Import bump: `settlement-client.js?v=41` (was 40).
* `settlement-client.js` (v41, #4's file; minimal changes): the encounter Listen handler, `conversationCard()`, the header's traveller note, and `flash()` mirrored to the toast. #4 should keep these when merging.
* `exploration.js` + `server.js` (one word: `reply=`): `/road-encounter` returns the conversation.
* Tests: `tests/road-encounter-dialogue.test.js` (3). Scripts: `scripts/lib/browser-harness.mjs`, `scripts/interaction-audit.mjs`, `scripts/conversation-check.mjs`, `scripts/music-continuity.mjs`.

## Verified results (final code, isolated world)

| Check | before (cb35669) | after |
|---|---|---|
| First-player loop, desktop | 6/11 | 10/11 (step 6, see Remaining #0) |
| First-player loop, phone | 9/11 | 11/11 |
| Conversation (Listen), desktop | 5/9: nothing said, the box vanished, no way back, gone after refresh | 9/9 |
| Conversation (Listen), phone | — | 9/9 |
| Music continuity, desktop | 10/12 | 12/12 |
| Music continuity, phone | — | 12/12 |
| `npm test` (Node 26) | 653 | 656 pass, 0 fail, 0 skipped |

* **"Listen" in the base build:** in the isolated world the page did *not* change hash or section. What the player saw was:
  * the whole page re-rendered;
  * the encounter box vanished;
  * nothing the person said was ever shown (the server returned nothing), and there was no way back.

  That matches the report of being "taken to another screen". The live reroute itself was not reproduced here.
* **Music in the base build:** reproduced in part.
  * The first tap and the refresh that followed created **5** `Audio` elements: rival starts, each pausing the last. The fixed build creates 1.
  * Unmute started a *different* track from 0:00. The fixed build resumes the same element at the same position.
  * In steady play the base build kept one element through refreshes in headless Chrome, so the live cut-outs are most likely from these start and resume races, plus `AbortError` and `NotAllowedError` paths that showed "Music unavailable".
* **Phone OS specifics (not testable headless):**
  * iOS Safari pauses media when the page goes to the background or the screen locks. The next tap resumes the same element at the same position: the controller calls `play()` on the paused element rather than starting a new one.
  * Low Power Mode and silent-switch behaviour must be checked on a device.

## Remaining (owner, priority)

| # | Control / flow | Class | Owner | Priority |
|---|---|---|---|---|
| 0 | Desktop: "Approach and speak" with a resident in the street. The reply appears, then the person panel is cleared by the full game refresh that `ctx.onChanged()` triggers (panel heading null, reply gone). This is the known desktop-only failure; phone passes. | stale state (re-render drops the selection) | #4 (settlement-client panel) with #5 | P1 |
| 1 | Refused after the press: Beliefs (change cooldown), Sacred studies (school unavailable ×3), Fleet and ports (fleet unavailable ×3), Independent fleets (ships or funds), Claims ×3, Recruit levy (no turns left today), Chronicle schedule study/training, Family link requests ×2, Propose marriage, Establish workshop, Redistribute seized estate, Garrison station/withdraw | API rejection; should be disabled with the rule up front | #5 (integration-ui `gateKnownRules`; each rule must be read from its engine file) | P2 |
| 2 | "Host dinner/banquet/festival", "Property ID", "Business ID", "Apparent sender NPC ID" ask the player to type internal ids | misleading affordance (no free-text added; these are existing prompts) | #5 (replace with pickers like `idPickers`) | P2 |
| 3 | Daily life "Travel to selected place" is overlapped by an article or paragraph when scrolled far down (desktop and phone) | click overlay | #5 / #4 (Daily life panel next to the town stage) | P2 |
| 4 | Generic NPC names ("Ashford inhabitant 45") | content | #4 (server naming, 1f6505a) | P1 (with #4) |
| 5 | "Invoke unicorn healing" sends nothing and shows nothing | missing effect | #5 | P3 |
| 6 | Wardrobe pose buttons (idle, walk, run…) change only the canvas; no pressed state | affordance | wardrobe-ui owner | P3 |
| 7 | Desktop account dropdown overlaps the new breadcrumb bar at y≈73 (overlay detector) | possible overlay; to verify by eye | #5 | P3 |
| 8 | Market "Buy" (first option) bought a non-food good: food unchanged, gold −3. Correct, but the default good is not obvious | clarity | #5 | P3 |

## Evidence

Captures are in `docs/screenshots/interaction-5/`:

* `before-{desktop,phone}-loop-*.png` and `after-{desktop,phone}-loop-*.png`: the first-player loop at each step.
* `before-desktop-conv-*.png` and `after-{desktop,phone}-conv-*.png`: the road encounter, and Listen.

Reports (JSON) are written by each script to its `--out` directory.
