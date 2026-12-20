# Regional architectural standards (six kingdoms)

**Machine-readable twin:** `regional-architecture.js` (`ARCHITECTURE`, `BAKE_LIGHT`, `validateArchitecture`).

It extends `regional-styles.js`, which remains the authority for palettes, wall and roof weights, vegetation and defences, and it follows `docs/art-direction.md`. Every 3D master, bake and Merlin production request should follow it. Art made to these standards is **engine art pending Rowan/Merlin review**; this document approves nothing.

**Shared rules for all kingdoms**

- **Projection and light:** one camera, one light (`PROJECTION`). The sun comes from azimuth 225°, elevation 40°.
- **Shadows:** each asset has a separate shadow sprite. Shadows are never painted into colour sprites.
- **Bake light:** warm direct sun with a restrained sky fill, rendered in AgX Medium High Contrast. Only Northreach may use a cool fill.
- **Materials read at game zoom:**
  - masonry needs per-stone value spread and building-scale weathering bands, not only fine noise;
  - roofs are laid unit by unit (slate, tile, shingle) or as combed strands (thatch, reed);
  - no flat colours, no primitive blobs.
- **The simulation decides; the art follows.** A sprite is chosen from the game's own building design (`design.material`, `design.roofMat`). A kingdom's mix of walls and roofs is therefore the simulation's (the `STYLES.<kingdom>.walls/roofs` weights), not an artist's guess.

## Westmark: wind-swept granite coast

Character: mass and weather. Thick granite walls, small deep windows, heavy slate and low eaves.

**Walls**
- Whitewash is lime over granite rubble. It flakes at the base and corners, darkens with damp toward the ground, and carries rain streaks.
- Bare granite is used two ways:
  - rubble for cottages, walls and farm buildings;
  - coursed ashlar for the chapel, keep, hall and library.
- Timber appears **only** on the upper storey of a few merchant houses, above a granite ground floor. The design data frames about 3% of houses in timber.

**Roofs**
- Slate is heavy and blue-grey, laid course by course, with moss and lichen. It is the default on every civic building and most houses.
- Thatch is weathered grey-gold and **only** on the poorer cottages the simulation thatched (about 17% of houses). Never on civic buildings.
- Drum towers and keep turrets have slated cones; spires are slated.
- The keep has a lead flat roof behind its crenellated parapet.

**Signature details**
- blue (occasionally red) shutters;
- sea-pink window boxes;
- chimneys with drip course, lead flashing and clay pots;
- dry-stone garden walls with coping stones;
- creels, nets and crates by fisher cottages and the harbour;
- the whitewashed harbour light;
- the granite sea wall with drum towers;
- washing lines.

**Out of character:** red clay tile, jettied timber streets, bright plaster colours, thatch on civic buildings, palms.

**Ground:** packed-earth lanes with ruts and pebbles, granite setts in the plaza, muddy verges, rough grass with gorse and sea pinks.

**Light:** sun `#ffe6c8`. The sky fill is warmed toward `#ffeedd`; the earlier cool fill turned the slate lilac. The engine grade is `#ffe9c8`.

**HD house mix** (by the game's design traits):

| Design traits | Variants | Who |
|---|---|---|
| whitewash / slate | 3 | most houses |
| stone / slate | 2 | fisher and farm cottages |
| stone / thatch | 1 | poorer cottages |
| whitewash / thatch | 1 | poorer cottages |
| timber / slate | 1 | merchant upper storeys only |

## Ashford: prosperous royal heartland

**Walls**
- Oak framing, close-studded or square-panel with curved braces, over lime-washed wattle and daub on stone footings.
- Honey limestone for the church, keep and hall.
- Lime plaster in cream, ochre and pink.

**Roofs:** combed wheat-reed thatch with patterned ridges; red clay peg tile, mossy on north slopes; slate only on a few civic buildings.

**Signature:** jettied market streets, hanging signs, herb gardens, hedged fields and orchards, a parish church with a square tower.

**Out of character:** bare granite cottages, flat roofs, tarred logs.

**Ground:** rutted brown lanes, a cobbled market, lush meadow.

## Yamamah: desert of oases and caravans

**Walls:** rendered mudbrick with rounded corners, eroded at the base, with projecting beam ends; dressed sandstone for palaces, gates and civic halls.

**Roofs:** flat with parapets, roof terraces and water spouts; plastered domes on wealthy and civic buildings.

**Signature:** horseshoe-arched gates, carved screens, shaded courtyards with pools, awnings, date palms, irrigation channels, caravanserai.

**Out of character:** pitched roofs, thatch or slate, timber framing, lawns.

**Ground:** pale packed sand, paved courts, channels.

## Northreach: mountain north of pine and frost

**Walls:** tarred horizontal logs with notched corners over grey fieldstone, and dark plank gables with carved bargeboards.

**Roofs:** steep split shingle and dark slate, under a heavy snow load.

**Signature:** carved gable ends, stone longhalls, woodpiles under the eaves, turf on outbuildings, snow fences.

**Out of character:** whitewash, red tile, shallow roofs.

**Ground:** frozen rutted earth, stone flags at the hall, snow, meltwater mud. This is the one kingdom where a cool sky fill is in character.

## Valewood: forest kingdom of oak and hazel

**Walls:** round oak logs with moss in the joints, plank-and-post walls with carved posts, stone only for footings.

**Roofs:** mossy wooden shingles; rough heather or straw thatch on cottages.

**Signature:** carved oak posts, herb gardens and beehives, coppice stacks and charcoal clamps, walkways.

**Out of character:** granite, slate cottages, whitewash, red tile.

**Ground:** leaf-litter paths, root-crossed earth, mossy clearings, plank walkways over mud.

## Dunmere: fen and river country

**Walls:** wattle and daub on simple post frames, tarred at the base; stone only for mills, bridges and plinths.

**Roofs:** thick water-reed thatch with low eaves; straw on sheds; slate rare (the mill or the reeve's hall).

**Signature:** stilts and raised plinths, watermills and sluices, boardwalks and punts, eel traps and drying racks.

**Out of character:** high stone walls, slate-roofed streets.

**Ground:** wet meadow, mud with standing water, boardwalks, gravel hards.

## Using it

- **3D masters:** `tools/blender/hd.py` implements the Westmark standard. Other kingdoms get their own style class and recipes following the sections above, with the same projection, light, outputs and manifest contract.
- **Merlin requests:** cite the kingdom section. Its `outOfCharacter` list is the rejection checklist for reviews.
- **Tests:** `tests/regional-architecture.test.js` checks that every kingdom exists, that every wall and roof material weighted in `regional-styles.js` has a standard (and no extra ones), that signature, ground and light entries are present, and that Westmark's baked house traits only use materials the standard allows.
