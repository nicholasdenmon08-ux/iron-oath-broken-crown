# Gravity Checkpoint: P0 Stick-Figure Removal, P1 Asset Sheet & P2/P3 Wardrobe Integration

Base: `origin/rowan-chat-development` @ `f06a1c5` (branch `antigravity-standby`, isolated worktree `iron-oath-wt-antigravity-standby`).
Prior checkpoint: `bf43eda` (procedural layered upgrade — superseded by Nicholas/Rowan P0 directive `7934075559` / `7934859242` removing all stick figures).
Zero Claude-owned files touched (`tactical-ui.js`, `iso-town.js`, `iso-painter.js`, `settlement-*.js`, `server.js`, `gameplay-core/*`, `nav-shell.js`, `mobile.html`, `atlas-*.js`, `travel-*.js`, `road-view*.js`, `walkable*.js`). `inspect-ui.js` untouched (keeps `placeArt(v)`).

## P0 — Zero Stick Figures in Player-Facing Wardrobe
- **`paperdoll.js`:**
  - Removed all procedural stick-figure / geometric human drawing (`NO_STICK_FIGURES = true`, `DEV_ART = false`).
  - Integrates the approved Delmont knight 2D sprite compositor (`#46` compatible: `K2D`, `isKnightLook`, `loadKnight2DFromBase`, `tintedKnightSheet`, `drawKnightSprite2D`, `paintTabardArms`, `KNIGHT46_LAYER_MAP`).
  - Runtime house heraldry (`ap.heraldry`) composited through `body-mask.png` and `shield-mask.png` (preserving folds & steel shading; refuses `cross` division to match `knight-core.js`).
  - Independent toggle layers: `sword.png` draws ONLY when `worn.main.part === 'sword'`; `shield.png` + mask draws ONLY when `worn.off` is `heater`/`round`.
  - Non-knights (or missing kit) render ONLY an approved character portrait medallion (`portrait` opt) OR an antique-gold engraved house crest medallion (`drawCrestFallback`) — never a stick figure, never a fake knight.
  - Preserves `FRAME`, `ANIMS`, `pose`, `drawArms`, `LAYER_ORDER`, `LAYER_SPEC`, `classifyAppearanceLayers`, `bakeSheet`, `bakeTownStrip`.
- **`wardrobe-ui.js`:**
  - Compact antique gold / steel / dark leather styling; `390px` mobile stacked `Take off` buttons, zero horizontal overflow.
  - Auto-probes `/knight/2d/status.json` (like `#46`) OR accepts `{knightKit, knightBaseUrl, portraitUrl}`.
  - Live stage tags (`Sword layer: ON/OFF`, `Shield layer: ON/OFF`, `Body/helm: fused`), `Front / 3/4 / Side` view switcher when knight active, explicit `Preview only — not equipped` badge + `Clear preview`, exact server refusal reasons, `Escape`, `aria-pressed`, `:focus-visible`, `prefers-reduced-motion`, and zero dev animation clutter.

## P1 — Existing Equipment Contact Sheet
Captured real preview thumbnails from existing local files (zero downloads / generation / spend):
- `p1-equipment-contact-sheet.png`:
  - **ACCEPT (Player-Facing):** `Inbox/optimized/knight-sprites46/body.png` (Hyper3D approved appearance, SHA-256 verified, fused body/helm + runtime tabard mask)
  - **FLAG-OFF TEST ONLY:** `Inbox/optimized/knight-sprites46/{sword,shield}.png` (Rowan approval `#7930489080`, `notRelease: true`)
  - **ACCEPT (Fallback):** `assets/cinematic/derived/18eabbb16fd34f58906fefef9013326b6624953c342787564c2c4df34e6e5efa-320.jpg` (approved Nicholas portrait fallback)
  - **HOLD (Dev Ref Only):** `Inbox/review-9b/contact-sheet-knight-substitute-9b.jpg` (CC0 System G6 43-bone swappable armour/weapons)
  - **HOLD (Dev Ref Only):** `Inbox/review-9c/contact-sheet-shield-9c.jpg` (CC0 Poly Haven kite shield + G6 socket test)
  - **HOLD / REJECT (Player):** `Inbox/optimized/free-quaternius-lowpoly-animated-knight/contact_sheet_knight.png` (chibi toy proportions; socket ref only)

