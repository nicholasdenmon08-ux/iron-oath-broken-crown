// Persistent character appearance (v0.40 Phase II, workstream C). One model for portraits, the equipment
// screen, conversations, settlement walking and the atlas. Identity (face, skin, hair, beard, eyes) comes from
// the same deterministic parameters as the existing portraits (settlement-art.js portraitParams), so a
// character keeps the same face everywhere and as they age; only greying, posture and build follow age.
// Worn equipment comes from the server-held a.equipment, never from the client. Heraldry belongs to the house
// (surname), so a family shares arms; a stored a.heraldry (house-arms.js) overrides it for them and their children.
import {portraitParams} from './settlement-art.js';
import {WARDROBE, SLOTS} from './apparel.js';
import {notable} from './tactical/heirlooms.js';

export const APPEARANCE_VERSION = 1;
export const FIGURES = ['man', 'woman'];
export function chooseFigure(w, id, figure) { const a = w.actors[id]; if (!a?.alive || !FIGURES.includes(figure)) throw Error('Choose a figure from the list'); a.figure = figure; return {figure}; }
export const TINCTURES = {or: '#d4a93a', argent: '#e8e4d8', gules: '#a3272a', azure: '#2b4f8c', vert: '#2f6b3a', sable: '#23201d', purpure: '#5e3570'};
export const METALS = ['or', 'argent'], COLOURS = ['gules', 'azure', 'vert', 'sable', 'purpure'];
export const DIVISIONS = ['plain', 'per-pale', 'per-fess', 'per-bend', 'quarterly', 'chevron', 'fess', 'pale', 'saltire', 'cross'];
export const CHARGES = ['none', 'lion', 'eagle', 'tower', 'star', 'crescent', 'boar', 'stag', 'key', 'rose'];
// Regional dress colours and cuts (cultures are canonical kingdom cultures).
const CULTURE = {
  Yamamah: {cloth: ['#c9a26b', '#e3d3b0', '#7f3b2a', '#2f5d6b'], wrap: true, sun: true},
  Ashford: {cloth: ['#5d6f3a', '#8b5a2b', '#a3272a', '#c8b48a'], wrap: false},
  Northreach: {cloth: ['#4a5560', '#7a6a58', '#2b4f8c', '#d8d2c4'], fur: true},
  Valewood: {cloth: ['#3d5a35', '#6b4a2e', '#8c7a3b', '#c2b280'], hood: true},
  Dunmere: {cloth: ['#556b5a', '#7c6f55', '#3c4a54', '#a79a76'], hood: true},
  Westmark: {cloth: ['#2b4f8c', '#e8e4d8', '#7a2e2e', '#4b5d6b'], wrap: false},
};
function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }

// The house a character belongs to: their own recorded house, else the house of their first recorded parent
// (so spelling variants in a family's names never split its arms), else their surname, normalised.
const surname = a => String(a.name ?? a.id).trim().split(/\s+/).at(-1);
const norm = s => s.toLowerCase().replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
export function houseOf(a, w = null) {
  if (a.house ?? a.dynasty) return a.house ?? a.dynasty;
  for (let p = a, hops = 0; p && hops < 6; hops++) { const up = w?.actors?.[p.parentIds?.[0]]; if (!up) return norm(surname(p)); p = up; }
  return norm(surname(a));
}
export function heraldryOf(w, a) {
  for (let p = a, hops = 0; p && hops < 6; p = w?.actors?.[p.parentIds?.[0]], hops++) if (p.heraldry && (p === a || houseOf(p, w) === houseOf(a, w))) return p.heraldry;
  const house = houseOf(a, w), h = hash('arms:' + house), metal = METALS[h % 2], colour = COLOURS[(h >>> 3) % COLOURS.length];
  const field = (h >>> 7) % 2 ? metal : colour, other = field === metal ? colour : metal; // rule of tincture
  return {house, field, other, division: DIVISIONS[(h >>> 11) % DIVISIONS.length], charge: CHARGES[(h >>> 15) % CHARGES.length],
    colours: {field: TINCTURES[field], other: TINCTURES[other]}};
}

