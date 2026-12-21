# Pilot #10: Castle Delmont, map to ground (dev only, PROVISIONAL)

**Status:** an engineering pilot. **No art is approved.** Merlin and Rowan approve assets, and Nicholas gives final artistic acceptance.

The geometry is **procedural**: a Blender script builds it from canonical game data. It is **not** image-to-3D and **not** AI-reconstructed, and it uses no third-party mesh.

## The blocker

TripoSR, the candidate image-to-3D tool, needs about 6 GB of GPU memory. This Mac has 8 GB of unified memory, shared with other lanes. TripoSR was therefore not installed and not run, and no cloud job was started.

The procedural model below is the baseline that any later AI-reconstructed module would be compared against.

## Pipeline

1. **Source.** `node scripts/pilot10/export-castle-source.mjs OUT.json` is read-only: it seeds a world in memory and writes nothing. It records:
   - the place and its IDs (`region-5-p0-c0-f0-fort`);
   - the atlas position (202, 106) and canonical elevation and relief, sampled by the same functions `/travel/scene` uses;
   - the settlement footprint from iso-layout: curtain rect, 18 towers, gates, building rects and doors (1 tile = 1.5 m);
   - the road towards Juniperwatercross;
   - the interiors (`civic:keep`, barracks, stable, smithy);
   - the Delmont arms;
   - a fingerprint.
2. **Model.** `blender -b --factory-startup --python tools/blender/pilot10_castle.py -- SOURCE.json OUTDIR TEXDIR [--render 1280x720]` builds the following:
   - **Model space:** metres, with the origin at the main gate on the ground and +Y pointing into the castle.
   - **Structures:**
     - curtain walls with merlons;
     - towers with slate cones;
     - the gatehouse: twin D-towers, a round-headed passage, machicolations, a raised portcullis, open oak leaves and two Delmont banners;
     - the east postern;
     - the keep and great hall: lancet windows, a door with steps, a stair turret, a roof, timber trusses, a dais, a high table, long tables and benches, a hearth and the hall banner;
     - the timber-framed bailey buildings;
     - the well, cobbled lanes and the approach road.
   - **Collision and anchors:**
     - `COL_*` boxes;
     - `ANCHOR_*` empties whose glTF extras carry the IDs (place, building `civic:keep`, tiles).
   - **Outputs:**
     - the editable `.blend`;
     - a GLB with **no images**. The page paints it with the CC0 carriers the slice already serves;
     - `anchors.json`;
     - five Eevee renders, each stamped "MODEL RENDER … not a live screenshot".
3. **Record.** `node scripts/pilot10/record.mjs GLB SOURCE.json` writes `dev/slice/pilot10.json`. It holds the sha256, the byte count, the triangle and texture figures, and the source fingerprint. The status is always `pending`.
4. **Page.** `/dev/slice/castle.html` sits behind the dev slice switch, so it returns 404 in production and on Railway. The walk runs: approach → gate → courtyard → great hall → conversation → exit → outside → back to the game.
   - Entering the hall calls `GET /settlement-interior?place=…&building=civic:keep`, the game's own interior view.
   - The people in the hall are exactly that view's adult NPC occupants.
   - "Speak with" calls `/tavern-conversation` through `slice-core actionFor`.
   - The sky is a gradient dome on every tier, Mobile included, tinted by the server's weather.
5. **Capture.** `scripts/pilot10/castle-flow-shots.mjs` runs one batch, desktop then phone, followed by the return journey on the travel slice.

## Known differences, recorded rather than hidden

- **Gate direction.** The settlement map puts the main gate on the south side. The atlas road towards Juniperwatercross leaves west-north-west. The model keeps the settlement orientation, and the approach road bends west.
- **Terrain.** Across the castle's roughly 100 m footprint the canonical terrain is flat to well under a metre, because one atlas unit spans about 40 m of elevation change. The model therefore has a flat bailey and a presentational 2 % rise to the south. This is not canonical relief.

## Rollback

