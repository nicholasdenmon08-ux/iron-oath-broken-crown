# ArtFrame: universal artwork holder (lane #37)

`art-frame.js` is the one component for showing approved art anywhere in the game: portraits and conversations,
castles, cities, villages and taverns, encounters, historical events, weapons, equipment and heirlooms, and religious
sites and landmarks. It is served at `/art-frame.js`, with the cinematic modules. It is plain DOM, has no CSS file,
and builds no `<img>` of its own outside the frame.

| Kind (aliases) | Aspect | Fit | Default focal |
|---|---|---|---|
| `portrait` (face) | 4:5 | cover | 50% 22% |
| `conversation` | 1:1 | cover | 50% 20% |
| `avatar` (list thumbnails) | 1:1 | cover | 50% 20% |
| `settlement` (castle, fortress, city, town, village) | 16:9 | cover | centre |
| `banner` (arrival) | 21:9 | cover | centre |
| `venue` (tavern, hall, chapel, interior) | 16:9 | cover | centre |
| `encounter` (battle) | 16:9 | cover | 50% 45% |
| `historical` (event, history) | 3:2 | cover | centre |
| `item` (weapon, equipment, armour, heirloom) | 1:1 | **contain** | centre |
| `landmark` (religious-site, shrine, monument) | 16:9 | cover | centre |

## How it behaves

- **Images.** Each image is responsive: `srcset` comes from the existing derivatives, and `sizes` is set per kind. Images load lazily (`eager` is opt-in) and decode asynchronously. The placeholder colour shows until the image arrives. Alt text is the place or person name.
- **Focal point.** An entry can carry an optional `focal: {x, y}` (both 0–1) in the cinematic manifest. The manifest validator checks it, and `publicEntry` carries it to the client. ArtFrame uses it as `object-position`, so crops keep the subject. A caller can override it.
- **Sizing.**
  - `size` fixes the width in pixels (thumbnails).
  - `maxHeight` keeps the *whole* picture at the kind's aspect: the frame narrows and centres instead of cropping more.
  - `height` makes a fixed-height strip (the old town header).
- **Caption.** The caption carries the provenance or scope note. A dev preview is always stamped `UNAPPROVED PREVIEW`.
- **Fallback.** The fallback is the caller's own procedural drawing (an SVG string, a node, or a function). Without a fallback, ArtFrame returns `null` and shows no frame. A broken file also falls back.
- **Approval.** ArtFrame never looks art up and never substitutes other art. An entry that says it is not approved is refused. Scoped art reaches it only through an explicit binding.
- **Portrait privacy.** `portraitArt()` and `mountPortrait()` use only the server-gated `/cinematic/portrait/:id` endpoint and fail closed. A 404 (a minor, a provisional age, a hidden or unknown person) or any error keeps the procedural face.

## Callers migrated

These callers now use ArtFrame, in `settlement-client.js`:

- the town header (settlement, a fixed strip as before);
- the venue backdrop (venue);
- the Castle Delmont arrival panel (`banner`, the whole picture, scope caption as before);
- the people list (`avatar`, one cached request per person);
- the conversation card (`conversation`).

`cinematic-ui.js` (`cinematicImage`, `portraitImage`) is unchanged, and `atlas-client.js` still uses it.

**Adoption by lane #36 (atlas cards).** Lane #36 does not need to change anything else. The card should call:

```js
const AF = await import('/art-frame.js?v=1');
card.append(AF.artFrame(art.settlement(place), {kind: 'settlement', alt: place.name, maxHeight: '160px'}) ?? '');
```

## Dark gatehouse preview (UNAPPROVED, dev only)

- **Rejection.** Rowan rejected the bound pale studio render `cine:settlement:804055f56a5af2d5` **for shipping**. It stays bound (`assignments.arrivals`) only until Rowan or Merlin accepts a replacement. Do not ship it.
- **Derivative.** The presentation derivative is in `Merlin Studios/Inbox/derivatives/gate3-v3-1-dark-presentation/`, with `PROVENANCE.json`, `UNAPPROVED.txt` and `SHA256SUMS`:
  - The light studio backdrop is replaced with a neutral dusk gradient and a vignette; no new subject matter is added.
  - The canvas is 21:9, with the entire gatehouse and arch in frame.
  - The focal point is on the arch (0.402, 0.71).
  - Copies are 640, 1024 and 1680 px wide.
  - Its source, the weathered-dark derivative, is itself unapproved.
- **Preview record.** The record `dev/art-preview/previews.json` binds the files by sha256. The record is not in the manifest.
- **Seeing it.** Run a local server with `IRON_OATH_DEV_ART_PREVIEW=1 ART_PREVIEW_DIR=<abs path to Inbox/derivatives>` and a `NODE_ENV` other than production. Open `/?artPreview=gate3-dark`, then go to Castle Delmont. The real arrival panel shows the dark version, captioned `UNAPPROVED PREVIEW`.
- **The 404 rule.** Every `/dev/art-preview/` path answers 404 unless all of these hold:
  - the switch is on;
  - `NODE_ENV` is not production;
  - no `RAILWAY_*` variable is set;
  - the directory is absolute;
  - the file bytes match the record's sha256.

  `tests/art-frame.test.js` tests this, including against a real server.
- **Accepting it.** If Rowan or Merlin accepts it, the derivative goes through the normal Merlin sync, with its approval record, into `assets/cinematic`, carrying `focal`. Then rebind `assignments.arrivals[region-5-p0-c0-f0-fort]` and retire the preview record.

Capture: `node scripts/art37-shots.mjs` (one isolated run, desktop and phone, sanitized contact sheet).
