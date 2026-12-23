// Travelling companions: sworn officers their lord has asked to come along on personal journeys.
// The choice is kept on the officer's own appointment (battleCommand.officers[id].accompany), so it is saved with it and
// ends with it. On the road each companion has a journey record of their own, {with: lord, ...}, copied from the lord's
// by syncParty after every change: one road, one arrival day, and every system that asks "is this person travelling?"
// already gets the right answer. Nobody is copied or moved except on arrival, together with their lord.
import {localTown, mountOf} from './exploration.js';
import {inTacticalBattle} from './tactical/encounter.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isAutonomousNpc, isMinor} from './society-common.js';
import {displayName, figureHint} from './npc-identity.js';
import {currentEmployment} from './employment.js';
import {residenceOf} from './settlement-view.js';
import {missionOf} from './engine.js';

export const MAX_COMPANIONS = 4; // five against five
export const MIN_HEALTH = 50;
const DISLOYAL = 30; // at or below this an officer may defect (battle-command.js): they will not ride out for their lord either

export const officersOf = (w, id) => { const hidden = hiddenHeirs(w, id); return Object.values(w.battleCommand?.officers ?? {}).filter(o => o.lord === id && o.status === 'active' && w.actors[o.officer]?.alive && !hidden.has(o.officer)).sort((a, b) => a.officer.localeCompare(b.officer)); };
export const recordedTown = (w, id) => { const at = w.exploration?.locations?.[id]; return at && w.geography?.places?.[at]?.region === w.actors[id].regionId ? localTown(w, at) : null; };
// Where an officer is: the settlement recorded for them, or with none recorded their own household (settlement-view.js),
// never simply wherever their lord happens to be.
const dwelling = (w, x) => recordedTown(w, x) ?? residenceOf(w, w.actors[x]);
// In the same place: the same kingdom and the same settlement.
export function together(w, id, other) {
  const a = w.actors[id], x = w.actors[other];
  if (a?.regionId !== x?.regionId) return false;
  return dwelling(w, other) === (recordedTown(w, id) ?? localTown(w, a.regionId));
}
export const travelsWith = (w, id, other) => w.exploration?.journeys?.[other]?.with === id;
export const partyOf = (w, id) => Object.entries(w.exploration?.journeys ?? {}).filter(([, j]) => j.with === id).map(([k]) => k).sort();

// A duty that already holds this person, whoever is asking, or null.
export function dutyBlock(w, other) {
  const x = w.actors[other];
  if (w.warLedger?.captives?.[other]) return 'Held captive';
  if (w.exploration?.journeys?.[other]) return 'Already on the road';
  if (w.travel?.[other]) return 'Leading a march';
  const s = w.battleCommand, places = Object.values(w.geography?.places ?? {}), post = places.find(p => p.commander === other || p.governor === other), job = currentEmployment(w, other);
  if (inTacticalBattle(w, other) || s?.plans?.[other]?.status === 'active' || Object.values(s?.plans ?? {}).some(p => p.status === 'active' && p.defender === other)) return 'Committed to a battle';
  if (Object.values(w.regions).some(r => r.owner === other)) return 'Rules a kingdom of their own';
  if (x.soldiers > 0) return 'Commands ' + x.soldiers + ' soldiers and must stay with them';
  if (post) return 'Holds the command of ' + post.name;
  const castle = Object.entries(w.castles ?? {}).find(([, c]) => Object.values(c.posts).some(q => q.id === other)); if (castle) return 'Serves in the household of ' + (w.geography?.places?.[castle[0]]?.name ?? 'a castle');
  if (w.pledges?.[other]) return 'Pledged to a levy';
  if (missionOf(w, other)) return 'On an assigned mission';
  if (job) return 'Under contract as ' + job.profession;
  if (w.intelligence?.agents?.[other]?.assignment) return 'Has other duties to finish first';
  return null;
}

// Why this officer cannot set out with their lord now, or null.
export function joinBlock(w, id, other) {
  const o = w.battleCommand?.officers?.[other], x = w.actors[other];
  if (o?.lord !== id || o.status !== 'active' || !x?.alive || w.fealty?.[other]?.lord !== id) return 'Only a sworn officer who accepted your command can travel with you';
  if (!isAutonomousNpc(x)) return 'Decides their own journeys';
  if (isMinor(w, x)) return 'Only adults can travel with you';
  if (w.retinue?.away?.[other]) return 'Away on your orders';
  const duty = dutyBlock(w, other); if (duty) return duty;
  if (x.regionId !== w.actors[id].regionId) return 'In ' + (w.regions[x.regionId]?.name ?? 'another kingdom') + ', not here with you';
  if (!together(w, id, other)) return 'In ' + (w.geography.places[dwelling(w, other)]?.name ?? 'another town') + ': meet them there';
  if ((x.health ?? 100) < MIN_HEALTH) return 'Too badly hurt to travel';
  // Far from home they always come along, so nobody is stranded by a quarrel on the road.
  const away = o.home && recordedTown(w, other) !== null && recordedTown(w, other) !== o.home.place;
  if (!away && (w.fealty[other].loyalty ?? 50) <= DISLOYAL) return 'Not loyal enough to you to leave home';
  return null;
}

