// Retire for the night: a proper bed where one is really available, and an honest account on return.
// Lodging gives rest and small professional benefits. It is never what keeps an absent player safe: the Right of Absence
// (absence.js) applies everywhere, outdoors too, and nothing there reads this file.
// Nothing is paid in advance: each night is charged as it passes, for no more nights than the player chose.
import {transferGold} from './integration.js';
import {careerCredit} from './professions.js';
import {recordedTown, partyView} from './travel-party.js';
import {displayName} from './npc-identity.js';
import {socialTrust} from './social-memory.js';
import {isAutonomousNpc, isMinor, isCaptive} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {profileOf} from './settlement-view.js';
import {missionOf} from './engine.js';
import {retinueAction, retinueView} from './retinue.js';
import {hostingSteward, guestBlock, guestsFed} from './castles.js';

// Provisional balance for Nicholas and Sid. health: extra recovery per night on top of the ordinary daily recovery.
// The inn and monastery prices are the ones the game already charged.
export const LODGING = Object.freeze({
  home: {label: 'Your own hall', price: 0, health: 8, trades: ['household', 'diplomat']},
  castle: {label: 'Guest chamber', price: 10, health: 8, trades: ['soldier', 'swordsman', 'diplomat', 'household']},
  inn: {label: 'Room at the inn', price: 5, health: 5, trades: ['merchant', 'explorer', 'spy']},
  monastery: {label: 'Monastery guest house', price: 3, health: 6, trades: ['clergy', 'scholar', 'physician']},
  church: {label: 'Pallet in the church', price: 0, health: 3, trades: ['clergy']},
  house: {label: 'Members\u2019 house', price: 0, health: 5, trades: []},
  camp: {label: 'Camp', price: 0, food: 1, health: 2, trades: ['soldier', 'explorer']},
});
export const MAX_NIGHTS = 7, INVITE_DAYS = 7, BENEFIT_DAYS = 3;
const HOUSES = {guild: ['Guildhall', ['artisan', 'merchant', 'miner', 'farmer']], academy: ['Academy lodgings', ['scholar', 'physician', 'explorer', 'diplomat']], coven: ['Wizard\u2019s tower', ['witch', 'sorcerer', 'seer']], militaryOrder: ['Barracks of the order', ['soldier', 'swordsman', 'sailor']], religiousOrder: ['House of the order', ['clergy']]};
const need = (ok, why) => { if (!ok) throw Error(why); };
const state = w => { const s = w.lodging ??= {}; for (const k of ['stays', 'invites', 'answers', 'benefit', 'seen', 'briefings']) s[k] ??= {}; s.log ??= []; return s; };
const note = (w, id, event, detail = {}) => { const l = state(w).log; l.push({day: w.day, actor: id, event, ...detail}); if (l.length > 500) l.splice(0, l.length - 500); };
const onRoad = (w, id) => !!w.exploration?.journeys?.[id];
const places = w => w.geography?.places ?? {};
const holds = (w, id, p) => !!p && (p.owner === id || p.governor === id || ['fortress', 'city'].includes(p.type) && w.regions?.[p.region]?.owner === id);
const hostOf = (w, p) => ['fortress', 'fiefdom'].includes(p?.type) ? [p.owner, p.governor, p.commander].find(x => w.actors[x]?.alive) ?? null : null;
// With no lord to receive guests, the castle's steward does, in the lord's name: the invitation belongs to the castle and the
// price goes to whoever the castle answers to, never to the steward.
const keeperOf = (w, p) => hostOf(w, p) ? null : hostingSteward(w, p?.id);
const inviteFor = (w, host, id, place) => { const v = w.lodging?.invites?.[host + '>' + id]; return v && v.place === place && v.expires >= w.day ? v : null; };

