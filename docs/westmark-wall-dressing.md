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
| Hall not distinct from the inn | The town hall flies a roof flag and two street-front banners in the kingdom's colours. These are Graphics objects; its sprite, click anchor and hit shape are untouched. |

## Budget and limits

- The dressing takes about 1–3 ms per layout and is memoised per layout object. It adds 2 Graphics objects and changes the tower count by at most 2 per gate.
- Westmark has 23 towers (20 before); 2 were moved and 1 was replaced by a gate flanker. The tests find no wall, tower or house intersections there.
- Across all 384 curtain-walled towns of the seeded world, intersections drop from 440 to 116. Two forts go from 2 to 3 because a house already overlaps the wall line at a gate or corner. Those need layout work, not presentation.
- The spur and banners are flat drawing. A proper paved gate apron or a gatehouse sprite would need new art; no render was submitted.
