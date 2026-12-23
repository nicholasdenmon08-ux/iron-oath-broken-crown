// Player control of a moving army: cancel, encamp, explore independently, rejoin, delegate and resume.
// Troops are never copied: they stay on their commander's record, or move whole to a delegated officer
// (detach/restore) and come back the same way. An army's location is its commander's region; while the
// commander explores away from an encampment the region does not change, so battles, sieges and upkeep
// still find the army where it is camped.
import {detach, restore, normalizeArmy} from './army.js';
import {march} from './strategy.js';
import {realTimeOfDay} from './world-clock.js';
import {syncParty, assignCompanion} from './travel-party.js';
import {retinueAction} from './retinue.js';

const need = (ok, msg) => { if (!ok) throw Error(msg); };
const camps = w => w.encampments ??= {};
const log = (w, entry) => { const l = w.armyMovements ??= []; l.push({day: w.day, ...entry}); if (l.length > 500) l.splice(0, l.length - 500); };
const placeOf = (w, id) => { const a = w.actors[id], e = w.exploration, loc = e?.locations?.[id]; return w.geography?.places?.[loc]?.region === a.regionId ? loc : a.regionId; };

export function encampment(w, id) { return w.encampments?.[id] ?? null; }

// Can this commander take personal journeys? Only with no soldiers, or from an encampment and within its region.
export function mayExplore(w, id, place) {
  const a = w.actors[id];
  if (!(a?.soldiers > 0)) return true;
  const c = encampment(w, id);
  return Boolean(c && !w.travel?.[id] && place?.region === c.region && a.regionId === c.region);
}

export function cancelMarch(w, id, {reason = 'player'} = {}) {
  const a = w.actors[id], t = w.travel?.[id];
  need(a?.alive && t, 'No march to cancel');
  const total = Math.max(1, t.due - (t.departed ?? t.due - 1)), left = Math.max(0, t.due - w.day);
  const refund = Number.isSafeInteger(t.cost) ? Math.floor(t.cost * Math.min(1, left / total)) : 0; // unspent provisions come back
  a.food = (a.food ?? 0) + refund;
  // Halt where the column actually is: the furthest place on its road reached so far, without crossing a
  // border (the kingdom only changes on arrival, so the army stays in the kingdom it is in).
  const via = t.route?.via ?? [], places = w.geography?.places ?? {}, done = Math.min(1, Math.max(0, (w.day - (t.departed ?? w.day)) / total));
  let halt = null;
  for (let k = Math.floor(done * (via.length - 1)); k >= 0 && !halt; k--) if (places[via[k]]?.region === a.regionId) halt = via[k];
  if (halt) (w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).locations[id] = halt;
  delete w.travel[id];
  (w.lastMarch ??= {})[id] = {destination: t.destination, cancelledDay: w.day};
  log(w, {actor: id, event: 'march halted', at: halt ?? a.regionId, destination: t.destination, refund, reason});
  return {at: halt ?? a.regionId, refund};
}

export function encamp(w, id, {reason = 'player'} = {}) {
  const a = w.actors[id];
  need(a?.alive && a.soldiers > 0, 'No army to encamp');
  need(!w.travel?.[id], 'Cancel or finish the march first');
  if (camps(w)[id]) return camps(w)[id];
  const c = camps(w)[id] = {region: a.regionId, place: placeOf(w, id), since: w.day, soldiers: a.soldiers};
  log(w, {actor: id, event: 'encamped', at: c.place, soldiers: a.soldiers, reason});
  return c;
}

export function delegateCommand(w, id, officerId) {
  const a = w.actors[id], o = w.actors[officerId], c = encampment(w, id), s = w.battleCommand?.officers?.[officerId];
  need(c, 'Encamp the army first');
  need(!c.delegate, 'Command is already delegated');
  need(o?.alive && o.age >= 18 && o.id !== id, 'Officer unavailable');
  need(s?.lord === id && s.status === 'active' && w.fealty?.[o.id]?.lord === id, 'Only a sworn officer who accepted your command can lead it');
  need(o.regionId === c.region && !w.exploration?.journeys?.[o.id] && !w.retinue?.away?.[o.id] && !w.travel?.[o.id] && !w.warLedger?.captives?.[o.id], 'The officer must be at the camp');
  need(a.soldiers > 0, 'No troops to delegate');
  normalizeArmy(a);
  const count = a.soldiers, army = detach(a, count);
  restore(o, army);
  c.delegate = {officer: o.id, army, count, day: w.day};
  log(w, {actor: id, event: 'command delegated', officer: o.id, soldiers: count});
  return c.delegate;
}

