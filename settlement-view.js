// Settlement view (v0.40, graphics-011 / settlements-007). Read-only: describes one canonical place for
// the graphical client — its condition, its real establishments, the adults who live there and who is
// physically present — from the authoritative world. It invents no population: residents are existing
// actors of the region, given a stable home among the region's real settlements by a deterministic
// hash of their id (computed, never stored, so saves are untouched). Minors and concealed heirs are
// never listed. Actions are offered only to a viewer physically present; remote inspection is limited
// to regions the viewer can observe.
import {planRoute} from './travel-network.js';
import {createHash} from 'node:crypto';
import {observedRegions} from './visibility.js';
import {hiddenHeirs} from './heir-privacy.js';
import {settlementProfile} from './settlement-profile.js';
import {houseOf} from './appearance.js';
import {publicEmployment} from './employment.js';
import {publicRelationships} from './relationships.js';
import {townSchedules} from './npc-schedule.js';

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

// Is this character physically in this settlement now? (Its residents, unless away; or anyone whose recorded
// location is the settlement or one of its buildings.) The same rule the people list uses.
export function presentAt(w, actorId, townId) {
  const a = w.actors[actorId], e = w.exploration ?? {}, place = w.geography?.places?.[townId];
  if (!a?.alive || !place || a.regionId !== place.region || w.travel?.[actorId] || e.journeys?.[actorId] || w.warLedger?.captives?.[actorId]) return false;
  const at = settlementOf(w, e.locations?.[actorId]);
  return at ? at.id === townId : residenceOf(w, a) === townId;
}
export const townOf = (w, placeId) => settlementOf(w, placeId)?.id ?? null;

// Where a traveller can eat and sleep: the town's tavern, a monastery's guest house, or directions to the
// nearest tavern by road (the same planner journeys use).
export function hospitality(w, viewerId, place) {
  const g = w.geography.places, inn = Object.values(g).find(p => p.parent === place.id && p.type === 'tavern');
  if (inn) return {tavern: {id: inn.id, name: inn.name}};
  const guest = place.type === 'religious' ? {name: 'Guest house', meal: 2, lodging: 3} : null;
  const towns = Object.values(g).filter(p => p.region === place.region && p.id !== place.id && (p.type === 'city' || p.type === 'village') && g[p.id + '-tavern'])
    .sort((a, b) => Math.hypot(a.x - place.x, a.y - place.y) - Math.hypot(b.x - place.x, b.y - place.y)).slice(0, 4);
  let nearest = null;
  for (const t of towns) { const r = planRoute(w, place.id, t.id, {mode: 'foot'}); if (r && (!nearest || r.days < nearest.days)) nearest = {id: t.id + '-tavern', name: g[t.id + '-tavern'].name, town: t.name, townId: t.id, days: r.days, food: r.food}; }
  return {tavern: null, guestHouse: guest, nearestTavern: nearest};
}
const professionsOf = a => Object.entries(a.professions ?? {}).filter(([, v]) => v?.active).map(([k]) => k);

export function settlementView(w, viewerId, placeId, {hour} = {}) {
  const viewer = w.actors[viewerId];
  if (!viewer?.alive) throw Error('Living traveler required');
  const place = w.geography?.places?.[placeId];
  if (!place || !HOME_WEIGHT[place.type]) throw Error('unknown settlement');
  // Visibility is separate from permission: every canonical settlement is public geography and can be
  // viewed from afar; live intelligence needs observation; local interaction needs physical presence.
  const observed = observedRegions(w, viewerId).has(place.region);
  if (!observed) return remoteView(w, viewerId, place);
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
      professions: professionsOf(a), house: (h => h ? 'House ' + h.replace(/^./, c => c.toUpperCase()) : null)(houseOf(a, w)), requiresConsent: a.kind === 'player' || !!a.accountId || a.id === 'rowan', rank: a.rank ?? 0, employment: (() => { try { return publicEmployment(w, a.id); } catch { return null; } })(), friends: (() => { try { return publicRelationships(w, viewerId, a.id)?.friends ?? []; } catch { return []; } })(), renown: a.renown ?? 0, faith: a.faith ?? null,
      married: !!a.spouse, trust: typeof a.trust === 'object' ? a.trust?.[viewerId] ?? 0 : 0});
  }
  people.sort((x, y) => Number(y.present) - Number(x.present) || y.renown - x.renown || x.name.localeCompare(y.name));
  // Daily life (npc-schedule.js): what each listed person is doing at this hour, from their own simulation.
  // Computed only over the people listed above, so minors and concealed heirs stay out of it.
  const life = townSchedules(w, place, people, hour == null ? {} : {hour});
  for (const p of people) p.schedule = life.schedules[p.id] ?? null;
  const war = Object.entries(w.treaties ?? {}).some(([k, v]) => v === 'war' && k.split(':').includes(place.region)) || !!w.sieges?.[place.region];
  return {
    version: SETTLEMENT_VIEW_VERSION, day: w.day, access: present ? 'present' : 'observed',
    status: present ? 'Currently present' : lastVisitText(w, viewerId, place.id) ?? 'Watching over your own lands',
    public: publicKnowledge(w, viewerId, place), travel: present ? null : travelEstimate(w, viewerId, place), lastVisit: lastVisit(w, viewerId, place.id),
    place: {id: place.id, name: place.name, type: place.type, terrain: place.terrain ?? null, owner: ownerName(place.owner), x: place.x, y: place.y},
    profile: profileOf(w, place), encampment: encampmentAt(w, place),
    region: {id: region.id, name: region.name, ruler: ownerName(region.owner), season: region.season ?? null, weather: typeof region.weather === 'string' ? region.weather : region.weather?.condition ?? region.weather?.kind ?? null /* weather.js stores an object, civilizationTick a string: read both */,
      prosperity: prosperity(region), unrest: region.unrest ?? 0, population: region.population ?? null, war, market: viewer.regionId === region.id ? region.market ?? null : null},
    establishments, hospitality: present ? hospitality(w, viewerId, place) : null,
    viewer: {present, marching: !!w.travel?.[viewerId], sameRegion: viewer.regionId === place.region, location: here?.id ?? null, venue: e.locations?.[viewerId] ?? null, gold: viewer.gold, food: viewer.food, soldiers: viewer.soldiers ?? 0},
    life: {hour: life.hour, phase: life.phase, label: life.label, holyDay: life.holyDay},
    people: people.slice(0, 60), residents: people.filter(p => p.resident).length, presentCount: people.filter(p => p.present).length,
  };
}

