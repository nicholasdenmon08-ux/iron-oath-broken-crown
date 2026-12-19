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

**Not yet done:** journey times, trade and military logistics do not use the network yet. The `edges` list carries
length, class and crossings so travel can use it, but that changes balance and needs its own tests.
