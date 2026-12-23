// Agreements between rulers (Sprint 141, phase 5): offered, weighed, kept, and broken at a price. Wars and their peace are
// realm-wars.js; marriages are dynastic.js and always need both people's own consent. An accord is between two kingdoms and their
// rulers of the day; it ends when either throne changes hands.
//  - redress: gold paid from one treasury to the other settles old injuries, so they need not become a war.
//  - trade: each serves the other's merchants first, with twice the wagons (provisions.js caravans). Prices do not change.
//  - peace: neither may make war on the other for a year. Doing so is a broken truce (realm-wars.js).
//  - defence: an alliance for two years. When one is attacked the other owes help within four weeks: gold, food, or war on the attacker.
// Gold and food only move. RIGHT OF ABSENCE: nothing binds a player who has not accepted it, an offer they never saw lapses, and an
// absent ally is excused from a call they never heard. Sir Rowan answers for himself.
import {wars, homeOf, warBetween, betray, tell, kinTie} from './realm-wars.js';
import {transferGold} from './integration.js';
import {treasuryReserve, treasuryGoal} from './public-finance.js';
import {adjustTrust} from './society-common.js';
import {socialTrust} from './trust-store.js';
import {characterAbsent, controllingAccount} from './absence.js';
import {displayName} from './npc-identity.js';

export const ACCORDS = Object.freeze({redress: {title: 'Redress for old injuries', days: 0}, trade: {title: 'Trade agreement', days: 360}, peace: {title: 'Pact of peace', days: 360}, defence: {title: 'Alliance of defence', days: 720}});
// Provisional balance for Nicholas and Sid. perGold: injury settled by each gold piece.
export const ACCORD = Object.freeze({answerDays: 14, crownThinks: 3, perGold: .2, most: 2000, dutyDays: 28, aidGold: 100, aidFood: 500, council: 28, refusedFor: 112});
const need = (ok, m) => { if (!ok) throw Error(m); };
const state = w => w.accords ??= {serial: 0, offers: {}, active: {}, duties: {}, refused: {}};
const pair = (a, b) => [a, b].sort().join(':');
const kingdoms = w => Object.values(w.regions);
const isPlayer = (w, id) => w.actors[id]?.kind === 'player' || !!controllingAccount(w, id);
const autonomous = (w, id) => !isPlayer(w, id) && id !== 'rowan';
const free = (w, id) => { const a = w.actors[id]; return !!a?.alive && (a.kind === 'authority' || a.age >= 18) && !w.warLedger?.captives?.[id]; };
const spare = r => Math.max(0, r.treasury - treasuryReserve(r));
const notice = (w, id, text) => { if (w.actors[id]) (w.notices ??= []).push({actor: id, day: w.day, text}); };
export const accordBetween = (w, a, b, kind) => Object.values(w.accords?.active ?? {}).find(x => x.kind === kind && pair(x.a, x.b) === pair(a, b)) ?? null;
const injury = (w, by, against) => w.realmWars?.grievances?.[by + '>' + against]?.level ?? 0; // what `by` holds against `against`