// ---- remote viewing: public knowledge only, plus what this viewer personally saw on a past visit ----------
const ancestors = (w, p) => { const out = []; for (let q = p, n = 0; q && n < 8; q = w.geography.places[q.parent], n++) out.push(q); return out; };
export function publicKnowledge(w, viewerId, place) {
  const region = w.regions[place.region], hidden = hiddenHeirs(w, viewerId);
  const landmarks = Object.values(w.geography.places).filter(p => p.parent === place.id && !SETTLEMENT_TYPES.includes(p.type) && p.type !== 'kingdom').map(p => ({id: p.id, name: p.name, type: p.type}));
  const specialisations = [...new Set(ancestors(w, place).flatMap(p => p.resources ?? []))];
  const figure = (id, role) => { const a = w.actors[id]; return a?.alive && !hidden.has(id) && !(a.age < 18) ? {id, name: a.name, role} : null; };
  const figures = [figure(region.owner, 'ruler of ' + region.name), place.owner && place.owner !== region.owner ? figure(place.owner, 'lord of ' + place.name) : null].filter(Boolean);
  for (const a of Object.values(w.actors)) { // notable public figures: nobles and the renowned who call this place home
    if (figures.length >= 6) break;
    if (!a?.alive || a.age < 18 || a.provisionalAge || hidden.has(a.id) || a.id === viewerId || figures.some(f => f.id === a.id) || a.regionId !== place.region) continue;
    if (((a.rank ?? 0) >= 3 || (a.renown ?? 0) >= 50) && residenceOf(w, a) === place.id) figures.push({id: a.id, name: a.name, role: (a.rank ?? 0) >= 3 ? 'noble household' : 'renowned resident'});
  }
  const history = (w.reports ?? []).filter(r => typeof r?.text === 'string' && (r.text.includes(place.name) || r.text.startsWith(region.name + ' '))).slice(-4).map(r => ({day: r.day, text: r.text}));
  return {kingdom: region.name, culture: region.culture ?? region.name, climate: region.climate ?? null, terrain: place.terrain ?? null, ruler: w.actors[region.owner]?.name ?? null, landmarks, figures, specialisations, history};
}
export function lastVisit(w, viewerId, placeId) { const v = w.settlementVisits?.[viewerId]?.[placeId]; return v ? {...v, daysAgo: Math.max(0, w.day - v.day)} : null; }
function lastVisitText(w, viewerId, placeId) { const v = lastVisit(w, viewerId, placeId); return v ? (v.daysAgo === 0 ? 'Visited today' : 'Last visited ' + v.daysAgo + (v.daysAgo === 1 ? ' day ago' : ' days ago')) : null; }
// Persist what a present viewer saw, so later remote views can show it as last known (never live).
export function recordVisit(w, viewerId, view) {
  if (view?.access !== 'present') return;
  const book = (w.settlementVisits ??= {})[viewerId] ??= {};
  book[view.place.id] = {day: w.day, prosperity: view.region.prosperity, weather: view.region.weather, season: view.region.season, residents: view.residents, ruler: view.region.ruler};
}
export function travelEstimate(w, viewerId, place) {
  const a = w.actors[viewerId], from = a.regionId, to = place.region, prev = {[from]: null}, q = [from];
  while (q.length) { const r = q.shift(); if (r === to) break; for (const n of w.regions[r]?.neighbors ?? []) if (!(n in prev)) { prev[n] = r; q.push(n); } }
  if (!(to in prev)) return {reachable: false, reason: 'Journeys on foot stay within your own kingdom. ' + w.regions[to].name + ' is reached with a caravan (Market) or on the march (Military).'};
  const path = []; for (let r = to; r != null; r = prev[r]) path.unshift(r);
  const hops = path.length - 1, travel = Math.max(1, w.regions[from]?.weather?.travel ?? 100);
  // the same road-network plan the journey would use (travel-network.js)
  const loc = w.exploration?.locations?.[viewerId], start = w.geography.places[loc]?.region === from ? loc : from;
  const route = planRoute(w, start, place.id, {mode: 'foot'});
  const days = route?.days ?? Math.max(1, Math.ceil((hops === 0 ? 1 : hops * 3) * 100 / travel));
  return {reachable: true, hops, days, food: route?.food ?? days, toll: route?.toll ?? 0, direct: hops <= 1, via: hops > 1 ? w.regions[path[1]].name : null, weatherSlowed: travel < 100,
    road: route ? {main: route.mainRoad, length: route.length, crossings: route.crossings, passes: route.passes, highestPass: route.highestPass, risks: route.risks.map(r => r.text)} : null};
}
function remoteView(w, viewerId, place) {
  const region = w.regions[place.region], viewer = w.actors[viewerId], last = lastVisit(w, viewerId, place.id);
  const owns = place.owner === viewerId || Object.values(w.estates?.records ?? {}).some(r => r?.owner === viewerId && (r.place === place.id || w.geography.places[r.place]?.parent === place.id));
  return {
    version: SETTLEMENT_VIEW_VERSION, day: w.day, access: 'remote', status: last ? lastVisitText(w, viewerId, place.id) + ' \u00b7 viewing from afar' : 'Viewing from afar',
    place: {id: place.id, name: place.name, type: place.type, terrain: place.terrain ?? null, owner: w.actors[place.owner]?.name ?? null, x: place.x, y: place.y},
    profile: profileOf(w, place), encampment: null, // armies and sieges are military intelligence: never shown from afar
    // Calendar season is public; live weather, prosperity, unrest, markets and wars are intelligence, so only
    // this viewer's own last-known observations are shown, and labelled as such.
    region: {id: region.id, name: region.name, ruler: w.actors[region.owner]?.name ?? null, season: region.season ?? null, weather: null, prosperity: null, unrest: null, population: null, war: null, market: null, culture: region.culture ?? region.name},
    establishments: publicKnowledge(w, viewerId, place).landmarks, public: publicKnowledge(w, viewerId, place), lastVisit: last, travel: travelEstimate(w, viewerId, place),
    remoteActions: [owns ? {label: 'Manage your holdings here', page: 'Estates'} : null, viewer.regionId !== place.region && (region.owner === viewerId || viewer.rank >= 3) ? {label: 'Diplomacy with ' + region.name, page: 'Realm'} : null, {label: 'Trade routes to ' + region.name, page: 'Market'}].filter(Boolean),
    viewer: {present: false, marching: !!w.travel?.[viewerId], sameRegion: viewer.regionId === place.region, location: null, venue: null, gold: viewer.gold, food: viewer.food, soldiers: viewer.soldiers ?? 0},
    people: [], residents: null, presentCount: 0,
  };
}
// Directory of every known settlement in the realm, grouped by kingdom (public geography only).
export function settlementDirectory(w) {
  return Object.values(w.regions).map(r => ({kingdom: r.name, id: r.id, settlements: Object.values(w.geography.places).filter(p => p.region === r.id && SETTLEMENT_TYPES.includes(p.type)).map(p => ({id: p.id, name: p.name, type: p.type, port: p.terrain === 'coast' && p.type !== 'religious' || undefined}))}));
}

// Public, canonical description of what kind of place this is (category, terrain, inherited resources).
export function profileOf(w, place) { return settlementProfile(place, [...new Set(ancestors(w, place).flatMap(p => p.resources ?? []))]); }
// A real siege camp, only from simulation state: w.sieges is per region, so the camp stands before the
// region's seat (its first city), which is where the regional siege is fought.
export function encampmentAt(w, place) {
  const s = w.sieges?.[place.region]; if (!s) return null;
  const seat = Object.values(w.geography.places).find(p => p.region === place.region && p.type === 'city');
  if (seat?.id !== place.id) return null;
  return {kind: 'siege', besieger: w.actors[s.id]?.name ?? 'an army', progress: Math.round(s.progress ?? 0), tactic: s.tactic ?? null, soldiers: w.actors[s.id]?.soldiers ?? null};
}