// Every bed really open to this character here and now. `why` says what is missing.
export function lodgingOptions(w, id) {
  const a = w.actors[id], out = [], add = (key, kind, x = {}) => out.push({key, kind, ...LODGING[kind], food: LODGING[kind].food ?? 0, ...x});
  if (!a?.alive) return out;
  const camp = where => add('camp', 'camp', {label: where, why: (a.food ?? 0) < 1 ? 'You need 1 food a night to keep a camp' : null});
  if (onRoad(w, id)) { camp('Camp beside the road'); return out; }
  if (w.travel?.[id]) { camp('Camp with your marching army'); return out; }
  const town = recordedTown(w, id), p = places(w)[town];
  if (!p) return out;
  const poor = price => (a.gold ?? 0) < price ? 'You need ' + price + ' gold a night' : null, estate = Object.values(w.estates?.records ?? {}).find(r => r.place === town && r.owner === id && !r.condition);
  if (holds(w, id, p) || estate) add('home', 'home', {label: holds(w, id, p) ? 'Your own hall at ' + p.name : 'Your own property in ' + p.name});
  const keeper = keeperOf(w, p), host = keeper ?? hostOf(w, p);
  if (host && host !== id && !holds(w, id, p) && !hiddenHeirs(w, id).has(host)) {
    const v = inviteFor(w, keeper ? town : host, id, town), shut = guestBlock(w, town), name = displayName(w, w.actors[host]), price = v?.price ?? LODGING.castle.price;
    add('castle', 'castle', {label: (keeper ? 'Guest chamber at ' + p.name + ', kept by ' + name : 'Guest of ' + name + ' at ' + p.name), host, keeper: !!keeper, price, mayAsk: !shut && !v && isAutonomousNpc(w.actors[host]), why: shut ? shut : v ? poor(price) : isAutonomousNpc(w.actors[host]) ? 'Ask ' + name + ' for hospitality first' : name + ' has not invited you'});
  }
  const inn = places(w)[town + '-tavern']; if (inn) add('inn', 'inn', {label: 'A room at ' + inn.name, why: poor(LODGING.inn.price)});
  if (p.type === 'religious') { const free = a.professions?.clergy?.active || (a.gold ?? 0) < LODGING.monastery.price; add('monastery', 'monastery', {label: 'The guest house of ' + p.name, price: free ? 0 : LODGING.monastery.price, ...(free ? {note: a.professions?.clergy?.active ? 'Clergy stay as brothers and sisters' : 'Nobody is turned away for want of an offering'} : {})}); }
  else if (profileOf(w, p).civic?.some(([k]) => k === 'chapel')) add('church', 'church', {label: 'A pallet in the church of ' + p.name});
  if (p.type === 'city') for (const i of Object.values(w.institutions?.records ?? {})) if (HOUSES[i.type] && i.region === p.region && !i.closed && i.members?.[id]) add('house:' + i.id, 'house', {label: HOUSES[i.type][0] + ' of ' + i.name, trades: HOUSES[i.type][1]});
  if (w.encampments?.[id] && w.encampments[id].region === a.regionId) camp('Your encampment');
  return out;
}
const optionNow = (w, id, key) => lodgingOptions(w, id).find(o => o.key === key);
const guests = (w, id) => partyView(w, id).present.map(x => x.id).filter(x => !w.retinue?.away?.[x]);
const tradeOf = (a, o) => o.trades.find(t => a.professions?.[t]?.active) ?? null;

// An NPC host decides for themselves; the same day always brings the same answer.
function ask(w, id) {
  const o = optionNow(w, id, 'castle'); need(o?.mayAsk, o ? 'You do not need to ask' : 'No lord keeps a hall here');
  const s = state(w), key = (o.keeper ? recordedTown(w, id) : o.host) + '>' + id, host = w.actors[o.host], name = displayName(w, host); need(s.answers[key] !== w.day, name + ' has already answered you today');
  need(!isMinor(w, w.actors[id]) && !isMinor(w, host), 'Only adults can ask for or give hospitality'); need(!isCaptive(w, o.host), name + ' cannot receive guests');
  s.answers[key] = w.day; const sworn = w.fealty?.[id]?.lord === o.host || w.fealty?.[o.host]?.lord === id, trust = socialTrust(host, id);
  if (!sworn && trust < 40) return {message: name + ' does not know you well enough to open their gates.'};
  const price = sworn || trust >= 60 ? 0 : LODGING.castle.price; s.invites[key] = {place: recordedTown(w, id), price, expires: w.day + INVITE_DAYS};
  return {message: name + (price ? ' will lodge you for ' + price + ' gold a night.' : ' welcomes you as a guest.')};
}
function invite(w, id, b) {
  const p = places(w)[recordedTown(w, id)], g = w.actors[b.guest]; need(!onRoad(w, id) && holds(w, id, p) && hostOf(w, p) === id, 'You can invite guests only to a castle or estate you hold, from within it');
  need(typeof b.guest === 'string' && Object.hasOwn(w.actors, b.guest) && g.alive && b.guest !== id && !hiddenHeirs(w, id).has(b.guest) && !isMinor(w, g) && !isMinor(w, w.actors[id]), 'Choose an adult guest'); const price = b.price ?? 0; need(Number.isInteger(price) && price >= 0 && price <= 50, 'A guest pays from 0 to 50 gold a night');
  state(w).invites[id + '>' + b.guest] = {place: p.id, price, expires: w.day + INVITE_DAYS}; return {message: displayName(w, g) + ' may stay at ' + p.name + ' until day ' + (w.day + INVITE_DAYS) + (price ? ' for ' + price + ' gold a night.' : '.')};
}
function retire(w, id, b) {
  const a = w.actors[id], s = state(w); need(a?.alive && !isCaptive(w, id), 'You cannot retire now'); need(!s.stays[id], 'You have already retired');
  const o = optionNow(w, id, b.lodging), nights = b.nights ?? 1; need(o, 'That lodging is not open to you here'); need(!o.why, o.why); need(Number.isInteger(nights) && nights >= 1 && nights <= MAX_NIGHTS, 'Choose from 1 to ' + MAX_NIGHTS + ' nights');
  need(!(a.venueDay?.day === w.day && a.venueDay.counts?.lodging), 'You already have a room for tonight');
  const free = b.free ?? []; need(Array.isArray(free) && free.every(x => typeof x === 'string') && new Set(free).size === free.length, 'Choose who may look for work'); const here = guests(w, id);
  need(!free.length || !onRoad(w, id), 'Your companions look for work only from a town'); need(free.every(x => here.includes(x)), 'Only companions who are with you can be given leave');
  s.stays[id] = {key: o.key, kind: o.kind, label: o.label, place: onRoad(w, id) || w.travel?.[id] ? null : recordedTown(w, id), price: o.price, since: w.day, nights, slept: 0, free: [...free]};
  s.seen[id] = snapshot(w, id); note(w, id, 'retired', {label: o.label, nights});
  return {message: 'You retire for the night: ' + o.label + '. ' + (o.price ? o.price + ' gold each for you and any companion who sleeps there, paid as each night passes, for at most ' + nights + (nights === 1 ? ' night.' : ' nights.') : o.food ? 'Each night uses 1 food for each of you.' : 'There is nothing to pay.')};
}
function rise(w, id) {
  const s = state(w); need(s.stays[id], 'You are not resting'); const st = s.stays[id]; delete s.stays[id];
  note(w, id, 'rose', {label: st.label}); return {message: 'You rise and take up your day.'};
}
export function lodgingAction(w, id, b) {
  switch (b?.action) {
    case 'retire': return retire(w, id, b);
    case 'rise': return rise(w, id);
    case 'ask': return ask(w, id);
    case 'invite': return invite(w, id, b);
    case 'read': need(w.lodging?.briefings?.[id], 'No account to put away'); delete w.lodging.briefings[id]; return {message: 'Put away.'};
    default: throw Error('Unknown lodging action');
  }
}

