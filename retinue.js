// Living retinue: people a lord sends on missions, leaves behind or sends ahead, and brings along on a shared mission.
// One record per person away from their lord, w.retinue.away[person]: nobody can hold two orders, and nobody is copied.
// Travel uses ordinary journey records ({detached: lord}); missions are the existing dispatches (engine.js decide/settle).
// A person is reunited only when both recorded locations are the same settlement: an unknown location is never presence.
import {localTown, stopPlan, travelMode, armyRations} from './exploration.js';
import {planRoute, storedRoute, nodeFor} from './travel-network.js';
import {decide, eligible, failMission, abandon, missionOf, NPC_PREFERENCES} from './engine.js';
import {branch} from './world.js';
import {joinBlock, dutyBlock, officersOf, recordedTown, travelsWith, settleHome} from './travel-party.js';
import {transferGold} from './integration.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isAutonomousNpc, isMinor} from './society-common.js';
import {apprenticeships} from './apprenticeship.js';
import {socialTrust} from './social-memory.js';
import {displayName, figureHint} from './npc-identity.js';
import {presentAt} from './settlement-view.js';
import {draw} from './variation.js';
import {missionOutcome, promiseBroken, waiting, rescued, mentoringTick, bondView} from './companion-bonds.js';
import {restore} from './army.js';

// Provisional balance, for Nicholas and Sid to confirm. The lord's share may only be set within the approved 5-10%.
export const SHARE = Object.freeze({min: 5, max: 10, initial: 5});
export const CONSENT = 45, MEET_PATIENCE = 3;
let share = SHARE.initial;
export function configureRetinue({sharePercent = SHARE.initial} = {}) {
  if (!Number.isInteger(sharePercent) || sharePercent < SHARE.min || sharePercent > SHARE.max) throw Error('The lord\'s share must be a whole number from 5 to 10 percent');
  return share = sharePercent;
}
const TROOPS = ['assault', 'defend'];
const need = (ok, why) => { if (!ok) throw Error(why); };
const state = w => w.retinue ??= {away: {}, asked: {}, shared: {}, reports: []};
const mine = (w, id) => Object.entries(w.retinue?.away ?? {}).filter(([, r]) => r.lord === id).sort(([a], [b]) => a < b ? -1 : 1);
const nameOf = (w, id) => displayName(w, w.actors[id]);
const placeName = (w, id) => w.geography?.places?.[id]?.name ?? null;
const report = (w, lord, person, event, detail = {}) => { const l = state(w).reports; l.push({day: w.day, lord, person, event, ...detail}); if (l.length > 300) l.splice(0, l.length - 300); };
const journey = (w, id) => w.exploration?.journeys?.[id];
const beside = (w, id, x) => { const town = !journey(w, id) && recordedTown(w, id); return !!town && !w.retinue?.away?.[x] && presentAt(w, x, town); };
const isProtege = (w, id, x) => apprenticeships(w).some(e => e.mentor === id && e.student === x);
const bond = (w, id, x) => w.actors[x]?.parentIds?.includes(id) ? 'child' : isProtege(w, id, x) ? 'protege' : w.battleCommand?.officers?.[x]?.lord === id ? 'officer' : null;

// ---- Willingness: loyalty above 30 lets someone be asked; the answer is still their own. The same question always gets the same answer.
export function willing(w, id, x, m, role, secret) {
  const a = w.actors[x], officer = w.battleCommand?.officers?.[x]?.lord === id, regard = officer ? w.fealty?.[x]?.loyalty ?? 50 : socialTrust(a, id);
  const likes = NPC_PREFERENCES[a.ambition]?.includes(m.category), hurt = (100 - (a.health ?? 100)) / 4, danger = m.difficulty / 4;
  const score = regard + (likes ? 15 : 0) + (role === 'leader' ? 5 : 0) - danger - hurt + draw(secret, 'retinue', x, m.id) * 20 - 10;
  if (score >= CONSENT) return {yes: true, why: likes ? 'This is work they care about' : 'They trust your judgement'};
  return {yes: false, why: hurt > 8 ? 'They are not well enough for it' : regard < 50 ? 'They are not devoted enough to you to take it on' : 'They judge it too hard for them'};
}

