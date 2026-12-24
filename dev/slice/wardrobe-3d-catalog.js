// ROUND 161: Authoritative 3D Wardrobe Mesh Coverage Registry (Dev Only, PROVISIONAL)
// Maps every canonical apparel.js item type to its actual verified 3D mesh status.
// Strict honesty rule: items without a verified 3D mesh are marked `no_mesh_yet` —
// NEVER substituted with primitive boxes, blobs, or misrepresented as modeled.

export const WARDROBE_3D_CATALOG_VERSION = 1;

export const WARDROBE_3D_ITEMS = Object.freeze({
  // Head
  great_helm:       {slot: 'head',      status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Gothic Great Helm (3D mesh)'},
  kettle_hat:       {slot: 'head',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  nasal_helm:       {slot: 'head',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  linen_coif:       {slot: 'head',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  // Torso
  coat_of_plates:   {slot: 'torso',     status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Gothic Plate Cuirass (3D mesh)'},
  mail_hauberk:     {slot: 'torso',     status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  padded_gambeson:  {slot: 'torso',     status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  wool_tunic:       {slot: 'torso',     status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  // Shoulders / Arms / Hands / Legs / Feet
  steel_spaulders:  {slot: 'shoulders', status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Steel Spaulders (3D mesh)'},
  leather_pauldrons:{slot: 'shoulders', status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  vambraces:        {slot: 'arms',      status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Steel Vambraces (3D mesh)'},
  leather_bracers:  {slot: 'arms',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  gauntlets:        {slot: 'hands',     status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Steel Gauntlets (3D mesh)'},
  wool_gloves:      {slot: 'hands',     status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  mail_chausses:    {slot: 'legs',      status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Armoured Chausses (3D mesh)'},
  wool_hose:        {slot: 'legs',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  riding_boots:     {slot: 'feet',      status: 'modeled',     mesh: 'delmont_knight_realistic.glb', label: 'Armoured Riding Boots (3D mesh)'},
  turnshoes:        {slot: 'feet',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  // Cloak / Surcoat
  heraldic_surcoat: {slot: 'cloak',     status: 'modeled',     mesh: 'procedural:draped_tabard',     label: 'Fitted Heraldic Surcoat (3D skinned cloth)'},
  travel_cloak:     {slot: 'cloak',     status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  // Main hand weapons
  arming_sword:     {slot: 'main',      status: 'modeled',     mesh: 'procedural:arming_sword',      label: 'Steel Arming Sword & Scabbard (3D mesh)'},
  bearded_axe:      {slot: 'main',      status: 'modeled',     mesh: 'mk_axe_bronze.glb',            label: 'Bearded Axe (CC0 3D mesh)'},
  war_spear:        {slot: 'main',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  pollaxe:          {slot: 'main',      status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  // Off hand shields
  heater_shield:    {slot: 'off',       status: 'modeled',     mesh: 'kite_shield_lod1400.glb',      label: 'Heraldic Heater/Kite Shield (3D mesh)'},
  round_shield:     {slot: 'off',       status: 'modeled',     mesh: 'mk_shield_wooden.glb',         label: 'Wooden Round Shield (CC0 3D mesh)'},
  // Accessories
  belt_pouch:       {slot: 'accessory', status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  signet_ring:      {slot: 'accessory', status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'},
  // Mounts
  destrier:         {slot: 'mount',     status: 'modeled',     mesh: 'delmont_horse_realistic.glb',  label: 'Caparisoned Destrier (3D mesh)'},
  palfrey:          {slot: 'mount',     status: 'modeled',     mesh: 'delmont_horse_realistic.glb',  label: 'Riding Palfrey (uses destrier base mesh)'},
});

export function item3dStatus(type) {
  return WARDROBE_3D_ITEMS[type] ?? {slot: null, status: 'no_mesh_yet', mesh: null, label: 'No 3D mesh yet'};
}

// Summarize which equipped slots in an authoritative `worn` map are rendered in 3D vs honestly unmodeled.
export function summarizeWardrobe3dCoverage(worn = {}) {
  const entries = Object.entries(worn ?? {}).filter(([, v]) => Boolean(v));
  const modeled = [], unmodeled = [];
  for (const [slot, item] of entries) {
    const type = item?.type ?? null;
    const info = item3dStatus(type);
    const rec = {slot, type, name: item?.name ?? type ?? slot, ...info};
    if (info.status === 'modeled') modeled.push(rec);
    else unmodeled.push(rec);
  }
  return {
    v: WARDROBE_3D_CATALOG_VERSION,
    totalEquipped: entries.length,
    modeledCount: modeled.length,
    unmodeledCount: unmodeled.length,
    modeled,
    unmodeled,
  };
}
