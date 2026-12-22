# Gravity Checkpoint: Layered 2D Wardrobe & Asset Compatibility

Base: `origin/rowan-chat-development` @ `f06a1c5` (branch `antigravity-standby`, isolated worktree `iron-oath-wt-antigravity-standby`).
No Claude-owned files touched (`walkable*.js`, `gameplay-core/*`, `road-view*.js`, `settlement-*.js`, `dialogue-grammar.js`, `relationships.js`, `social-memory.js`, `conversation-bonds.js`, `employment.js`, `mentorship.js`, `server.js`, `atlas-*.js`, `mobile.html`, `travel-*.js`, `tests/*-50*`, `docs/populated-50.md`).

## Asset Inventory & Provenance Audit (Read-Only)
- **Repo `assets/manifest.json` (`f06a1c5`):** 50 entries (2 approved procedural placeholders, 48 interim across 6 kingdoms × 8 each), `0` with files, `0` release-eligible.
- **Merlin `~/Downloads/Merlin_Studios/iron-oath/game-manifest.json`:** 26 approved Westmark entries (`8 vegetation`, `17 modular building kit`, `1 prop`), `0` SHA-256 hash mismatches. **Finding:** all 26 entries contain uppercase `Westmark` in `file` (e.g. `tree_Westmark_pine_0_summer-*.webp`), which fails `asset-manifest.js`'s lowercase-only `FILE` regex on `f06a1c5`. Already fixed on unmerged `westmark-art-45` (`scripts/merlin-sync.mjs` lowercases filenames during pull). Not duplicated here.
- **`~/Movies/Merlin Studios/Inbox/optimized/knight-sprites46/`:** 5/5 files verified (`body.png`, `body-mask.png`, `sword.png`, `shield.png`, `shield-mask.png`). **Fusion reality:** `body.png` fuses `head`, `torso`, `shoulders`, `arms`, `hands`, `legs`, `feet`. Only tabard mask, sword toggle, and shield+mask are independent overlays — it cannot masquerade as interchangeable body equipment.
- **Test-only equipment approvals:** `sword_g6.glb` (`sha256: 188c88e7…`) and `kite_shield_lod1400.glb` (`sha256: bd6c22bf…`) carry Rowan approvals strictly for isolated flag-off testing (`notRelease: true`, mailbox `7930489080`). Validator blocks marking test-only approvals as `playerFacing: true`.
- **Unapproved 3D modular kits:** `free-system-g6-modular-rpg-characters` (43-bone A-pose) and Quaternius knight (31-bone T-pose) remain `UNAPPROVED`; direct animation sharing is incompatible (baked UAL retarget only).

## Implemented Changes (Gravity-Owned Files Only)
- `scripts/validate-asset-compatibility.mjs`: reusable manifest + layered 2D compatibility validator (kingdom matrix, SHA-256 check, anti-fusion guard, test-only separation, `knight-sprites.json` audit).
- `paperdoll.js`:
  - Preserves all existing exports (`DEV_ART = true`, `FRAME`, `ANIMS`, `pose`, `drawArms`, `drawFigure`, `bakeSheet`, `bakeTownStrip`) and splits `drawFigureProcedural` to match `knight-sprites-46` merge shape.
  - Adds `LAYER_ORDER`, `LAYER_SPEC` (12 canonical `SLOTS`, all 30 `WARDROBE` part ids), and `classifyAppearanceLayers` (blocks fused sheets from claiming interchangeable slots).
  - Upgrades layered 2D procedural rendering for all 12 slots (contact shadow, ink contours, mail rings, quilted gambeson, riveted plate cuirass, distinct pauldrons/spaulders, bracers/vambraces, gloves/gauntlets, chausses/knees, turnshoes/boots, cloak clasp/folds, heraldic surcoat trim, kettle/nasal/greathelm/coif detail, belt pouch, signet ring, regional fur collar, `body.stoop`). Still honestly labeled `DEV_ART = true`.
- `wardrobe-ui.js`:
  - Antique gold / steel / dark leather compact flyout styling with responsive `390px` mobile grid.
  - Removes dev animation controls from normal player presentation (`showDevAnims = false`); adds `aria-pressed` when opted in (`docs/interaction-audit.md` #6).
  - Explicit `Preview only — not equipped` badge and `Clear preview` button; committed appearance updates only after `POST /wardrobe` + `GET /wardrobe` confirm.
  - Keyboard `Escape` dismisses preview/selection, `:focus-visible` antique-gold outlines, `prefers-reduced-motion`, and honest `classifyAppearanceLayers` status line.
- `tests/asset-compatibility.test.js` & `tests/paperdoll-layers.test.js`: deterministic unit tests covering catalog completeness, fusion blocking, test-only separation, all 30 wardrobe renders, and UI authority/accessibility rules.

## #46 (`knight-sprites-46`) Merge Note
`paperdoll.js` exports `drawFigureProcedural` and delegates `drawFigure` to it, matching `#46`. Merging `#46` later only needs `#46`'s `K2D` probe wrapper around `drawFigureProcedural` (keep `LAYER_ORDER`, `LAYER_SPEC`, and `classifyAppearanceLayers`). Do not drop `placeArt(v)` from `inspect-ui.js`.

## Offline Mailbox Watcher Checkpoint
Installed at `~/.local/share/antigravity-mailbox/{watcher.py,test_watcher.py}` (stdlib-only Python 3, **not launched, no cron/launchd, no live polling, no model calls**). Verified `10/10` offline tests passing (pagination >400, cold-start max ID, no ETag, crash-safe ACK reconciliation, remote-STOP refusal, code-block rejection, `flock` exit 75, local `STOP` <5s, backoff/fail-closed, low-disk guard, zero model/http imports).
