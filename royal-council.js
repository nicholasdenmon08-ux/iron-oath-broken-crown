// Delegated work (docs/royal-council.md): a ruler gives named officials standing orders that run in world time, beside whatever the
// ruler does in person. Nothing here spends a ruler's daily turns. Each operation uses the systems that already exist (lordship.js
// works, castles.js guards, accords.js envoys, the treasury and the market) and only the people already in office.
//  - Capacity is people and roads: one operation per official, and a kingdom can run only as many as its roads can serve.
//  - Authority is bounded: an operation spends at most its budget, never below half the reserve. Reaching the budget stops the work
//    and asks the ruler. A regent may give orders only within the limit of their own appointment.
//  - RIGHT OF ABSENCE: orders already given carry on within their budget. Nobody raises a budget for an absent ruler, and nothing
//    here fights anyone.
import {transferGold} from './integration.js';
import {demographics} from './demography.js';
import {treasuryReserve} from './public-finance.js';
import {affordableLot, marketQuote} from './market-price.js';
import {PROJECTS, orderProject, projectBlock, lordshipAction} from './lordship.js';
import {GUARD, guardsOf, guardRecruits, enlistGuard, authorityOf} from './castles.js';
import {ACCORDS, accordBlock, offerAccord} from './accords.js';
import {missionOf} from './engine.js';
import {isMinor, isCaptive, isAutonomousNpc} from './society-common.js';
import {controllingAccount} from './absence.js';
import {displayName} from './npc-identity.js';
import {socialTrust} from './trust-store.js';
import {adjustTrust} from './society-common.js';
import {tell} from './realm-wars.js';

// Provisional balance for Nicholas and Sid.
export const ROYAL = Object.freeze({base: 2, roadsPerExtra: 25, budget: 5000, remoteDays: 3, envoyDays: 7, stalled: 8, kept: 40, patrolWeek: 24, grainWeek: 60, quiet: 10, disloyal: 35, skim: .15, suspect: 12, audit: 10});
export const KINDS = Object.freeze({
  patrol: {title: 'Road patrols', offices: ['marshal', 'captain'], skill: 'leadership'},
  provision: {title: 'Grain for the granary', offices: ['steward', 'castellan', 'regent'], skill: 'stewardship'},
  works: {title: 'Building works', offices: ['steward', 'castellan', 'regent'], skill: 'stewardship'},
  guard: {title: 'Fill a castle guard', offices: ['captain', 'marshal', 'castellan'], skill: 'leadership'},
  envoy: {title: 'Embassy to another ruler', offices: ['chancellor', 'steward', 'regent'], skill: 'diplomacy'},
});
const LIVE = ['active', 'waiting', 'escalated'];
const need = (ok, why) => { if (!ok) throw Error(why); };
const state = w => w.royalCouncil ??= {serial: 0, operations: {}};
const places = w => w.geography?.places ?? {};
const notice = (w, id, text) => { if (w.actors[id]) (w.notices ??= []).push({actor: id, day: w.day, text}); };
const isPlayer = (w, id) => w.actors[id]?.kind === 'player' || !!controllingAccount(w, id);
const able = (w, id) => { const a = w.actors[id]; return !!a?.alive && (a.kind === 'authority' || !isMinor(w, a)) && !isCaptive(w, id); };
const spare = r => Math.max(0, r.treasury - Math.floor(treasuryReserve(r) / 2));
const live = w => Object.values(w.royalCouncil?.operations ?? {}).filter(o => LIVE.includes(o.status));
export const operationOf = (w, official) => live(w).find(o => o.official === official) ?? null;
export const capacity = (w, region) => ROYAL.base + Math.floor((w.regions[region]?.infrastructure ?? 0) / ROYAL.roadsPerExtra);