// Open work in the realm that a lord may hand on: never another person's private summons, never childhood lessons.
const open = (w, id, m) => m?.status === 'available' && w.day < m.expires && m.realm === w.actors[id].realm && m.category !== 'childhood' && !m.authority;
const approachFor = (m, asked, soldiers = 0) => {
  const can = m.approaches.filter(a => soldiers > 0 || !TROOPS.includes(a));
  need(!asked || m.approaches.includes(asked), 'Unknown approach'); need(!asked || can.includes(asked), 'That approach needs soldiers');
  return asked ?? can[0] ?? null;
};
const people = list => { need(Array.isArray(list) && list.every(x => typeof x === 'string') && new Set(list).size === list.length && list.length <= 4, 'Choose up to four people'); return list; };

// ---- Travel of someone on their own: a real route, their own stores, the ordinary arrival.
function ride(w, x, rec, to) {
  const a = w.actors[x], from = recordedTown(w, x) ?? localTown(w, a.regionId);
  if (!from || !to || from === to) return false;
  const route = planRoute(w, from, to, {mode: travelMode(w, x)}); if (!route) return false;
  a.food = Math.max(0, (a.food ?? 0) - route.food); // what they have: a hungry rider still comes home
  const toll = Math.min(route.toll, a.gold ?? 0); if (toll > 0) transferGold(w, 'actor:' + x, 'region:' + a.regionId, toll, 'ferry toll');
  w.exploration.journeys[x] = {destination: to, origin: a.regionId, departed: w.day, due: w.day + route.days, food: 0, from, route: storedRoute(route), detached: rec.lord};
  rec.expected = w.day + route.days; return true;
}
const rememberHome = (w, x, place) => { const o = w.battleCommand?.officers?.[x]; if (o) o.home ??= {place, known: !!w.exploration.locations[x]}; };
const daysTo = (w, x, from, to) => from === to ? 0 : planRoute(w, from, to, {mode: travelMode(w, x)})?.days ?? null;

// Where a person's mission can start from, without moving anybody: here, along the lord's road, or in the mission's own kingdom.
function wayTo(w, id, x, m) {
  const j = journey(w, id);
  if (j) {
    if (!travelsWith(w, id, x)) return {why: 'Not travelling with you'};
    const stop = stopPlan(w, id);
    if (!stop && w.day <= (j.departed ?? w.day)) return {why: 'You have only just set out: wait until the first day on the road has passed'};
    if (!stop) return {why: 'The next stop is your destination: send them when you arrive'};
    if (w.geography.places[stop.at]?.region !== m.regionId) return {why: 'Your next stop is not in ' + (w.regions[m.regionId]?.name ?? 'the mission\'s kingdom')};
    return {site: stop.at, days: stop.days, food: 0, toll: 0, stop};
  }
  const town = recordedTown(w, id);
  if (!town) return {why: 'Your own whereabouts are not recorded: visit a town first'};
  if (!beside(w, id, x)) return {why: 'Not in ' + (placeName(w, town) ?? 'this town') + ' with you'};
  if (m.regionId === w.actors[id].regionId) return {site: town, days: 0, food: 0, toll: 0};
  const site = nodeFor(w, m.regionId), route = site && planRoute(w, town, site, {mode: travelMode(w, x)});
  return route ? {site, days: route.days, food: route.food, toll: route.toll} : {why: 'No road leads there'};
}
function dispatchBlock(w, id, x, m) {
  if (w.battleCommand?.officers?.[x]?.lord !== id) return 'Only your sworn officers can be sent';
  if (w.retinue?.away?.[x]) return 'Already away on your orders';
  const why = travelsWith(w, id, x) ? ((w.actors[x].health ?? 100) < 50 ? 'Too badly hurt' : null) : joinBlock(w, id, x); if (why) return why;
  if (!m) return null;
  const a = w.actors[x], way = wayTo(w, id, x, m);
  if (way.why) return way.why;
  if (m.targetId && m.targetId !== x || !eligible(w, m, a)) return 'Not eligible for this mission';
  if (!approachFor(m)) return 'This mission needs soldiers';
  if (a.gold < m.cost.gold + way.toll || a.food < m.cost.food + way.food) return 'Lacks the supplies for it (' + (m.cost.gold + way.toll) + ' gold, ' + (m.cost.food + way.food) + ' food)';
  return null;
}