Revert the pilot commits on branch `pilot-10`. The only file outside the pilot that changed is `slice-dev.js`, which gained additive routes. No world, save, map, route, ID or access rule changed.

## Results

These come from one capture batch, run 2026-12-21 09:39:42–09:42:24 UTC on build 639b588. The environment was a local disposable fixture world on headless Chrome with Metal (Apple M1). It was never Railway.

### What was proven in the game, and what was not

**The real flow.** These steps ran through actual game routes on both desktop (1600×900) and phone (390×844 at 3×):
1. The game's own atlas, centred on `region-5-p0-c0-f0-fort` (202, 106).
2. The game's settlement view of Castle Delmont.
3. The pilot page: approach → gate (the Delmont banners) → courtyard → great hall.
4. Entering the hall called `GET /settlement-interior … civic:keep`, which listed two occupants: Lord Delmont and Ser Aldric McCray.
5. On desktop, "Speak with" Lord Delmont sent `/tavern-conversation` and got a real four-line answer.
6. The phone run hit the game's own once-a-day rule: "You have already caught up with Lord Delmont today". That is shown, not hidden.
7. Exit, outside the gate, the page's link back to the game, and the atlas at the castle again.

**The return journey.** This used the travel slice and the game's own `/personal-travel`:
- castle → Juniperwatercross (200);
- Juniperwatercross → castle (200);
- on the road on desktop and phone, including the S1 gate mouth;
- arrival at the castle (`/exploration` location `region-5-p0-c0-f0-fort`), with the gate moment "Castle Delmont, You arrive at the gate" captured on the phone.

**Not proven: walking back in after the return.** The harness reopened the main page and then restarted the fixture server under it (`clockAt`). After that the castle page found no session token. This is a defect in the harness, not the game. It is recorded and was not re-captured, because the lane is allowed one batch.

### Measurements

**Frame time.** The pilot page held a 16.7 ms median and 16.8 ms p95 in the hall and outside, on desktop (High) and phone (Mobile). The travel slice measured the same on the road: 16.7 ms median, 16.7–16.8 ms p95. Both are capped by vsync at 60 fps, so this shows **no regression within the cap**. It is not a headroom measurement.

**Draw calls and triangles per frame.** Desktop: 129–141 calls and 34–40 k triangles. Phone: 33–42 calls and 15–18 k triangles.

**First frame.** 1.43 s on desktop and 1.18 s on the phone. The GLB loads in 12–14 ms on localhost.

**Mobile readability**, measured in the batch:
- Smallest text: 10 px on the PROVISIONAL stamp line, 13 px in the panel.
- Touch targets: at least 44 px.
- Nothing falls outside the viewport.
- One clipped item: the stamp's "· hall · mobile" suffix.

On the phone the panel covers the lower half of the hall shot, so the people are partly hidden behind it.

### File sizes

| Item | Size |
|---|---|
| GLB | 966,376 B; 17,488 triangles, including 456 collision; 0 texture bytes |
| .blend | 367 KB |
| Renders | 0.85–2.25 s per 1280×720 view (Eevee) |
| Full build | about 1.5 s |
| Kenney kit GLBs the slice castle used | 76 files, 2.65 MB together |

## Recipe for the next location

1. Run the source export with the new place ID.
2. Extend the generator's building table, or reuse it unchanged for the same building kinds.
3. Run the build to get the master, GLB, anchors and renders.
4. Run `record.mjs`.
5. Point the page's `PLACE` and `KEEP` at the new IDs; parametrise these.
6. Capture once.

Most of the code (the export, footprint-to-walls logic, collision, anchors, page and test) carries over to any walled settlement in the same layout family. The hand-tuned parts are the keep interior, the cameras and the gatehouse proportions.

**Extrapolation.** A comparable walled place should take about 1–2 hours of engineering. The geometry would be generic until each place gets its own architectural cues. Towns without curtains, and the interiors of other building kinds, need new generator code. This does **not** make the world done. It is one location.