// The people who can be given work in a kingdom: its appointed officers and the stewards and captains of castles that answer to its ruler.
export function officialsOf(w, region) {
  const r = w.regions[region], out = new Map(); if (!r) return [];
  const add = (id, office, place = null) => { if (w.actors[id]?.alive && !out.has(id)) out.set(id, {id, office, place}); };
  for (const x of Object.values(w.governance?.appointments ?? {})) if (x.region === region && x.status === 'active' && x.ruler === r.owner) add(x.advisor, x.office ?? 'steward');
  for (const [place, c] of Object.entries(w.castles ?? {})) if (places(w)[place]?.region === region && authorityOf(w, place) === r.owner) {
    if (c.posts.steward?.arrives <= w.day) add(c.posts.steward.id, 'castellan', place); if (c.posts.captain?.arrives <= w.day) add(c.posts.captain.id, 'captain', place); }
  return [...out.values()];
}
function unfit(w, o) {
  const a = w.actors[o.official]; if (!a?.alive || !officialsOf(w, o.region).some(x => x.id === o.official && KINDS[o.kind].offices.includes(x.office))) return 'the official no longer holds that office';
  if (!able(w, a.id)) return a.name + ' cannot serve'; if (a.regionId !== o.region || w.travel?.[a.id] || w.exploration?.journeys?.[a.id] || missionOf(w, a.id)) return 'the official is away'; return null;
}
// Who may order work here: the ruler, or their regent within the limit of the appointment.
function authority(w, id, region) {
  const r = w.regions[region]; need(r && able(w, id), 'You cannot give orders there'); if (r.owner === id) return {ruler: id, limit: ROYAL.budget};
  const x = w.governance?.appointments?.[region + ':regent']; need(x?.status === 'active' && x.advisor === id && x.ruler === r.owner, 'Only the ruler of this kingdom, or their regent, gives these orders');
  return {ruler: r.owner, limit: Math.max(0, x.limit - x.spent), regency: x};
}
const budgetOf = (n, limit) => { need(Number.isSafeInteger(n) && n >= 0 && n <= limit, 'The budget must be between 0 and ' + limit + ' gold'); return n; };

