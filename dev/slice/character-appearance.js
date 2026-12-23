// CHARACTER-APPEARANCE-121 (DEV ONLY, PROVISIONAL):
// Shared authoritative visual appearance resolver connecting /state, /wardrobe, and realm/house
// identity consistently across Wardrobe, Road Travel, Settlement Interiors, and Tactical Combat.
// Zero primitive stand-ins: applies conservative material hints & heraldic tinctures onto real GLB rigs.

export const CHARACTER_APPEARANCE_VERSION = 1;

// Established distinct visual palettes for the six canonical houses / kingdoms.
export const HOUSE_VISUAL_PROFILES = Object.freeze({
  delmont: Object.freeze({
    key: 'delmont',
    label: 'House Delmont (Westmark)',
    kingdom: 'Westmark',
    primary: '#1f5e78',     // deep royal coastal teal-blue
    secondary: '#d6b46c',   // antique gold trim
    cloth: '#264154',       // slate wool cloak/tunic
    metal: '#b8c3ce',       // brushed castle steel
    accent: '#82282a',      // restrained oxblood strap/plume
    charge: 'tower',
  }),
  halvar: Object.freeze({
    key: 'halvar',
    label: 'House Halvar (Northreach)',
    kingdom: 'Northreach',
    primary: '#2f4b6e',     // fjord slate-blue
    secondary: '#cfd8e0',   // pale iron-silver
    cloth: '#2a333c',       // charcoal winter fur/wool
    metal: '#a9b5c2',       // cold northern steel
    accent: '#5c7f9e',      // frost-blue accent
    charge: 'raven',
  }),
  stevenson: Object.freeze({
    key: 'stevenson',
    label: 'House Stevenson (Valewood)',
    kingdom: 'Valewood',
    primary: '#2f6d4a',     // deep marcher emerald
    secondary: '#b89452',   // weathered bronze
    cloth: '#334d37',       // forest green wool
    metal: '#9da49c',       // oiled trail iron
    accent: '#6f4a2e',      // harness leather
    charge: 'oak',
  }),
  mccray: Object.freeze({
    key: 'mccray',
    label: 'House McCray (Dunmere)',
    kingdom: 'Dunmere',
    primary: '#6b3b75',     // highland plum-heather
    secondary: '#d8b468',   // ochre-gold
    cloth: '#4b3152',       // deep wool mantle
    metal: '#b0b5bc',       // polished iron
    accent: '#9c4038',      // border crimson
    charge: 'chevron',
  }),
  humphreys: Object.freeze({
    key: 'humphreys',
    label: 'House Humphreys (Ashford)',
    kingdom: 'Ashford',
    primary: '#8f2e2e',     // imperial oxblood crimson
    secondary: '#c9a24f',   // burnished gold
    cloth: '#472526',       // dark crimson cloak
    metal: '#bcc0c4',       // bright forged plate
    accent: '#2a313a',      // iron border
    charge: 'lion',
  }),
  yamamah: Object.freeze({
    key: 'yamamah',
    label: 'Yamamah (Sun Kingdoms)',
    kingdom: 'Yamamah',
    primary: '#c48622',     // burnished desert saffron
    secondary: '#1d7e8a',   // oasis teal enamel
    cloth: '#8f6432',       // warm woven linen
    metal: '#d2c29d',       // sun-bright bronze-steel
    accent: '#7a2e22',      // terracotta crimson
    charge: 'sun',
  }),
});

export const RANK_TRIM = Object.freeze({
  0: {label: 'Commoner', metalBoost: 0.0, goldTrim: false, plume: false},
  1: {label: 'Squire / Freeman', metalBoost: 0.06, goldTrim: false, plume: false},
  2: {label: 'Knight', metalBoost: 0.14, goldTrim: false, plume: true},
  3: {label: 'Lord / Castellan', metalBoost: 0.22, goldTrim: true, plume: true},
  4: {label: 'Great Lord', metalBoost: 0.28, goldTrim: true, plume: true},
  5: {label: 'Monarch', metalBoost: 0.34, goldTrim: true, plume: true},
});

export function houseProfileFor(actor = null, fallbackKey = 'delmont') {
  const hay = [
    actor?.id, actor?.dynasty, actor?.house, actor?.realm, actor?.name,
  ].filter(Boolean).join(' ').toLowerCase();
  for (const key of Object.keys(HOUSE_VISUAL_PROFILES)) {
    if (hay.includes(key)) return HOUSE_VISUAL_PROFILES[key];
  }
  // Map canonical realm names to their flagship house profile.
  if (hay.includes('westmark')) return HOUSE_VISUAL_PROFILES.delmont;
  if (hay.includes('northreach')) return HOUSE_VISUAL_PROFILES.halvar;
  if (hay.includes('valewood')) return HOUSE_VISUAL_PROFILES.stevenson;
  if (hay.includes('dunmere')) return HOUSE_VISUAL_PROFILES.mccray;
  if (hay.includes('ashford')) return HOUSE_VISUAL_PROFILES.humphreys;
  return HOUSE_VISUAL_PROFILES[fallbackKey] ?? HOUSE_VISUAL_PROFILES.delmont;
}

