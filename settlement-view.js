// Settlement view (v0.40, graphics-011 / settlements-007). Read-only: describes one canonical place for
// the graphical client — its condition, its real establishments, the adults who live there and who is
// physically present — from the authoritative world. It invents no population: residents are existing
// actors of the region, given a stable home among the region's real settlements by a deterministic
// hash of their id (computed, never stored, so saves are untouched). Minors and concealed heirs are
// never listed. Actions are offered only to a viewer physically present; remote inspection is limited
// to regions the viewer can observe.
import {socialTrust} from './trust-store.js';
import {planRoute} from './travel-network.js';
import {createHash} from 'node:crypto';
import {observedRegions} from './visibility.js';
import {hiddenHeirs} from './heir-privacy.js';
import {settlementProfile} from './settlement-profile.js';
import {placeView} from './population.js';
import {houseOf, heraldryOf} from './appearance.js';
// The settlement lord's canonical arms (appearance.js heraldryOf), shown on its hall and keep in the town view (lane
// 34d): the place's own lord, else the region's ruler who holds it. Public, like the names already in this view.
// Lane 39-QA: only the heraldry fields the arms drawing uses, and never a concealed heir (heir-privacy.js), whoever asks:
// the same arms for every viewer, nothing else from the actor or the stored heraldry object rides along.
const ARMS_FIELDS = ['house', 'field', 'other', 'division', 'charge'];
const seatArms = (w, place) => {
  const hidden = hiddenHeirs(w, null), lord = [place.owner, w.regions?.[place.region]?.owner].map(id => id && w.actors[id]).find(a => a?.alive && !hidden.has(a.id));
  if (!lord) return null;
  const h = heraldryOf(w, lord), arms = {};
  for (const k of ARMS_FIELDS) if (h[k] != null) arms[k] = h[k];
  arms.colours = {field: h.colours?.field ?? null, other: h.colours?.other ?? null}; arms.of = lord.name;
  return arms;
};
import {publicEmployment} from './employment.js';
import {publicRelationships} from './relationships.js';
import {townSchedules, townBuildings, hourOf, phaseOf} from './npc-schedule.js';
import {lateNightView, executeTavernMidnight} from './tavern-midnight.js';
import {currentEmployment} from './employment.js';
// westmark.js `courtiers` (not imported: westmark.js pulls in engine.js and would close an import cycle via catalog.js)
const WESTMARK_COURTIERS = ['npc-5-2', 'npc-5-3', 'npc-5-4'];
import {displayName, occupationOf, humanize} from './npc-identity.js';
// Whether someone will talk with you, and why not: conversation-access.js decides (owner canon A and B,
// 2026-12-20) and tavernConversation in social-memory.js enforces the same decision. The trust reading below
// mirrors social-memory's socialTrust; it lives here so this module stays free of an import cycle.
import {conversationAccess, TALK_TRUST} from './conversation-access.js';
export {TALK_TRUST};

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

// Seats (mailbox task #4): a settlement's lord or governor lives at it, and its commander keeps their post
// there, instead of wherever the residence hash would put them. Read from canonical geography (owner, governor,
// commander), so Lord Delmont lives in Castle Delmont and Ser Aldric McCray commands from it. Computed, never
// stored; rebuilt each game day or when the geography object changes.
const SEAT_RANK = {fortress: 0, fiefdom: 1, city: 2, religious: 3, village: 4};
const seats = new WeakMap();
export function seatIndex(w) {
  const g = w.geography; let t = seats.get(g);
  if (t && t.day === w.day && t.rev === w.castleRev) return t.map;
  const map = new Map(), better = (id, p, rank) => { const o = map.get(id); if (!o || rank < o.rank || (rank === o.rank && p.id < o.place)) map.set(id, {place: p.id, region: p.region, rank}); };
  for (const p of Object.values(g?.places ?? {})) {
    if (!HOME_WEIGHT[p.type]) continue;
    for (const id of new Set([p.owner, p.governor].filter(Boolean))) better(id, p, SEAT_RANK[p.type]);
    if (p.commander) better(p.commander, p, 10 + SEAT_RANK[p.type]); // a command is a post, a lordship a home
  }
  // a castle's household lives at the castle (castles.js), from the day they arrive to take up the post
  for (const [place, c] of Object.entries(w.castles ?? {})) if (g.places[place]) for (const q of [...Object.values(c.posts), ...c.guards ?? []]) if (q.arrives <= w.day) better(q.id, g.places[place], 5);
  seats.set(g, {day: w.day, rev: w.castleRev, map});
  return map;
}
const seatOf = (w, actor) => { const s = seatIndex(w).get(actor?.id); return s && s.region === actor.regionId ? s.place : null; };

