# Cinematic artwork pipeline (Merlin ⇄ Iron Oath)

Cinematic art is the illustrated layer of the game, kept separate from interactive sprites and tiles
(`asset-manifest.js`, [merlin-pipeline.md](merlin-pipeline.md)). It never changes footprints, hit areas, positions
or any other gameplay. It has five categories:

| Category | Used for | Stable key |
|---|---|---|
| `portrait` | Named characters (by persistent actor id); unnamed crowd figures from a pool | `assignments.actors[actorId]` |
| `settlement` | Settlement illustrations | `assignments.places[placeId]` (with optional seasonal variants) |
| `dialogue-background` | Dialogue and scene backgrounds by venue | `assignments.venues["<placeId>:<venue>"]` |
| `landscape` | Seasonal landscapes | `assignments.landscapes[regionId]` (with seasonal variants) |
| `historical` | Chronicle, manuscript and history illustrations | `assignments.events["chronicle:<eventId>"]` |

Merlin remains the single art library. The game keeps no library of its own: it mirrors approved deliveries only.
Nothing Merlin holds is committed until a delegated reviewer approves it. The committed manifest starts empty.

## Flow

1. **Catalogue (Merlin, metadata only).** Run `python3 merlin_cinematic.py catalogue` in `~/Downloads/merlin-bridge`.
   It reads Merlin's existing classification and proposals, and opens no image. It writes
   `<MERLIN_GAME_ROOT>/cinematic/catalogue.json`: the candidates, a category proposed from the path, and the
   exclusion counts. The following are excluded, and when it is unsure it excludes:
   - personal photographs, screenshots, private documents and installers;
   - duplicates;
   - filmmaking media;
   - unrelated media;
   - anything with no Iron Oath relevance.
2. **Curate (Rowan or Merlin).** `curate SHA --category C --by Rowan` confirms the category and sets:
   - tags;
   - a stable assignment (`--actor`, `--place`, `--region` or `--event`);
   - subject flags (`--named`, `--minor`, `--concealed`).
3. **Provenance (Rowan or Merlin).** `provenance SHA --method M --author A --licence NAME [--commercial --rights-record TEXT] --by Rowan`.
   - AI art needs `--generator` and the exact `--prompt`.
   - `--commercial` is accepted only with `--rights-record`, which says where the right is stated. Rights are never
     inferred from a filename or from how an image looks.
4. **Delegated batch approval (Rowan or Merlin).** Run `batch-approve --by Rowan [--category C] [--reject SHA:reason]`
   first: this prints the plan only. Add `--confirm` to record it. One record approves many files. Files that are not
   ready (no category, no provenance or no commercial right) are listed and never approved. **Nicholas is not
   required.** He may approve, but he is not a gate.
5. **Deliver (Merlin).** `deliver` copies each approved, ready file from the library into `cinematic/files/<sha256>.<ext>`.
   It checks the checksum and refuses symlinks and files outside the library. Originals are never moved or modified.
   It then writes `cinematic/delivery.json`.
6. **Sync (game).** `node scripts/merlin-cinematic-sync.mjs pull` checks every item again (see the checks below), builds
   the derivatives and merges the item into `assets/cinematic/manifest.json`. Then commit and deploy as usual.
   - `--dry-run` reports without writing anything.
   - `--with-originals` also mirrors the original. By default it is not mirrored, which keeps the repository small;
     the original's sha256 is recorded either way.
   - `verify` rechecks every file against the manifest.
7. **Serve (server).** `cinematic-art.js` loads the manifest and verifies every file's hash at startup. It hashes each
   file again on every read, and serves only files listed in the manifest whose hash matches.

## Checks made by the game sync (in this order)

1. **Category.** It must be one of the five categories. Other categories are refused: personal photos, documents,
   installers, unrelated media, and anything else.
2. **Merlin library class.** The class must not be `private_excluded`, `duplicate`, `unrelated` or `filmmaking`.
3. **File location.** The file must be a plain relative path inside the delivery folder:
   - no `..`, no absolute path, no backslash and no NUL;
   - its real path must stay inside the folder;
   - symlinks are refused;
   - it must be a regular file of at most 64 MB.
4. **Checksum.** The sha256 must match.
5. **Format.** The content must be PNG, JPEG or WebP, judged by its **magic bytes**; the extension is ignored. Each
   side must be 64–16384 px.
6. **Provenance.** It must record a method (`human`, `ai-generated`, `cc0-pack` or `procedural`) and an author or a
   source. AI art must also record its generator and prompt.
