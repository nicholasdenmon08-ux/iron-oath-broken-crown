# Lane #51: atlas-first follow-through (audit)

Base: `rowan-chat-development` @ f06a1c5 (RC #39). Line numbers are f06a1c5 unless marked "now".

## Audit (what existed, what was already covered)

| Item | Finding | Status |
|---|---|---|
| Place card | It is the shared ui-kit sheet (`ui-kit.js:136-165`), not a map overlay. Desktop: centred modal 460/560 px, `max-height:min(78vh,640px)` (`ui-kit.js:138`). Phone: full-width bottom sheet, `max-height:82vh` (`ui-kit.js:165`). | **Changed** (scoped CSS in `inspect-ui.js`) |
| Fixed footer | `.ioSheetFoot` (`ui-kit.js:144`) is outside the scrolling `.ioSheetBody`, so every action button stays fixed. On a phone the buttons stacked one per row, up to ~326 px tall, so the card covered ~82% of the screen (measured: map visible 4%). | **Changed**: phone 2-column compact footer, card capped at 56vh; desktop smaller buttons |
| Route detail below the fold | "Getting there" is the last section (`inspect-ui.js:45`). Measured top at ~1096 px (viewport 900 / 844) on both viewports. | **Changed**: new status strip first in the card (`inspect-ui.js` `statusStrip`, now) |
| Map share of the viewport | Map host is 89% of 1440x900 and 86% of 390x844 with no card (measured). With the card open at f06a1c5 the map is 62% (desktop) / 4% (phone) visible. | **Changed** (see `report.json`) |
| Existing authorized route preview | `travel-ui.js:20,48` dispatches `io:route-preview` with the server-authorised geometry after `confirmTravel`; `atlas-client.js:1557-1569` draws it (dashed gold) and the active journey (solid). Server estimate is `settlement-view.js:251` `travelEstimate`; refusal reason is `reason`. | **Already covered, reused as is** |
| Public notables / activity | `inspect-view.js:55` returns `figures` (public, max 6, `settlement-view.js:234-236`); `atlas-live.js:304-328` returns `people` (already sight-filtered). Both were shown only deep in the card ("Notable people"). Approved place art already shown (`placeArt`, `inspect-ui.js:79`). | **Surfaced** in the strip; no new data, no new sprites or assets |
| `tactical-ui` import | `tactical-ui.js:6,186` imported `./game-engine.js` with no key, while `settlement-client.js:7` uses `?v=10`. That makes two module instances of the engine. | **Fixed** (`?v=10`) |
| Black canvas | Cause not reproduced here; the #39 stage watchdog and wake-on-`loop.running` (f06a1c5) stand. No change. | Not touched |
| Raster tile-fetch errors | See below. | No fix needed |

## What changed
- `inspect-ui.js`: `statusStrip` first in the place card: `-> Name  N days · F food · toll · road`, or `Not on foot · <reason>`, or `You are here`; second line `Here now: ...` (live public people at the place) or `Known here: ...` (public figures), capped at 3 with `+N more`, one line with ellipsis.
- `atlas-client.js`: pure `routeStatus` and `hereLine` (testable in Node); `openInspector` passes `statusOf`; phone `focusPlace` shifts the flown-to place above the sheet.
- Layout CSS is scoped with `:has(.ioInspect)`, so other ui-kit sheets are unchanged. No server, world, coordinate or rule change; no flag needed.
- `tactical-ui.js`: game-engine version key.

## Raster tile-fetch errors
No HTTP error on any `/atlas/raster*` request in the capture on either build (0 responses >= 400, 60-140 OK). The "errors" are Chrome `net::ERR_ABORTED (canceled)` on `/atlas/raster-dem/z/x/y.png` when MapLibre drops out-of-view tiles during fly/zoom. They are cancellations, not failures; no console error is logged for them. Nothing to fix. Counts for before and after are in `report.json`.

## Tests
`tests/atlas-51.test.js`: route status text and refusal reason, here-line cap, destination to travel to real arrival (`explorationTick`, journey never deleted) with `viewer.present`, `place.id` and the atlas own-marker place all equal to the destination, re-selection shows the new place, layout contract. Browser regressions (resize, deep link, visibility, no stale marker, above-the-fold) are in `scripts/atlas51-shots.mjs` and recorded in the capture report.