export function order(w, id, b = {}) {
  const K = Object.hasOwn(KINDS, String(b.kind)) ? KINDS[b.kind] : null; need(K, 'Choose a kind of work'); const r = w.regions[b.region], A = authority(w, id, b.region);
  need(!w.sieges?.[r.id], 'No orders can be carried out while the kingdom is under siege');
  const official = officialsOf(w, r.id).find(x => x.id === b.official); need(official && K.offices.includes(official.office), 'Choose an official whose office covers this work');
  need(!operationOf(w, official.id), displayName(w, w.actors[official.id]) + ' already has work in hand'); need(official.id !== id, 'You cannot delegate to yourself');
  const open = live(w).filter(o => o.region === r.id); need(open.length < capacity(w, r.id), r.name + ' can carry no more than ' + capacity(w, r.id) + ' operations at once');
  const o = {kind: b.kind, region: r.id, ruler: A.ruler, by: id, official: official.id, priority: [1, 2, 3].includes(b.priority) ? b.priority : 2, spent: 0, steps: 0, stalled: 0, status: 'active', day: w.day, starts: w.day, log: []};
  if (b.kind === 'patrol' || b.kind === 'provision') {
    need(!open.some(x => x.kind === b.kind), 'That work is already ordered here'); o.weeks = b.weeks ?? 8; need(Number.isSafeInteger(o.weeks) && o.weeks >= 0 && o.weeks <= 52, 'Choose up to 52 weeks, or 0 to carry on until cancelled');
    o.budget = budgetOf(b.budget, A.limit); need(o.budget >= (b.kind === 'patrol' ? ROYAL.patrolWeek : 1), 'The budget does not cover the first week');
  } else if (b.kind === 'works') {
    const P = PROJECTS[b.work]; need(P, 'Choose a road, a bridge or castle walls'); need(places(w)[b.place]?.region === r.id, 'Choose a place in this kingdom'); const why = projectBlock(w, A.ruler, b.work, b.place); need(!why, why);
    o.budget = budgetOf(b.budget ?? P.gold, A.limit); need(o.budget >= P.gold, 'This work costs ' + P.gold + ' gold'); o.work = orderProject(w, A.ruler, {kind: b.work, place: b.place}).id; o.place = b.place;
  } else if (b.kind === 'guard') {
    need(places(w)[b.place]?.region === r.id && authorityOf(w, b.place) === A.ruler && w.castles?.[b.place], 'Choose a castle of this kingdom that has a household'); need(!open.some(x => x.kind === 'guard' && x.place === b.place), 'That castle guard is already being filled');
    need(Number.isSafeInteger(b.target) && b.target > guardsOf(w, b.place).length && b.target <= GUARD.most, 'Ask for more guards than serve now, and no more than ' + GUARD.most); o.place = b.place; o.target = b.target; o.budget = 0;
  } else {
    const q = w.regions[b.to]; need(q && Object.hasOwn(ACCORDS, String(b.accord)), 'Choose a kingdom and an agreement'); const gold = b.accord === 'redress' ? b.gold : 0;
    const why = accordBlock(w, A.ruler, {from: r.id, to: b.to, kind: b.accord, gold}); need(!why, why); need(!open.some(x => x.kind === 'envoy' && x.to === b.to), 'An envoy is already on the way there');
    o.to = b.to; o.accord = b.accord; o.gold = gold; o.budget = budgetOf(gold, A.limit); o.starts = w.day + ROYAL.envoyDays;
  }
  if (w.actors[id].regionId !== r.id || w.travel?.[id]) o.starts = Math.max(o.starts, w.day + ROYAL.remoteDays); // orders from afar take time to arrive
  if (A.regency) A.regency.spent += o.budget;
  const s = state(w); o.id = 'op-' + ++s.serial; return s.operations[o.id] = o;
}
function finish(w, o, status, why) {
  o.status = status; o.ended = w.day; if (why) o.why = why; o.log.push({day: w.day, event: status, why});
  const x = w.governance?.appointments?.[o.region + ':regent']; if (o.by !== o.ruler && x?.advisor === o.by) x.spent = Math.max(0, x.spent - Math.max(0, o.budget - o.spent)); // unspent authority returns
  notice(w, o.ruler, KINDS[o.kind].title + ' in ' + w.regions[o.region].name + ': ' + (why ?? status) + '.');
}
function hold(w, o, why) { o.status = 'waiting'; o.why = why; if (++o.stalled >= ROYAL.stalled) finish(w, o, 'cancelled', why); }
function spend(w, o, cost, what) { // false when the step cannot be paid for: over budget asks the ruler, an empty treasury waits
  const r = w.regions[o.region];
  if (o.spent + cost > o.budget && !isPlayer(w, o.ruler)) { finish(w, o, 'done', 'the budget is spent'); return false; } // a crown has nobody to ask
  if (o.spent + cost > o.budget) { if (o.status !== 'escalated') { o.status = 'escalated'; o.why = 'the budget is spent'; notice(w, o.ruler, KINDS[o.kind].title + ' in ' + r.name + ' has spent its budget. Approve more or cancel it.'); } return false; }
  if (spare(r) < cost) { hold(w, o, 'the treasury cannot pay'); return false; }
  if (what) {
    demographics(r).purse ??= 0; const taken = crooked(w, o) ? Math.floor(cost * ROYAL.skim) : 0;
    if (cost > taken) transferGold(w, 'region:' + r.id, 'commons:' + r.id, cost - taken, what);
    if (taken) { transferGold(w, 'region:' + r.id, 'actor:' + o.official, taken, what); o.skimmed = (o.skimmed ?? 0) + taken; if (o.skimmed >= ROYAL.suspect && !o.suspected) { o.suspected = true; notice(w, o.ruler, 'The accounts for ' + KINDS[o.kind].title.toLowerCase() + ' in ' + r.name + ' do not add up.'); } }
  }
  o.spent += cost; return true;
}
// An official who does not trust their ruler and wants wealth or rank helps themselves. Never a player, never Sir Rowan.
export function crooked(w, o) { const a = w.actors[o.official]; return !!a && isAutonomousNpc(a) && a.id !== 'rowan' && ['wealth', 'influence'].includes(a.ambition) && socialTrust(a, o.ruler) < ROYAL.disloyal; }
// The ruler has the books read. What the official still holds comes back and they lose the work; an honest one takes it ill.
export function audit(w, id, operation) {
  const o = typeof operation === 'string' && Object.hasOwn(state(w).operations, operation) ? state(w).operations[operation] : null; need(o && w.regions[o.region].owner === id && o.ruler === id && able(w, id), 'That is not an operation of yours'); need(!o.audited, 'Those books have been read');
  const r = w.regions[o.region], a = w.actors[o.official]; need(spare(r) >= ROYAL.audit, 'The treasury cannot pay for an audit'); demographics(r).purse ??= 0; transferGold(w, 'region:' + r.id, 'commons:' + r.id, ROYAL.audit, 'an audit of accounts'); o.audited = w.day;
  if (!o.skimmed) { adjustTrust(w, o.official, id, -5); o.log.push({day: w.day, event: 'audit', found: 0}); return {found: 0, message: 'The books are in order. ' + displayName(w, a) + ' takes the inquiry ill.'}; }
  const back = a?.alive ? Math.min(o.skimmed, Math.floor(a.gold ?? 0)) : 0; if (back > 0) transferGold(w, 'actor:' + a.id, 'region:' + r.id, back, 'restitution');
  adjustTrust(w, o.official, id, -15); o.log.push({day: w.day, event: 'audit', found: o.skimmed, recovered: back}); tell(w, 'embezzlement-exposed', o.official, {region: r.id, gold: o.skimmed});
  if (LIVE.includes(o.status)) finish(w, o, 'cancelled', 'the official was caught taking from the money');
  return {found: o.skimmed, recovered: back, message: displayName(w, a) + ' took ' + o.skimmed + ' gold. ' + back + ' is returned to the treasury.'};
}
const skill = (w, o) => w.actors[o.official]?.[KINDS[o.kind].skill] ?? 50;
function step(w, o) {
  const r = w.regions[o.region], ok = () => { o.status = 'active'; o.stalled = 0; o.steps++; delete o.why; };
  if (o.kind === 'patrol') { // an able officer clears more road for the same pay
    if (!spend(w, o, ROYAL.patrolWeek, 'road patrols')) return; const s = skill(w, o); r.banditStrength = Math.max(ROYAL.quiet, (r.banditStrength ?? 0) - (2 + (s >= 70 ? 1 : 0) - (s < 35 ? 1 : 0) - (crooked(w, o) ? 1 : 0))); ok(); // money taken is road left unguarded
  } else if (o.kind === 'provision') { // and an able steward buys more each week
    const most = Math.min(Math.round(ROYAL.grainWeek * Math.max(30, Math.min(90, skill(w, o))) / 50), spare(r), Math.max(0, o.budget - o.spent)), n = most > 0 ? affordableLot(r, 'food', Math.min(r.market?.food ?? 0, 1e4), most) : 0, cost = n ? marketQuote(r, 'food', n) : 0;
    if (!n) return o.budget - o.spent <= 0 || (r.market?.food ?? 0) > 0 && o.budget - o.spent < marketQuote(r, 'food', 1) ? void spend(w, o, o.budget - o.spent + 1) : hold(w, o, spare(r) > 0 ? 'there is no food to buy' : 'the treasury cannot pay');
    if (!spend(w, o, cost, 'grain for the granary')) return; r.market.food -= n; r.foodSupply += n; o.food = (o.food ?? 0) + n; ok();
  } else if (o.kind === 'works') { // lordship.js pays the crew week by week; the official answers for it
    const x = w.lordship?.projects[o.work]; if (!x || x.status === 'abandoned') return finish(w, o, 'failed', x?.why ?? 'the work was abandoned'); o.spent = x.paid; o.steps = x.week; o.status = x.status === 'waiting' ? 'waiting' : 'active'; if (x.why) o.why = x.why; else delete o.why;
    if (x.status === 'done') finish(w, o, 'done', 'the work is finished'); return;
  } else if (o.kind === 'guard') {
    if (guardsOf(w, o.place).length >= o.target) return finish(w, o, 'done', 'the guard is at strength');
    const a = guardRecruits(w, o.place)[0]; if (!a) return hold(w, o, 'nobody is free to serve'); enlistGuard(w, o.place, a.id, o.ruler); ok();
    if (guardsOf(w, o.place).length >= o.target) finish(w, o, 'done', 'the guard is at strength'); return;
  } else {
    const why = accordBlock(w, o.ruler, {from: o.region, to: o.to, kind: o.accord, gold: o.gold}); if (why) return finish(w, o, 'failed', why);
    offerAccord(w, o.ruler, {from: o.region, to: o.to, kind: o.accord, gold: o.gold}); o.steps = 1; return finish(w, o, 'done', 'the envoy has delivered the offer');
  }
  if (o.weeks && o.steps >= o.weeks) finish(w, o, 'done', 'the term is served');
}