function dispatch(w, id, b, secret) {
  const m = w.missions[b.mission], x = b.officer; need(typeof x === 'string' && Object.hasOwn(w.actors, x), 'Choose an officer');
  need(open(w, id, m), 'That mission is no longer on offer');
  const why = dispatchBlock(w, id, x, m); need(!why, nameOf(w, x) + ' cannot go: ' + why);
  const approach = approachFor(m, b.approach), way = wayTo(w, id, x, m), j = journey(w, id);
  const meet = b.meet ?? (j ? localTown(w, j.destination) : recordedTown(w, id));
  need(typeof meet === 'string' && localTown(w, meet) === meet && daysTo(w, x, way.site, meet) !== null, 'Choose a settlement they can reach to meet you');
  const answer = willing(w, id, x, m, 'leader', secret);
  if (!answer.yes) return {declined: true, message: nameOf(w, x) + ' declines. ' + answer.why + '.'};
  decide(w, {missionId: m.id, actorId: x, decision: 'accept', approach, secret, travelling: true});
  m.assignment.due += way.days; // the work begins when they get there
  const rec = state(w).away[x] = {lord: id, order: 'mission', mission: m.id, title: m.title, rate: share, site: way.site, meet, since: w.day, seen: {place: j ? way.site : recordedTown(w, id), day: w.day}, phase: way.days ? 'outbound' : 'mission',
    patience: b.meet ? MEET_PATIENCE : 0};
  rememberHome(w, x, recordedTown(w, x) ?? recordedTown(w, id));
  if (way.stop) { // they ride on to the next stop with their own part of the party's provisions
    const s = way.stop, total = Math.max(1, j.due - j.departed), riders = 1 + Object.values(w.exploration.journeys).filter(k => k.with === id).length;
    const each = Math.max(0, Math.floor((j.food - (w.encampments?.[id] ? 0 : armyRations(w.actors[id].soldiers ?? 0, total))) / riders));
    j.food -= each; w.actors[x].food += Math.floor(each * Math.max(0, j.due - s.due) / total);
    w.exploration.journeys[x] = {destination: s.at, origin: j.origin, setOut: j.setOut ?? j.departed, departed: s.departed, due: s.due, food: 0, from: j.from, route: s.route, detached: id};
  } else { w.exploration.locations[x] = recordedTown(w, id); ride(w, x, rec, way.site); }
  rec.promised = rec.expected = m.assignment.due + daysTo(w, x, way.site, meet);
  report(w, id, x, 'dispatched', {mission: m.id, title: m.title});
  return {message: nameOf(w, x) + ' sets out for "' + m.title + '" and will look for you at ' + placeName(w, meet) + ' about day ' + rec.expected + '. ' + share + '% of what they earn comes to you when you meet.'};
}

// ---- The rest of the retinue: wait here, or ride ahead to a meeting place, under a temporary commander.
function order(w, id, b) {
  const ids = people(b.officers); need(ids.length, 'Choose who receives the order');
  need(b.order === 'wait' || b.order === 'rendezvous', 'Order them to wait or to ride to a meeting place');
  need(ids.includes(b.commander), 'Choose who commands them while you are away');
  const town = recordedTown(w, id); need(!journey(w, id) && town, 'Give these orders in a town, before you set out');
  for (const x of ids) { const why = dispatchBlock(w, id, x) ?? (beside(w, id, x) ? null : 'Not here with you'); need(!why, nameOf(w, x) + ' cannot take that order: ' + why); }
  const to = b.order === 'wait' ? town : b.place, a = w.actors[id]; let food = 0, toll = 0;
  if (b.order === 'rendezvous') {
    need(typeof to === 'string' && to !== town && localTown(w, to) === to, 'Choose another settlement as the meeting place');
    for (const x of ids) { const r = planRoute(w, town, to, {mode: 'foot'}); need(r, 'No road leads there'); food += r.food; toll += r.toll; }
    need(a.food >= food, 'Insufficient provisions: ' + food + ' food needed to send them'); need(a.gold >= toll, 'Ferry toll of ' + toll + ' gold needed');
    a.food -= food; if (toll) transferGold(w, 'actor:' + id, 'region:' + a.regionId, toll, 'ferry toll');
  }
  for (const x of ids) {
    rememberHome(w, x, town); w.exploration.locations[x] = town;
    state(w).away[x] = {lord: id, order: b.order, commander: b.commander, meet: to, since: w.day, seen: {place: town, day: w.day}, phase: 'waiting', expected: w.day};
    if (to !== town) { const r = planRoute(w, town, to, {mode: 'foot'}); w.exploration.journeys[x] = {destination: to, origin: a.regionId, departed: w.day, due: w.day + r.days, food: 0, from: town, route: storedRoute(r), detached: id}; Object.assign(w.retinue.away[x], {phase: 'travelling', expected: w.day + r.days}); }
    report(w, id, x, b.order, {place: to});
  }
  return {message: ids.map(x => nameOf(w, x)).join(', ') + (to === town ? ' will wait at ' : ' ride for ') + placeName(w, to) + ' under ' + nameOf(w, b.commander) + '.'};
}
function recall(w, id, b) {
  const r = w.retinue?.away?.[b.officer]; need(r?.lord === id && r.order !== 'mission', 'No waiting officer to call back');
  need(!journey(w, id) && !journey(w, b.officer) && recordedTown(w, id) && recordedTown(w, id) === recordedTown(w, b.officer), 'You must be in the same place to call them back');
  reunite(w, b.officer, r); return {message: nameOf(w, b.officer) + ' is with you again.'};
}