function reclaim(w, id) {
  const c = encampment(w, id), d = c?.delegate;
  if (!d) return 0;
  const a = w.actors[id], o = w.actors[d.officer];
  let back = 0;
  if (o?.alive) { normalizeArmy(o); const n = Math.min(d.count, o.soldiers); back = n; restore(a, detach(o, n)); } // only what the officer still has
  delete c.delegate;
  log(w, {actor: id, event: 'command resumed', officer: d.officer, soldiers: back, lost: d.count - back});
  return back;
}

export function rejoinArmy(w, id, travel) {
  const a = w.actors[id], c = encampment(w, id);
  need(a?.alive && c, 'No encamped army');
  need(!w.exploration?.journeys?.[id], 'Finish your current journey first');
  if (a.regionId === c.region && placeOf(w, id) === c.place) { const back = reclaim(w, id); c.rejoin = false; return {rejoined: true, soldiers: a.soldiers, reclaimed: back}; }
  need(a.regionId === c.region || !(a.soldiers > 0), 'The camp is out of reach');
  const step = travel(w, id, c.place); // a walk inside the same town is immediate; otherwise an ordinary journey
  if (step?.local) { const back = reclaim(w, id); c.rejoin = false; return {rejoined: true, soldiers: a.soldiers, reclaimed: back}; }
  c.rejoin = true;
  return {rejoined: false, travelling: true, to: c.place};
}

export function resumeMarch(w, id, destination) {
  const a = w.actors[id], c = encampment(w, id), target = destination ?? w.lastMarch?.[id]?.destination;
  need(a?.alive && target, 'No march to resume');
  need(!w.exploration?.journeys?.[id], 'Finish your current journey first');
  if (c) { need(!c.delegate, 'Take back command first (Rejoin army)'); need(placeOf(w, id) === c.place, 'Rejoin your army first'); }
  march(w, id, target);
  if (c) { delete w.encampments[id]; log(w, {actor: id, event: 'camp broken', at: c.place}); }
  delete w.lastMarch?.[id];
  return w.travel[id];
}

// After journeys resolve each day: commanders who set out to rejoin take command back on arrival.
export function armyMovementTick(w) {
  for (const [id, c] of Object.entries(w.encampments ?? {})) {
    const a = w.actors[id];
    if (!a?.alive) { delete w.encampments[id]; continue; }
    if (c.rejoin && !w.exploration?.journeys?.[id] && a.regionId === c.region && placeOf(w, id) === c.place) { reclaim(w, id); c.rejoin = false; }
    if (!a.soldiers && !c.delegate) delete w.encampments[id]; // nothing left in camp
  }
}

export function armyAction(w, id, b, {travel, turnBack, reroute, stop, secret} = {}) {
  switch (b?.action) {
    case 'turn-back': return turnBack(w, id);
    case 'reroute': if (!reroute) throw Error('Unknown army action'); return reroute(w, id);
    case 'stop': if (!stop) throw Error('Unknown army action'); return stop(w, id);
    case 'cancel': return cancelMarch(w, id);
    case 'encamp': return encamp(w, id);
    case 'explore': { const c = encamp(w, id); return {encamped: true, place: c.place, note: 'You may travel within ' + (w.regions[c.region]?.name ?? c.region) + ' while the army holds camp.'}; }
    case 'rejoin': return rejoinArmy(w, id, travel);
    case 'delegate': return delegateCommand(w, id, b.officer);
    case 'companion': return assignCompanion(w, id, b.officer, b.join);
    case 'retinue': return retinueAction(w, id, {...b, action: b.do}, secret);
    case 'resume': return resumeMarch(w, id, b.destination);
    default: throw Error('Unknown army action');
  }
}