export function approve(w, id, operation, budget) {
  const o = mine(w, id, operation), A = authority(w, id, o.region); need(Number.isSafeInteger(budget) && budget > o.budget && budget - o.budget <= A.limit, 'Name a larger total, within your authority'); need(budget <= ROYAL.budget, 'No operation takes more than ' + ROYAL.budget + ' gold');
  if (A.regency) A.regency.spent += budget - o.budget; o.budget = budget; if (o.status === 'escalated') { o.status = 'active'; delete o.why; } o.log.push({day: w.day, event: 'approved', budget}); return o;
}
function mine(w, id, operation) {
  const o = typeof operation === 'string' && Object.hasOwn(state(w).operations, operation) ? state(w).operations[operation] : null;
  need(o && LIVE.includes(o.status) && (w.regions[o.region].owner === id || o.by === id), 'That is not an operation of yours'); return o;
}
export function cancel(w, id, operation) {
  const o = mine(w, id, operation), x = w.lordship?.projects[o.work]; if (x && ['building', 'waiting'].includes(x.status)) lordshipAction(w, x.by, {action: 'stop', work: x.id});
  finish(w, o, 'cancelled', 'called off'); return o;
}

// Put another official over work already begun. Budget, spending and progress stay; anything the last one took unnoticed goes with them.
export function reassign(w, id, operation, official) {
  const o = mine(w, id, operation), K = KINDS[o.kind]; authority(w, id, o.region);
  need(!o.suspected || o.audited, 'Read the books before you hand this work on, or what is missing goes with them');
  const next = officialsOf(w, o.region).find(x => x.id === official); need(next && K.offices.includes(next.office), 'Choose an official whose office covers this work');
  need(next.id !== o.official && next.id !== id && !operationOf(w, next.id), 'Choose an official who is free to take it up');
  o.log.push({day: w.day, event: 'handed on', from: o.official, to: next.id}); o.official = next.id; o.stalled = 0; o.audited = undefined; o.suspected = false; o.skimmed = 0; if (o.status === 'waiting') { o.status = 'active'; delete o.why; }
  return o;
}
// Crowns without a player keep their own kingdoms by the same means.
function govern(w, r) {
  const a = w.actors[r.owner]; if (!a?.alive || isPlayer(w, a.id) || a.id === 'rowan') return;
  const wants = []; if ((r.banditStrength ?? 0) >= 40) wants.push({kind: 'patrol', budget: 8 * ROYAL.patrolWeek}); if (r.foodSupply < 14 * r.foodDemand) wants.push({kind: 'provision', budget: 400});
  for (const want of wants) { if (spare(r) < want.budget || live(w).some(o => o.region === r.id && o.kind === want.kind)) continue;
    const official = officialsOf(w, r.id).filter(x => KINDS[want.kind].offices.includes(x.office) && !operationOf(w, x.id) && isAutonomousNpc(w.actors[x.id])).sort((x, y) => x.id < y.id ? -1 : 1)[0];
    if (official) try { order(w, a.id, {...want, region: r.id, official: official.id}); } catch {} }
}