export function accordBlock(w, id, {from, to, kind, gold = 0} = {}) {
  const r = w.regions[from], q = w.regions[to]; if (!Object.hasOwn(ACCORDS, String(kind))) return 'Choose an agreement';
  if (!free(w, id) || r?.owner !== id) return 'Only a free adult ruler can make agreements for a kingdom'; if (!q || q.owner === id || !free(w, q.owner)) return 'Choose another kingdom with a ruler who can answer';
  if (r.occupation || q.occupation) return 'An occupied land can make no agreements'; if (warBetween(w, from, to) || w.treaties?.[pair(from, to)] === 'war') return 'You are at war. Offer terms of peace first';
  if (kind === 'redress') { if (!Number.isSafeInteger(gold) || gold < 1 || gold > ACCORD.most) return 'Offer between 1 and ' + ACCORD.most + ' gold'; if (!injury(w, to, from)) return 'They hold no injury against you'; if (spare(r) < gold) return 'Your treasury cannot spare that'; }
  else if (accordBetween(w, from, to, kind) || kind === 'defence' && w.treaties?.[pair(from, to)] === 'alliance') return 'That agreement already stands';
  if (Object.values(w.accords?.offers ?? {}).some(o => o.kind === kind && pair(o.from, o.to) === pair(from, to))) return 'That offer already awaits an answer';
  return null;
}
export function offerAccord(w, id, b = {}) {
  const why = accordBlock(w, id, b); need(!why, why); const s = state(w), q = w.regions[b.to], o = {id: 'accord-' + ++s.serial, kind: b.kind, from: b.from, to: b.to, by: id, ruler: q.owner, gold: b.kind === 'redress' ? b.gold : 0, day: w.day, due: w.day + ACCORD.answerDays};
  s.offers[o.id] = o; notice(w, q.owner, 'The ruler of ' + w.regions[b.from].name + ' offers an agreement: ' + ACCORDS[b.kind].title.toLowerCase() + (o.gold ? ', ' + o.gold + ' gold' : '') + '.'); return o;
}
function settle(w, o, accept) {
  const s = state(w), r = w.regions[o.from]; delete s.offers[o.id];
  if (!accept) { s.refused[o.from + '>' + o.to + ':' + o.kind] = w.day; adjustTrust(w, o.by, o.ruler, -2); notice(w, o.by, w.regions[o.to].name + ' declines your offer.'); return null; }
  adjustTrust(w, o.by, o.ruler, 5); adjustTrust(w, o.ruler, o.by, o.kind === 'redress' ? 10 : 5); tell(w, 'accord-' + o.kind, o.by, {from: o.from, to: o.to});
  if (o.kind === 'redress') { transferGold(w, 'region:' + o.from, 'region:' + o.to, o.gold, 'redress between kingdoms'); const g = wars(w).grievances, k = o.to + '>' + o.from; if (g[k] && (g[k].level -= o.gold * ACCORD.perGold) <= 0) delete g[k]; return null; }
  const until = w.day + ACCORDS[o.kind].days; if (o.kind === 'peace') wars(w).truces[pair(o.from, o.to)] = Math.max(wars(w).truces[pair(o.from, o.to)] ?? 0, until); if (o.kind === 'defence') (w.treaties ??= {})[pair(o.from, o.to)] = 'alliance';
  return s.active[o.id] = {id: o.id, kind: o.kind, a: o.from, b: o.to, rulers: [r.owner, o.ruler], since: w.day, until};
}
export function answerAccord(w, id, offer, accept) {
  const o = typeof offer === 'string' && Object.hasOwn(state(w).offers, offer) ? state(w).offers[offer] : null; need(o && o.ruler === id && w.regions[o.to].owner === id && free(w, id) && w.day <= o.due, 'No such offer awaits you'); need(typeof accept === 'boolean', 'Accept or refuse');
  if (accept) { delete state(w).offers[o.id]; const why = accordBlock(w, o.by, o); state(w).offers[o.id] = o; need(!why, 'They can no longer keep that offer'); }
  return settle(w, o, accept);
}
// How a crown without a player sees an offer: trust, what it stands to gain, and what the other's word has been worth.
export function weigh(w, o) {
  const me = w.regions[o.to], them = w.regions[o.from], trust = socialTrust(w.actors[o.ruler], o.by), sore = injury(w, o.to, o.from), false_ = (w.realmWars?.breaches ?? []).some(b => b.by === o.from && w.day - b.day <= 720) ? 30 : 0;
  if (o.kind === 'redress') return o.gold * ACCORD.perGold >= Math.min(sore, 30) ? 1 : -1;
  const threatened = Object.values(w.realmWars?.records ?? {}).some(x => x.status === 'active' && x.defender === o.to), lacks = ['iron', 'wood'].some(g => (me.market?.[g] ?? 0) < 100 && (them.market?.[g] ?? 0) > 200);
  return trust - sore / 2 - false_ + (kinTie(w, o.from, o.to) ? 15 : 0) + ({trade: 5 + (lacks ? 20 : 0), peace: 5, defence: -10 + (threatened ? 25 : 0)})[o.kind] - 45;
}
function end(w, x) { delete state(w).active[x.id]; if (x.kind === 'defence') { if (w.treaties?.[pair(x.a, x.b)] === 'alliance') delete w.treaties[pair(x.a, x.b)]; for (const [k, d] of Object.entries(state(w).duties)) if (d.accord === x.id) delete state(w).duties[k]; } if (x.kind === 'peace' && wars(w).truces[pair(x.a, x.b)] === x.until) delete wars(w).truces[pair(x.a, x.b)]; }
export function breakAccord(w, id, accord) {
  const x = typeof accord === 'string' && Object.hasOwn(state(w).active, accord) ? state(w).active[accord] : null, home = x && [x.a, x.b].find(r => w.regions[r].owner === id); need(home && free(w, id), 'That is not an agreement of yours');
  end(w, x); betray(w, home, home === x.a ? x.b : x.a, 'broke ' + ({trade: 'a trade agreement', peace: 'a pact of peace', defence: 'an alliance'})[x.kind]); return x;
}