// ---- Shared missions: ask first, with the terms; commit only on those same terms.
function memberBlock(w, id, x) {
  const a = w.actors[x];
  if (!a?.alive || hiddenHeirs(w, id).has(x) || !bond(w, id, x)) return 'Only your sworn officers, children and apprentices can be asked';
  if (isMinor(w, a)) return 'Too young: only lessons and childhood opportunities are open to them';
  if (!isAutonomousNpc(a)) return 'Decides for themselves';
  if (w.retinue?.away?.[x]) return 'Away on your orders';
  const why = dutyBlock(w, x); if (why) return why;
  if (!beside(w, id, x)) return 'Not here with you';
  return (a.health ?? 100) < 50 ? 'Too badly hurt' : null;
}
// Gold in equal parts, any odd coin to the leader; the leader earns most of the experience and renown, the others share the rest.
export function allocation(m, leader, supporters) {
  const n = supporters.length + 1, each = Math.floor(m.reward.gold / n), xp = n > 1 ? Math.floor(m.reward.experience * .4 / (n - 1)) : 0;
  return [{id: leader, role: 'leader', gold: m.reward.gold - each * (n - 1), experience: m.reward.experience - xp * (n - 1)}, ...supporters.map(id => ({id, role: 'support', gold: each, experience: xp}))];
}
function team(w, id, b) {
  const m = w.missions[b.mission], others = people(b.companions ?? []), leader = b.leader ?? id;
  need(open(w, id, m) && (!m.targetId || m.targetId === leader), 'That mission is no longer on offer');
  need(others.length && !others.includes(id), 'Choose who comes with you'); need(leader === id || others.includes(leader), 'The leader must be one of the party');
  need(!journey(w, id) && recordedTown(w, id) && w.actors[id].regionId === m.regionId, 'You must be in a town in ' + (w.regions[m.regionId]?.name ?? 'the mission\'s kingdom'));
  need(!w.travel?.[id] && !w.warLedger?.captives?.[id], 'You cannot take on a mission now'); need(!isMinor(w, w.actors[id]), 'Only adults lead missions'); need(!missionOf(w, id), 'You are already on a mission');
  need(leader === id || ['child', 'protege'].includes(bond(w, id, leader)), 'Only you, your grown child or your apprentice can lead');
  need(![id, ...others].includes(m.issuerId), 'Whoever set the mission cannot take part'); need(eligible(w, m, w.actors[leader]), (leader === id ? 'You are' : nameOf(w, leader) + ' is') + ' not eligible to lead this mission');
  for (const x of others) { const why = memberBlock(w, id, x); need(!why, nameOf(w, x) + ' cannot come: ' + why); }
  return {m, others, leader, supporters: [id, ...others].filter(x => x !== leader)};
}
function invite(w, id, b, secret) {
  const {m, others, leader, supporters} = team(w, id, b);
  const answers = others.map(x => ({id: x, name: nameOf(w, x), role: x === leader ? 'leader' : 'support', ...willing(w, id, x, m, x === leader ? 'leader' : 'support', secret)}));
  const terms = allocation(m, leader, supporters).map(t => ({...t, name: nameOf(w, t.id)}));
  state(w).asked[id] = {mission: m.id, title: m.title, day: w.day, leader, companions: [...others].sort(), answers, terms, cost: {...m.cost}};
  return {message: answers.map(x => x.name + (x.yes ? ' accepts' : ' declines (' + x.why + ')')).join('; ') + '.', asked: w.retinue.asked[id]};
}
function begin(w, id, b, secret) {
  const {m, others, leader, supporters} = team(w, id, b), asked = w.retinue?.asked?.[id];
  need(asked?.mission === m.id && asked.day === w.day && asked.leader === leader && JSON.stringify(asked.companions) === JSON.stringify([...others].sort()), 'Ask them first, so that everyone knows the terms');
  for (const x of others) { const r = willing(w, id, x, m, x === leader ? 'leader' : 'support', secret); need(r.yes, nameOf(w, x) + ' declines: ' + r.why); }
  const soldiers = leader === id ? b.soldiers ?? 0 : 0, approach = approachFor(m, b.approach, soldiers); need(approach, 'This mission needs soldiers');
  decide(w, {missionId: m.id, actorId: leader, decision: 'accept', approach, soldiers, secret, payerId: id});
  m.assignment.party = supporters; delete w.retinue.asked[id];
  state(w).shared[m.id] = {lord: id, leader, day: w.day};
  for (const x of others) { rememberHome(w, x, recordedTown(w, id)); w.exploration.locations[x] = recordedTown(w, id); }
  report(w, id, leader, 'shared mission begun', {mission: m.id, title: m.title});
  return {message: '"' + m.title + '" begins, led by ' + (leader === id ? 'you' : nameOf(w, leader)) + '. It ends about day ' + m.assignment.due + '.'};
}
function callOff(w, id, b) {
  const s = w.retinue?.shared?.[b.mission]; need(s?.lord === id && w.missions[b.mission]?.status === 'active', 'No shared mission to call off');
  const m = w.missions[b.mission], asked = [s.leader, ...(m.assignment.party ?? [])].filter(x => x !== id);
  abandon(w, b.mission, s.leader); for (const x of asked) promiseBroken(w, id, x, m.title); return {message: 'You call the mission off.'};
}

