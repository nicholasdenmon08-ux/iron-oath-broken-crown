// Wardrobe: wearable clothing, armour, weapons, shields and mounts (v0.40 Phase II, workstream C).
// Items live in the existing per-character item store (possessions.js a.items / a.equipment), so they are
// unique, owned, inherited and saved like every other item. This module adds the visible equipment slots,
// the rules that keep combinations coherent, and buying from a settlement market with in-game gold only.
// Protection and weight are shown to the player; they do not yet change battle results (documented).
import {itemTypes, migrateItems, equip} from './possessions.js';
import {transferGold} from './integration.js';

export const SLOTS = ['head', 'torso', 'shoulders', 'arms', 'hands', 'legs', 'feet', 'cloak', 'main', 'off', 'accessory', 'mount'];
export const SLOT_LABEL = {head: 'Head', torso: 'Body', shoulders: 'Shoulders', arms: 'Arms', hands: 'Hands', legs: 'Legs', feet: 'Feet', cloak: 'Cloak or surcoat', main: 'Main hand', off: 'Off hand', accessory: 'Accessory', mount: 'Mount'};
// look: the renderer's part id and material; heraldic items carry the wearer's arms.
// attack: added to the bearer's blows in personal combat only (tactical/party-combat.js); provisional balance.
export const WARDROBE = {
  linen_coif: {slot: 'head', name: 'Linen coif', protection: 1, weight: .2, price: 4, look: {part: 'coif', mat: 'linen'}},
  kettle_hat: {slot: 'head', name: 'Kettle hat', protection: 4, weight: 2, price: 30, look: {part: 'kettle', mat: 'iron'}},
  nasal_helm: {slot: 'head', name: 'Nasal helm', protection: 5, weight: 2.4, price: 40, look: {part: 'nasal', mat: 'steel'}},
  great_helm: {slot: 'head', name: 'Great helm', protection: 7, weight: 4, price: 90, look: {part: 'greathelm', mat: 'steel'}, hidesFace: true},
  wool_tunic: {slot: 'torso', name: 'Wool tunic', protection: 0, weight: .6, price: 5, look: {part: 'tunic', mat: 'wool'}},
  padded_gambeson: {slot: 'torso', name: 'Padded gambeson', protection: 3, weight: 3, price: 25, look: {part: 'gambeson', mat: 'quilted'}},
  mail_hauberk: {slot: 'torso', name: 'Mail hauberk', protection: 6, weight: 10, price: 120, look: {part: 'hauberk', mat: 'mail'}},
  coat_of_plates: {slot: 'torso', name: 'Coat of plates', protection: 8, weight: 12, price: 200, look: {part: 'plates', mat: 'steel'}},
  leather_pauldrons: {slot: 'shoulders', name: 'Leather pauldrons', protection: 2, weight: 1.5, price: 18, look: {part: 'pauldron', mat: 'leather'}},
  steel_spaulders: {slot: 'shoulders', name: 'Steel spaulders', protection: 4, weight: 3, price: 60, look: {part: 'pauldron', mat: 'steel'}},
  leather_bracers: {slot: 'arms', name: 'Leather bracers', protection: 1, weight: .5, price: 8, look: {part: 'bracer', mat: 'leather'}},
  vambraces: {slot: 'arms', name: 'Vambraces', protection: 3, weight: 2, price: 45, look: {part: 'bracer', mat: 'steel'}},
  wool_gloves: {slot: 'hands', name: 'Wool gloves', protection: 0, weight: .1, price: 3, look: {part: 'glove', mat: 'wool'}},
  gauntlets: {slot: 'hands', name: 'Gauntlets', protection: 3, weight: 1.2, price: 50, look: {part: 'glove', mat: 'steel'}},
  wool_hose: {slot: 'legs', name: 'Wool hose', protection: 0, weight: .3, price: 4, look: {part: 'hose', mat: 'wool'}},
  mail_chausses: {slot: 'legs', name: 'Mail chausses', protection: 4, weight: 5, price: 70, look: {part: 'hose', mat: 'mail'}},
  turnshoes: {slot: 'feet', name: 'Turnshoes', protection: 0, weight: .4, price: 4, look: {part: 'shoe', mat: 'leather'}},
  riding_boots: {slot: 'feet', name: 'Riding boots', protection: 1, weight: 1, price: 14, look: {part: 'boot', mat: 'leather'}},
  travel_cloak: {slot: 'cloak', name: 'Travelling cloak', protection: 1, weight: 1.5, price: 10, look: {part: 'cloak', mat: 'wool'}},
  heraldic_surcoat: {slot: 'cloak', name: 'Heraldic surcoat', protection: 0, weight: .7, price: 16, look: {part: 'surcoat', mat: 'linen'}, heraldic: true},
  arming_sword: {slot: 'main', name: 'Arming sword', protection: 0, attack: 5, weight: 1.2, price: 40, hands: 1, look: {part: 'sword', mat: 'steel'}, weapon: 'sword'},
  bearded_axe: {slot: 'main', name: 'Bearded axe', protection: 0, attack: 6, weight: 1.6, price: 28, hands: 1, look: {part: 'axe', mat: 'iron'}, weapon: 'axe'},
  war_spear: {slot: 'main', name: 'War spear', protection: 0, attack: 4, weight: 2, price: 18, hands: 1, look: {part: 'spear', mat: 'ash'}, weapon: 'spear'},
  pollaxe: {slot: 'main', name: 'Pollaxe', protection: 0, attack: 9, weight: 3, price: 70, hands: 2, look: {part: 'pollaxe', mat: 'steel'}, weapon: 'axe'},
  round_shield: {slot: 'off', name: 'Round shield', protection: 3, weight: 4.5, price: 25, look: {part: 'round', mat: 'wood'}, heraldic: true, shield: true},
  heater_shield: {slot: 'off', name: 'Heater shield', protection: 4, weight: 3.5, price: 35, look: {part: 'heater', mat: 'wood'}, heraldic: true, shield: true},
  belt_pouch: {slot: 'accessory', name: 'Belt and pouch', protection: 0, weight: .3, price: 3, look: {part: 'belt', mat: 'leather'}},
  signet_ring: {slot: 'accessory', name: 'Signet ring', protection: 0, weight: 0, price: 45, look: {part: 'ring', mat: 'gold'}},
  palfrey: {slot: 'mount', name: 'Palfrey', protection: 0, weight: 0, price: 150, look: {part: 'horse', mat: 'bay'}, mount: true},
  destrier: {slot: 'mount', name: 'Destrier', protection: 0, weight: 0, price: 320, look: {part: 'horse', mat: 'grey'}, mount: true, heraldic: true},
};
for (const [type, t] of Object.entries(WARDROBE)) itemTypes[type] ??= {slot: t.slot, bonus: 0, wardrobe: true};

