# Navigation shell and the road and waterway network (v0.40 milestone)

## Navigation shell (`nav-shell.js`)

One route registry and one navigation state, shared by desktop and mobile. Gameplay pages are still built by
`mobile.html` as `<section data-page>` panels. The shell decides which one is shown and provides the frame around it.

- **Five destinations:**
  - **World:** atlas, settlements and local places.
  - **Character:** profile, family, relationships, gear, skills and faith.
  - **Domain:** estates, economy, government, diplomacy and influence.
  - **Military:** armies, campaigns and fleets.
  - **Journal:** decisions, missions, letters and chronicles.

  Every existing page appears in `ROUTES` with a stable id (`military/armies`), a parent destination, a group and a
  player-facing label. `tests/nav-shell.test.js` fails if a page in `mobile.html` has no home.
- **Desktop:** a fixed status bar (place, day, season, gold, food, soldiers, active march or camp, pending-decision bell,
  account menu) and a left rail with a search box and the five destinations; the active destination expands into its grouped sections.
- **Mobile:** a compact status bar, a section bar (Back, a section picker that opens a bottom sheet, and the active duty) and a five-item bottom bar.
- **Routes:** `#/<destination>/<section>` is pushed to history, so browser Back works and links can deep-link.
  The last page is remembered per destination and across visits. Scroll position is kept per page, and across the
  full re-render that follows every action.
- **Account menu:** character profile, switch character, account settings, sound & music (the original controls,
  moved), save and exit, log out. The server saves after every action, so "Save and exit" confirms the session and signs out.
- **Pending decisions:** counted only from real offers and requests in `/state`. Each one links to the page where it is answered.
- **Authorization:** the shell never performs gameplay actions; every action still goes through the existing controls and server checks.

## Roads and waterways (`atlas-network.js`, `atlas-network-layers.js`, `GET /atlas/network`)

**Waterways** keep the canonical river courses (`buildRivers`) and add the following:
- width that grows downstream and with each tributary;
- meanders that are larger on flat lowland and never wander into the sea;
- deltas with marsh where large rivers reach the sea;
- lakes where a river ends in a basin, kept clear of settlements;
- floodplains, banks, reeds, a reflection and a slow animated current.

**Roads** are least-cost routes over the elevation field. Sea is impassable; steep slopes and high ground are
expensive; rivers are crossed where a bridge, ford or ferry is placed. Later routes reuse earlier ones, so roads
merge into trunks. The classes are:
- **Highways:** a spanning tree over all 96 cities plus direct links between neighbouring capitals.
- **Roads:** to fiefdom seats, castles and religious sites.
- **Tracks:** from each village to its own manor.
- **Trails:** in the mountains.

Surfaces follow climate and altitude:
- sand and sandstone flags in Yamamah;
- snow-covered paths in Northreach;
- cobbles on the Ashford and Westmark highways;
- causeways in Dunmere;
- gravel or packed earth elsewhere.

Rendering is layered: verge, worn edge, surface, paving texture, wheel ruts and the crown of the great roads,
with milestones, bridges, fords, ferries and mountain passes. Detail appears progressively with zoom.

The network is deterministic and built only from canonical settlement positions; it does not change places, ids,
ownership or saves. All 2,832 settlements are connected; one island joins by a sea route.
`tests/atlas-network.test.js` covers connectivity, roads staying on land, endpoints at canonical coordinates,
crossings, regional materials, downstream widening, lakes and determinism.

## Functional transport (Phase II)

`travel-network.js` plans every journey over the same road graph the atlas draws (built once per process,
about 0.45 s; a route takes about 0.1 ms). It is used by:

- **Personal journeys** (`exploration.js personalTravel`): time, food and ferry tolls come from the route; the
  route is stored on the journey. Eligibility is unchanged (own kingdom or a neighbouring one). Refusals now say
  why (`travelBlock`). A pending road encounter no longer blocks setting out (this was the intermittent
  "explore independently" refusal: 65 % of arrivals create an encounter, which used to block the next trip).
- **Army marches** (`strategy.js march`, `marchPlan`): from the camp or the commander's place to the
  destination kingdom's seat at 0.8 of a rider's pace; one ration per three soldiers per day; tolls to the
  treasury; the route is stored on the march and the atlas draws the army on it.
- **Merchant caravans** (`enterprise.js planMerchantRoutes`): profit is net of tolls and days on the road;
  worlds without a road route (test fixtures) keep the old three-day rule.
- **Settlement travel estimates** and **route previews** (`GET /travel/preview?to=&mode=foot|army`) and the
  player's own routes (`GET /travel/routes`).

Time model: highway 80, road 62, track 46, trail 26, sea 100 map units a day; a quarter slower above 1,500 m;
divided by the region's live weather factor. Fords cost 0.1 day and a full day when swollen (spring, rain,
storm); ferries 0.25 day and a toll (2 gold on foot, 6 for a caravan, 1 per 10 soldiers); passes over 1,500 m
add a day in winter or snow (two on trails over 2,200 m).

Balance (`node scripts/travel-balance.mjs`, isolated, clear weather): two places in one kingdom median 2 days
(p90 5); neighbouring capitals median 4 (p90 5); armies median 5 (p90 6). Winter snow roughly 1.5–2x. The old
fixed rule was 1 day inside a kingdom, 3 to a neighbour, 2 for an army.

Privacy: previews name bandit and weather risks only for kingdoms the player observes; seasonal crossings,
passes, tolls and declared wars are public.