// A captor's demand reaches the lord after three days. Paying it frees their officer, who rides home to the meeting place.
export const DEMAND_DAYS = 3;
const demand = (w, id, x) => { const c = w.warLedger?.captives?.[x]; return w.retinue?.away?.[x]?.lord === id && c && !c.political && Number.isSafeInteger(c.ransom) && c.ransom > 0 && w.actors[c.captor]?.alive && w.day - (c.day ?? w.day) >= DEMAND_DAYS ? c : null; };
function ransom(w, id, b) {
  const x = b.officer, c = typeof x === 'string' ? demand(w, id, x) : null; need(c, 'Nobody has asked you for a ransom for them'); need(c.captor !== id && (w.actors[id].gold ?? 0) >= c.ransom, 'The ransom is ' + c.ransom + ' gold');
  transferGold(w, 'actor:' + id, 'actor:' + c.captor, c.ransom, 'ransom of ' + x); if (c.units) restore(w.actors[x], c.units); delete w.warLedger.captives[x];
  rescued(w, id, x); report(w, id, x, 'ransomed', {paid: c.ransom}); return {message: 'You pay ' + c.ransom + ' gold. ' + nameOf(w, x) + ' is free and will look for you at ' + placeName(w, w.retinue.away[x].meet) + '.'};
}

export function retinueAction(w, id, b, secret) {
  need(w.actors[id]?.alive, 'Living lord required'); need(typeof secret === 'string' && secret.length >= 16, 'invalid secret');
  switch (b?.action) {
    case 'dispatch': return dispatch(w, id, b, secret);
    case 'order': return order(w, id, b);
    case 'recall': return recall(w, id, b);
    case 'invite': return invite(w, id, b, secret);
    case 'begin': return begin(w, id, b, secret);
    case 'call-off': return callOff(w, id, b);
    case 'ransom': return ransom(w, id, b);
    default: throw Error('Unknown retinue order');
  }
}

