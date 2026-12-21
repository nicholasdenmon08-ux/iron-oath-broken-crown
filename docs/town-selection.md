# Town selection, entry and continuity (lane 34d, provisional)

Code: `town-selection.js` (pure rules), wired in `settlement-client.js`, `iso-town.js` and `mobile.html`. Tests: `tests/town-selection.test.js`. Rollback: `adc9d09`.

Presentation and wiring of states that already exist. No new interaction and no new world data. Unchanged:
- geography, footprints, doors, hit shapes, the walk graph and collision;
- tower, patrol and route IDs;
- what can be entered and by whom (the server still refuses an interior to anyone not present).

## What changes

| Need | Change |
|---|---|
| The selected building reads at phone scale | A dark halo under the gold outline, a light fill, and a door marker of constant screen size at the building's door. |
| The way in is reachable on a phone | A compact bar over the bottom of the town: name, role and the panel's own "Go into …" button (the same action), plus Close. Desktop keeps the panel. |
| Stable camera | Desktop never moves the camera on a tap. A phone pans only when the building is outside the safe area (clear of the edges and the bar), and a repeat selection does not move it again. Stepping back out keeps the remembered camera. |
| Entrance continuity | Stepping out of a building or venue puts you at its door and selects it again (no camera pan). |
| Keyboard | Return near a building selects it and focuses its action; Return again goes in. Visible focus ring. |
| Touch targets | Every town panel, list, header and bar button is at least 44 by 44 px. |
| Town hall versus inn | The panel names the building's role ("Town hall · civic seat of …", "Inn · meals, beds and company"). The hall and keep carry the settlement lord's arms (`heraldryOf`: the place's lord, else the region's ruler), in the panel and as a small shield beside their map labels. The inn never does. |
| One entry rule | `entryFor` decides every "Go into …": a tappable, labelled building of an enterable kind, when present, not inside, and with no road encounter pending. |

## Limits

- Gates are not selectable objects, so a "selected gate" would need a new interaction. Gate legibility at phone scale is unchanged by this lane.
- The arms come with the settlement view (public, like the lord's name already in it).
