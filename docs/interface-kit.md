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
