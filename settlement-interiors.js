// Walkable interiors for a settlement's own buildings (overnight-settlements): the smithy, homes, the chapel
// (or abbey church), the barracks and keep, the hall and the stables. The tavern and the library keep their
// existing venues (exploration.js, library.js).
//
// Going in or out of these buildings is ordinary local movement: it is a read, not an action. It changes no
// recorded location, spends no turn and never touches the clock. Who is inside comes from npc-schedule.js via
// settlementView, so the same privacy rules apply (minors and concealed heirs are never listed). The actions
// offered are existing routes (repairs at /craft-item, mentorship at /society, training at /train); the one
// new action, alms at the chapel, moves real gold into the region's treasury through the ledger.
import {settlementView} from './settlement-view.js';
import {townBuildings, homeOf} from './npc-schedule.js';
import {transferGold} from './integration.js';
import {rememberMeeting} from './social-memory.js';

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
    .map(p => ({id: p.id, name: p.name, age: p.age, stage: stageOf(p.age), kind: p.kind, professions: p.professions, rank: p.rank, trust: p.trust, requiresConsent: p.requiresConsent,
      activity: p.schedule.activity, calling: p.schedule.calling ?? null, apprenticeOf: p.schedule.apprenticeOf ?? null, house: p.house}));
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
  return {building: {id: b.id, kind: b.kind, name}, place: {id: place.id, name: place.name, type: place.type}, life: view.life, day: view.day,
    occupants, actions, page: pages[b.kind] ?? null, almsGiven: me.almsDay === w.day,
    note: 'Walking in and out of buildings takes no time.'};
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
