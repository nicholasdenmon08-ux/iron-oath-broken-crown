# Curtain-wall presentation (lane 34b, provisional)

The code is in `wall-dressing.js`, which `iso-town.js` uses. Tests are in `tests/wall-dressing.test.js`. The revert boundary is tag `lane-34b-base`.

This change affects **presentation only**. The dressing is derived from the layout and never mutates it. These stay exactly as they were:
- location IDs, routes and ownership;
- building footprints, doors and ids;
- the walk graph and collision;
- building hit shapes;
- the ground fingerprint, so the baked town floor still matches.

The NPC watch patrol still uses the layout's tower list. The dressing applies to every curtain-walled town and does nothing for low walls.

## What changes on screen

| Issue (lane 34 capture) | Presentation fix |
|---|---|
| Gate arches hidden | The layout put a tower at one end of each gate run, and it covered the arch. Now each gate gets a flanking pair, centred 0.95 tiles outside the gate run (tower radius 1.2). The arch stays clear and both height-step joins are capped. |
| Roads miss the gates | A paved spur runs from the nearest inside lane cell (breadth-first search over inside, non-footprint cells), through the centre of the gate run, to 4.5 tiles outside. The painted gate road now starts at the same centre. Trees in a gate's approach (6.5 tiles out, 2.6 either side) are not drawn. |
| Towers behind the wall line, west-corner stub | Each tower sorts in front of every run it touches; a run sorts by its far corner. Corner towers cover the corner joints. |
| Houses and towers against or under the wall | Each side is drawn 0.5 tiles further out (`SETBACK`). Run lengths are unchanged, so the baked run sprites still match their manifest shapes. The layout's intermediate towers slide along the wall, in steps of 0.25 tiles up to 4 tiles, off houses and gates. If no clear spot is found the tower is dropped. |
| Gate towers bunched (lane 34b capture, 2026-12-21) | A layout tower within `GATE_ZONE` (2.5) tiles of a gate flanker is merged into that flanker, so each gate is one gatehouse between exactly two towers. No two drawn towers stand closer than `TOWER_GAP` (3.9) tiles: the tower sprite is 123 world px wide and one tile along a run moves 32 px across the screen, so closer towers overlap. The capture world had a tower slid to 2.4 tiles from a flanker, which read as a cluster. |
| Hall not distinct from the inn | Not addressed. The first attempt (two flat window banners and a roof flag) did not read in the capture and was removed. |

## Budget and limits

- The dressing takes about 1–3 ms per layout and is memoised per layout object. It adds 1 Graphics object (the approach spur) and changes the tower count by at most 2 per gate.
- Westmark draws 22 towers (20 world towers): 4 corners, 4 gate flankers and 14 intermediate towers. 1 was moved and 2 were merged into gate flankers. The world's tower list, which the watch patrols, is unchanged. The tests find no wall, tower or house intersections there.
- Corner and gate-flank towers are never drawn on a house. Some forts have a house over the wall line; there a flanker slides up to 1.5 tiles away from its gate (`FLANK_SLIDE`) and is otherwise skipped, and a corner tower on a house is skipped. Drawing only: the world's tower list is unchanged.
- Across all 384 curtain-walled towns of the seeded world, intersections drop from 440 to 52: 147 towns better, 237 the same, none worse (a test checks this per town). The houses that overlap the wall line itself need layout work, not presentation.
- The spur is flat drawing. A proper paved gate apron or a gatehouse sprite would need new art; no render was submitted.
