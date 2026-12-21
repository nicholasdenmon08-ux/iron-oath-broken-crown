# Functional UX audit — lane #21 (P0)

Branch `ux-p0-21`, built on the integration branch `atlas-interactive-v0.40`. The baseline is `1da1e4a`, the build being deployed tonight; merges of `fd836d8` and `e58b355` followed.

Nicholas played the live alpha and reported two problems:

* Many actions are text-only, and the navigation overhaul isn't apparent.
* Submenus lead nowhere or don't say what happened.

Every measurement here ran in an isolated local world: a temporary world file, the QA clock, no billing and no network services. Production was never touched.

This builds on interaction audit #5 (`docs/interaction-audit.md`) and does not repeat it. #5 added the `ioAct` wrapper, toasts, Back and the breadcrumb. #21 found that those toasts appeared *somewhere else* and often said only "X — done.". It also found that whole pages were still bare words acting on typed ids.

## How it was measured

Four layers were checked for every control. The table lists the tool for each layer and where its results are.

| Layer | Tool | Result |
|---|---|---|
| Backend route exists | `scripts/ux21-route-probe.mjs`: every `api('/…')` call in the 16 client files, posted to a local server | **100 paths, 0 dead routes** |
| Authorization | Same probe, without a session | Every mutation refuses anonymous requests (401). The one route that answers is `/founding-characters`, which is public by design for the join page. |
| Accessible UI with a visible result | `scripts/functional-ux-audit.mjs` (headless Chrome, GPU). It presses every safe visible control on the 23 pages of the six core areas, watches the network and the screen, and classifies each control. | Tables below |
| Deployed | Not probed. The live alpha is production, so it was out of bounds. `1da1e4a` is the deploy candidate, and its numbers are the "before" column. | — |

The audit uses these classes:

* **works:** a visible result after the server answered, or a dialog or page change that needed no answer.
* **dead:** nothing was sent and nothing changed.
* **silent:** the server accepted the action and nothing was shown.
* **fake:** success was claimed with nothing sent.
* **swallowed:** the server refused, or the page threw, and nothing was shown.
* **unavailable:** the control was enabled, was pressed, and was then refused. It should have been disabled with the rule.
* **deadend:** the control opened something with no Back or Close.

The audit also tracks:

* **works (generic):** the only result shown was "X — done.".
* **bare text buttons:** a control that is just a word, with no card or context around it.

Repeated controls of one shape, such as "<place> · Travel" or "Map marker", are sampled twice. Up to 15 controls are pressed per page. Controls that end the session or cannot be undone (sign out, war, surrender, abdicate and similar) are never pressed.

## Counts — before (`1da1e4a`, desktop 1440×900)

| area | works | dead | silent | fake | swallowed | unavailable | deadend | disabled with reason | not pressed | of which generic "— done." | bare text buttons |
|---|---|---|---|---|---|---|---|---|---|---|---|
| travel | 9 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 1 |
| settlement | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 2 |
| household | 18 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | 8 | 3 | 18 |
| market | 16 | 0 | 0 | 0 | 1 | 16 | 0 | 0 | 5 | 1 | 32 |
| social | 10 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 2 | 1 | 11 |
| military | 13 | 0 | 0 | 0 | 0 | 8 | 0 | 1 | 7 | 0 | 28 |
| **total** | **81** | **1** | **0** | **0** | **1** | **41** | **0** | **1** | **37** | **5** | **92** |

On the phone (390×844) the counts are identical, except that travel has 10 works and 0 dead: the atlas Find toggle does something there. Every page has Back on both viewports; #5 delivered that.

Most "works" in the base build were a **toast in the corner**, away from the control. The result was gone after 7 seconds and gone after the page re-rendered. Dialogs (atlas sheets, travel, siege) closed on success and showed nothing. Atlas actions said "X — done." whatever the server did. #5's own probe counted those toasts as feedback, so this is a stricter bar.

### Failures found in the base build