const heal = (a, n) => { const was = a.health ?? 100; a.health = Math.min(100, was + n); for (const i of a.injuries ?? []) i.remaining = Math.max(0, (i.remaining ?? i.severity) - n); if (a.injuries) a.injuries = a.injuries.filter(i => i.remaining > 0); return a.health - was; };
// One night passes. Whoever has left, or whose bed is no longer open to them, simply stops lodging there: nothing is taken.
export function lodgingTick(w, secret) {
  const s = w.lodging; if (!s) return;
  for (const [k, v] of Object.entries(s.invites)) if (v.expires < w.day) delete s.invites[k];
  for (const [k, d] of Object.entries(s.answers)) if (d < w.day) delete s.answers[k];
  for (const [id, st] of Object.entries(s.stays)) {
    const a = w.actors[id], end = why => { delete s.stays[id]; note(w, id, 'stay ended', {label: st.label, why}); };
    if (!a?.alive || isCaptive(w, id)) { end(a?.alive ? 'taken captive' : 'died'); continue; }
    const place = onRoad(w, id) || w.travel?.[id] ? null : recordedTown(w, id), o = place === st.place ? optionNow(w, id, st.key) : null;
    if (!o || o.price > st.price) { end(place !== st.place ? 'you moved on' : 'the lodging closed to you'); continue; }
    if (o.why) { end(o.why); continue; }
    const with_ = guests(w, id), beds = [id];
    for (const x of with_) if ((a.gold ?? 0) >= o.price * (beds.length + 1) && (a.food ?? 0) >= o.food * (beds.length + 1)) beds.push(x); // the lord first, then as many companions as the purse allows
    const paid = o.price * beds.length, food = o.food * beds.length;
    if (paid) transferGold(w, 'actor:' + id, o.host && !o.keeper ? 'actor:' + o.host : 'region:' + a.regionId, paid, 'lodging'); a.food -= food; if (o.kind === 'castle') guestsFed(w, place, beds.length);
    const health = heal(a, o.health); for (const x of beds.slice(1)) heal(w.actors[x], o.health);
    const trade = tradeOf(a, o), learned = trade && w.day - (s.benefit[id] ?? -BENEFIT_DAYS) >= BENEFIT_DAYS ? trade : null; if (learned) { careerCredit(a, learned, 1); s.benefit[id] = w.day; }
    st.slept++; note(w, id, 'slept', {label: st.label, paid, food, health, companions: beds.slice(1), ...(learned ? {trade: learned} : {})});
    // Companions given leave each look for one open mission, by the ordinary rules and their own judgement.
    for (const x of [...st.free]) { if (missionOf(w, id) || onRoad(w, id) || !guests(w, id).includes(x)) continue;
      for (const m of retinueView(w, id).missions) { if (m.region !== a.regionId || m.dispatch.find(d => d.id === x)?.why !== null) continue;
        let r; try { r = retinueAction(w, id, {action: 'dispatch', officer: x, mission: m.id}, secret); } catch { continue; } if (!r.declined) { st.free = st.free.filter(y => y !== x); break; } } }
    if (st.slept >= st.nights) end('the nights you chose have passed');
  }
}