// ---- Every day, after journeys have arrived.
function reunite(w, x, rec) {
  const lord = rec.lord, town = recordedTown(w, x); delete w.retinue.away[x]; // first: the share can be paid only once
  let paid = 0, owed = 0;
  if (rec.order === 'mission') { owed = Math.floor((rec.earned ?? 0) * rec.rate / 100); paid = Math.min(owed, w.actors[x].gold ?? 0); if (paid > 0) transferGold(w, 'actor:' + x, 'actor:' + lord, paid, 'retinue share of ' + rec.mission); }
  if (rec.order === 'mission') missionOutcome(w, lord, x, w.missions[rec.mission], rec.result, {led: true}); // the account is settled face to face
  settleHome(w, x, town);
  report(w, lord, x, 'reunited', {place: town, ...(rec.order === 'mission' ? {mission: rec.mission, title: rec.title, result: rec.result, earned: rec.earned ?? 0, rate: rec.rate, owed, paid} : {})});
}
export function retinueTick(w, secret) {
  const s = w.retinue; if (!s) return; mentoringTick(w);
  for (const [mid, sh] of Object.entries(s.shared)) {
    const m = w.missions[mid], a = w.actors[sh.leader];
    if (m?.status === 'active') {
      if (!a?.alive || w.warLedger?.captives?.[a.id]) failMission(w, mid);
      else if (m.assignment.branch?.pending && isAutonomousNpc(a)) branch(w, mid, a.id, (a.personality?.compassion ?? 50) >= 60 && a.food >= 5 ? 'aid' : a.ambition === 'military_glory' ? 'press' : 'caution'); // the leader's own decision
    }
    if (m?.status === 'active') continue;
    delete s.shared[mid]; for (const x of [sh.leader, ...(m?.assignment?.party ?? [])]) if (x !== sh.lord && w.actors[x]?.alive && !w.warLedger?.captives?.[x]) missionOutcome(w, sh.lord, x, m, m?.status, {led: x === sh.leader});
    report(w, sh.lord, sh.leader, 'shared mission ended', {mission: mid, title: m?.title ?? null, result: m?.status ?? 'unknown', shares: m?.outcome?.shares ?? {}});
  }
  for (const [x, rec] of Object.entries(s.away)) {
    const a = w.actors[x], lord = w.actors[rec.lord], captive = !!w.warLedger?.captives?.[x], m = rec.mission && w.missions[rec.mission];
    if (m?.status === 'active' && (captive || !a?.alive)) failMission(w, m.id); // no reward for work nobody did
    const o = w.battleCommand?.officers?.[x];
    if (!a?.alive || !lord?.alive || o?.lord !== rec.lord || o.status !== 'active' || w.fealty?.[x]?.lord !== rec.lord) { delete s.away[x]; report(w, rec.lord, x, a?.alive ? 'left your service' : 'will not return'); continue; }
    if (captive) { rec.phase = 'missing'; continue; }
    if (rec.order === 'mission' && rec.result === undefined) {
      if (m?.status === 'active') { rec.phase = journey(w, x) ? 'outbound' : 'mission'; continue; }
      rec.result = m?.status ?? 'unknown'; rec.earned = m?.assignment?.actorId === x ? m.outcome?.gold ?? 0 : 0; rec.phase = 'returning';
      if (ride(w, x, rec, rec.meet)) continue;
    }
    if (journey(w, x)) { rec.phase = rec.order === 'mission' ? 'returning' : 'travelling'; continue; }
    const here = recordedTown(w, x), j = journey(w, rec.lord), there = j || w.travel?.[rec.lord] ? null : recordedTown(w, rec.lord), away = !there || there !== here || !!missionOf(w, rec.lord);
    if (away) rec.parted = true;
    if (here && here === there && (rec.order === 'mission' || rec.parted && !missionOf(w, rec.lord))) { reunite(w, x, rec); continue; }
    if (rec.phase !== 'waiting') { rec.phase = 'waiting'; rec.waitingSince = w.day; }
    if (here === rec.meet && here !== there) waiting(w, rec.lord, x, rec, !!j || !!w.travel?.[rec.lord] || !!missionOf(w, rec.lord) || !!w.warLedger?.captives?.[rec.lord]);
    if (rec.order !== 'mission') continue; // the others keep to the place they were given
    const heading = j ? localTown(w, j.destination) : there; // word left for them at the meeting place
    if (heading && heading !== here && w.day - rec.waitingSince >= rec.patience) { rec.meet = heading; rec.patience = 0; if (ride(w, x, rec, heading)) rec.phase = 'returning'; }
  }
}

