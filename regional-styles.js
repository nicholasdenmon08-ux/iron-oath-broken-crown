// Regional visual identity for the six kingdoms: the machine-readable half of docs/art-bible.md.
// Pure data, shared by the renderer, the asset manifest and Merlin production requests. Keyed by canonical
// kingdom (region name / culture), never by invented geography. Motifs follow the canonical name pools in
// the simulation (Ashford: plough, wheat, crown; Yamamah: date palm, oasis, caravan; Northreach: pine, frost,
// peak; Valewood: oak, hazel, willow; Dunmere: reed, fen, watermill; Westmark: harbour, lighthouse, gull).

export const KINGDOMS = ['Ashford', 'Yamamah', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'];

// One camera, one light, one scale for every asset (production standard, docs/art-bible.md §1).
export const PROJECTION = Object.freeze({
  kind: '2:1 dimetric isometric', tileWidth: 64, tileHeight: 32, metresPerTile: 1.5, pixelsPerMetreVertical: 22,
  cameraYawDegrees: 45, cameraElevationDegrees: 30,
  light: {from: 'south-west, upper left of screen', azimuthDegrees: 225, elevationDegrees: 40, litFace: 'south (lower-left)', shadeFace: 'east (lower-right)'},
  shadows: 'cast by the engine, never painted into transparent assets',
  delivery: {desktop: '2x (128 px per tile width), WebP lossless or PNG-32', mobile: '1x (64 px per tile width), WebP', atlas: 'max 4096 x 4096 per page'},
});

const S = (o) => Object.freeze(o);
export const STYLES = Object.freeze({
  Ashford: S({
    kingdom: 'Ashford', climate: 'temperate', summary: 'Prosperous royal heartland: timber-framed lime-washed houses, thatch and red clay tile, stone keep and parish church, hedged wheat fields and orchards.',
    walls: {timber: .7, stone: .2, plaster: .1}, plaster: ['#efe6d2', '#e8dcc0', '#f2ead9', '#e9d6b8', '#ead2c4'], timber: ['#3b2a1e', '#4a3324', '#2e2219'],
    stone: ['#a89f8f', '#b5ab98', '#9c9484'], roofs: {thatch: .45, tile: .4, slate: .15}, thatch: ['#b8975a', '#a8874c', '#c4a466'], tile: ['#9c4a32', '#a85a3a', '#8e4430'], slate: ['#5d6470', '#6a7079'],
    trims: ['#5a3a28', '#3e4a5a', '#6a2e2a', '#2f4a36'], ground: {spring: ['#6f8f44', '#7d9a4c', '#5f7e3a'], summer: ['#86964a', '#93a152', '#76863e'], autumn: ['#8f8a48', '#9a7f42', '#7a7a3e'], winter: ['#9aa098', '#b8bdb6', '#8d948a']},
    road: ['#8b7355', '#7a6448'], cobble: ['#8f877a', '#7e766a'], water: '#4f6f78',
    vegetation: {broadleaf: .55, apple: .2, birch: .1, pine: .15}, crops: ['wheat', 'barley', 'orchard', 'pasture'],
    clothing: {common: ['#6b5a3e', '#7a6a4a', '#5a6a4a', '#8a7a5a'], wealthy: ['#6a2e2a', '#2f3f6a', '#4a2f5a'], guard: {tabard: '#8a1f1f', trim: '#d8b24a', metal: '#8a8f96'}},
    skin: ['#e9c6a5', '#ddb08c', '#c99a74', '#b5835f'], hair: ['#3a2a1e', '#6a4a2a', '#a87a44', '#d0b080', '#2a2220'],
    heraldry: {field: '#8a1f1f', charge: '#d8b24a', motif: 'crown over wheat sheaf'}, defences: 'stone curtain wall with round towers and a gatehouse',
    light: {grade: '#fff1d6', strength: .06},
  }),
  Yamamah: S({
    kingdom: 'Yamamah', climate: 'arid', summary: 'Desert realm of oases and caravans: sun-baked mudbrick and sandstone, flat roofs with parapets, domes, shaded courtyards, date palms and irrigated gardens.',
    walls: {mudbrick: .75, sandstone: .25}, plaster: ['#d9b98a', '#cfae7c', '#e2c79c', '#c9a173'], timber: ['#5a3e26', '#6a4a2e'], stone: ['#c8a978', '#d4b586', '#bb9a6a'],
    roofs: {flat: .85, dome: .15}, thatch: ['#b89a64'], tile: ['#b0704a'], slate: ['#a88a62'],
    trims: ['#2f6a7a', '#7a3e2a', '#3a5a8a', '#8a6a2a'], ground: {spring: ['#c9ad7a', '#bfa06c', '#d4b888'], summer: ['#d6b882', '#cdaa72', '#e0c592'], autumn: ['#c7a670', '#bd9a64', '#d0b07c'], winter: ['#bda57a', '#b39a6e', '#c8b088']},
    road: ['#b8996a', '#a88a5c'], cobble: ['#c4a87a', '#b49870'], water: '#3f8a8f',
    vegetation: {palm: .6, acacia: .25, cypress: .15}, crops: ['date grove', 'saffron', 'irrigated barley'],
    clothing: {common: ['#e6dcc6', '#c9b48a', '#8a6a4a', '#d8c8a8'], wealthy: ['#2f5a8a', '#7a2a4a', '#2a6a5a'], guard: {tabard: '#d8c8a0', trim: '#2f5a8a', metal: '#b09060'}},
    skin: ['#b98a62', '#a87a52', '#8e6440', '#c99a72'], hair: ['#1e1814', '#2a2018', '#3a2a1e'],
    heraldry: {field: '#2f5a8a', charge: '#e8d8a8', motif: 'crescent over palm'}, defences: 'high mudbrick walls with square towers and a horseshoe-arched gate',
    light: {grade: '#ffe2b0', strength: .1},
  }),
  Northreach: S({
    kingdom: 'Northreach', climate: 'cold', summary: 'Mountain north of pine and frost: dark tarred timber on fieldstone, steep shingle and slate roofs built for snow, carved gables, spruce forests and stone longhalls.',
    walls: {log: .45, stone: .4, timber: .15}, plaster: ['#cfc8bc'], timber: ['#2a2420', '#3a2e26', '#4a3a2e'], stone: ['#7d7f80', '#8a8c8a', '#6e7072'],
    roofs: {shingle: .5, slate: .5}, thatch: ['#7a6a4a'], tile: ['#5a4a3a'], slate: ['#3e444c', '#4a5058', '#353a40'], shingle: ['#4a3a2c', '#5a4634'],
    trims: ['#7a2a1e', '#2a3a5a', '#c8a04a'], ground: {spring: ['#5e7048', '#6a7a50', '#53633f'], summer: ['#6a7d4a', '#768852', '#5d6e42'], autumn: ['#7a7448', '#6e6a42', '#857a4a'], winter: ['#dfe4e8', '#eef1f3', '#cfd6dc']},
    road: ['#6e6658', '#5e574b'], cobble: ['#77797a', '#686a6b'], water: '#46606e',
    vegetation: {pine: .65, spruce: .25, birch: .1}, crops: ['rye', 'hay meadow'],
    clothing: {common: ['#5a5448', '#4a4a50', '#6a5a46', '#3e4640'], wealthy: ['#2a3a5a', '#6a2a2a', '#3a3a3a'], guard: {tabard: '#2a3a5a', trim: '#c8c8c8', metal: '#7a7f86'}},
    skin: ['#f0d6c0', '#e6c4a8', '#dab496'], hair: ['#c8b080', '#8a6a44', '#e0d0a8', '#5a4030'],
    heraldry: {field: '#2a3a5a', charge: '#e8e8e8', motif: 'white wolf beneath a peak'}, defences: 'fieldstone wall with timber hoardings and a squat gate tower',
    light: {grade: '#d8e6f4', strength: .08},
  }),
  Valewood: S({
    kingdom: 'Valewood', climate: 'temperate', summary: 'Forest kingdom of oak and hazel: log and plank halls, mossy wooden shingles, carved posts, woodland clearings, coppices and herb gardens.',
    walls: {log: .55, timber: .35, stone: .1}, plaster: ['#d8ccb0'], timber: ['#5a4430', '#6a5038', '#4a3826'], stone: ['#8a8676', '#7a7868'],
    roofs: {shingle: .6, thatch: .4}, thatch: ['#8a7a4a', '#9a8a56'], tile: ['#6a5a3a'], slate: ['#5a5a50'], shingle: ['#5a5a3a', '#6a6440', '#4e5236'],
    trims: ['#2f4a2a', '#6a4a2a', '#8a6a2a'], ground: {spring: ['#4f7a3a', '#5a8642', '#447034'], summer: ['#5a8040', '#668a48', '#4e7438'], autumn: ['#7a6a36', '#8a6a32', '#6a6434'], winter: ['#a8aca0', '#c4c8bc', '#969a8e']},
    road: ['#6a5a40', '#5a4c36'], cobble: ['#7a7462', '#6a6454'], water: '#3e5e58',
    vegetation: {broadleaf: .6, birch: .2, willow: .1, pine: .1}, crops: ['coppice', 'herb garden', 'pasture'],
    clothing: {common: ['#4a5a36', '#5a4a30', '#6a5a3a', '#3e4a30'], wealthy: ['#2f5a3a', '#6a4a2a', '#4a3a5a'], guard: {tabard: '#2f5a3a', trim: '#c8a04a', metal: '#7a7a6a'}},
    skin: ['#e6c4a2', '#d2a882', '#c09470'], hair: ['#6a4a2a', '#3a2a1e', '#8a5a30', '#b08050'],
    heraldry: {field: '#2f5a3a', charge: '#c8a04a', motif: 'golden oak'}, defences: 'earthwork and timber palisade with wooden gate towers',
    light: {grade: '#eef6d8', strength: .06},
  }),
  Dunmere: S({
    kingdom: 'Dunmere', climate: 'temperate', summary: 'Fen and river country: reed-thatched cottages on raised plinths and stilts, wattle and daub, willow, watermills, boardwalks and wet meadows.',
    walls: {wattle: .55, timber: .3, stone: .15}, plaster: ['#cfc4a6', '#d8ceb2', '#c4b898'], timber: ['#4a3e2e', '#5a4a36'], stone: ['#8a8878', '#7a786a'],
    roofs: {reed: .7, thatch: .2, slate: .1}, thatch: ['#9a8a5a', '#a89a66'], reed: ['#8a7c50', '#9a8c5c', '#7e7048'], tile: ['#7a5a44'], slate: ['#5a6066'],
    trims: ['#3a5a5a', '#5a4a3a', '#6a6a4a'], ground: {spring: ['#5e7a4a', '#6a8452', '#526c42'], summer: ['#6a8250', '#768c58', '#5e7448'], autumn: ['#76744a', '#6a6a44', '#807a4e'], winter: ['#9ea49a', '#b4b8ae', '#8e948a']},
    road: ['#6e6650', '#5e5844'], cobble: ['#7a7666', '#6a6658'], water: '#4a6466',
    vegetation: {willow: .5, alder: .3, broadleaf: .2}, crops: ['reed bed', 'wet meadow', 'osier'],
    clothing: {common: ['#5a6050', '#6a6450', '#4e5a54', '#706a54'], wealthy: ['#3a5a5a', '#5a3a3a', '#4a4a6a'], guard: {tabard: '#3a5a5a', trim: '#d0c8a0', metal: '#7a8080'}},
    skin: ['#e2c2a2', '#d0ac8a', '#bc966e'], hair: ['#4a3a2a', '#7a5a3a', '#2a2420'],
    heraldry: {field: '#3a5a5a', charge: '#e8e0c8', motif: 'heron among reeds'}, defences: 'ditch and bank with a timber palisade and water gate',
    light: {grade: '#e6eee8', strength: .09},
  }),
  Westmark: S({
    kingdom: 'Westmark', climate: 'temperate', summary: 'Wind-swept maritime coast: whitewashed granite cottages, heavy slate roofs, blue shutters, harbour warehouses, lighthouse, cliffs and sea pinks.',
    walls: {whitewash: .6, stone: .35, timber: .05}, plaster: ['#f2f0ea', '#e8e6de', '#ecebe4'], timber: ['#3a3430', '#4a4038'], stone: ['#8a8c8c', '#7a7e80', '#9a9c9a'],
    roofs: {slate: .8, thatch: .2}, thatch: ['#a8946a'], tile: ['#6a5a4a'], slate: ['#4a5260', '#545c68', '#3e4652'],
    trims: ['#2f5a8a', '#3a6a7a', '#7a2a2a', '#2a4a6a'], ground: {spring: ['#6a8a5a', '#78945e', '#5e7e50'], summer: ['#7a9060', '#869a66', '#6e8456'], autumn: ['#80845a', '#767a52', '#8a8a5e'], winter: ['#a4aca8', '#bcc2be', '#949c98']},
    road: ['#7a7468', '#6a665c'], cobble: ['#868a88', '#767a78'], water: '#3a6a80',
    vegetation: {pine: .35, broadleaf: .35, gorse: .3}, crops: ['oats', 'sheep pasture'],
    clothing: {common: ['#4a5a6a', '#5a5a50', '#3e4a5a', '#6a6458'], wealthy: ['#2a4a6a', '#5a2a2a', '#3a3a4a'], guard: {tabard: '#2a4a6a', trim: '#e8e8e8', metal: '#8a9096'}},
    skin: ['#ecd0b6', '#dcb898', '#c8a07c'], hair: ['#2a2420', '#5a3e2a', '#9a6a3a', '#c8a878'],
    heraldry: {field: '#2a4a6a', charge: '#f0f0f0', motif: 'silver ship and gull'}, defences: 'granite sea wall with drum towers',
    light: {grade: '#ffe9c8', strength: .07}, // warm coastal sun (was a cool #e2eef6 that turned slate lilac); regional-architecture.js
  }),
});

export function styleFor(region) {
  const key = [region?.culture, region?.realm, region?.name].find(k => Object.hasOwn(STYLES, k ?? ''));
  return STYLES[key ?? 'Ashford'];
}

// Weighted pick used by the layout: deterministic given r() in [0, 1).
export function pick(weights, r) {
  const entries = Object.entries(weights); const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = r * total; for (const [k, w] of entries) { if ((x -= w) < 0) return k; } return entries.at(-1)[0];
}