// ---- The account on return: only what the records show happened to this character and their own people.
const snapshot = (w, id) => { const a = w.actors[id]; return {day: w.day, gold: a.gold ?? 0, food: a.food ?? 0, health: a.health ?? 100, place: onRoad(w, id) ? null : recordedTown(w, id), road: onRoad(w, id)}; };
// Called by the server before presence is recorded. `away`: the player had been away long enough for the Right of Absence.
export function noteReturn(w, id, away) {
  const a = w.actors?.[id]; if (!a) return; const s = state(w), was = s.seen[id];
  if (was && w.day > was.day && (away || s.stays[id] || s.log.some(e => e.actor === id && e.event === 'stay ended' && e.day > was.day))) s.briefings[id] = {from: s.briefings[id]?.from ?? was, to: w.day};
  s.seen[id] = snapshot(w, id);
}
export function briefing(w, id) {
  const b = w.lodging?.briefings?.[id], a = w.actors[id]; if (!b || !a) return null;
  const after = e => e.day > b.from.day && e.day <= b.to, name = x => w.actors[x] ? displayName(w, w.actors[x]) : 'someone', place = x => places(w)[x]?.name ?? 'an unknown place', lines = [];
  for (const e of w.lodging.log) if (e.actor === id && after(e)) {
    if (e.event === 'slept') lines.push([e.day, 'You slept: ' + e.label + '.' + (e.paid ? ' Paid ' + e.paid + ' gold.' : '') + (e.food ? ' Used ' + e.food + ' food.' : '') + (e.health ? ' Health +' + e.health + '.' : '') + (e.companions.length ? ' With you: ' + e.companions.map(name).join(', ') + '.' : '') + (e.trade ? ' You learned a little as a ' + e.trade + '.' : '')]);
    if (e.event === 'stay ended') lines.push([e.day, 'Your stay ended: ' + e.why + '.']);
  }
  for (const r of w.retinue?.reports ?? []) if (r.lord === id && after(r)) lines.push([r.day, r.event === 'reunited' ? name(r.person) + ' met you at ' + place(r.place) + (r.mission ? '. "' + r.title + '": ' + r.result + '. They gave you ' + r.paid + ' gold' : '') + '.' : name(r.person) + ': ' + r.event + (r.title ? ', "' + r.title + '"' : '') + '.']);
  for (const e of w.journal ?? []) if (e.actor === id && after(e) && ['success', 'partial', 'failure', 'abandoned', 'ignored'].includes(e.event)) lines.push([e.day, 'Mission "' + (w.missions[e.mission]?.title ?? 'unknown') + '": ' + e.event + (e.gold ? ', ' + e.gold + ' gold' : '') + '.']);
  for (const e of w.armyMovements ?? []) if (e.actor === id && after(e)) lines.push([e.day, 'Your army: ' + e.event + '.']);
  const at = onRoad(w, id) ? null : recordedTown(w, id); if (at && at !== b.from.place) lines.push([b.to, 'You are now at ' + place(at) + '.']);
  lines.sort((x, y) => x[0] - y[0]);
  return {fromDay: b.from.day, toDay: b.to, lines: lines.slice(-30).map(([day, text]) => ({day, text})), change: {gold: (a.gold ?? 0) - b.from.gold, food: (a.food ?? 0) - b.from.food, health: (a.health ?? 100) - b.from.health}};
}
// Where the character sleeps now and who is beside them, for the page and for rendering (Gravity).
export function stayView(w, id) {
  const st = w.lodging?.stays?.[id]; if (!st) return null;
  return {kind: st.kind, label: st.label, place: st.place, price: st.price, nights: st.nights, slept: st.slept, companions: guests(w, id), free: st.free};
}
export function lodgingView(w, id) {
  const st = w.lodging?.stays?.[id], here = guests(w, id), p = places(w)[recordedTown(w, id)];
  return {stay: stayView(w, id),
    options: st ? [] : lodgingOptions(w, id).map(o => ({...o, trade: tradeOf(w.actors[id], o)})), maxNights: MAX_NIGHTS, companions: here.map(x => ({id: x, name: displayName(w, w.actors[x])})), mayInvite: !onRoad(w, id) && hostOf(w, p) === id,
    briefing: briefing(w, id), safety: 'You are protected while you are away wherever you are, in a bed or not. Lodging adds rest, not safety.'};
}