// ---- What the lord may know: orders given, where each was last seen, when to expect them. Not live positions;
// a mission's outcome or a capture is told only when they meet again.
export function retinueView(w, id) {
  const s = w.retinue, busy = missionOf(w, id), town = journey(w, id) ? null : recordedTown(w, id), officers = officersOf(w, id).map(o => o.officer), hidden = hiddenHeirs(w, id);
  const child = Object.values(w.actors).filter(a => a.alive && a.parentIds?.includes(id) && !hidden.has(a.id)).map(a => a.id), pupils = apprenticeships(w).filter(e => e.mentor === id && !hidden.has(e.student)).map(e => e.student);
  const folk = [...new Set([...child, ...pupils, ...officers])].filter(x => w.actors[x]?.alive && bond(w, id, x)).sort();
  const missions = Object.values(w.missions ?? {}).filter(m => open(w, id, m) && (!m.targetId || m.targetId === id)).sort((a, b) => b.reward.gold - a.reward.gold || (a.id < b.id ? -1 : 1)).slice(0, 12);
  return {
    share: {percent: share, ...SHARE}, town, lordBusy: busy ? {id: busy.id, title: busy.title, due: busy.assignment.due} : null,
    people: folk.map(x => ({id: x, name: nameOf(w, x), bond: bond(w, id, x), record: bondView(w, id, x), mayLead: bond(w, id, x) !== 'officer', dispatchWhy: dispatchBlock(w, id, x), joinWhy: memberBlock(w, id, x)})),
    missions: missions.map(m => ({id: m.id, title: m.title, objective: m.objective, region: m.regionId, regionName: w.regions[m.regionId]?.name, days: m.duration, expires: m.expires, difficulty: m.difficulty, cost: {gold: m.cost.gold, food: m.cost.food}, reward: {gold: m.reward.gold, experience: m.reward.experience},
      remittance: Math.floor(m.reward.gold * share / 100), approaches: m.approaches, needsTroops: !approachFor(m), eligibleLord: eligible(w, m, w.actors[id]), dispatch: m.targetId ? [] : officers.map(x => ({id: x, why: dispatchBlock(w, id, x, m)}))})),
    asked: s?.asked?.[id]?.day === w.day && w.missions[s.asked[id].mission]?.status === 'available' ? s.asked[id] : null,
    shared: Object.entries(s?.shared ?? {}).filter(([, v]) => v.lord === id).map(([mid, v]) => { const m = w.missions[mid]; return {mission: mid, title: m?.title, leader: v.leader, leaderName: nameOf(w, v.leader), participants: [v.leader, ...(m?.assignment?.party ?? [])].map(x => ({id: x, name: nameOf(w, x)})), due: m?.assignment?.due}; }),
    away: awayView(w, id),
    reports: (s?.reports ?? []).filter(r => r.lord === id).slice(-10).reverse().map(r => ({...r, lord: undefined, name: w.actors[r.person] ? nameOf(w, r.person) : null, placeName: placeName(w, r.place)})),
  };
}
// Detached people for the page and for rendering (Gravity). beside: truly in the same settlement as the lord now.
export function awayView(w, id) {
  const town = journey(w, id) ? null : recordedTown(w, id);
  return mine(w, id).map(([x, r]) => {
    const near = !!town && !journey(w, x) && !w.warLedger?.captives?.[x] && recordedTown(w, x) === town, overdue = r.expected < w.day;
    return {id: x, name: nameOf(w, x), ransom: demand(w, id, x)?.ransom ?? null, figure: figureHint(w.actors[x]), order: r.order, mission: r.mission ? {id: r.mission, title: r.title} : null, commander: r.commander ? {id: r.commander, name: nameOf(w, r.commander)} : null,
      status: near ? 'here' : r.order === 'mission' ? 'on their mission or returning' : r.order === 'wait' ? 'waiting' : overdue || r.expected === w.day ? 'due at the meeting place' : 'riding to the meeting place',
      beside: near, meet: {id: r.meet, name: placeName(w, r.meet)}, expected: r.promised ?? r.expected, overdue: r.order === 'mission' && (r.promised ?? r.expected) < w.day, lastKnown: {...r.seen, name: placeName(w, r.seen.place)}, share: r.rate ?? null};
  });
}
