// Material production foundation: wood, iron, straw and stone ("rock") with stable IDs and
// building-component IDs.
//
// Zero-impact by default: wood and iron already exist as market goods (economy.js r.market,
// produced by ecology.harvestTimber and production-chain.backgroundIron) and are only described here.
// Straw and stone are NEW and are kept in a separate per-region stockpile (w.society.materials.stock),
// never in r.market, so no existing price (economy.marketPrice) or market loop changes.
// Production of straw/stone only runs when w.society.materials.enabled === true (default false).
import {society} from './society-common.js';
import {ecology} from './ecology.js';

export const MATERIALS = {
  wood: {id: 'wood', name: 'Timber', store: 'market', source: 'forest harvest (ecology.harvestTimber via economy.economicTick)'},
  iron: {id: 'iron', name: 'Iron ore', store: 'market', source: 'mining (production-chain.extractOre, backgroundIron)'},
  straw: {id: 'straw', name: 'Straw', store: 'stockpile', source: 'byproduct of the grain harvest'},
  stone: {id: 'stone', name: 'Stone', aliases: ['rock'], store: 'stockpile', source: 'quarrying in hill and mountain country'}
};
export const COMPONENTS = {
  'timber-frame': {id: 'timber-frame', name: 'Timber frame', inputs: {wood: 4}},
  'plank-floor': {id: 'plank-floor', name: 'Plank floor', inputs: {wood: 2}},
  'iron-fittings': {id: 'iron-fittings', name: 'Iron fittings', inputs: {iron: 2}},
  'thatch-roof': {id: 'thatch-roof', name: 'Thatched roof', inputs: {straw: 6, wood: 1}},
  'stone-foundation': {id: 'stone-foundation', name: 'Stone foundation', inputs: {stone: 8}},
  'rubble-wall': {id: 'rubble-wall', name: 'Rubble wall', inputs: {stone: 5}},
  'daub-wall': {id: 'daub-wall', name: 'Wattle and daub wall', inputs: {wood: 1, straw: 2}}
};
const ALIASES = Object.fromEntries(Object.values(MATERIALS).flatMap(m => [[m.id, m.id], ...(m.aliases ?? []).map(a => [a, m.id])]));
export const resolveMaterial = id => ALIASES[id] ?? null;
export const componentInputs = id => COMPONENTS[id] ? {...COMPONENTS[id].inputs} : null;

const STONY = ['hills', 'hill', 'mountain', 'mountains', 'highland', 'highlands'];
const CAP = 100000;
export function regionalStock(w, regionId) {
  const r = w.regions[regionId], stock = society(w).materials.stock[regionId] ?? {};
  return {wood: r?.market?.wood ?? 0, iron: r?.market?.iron ?? 0, straw: stock.straw ?? 0, stone: stock.stone ?? 0};
}

// Weekly when enabled: straw from harvest (scaled by weather and soil fertility), stone from quarrying places.
export function materialsTick(w) {
  const m = society(w).materials;
  if (!m.enabled || m.lastDay === w.day) return;
  m.lastDay = w.day;
  if (w.day % 7 !== 0) return;
  const quarries = {};
  for (const p of Object.values(w.geography?.places ?? {})) if (p.resources?.includes('stone') || STONY.includes(p.terrain) && p.type === 'site') quarries[p.region] = (quarries[p.region] ?? 0) + 1;
  for (const r of Object.values(w.regions)) {
    const s = m.stock[r.id] ??= {straw: 0, stone: 0};
    const harvest = (r.weather?.harvest ?? 100) / 100, fertility = ecology(r).fertility / 100;
    s.straw = Math.min(CAP, s.straw + Math.floor((r.population ?? 0) / 500 * harvest * fertility));
    // Stone: one load a week per quarrying place (geography resources 'stone' or stony sites), at most 50.
    s.stone = Math.min(CAP, s.stone + Math.min(50, quarries[r.id] ?? 0));
  }
}

// Operator/test switch only; not a player action.
export function setMaterialsEnabled(w, enabled) { if (typeof enabled !== 'boolean') throw Error('invalid flag'); society(w).materials.enabled = enabled; }

export function materialsView(w, id) {
  const a = w.actors[id];
  return {enabled: society(w).materials.enabled, materials: MATERIALS, components: COMPONENTS, local: a?.regionId ? regionalStock(w, a.regionId) : null};
}