| area | control(s) | class | what the player saw | status |
|---|---|---|---|---|
| travel | Atlas "Find a settlement or realm" (desktop) | dead | Nothing: the search box is already open on desktop | open, owner #7 (atlas toggle) |
| travel | Daily life → directory "Travel to selected place" | unsafe | Set out at once with no route preview: days, food and tolls unseen | **fixed**: opens the same route preview as every other journey |
| travel | Atlas and travel dialogs: Set out, Give the order, Begin siege, atlas actions | generic / silent | The sheet closed; "X — done." or nothing | **fixed**: the result is shown in place (below) |
| settlement | While travelling: "Visited today", "— you are here", "1 named person here now, 1 living here", "Turn back and stay here", three dropdowns, the scene of the town you left | misleading context | Contradictory location | **fixed**: explicit travelling card (below) |
| settlement | A tavern patron who is present: "Travel here to meet X in person" | misleading | Told to travel to someone beside you | **fixed** |
| settlement | Halt the march and make camp (settlement, Overview, atlas inspector) | swallowed | An encamp refusal was dropped by `.catch(()=>{})` | **fixed**: the reason is shown |
| market | Market Buy / Sell | text form | A good drop-down, a number box and bare "Buy"/"Sell"; the price was unknown until after the press; a refusal said only "trade unavailable" | **fixed**: goods cards (below) |
| market | Establish workshop | swallowed | Two id prompts; cancelling still sent the request, which returned 400 | **fixed**: cancel sends nothing; the id prompt is a picker |
| market | join <profession> ×12 | unavailable | "career limit" after the press | **fixed**: disabled with "You already follow 3 professions…" |
| market | Request apprenticeship, Offer employment, Found | unavailable | Refused with a reason | open (P2): need person pickers; reasons already shown |
| market | Eat from stock | unavailable | "consumption unavailable" | open (P2) |
| household | Request sibling/parent/child link with **yourself** ×3 | unavailable | "invalid family link" | **fixed**: one row per relative, never yourself, with how ties are recorded |
| household | Service: Accept/Decline offer, Leave service | unavailable | "request unavailable", "no patron" | **fixed**: disabled with the rule |
| household | Service: join/study/donate/pilgrimage/craft/rite at the chosen institution | unavailable | Refused with reasons | open (P2): an institution picker with each institution's rules |
| household | Save standing orders, Name delegate, Declare vacation | generic | "X — done." | **fixed**: the server's journal entry or "The world accepted it. Your gold, provisions, soldiers and holdings are unchanged." |
| social | Propose marriage (Dynastic marriage and a person's panel) | unavailable | "Marriage unavailable…" | **fixed**: disabled until you allow courtship (players start with it off); only the courtship switch that does something is shown |
| social | Host a gathering ×2 | unavailable | "Invalid gathering…" (needs chosen guests) | partly: the id prompt is now a multi-select of people; gating per guest is open (P2) |
| military | Campaigns: garrison, withdraw, equipment, ship, surrender, ransom, release, as bare words (relabelled to "Ship soldiers by sea" and "Surrender the chosen place", which describe the wrong actions), typed ids, and `{"honors":…}` raw JSON | text-only, misleading, unavailable | Refused with "garrison unavailable" and similar | **fixed**: War chest card: forge equipment / build ships with the cost and gating; Station soldiers only at fortresses you hold; Withdraw per garrison; Ransom/Release per captive; Surrender only with a hostile force present, behind a confirmation |
| military | Fleet and ports: Sail / Blockade / Lift ×3 | unavailable | "commander unavailable" / "fleet unavailable" | **fixed** when you have no ships: disabled with where to build them. "Commander busy" while travelling is open (P2) |
| military | Military: `{"levy":5}` army line | raw data | JSON | **fixed**: "Your army: 5 levy (5 soldiers)." |
| all | Activity turns: train, craft, repair, ritual, recruit, attack, field battle | unavailable after the 3rd | "No activity turns remaining today" | **fixed**: each page shows "Activity turns today: N of 3 left"; when they are spent, those actions are disabled until the next day |
| all | Any record printed as raw JSON (court reports, service) | raw data | `{…}` | **fixed**: said in words |
| all | "Property ID", "Business ID", "Heir ID", "Recipient ID", "Guest character IDs"… (40 text prompts) | typed internal ids | A text box with a data list of ids | **fixed** for every prompt whose kind is known (`journeys.idChoices`): pick from cards; "nothing to choose" is said up front. Conspiracy and agent ids are still typed (no safe list exists). |

## What changed (shared, so one change covers many controls)

1. **`action-outcome.js` (new) and `ioAct` in mobile.html.** This one wrapper covers several hundred controls.
   * **Pending:** the control is disabled, has `aria-busy` and a spinner. It is marked before anything is awaited, so a double press sends one request (verified: 1 POST).
   * **Success:** the result appears *beside the control that was pressed*, with `role=status`. It shows:
     * the server's own words (its reply, or the action-journal entry it wrote);
     * the state it changed, as chips: gold, provisions, soldiers, renown, day, region, holdings, pack, journey, march or camp. These are read from a fresh `/state` after the action, never assumed.
   * **When nothing visible changed:** it says exactly that, instead of "done".
   * **Failure:** "X — not done", the server's reason (with #5's refusal explanation), *Try again* and dismiss, with `role=alert`.
   * **Survives re-renders:** the result is re-attached after every full render, to the same control, else to the card or heading it was under. It is remembered per page for 5 minutes, so it is still there when the player comes back. A toast appears only when the result's place is off screen.
