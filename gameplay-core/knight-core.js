// gameplay-core/knight-core.js: rc-58 TRIMMED port of lane #42/#46 (d197e13). Only what the 2D knight (knight-2d.js) needs:
// the arms painter (bannerPlan / tabardPlan, crosses refused), the equipment contract (visualLayers: ONLY equipped slots
// draw, nothing is written) and the neutral marker profile. The three.js helpers, prop fits, walk clip and planar UVs of
// the 3D stack are NOT in this RC. Pure functions, no imports, no world data.
export const KNIGHT_OVERLAY = Object.freeze({w: 128, h: 224});
export const DELMONT_ARMS = Object.freeze({house: 'delmont', field: 'argent', other: 'sable', division: 'fess', charge: 'crescent', colours: Object.freeze({field: '#e8e4d8', other: '#23201d'})});
export function bannerPlan(arms, w = 1, h = 1) {
  if (/cross|saltire/.test(arms?.division ?? '') || /cross/.test(arms?.charge ?? '')) throw Error('no crosses on the slice banners');
  const f = arms.colours.field, o = arms.colours.other;
  return {field: f, fess: arms.division === 'fess' ? {y: h * .38, h: h * .24, colour: o} : null, pale: arms.division === 'pale' ? {x: w * .38, w: w * .24, colour: o} : null, charge: arms.charge && arms.charge !== 'none' ? {kind: arms.charge, cx: w / 2, cy: h * .19, r: Math.min(w * .26, h * .17), colour: o} : null, tail: h * .1};
}
// The tabard's arms as a paint plan (bannerPlan), or a neutral argent cloth with the reason when the arms cannot be drawn
// honestly (a cross is refused; a charge other than the crescent is not drawn and is reported).
export function tabardPlan(arms, w = KNIGHT_OVERLAY.w, h = KNIGHT_OVERLAY.h) {
  try { const P = bannerPlan(arms, w, h); return {...P, house: arms.house ?? null, drawn: {division: !!(P.fess || P.pale) || arms.division === 'plain', charge: P.charge?.kind === 'crescent' || !P.charge}, neutral: false}; }
  catch (e) { return {field: '#d8d2c4', fess: null, pale: null, charge: null, house: arms?.house ?? null, drawn: {division: false, charge: false}, neutral: true, why: e.message}; }
}
// The equipment contract. Visual layers resolve ONLY from what the actor has EQUIPPED (appearance.js appearanceOf(...)
// .worn, keyed by apparel.js SLOTS) and from their allegiance, never from what they own: an item in the inventory that is
// not equipped draws nothing, and nothing here writes to the actor (the inputs may be frozen).
//   armour <- worn.torso, helmet <- worn.head, weapon <- worn.main, shield <- worn.off, cloak <- worn.cloak
//   arms   <- allegiance.arms (the house the actor serves or bears, when given) else look.heraldry (their own house)
// For the fused Hyper3D knight: armour and helmet are baked into the mesh (always drawn, cannot be hidden: the gap is
// recorded); the tabard is part of that fused armour and always carries the resolved arms; the weapon and the shield are
// separate props shown only when the slot is filled with a part they can stand in for.
export const EQUIP_LAYERS = Object.freeze(['armour', 'helmet', 'weapon', 'shield', 'cloak']);
const LAYER_SLOT = Object.freeze({armour: 'torso', helmet: 'head', weapon: 'main', shield: 'off', cloak: 'cloak'});
const PROP_FOR = Object.freeze({weapon: Object.freeze({sword: 'slice:g6-prop:sword_g6'}), shield: Object.freeze({heater: 'slice:polyhaven-shield:kite_shield_lod1400', round: 'slice:polyhaven-shield:kite_shield_lod1400'})});
export function visualLayers(look, {allegiance = null, rig = 'hyper3d-fused'} = {}) {
  const worn = look?.worn ?? {}, arms = allegiance?.arms ?? look?.heraldry ?? null, layers = {};
  for (const layer of EQUIP_LAYERS) {
    const slot = LAYER_SLOT[layer], w = Object.hasOwn(worn, slot) ? worn[slot] : null, from = w ? {slot, item: w.item ?? null, type: w.type ?? null, part: w.part ?? null} : null;
    if (rig === 'hyper3d-fused' && (layer === 'armour' || layer === 'helmet')) { layers[layer] = {show: true, fused: true, from, gap: 'fused into the knight mesh: needs its own mesh to follow the slot'}; continue; }
    if (layer === 'cloak') { layers[layer] = {show: !!w, from, prop: null, gap: w ? 'no cloak mesh yet' : null}; continue; }
    const prop = w ? PROP_FOR[layer]?.[w.part] ?? null : null;
    layers[layer] = {show: !!prop, from, prop, heraldic: layer === 'shield' && !!w?.heraldic, gap: w && !prop ? `no ${w.part} prop yet` : null};
  }
  return {rig, arms: arms ? {house: arms.house ?? null, source: allegiance?.arms ? 'allegiance' : 'own', arms} : null, tabard: {show: rig === 'hyper3d-fused', arms: arms ? tabardPlan(arms) : null}, layers};
}
// ---------- the neutral marker (lane #9b): never a knight, never character art ----------
export const NEUTRAL_FIGURE = Object.freeze({
  kind: 'neutral-marker', status: 'PROVISIONAL', colour: 0x8c8477, height: 1.7,
  tag: 'neutral placeholder \u2014 figure not recorded',
  // the cloak's lathe profile [radius, height] (metres, from the ground up) and the hood (a sphere: centre height, radius)
  profile: Object.freeze([[0, 0], [.34, 0], [.3, .35], [.24, .85], [.2, 1.2], [.2, 1.34], [.12, 1.42], [0, 1.42]].map(p => Object.freeze(p))),
  hood: Object.freeze({y: 1.5, r: .15}),
});
// The name tag over a neutral marker: the shown name, then what the marker is.
export const neutralTag = person => `${String(person?.label ?? '').trim() || 'Someone'} \u00b7 ${NEUTRAL_FIGURE.tag}`;