export function assignCompanion(w, id, other, join) {
  const o = w.battleCommand?.officers?.[other];
  if (typeof join !== 'boolean' || typeof other !== 'string') throw Error('Choose an officer, and whether they come or stay');
  if (o?.lord !== id || o.status !== 'active') throw Error('Only a sworn officer who accepted your command can travel with you');
  if (w.exploration?.journeys?.[id]) throw Error('You are on the road: choose who travels with you when you arrive');
  const name = displayName(w, w.actors[other]);
  if (!join) { delete o.accompany; return {message: name + ' stays behind when you set out.'}; }
  const why = joinBlock(w, id, other); if (why) throw Error(name + ' cannot come: ' + why);
  if (officersOf(w, id).filter(x => x.accompany && x.officer !== other).length >= MAX_COMPANIONS) throw Error('At most ' + MAX_COMPANIONS + ' companions can travel with you');
  o.accompany = true; return {message: name + ' will travel with you when you set out.'};
}

// Who would set out with their lord now, and who was asked but cannot come.
export function company(w, id) {
  const going = [], staying = [];
  for (const {officer} of officersOf(w, id).filter(o => o.accompany)) { const why = joinBlock(w, id, officer), who = {id: officer, name: displayName(w, w.actors[officer])}; if (why) staying.push({...who, why}); else going.push(who); }
  return {going, staying, unmounted: going.filter(x => !mountOf(w, x.id)).map(x => x.name)};
}

export function departTogether(w, id, ids) {
  for (const x of ids) { w.battleCommand.officers[x].home ??= {place: recordedTown(w, x) ?? residenceOf(w, w.actors[x]), known: !!recordedTown(w, x)}; w.exploration.journeys[x] = {with: id}; }
  syncParty(w, id);
}
// Companions follow their lord's journey exactly; when it has ended without an arrival, or they can no longer be on it
// (dead, captured, moved by something else), they are simply no longer on the road: they never left their kingdom.
export function syncParty(w, id) {
  const js = w.exploration?.journeys, j = js?.[id];
  for (const x of partyOf(w, id)) {
    const a = w.actors[x];
    if (!j || !a?.alive || a.regionId !== j.origin || w.warLedger?.captives?.[x]) { delete js[x]; continue; }
    const {paused, lastPause, ...road} = j; js[x] = {...road, food: 0, with: id};
  }
}
export function syncParties(w) { for (const id of new Set(Object.values(w.exploration?.journeys ?? {}).map(j => j.with).filter(Boolean))) syncParty(w, id); }
// Home again: back to their own household and daily duties, exactly as before they left.
export function settleHome(w, x, town) {
  const o = w.battleCommand?.officers?.[x];
  if (o?.home && o.home.place === town) { if (!o.home.known) delete w.exploration.locations[x]; delete o.home; }
}
export function arriveTogether(w, id, j, place) {
  const e = w.exploration, came = [];
  for (const x of partyOf(w, id)) {
    const a = w.actors[x]; delete e.journeys[x];
    if (!a?.alive || a.regionId !== j.origin || w.warLedger?.captives?.[x]) continue;
    a.regionId = place.region; e.locations[x] = place.id; came.push(x);
    settleHome(w, x, localTown(w, place.id));
  }
  return came;
}

// The travelling party for the page and for rendering (Gravity): who is physically beside the player right now.
export function partyView(w, id) {
  const travelling = !!w.exploration?.journeys?.[id];
  const officers = officersOf(w, id).map(o => {
    const x = w.actors[o.officer], onRoad = travelsWith(w, id, x.id), why = onRoad ? null : joinBlock(w, id, x.id);
    return {id: x.id, name: displayName(w, x), assigned: !!o.accompany, status: onRoad ? 'travelling' : why ? 'unavailable' : 'ready', why, health: x.health ?? 100};
  });
  const present = travelling ? partyOf(w, id) : company(w, id).going.map(x => x.id);
  return {travelling, max: MAX_COMPANIONS, officers, present: present.map(x => ({id: x, name: displayName(w, w.actors[x]), health: w.actors[x].health ?? 100, figure: figureHint(w.actors[x])}))};
}