const CRAFTED_LOOK = {dueling_blade: {slot: 'main', name: 'Duelling blade', part: 'sword', mat: 'steel'}, heraldic_shield: {slot: 'off', name: 'Heraldic shield', part: 'heater', mat: 'wood', heraldic: true}};
export function appearanceOf(w, actorId) {
  const a = w.actors[actorId]; if (!a) return null;
  const age = a.age ?? 30, p = portraitParams(actorId, {age});
  const region = w.regions?.[a.regionId], culture = region?.culture ?? a.realm ?? 'Ashford', style = CULTURE[culture] ?? CULTURE.Ashford;
  const h = hash('body:' + actorId);
  const worn = {};
  for (const slot of SLOTS) {
    const item = a.items?.[a.equipment?.[slot]], t = WARDROBE[item?.type];
    if (t) worn[slot] = {item: item.id, type: item.type, name: t.name, part: t.look.part, mat: t.look.mat, heraldic: !!t.heraldic, hands: t.hands ?? null, worn: (item.durability ?? 100) < 35, storied: notable(item)};
  }
  // Crafted combat pieces (possessions.js craftCatalog, equipped in the 'combat' slot) are visible too: a duelling
  // blade in the hand, a heraldic shield on the arm, unless a wardrobe item already fills that place.
  { const item = a.items?.[a.equipment?.combat], c = CRAFTED_LOOK[item?.type];
    if (c && !worn[c.slot] && (item.durability ?? 100) > 0) worn[c.slot] = {item: item.id, type: item.type, name: c.name, part: c.part, mat: c.mat, heraldic: !!c.heraldic, hands: 1, worn: (item.durability ?? 100) < 35, storied: notable(item)}; }
  return {
    version: APPEARANCE_VERSION, id: actorId, name: a.name, figure: FIGURES.includes(a.figure) ? a.figure : a.kind === 'player' ? 'man' : null, // players choose; nobody else's is guessed
    identity: {skin: p.skin, hair: p.hair, hairStyle: p.hairStyle, beard: (age >= 17 ? p.beard : -1), eyes: p.eyes, face: p.face, jaw: p.jaw, nose: p.nose, brow: p.brow},
    body: {age, stage: age < 13 ? 'child' : age < 18 ? 'youth' : age < 55 ? 'adult' : 'elder', build: ['slight', 'average', 'sturdy', 'broad'][h % 4], height: .94 + ((h >>> 4) % 13) / 100,
      stoop: age >= 65 ? Math.min(.08, (age - 65) / 250) : 0, scars: (a.scars ?? []).slice(0, 4)},
    culture, dress: {cloth: style.cloth[(h >>> 8) % style.cloth.length], trim: style.cloth[(h >>> 12) % style.cloth.length], wrap: !!style.wrap, fur: !!style.fur, hood: !!style.hood},
    heraldry: heraldryOf(w, a), worn,
    mounted: !!worn.mount,
  };
}

// What anyone standing with this character sees: figure, dress and arms, without item ids or anything else.
export function publicLook(w, id) {
  const a = appearanceOf(w, id); if (!a) return null; const {house, field, other, division, charge, colours} = a.heraldry;
  return {figure: a.figure, worn: Object.fromEntries(Object.entries(a.worn).map(([slot, x]) => [slot, {type: x.type, part: x.part, mat: x.mat, heraldic: x.heraldic}])), heraldry: {house, field, other, division, charge, colours}};
}

// Who may see whose appearance: yourself; otherwise living adults in your own kingdom who are not concealed
// from you (heir-privacy.js). Appearance shows what others could see in person, nothing more.
import {hiddenHeirs} from './heir-privacy.js';
export function visibleAppearance(w, viewerId, targetId = viewerId) {
  const v = w.actors[viewerId], t = w.actors[targetId];
  if (!v || !t) throw Error('Not visible');
  if (targetId !== viewerId) {
    const hidden = hiddenHeirs(w, viewerId);
    if (!t.alive || (t.age ?? 0) < 18 || t.regionId !== v.regionId || hidden?.has?.(targetId)) throw Error('Not visible');
  }
  return appearanceOf(w, targetId);
}
