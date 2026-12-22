# Lane #54: no stick figures (audit and replacement)

Flag: `IRON_OATH_NO_STICK_FIGURES=1` (default OFF; implies `IRON_OATH_APPROVED_KNIGHT_2D`, sheets from `APPROVED_KNIGHT_2D_DIR`).
Server: `/knight/2d/status.json` gains `noStickFigures: true` only when on. Client: `figure-art.js` (`initFigureArt`, `drawFigureArt`,
`bakeFigureStrip`, `approvedPortrait`). Flag off: `FIG.on` is false, every call site keeps its original branch (tests pin this).

Replacement rules (one entry point, `drawFigureArt`):
- **knight** (armoured look: plate, or mail + helm; or a knight/soldier/guard/captain/marshal role): approved Delmont knight 2D art (#46) with
  the character's own arms on the tabard. Static image; sword/shield layers only when equipped. A figure shown under 48 px is a framed bust crop.
- **portrait**: only when `portraitImage` (cinematic catalogue: Rowan/Merlin-approved, viewer-visible) returned an image. No procedural face.
- **marker**: everyone else (and any art-load failure): a role glyph on a banner chip, never a human figure, never a knight.

| Path (file:line on `knight-sprites-46`) | Before | After (flag on) |
|---|---|---|
| `tactical-ui.js:344` commander card `pd.drawFigure` | paper-doll stick/procedural figure | knight art (own arms) / approved portrait / role chip, 192x256 canvas |
| `tactical-ui.js:207-226` commander map token (`bakeSheet`) | paper-doll sprite sheet | framed knight bust / portrait / chip texture |
| `tactical-ui.js:228-231` commander fallback (rect + circle person) | 2-shape person | chip |
| `tactical-ui.js:163-200` formation glyphs (little soldiers, riders) | tiny people | livery shield chips in the same formation slots |
| `iso-town.js:412` named people / you (`paintFigure`, `bakeTownStrip`, `knightGuard`) | pixel walker / paper-doll strip | knight bust / approved portrait / role chip (4 identical frames) |
| `iso-town.js:481` passers-by (`paintFigure`) | pixel walkers | role chips (anonymous, no identity) |
| `settlement-client.js:765` interior patrons (`look.pd.drawFigure`, `paintFigure`) | paper-doll / pixel figure | `drawFigureArt` (full knight >= 48 px, else bust; portrait; chip + role text) |
| `settlement-client.js:618-625` tile-room people (Kenney `dungeon` sprites, #46 guard) | Kenney pixel people | knight bust / portrait / chip |
| `settlement-client.js:81-86,472,504,511,860` procedural face SVG (`portraitSVG`) | generated face | role marker image (real approved portrait still overlays via `realFace`) |
| `paperdoll.js`, `wardrobe-ui.js`, `inspect-ui.js` | paper doll | NOT TOUCHED (Gravity) |
| `road-view*.js`, `gameplay-core/character-rig.js` | 3D rig (approved-knight 3D, lane #40/41) | not a 2D stick figure; untouched |
| `settlement-map.js:25` `ITEM_ICONS` (`dungeon` frames) | item icons, not people | unchanged |
