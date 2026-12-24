// gameplay-core/asset-records.js (rc-58 minimal port of lane #46 d197e13): ONLY the 2D knight sprite record. The 3D
// records (KNIGHT_RECORD glb, hand-socket props, Road View surfaces) belong to the 3D stack and are NOT in this RC.
// Records only: no world data. A file that does not match its record is never served or drawn.
// Lane #46: the offline-baked 2D knight sprite sheets (scripts/knight-sprites/bake.mjs). Served by approved-knight-2d.js
// only when the bytes match; pinned after the bake. Source: the approved rigged knight, lane 46 KNIGHT_RECORD 89ba8e03 (owner-approved appearance; rights owner-confirmed).
export const KNIGHT2D_RECORD = Object.freeze({manifest: Object.freeze({sha256: '31bf92b09875fb99c00d6e8c441fe909636710dd0232b1e0a5aaa3b32a5f9ed5', bytes: 2630}), files: Object.freeze({
  'body-mask.png': Object.freeze({sha256: '2fe075242873665666e5346a6aab7a57fa05b96055e49936848152a7a0278bcc', bytes: 114796}),
  'body.png': Object.freeze({sha256: '11dcf595ebfc22e310a044b77d4e5e93f0fc08f48e0fa7ad10f6c7bf4493ee02', bytes: 759028}),
  'shield-mask.png': Object.freeze({sha256: '1835067bed7ce04c055dc65422162b699d9bbf9f3d01cc7e0442521b3a62ef4f', bytes: 60977}),
  'shield.png': Object.freeze({sha256: '00b2b11069132e10538a4ab9ea86d349324c582c381f020811b5497516b7c809', bytes: 97987}),
  'sword.png': Object.freeze({sha256: 'e0fa701e3433f9f2c6bdf82f91f43099e73610fc3cbc0cf4bf0e49d164105627', bytes: 85916}),
})});

// The layered 2D figures (character-art.js): the hash of each body's own list, which in turn pins every picture. Free CC0 source, baked by scripts/character-bake.
export const CHARACTER_ART_PINS = Object.freeze({man: '1202b7489d05b4103510ab378793e0fdd661b861e71855e95c52a5694f66f363', woman: '8a3aa2c2d12b66fb499d493e04ae75361f83ae1baba516df429d11c1eefe8b5c'});