// Age for these rules: a recorded age, or adult for canonical authority characters (Sir Rowan has no recorded
// age); anyone else without an age is treated as a minor.
const ageOf = a => a?.age ?? (a?.kind === 'authority' ? 30 : 0);
export const CARRY_LIMIT = 30; // weight a character can wear before refusing more (mounts carry themselves)
const ADULT_ONLY = new Set(['main', 'off', 'mount']);
const need = (v, m) => { if (!v) throw Error(m); };
export function wornWeight(a, without = null) {
  return Object.entries(a.equipment ?? {}).reduce((n, [slot, id]) => slot === without ? n : n + (WARDROBE[a.items?.[id]?.type]?.weight ?? 0), 0);
}

// Why an item cannot be worn, or null. Same rules for the server action and the inventory screen.
export function wearBlock(a, id) {
  const item = a?.items?.[id], t = WARDROBE[item?.type];
  if (!a?.alive) return 'Only the living dress';
  if (!item) return 'You do not own that';
  if (!t) return null; // other items keep their own rules (possessions.js equip)
  if ((item.durability ?? 100) <= 0) return item && t.name + ' is broken';
  if (ADULT_ONLY.has(t.slot) && ageOf(a) < 16) return 'Weapons, shields and war horses are for those of sixteen and over';
  const main = WARDROBE[a.items?.[a.equipment?.main]?.type];
  if (t.slot === 'off' && main?.hands === 2) return main.name + ' needs both hands: put it away first';
  if (wornWeight(a, t.slot) + t.weight > CARRY_LIMIT) return 'Too heavy: ' + Math.round(wornWeight(a, t.slot) + t.weight) + ' of ' + CARRY_LIMIT + ' weight';
  return null;
}
export function wear(w, actorId, id) {
  const a = w.actors[actorId]; migrateItems(a ?? {});
  const why = wearBlock(a, id); need(!why, why);
  const t = WARDROBE[a.items[id].type];
  if (!t) { equip(a, id); return {slot: itemTypes[a.items[id].type]?.slot, equipment: {...a.equipment}}; } // tools, books, keepsakes: their own rules
  a.equipment ??= {};
  if (t.hands === 2 && a.equipment.off) delete a.equipment.off; // a two-handed weapon leaves the shield on the back
  a.equipment[t.slot] = id;
  return {slot: t?.slot, equipment: {...a.equipment}};
}
export function takeOff(w, actorId, slot) {
  const a = w.actors[actorId];
  need(a?.alive && SLOTS.includes(slot) && a.equipment?.[slot], 'Nothing worn there');
  delete a.equipment[slot];
  return {slot, equipment: {...a.equipment}};
}
// Buying at a market: the buyer must be present in a settlement of their kingdom, not marching or captive.
export function buyApparel(w, actorId, type) {
  const a = w.actors[actorId], t = WARDROBE[type];
  need(t, 'Not sold here');
  need(a?.alive && ageOf(a) >= 16, 'Only those of sixteen and over trade at market');
  need(!w.travel?.[actorId] && !w.exploration?.journeys?.[actorId] && !w.warLedger?.captives?.[actorId], 'You must be at a market, not on the road');
  need((a.gold ?? 0) >= t.price, t.name + ' costs ' + t.price + ' gold');
  migrateItems(a);
  const owned = Object.values(a.items).filter(i => i.type === type).length;
  need(owned < 3, 'You already own enough of those');
  transferGold(w, 'actor:' + actorId, 'region:' + a.regionId, t.price, 'market: ' + t.name);
  const id = 'wr-' + actorId + '-' + type + '-' + (w.day ?? 0) + '-' + owned;
  need(!a.items[id], 'Already bought today');
  a.items[id] = {id, type, durability: 100, quality: 50, rarity: 'common', history: [{owner: actorId, event: 'bought', day: w.day ?? 0, region: a.regionId}]};
  return {id, type};
}
export function wardrobeAction(w, actorId, b = {}) {
  if (b.action === 'buy') return buyApparel(w, actorId, b.type);
  if (b.action === 'wear') return wear(w, actorId, b.item);
  if (b.action === 'remove') return takeOff(w, actorId, b.slot);
  throw Error('Unknown wardrobe action');
}