// ---- The duty of an ally
function dutyFor(w, x) {
  for (const [ally, friend] of [[x.a, x.b], [x.b, x.a]]) for (const war of Object.values(w.realmWars?.records ?? {})) {
    if (war.status !== 'active' || war.defender !== friend || war.attacker === ally || war.day < x.since) continue; const k = x.id + ':' + war.id + ':' + ally; if (state(w).duties[k]) continue;
    state(w).duties[k] = {id: k, accord: x.id, war: war.id, ally, friend, attacker: war.attacker, due: w.day + ACCORD.dutyDays, status: 'owed'}; notice(w, w.regions[ally].owner, w.regions[friend].name + ' is attacked and calls on your alliance. Send help by day ' + (w.day + ACCORD.dutyDays) + '.');
  }
}
function aid(w, d, gold, food) {
  const r = w.regions[d.ally], q = w.regions[d.friend]; if (gold) transferGold(w, 'region:' + r.id, 'region:' + q.id, gold, 'aid to an ally'); if (food) { r.foodSupply -= food; q.foodSupply += food; }
  d.status = 'kept'; d.gold = gold; d.food = food; adjustTrust(w, q.owner, r.owner, 10); tell(w, 'ally-kept-faith', r.owner, {from: r.id, to: q.id});
}
export function sendAid(w, id, {duty, gold = 0, food = 0} = {}) {
  const d = typeof duty === 'string' && Object.hasOwn(state(w).duties, duty) ? state(w).duties[duty] : null; need(d?.status === 'owed' && w.regions[d.ally].owner === id && free(w, id), 'No ally calls on you for that'); const r = w.regions[d.ally];
  need([gold, food].every(n => Number.isSafeInteger(n) && n >= 0) && (gold >= ACCORD.aidGold || food >= ACCORD.aidFood), 'Send at least ' + ACCORD.aidGold + ' gold or ' + ACCORD.aidFood + ' food'); need(gold <= spare(r) && food <= Math.max(0, r.foodSupply - 14 * r.foodDemand), 'Your kingdom cannot spare that'); aid(w, d, gold, food);
}
function dutyDay(w, d) {
  const x = state(w).active[d.accord], war = w.realmWars?.records?.[d.war], r = w.regions[d.ally], id = r.owner;
  if (!x || war?.status !== 'active') { delete state(w).duties[d.id]; return; } if (d.status !== 'owed') return;
  if (warBetween(w, d.ally, d.attacker)) { d.status = 'kept'; adjustTrust(w, w.regions[d.friend].owner, id, 15); return; } // they took the field
  if (autonomous(w, id) && free(w, id)) { const food = Math.floor(Math.min(2 * ACCORD.aidFood, r.foodSupply - 60 * r.foodDemand)), gold = Math.floor(Math.min(2 * ACCORD.aidGold, spare(r) / 4)); if (gold >= ACCORD.aidGold || food >= ACCORD.aidFood) return aid(w, d, gold >= ACCORD.aidGold ? gold : 0, food >= ACCORD.aidFood ? food : 0); }
  if (w.day <= d.due) return;
  if (id === 'rowan' || !free(w, id) || isPlayer(w, id) && characterAbsent(w, id) || spare(r) < ACCORD.aidGold && r.foodSupply < 14 * r.foodDemand + ACCORD.aidFood) { d.status = 'excused'; return; } // away, or with nothing to send
  d.status = 'failed'; const other = w.regions[d.friend].name; end(w, x); betray(w, d.ally, d.friend, 'left an ally to fight alone'); notice(w, id, 'You sent ' + other + ' no help. The alliance is over, and other rulers have heard of it.');
}

