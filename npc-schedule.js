// NPC daily life in walkable settlements (overnight-settlements, mandate item 5).
//
// Where a character is and what they are doing at a given hour, derived from the simulation they already
// live in: active professions, their employment contract, live apprenticeships (any of the three systems,
// apprenticeship.js), acknowledged friendships, family, marriage, weekly intentions, health and the state of
// the region. Nothing here is random wandering and nothing is stored: the same character, day and hour always
// give the same answer, so saves are untouched and two viewers see the same street.
//
// Read-only and time-free: computing a schedule never advances the clock, spends a turn or moves anyone.
//
// Privacy: schedules are computed only for the people settlementView already lists (living adults who are not
// concealed heirs, not minors, not provisional). A companion who is not on that list is never named: an
// apprentice who is a minor appears as "an apprentice", a hidden heir not at all.
import {createHash} from 'node:crypto';
import {apprenticeships} from './apprenticeship.js';
import {currentEmployment} from './employment.js';
import {settlementProfile} from './settlement-profile.js';

export const NPC_SCHEDULE_VERSION = 1;
export const GAME_DAY_MS = 3600000; // world-clock.js DAY_MS: one game day per real hour
export const TAVERN_HOURS = Object.freeze({open: 6, close: 23}); // open 06:00–22:59, closed 23:00–05:59
export const LATE_NIGHT_HOURS = Object.freeze({start: 21, end: 23}); // late-night patron & midnight story window (21:00–22:59)
export const isTavernOpen = hour => Number.isFinite(hour) && hour >= TAVERN_HOURS.open && hour < TAVERN_HOURS.close;
export const isLateNightTavern = hour => Number.isFinite(hour) && hour >= LATE_NIGHT_HOURS.start && hour < LATE_NIGHT_HOURS.end;
const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;

// The hour of the current game day, from the persisted clock (w.clock.nextTickAt). A day lasts one real hour,
// so each game hour is two and a half real minutes. When the clock is not running (no due tick ahead), the
// hour follows real time within the hour, so the street still changes and is the same for everyone.
export function hourOf(w, now = Date.now()) {
  const next = w?.clock?.nextTickAt, left = Number.isFinite(next) ? next - now : NaN;
  const frac = left > 0 && left <= GAME_DAY_MS ? 1 - left / GAME_DAY_MS : (now % GAME_DAY_MS) / GAME_DAY_MS;
  return Math.max(0, Math.min(23, Math.floor(frac * 24)));
}
export function phaseOf(hour) {
  return hour < 5 || hour >= 22 ? 'night' : hour < 8 ? 'dawn' : hour < 12 ? 'morning' : hour < 14 ? 'midday' : hour < 18 ? 'afternoon' : 'evening';
}
export const PHASE_LABEL = {night: 'Night', dawn: 'Dawn', morning: 'Morning', midday: 'Midday', afternoon: 'Afternoon', evening: 'Evening'};

// What a settlement has to go to: its civic buildings (settlement-profile.js), its establishments (tavern,
// library) and its dwellings. Building ids match the town plan (settlement-art.js layoutSettlement).
export function townBuildings(w, place) {
  const profile = settlementProfile(place) ?? settlementProfile({...place, type: 'village'});
  const out = {houses: profile.houses};
  for (const [kind, name] of profile.civic) out[kind] ??= {id: 'civic:' + kind, kind, name};
  for (const e of Object.values(w.geography?.places ?? {})) if (e.parent === place.id && (e.type === 'tavern' || e.type === 'library')) out[e.type] ??= {id: e.id, kind: e.type, name: e.name, placeId: e.id};
  return out;
}
// A character's dwelling: one of the town's houses, stable per person; a married couple share the house of
// whichever of them sorts first.
export function homeOf(w, a, houses) {
  const key = a.spouse && w.actors[a.spouse]?.alive && String(a.spouse) < String(a.id) ? a.spouse : a.id;
  return 'house:' + Math.floor(hash('home:' + key) * Math.max(1, houses));
}

