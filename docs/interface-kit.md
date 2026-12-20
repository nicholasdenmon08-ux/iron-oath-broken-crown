# Interface kit (Phase II, workstream B)

Decision: plain DOM components in `ui-kit.js`, no framework. The client is a no-build set of static ES
modules; Preact or Lit would add a dependency and a second rendering model to a page built by `mobile.html`'s
own functions without removing work. The kit gives the consistency without that cost.

Components: `h()` element builder; `icon()` (original line icons); `chip()` resource indicators; `stateBox()`
loading, empty and error states with retry; `consequence()` previews (chips, notes, risks, reason when
unavailable); `choiceCards()` selectable options with reasons; `sheet()` one dialog at a time: a centred card on
desktop, a bottom sheet on phones; Escape, Close and the scrim dismiss it.

Used by: route previews before journeys and marches (`travel-ui.js`), the siege chooser that replaces four
siege buttons (`military-ui.js`, figures from `layers.js SIEGE_TACTICS`, the table the siege itself uses), and
the illustrated inventory (`wardrobe-ui.js`).

## Native dialog audit (2026-12-20)

The browser's `prompt()`, `confirm()` and `alert()` are no longer used anywhere in the client (65 calls in
`mobile.html`, one each in `integration-ui.js`, `journeys.js`, `settlement-client.js` and `nav-shell.js`).

| Replacement | Behaviour |
|---|---|
| `askConfirm(message, {title, confirmLabel, danger})` | Themed sheet; resolves `true`/`false`. Irreversible acts (war, rebellion, renouncing an oath, abdication, transfers, attacks, confiscation) are marked *This cannot easily be undone*. |
| `askValue(label, {initial, options})` | Themed sheet; resolves the string or `null` on cancel, exactly like `prompt()`. Questions about amounts get a number field. Questions ending in *ID* offer every named entity in the player's current state as type-ahead suggestions (name shown, id submitted), so nobody has to know identifiers. *A or B* questions get choice chips. |
| Recovery key | A themed sheet with the key in a read-only field and a Copy button (was `window.prompt`). |

In `mobile.html` the wrappers `uiPrompt`, `uiConfirm` and `uiAlert` lazily import `/ui-kit.js`; every handler
that asks is async, and `button()` already awaits handlers. The server still validates every value; the
free-text lock is unchanged (these fields carry identifiers, amounts and fixed choices).

Next step (not yet done): replace the remaining *ID* questions with purpose-built pickers (property, heir,
institution, agent) driven by the same eligibility rules the server enforces.