2. **Dialogs (`ui-kit.js` sheet actions).** Single submission, with a pending spinner. Only the latest reason is shown, inside the dialog. When the dialog closes, `ioTrackEnd` reports the server's result on the page the player is on; when it stays open, the result goes inside it. This covers the travel and march previews, the siege chooser, atlas inspector actions and the atlas place sheets. The atlas's own "X — done." toasts are suppressed when the host reports (two guarded lines in `atlas-client.js`).
3. **Picking instead of typing:** `uiPrompt` for any "… ID" uses `askValue({choices})` cards (one, or several for "IDs").
4. **Market as goods cards (`market-ui.js`, new).** Each good shows:
   * what the market holds and what you carry;
   * the real unit and lot price, from `market-price.js`, the server's one price list;
   * lot sizes 1/5/10/25;
   * Buy/Sell buttons that say "Buy 5 for 23 gold", disabled with the server's own rule: stock, pack, purse, or the treasury when you sell.

   A test sweeps lots against `world.js trade()` to prove the mirrored rule agrees with the server. The caravan controls became a labelled "Send a caravan" card.
5. **Rule-mirrored gating in `integration-ui.js`.** The server still decides every action. Each mirror is pinned by a test that reads the engine file:
   * daily turns;
   * the profession limit;
   * service;
   * courtship;
   * fleets;
   * war chest costs;
   * garrisons.
6. **Settlement while travelling (`settlement-client.js`, surgical).** Current settlement while on the road is a single *Travelling to <destination>* card. It shows:
   * the day count and a progress bar ("Day N of M on the road · arrives on day D · K days to go");
   * Turn back from the journey;
   * Follow the journey on the atlas.

   It never says "Visited today" or "you are here". The town's scene, panel and list are hidden.

   The destination name comes from `/state` (`army.journey.destinationName`). The journey's `route.from/to/via` are road-network node ids and are never shown. #23 will expose clean journey fields, and the card already prefers `j.destinationName` and `j.originName` when they appear.

   Other changes to the settlement view:
   * From afar, the walkable scene is shown only on request ("Look at X from afar").
   * The kingdom / kind / place choosers fold into one "Browse other settlements" line.
   * The counts are "N notable people here now, M notable residents, about P people in <region>". These are named simulated people (`settlement-view.js` people, `resident`/`present`) and `region.population`. No per-settlement population exists on the server, so none is implied.

## Verified results

* `npm test` on `4804a28`: **746 pass, 0 fail** (`ℹ tests 746 / pass 746 / fail 0`).
* Functional journeys, `scripts/ux21-journey.mjs` (GPU, isolated world): **8/8 desktop and 8/8 phone**. The journeys check:
  * The market shows cards with real prices, and Sell is disabled with "You carry no food to sell."
  * Buy shows pending; a double press sends 1 POST; the result sits beside the same button; gold falls by the stated amount and the food carried rises by 1.
  * The result is still there after leaving the page and coming back.
  * Recruiting an impossible number gives the server's reason in place, with Try again and dismiss; gold and soldiers are unchanged.
  * Dismissing a result removes it for good.
  * A journey from its preview dialog sends 1 order for a double press. The dialog closes, and the result names "On the road to X · arrives on day N".
  * While travelling, Current settlement shows the journey card, with no "you are here", no status, the scene hidden and the browse line folded.
  * All 43 pages have Back, and dialogs have Close.
* New node tests: `tests/functional-ux-21.test.js` (18). They cover:
  * the outcome contract;
  * the wiring in the shell and the dialogs;
  * the HTTP round trip: accepted → real result, refused → reason with no state change, anonymous → 401;
  * no client calls a missing route;
  * the market rule equals the server's `trade()`;
  * each mirrored rule pinned to its engine;
  * readable JSON;
  * the travelling state.

## Screenshots

* **Before:** `docs/screenshots/ux-21/before/1440-*.png` and `390-*.png`, every core page of `1da1e4a`.
* **After:** `docs/screenshots/ux-21/after-{desktop,phone}-0N-*.png`, taken at each journey step: market cards, a buy result in place, a refusal in place, a journey result, and the travelling state.

## Remaining (P2 unless stated)