// Resolve equipped visual slots strictly from authoritative /wardrobe owned[] items.
export function resolveCharacterAppearance({actor = null, wardrobe = null, mounted = false, fallbackHouse = 'delmont'} = {}) {
  const profile = houseProfileFor(actor, fallbackHouse);
  const rankNum = Math.max(0, Math.min(5, Number(actor?.rank ?? 2)));
  const trim = RANK_TRIM[rankNum] ?? RANK_TRIM[2];

  const worn = (wardrobe?.owned ?? []).filter(item => item && item.worn);
  const bySlot = {};
  for (const item of worn) {
    const slot = String(item.slot ?? item.kind ?? item.type ?? 'misc').toLowerCase();
    bySlot[slot] = {
      id: item.id ?? item.type,
      type: item.type ?? slot,
      name: item.name ?? item.type ?? slot,
      slot,
      material: item.material ?? null,
    };
  }

  const armour = bySlot.armour ?? bySlot.armor ?? bySlot.body ?? bySlot.cuirass ?? null;
  const helm = bySlot.head ?? bySlot.helm ?? bySlot.helmet ?? null;
  const weapon = bySlot.weapon ?? bySlot.mainhand ?? bySlot.hand ?? null;
  const shield = bySlot.shield ?? bySlot.offhand ?? null;
  const cloak = bySlot.cloak ?? bySlot.cape ?? bySlot.shoulders ?? null;
  const boots = bySlot.boots ?? bySlot.feet ?? null;
  const profession = actor?.profession ?? actor?.professions?.[0] ?? (rankNum >= 2 ? 'Knight' : 'Traveller');

  const equippedCount = worn.length;
  const metalBase = armour ? 0.62 : 0.35;
  const roughnessBase = armour ? 0.36 : 0.62;

  return {
    v: CHARACTER_APPEARANCE_VERSION,
    actorId: actor?.id ?? null,
    name: actor?.name ?? 'Knight',
    houseKey: profile.key,
    houseLabel: profile.label,
    kingdom: profile.kingdom,
    profession,
    rank: rankNum,
    rankLabel: trim.label,
    mounted: Boolean(mounted),
    palette: {
      primary: profile.primary,
      secondary: trim.goldTrim ? profile.secondary : '#b8b2a6',
      cloth: profile.cloth,
      metal: profile.metal,
      accent: profile.accent,
    },
    heraldry: {
      field: profile.primary,
      other: profile.secondary,
      charge: profile.charge,
      division: actor?.heraldry?.division ?? 'per-pale',
    },
    equipped: {helm, armour, weapon, shield, cloak, boots, count: equippedCount},
    materialHints: {
      armorMetalness: Math.min(0.92, +(metalBase + trim.metalBoost).toFixed(2)),
      armorRoughness: Math.max(0.24, +(roughnessBase - trim.metalBoost * 0.25).toFixed(2)),
      plume: trim.plume,
      goldTrim: trim.goldTrim,
    },
    summary: [
      profile.label,
      trim.label,
      armour?.name ?? 'Standard mail/plate',
      helm?.name ?? 'Bare/standard helm',
      weapon?.name ?? 'Sidearm',
      mounted ? 'Mounted' : 'On foot',
    ].join(' · '),
  };
}

// Conservative material application onto real GLB rig meshes (skips skin, face, hair, wood, mounts).
export function applyAppearanceToRig(rootObject, appearance) {
  if (!rootObject?.traverse || !appearance?.palette) return {tinted: 0};
  const {palette, materialHints} = appearance;
  let tinted = 0;
  rootObject.traverse(obj => {
    if (!obj?.isMesh || !obj.material) return;
    const mat = obj.material;
    const tag = `${obj.name ?? ''} ${mat.name ?? ''}`.toLowerCase();
    if (/skin|face|hair|eye|mouth|teeth|horse|mane|hoof|grass|ground/.test(tag)) return;
    if (/cloak|cape|tunic|tabard|banner|cloth|fabric|surcoat|robe/.test(tag)) {
      mat.color?.set?.(palette.cloth);
      mat.roughness = 0.88;
      tinted++;
    } else if (/shield|crest|trim|plume/.test(tag)) {
      mat.color?.set?.(tag.includes('plume') ? palette.accent : palette.primary);
      tinted++;
    } else if (/armou?r|helm|plate|mail|cuirass|steel|iron|sword|blade|lance|metal|gauntlet|pauldron/.test(tag)) {
      mat.color?.set?.(palette.metal);
      if (typeof mat.metalness === 'number') mat.metalness = materialHints.armorMetalness;
      if (typeof mat.roughness === 'number') mat.roughness = materialHints.armorRoughness;
      tinted++;
    }
  });
  return {tinted};
}
