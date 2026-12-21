# Travel pacing and the road network

Owner: lane #23 (travel routing and pacing). Code: `travel-network.js` (time model), `atlas-network.js`
(roads), `exploration.js` (personal journeys). Measured by `scripts/travel-pacing.mjs` and
`scripts/road-audit.mjs`; pinned by `tests/travel-pacing.test.js` and `tests/road-hierarchy.test.js`.

## Approved canon (Nicholas, 2026-12-20)

| Journey | Target | Foot median (days) | Mounted | Caravan | Army |
|---|---|---|---|---|---|
| Nearby village | hours | 0.35 (about 8 h) | 0.32 | 0.37 | 0.38 |
| Neighbouring town | half a day | 0.34 | 0.31 | 0.35 | 0.36 |
| Nearby castle | half to one day | 0.51 | 0.43 | 0.56 | 0.58 |
| Ordinary journey within one's realm | 1–2 days | 1.81 | 1.29 | 2.06 | 2.17 |
| Neighbouring kingdom (capital to capital) | 2–4 days | 3.48 | 2.36 | 4.19 | 4.48 |
| Across the continent | 7–14 days | 7.13 | 4.56 | 8.46 | 9.01 |
| Mountain ascent (to a place above 1,500 m) | about a full day | 0.74 | 0.59 | 0.81 | 0.84 |

Clear summer weather, fixture world `seedWorld(600)`. Medians are modelled time on the road; arrival is at
the next world-day boundary (one world day per real hour), and a journey due in the first quarter of a day
arrives at that dawn.

## Time model

- Foot speed in map units per day: highway 50, road 45, track 34, trail 18, sea crossing 80.
- Ground above 1,500 m slows a leg by a quarter. Live regional weather divides speed (weather.travel).
- A quarter day of setting out per journey. After three days on the road, one rest day for every three more.
- Pace: riding 1.5× (a living horse or camel of your own; the default when you have one), caravans 0.85×,
  armies 0.8×. Elite mounts (2×) belong to #17 and need its design note first.
- Fords cost a little time and a day when swollen (spring, rain, storm); ferries cost time and a toll; high
  passes add a day in winter or snow. Ownership never changes speed. There are no border costs.

## Accepted known deviations (Nicholas, 2026-12-20)

The map's proportions (a realm is about 140 units corner to corner, the continent about 360) do not allow
every band at once with one consistent speed. These are accepted, with no artificial border costs unless
the world has an actual inspection or restriction:

- **Realm corners on foot: 3–5 days.** The 90th percentile of journeys within one realm is about 3.1 days
  on foot (2.2 mounted); the farthest corners take up to 5.
- **One continent pair at about 6 days on foot** (6.2: Yamamah to Westmark is shorter than the other
  diagonal). The median crossing is 7.1.

`tests/travel-pacing.test.js` checks that the deviations stay within these bounds.

## Road network

Built deterministically from canonical coordinates (`atlas-network.js`), drawn on the atlas from the same
build, and used by every planner (journeys, marches, caravans, couriers). Steps:

1. Highways: a spanning tree over cities, plus capital to neighbouring capital.
2. Roads: towns, castles and shrines to the nearest hub in their realm.
3. Tracks: villages to their own manor.
4. Islands: tracks among themselves and a sea route to the nearest connected place.
5. Neighbour links (2026-12-20, live bug): cities and towns within 36 units whose best road is more than
   max(1.8×, +8 units) the straight line get a direct road.
6. Local roads (increment 3): every settlement within 12 units whose best road is more than max(2×, +4)
   gets a direct track (to a village), road, or trail (in high mountains); refused past 1.5× that limit, so
   no road is forced over a ridge or through the sea.

Steps 5 and 6 are appended after every older edge, so routes stored on journeys under way keep their edges.

### Village placements far from their manor

55 of 1,728 villages are drawn 15–40 units from their manor (3 beyond 40). Their canonical positions are
within 1.5 units of the manor, but on water or low coast (elevation ≤ 100). `visualSettlement` moves each
such place to land independently, by its own hash, so a manor and its village can land far apart. This is
generator behaviour, not canon; coordinates are not changed. Step 6 gives them local roads to whatever
settlements are now near them.

## Atlas delivery (increment 4)

The drawn network is split so a phone downloads less before the map appears. Nothing is simplified: every
edge, drawn segment and crossing is sent exactly once, byte for byte as in the undivided payload.

- `GET /atlas/network`: rivers, lakes, highways, roads, sea routes, milestones, passes, the trunk crossings and
  the trunk edge list, plus `local: {cell: 50, classes: ['track','trail'], url, cells: [{cell: [cx, cy], bbox}]}`.
- `GET /atlas/network/local?cell=cx,cy`: the tracks and trails whose edge starts in that 50 x 50 world-unit
  cell (6 x 4 grid), with their segments, crossings and edges. `bbox` (atlas lng/lat, rounded outward) covers
  everything a cell serves, since an edge can run past its cell; fetch the cells whose bbox meets the view.
- Both are `Cache-Control: public, max-age=3600`; a malformed cell is 400, an unused cell is an empty payload.
- Seed 600: undivided 564,476 B gzipped; main 249,460 B; 24 cells, 294,062 B in all, largest 16,776 B.
- `tests/atlas-network-split.test.js` checks the union equals the graph and that no edge is in two parts.
