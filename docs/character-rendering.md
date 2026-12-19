# Character rendering, equipment and appearance (Phase II, workstream C)

Status: implemented and tested with **temporary development art** (procedural vector figures, labelled on
screen). Not artistically approved. Finished artwork requires Nicholas's approval and the Merlin pipeline.

## Technology decision (verified 2026-12-19)

| Candidate | Licence and status | Decision |
|---|---|---|
| Phaser layered sprites | MIT; already the settlement engine | **Adopted**: paper-doll layers on one shared rig |
| Spine runtimes | Source-available; commercial use needs a paid Spine Editor licence (Enterprise above US$500k revenue) | Not adopted: new expense needs approval |
| DragonBones | Runtime MIT, but the editor and website are effectively unmaintained | Not adopted: maintenance risk |
| Blender | GPL tool; output belongs to the artist | Optional offline tool for rendering layer sheets |
| Three.js / Babylon.js | MIT / Apache-2.0 | Deferred: an isolated 3D preview adds weight without assets to show |

No dependency was added.

## Pieces

- `apparel.js`: 30 wearable items in 12 visible slots (head, body, shoulders, arms, hands, legs, feet, cloak or
  surcoat, main hand, off hand, accessory, mount). Items live in the existing item store (unique ids, owned,
  inherited, saved). Rules: owned and unbroken only; one item per slot; a two-handed weapon puts the shield away
  and blocks wearing one; 30 weight limit; weapons, shields and war horses only from age 16; bought at a market
  in person with in-game gold paid to the regional treasury (no real-money purchase). Protection and weight are
  shown; they do not change battle results yet.
- `appearance.js`: one appearance model. Identity (skin, hair, beard, eyes, face) reuses the existing portrait
  parameters, so portraits and full-body figures match and stay the same through ageing and clothing changes.
  Regional dress by culture. Heraldry per house (first recorded parent, else normalised surname, so spelling
  variants in a family share arms); rule of tincture respected. Visibility: yourself, or living adults in your
  kingdom who are not concealed heirs.
- `paperdoll.js`: the renderer. One pose function drives every layer (idle, walk, run, talk, work, gesture,
  draw, sheathe, attack, block, mounted). `bakeTownStrip` produces the settlement walking sprite;
  `drawArms` draws heraldry for shields, surcoats and caparisons.
- `wardrobe-ui.js`: illustrated inventory on Character > Health & equipment: animated figure, slots, owned items
  with comparison, market tab, drag-and-drop (desktop) and tap-to-wear (phones). The figure changes only after
  the server confirms.
- The settlement scene draws your own character from the same appearance (fetched once per visit, refreshed
  when the wardrobe changes).

Endpoints: `GET /wardrobe`, `POST /wardrobe {action: buy|wear|remove}`, `GET /appearance[?id=]`.

## Contract for finished art (Merlin)

Frame 96x128 at scale 1, feet at y=116, facing right (mirrored for left). Joints: hip, knees, shoulders, elbows,
hands, neck, head; attachment points: head (helmets), torso, shoulders, forearms, hands (weapons at the main
hand, shields on the off forearm), back (slung weapons), hip (sheathed sword), saddle (mounted). One layer
sheet per item part (`look.part`) and material (`look.mat`) with the same rows and frame counts as `ANIMS`.

## Not yet

Other characters in settlements still use the older generated figures; profiles and conversations still use
portraits only; armour does not yet affect combat; no character creator for choosing a face.