// Stable home settlement for an actor in their current region (changes only if they move region).
export function residenceOf(w, actor) {
  const seat = seatOf(w, actor);
  if (seat) return seat;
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
// Where this character is, in one value every settlement label and entry check uses. here: in this settlement (or on open ground
// in a kingdom, with no settlement); road and march: nowhere until they arrive.
export function whereabouts(w, id) {
  const a = w.actors[id], e = w.exploration ?? {}, g = w.geography?.places ?? {}; if (!a?.alive) return {state: 'gone'};
  if (w.warLedger?.captives?.[id]) return {state: 'captive'};
  const t = w.travel?.[id], j = e.journeys?.[id];
  if (t) return {state: 'march', to: {id: t.destination ?? null, name: w.regions[t.destination]?.name ?? null}};
  if (j) return {state: 'road', to: {id: j.destination, name: g[j.destination]?.name ?? null}, days: Math.max(0, (j.due ?? w.day) - w.day)};
  const at = settlementOf(w, e.locations?.[id]), town = at && at.region === a.regionId && HOME_WEIGHT[at.type] ? at : null;
  return {state: 'here', place: town ? {id: town.id, name: town.name, type: town.type} : null, region: {id: a.regionId, name: w.regions[a.regionId]?.name ?? null}};
}
export const standsIn = (w, id, placeIds) => { const at = whereabouts(w, id); return at.state === 'here' && !!at.place && placeIds.includes(at.place.id); };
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

// Duty (mailbox task #4): where someone's real obligations take them during working hours, when that is not
// where they live. Only from simulation records: a household employment contract (employment.js) serves at the
// employer's home, an office of state (governance.js appointments, geography offices) at the appointing lord's
// seat, and the Westmark courtiers (westmark.js) attend their lord's court in the afternoons. Nobody is invented
// or moved: this says which building of which town their working hours are spent in.
const WORK_PHASES = ['morning', 'midday', 'afternoon'];
const OFFICE_TITLE = {steward: 'Steward', marshal: 'Marshal', chancellor: 'Chancellor', spymaster: 'Councillor', castellan: 'Castellan', regent: 'Regent'};
const CASTLE_DUTY = {steward: ['Steward', 'keep', 'keeping the accounts and the stores in the keep', 'household'], captain: ['Captain of the guard', 'barracks', 'drilling the guard at the barracks', 'soldier'], stablemaster: ['Stablemaster', 'stable', 'seeing to the horses in the stables', 'household'], servant: ['Household servant', 'keep', 'serving the household in the keep', 'household']};
export function dutyOf(w, a) {
  if (!a?.alive) return null;
  const hall = town => { const p = w.geography?.places?.[town], B = p ? townBuildings(w, p) : {}; return B.keep ? 'keep' : B.hall ? 'hall' : null; };
  const at = (lordId, fields) => { const lord = w.actors[lordId]; if (!lord?.alive || lord.regionId !== a.regionId) return null; const town = residenceOf(w, lord), kind = town && hall(town); return kind ? {town, at: kind, lord: lordId, lordName: lord.name, ...fields(kind, lord)} : null; };
  // a lord at their own seat governs from its keep or hall in working hours
  const seat = seatOf(w, a), seatPlace = seat && w.geography.places[seat];
  if (seatPlace && (seatPlace.owner === a.id || seatPlace.governor === a.id) && (a.rank ?? 0) >= 2) { const kind = hall(seat); if (kind) return {town: seat, at: kind, lord: a.id, lordName: a.name, role: 'Lord of ' + seatPlace.name, activity: 'holding court in the ' + kind, calling: 'diplomat', phases: ['morning', 'afternoon']}; }
  // a post in a castle's household (castles.js): the castle is both their home and their work
  const castle = seatPlace?.type === 'fortress' && w.castles?.[seat], role = castle && Object.keys(castle.posts).find(r => castle.posts[r].id === a.id);
  if (role) { const [title, at_, activity, calling] = CASTLE_DUTY[role], B = townBuildings(w, seatPlace), lord = [seatPlace.owner, seatPlace.governor, w.regions[a.regionId]?.owner].find(x => w.actors[x]?.alive) ?? null;
    return {town: seat, at: B[at_] ? at_ : hall(seat), lord, lordName: w.actors[lord]?.name ?? null, role: (role === 'steward' && !(seatPlace.owner || seatPlace.governor) ? 'Castellan' : title) + ' of ' + seatPlace.name, activity, calling, phases: WORK_PHASES}; }
  if (castle && castle.guards?.some(g => g.id === a.id)) { const B = townBuildings(w, seatPlace), lord = [seatPlace.owner, seatPlace.governor, w.regions[a.regionId]?.owner].find(x => w.actors[x]?.alive) ?? null;
    return {town: seat, at: B.barracks ? 'barracks' : hall(seat), lord, lordName: w.actors[lord]?.name ?? null, role: 'Guard of ' + seatPlace.name, activity: 'standing watch with the castle guard', calling: 'soldier', phases: WORK_PHASES}; }
  // an office of state, at the seat of the lord who granted it (spymasters keep their cover: they are 'councillors')
  for (const x of Object.values(w.governance?.appointments ?? {})) if (x?.advisor === a.id && x.status === 'active') {
    const d = at(x.ruler, (kind) => ({role: (OFFICE_TITLE[x.office] ?? 'Officer') + ' of ' + (w.regions[x.region]?.name ?? 'the realm'), activity: x.office === 'steward' ? 'keeping the accounts and the household in the ' + kind : 'at council in the ' + kind, calling: 'household', phases: WORK_PHASES}));
    if (d) return d;
  }
  for (const o of Object.values(w.geography?.offices ?? {})) if (o?.holder === a.id && o.appointingLord && o.appointingLord !== a.id) {
    const d = at(o.appointingLord, kind => ({role: o.title, activity: 'attending ' + w.actors[o.appointingLord].name + ' in the ' + kind, calling: 'diplomat', phases: WORK_PHASES}));
    if (d) return d;
  }
  const job = currentEmployment(w, a.id);
  if (job?.employer?.type === 'household' && job.employer.id !== a.id) {
    const martial = job.profession === 'soldier' || job.profession === 'swordsman';
    const d = at(job.employer.id, (kind, lord) => {
      const B = townBuildings(w, w.geography.places[residenceOf(w, lord)]), post = martial ? (B.barracks ? 'barracks' : kind) : kind;
      return {at: post, role: (martial ? 'Man-at-arms of ' : 'In service to ') + lord.name, activity: martial ? (post === 'barracks' ? 'on duty with ' + lord.name + '\u2019s guard at the barracks' : 'standing guard in the ' + post) : 'serving ' + lord.name + '\u2019s household in the ' + post, calling: martial ? job.profession : 'household', phases: WORK_PHASES};
    });
    if (d) return d;
  }
  if (WESTMARK_COURTIERS.includes(a.id) && w.westmarkCourt) {
    const lord = Object.values(w.geography?.offices ?? {}).find(o => o?.region === a.regionId && o.appointingLord)?.appointingLord;
    const d = lord && lord !== a.id && at(lord, kind => ({role: 'Courtier of ' + w.actors[lord].name, activity: 'at court in the ' + kind, calling: 'diplomat', phases: ['afternoon'], court: true}));
    if (d) return d;
  }
  return null;
}
const WHEN = phases => phases.length === 1 ? 'in the ' + phases[0] : 'from morning until the end of the afternoon';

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
  const people = [], hourNow = hour ?? hourOf(w), phaseNow = phaseOf(hourNow), holyDay = (w.day ?? 0) % 7 === 0;
  for (const a of Object.values(w.actors)) {
    if (!a?.alive || a.age < 18 || a.provisionalAge || a.id === viewerId || hidden.has(a.id) || !['npc', 'player'].includes(a.kind) || a.regionId !== place.region) continue;
    const at = settlementOf(w, e.locations?.[a.id]);
    const home = residenceOf(w, a), resident = home === place.id;
    // duty elsewhere (or here) during working hours: only for people the simulation is running (not players)
    const duty = a.kind === 'npc' && !at ? dutyOf(w, a) : null, onDuty = !!duty && duty.phases.includes(phaseNow) && !(duty.court && holyDay) && (a.health ?? 100) >= 35 && a.injured !== true;
    const comesHere = !!duty && duty.town === place.id && duty.town !== home;
    const isHere = at ? at.id === place.id : onDuty && duty.town !== home ? duty.town === place.id : resident;
    if (!resident && !isHere && !comesHere) continue;
    const away = !!(w.travel?.[a.id] || e.journeys?.[a.id] || w.warLedger?.captives?.[a.id]);
    const name = displayName(w, a), dutyView = duty ? {town: duty.town, townName: w.geography.places[duty.town]?.name ?? null, at: duty.at, role: duty.role, activity: duty.activity, calling: duty.calling, when: WHEN(duty.phases), phases: duty.phases, onDuty} : null;
    const met = viewer.travelContacts?.[a.id];
    people.push({id: a.id, name, age: a.age, kind: a.kind === 'player' ? 'player' : 'npc', resident, present: isHere && !away, duty: dutyView, commuter: comesHere,
      occupation: occupationOf(w, a, {role: dutyView?.role ?? (place.owner === a.id || place.governor === a.id ? (a.rank ?? 0) >= 3 ? 'Lord of ' + place.name : 'Holder of ' + place.name : w.geography.places[place.id]?.commander === a.id ? 'Commander of ' + place.name : null), professions: professionsOf(a)}),
      acquaintance: met ? {meetings: met.meetings ?? 0, lastDay: met.lastDay ?? null, talkedToday: met.conversationDay === w.day} : null,
      venue: e.locations?.[a.id] && e.locations[a.id] !== place.id ? e.locations[a.id] : null,
      professions: professionsOf(a), house: (h => h ? 'House ' + h.replace(/^./, c => c.toUpperCase()) : null)(houseOf(a, w)), requiresConsent: a.kind === 'player' || !!a.accountId || a.id === 'rowan', rank: a.rank ?? 0, employment: (() => { try { const j = publicEmployment(w, a.id); return j && typeof j.employer === 'string' ? {...j, employer: humanize(w, j.employer)} : j; } catch { return null; } })(), friends: (() => { try { return (publicRelationships(w, viewerId, a.id)?.friends ?? []).map(f => f && typeof f === 'object' && w.actors[f.id] ? {...f, name: displayName(w, w.actors[f.id])} : f); } catch { return []; } })(), renown: a.renown ?? 0, faith: a.faith ?? null,
      married: !!a.spouse, trust: typeof a.trust === 'object' ? a.trust?.[viewerId] ?? 0 : 0,
      // whether speaking is possible now, and why not (the same rule tavernConversation applies)
      talk: a.id === viewerId ? null : (t => (c => ({trust: t, needed: c.needed, today: met?.conversationDay === w.day, minor: (a.age ?? 0) < 18 || (viewer.age ?? 18) < 18,
        allowed: c.allowed, tier: c.tier, code: c.code, reason: c.reason, relation: c.relation ?? null, address: c.address ?? null}))(conversationAccess(w, viewerId, a.id, {residence: residenceOf})))(Math.round(socialTrust(a, viewerId)))});
  }
  people.sort((x, y) => Number(y.present) - Number(x.present) || y.renown - x.renown || x.name.localeCompare(y.name));
  // Daily life (npc-schedule.js): what each listed person is doing at this hour, from their own simulation.
  // Computed only over the people listed above, so minors and concealed heirs stay out of it.
  const life = townSchedules(w, place, people, hour == null ? {} : {hour});
  for (const p of people) {
    p.schedule = life.schedules[p.id] ?? null;
    if (life.tavern?.keeper?.id === p.id) {
      p.tavernDuty = life.tavern.keeper.substitute ? 'substitute' : 'keeper';
      if (!p.occupation || p.occupation === 'Townsperson') p.occupation = life.tavern.keeper.substitute ? 'Duty Substitute Innkeeper' : 'Innkeeper of ' + life.tavern.name;
    }
  }
  const tavernOut = life.tavern ? {
    ...life.tavern,
    lateNight: lateNightView(w, viewerId, place, life.tavern, {hour: life.hour, residence: residenceOf}),
  } : null;
  let shownPeople = people.slice(0, 60);
  const pinnedIds = [life.tavern?.keeper?.id, ...(life.tavern?.lateNightPatrons ?? []).map(x => x.id)].filter(Boolean);
  for (const pid of pinnedIds) {
    if (!shownPeople.some(p => p.id === pid)) {
      const hit = people.find(p => p.id === pid);
      if (hit) shownPeople = [...shownPeople.slice(0, 59), hit];
    }
  }
  const hosp = present ? hospitality(w, viewerId, place) : null;
  if (hosp?.tavern && tavernOut) {
    hosp.tavern = {...hosp.tavern, open: tavernOut.open, status: tavernOut.status, hoursLabel: tavernOut.hoursLabel, closedReason: tavernOut.closedReason, keeper: tavernOut.keeper, lateNight: tavernOut.lateNight};
  }
  const war = Object.entries(w.treaties ?? {}).some(([k, v]) => v === 'war' && k.split(':').includes(place.region)) || !!w.sieges?.[place.region];
  return {
    version: SETTLEMENT_VIEW_VERSION, day: w.day, access: present ? 'present' : 'observed',
    status: present ? 'Currently present' : lastVisitText(w, viewerId, place.id) ?? 'Watching over your own lands',
    public: publicKnowledge(w, viewerId, place), travel: present ? null : travelEstimate(w, viewerId, place), lastVisit: lastVisit(w, viewerId, place.id),
    place: {id: place.id, name: place.name, type: place.type, terrain: place.terrain ?? null, owner: ownerName(place.owner), arms: seatArms(w, place), x: place.x, y: place.y},
    profile: profileOf(w, place), encampment: encampmentAt(w, place), inhabitants: placeView(w, place.id),
    region: {id: region.id, name: region.name, ruler: ownerName(region.owner), season: region.season ?? null, weather: typeof region.weather === 'string' ? region.weather : region.weather?.condition ?? region.weather?.kind ?? null /* weather.js stores an object, civilizationTick a string: read both */,
      prosperity: prosperity(region), unrest: region.unrest ?? 0, population: region.population ?? null, war, market: viewer.regionId === region.region || viewer.regionId === region.id ? region.market ?? null : null},
    establishments, hospitality: hosp, tavern: tavernOut,
    viewer: {present, marching: !!w.travel?.[viewerId], whereabouts: whereabouts(w, viewerId), sameRegion: viewer.regionId === place.region, location: here?.id ?? null, venue: e.locations?.[viewerId] ?? null, gold: viewer.gold, food: viewer.food, soldiers: viewer.soldiers ?? 0},
    life: {hour: life.hour, phase: life.phase, label: life.label, holyDay: life.holyDay},
    people: shownPeople, residents: people.filter(p => p.resident).length, presentCount: people.filter(p => p.present).length,
  };
}