const active = a => Object.entries(a.professions ?? {}).filter(([, v]) => v?.active).sort((x, y) => (y[1].xp ?? 0) - (x[1].xp ?? 0)).map(([k]) => k);
// Where each calling works, in order of preference among the town's buildings, and how the work reads.
const WORK = {
  artisan: [['smithy', 'at work at the forge'], ['market', 'selling wares at a stall']],
  miner: [['smithy', 'bringing ore to the smithy'], ['market', 'selling ore at the market']],
  merchant: [['market', 'keeping a market stall'], ['harbour', 'trading at the quay'], ['tavern', 'striking bargains at the inn']],
  clergy: [['chapel', 'serving at the chapel']],
  seer: [['chapel', 'reading omens at the chapel'], ['market', 'advising travellers in the square']],
  scholar: [['library', 'studying in the library'], ['chapel', 'copying texts at the chapel'], ['hall', 'advising at the hall']],
  physician: [['chapel', 'tending the sick at the chapel'], ['hall', 'attending the household at the hall']],
  soldier: [['barracks', 'drilling at the barracks'], ['keep', 'on watch at the keep'], ['hall', 'standing guard at the hall'], ['market', 'on watch in the square']],
  swordsman: [['barracks', 'at sword practice in the barracks yard'], ['keep', 'training at the keep'], ['market', 'on watch in the square']],
  household: [['hall', 'serving the household at the hall'], ['keep', 'serving the household at the keep']],
  diplomat: [['hall', 'receiving envoys at the hall'], ['keep', 'at council in the keep']],
  farmer: [['fields', 'working the fields outside town']],
  sailor: [['harbour', 'working on the quay'], ['tavern', 'between voyages at the inn']],
  explorer: [['stable', 'readying horses at the stables'], ['tavern', 'trading travellers\u2019 tales at the inn']],
  sorcerer: [['library', 'at study in the library'], ['home', 'at study at home']],
  witch: [['market', 'selling herbs in the square'], ['home', 'brewing remedies at home']],
  // Shadow trades are never revealed by where someone stands: they keep the cover any visitor would see.
  spy: [['tavern', 'drinking at the inn'], ['market', 'idling in the square']],
  assassin: [['tavern', 'drinking at the inn'], ['market', 'idling in the square']],
  criminal: [['market', 'loitering in the square'], ['tavern', 'drinking at the inn']],
};
const MARTIAL = new Set(['soldier', 'swordsman']);
// The unemployed and uncalled spend their days on what they want from life (morning, afternoon).
const AMBITION = {
  wealth: [['market', 'looking for work and bargains in the square'], ['market', 'haggling at the market']],
  family: [['home', 'keeping house'], ['market', 'buying food for the household']],
  knowledge: [['library', 'reading in the library'], ['chapel', 'listening to the readings at the chapel']],
  military_glory: [['barracks', 'watching the garrison drill'], ['market', 'sparring in the square']],
  influence: [['hall', 'waiting on the lord\u2019s steward at the hall'], ['tavern', 'making friends at the inn']],
  security: [['fields', 'labouring in the fields for a day wage'], ['home', 'mending the house']],
};
const OUTDOOR = new Set(['market', 'fields', 'harbour', 'stable', 'street', 'gate']);
const workplace = (calling, has) => (WORK[calling] ?? []).find(([k]) => k === 'home' || k === 'fields' || has(k)) ?? null;
const isIll = a => !a || (a.health ?? 100) < 35 || a.injured === true || (a.wounds ?? 0) > 2;