export function accordsTick(w) {
  const s = state(w); if (s.day === w.day) return; s.day = w.day;
  for (const x of Object.values(s.active)) if (w.day > x.until || w.regions[x.a].owner !== x.rulers[0] || w.regions[x.b].owner !== x.rulers[1] || warBetween(w, x.a, x.b)) end(w, x); // run out, a new ruler, or war (which realm-wars.js has already judged)
  for (const o of Object.values(s.offers)) {
    if (w.regions[o.to].owner !== o.ruler || w.day > o.due || accordStale(w, o)) { delete s.offers[o.id]; continue; }
    if (autonomous(w, o.ruler) && w.day - o.day >= ACCORD.crownThinks) settle(w, o, weigh(w, o) > 0);
  }
  for (const x of Object.values(s.active)) if (x.kind === 'defence') dutyFor(w, x);
  for (const d of Object.values(s.duties)) dutyDay(w, d);
  if (w.day % ACCORD.council) return;
  for (const [k, day] of Object.entries(s.refused)) if (w.day - day > ACCORD.refusedFor) delete s.refused[k];
  // Each council a crown makes at most one offer, for its own reasons: to settle an injury before it is a war, to buy what it lacks, or
  // to stand with a ruler it trusts. A player's kingdom may be asked too; they answer when they like.
  for (const r of kingdoms(w)) { if (!autonomous(w, r.owner) || !free(w, r.owner)) continue;
    const near = kingdoms(w).filter(q => q !== r && r.neighbors?.includes(q.id)).sort((x, y) => x.id < y.id ? -1 : 1), trust = q => socialTrust(w.actors[r.owner], q.owner), plans = [];
    for (const q of near) { const sore = injury(w, q.id, r.id), gold = Math.min(ACCORD.most, Math.ceil(sore / ACCORD.perGold)); if (sore >= 50 && r.treasury - gold > treasuryGoal(r) / 2) plans.push({to: q.id, kind: 'redress', gold}); }
    for (const q of near) if (['iron', 'wood'].some(g => (r.market?.[g] ?? 0) < 100 && (q.market?.[g] ?? 0) > 200)) plans.push({to: q.id, kind: 'trade'});
    for (const q of near) if (injury(w, r.id, q.id) + injury(w, q.id, r.id) >= 25 && trust(q) >= 45) plans.push({to: q.id, kind: 'peace'});
    for (const q of near) if (trust(q) >= 65 && !Object.values(s.active).some(x => x.kind === 'defence' && [x.a, x.b].includes(r.id))) plans.push({to: q.id, kind: 'defence'});
    const p = plans.find(p => s.refused[r.id + '>' + p.to + ':' + p.kind] === undefined && !accordBlock(w, r.owner, {from: r.id, ...p})); if (p) offerAccord(w, r.owner, {from: r.id, ...p});
  }
}
const accordStale = (w, o) => { const s = state(w); delete s.offers[o.id]; const why = accordBlock(w, o.by, o); s.offers[o.id] = o; return !!why; };

export function accordAction(w, id, b = {}) {
  if (b.action === 'offer') { offerAccord(w, id, b); return {message: 'Your envoy carries the offer to ' + w.regions[b.to].name + '.'}; }
  if (b.action === 'answer') { answerAccord(w, id, b.offer, b.accept); return {message: b.accept ? 'It is agreed.' : 'You decline.'}; }
  if (b.action === 'break') { breakAccord(w, id, b.accord); return {message: 'You break your word. Every ruler will hear of it.'}; }
  need(b.action === 'aid', 'Unknown order'); sendAid(w, id, b); return {message: 'Your help is on its way. You have kept your word.'};
}
// Only the viewer's own kingdoms: what others have agreed between themselves is not theirs to read.
export function accordView(w, id) {
  const s = w.accords, mine = kingdoms(w).filter(r => r.owner === id), own = new Set(mine.map(r => r.id)), name = r => w.regions[r].name; if (!mine.length || !free(w, id)) return {offers: [], active: [], duties: [], partners: []};
  const from = homeOf(w, id) ?? mine[0];
  return {titles: Object.fromEntries(Object.entries(ACCORDS).map(([k, v]) => [k, v.title])), most: ACCORD.most, aid: {gold: ACCORD.aidGold, food: ACCORD.aidFood}, from: from.id,
    offers: Object.values(s?.offers ?? {}).filter(o => o.by === id || o.ruler === id).map(o => ({id: o.id, kind: o.kind, title: ACCORDS[o.kind].title, mine: o.by === id, with: name(o.by === id ? o.to : o.from), gold: o.gold, due: o.due})),
    active: Object.values(s?.active ?? {}).filter(x => own.has(x.a) || own.has(x.b)).map(x => ({id: x.id, kind: x.kind, title: ACCORDS[x.kind].title, with: name(own.has(x.a) ? x.b : x.a), until: x.until})),
    duties: Object.values(s?.duties ?? {}).filter(d => own.has(d.ally) && d.status === 'owed').map(d => ({id: d.id, friend: name(d.friend), attacker: name(d.attacker), due: d.due})),
    partners: kingdoms(w).filter(q => !own.has(q.id)).map(q => ({kin: kinTie(w, from.id, q.id), id: q.id, name: q.name, ruler: w.actors[q.owner] ? displayName(w, w.actors[q.owner]) : null, kinds: Object.keys(ACCORDS).filter(k => !accordBlock(w, id, {from: from.id, to: q.id, kind: k, gold: 1}))}))};
}