## P2 — Real Chrome CDP Screenshots (All Inspected Directly)
Stored at `/Users/nicholasdenmon/.gemini/antigravity-cli/brain/e02666a0-4ef7-4f5f-87f0-ee2ab3c0bcf5/scratch/p0-p1-shots/`:
- `p0-knight-equipped-desktop.png` (`1280×900`, `approved-knight`, `Sword layer: ON`, `Shield layer: ON`, `29.3 / 30`)
- `p0-knight-unarmed-desktop.png` (`1280×900`, `approved-knight`, `Sword layer: OFF`, `Shield layer: OFF`, `24.6 / 30`)
- `p0-knight-front-desktop.png` (`1280×900`, `Front` view, sword + shield rim visible)
- `p0-knight-preview-desktop.png` (`1280×985`, `PREVIEW ONLY — NOT EQUIPPED`, fused note, disabled `Wear`: `Too heavy: 31 of 30 weight`)
- `p0-civilian-crest-desktop.png` (`1280×900`, `crest-fallback`, canon McCray `or/plain` arms, zero stick figure)
- `p0-civilian-portrait-desktop.png` (`1280×900`, `approved-portrait` fallback inside engraved gold medallion)
- `p0-knight-equipped-mobile.png` (`390×2050@2x`, stacked `Take off`, `overflowX=false`)
- `p1-equipment-contact-sheet.png` (`1360×860`, labeled real thumbnails)

## #46 / #54 RC Merge Note
`figures-54` (`9087c05`) explicitly leaves `paperdoll.js` and `wardrobe-ui.js` to Gravity. When building the RC (`f06a1c5 + #51 + #46 + #54 + #57`), take Gravity's `paperdoll.js` and `wardrobe-ui.js` (and `tests/paperdoll-layers.test.js`, `scripts/validate-asset-compatibility.mjs`, `tests/asset-compatibility.test.js`) cleanly — `K2D`, `isKnightLook`, and `drawFigure` match `#46`'s contract with zero procedural stick figures anywhere. Note: `server.js` continues to serve `/knight/2d/*` when `IRON_OATH_APPROVED_KNIGHT_2D=1` (unchanged by Gravity).

## V2 Character-Centric Wardrobe Redesign (re `7935438426`)
Layered on top of `ea9c296` (keeping `ea9c296` bundle untouched for RC).
- **Layout (`wardrobe-ui.js`):** Character-centric RPG paper-doll arena — 6 Left (`Head`, `Shoulders`, `Cloak`, `Arms`, `Hands`, `Main hand`) + 6 Right (`Body`, `Accessory`, `Off hand`, `Legs`, `Feet`, `Mount`) engraved body-region slots flanking a large central hero stage, plus a compact horizontal-scrolling illustrated inventory drawer with category filters (`All`, `Armour`, `Arms`, `Attire`, `Mounts`, `Market`) and inline detail/comparison bar.
- **Mobile (`390px`):** Character-first hero + compact 2-column slot grid + **collapsible inventory drawer** (closed by default; fits hero + all 12 slots on `390×936`).
- **Heraldry cloth shading (`paperdoll.js`):** Replaced flat bright yellow `multiply` with per-pixel luminance-modulated antiqued textile dyes (`#d4a93a → #b38d3a`), woven linen grain, vertical drapery shading, and dark-pixel preservation (`luma < 0.28` keeps leather belt & deep creases untouched).
- **Test-only props OFF by default:** `allowTestOnlyProps = false` hides the floating/edge-on `sword.png` and `shield.png` (`notRelease: true`, `#7930489080`) on release builds; occlusion places shield behind torso when idle.
- **Zero developer labels in player UI:** Scrubbed `Sword layer`, `Shield layer`, `Body/helm: fused`, `DEV_ART`, and `stick-figure` text from `wardrobe-ui.js`.
- **V2 Screenshots** (`/Users/nicholasdenmon/.gemini/antigravity-cli/brain/e02666a0-4ef7-4f5f-87f0-ee2ab3c0bcf5/scratch/v2-wardrobe-shots/`):
  - `v2-sprite-heraldry-desktop.png` (`1280×900`): **recommended live player path** (transparent backdrop, textured woven-gold McCray arms, zero test props, zero dev labels)
  - `v2-hero-desktop.png` (`1280×900`): high-res `knight_v3_00003.png` frame demo (notes: has light grey studio backdrop rectangle + Delmont arms)
  - `v2-preview-desktop.png` (`1280×900`): `Great helm` preview (`PREVIEW — NOT EQUIPPED`, `Clear preview`, disabled `Equip`: `Too heavy: 31 of 30 weight`)
  - `v2-portrait-desktop.png` (`1280×900`): non-knight approved portrait in center stage
  - `v2-hero-mobile.png` (`390×936@2x`): collapsed drawer fits hero + all 12 slots
  - `v2-hero-mobile-open.png` (`390×1825@2x`): expanded 2-column mobile drawer
- **Minor honest polish noted:** `Leather pauldr...` truncates slightly in the `196px` left slot column; `House mcray` casing comes from `ap.heraldry.house`; `knight_v3_00003.png` would need a transparent cutout export before using as a static hero background.
- **Tests:** `21/21` targeted tests pass (`1.10s`).
