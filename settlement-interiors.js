// Walkable interiors for a settlement's own buildings (overnight-settlements): the smithy, homes, the chapel
// (or abbey church), the barracks and keep, the hall and the stables. The tavern and the library keep their
// existing venues (exploration.js, library.js).
//
// Going in or out of these buildings is ordinary local movement: it is a read, not an action. It changes no
// recorded location, spends no turn and never touches the clock. Who is inside comes from npc-schedule.js via
// settlementView, so the same privacy rules apply (minors and concealed heirs are never listed). The actions
// offered are existing routes (repairs at /craft-item, mentorship at /society, training at /train); the one
// new action, alms at the chapel, moves real gold into the region's treasury through the ledger.
import {settlementView, residenceOf} from './settlement-view.js';
import {townBuildings, homeOf, townSchedules, phaseOf, PHASE_LABEL} from './npc-schedule.js';
import {transferGold} from './integration.js';
import {rememberMeeting} from './social-memory.js';
import {heraldryOf} from './appearance.js';
import {locationEncounterView, executeLocationEncounter, LOCATION_TEMPLATES} from './location-encounters.js';

export const INTERIOR_KINDS = Object.freeze(['smithy', 'chapel', 'barracks', 'keep', 'hall', 'house', 'stable']);
export const ALMS = 3;
// The adult life stage shown for a listed person (appearance.js uses the same thresholds).
export const stageOf = age => age == null ? 'adult' : age < 13 ? 'child' : age < 18 ? 'youth' : age < 55 ? 'adult' : 'elder';

function resolve(w, place, buildingId) {
  const B = townBuildings(w, place), id = String(buildingId ?? '');
  const m = /^house:(\d+)$/.exec(id);
  if (m) return +m[1] < B.houses ? {id, kind: 'house', name: 'Dwelling'} : null;
  const b = Object.values(B).find(x => x && typeof x === 'object' && x.id === id);
  return b && INTERIOR_KINDS.includes(b.kind) ? b : null;
}

export function interiorView(w, viewerId, placeId, buildingId, opts = {}) {
  const view = settlementView(w, viewerId, placeId, opts);
  if (!view.viewer?.present) throw Error('Travel to ' + view.place.name + ' to go inside');
  if (view.viewer.venue && view.viewer.venue !== view.place.id) throw Error('Step out of ' + (w.geography.places[view.viewer.venue]?.name ?? 'where you are') + ' first');
  const place = w.geography.places[placeId], b = resolve(w, place, buildingId);
  if (!b) throw Error('There is no such building to enter here');
  const occupants = view.people.filter(p => p.present && p.schedule?.building === b.id)
    .map(p => ({id: p.id, name: p.name, age: p.age, stage: stageOf(p.age), kind: p.kind, professions: p.professions, rank: p.rank, trust: p.trust, talk: p.talk, requiresConsent: p.requiresConsent,
      activity: p.schedule.activity, calling: p.schedule.calling ?? null, apprenticeOf: p.schedule.apprenticeOf ?? null, house: p.house,
      occupation: p.occupation ?? null, role: p.schedule.role ?? p.duty?.role ?? null, acquaintance: p.acquaintance ?? null}));
  let name = b.name;
  if (b.kind === 'house') { const houses = townBuildings(w, place).houses, host = view.people.find(p => p.kind === 'npc' && p.resident && w.actors[p.id] && homeOf(w, w.actors[p.id], houses) === b.id); name = host ? 'The home of ' + host.name : 'A dwelling'; }
  const me = w.actors[viewerId], actions = [];
  const lead = (re) => occupants.find(o => re.test(o.calling ?? (o.professions ?? []).join(' ')));
  if (b.kind === 'smithy') {
    for (const it of Object.values(me.items ?? {})) if (Number.isFinite(it?.durability) && it.durability < 100)
      actions.push({id: 'repair:' + it.id, label: 'Have the smith repair your ' + String(it.name ?? it.type).replaceAll('_', ' ') + ' (condition ' + it.durability + ', 5 gold)', route: '/craft-item', body: {action: 'repair', item: it.id}});
    const smith = lead(/artisan|miner/);
    if (smith) actions.push({id: 'mentor', label: 'Ask ' + smith.name + ' to teach you smithing', route: '/society', body: {system: 'mentorship', action: 'request', other: smith.id, profession: 'artisan'}});
  }
  if (b.kind === 'chapel') actions.push({id: 'alms', label: 'Give alms to the parish (' + ALMS + ' gold)', route: '/settlement-interior', body: {place: placeId, building: b.id, action: 'alms'}});
  if (b.kind === 'barracks' || b.kind === 'keep') {
    actions.push({id: 'drill', label: 'Drill with the garrison: train leadership (5 gold to the treasury)', route: '/train', body: {skill: 'leadership'}});
    const sergeant = lead(/soldier|swordsman/);
    if (sergeant) actions.push({id: 'mentor', label: 'Ask ' + sergeant.name + ' to train you as a soldier', route: '/society', body: {system: 'mentorship', action: 'request', other: sergeant.id, profession: 'soldier'}});
  }
  const pages = {chapel: ['Faith and rites', 'Beliefs'], barracks: ['Muster and command', 'Military'], keep: ['Court and fealty', 'Fealty'], hall: ['Court and fealty', 'Fealty'], smithy: ['Crafts and guild work', 'Professions'], stable: ['Mounts and travel', 'Strategic atlas']};
  const encounter = locationEncounterView(w, viewerId, place, {
    kind: b.kind, buildingId: b.id, buildingName: name,
    people: view.people, occupants, hour: view.life?.hour, residence: residenceOf,
  });
  return {building: {id: b.id, kind: b.kind, name}, place: {id: place.id, name: place.name, type: place.type}, life: view.life, day: view.day,
    occupants, actions, encounter, page: pages[b.kind] ?? null, almsGiven: me.almsDay === w.day, arms: (lord => lord?.alive ? {...heraldryOf(w, lord), of: lord.name} : null)(w.actors[place.owner]), expected: occupants.length ? [] : expectedHere(w, place, view, b), elsewhere: occupants.length ? [] : elsewhereNow(view, b),
    note: 'Walking in and out of buildings takes no time.'};
}

