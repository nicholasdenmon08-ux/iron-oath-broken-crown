# Castle Delmont showcase: production delivery path (Round 155, Gravity)

Status: built and tested locally, **not deployed, not pushed**. Default OFF. Nothing here exposes assets publicly.

## What a player sees (once Clive wires the button)
An allowlisted, signed-in player presses a contextual "Explore Castle" action. `showcase-3d-entry.js` fetches the showcase page and its scripts **with the Bearer header**, runs them in a same-origin iframe, and the scene loads every model through `/preview/delmont-3d/asset/<group>/<file>`. "Return to the map" removes the iframe; game state is never written by the scene.

## Server pieces (all in `preview-3d-gate.js`, behind the existing flag + allowlist; 404 for everyone else)
- `GET /preview/delmont-3d/showcase.html`, `/delmont-showcase.js` (plus the two small modules the gate already served)
- `GET /preview/delmont-3d/showcase-models` (the 6 System G6 civilians, from the manifest)
- `GET /preview/delmont-3d/asset/<group>/<file>`: only keys listed in `dev/slice/release-assets.json`; file must exist under `<PREVIEW_3D_ASSET_DIR>/showcase/`, match the listed size and sha256, or it is a 404. Responses are `private, max-age=600` with the sha256 as ETag.
- Optional `PREVIEW_3D_RELEASE_MANIFEST` (absolute path) swaps the manifest, used by tests.
- `server.js`: one line adds `/showcase-3d-entry.js` to the client module list.

## Putting the assets on the private volume (Claude owns transfer; Merlin prepares files)
Assets are not in git (53 files, 89 MB). The manifest lists name, size, sha256, licence and an approval record for each.
```
# on the machine that has the Merlin library:
node scripts/showcase-release-assets.mjs --manifest            # regenerates dev/slice/release-assets.json (commit it)
node scripts/showcase-release-assets.mjs --stage /tmp/vol      # copies to /tmp/vol/showcase/<group>/<file>, sha256-checked
# transfer /tmp/vol/showcase to the production volume as <PREVIEW_3D_ASSET_DIR>/showcase, then on the server host:
node scripts/showcase-release-assets.mjs --verify <PREVIEW_3D_ASSET_DIR>
```
Server env (all four required): `IRON_OATH_PREVIEW_3D=1`, `PREVIEW_3D_ACTORS` or `PREVIEW_3D_ACCOUNTS` (named players), `PREVIEW_3D_ASSET_DIR=<absolute volume path>`.

## Hook for Clive (integration-ui.js; I did not edit it)
Inside the settlement screen, only when presence says the player is at the castle and `ctx.s.preview3d` is true:
```js
const m = await import('./showcase-3d-entry.js?v=1');
active3d = await m.mountShowcase3d(stage, {token: localStorage.getItem('io.token'), onClose: () => render(placeId, {prefer2d: true})});
```
`showcase-3d-entry.js` contains no three.js import (the scene code in `dev/slice/` loads three from the pinned vendor route), so the `three-vendor` guard is unchanged. Elsewhere: label and enabled state from authoritative presence/travel (#8007669756), not from this module.

## Rights record
Every manifest row carries the licence and this approval line: Nicholas's confirmation of artistic and third-party approval relayed by Rowan (mailbox #14, comment 8008452611), recorded against this exact manifest, not re-verified per file. Open item on the two Hyper3D-derived files (`bench/delmont_knight_realistic.glb`, `bench/delmont_horse_realistic.glb`): the row says "per Nicholas confirmation, not independently verified". The MegaKit pack is "UNAPPROVED dev candidate" in the library index; Nicholas's confirmation covers it.

## Known limits
Desktop Apple M1 Metal: 44-52 FPS in the headless harness (screenshot capture included). No physical phone test. Pilot-10 and the benchmark assets are first loads of 40 MB+; the mount shows a loading label while it streams. The scene is fixtures + the signed-in player's wardrobe/catalogue reads only; NPC schedules and presence are not yet bound to `travelScene()`.