7. **Licence.** It must have a name and `commercialUse === true`, exactly.
8. **Approval.** The art must be approved by `Nicholas`, `Rowan` or `Merlin`, with a date. This can come from the
   item's own record or from a batch record.
   - A per-item rejection in a batch wins over the batch's approval.
   - A batch from anyone else, or without an id and date, is ignored, and the sync reports this.
9. **Tags.** The tags must be valid for the category. Dialogue backgrounds need a `venue`; historical art needs an
   `eventType`.
10. **Decisions and assignments.** Earlier decisions and stable assignments must be kept:
    - Rejected or revoked art stays rejected.
    - A key that already has an assignment is never moved by a delivery.
    - A portrait already owned by one named character can never be given to another.
    - Pool portraits can never be assigned to a named character.
    - Re-delivering identical art changes nothing.

## Manifest schema (`assets/cinematic/manifest.json`, `schema: "iron-oath-cinematic/1"`)

```json
{"schema": "iron-oath-cinematic/1",
 "entries": [{
   "id": "cine:settlement:<first 16 hex of sha256>", "category": "settlement", "title": "…",
   "sha256": "<original>", "format": "png", "dimensions": {"width": 2048, "height": 1152},
   "tags": {"kingdom": "Ashford", "placeType": "city", "terrain": "river", "season": "winter"},
   "subject": {"named": true, "minor": false, "concealed": false},
   "provenance": {"method": "ai-generated", "author": "Rowan", "generator": "…", "prompt": "…", "deliveredBy": "Merlin Studios", "merlinAssetId": "…"},
   "licence": {"name": "…", "commercialUse": true},
   "approval": {"status": "approved", "by": "Rowan", "date": "2026-12-19", "batch": "batch-2026-12-19-…"},
   "derivatives": [{"file": "derived/<sha256>-320.jpg", "width": 320, "height": 180, "sha256": "…", "bytes": 21000}],
   "original": {"file": "originals/<sha256>.png"},
   "placeholder": "#7a6a55", "syncedAt": "2026-12-19"}],
 "assignments": {"actors": {}, "places": {}, "venues": {}, "landscapes": {}, "events": {}}}
```

An assignment value is either an entry id, or an object of seasonal variants (`{"default": id, "winter": id}`).
`validateCinematicManifest` enforces these rules:
- ids are derived from the content hash;
- there are no duplicate hashes;
- each category has its tag vocabulary;
- authorized approvers;
- commercial rights for approved art;
- file-name patterns (no traversal is possible);
- every assignment points at an entry of the right category;
- **one portrait per named character**.

Tag vocabularies are in `cinematic-assign.js`:
- `KINGDOMS`;
- `SEASONS`;
- `TERRAINS`;
- `PLACE_TYPES`;
- `VENUES` (tavern, great-hall, throne-room, chapel, market, camp, road, harbour, library, scriptorium, forge, manor,
  cottage, council, dungeon, field, garden, ship);
- `EVENT_TYPES`: birth, death, coming-of-age and marriage (the current chronicle types), plus battle, siege,
  coronation, succession, founding, treaty, rebellion, plague, famine, pilgrimage, manuscript, discovery and chronicle.

## Assignment rules (`cinematic-assign.js`, shared by the server and the browser)

- **An explicit assignment always wins.** Assignments are persistent and never moved by a sync.
- **Named characters get a portrait only by explicit assignment.** Without one, the game keeps its unique procedural
  portrait. `crowdPortrait(seed)` serves unnamed figures only. It uses only `tags.pool: true` portraits that no actor
  owns.
- **Fallbacks are deterministic.** They use rendezvous hashing on a stable key, such as the place id, the venue key,
  region and season, or the event. The same key always gets the same picture. New art moves only the keys it wins:
  in the test, adding one image moved under half of 400 places.
- **Fallback tiers:**
  - **Settlement:** kingdom+type+season → kingdom+type → kingdom+terrain+season → kingdom+terrain → kingdom+season →
    kingdom → type → terrain.
  - **Dialogue:** venue+kingdom+time → venue+kingdom → venue+time → venue.
  - **Landscape:** kingdom+terrain+season → kingdom+season → terrain+season → season → kingdom → any.
  - **Historical:** type+kingdom → type → generic `chronicle`.
- **Seasons:** art without a season suits every season. Art for one season is never shown in another.

## Derivatives and lazy loading

- **Derivatives (offline, free, local).** macOS `/usr/bin/sips` makes JPEG derivatives 320, 768 and 1600 px wide.
  - It never upscales; a small original gets one derivative at its own width.
  - It works on a private temporary copy, never on the original.
  - EXIF, XMP, IPTC and comment segments are stripped, so no camera or location metadata is published.
  - Each derivative's sha256 and size are recorded.
  - The placeholder colour is the 1×1 average colour.
  - Nothing is installed and nothing is downloaded. `sips` can read WebP but cannot write it, so the output is JPEG.