* Person and institution pickers with up-front rules for: Service (institution actions), apprenticeship and employment offers, and guests for gatherings.
* "Commander unavailable" (travelling or busy) on fleet orders. "Eat from stock" needs stock.
* Text-heavy building buttons in the settlement list (#4's renderer). Professions as cards (19 "join X" words). Military "March to X …" as destination cards.
* Atlas Find toggle on desktop does nothing (#7).
* #5's remaining items owned elsewhere: generic NPC names (#4), wardrobe pose affordance, and #0 conversation persistence. #4 and #22 now own the conversation view; #21 left conversation access alone.

## Increment 2: the journey and the owner's live-recording feedback

### Journey (#23 `journeyView`)

The travelling card now reads the server's journey view model:

* destination and kingdom;
* where you came from, the heading, the towns on the way and the nearest place;
* "Day N of M · arrives on day D (about hh:mm)", with a progress bar.

It also offers the server's actions:

* **Take the shorter road** (reroute);
* **Stop at the next place**;
* **Turn back** or **Stay at …**.

Each offer uses the server's own words. When an offer is unavailable, its button is disabled and the reason is shown. Results stay on the card. A one-time "A shorter road now exists — Reroute (saves N days)" notice appears on the card and on the atlas page, but only when the server offers a reroute that saves at least one day. Dismissing it is remembered per journey.

"On the road you can…" lists `journeyView.activities`. Available ones open the page where they are done. Unavailable ones are disabled and show the server's `why`.

The location line (nav-shell) names the journey. The settlement picker now uses `journeyView.near` instead of the place you set out from.

### Owner feedback (Nicholas's recording), checked against the deployed build `fb23f7e`

Before and after screenshots: `docs/screenshots/ux-21/feedback/{before,after}-desktop-*.png`.

| # | Report | Verified on fb23f7e | Fix |
|---|---|---|---|
| 1 | A settlement activity said "the world accepted it" while nothing changed | Yes: the outcome only compared gold, provisions, soldiers, renown, holdings and pack. A mentorship request, a drill (skill) or a repair (item condition) showed the generic line. | Outcomes now report the changes in: skills trained, item condition, health, morale, piety and prestige, and requests now awaiting someone's answer ("Request sent to X: to teach you Artisan. It waits for their answer."). When truly nothing changed, it says so plainly. |
| 2 | Family: generic "Create descendant", "invitation", "join" | Yes: bare buttons and a comma list of names | "Your characters" tiles (age, playing now, Play as), with **Add a child to your line…** (dynasty.js: adult parent, 5 characters at most). "Your house" tiles, with **Invite a family member** (one-time code, 24 h) and **Join a family member's house…** (life.js: only while your house has no other member). Each is gated with its rule. |
| 3 | Animal formations offered "Investigate local conspiracies (15 gold)" | Yes: the button was drawn into the formations panel by mistake. It calls `/succession investigate`, which needs you to rule the region you stand in, have 15 gold and not have searched today. | Moved to **Sovereign decisions** as "Search <region> for plots against you (15 gold)", gated with the succession rule. |
| 4 | Realm cards: unrest, loyalty and fortification "unknown" everywhere | Partly: canonical fog of war (visibility.js shows live values only for the region you stand in and the regions you hold). Your own region was correct; the others printed "undefined", which was then rewritten to "unknown". | A seen region shows its values ("seen with your own eyes"). A distant holding shows the stewards' last report with its day and age (lane #19 `reportedDay`), or "No report yet". Elsewhere: "No recent report. You neither hold X nor stand in it…". |
| 5 | Family chronicles: empty, with generic text | Yes | A dated timeline of births, deaths, marriages and comings of age (chronicles.js), newest first. When empty, it says what will appear and for whom. |
| 6 | Close map zoom looks sparse | — | #7's visual lane; not touched. |

### Rowan's acceptance journey

`scripts/ux21-acceptance.mjs` runs on desktop and phone in an isolated world:

1. A nearby destination is chosen by the server's preview.
2. Set out from the dialog: one order, and the result's arrival day equals the canonical `journeyView.arrivalDay`.
3. The travelling card matches the server, and Reroute is disabled with its reason on a fresh journey.
4. **Fixture:** the isolated server is stopped and the same journey is stored on a longer road, as journeys planned on the old network were, then the server is restarted. The journey is then rerouted, with pending, one order, and the result kept on the card with the new canonical arrival.
5. Buy provisions on the road; the result persists.
6. Arrival on the canonical day, standing in the settlement.
7. Speak with a named person (or the traveller who stops you).

Screenshots, with timestamp and commit in the file name, are kept outside the repository for Rowan's bundle.
