// Settlement view (v0.40, graphics-011 / settlements-007). Read-only: describes one canonical place for
// the graphical client — its condition, its real establishments, the adults who live there and who is
// physically present — from the authoritative world. It invents no population: residents are existing
// actors of the region, given a stable home among the region's real settlements by a deterministic
// hash of their id (computed, never stored, so saves are untouched). Minors and concealed heirs are
// never listed. Actions are offered only to a viewer physically present; remote inspection is limited
// to regions the viewer can observe.
import {createHash} from 'node:crypto';
import {observedRegions} from './visibility.js';
import {hiddenHeirs} from './heir-privacy.js';

export const SETTLEMENT_VIEW_VERSION = 1;
const HOME_WEIGHT = {city: 20, fiefdom: 3, fortress: 2, village: 1, religious: 1};
export const SETTLEMENT_TYPES = Object.keys(HOME_WEIGHT);
const homes = new WeakMap();

const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;

function homeTable(w) {
  const g = w.geography; let t = homes.get(g);
  if (t) return t;
  t = new Map();
  for (const p of Object.values(g?.places ?? {})) {
    if (!HOME_WEIGHT[p.type]) continue;
    const list = t.get(p.region) ?? {places: [], total: 0};
    list.total += HOME_WEIGHT[p.type]; list.places.push([list.total, p.id]);
    t.set(p.region, list);
  }
  for (const list of t.values()) list.places.sort((a, b) => a[0] - b[0]);
  homes.set(g, t);
  return t;
}

// Stable home settlement for an actor in their current region (changes only if they move region).
export function residenceOf(w, actor) {
  const list = homeTable(w).get(actor?.regionId);
  if (!list) return null;
  const x = hash(actor.id + ':' + actor.regionId) * list.total;
  let lo = 0, hi = list.places.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list.places[mid][0] > x) hi = mid; else lo = mid + 1; }
  return list.places[lo][1];
}

const settlementOf = (w, placeId) => { const p = w.geography?.places?.[placeId]; return p?.parent && !HOME_WEIGHT[p.type] ? w.geography.places[p.parent] ?? p : p; };

export function prosperity(r) {
  const food = (r.foodSupply ?? 0) / Math.max(1, r.foodDemand ?? 1), unrest = r.unrest ?? 0;
  if (food < .8 || unrest >= 60) return 'struggling';
  if (food >= 2 && unrest < 20 && (r.infrastructure ?? 0) >= 50) return 'thriving';
  return 'steady';
}

const professionsOf = a => Object.entries(a.professions ?? {}).filter(([, v]) => v?.active).map(([k]) => k);

export function settlementView(w, viewerId, placeId) {
  const viewer = w.actors[viewerId];
  if (!viewer?.alive) throw Error('Living traveler required');
  const place = w.geography?.places?.[placeId];
  if (!place || !HOME_WEIGHT[place.type]) throw Error('unknown settlement');
  if (!observedRegions(w, viewerId).has(place.region)) throw Error('settlement not observed');
  const region = w.regions[place.region], hidden = hiddenHeirs(w, viewerId), e = w.exploration ?? {locations: {}, journeys: {}};
  const here = settlementOf(w, e.locations?.[viewerId]);
  const present = here?.id === place.id && viewer.regionId === place.region && !w.travel?.[viewerId] && !e.journeys?.[viewerId];
  const ownerName = id => id ? (w.actors[id]?.name ?? null) : null;
  const establishments = Object.values(w.geography.places).filter(p => p.parent === place.id && !SETTLEMENT_TYPES.includes(p.type) && p.type !== 'kingdom').map(p => ({id: p.id, name: p.name, type: p.type}));
  const people = [];
  for (const a of Object.values(w.actors)) {
    if (!a?.alive || a.age < 18 || a.provisionalAge || a.id === viewerId || hidden.has(a.id) || !['npc', 'player'].includes(a.kind) || a.regionId !== place.region) continue;
    const at = settlementOf(w, e.locations?.[a.id]);
    const resident = residenceOf(w, a) === place.id;
    const isHere = at ? at.id === place.id : resident;
    if (!resident && !isHere) continue;
    const away = !!(w.travel?.[a.id] || e.journeys?.[a.id] || w.warLedger?.captives?.[a.id]);
    people.push({id: a.id, name: a.name, age: a.age, kind: a.kind === 'player' ? 'player' : 'npc', resident, present: isHere && !away,
      venue: e.locations?.[a.id] && e.locations[a.id] !== place.id ? e.locations[a.id] : null,
      professions: professionsOf(a), rank: a.rank ?? 0, renown: a.renown ?? 0, faith: a.faith ?? null,
      married: !!a.spouse, trust: typeof a.trust === 'object' ? a.trust?.[viewerId] ?? 0 : 0});
  }
  people.sort((x, y) => Number(y.present) - Number(x.present) || y.renown - x.renown || x.name.localeCompare(y.name));
  const war = Object.entries(w.treaties ?? {}).some(([k, v]) => v === 'war' && k.split(':').includes(place.region)) || !!w.sieges?.[place.region];
  return {
    version: SETTLEMENT_VIEW_VERSION, day: w.day,
    place: {id: place.id, name: place.name, type: place.type, terrain: place.terrain ?? null, owner: ownerName(place.owner), x: place.x, y: place.y},
    region: {id: region.id, name: region.name, ruler: ownerName(region.owner), season: region.season ?? null, weather: typeof region.weather === 'string' ? region.weather : region.weather?.condition ?? region.weather?.kind ?? null /* weather.js stores an object, civilizationTick a string: read both */,
      prosperity: prosperity(region), unrest: region.unrest ?? 0, population: region.population ?? null, war, market: viewer.regionId === region.id ? region.market ?? null : null},
    establishments,
    viewer: {present, marching: !!w.travel?.[viewerId], sameRegion: viewer.regionId === place.region, location: here?.id ?? null, venue: e.locations?.[viewerId] ?? null, gold: viewer.gold, food: viewer.food, soldiers: viewer.soldiers ?? 0},
    people: people.slice(0, 60), residents: people.filter(p => p.resident).length, presentCount: people.filter(p => p.present).length,
  };
}