export function tavernMidnightAction(w, actorId, body = {}, opts = {}) {
  const loc = w.exploration?.locations?.[actorId];
  const town = settlementOf(w, loc) ?? (body.place ? w.geography?.places?.[body.place] : null);
  if (!town) throw Error('Enter a settlement tavern first');
  const view = settlementView(w, actorId, town.id, opts.hour == null ? {} : {hour: opts.hour});
  return executeTavernMidnight(w, actorId, body, {view, residence: residenceOf, hour: opts.hour});
}

// ---- remote viewing: public knowledge only, plus what this viewer personally saw on a past visit ----------
const ancestors = (w, p) => { const out = []; for (let q = p, n = 0; q && n < 8; q = w.geography.places[q.parent], n++) out.push(q); return out; };
export function publicKnowledge(w, viewerId, place) {
  const region = w.regions[place.region], hidden = hiddenHeirs(w, viewerId);
  const landmarks = Object.values(w.geography.places).filter(p => p.parent === place.id && !SETTLEMENT_TYPES.includes(p.type) && p.type !== 'kingdom').map(p => ({id: p.id, name: p.name, type: p.type}));
  const specialisations = [...new Set(ancestors(w, place).flatMap(p => p.resources ?? []))];
  const figure = (id, role) => { const a = w.actors[id]; return a?.alive && !hidden.has(id) && !(a.age < 18) ? {id, name: displayName(w, a), role} : null; };
  const figures = [figure(region.owner, 'ruler of ' + region.name), place.owner && place.owner !== region.owner ? figure(place.owner, 'lord of ' + place.name) : null].filter(Boolean);
  for (const a of Object.values(w.actors)) { // notable public figures: nobles and the renowned who call this place home
    if (figures.length >= 6) break;
    if (!a?.alive || a.age < 18 || a.provisionalAge || hidden.has(a.id) || a.id === viewerId || figures.some(f => f.id === a.id) || a.regionId !== place.region) continue;
    if (((a.rank ?? 0) >= 3 || (a.renown ?? 0) >= 50) && residenceOf(w, a) === place.id) figures.push({id: a.id, name: displayName(w, a), role: (a.rank ?? 0) >= 3 ? 'noble household' : 'renowned resident'});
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
    place: {id: place.id, name: place.name, type: place.type, terrain: place.terrain ?? null, owner: w.actors[place.owner]?.name ?? null, arms: seatArms(w, place), x: place.x, y: place.y},
    profile: profileOf(w, place), encampment: null, // armies and sieges are military intelligence: never shown from afar
    // Calendar season is public; live weather, prosperity, unrest, markets and wars are intelligence, so only
    // this viewer's own last-known observations are shown, and labelled as such.
    region: {id: region.id, name: region.name, ruler: w.actors[region.owner]?.name ?? null, season: region.season ?? null, weather: null, prosperity: null, unrest: null, population: null, war: null, market: null, culture: region.culture ?? region.name},
    establishments: publicKnowledge(w, viewerId, place).landmarks, public: publicKnowledge(w, viewerId, place), lastVisit: last, travel: travelEstimate(w, viewerId, place),
    remoteActions: [owns ? {label: 'Manage your holdings here', page: 'Estates'} : null, viewer.regionId !== place.region && (region.owner === viewerId || viewer.rank >= 3) ? {label: 'Diplomacy with ' + region.name, page: 'Realm'} : null, {label: 'Trade routes to ' + region.name, page: 'Market'}].filter(Boolean),
    viewer: {present: false, marching: !!w.travel?.[viewerId], whereabouts: whereabouts(w, viewerId), sameRegion: viewer.regionId === place.region, location: null, venue: null, gold: viewer.gold, food: viewer.food, soldiers: viewer.soldiers ?? 0},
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