export function royalCouncilTick(w) {
  if (w.royalCouncil?.day === w.day) return; const s = state(w); s.day = w.day; if (w.day % 7) return;
  for (const o of live(w).sort((x, y) => x.priority - y.priority || x.day - y.day || (x.id < y.id ? -1 : 1))) {
    if (w.regions[o.region].owner !== o.ruler || !w.actors[o.ruler]?.alive) { finish(w, o, 'cancelled', 'the kingdom has changed hands'); continue; }
    if (w.day < o.starts || o.status === 'escalated') continue;
    if (w.sieges?.[o.region]) { hold(w, o, 'the kingdom is under siege'); continue; }
    const why = unfit(w, o); if (why) hold(w, o, why); else step(w, o);
  }
  for (const r of Object.values(w.regions)) govern(w, r);
  const done = Object.values(s.operations).filter(o => !LIVE.includes(o.status)).sort((x, y) => x.ended - y.ended); for (const o of done.slice(0, -ROYAL.kept)) delete s.operations[o.id];
}

export function royalCouncilAction(w, id, b = {}) {
  if (b.action === 'order') { const o = order(w, id, b); return {message: displayName(w, w.actors[o.official]) + ' takes the work in hand' + (o.starts > w.day ? '; the order arrives about day ' + o.starts : '') + '.', operation: o.id}; }
  if (b.action === 'approve') { approve(w, id, b.operation, b.budget); return {message: 'The new budget is approved.'}; }
  if (b.action === 'priority') { need([1, 2, 3].includes(b.priority), 'Priority is 1, 2 or 3'); mine(w, id, b.operation).priority = b.priority; return {message: 'The order of business is set.'}; }
  if (b.action === 'reassign') { const o = reassign(w, id, b.operation, b.official); return {message: displayName(w, w.actors[o.official]) + ' takes up the work.'}; }
  if (b.action === 'audit') return {message: audit(w, id, b.operation).message};
  need(b.action === 'cancel', 'Unknown order'); cancel(w, id, b.operation); return {message: 'The work is called off. What was paid is spent.'};
}
// For the page and for rendering (Gravity). Only the viewer's own domains: nobody reads another court's orders.
export function royalCouncilView(w, id) {
  const domains = Object.values(w.regions).filter(r => r.owner === id || w.governance?.appointments?.[r.id + ':regent']?.advisor === id && w.governance.appointments[r.id + ':regent'].status === 'active');
  const name = x => w.actors[x] ? displayName(w, w.actors[x]) : 'Nobody';
  return {kinds: KINDS, auditFee: ROYAL.audit, patrolWeek: ROYAL.patrolWeek, most: ROYAL.budget, domains: domains.map(r => { const ops = Object.values(w.royalCouncil?.operations ?? {}).filter(o => o.region === r.id && o.ruler === r.owner), used = ops.filter(o => LIVE.includes(o.status)).length;
    return {region: r.id, name: r.name, used, capacity: capacity(w, r.id), spare: spare(r),
      officials: officialsOf(w, r.id).filter(x => x.id !== id).map(x => ({id: x.id, name: name(x.id), office: x.office, busy: operationOf(w, x.id)?.id ?? null})),
      castles: Object.keys(w.castles ?? {}).filter(p => places(w)[p]?.region === r.id && authorityOf(w, p) === r.owner).slice(0, 12).map(p => ({id: p, name: places(w)[p].name, guards: guardsOf(w, p).length, most: GUARD.most})),
      operations: ops.slice(-12).map(o => ({id: o.id, kind: o.kind, title: KINDS[o.kind].title, official: name(o.official), status: o.status, why: o.why ?? null, priority: o.priority, budget: o.budget, spent: o.spent, steps: o.steps, weeks: o.weeks ?? null, starts: o.starts > w.day ? o.starts : null, suspected: !!o.suspected && !o.audited, audited: !!o.audited, loss: o.audited ? o.skimmed ?? 0 : null}))}; })};
}