Not yet: the logistics shipment network (`logistics.js`) and fleets (`maritime.js`) still use their own timing.

## Cinematic atlas pass (lane #31, PROVISIONAL)

Display-only changes over the same canonical geography, coordinates and server state. Art approval belongs to
Merlin and Rowan, final acceptance to Nicholas.

- **Relief and weather** (`groundPixels` in `atlas-client.js`): the season/weather codes from `atlas-season.js` are
  drawn 3x finer than their 300 x 200 grid (2x on phones), with class edges blended between cells and warped by
  smooth noise. Snow caps are shaded by the luminance of the painted terrain under them (its baked hillshade), so
  they lie white on lit slopes and blue-grey in shadow and reach down the ridges, instead of a flat white block.
  Live weather goes on its own `weatherVeil` layer: rain/storm hatching, a fog veil and falling snow, blurred over a
  few cells at region edges and faded at close zoom (the 3D scenes carry weather there). It follows the Weather
  toggle. Live weather is still sent only for observed regions; the veil draws only what the server sent.
- **Kingdom names:** a realm label covered by a control or another name moves below, above or beside its
  heartland (`REALM_LABEL_SIDES`), and walks clear of a control that covers the whole heartland (`realmShifts`),
  instead of disappearing; on phones the continent labels are compact. All six show on desktop and phone.
- **Forests and fields** (`atlas-paint.js`, paint v4): lobed crowns of varied size that close into canopy in the
  heart of a wood, with a dark understorey; fields are long ploughed strips inside irregular hedged furlongs.
  Raster key `raster.png?v=7`, tile key `v=4`.
- **Settlements by scale** (`glyphShapes`, `GLYPH_TIERS`, `GLYPH_STYLE`): every type has a far and a near drawing,
  swapped at a zoom relative to the continent-fit zoom: hamlet dot to village cluster, estate mark to hall, chapel
  mark to church, walled town to city with spires, lone keep to castle. Roof colour and form, wall colour and
  defences follow the building tradition of the kingdom the place stands in (`regional-styles.js`: flat roofs in
  Yamamah, steep dark roofs in Northreach, palisades in Valewood and Dunmere), never the owner or their ancestry.
  Approved landmark sprites still take precedence (chosen with `case`: `['image', ['get', 'sprite']]` on a feature
  without a sprite is an evaluation error, which had hidden every non-sprite settlement on desktop). Glyphs are
  drawn after the first frame, in idle slices.
- **Water:** rivers already widen with discharge; lakes gain a pale shallow band inside the shore.
- **Captures:** `node scripts/atlas-cinematic-shots.mjs --only looks [--regional yes]` (through `scripts/heavy.sh`)
  reports the visible kingdom names, ground and glyph timings and the settlement symbols drawn per view.

### Lane #31 follow-up: realm tint, phone names, Yamamah glyphs (PROVISIONAL)

Rowan approved this reversible visual follow-up (mailbox 7905164347). It is display only: territory grid, province borders, fog, routes, atlasSight and nameable are unchanged. Art approval remains with Merlin, Rowan and Nicholas.

- **Realm tint** (`tintPixels`). The first frame still shows the cell image. In idle bands, it is then replaced by a tint drawn 4× (phone) or 6× (desktop) finer. Each pixel blends the four nearest cells, so realm edges become a soft ramp centred on the same edges the border lines follow. The tint stops at the painted coast (`terrainLight.sea`) instead of the 2-league staircase. `__ioAtlasTint` reports `{ms, totalMs, size, coast}`.
- **Names** (`namePriority`, `keyCapitals`).
  - The selected place, the capital nearest you and the capital nearest the middle of the view are always placed first, clear only of the controls.
  - All other names follow by priority and collision, avoiding the key names, kingdom names, movers and glyphs.
  - On a phone continent view, names are 11 px with a heavier ink edge, and glyph keep-outs and padding are wider. No type of place is hidden outright.
- **Yamamah glyphs.** Parapets, crenels and doorways use Yamamah's own timber colour (`regional-styles.js`). Every glyph has a dark outer edge under the parchment halo.
- **Honeycomb.** The capture batch showed that the honeycomb at kingdom and local zoom is the painted furlong hedgerows (`atlas-paint.js`, a closed dark Voronoi net), not the realm tint. In paint v5:
  - only about half of the furlongs are hedged; the rest meet at a pale balk;
  - hedges are broken and uneven along their length, and lighter.

  The cache keys are now `raster.png?v=8` and `raster-tile ?v=5`. This was checked offline with `paintExtent` at detail-tile resolution, not yet in a browser.
- **Coast staircase: resolved.** The verification batch's `--diag` shots narrowed the staircase to `terrainDetail`. It came from the binary land/sea test at detail-tile resolution, seen overzoomed or far off in a tilted view. Hiding the season ground, the hillshade/snowline, the tint or the coast lines did not remove it. The fix (`atlas-tiles.js`, TILE_VERSION 2, `raster-tile ?v=6`) anti-aliases shore pixels with four sub-samples; inland pixels are unchanged.
- **Names on a slow phone.** After a jump, the placed symbols can still belong to the previous view. `applyZoomBand` now retries every 500 ms, up to 8 times, and does one more check when the map goes idle.
- **Names at local zoom.** At local zoom a place is named even where glyph collision dropped its glyph (`nameNeedsGlyph`). On a phone, local zoom uses desktop padding. The chief place in view nearest you, and the one nearest the middle of the view, are always named first. Your own marker and any oversized party marker now keep names clear of them.