// Authoritative handler for POST /location-encounter across all data-driven location types (staffed venues
// and empty abandoned/wilderness sites). Zero bespoke per-room branching.
export function locationEncounterAction(w, id, body = {}, opts = {}) {
  const kind = String(body.kind ?? '');
  if (!Object.hasOwn(LOCATION_TEMPLATES, kind)) throw Error('Unknown location type');
  const placeId = String(body.place ?? w.exploration?.locations?.[id] ?? '');
  const rawPlace = w.geography?.places?.[placeId];
  const townPlace = ['tavern', 'library'].includes(rawPlace?.type) ? w.geography?.places?.[rawPlace.parent] : rawPlace;
  if (!townPlace) throw Error('Enter a valid settlement or site first');
  const view = settlementView(w, id, townPlace.id, opts.hour == null ? {} : {hour: opts.hour});
  if (!view.viewer?.present) throw Error('Travel to ' + view.place.name + ' first');
  let contract;
  if (INTERIOR_KINDS.includes(kind) && body.building) {
    contract = interiorView(w, id, townPlace.id, body.building, opts.hour == null ? {} : {hour: opts.hour}).encounter;
  } else {
    contract = locationEncounterView(w, id, townPlace, {
      kind, buildingId: String(body.building ?? kind),
      buildingName: body.name ?? (kind === 'abandoned' ? 'Abandoned Watch-Ruin' : kind === 'wilderness' ? 'Outer March Trail' : townPlace.name),
      people: view.people, occupants: [], hour: view.life?.hour, residence: residenceOf,
    });
  }
  return executeLocationEncounter(w, id, body, {contract, residence: residenceOf});
}

// The chapel's alms box: real gold, ledgered into the region treasury (economic conservation), once a day.
// The priest at the altar, if any, remembers the gift (trust, through the shared social memory).
export function interiorAction(w, id, body = {}) {
  if (body.action !== 'alms') throw Error('Unknown action');
  const v = interiorView(w, id, body.place, body.building);
  if (v.building.kind !== 'chapel') throw Error('Alms are given at a chapel');
  const a = w.actors[id];
  if (a.almsDay === w.day) throw Error('You have already given alms today');
  if ((a.gold ?? 0) < ALMS) throw Error('You need ' + ALMS + ' gold');
  transferGold(w, 'actor:' + id, 'region:' + w.geography.places[body.place].region, ALMS, 'alms at ' + v.place.name);
  a.almsDay = w.day;
  const priest = v.occupants.find(o => /clergy/.test(o.calling ?? (o.professions ?? []).join(' ')));
  if (priest) rememberMeeting(w, id, priest.id, 'alms');
  return {given: ALMS, thanked: priest?.name ?? null};
}

// An empty room says when and where its people can be found (mailbox task #4). Who comes here, and at what
// hour, is read from the same schedules at the day's other hours: the people listed for the town, with their
// presence at that hour from their duty (settlement-view.js dutyOf). Nothing is invented: a room nobody uses
// says so. Times are game hours (one game day per real hour, so an hour is two and a half real minutes).
export const PROBE_HOURS = Object.freeze([7, 10, 12, 15, 19, 23]);
export function expectedHere(w, place, view, b) {
  const now = view.life?.hour ?? 12, order = PROBE_HOURS.map(h => [h, (h - now + 24) % 24]).filter(([, d]) => d > 0).sort((x, y) => x[1] - y[1]).map(([h]) => h);
  const found = new Map();
  for (const h of order) {
    const phase = phaseOf(h);
    const people = view.people.filter(p => p.kind === 'npc' && (p.present || p.commuter || p.duty)).map(p => {
      const d = p.duty, onDuty = !!d && d.phases.includes(phase);
      const present = p.commuter ? onDuty : p.resident && !(onDuty && d.town !== place.id) && (p.present || !!d);
      return {...p, present, duty: d ? {...d, onDuty} : null};
    });
    const life = townSchedules(w, place, people, {hour: h});
    for (const p of people) { const sc = life.schedules[p.id]; if (sc?.building === b.id && !found.has(p.id)) found.set(p.id, {id: p.id, name: p.name, occupation: p.occupation ?? null, hour: h, phase: PHASE_LABEL[phase], activity: sc.activity, inHours: (h - now + 24) % 24}); }
  }
  return [...found.values()].sort((x, y) => x.inHours - y.inHours).slice(0, 6);
}
// Where the people of the town are right now, so the visitor has somewhere to go next.
export function elsewhereNow(view, b) {
  return view.people.filter(p => p.present && p.schedule && p.schedule.building !== b.id).slice(0, 6)
    .map(p => ({id: p.id, name: p.name, occupation: p.occupation ?? null, activity: p.schedule.activity, building: p.schedule.building, buildingName: p.schedule.buildingName, at: p.schedule.at, indoors: p.schedule.indoors}));
}
