# Smithy display contract (Round 154, Gravity visual lane; commerce stays with Clive)

Dev-only scene: `/dev/slice/delmont-showcase.html` -> "9 Armory & Smithy". Triple-gated; not in production.

**What the scene reads (never writes):**
- `GET /wardrobe` -> `catalogue[]` (`type`, `name`, `price`). The wall and rack stock shows `arming_sword`, `bearded_axe`, `round_shield`, `heater_shield` with the live catalogue name and price. Signed out, it says "sign in for catalogue prices" and shows no invented number.
- Quantities (x4 swords, x2 axes, x2 round shields, x3 heater shields) are display fixtures. They are NOT stock. When Clive publishes a merchant-stock contract (per-item remaining stock, purchase, gold transfer, no duplicate purchase), `stockDefs` in `delmont-showcase.js` should take `count` from it and hide a model when stock hits 0.
- Buying, repair and equip use the existing wardrobe/market routes. The display never grants items.

**Assets (private, CC0, read-only source):** Quaternius Fantasy Props MegaKit [Standard] (library-127, `License_Standard.txt` = CC0 1.0): anvil, workbench, weapon stand, bronze sword/axe, wooden shield, bucket, chest, crate, torch. Converted by `tools/blender/build_round154_smithy_props.py` to `~/Movies/Merlin Studios/Inbox/optimized/smithy154/mk_*.glb` (1k JPEG textures, 0.25-1 MB each). Served only through the gated `/dev/slice/delmont-prop/` allowlist. Provenance status in the library: "UNAPPROVED dev candidate".

**Interface Clive needs to supply for full integration:** merchant stock per smith (`itemType`, `remaining`), or confirmation that the wardrobe catalogue is unlimited stock.