// Authoritative innkeeper / duty substitute selection (TAVERN-KEEPER-72):
// Picks deterministically from the settlement's existing, listed, living adult resident NPCs (privacy-filtered by
// settlementView: never minors, never concealed heirs, never fabricated duplicates). Prefers residents without
// a conflicting guild/office/lord duty or active apprenticeship so existing craftsmen/clergy/guards keep their posts.
export function selectTavernKeeper(w, place, people, {workOf = new Map(), mentorOf = new Map(), tavernId = null} = {}) {
  const roster = [];
  for (const p of people) {
    const a = w.actors[p.id];
    if (!a || !a.alive || p.kind !== 'npc' || (a.age ?? 0) < 18) continue;
    const wk = workOf.get(p.id);
    const hasExclusiveWork = !!(wk?.place && wk.place !== 'tavern' && wk.place !== 'home') || !!p.duty || mentorOf.has(p.id) || (a.rank ?? 0) >= 3;
    // Prefer idle/uncalled residents first, then other present idle adults, so craftsmen, clergy, guards,
    // merchants, officers, and apprentices keep their scheduled posts whenever someone else can tend the bar.
    const tier = !hasExclusiveWork ? (p.resident ? 0 : 1) : (!p.duty && !mentorOf.has(p.id) && (a.rank ?? 0) < 3 ? (p.resident ? 2 : 3) : 4);
    const available = !!p.present && !isIll(a) && !(p.duty?.onDuty && p.duty.town !== place.id) && (!p.venue || p.venue === tavernId);
    if (!p.resident && !p.present) continue;
    roster.push({p, a, tier, available, key: hash(place.id + ':tavern-keeper:' + p.id)});
  }
  roster.sort((x, y) => x.tier - y.tier || x.key - y.key);
  if (!roster.length) return null;
  const primary = roster[0];
  if (primary.available) {
    return {id: primary.p.id, name: primary.p.name, primary: true, substitute: false, primaryId: primary.p.id, primaryName: primary.p.name, role: 'Innkeeper', activity: 'tending the bar and hearth'};
  }
  const sub = roster.find(x => x.available);
  if (!sub) return null;
  return {
    id: sub.p.id, name: sub.p.name, primary: false, substitute: true,
    primaryId: primary.p.id, primaryName: primary.p.name,
    role: 'Duty Substitute Innkeeper',
    activity: 'tending the inn while ' + primary.p.name + ' is away',
  };
}

// Occasional late-night tavern patrons (TAVERN-MIDNIGHT-73):
// Active during LATE_NIGHT_HOURS (21:00–22:59) while the tavern is open with a keeper on duty.
// Deterministic per settlement + day so NOT every tavern is crowded every night (~40% quiet nights in calm
// villages; 1–2 existing listed adult NPCs on active nights, mapped to traveler / mercenary / storyteller / contact).
const LATE_ARCHETYPE_LABEL = Object.freeze({
  traveler: {role: 'Late-Night Traveler', activity: 'warming by the hearth between roads'},
  mercenary: {role: 'Hired Blade', activity: 'nursing ale in the corner over contracts'},
  storyteller: {role: 'Midnight Storyteller', activity: 'recounting chronicles by candlelight'},
  contact: {role: 'Discreet Contact', activity: 'keeping quiet counsel near the back booth'},
});
export function lateNightArchetype(a, wk) {
  const c = wk?.calling ?? active(a)[0] ?? '';
  if (['soldier', 'swordsman'].includes(c)) return 'mercenary';
  if (['merchant', 'explorer', 'sailor'].includes(c)) return 'traveler';
  if (['spy', 'assassin', 'diplomat', 'household'].includes(c) || (a?.personality?.discretion ?? 0) >= 65) return 'contact';
  if (['scholar', 'clergy', 'seer'].includes(c) || (a?.age ?? 0) >= 48 || (a?.renown ?? 0) >= 15) return 'storyteller';
  const order = ['storyteller', 'traveler', 'mercenary', 'contact'];
  return order[Math.floor(hash('archetype:' + a.id) * order.length)];
}
export function selectLateNightPatrons(w, place, people, {keeperId = null, workOf = new Map(), day = w.day ?? 0} = {}) {
  const region = w.regions?.[place.region] ?? {};
  const unrest = region.unrest ?? 0;
  const war = Object.entries(w.treaties ?? {}).some(([k, v]) => v === 'war' && k.split(':').includes(place.region)) || !!w.sieges?.[place.region];
  // Calm villages have quiet nights (~40% empty); cities/restless/war regions draw occasional visitors (still <= 2).
  const quietThreshold = place.type === 'city' ? 0.22 : (war || unrest >= 50 ? 0.25 : 0.42);
  const nightRoll = hash(place.id + ':late-night:' + day);
  if (nightRoll < quietThreshold) return [];
  const desired = nightRoll > (place.type === 'city' || war ? 0.62 : 0.78) ? 2 : 1;
  const pool = [];
  for (const p of people) {
    const a = w.actors[p.id];
    if (!a || !a.alive || p.kind !== 'npc' || !p.present || p.id === keeperId || (a.age ?? 0) < 18 || isIll(a)) continue;
    pool.push({p, a, key: hash(place.id + ':ln-patron:' + day + ':' + p.id)});
  }
  pool.sort((x, y) => x.key - y.key);
  const picked = [], usedTypes = new Set();
  for (const item of pool) {
    if (picked.length >= desired) break;
    const archetype = lateNightArchetype(item.a, workOf.get(item.p.id));
    if (usedTypes.has(archetype) && pool.length > desired + 1) continue;
    usedTypes.add(archetype);
    const meta = LATE_ARCHETYPE_LABEL[archetype];
    picked.push({id: item.p.id, name: item.p.name, archetype, role: meta.role, activity: meta.activity});
  }
  return picked;
}

