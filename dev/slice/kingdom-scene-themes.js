// ROUND 162: Data-Driven Worldwide 3D Settlement & Interior Theme Registry (Dev Only, PROVISIONAL)
// Generalizes the Castle Delmont 3D benchmark across all six canonical kingdoms (Westmark, Ashford,
// Northreach, Valewood, Dunmere, Yamamah) and non-Delmont settlements (including Fernfieldton),
// grounded in regional-styles.js and Merlin's verified CC0 townspeople handoff packs.
// Note: Rowanwickstead Library's 2D painted/3D room picture is owned by Clive & Merlin (#8019162776);
// this module covers reusable 3D walkable settlement & hall/smithy/chapel/market environments.

export const KINGDOM_THEMES_VERSION = 1;

export const KINGDOM_3D_THEMES = Object.freeze({
  westmark_delmont: Object.freeze({
    id: 'westmark_delmont',
    settlement: 'Castle Delmont',
    kingdom: 'Westmark',
    kind: 'fortress',
    stoneHex: 0x8a9098,
    floorHex: 0x888f96,
    timberHex: 0x3b2616,
    meadowHex: 0x5c6a4e,
    highwayHex: 0xbab4aa,
    waterDeepHex: 0x0f2236,
    banner: {bg: '#e6e0d2', band: '#1b1d21', trim: '#82282a', charge: 'crescent'},
    tapestry: {bg: '#6b1f24', band: '#1d222b', trim: '#caa24e'},
    townspeoplePack: ['westmark_labourer_m.glb'],
    hallTitle: 'Castle Delmont Great Hall · Westmark Granite & Lancet Windows',
    interiors: ['hall', 'armory', 'stables'],
  }),
  westmark_fernfieldton: Object.freeze({
    id: 'westmark_fernfieldton',
    settlement: 'Fernfieldton',
    kingdom: 'Westmark',
    kind: 'city',
    stoneHex: 0x9aa09e,
    floorHex: 0x928e84,
    timberHex: 0x4a3828,
    meadowHex: 0x6c8256,
    highwayHex: 0xc2bcb0,
    waterDeepHex: 0x193848,
    banner: {bg: '#f2f0ea', band: '#2a4a6a', trim: '#7a2a2a', charge: 'star'},
    tapestry: {bg: '#2a4a6a', band: '#e8e6de', trim: '#caa24e'},
    townspeoplePack: ['westmark_labourer_m.glb', 'ashford_farmer_f.glb'],
    hallTitle: 'Fernfieldton Guildhall & Council Chamber · Whitewashed Granite & Coastal Slate',
    interiors: ['hall', 'armory', 'stables'],
  }),
  ashford: Object.freeze({
    id: 'ashford',
    settlement: 'Ashford Royal Manor',
    kingdom: 'Ashford',
    kind: 'town',
    stoneHex: 0xa89f8f,
    floorHex: 0x9d9484,
    timberHex: 0x4a3324,
    meadowHex: 0x768c48,
    highwayHex: 0xb9aa92,
    waterDeepHex: 0x1f3d44,
    banner: {bg: '#8a1f1f', band: '#d8b24a', trim: '#3b2a1e', charge: 'lion'},
    tapestry: {bg: '#7d2222', band: '#2f3f6a', trim: '#d8b24a'},
    townspeoplePack: ['ashford_farmer_m.glb', 'ashford_farmer_f.glb'],
    hallTitle: 'Ashford Shire Hall · Warm Limestone, Oak Beams & Wheat Banners',
    interiors: ['hall', 'armory', 'stables'],
  }),
  northreach: Object.freeze({
    id: 'northreach',
    settlement: 'Northreach Pine Hold',
    kingdom: 'Northreach',
    kind: 'fortress',
    stoneHex: 0x787c80,
    floorHex: 0x6f7478,
    timberHex: 0x2d2520,
    meadowHex: 0x58684c,
    highwayHex: 0x8d9094,
    waterDeepHex: 0x122634,
    banner: {bg: '#2a3a5a', band: '#d8dce2', trim: '#7a2a1e', charge: 'eagle'},
    tapestry: {bg: '#24344e', band: '#3a3a3e', trim: '#cfd8e0'},
    townspeoplePack: ['northreach_hunter_f.glb'],
    hallTitle: 'Northreach Stone Longhall · Tarred Timber, Frost Slate & Hearth Fire',
    interiors: ['hall', 'armory', 'stables'],
  }),
  valewood: Object.freeze({
    id: 'valewood',
    settlement: 'Valewood Oak Hall',
    kingdom: 'Valewood',
    kind: 'town',
    stoneHex: 0x8a8676,
    floorHex: 0x7e7662,
    timberHex: 0x5a4430,
    meadowHex: 0x4e7438,
    highwayHex: 0x9c8e74,
    waterDeepHex: 0x1a3832,
    banner: {bg: '#2f5a3a', band: '#c8a04a', trim: '#4a3826', charge: 'stag'},
    tapestry: {bg: '#2c4f34', band: '#5a4430', trim: '#c8a04a'},
    townspeoplePack: ['valewood_forester_m.glb', 'valewood_ranger_f.glb'],
    hallTitle: 'Valewood Timber Hall · Carved Oak, Moss Stone & Marcher Green',
    interiors: ['hall', 'armory', 'stables'],
  }),
  dunmere: Object.freeze({
    id: 'dunmere',
    settlement: 'Dunmere Fen Keep',
    kingdom: 'Dunmere',
    kind: 'fortress',
    stoneHex: 0x868476,
    floorHex: 0x7b786c,
    timberHex: 0x4a3e2e,
    meadowHex: 0x5e764a,
    highwayHex: 0x9b9582,
    waterDeepHex: 0x1b3438,
    banner: {bg: '#3a5a5a', band: '#e0d8c0', trim: '#5e3570', charge: 'star'},
    tapestry: {bg: '#4b3152', band: '#3a5a5a', trim: '#d8b468'},
    townspeoplePack: ['dunmere_scout_m.glb'],
    hallTitle: 'Dunmere Water-Gate Hall · Reed Plinths, Marsh Stone & Highland Cloth',
    interiors: ['hall', 'armory', 'stables'],
  }),
  yamamah: Object.freeze({
    id: 'yamamah',
    settlement: 'Yamamah Sandstone Court',
    kingdom: 'Yamamah',
    kind: 'city',
    stoneHex: 0xc8a978,
    floorHex: 0xc4a87a,
    timberHex: 0x6a4a2e,
    meadowHex: 0xc4a874,
    highwayHex: 0xd4b98a,
    waterDeepHex: 0x1f5c64,
    banner: {bg: '#2f5a8a', band: '#e8d8a8', trim: '#7a3e2a', charge: 'star'},
    tapestry: {bg: '#7a3e2a', band: '#2f6a7a', trim: '#e8d8a8'},
    townspeoplePack: ['yamamah_weaver_f.glb'],
    hallTitle: 'Yamamah Shaded Court · Carved Sandstone, Oasis Teal & Woven Silk',
    interiors: ['hall', 'armory', 'stables'],
  }),
});

export function resolveKingdomTheme(query = 'westmark_delmont') {
  const q = String(query ?? '').toLowerCase().trim();
  if (KINGDOM_3D_THEMES[q]) return KINGDOM_3D_THEMES[q];
  if (q.includes('fernfield')) return KINGDOM_3D_THEMES.westmark_fernfieldton;
  if (q.includes('delmont') || q.includes('westmark')) return KINGDOM_3D_THEMES.westmark_delmont;
  if (q.includes('ashford') || q.includes('humphrey')) return KINGDOM_3D_THEMES.ashford;
  if (q.includes('northreach') || q.includes('halvar')) return KINGDOM_3D_THEMES.northreach;
  if (q.includes('valewood') || q.includes('stevenson')) return KINGDOM_3D_THEMES.valewood;
  if (q.includes('dunmere') || q.includes('mccray')) return KINGDOM_3D_THEMES.dunmere;
  if (q.includes('yamamah')) return KINGDOM_3D_THEMES.yamamah;
  return KINGDOM_3D_THEMES.westmark_delmont;
}

export function listKingdomThemes() {
  return Object.values(KINGDOM_3D_THEMES);
}