- **Browser (`cinematic-ui.js`).**
  - `cinematicImage` gives native `loading="lazy"`, `decoding="async"`, `srcset`/`sizes`, intrinsic `width`/`height`
    (so the layout does not shift) and the placeholder colour.
  - `cinematicBackground` gives the placeholder at once. An `IntersectionObserver` (200 px margin) then loads the
    smallest derivative that covers the element at the device pixel ratio.
  - `loadCinematic()` fetches the public catalogue once (revalidated with an ETag) and exposes the same assignment
    rules.
  - `portraitImage(actorId, token)` uses the authenticated endpoint.
- **Caching.** File URLs contain the content hash, so public files are sent with
  `Cache-Control: public, max-age=31536000, immutable`.

## Privacy

- A portrait is resolved **by actor id only through a visibility predicate**. `portraitFor` with no predicate returns
  `null`, so it fails closed.
- The server's default predicate is `defaultCanSee(world, viewer)`:
  - It refuses heirs concealed by `heir-privacy.js`. Only the heir's parent, guardian and the heir can see them.
  - It refuses minors (under 18, or with a provisional age). Only the child and the child's parents can see them.
  - Everyone else is visible.
- A refusal returns the same 404 as "no portrait", so it cannot be used to probe.
- Actor-assigned portraits and art flagged `minor` or `concealed` are never in the public catalogue.
- Their files are served only with a short-lived HMAC capability (one hour). The authenticated portrait endpoint issues
  it. The key is random for each server process; it is never stored or committed.
- Public art (settlements, scenes, landscapes, history, crowd pool) carries no personal data.

## Server wiring (not yet wired)

`createCinematicLibrary()` returns `{route, problems, …}`. `route(req, res, ctx?)` returns `true` when it handled the
request. It handles GET and HEAD only; anything else gets 405. It is wired in two places in `server.js`:

1. **Before authentication**, after the rate limiter. This handles the public catalogue, files and the two browser
   modules:
   `if(cinematicLibrary.route(req,res))return;`
2. **Inside the authenticated section**, where `w` and `id` exist. This handles portraits by actor id:
   `if(cinematicLibrary.route(req,res,{world:w,viewer:id}))return;`
   Without a `ctx`, the first call deliberately leaves `/cinematic/portrait/*` alone.

Two more lines are needed: the import, and the creation of the library once at startup.
```js
import {createCinematicLibrary} from './cinematic-art.js';
const cinematicLibrary=createCinematicLibrary();if(cinematicLibrary.problems.length)console.warn('cinematic art:',cinematicLibrary.problems.slice(0,10).join('; '));
```
You can optionally add `cinematic\/` to the static-asset rate-limit pattern, so that pages with many images use the
static allowance.

## How Rowan and Merlin operate it

1. In the Merlin bridge, run `python3 merlin_cinematic.py catalogue`, then read `cinematic/catalogue.json`. Items
   with `proposedCategory: null` need a category from a reviewer.
2. For each item you want, run:
   - `curate <sha> --category settlement --tag kingdom=Ashford --tag placeType=city --tag season=winter --place <placeId> --by Rowan`;
   - `provenance <sha> --method ai-generated --author Rowan --generator "ChatGPT image generation" --prompt "<exact prompt>" --licence "<terms>" [--commercial --rights-record "<where the right is stated>"] --by Rowan`.
3. Look at the images first, for example on the contact sheets. Then run
   `batch-approve --by Rowan --category settlement --reject <sha>:<reason>`, check the plan, and run it again with
   `--confirm`.
4. Run `deliver`, then in the game repository run `node scripts/merlin-cinematic-sync.mjs pull`, followed by `verify`.
   Run `npm test`, then commit.

Claude and other agents never approve, and never set `--commercial` unless the source record states the right. Any
reviewer other than Nicholas, Rowan or Merlin is refused.

## Tests

- `tests/cinematic-pipeline.test.js` covers: checksum, provenance, rights, reviewers, categories, library class,
  traversal, absolute paths, symlinks, magic bytes and size; batch approval with rejections and unauthorized batches;
  stable assignments and uniqueness; preserved decisions; deterministic and stable fallbacks; the privacy predicate;
  route behaviour, including capability, tampering and 404s; sips derivatives with originals untouched; JPEG metadata
  stripping; and the client helper.
- `python3 merlin_cinematic.py selftest` runs a synthetic end-to-end check of the Merlin lane.