// Player-facing army status, including real-time estimates from the persisted clock.
export function armyMovementView(w, id) {
  const a = w.actors[id], t = w.travel?.[id], c = encampment(w, id), name = r => w.regions[r]?.name ?? r;
  const march = t ? {destination: t.destination, destinationName: name(t.destination), origin: t.origin ?? a.regionId, originName: name(t.origin ?? a.regionId),
    departedDay: t.departed ?? null, arrivalDay: t.due, daysRemaining: Math.max(0, t.due - w.day), arrivesAt: realTimeOfDay(w, t.due)} : null;
  const camp = c ? {region: c.region, regionName: name(c.region), place: c.place, placeName: w.geography?.places?.[c.place]?.name ?? name(c.region), since: c.since,
    delegatedTo: c.delegate ? {id: c.delegate.officer, name: w.actors[c.delegate.officer]?.name, soldiers: c.delegate.count} : null,
    commanderAway: placeOf(w, id) !== c.place || Boolean(w.exploration?.journeys?.[id]), rejoining: Boolean(c.rejoin)} : null;
  const officers = Object.values(w.battleCommand?.officers ?? {}).filter(o => o.lord === id && o.status === 'active' && w.actors[o.officer]?.alive && w.actors[o.officer].regionId === a.regionId)
    .map(o => ({id: o.officer, name: w.actors[o.officer].name}));
  const j = w.exploration?.journeys?.[id], journey = j ? {destination: j.destination, destinationName: w.geography?.places?.[j.destination]?.name ?? j.destination, arrivalDay: j.due, daysRemaining: Math.max(0, j.due - w.day), arrivesAt: realTimeOfDay(w, j.due)} : null;
  return {march, camp, journey, canTurnBack: Boolean(j) && !j.returning, soldiers: a.soldiers ?? 0, nextDayAt: w.clock?.nextTickAt ? new Date(w.clock.nextTickAt).toISOString() : null,
    canCancel: Boolean(t), canEncamp: !t && !c && a.soldiers > 0, canExplore: !t && a.soldiers > 0, canRejoin: Boolean(c && !w.exploration?.journeys?.[id] && (camp.commanderAway || c.delegate)),
    canDelegate: Boolean(c && !c.delegate && officers.length), officers, canResume: Boolean(!t && w.lastMarch?.[id] && (!c || (!c.delegate && !camp.commanderAway))),
    resumeTo: w.lastMarch?.[id] ? {id: w.lastMarch[id].destination, name: name(w.lastMarch[id].destination)} : null};
}

// One-time, logged repair: release a commander whose march is stuck, at the last confirmed location.
export function releaseStalledMarch(w, id, reason) {
  const a = w.actors[id];
  if (!a?.alive) return null;
  const out = {actor: id, name: a.name, region: a.regionId, soldiersBefore: a.soldiers ?? 0, armyBefore: structuredClone(a.army ?? {}), goldBefore: a.gold, foodBefore: a.food};
  if (w.travel?.[id]) out.cancelled = cancelMarch(w, id, {reason});
  if (a.soldiers > 0) out.camp = encamp(w, id, {reason});
  out.soldiersAfter = a.soldiers ?? 0; out.goldAfter = a.gold;
  return out;
}

// Operator diagnostics (never shown to players): the persisted movement state of the named characters.
export function movementDiagnostics(w, ids) {
  const e = w.exploration ?? {};
  return ids.filter(id => w.actors[id]).map(id => { const a = w.actors[id]; return {id, name: a.name, alive: a.alive, account: !!a.accountId, kind: a.kind, regionId: a.regionId, location: e.locations?.[id] ?? null,
    soldiers: a.soldiers ?? 0, army: a.army ?? {}, gold: a.gold, food: a.food, march: w.travel?.[id] ?? null, journey: e.journeys?.[id] ?? null, encounter: e.encounters?.[id] ?? null,
    camp: w.encampments?.[id] ?? null, lastMarch: w.lastMarch?.[id] ?? null, captive: !!w.warLedger?.captives?.[id], turnBudget: a.turnBudget ?? null,
    missions: Object.values(w.missions ?? {}).filter(m => m.status === 'active' && m.assignment?.actorId === id).map(m => m.id), recent: (w.armyMovements ?? []).filter(m => m.actor === id).slice(-10)}; });
}

// Repair for movement frozen by a stopped world clock: a march or journey that has not advanced since it set out
// (the day never moved) is halted where it began, the army keeps everything and holds camp, and the campaign
// stays resumable. Anything that has made real progress is left alone. Safe to run again: it finds nothing.
export function releaseFrozenMovement(w, id, reason) {
  const a = w.actors[id];
  if (!a?.alive) return null;
  const t = w.travel?.[id], j = w.exploration?.journeys?.[id];
  const frozenMarch = t && (t.departed === undefined || t.departed >= w.day), frozenJourney = j && (j.departed === undefined || j.departed >= w.day);
  if (!frozenMarch && !frozenJourney) return {actor: id, changed: false};
  const out = {actor: id, name: a.name, changed: true, soldiersBefore: a.soldiers ?? 0, goldBefore: a.gold, foodBefore: a.food, armyBefore: structuredClone(a.army ?? {})};
  if (frozenMarch) { out.march = cancelMarch(w, id, {reason}); if (a.soldiers > 0) out.camp = encamp(w, id, {reason}); }
  if (frozenJourney) { const refund = j.food ?? 0; a.food = (a.food ?? 0) + refund; delete w.exploration.journeys[id]; syncParty(w, id); out.journey = {destination: j.destination, refund}; }
  out.soldiersAfter = a.soldiers ?? 0; out.goldAfter = a.gold; out.foodAfter = a.food;
  return out;
}
