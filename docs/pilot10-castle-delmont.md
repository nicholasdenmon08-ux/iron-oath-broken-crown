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