// Build the per-town context once (apprenticeships, listed people) and schedule every listed person in it.
export function townSchedules(w, place, people, {hour = hourOf(w)} = {}) {
  const B = townBuildings(w, place), has = k => !!B[k] && k !== 'houses', phase = phaseOf(hour), day = w.day ?? 0;
  const listed = new Map(people.map(p => [p.id, p]));
  const named = id => listed.has(id) && listed.get(id).present ? {id, name: listed.get(id).name} : null;
  const mentorOf = new Map(), studentsOf = new Map();
  for (const e of apprenticeships(w)) {
    if (!e.mentor || (e.status !== 'active' && e.status !== 'pending')) continue;
    mentorOf.set(e.student, e); (studentsOf.get(e.mentor) ?? studentsOf.set(e.mentor, []).get(e.mentor)).push(e);
  }
  const region = w.regions?.[place.region] ?? {}, hungry = (region.foodSupply ?? 1) < (region.foodDemand ?? 0) * .8, restless = (region.unrest ?? 0) >= 60;
  const holyDay = day % 7 === 0, building = k => k === 'home' ? null : B[k] ?? null;
  const out = {};
  // Work first (apprentices follow their mentor's workplace), then leisure.
  const workOf = new Map(), childrenOf = new Map(); // family among the listed (adult, visible) people only
  for (const p of people) for (const parent of w.actors[p.id]?.parentIds ?? []) (childrenOf.get(parent) ?? childrenOf.set(parent, []).get(parent)).push(p.id);
  for (const p of people) {
    const a = w.actors[p.id]; if (!a || p.kind !== 'npc') continue;
    const job = currentEmployment(w, a.id), callings = [...new Set([job?.profession, ...active(a)].filter(c => c && WORK[c]))];
    let place_ = null, label = null, calling = null;
    for (const c of callings) { const wp = workplace(c, has); if (wp) { [place_, label] = wp; calling = c; break; } }
    if (!place_ && job) { place_ = job.employer?.type === 'household' ? 'home' : has('hall') ? 'hall' : 'market'; label = place_ === 'home' ? 'in service at a household' : 'at work for ' + (job.employer?.type === 'institution' ? 'an institution' : 'an employer'); calling = job.profession ?? null; }
    workOf.set(p.id, {place: place_, label, calling, job: !!job});
  }
  const tavernOpen = has('tavern') && isTavernOpen(hour);
  const keeper = has('tavern') ? selectTavernKeeper(w, place, people, {workOf, mentorOf, tavernId: B.tavern.id}) : null;
  const lateNightActive = tavernOpen && !!keeper && isLateNightTavern(hour);
  const lateNightList = lateNightActive ? selectLateNightPatrons(w, place, people, {keeperId: keeper.id, workOf, day}) : [];
  const lateNightById = new Map(lateNightList.map(x => [x.id, x]));
  for (const p of people) {
    const a = w.actors[p.id], home = homeOf(w, a ?? {id: p.id}, B.houses);
    if (!a || p.kind !== 'npc') { out[p.id] = null; continue; } // players and canonical figures live their own lives
    if (!p.present) { // away: on duty in another town, or coming here only for their working hours, or travelling
      const d = p.duty, activity = d?.onDuty && d.town !== place.id ? d.activity.replace(/ in the (keep|hall|barracks)$/, '') + ' at ' + (d.townName ?? 'another town') : p.commuter && d ? 'not here now: comes to the ' + d.at + ' ' + d.when : 'away from home';
      out[p.id] = {phase, hour, activity, at: 'away', building: null, indoors: false, with: [], ...(p.commuter && d ? {expected: {at: d.at, building: building(d.at)?.id ?? null, buildingName: building(d.at)?.name ?? null, when: d.when, phases: d.phases}} : {})}; continue; }
    const r = k => hash(p.id + ':' + day + ':' + k), wk = workOf.get(p.id), with_ = [];
    const set = (at, activity, extra = {}) => { const b = at.startsWith('house:') ? {id: at, kind: 'house', name: at === home ? 'Home' : 'A dwelling'} : building(at === 'home' ? home : at) ?? (at === 'home' ? {id: home, kind: 'house', name: 'Home'} : null);
      out[p.id] = {phase, hour, activity, at: b?.kind ?? at, building: b?.id ?? null, buildingName: b?.name ?? null, indoors: !!b && !OUTDOOR.has(b.kind), with: with_.filter(Boolean), ...extra}; };
    // A real recorded location beats any routine (the tavern they are sitting in).
    if (p.venue) { const v = w.geography.places[p.venue]; if (v?.type === 'tavern' || v?.type === 'library') { set(v.type, v.type === 'tavern' ? 'at the inn' : 'reading in the library'); continue; } }
    const ill = isIll(a);
    if (ill) { set('home', 'resting at home to recover'); continue; }
    // Authoritative tavern keeper / duty substitute during operating hours (06:00–22:59).
    if (tavernOpen && keeper && p.id === keeper.id) {
      set('tavern', keeper.activity, {calling: 'innkeeper', role: keeper.role, tavernDuty: keeper.substitute ? 'substitute' : 'keeper'});
      continue;
    }
    // Occasional late-night patrons (21:00–22:59): travelers, mercenaries, storytellers, discreet contacts.
    const ln = lateNightById.get(p.id);
    if (ln) {
      set('tavern', ln.activity, {calling: ln.archetype, role: ln.role, lateNight: true});
      continue;
    }
    // A duty in this town (household service, an office, the lord's court: settlement-view.js dutyOf) fills its hours.
    if (p.duty?.onDuty && p.duty.town === place.id && building(p.duty.at)) { set(p.duty.at, p.duty.activity, {calling: p.duty.calling, role: p.duty.role}); continue; }
    const martial = MARTIAL.has(wk.calling), nightWatch = martial && hash(p.id + ':watch:' + Math.floor(day / 7)) < .34;
    if (phase === 'night') {
      if (nightWatch) { set(has('keep') ? 'keep' : has('barracks') ? 'barracks' : 'gate', 'on the night watch'); continue; }
      if (a.spouse && named(a.spouse)) with_.push(named(a.spouse));
      set('home', 'asleep at home'); continue;
    }
    if (phase === 'dawn') {
      if (wk.calling === 'clergy' && has('chapel')) { set('chapel', 'leading the dawn prayers'); continue; }
      if (wk.calling === 'farmer') { set('fields', 'out to the fields at first light'); continue; }
      if (nightWatch) { set('home', 'asleep after the night watch'); continue; }
      set('home', 'breaking fast at home'); continue;
    }
    const studying = mentorOf.get(p.id), mentor = studying && named(studying.mentor);
    if (phase === 'morning' || phase === 'afternoon') {
      if (nightWatch) { set('home', phase === 'morning' ? 'asleep after the night watch' : 'mending kit at home before the watch'); continue; }
      if (holyDay && phase === 'morning' && has('chapel') && (a.faith || wk.calling === 'clergy')) {
        set('chapel', wk.calling === 'clergy' ? 'leading the holy-day service' : 'at the holy-day service'); continue; }
      if (mentor) { // with their mentor at the mentor's place of work
        const m = workOf.get(mentor.id); with_.push(mentor);
        set(m?.place ?? 'market', 'learning the ' + String(studying.profession).replaceAll('_', ' ') + '\u2019s trade from ' + mentor.name, {apprenticeOf: mentor.id}); continue;
      }
      const goal = a.intentions?.goal;
      if (phase === 'afternoon' && goal === 'study' && has('library') && wk.calling !== 'scholar') { set('library', 'reading in the library'); continue; }
      if (phase === 'afternoon' && goal === 'build reputation' && has('hall') && r('petition') < .5) { set('hall', 'seeking an audience at the hall'); continue; }
      if (wk.place) {
        for (const e of studentsOf.get(p.id) ?? []) { const n = named(e.student); if (n) with_.push(n); }
        const teaching = (studentsOf.get(p.id) ?? []).length;
        set(wk.place, wk.label + (teaching ? (with_.length ? ', teaching ' + with_.map(x => x.name).join(' and ') : ', with an apprentice') : ''), {calling: wk.calling}); continue;
      }
      if (hungry && has('market')) { set('market', 'queueing for bread at the market'); continue; }
      // No calling or contract yet: the day follows their lifelong ambition (a.ambition), one errand a half-day.
      const own = (AMBITION[a.ambition] ?? AMBITION.security)[phase === 'morning' ? 0 : 1], go = own && (own[0] === 'home' || own[0] === 'fields' || has(own[0]));
      if (go) { set(own[0], own[1]); continue; }
      set(phase === 'morning' && has('market') ? 'market' : 'home', phase === 'morning' && has('market') ? 'seeking work in the square' : 'keeping house');
      continue;
    }
    if (phase === 'midday') {
      if (p.duty && p.duty.town === place.id && building(p.duty.at) && r('lunch') < .7) { set(p.duty.at, 'dining in the ' + building(p.duty.at).name.toLowerCase(), {calling: p.duty.calling, role: p.duty.role}); continue; }
      if (has('tavern') && r('lunch') < .25 && a.gold >= 3) { set('tavern', 'taking a meal at the inn'); continue; }
      if (wk.place && wk.place !== 'home' && r('lunch') < .6) { set(wk.place, 'eating at their work'); continue; }
      set('home', 'eating at home'); continue;
    }
    // evening: obligations, family, friends and the inn, in that order of pull
    if (restless && martial) { set(has('market') ? 'market' : 'gate', 'keeping order in the streets'); continue; }
    const friends = (p.friends ?? []).map(f => named(f.id ?? f)).filter(Boolean);
    const kin = [...(a.parentIds ?? []), ...(childrenOf.get(a.id) ?? [])].map(named).filter(Boolean);
    const roll = r('evening');
    if (kin.length && roll < .3) { const k = kin[Math.floor(r('kin') * kin.length)]; with_.push(k); set(homeOf(w, w.actors[k.id], B.houses), 'visiting family: ' + k.name); continue; }
    if (has('tavern') && a.gold >= 2 && roll < (wk.place ? .62 : .5) + (friends.length ? .1 : 0)) { with_.push(...friends.slice(0, 2)); set('tavern', wk.place ? 'at the inn after work' : 'passing the evening at the inn'); continue; }
    if (friends.length && roll < .85) { const f = friends[Math.floor(r('friend') * friends.length)]; with_.push(f); set(homeOf(w, w.actors[f.id], B.houses), 'visiting a friend: ' + f.name); continue; }
    if (has('chapel') && a.faith && roll < .92) { set('chapel', 'at evening prayers'); continue; }
    if (a.spouse && named(a.spouse)) with_.push(named(a.spouse));
    set('home', 'at home for the evening');
  }
  const tavern = has('tavern') ? {
    id: B.tavern.id,
    name: B.tavern.name,
    open: tavernOpen && !!keeper,
    scheduledOpen: tavernOpen,
    hours: TAVERN_HOURS,
    hoursLabel: '06:00\u201323:00',
    status: tavernOpen && keeper ? 'open' : (tavernOpen ? 'unattended' : 'closed'),
    closedReason: !tavernOpen
      ? B.tavern.name + ' is closed for the night (open 06:00\u201323:00; reopens at 06:00).'
      : (!keeper ? B.tavern.name + ' is temporarily closed: no adult resident is available to tend the hearth.' : null),
    keeper: keeper ? {id: keeper.id, name: keeper.name, role: keeper.role, substitute: keeper.substitute, onDuty: tavernOpen} : null,
    lateNightPatrons: lateNightList,
  } : null;
  return {hour, phase, label: PHASE_LABEL[phase], holyDay, schedules: out, buildings: B, tavern};
}