// The illustrated inventory: catalogue with prices, owned wardrobe items with their attributes and whether
// each can be worn now (and why not), current carry weight.
export function wardrobeView(w, actorId) {
  const a = w.actors[actorId]; if (!a) throw Error('Unknown character');
  const equipped = new Set(Object.values(a.equipment ?? {}));
  const owned = Object.values(a.items ?? {}).filter(i => WARDROBE[i.type]).map(i => { const t = WARDROBE[i.type];
    return {id: i.id, type: i.type, name: t.name, slot: t.slot, protection: t.protection, weight: t.weight, hands: t.hands ?? null, durability: i.durability ?? 100, heraldic: !!t.heraldic, worn: equipped.has(i.id), why: equipped.has(i.id) ? null : wearBlock(a, i.id)}; });
  const market = !w.travel?.[actorId] && !w.exploration?.journeys?.[actorId] && !w.warLedger?.captives?.[actorId] && ageOf(a) >= 16;
  return {slots: SLOTS.map(slot => ({slot, label: SLOT_LABEL[slot], item: owned.find(o => o.worn && o.slot === slot)?.id ?? null})),
    owned, weight: Math.round(wornWeight(a) * 10) / 10, limit: CARRY_LIMIT, gold: a.gold ?? 0, market,
    catalogue: Object.entries(WARDROBE).map(([type, t]) => ({type, name: t.name, slot: t.slot, price: t.price, protection: t.protection, weight: t.weight, hands: t.hands ?? null, heraldic: !!t.heraldic, look: t.look}))};
}
