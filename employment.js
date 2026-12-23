// Employment: positions offered by a household, an enterprise or an institution to a practising
// adult, with wage, profession duty, contract term, resignation, dismissal and wages paid in the
// daily tick from the employer's real funds (no money creation, no escrow).
//
// Relationship to existing systems (not replaced):
//  - advancement.js offers/jobs: actor-to-actor weekly jobs. A worker holding one counts as employed.
//  - service.js ties: lord/retainer service (no wage). Unaffected.
//  - livelihood.js commissions: one-off escrowed services. Unaffected.
import {professions, careerCredit} from './professions.js';
import {paths} from './profession-progression.js';
import {localDemand} from './professional-work.js';
import {socialTrust} from './social-memory.js';
import {draw} from './variation.js';
import {displayName} from './npc-identity.js';
import {society, refuse, Refusal, isMinor, isCaptive, isAutonomousNpc, moveGold, balance, adjustTrust, regionIndex} from './society-common.js';

export const EMPLOYER_TYPES = ['household', 'enterprise', 'institution'];
export const CAPACITY = {household: 3, enterprise: 5, institution: 10};
export const PAY_PERIOD = 7;
export const TERMS = [28, 91, 182, 364];
export const COMPANION_TRADES = ['swordsman', 'soldier', 'explorer', 'physician'];
const MIN_TRUST = 30, OFFER_DAYS = 14, ABSENCE_LIMIT = 7;

const mastery = (a, p) => Math.max(0, Math.min(100, Math.floor((a?.professions?.[p]?.xp ?? 0) / 2)));
const tier = (a, p) => Math.min(4, Math.floor(mastery(a, p) / 20));
export const duties = p => (paths[p] ?? []).map((name, required) => ({id: p + ':' + required, name, requiredTier: required}));
export function fairWage(w, regionId, p, t = 0) {
  const r = w.regions[regionId];
  return Math.max(1, Math.min(100, 3 + t * 2 + Math.floor((r ? localDemand(r, p) : 30) / 20)));
}

// Resolve an employer reference to who may act for it, where it is and whose funds pay wages.
export function resolveEmployer(w, ref) {
  if (!ref || !EMPLOYER_TYPES.includes(ref.type) || typeof ref.id !== 'string') return null;
  if (ref.type === 'household') {
    const a = w.actors[ref.id];
    if (!a?.alive || isMinor(w, a) || isCaptive(w, a.id)) return null;
    return {ref, name: displayName(w, a) + "'s household", authority: a.id, region: a.regionId, payer: 'actor:' + a.id, contact: a.id};
  }
  if (ref.type === 'enterprise') {
    const e = w.enterprises?.records?.[ref.id], o = w.actors[e?.owner];
    if (!e || e.status !== 'active' || !o?.alive || isMinor(w, o)) return null;
    // Enterprises keep no separate treasury: wages come from the owner's purse (documented).
    return {ref, name: e.name, authority: o.id, region: e.region, payer: 'actor:' + o.id, contact: o.id};
  }
  const i = w.institutions?.records?.[ref.id], l = w.actors[i?.leader];
  if (!i || !l?.alive || isMinor(w, l)) return null;
  return {ref, name: i.name, authority: l.id, region: i.region, payer: 'institution:' + i.id, contact: l.id};
}

const key = ref => ref.type + ':' + ref.id;
const live = c => ['offered', 'active'].includes(c.status);
export function currentEmployment(w, workerId) {
  return Object.values(society(w).employment.contracts).find(c => c.worker === workerId && c.status === 'active') ?? null;
}

// Every reason a worker would refuse (or could not be offered) a position. Empty list = eligible.
export function employmentEligibility(w, ref, workerId, terms = {}) {
  const reasons = [], add = (code, text) => reasons.push({code, text});
  const emp = resolveEmployer(w, ref), t = w.actors[workerId], p = terms.profession;
  if (!emp) add('employer', 'That employer cannot hire at present');
  if (!t?.alive) { add('unavailable', 'That person is not available'); return reasons; }
  if (isMinor(w, t)) add('minor', 'Minors cannot be employed in adult positions');
  if (isCaptive(w, t.id)) add('captive', 'That person is held captive');
  if (w.exploration?.journeys?.[t.id]?.with || w.retinue?.away?.[t.id]) add('travelling', `${displayName(w, t)} is on the road with their lord`);
  if (emp && emp.authority === t.id) add('self', 'You cannot employ yourself');
  if (!Object.hasOwn(professions, p ?? '')) add('profession', 'Unknown profession');
  else {
    if (!t.professions?.[p]?.active) add('skill', `${displayName(w, t)} does not practise as a ${p}`);
    const d = duties(p).find(d => d.id === terms.duty);
    if (!d) add('duty', 'Choose one of the duties of this profession');
    else if (tier(t, p) < d.requiredTier) add('skill', `${displayName(w, t)} lacks the experience for "${d.name}"`);
  }
  if (!Number.isSafeInteger(terms.wage) || terms.wage < 1 || terms.wage > 100) add('wage', 'Weekly wage must be 1 to 100 gold');
  if (!TERMS.includes(terms.term)) add('term', 'Choose a term of ' + TERMS.join(', ') + ' days');
  if (emp) {
    if (t.regionId !== emp.region) add('distance', `${displayName(w, t)} lives too far away; they must be in the same region`);
    if (socialTrust(t, emp.contact) < MIN_TRUST) add('trust', `${displayName(w, t)} does not trust ${emp.name} enough to work for them`);
    if (Number.isSafeInteger(terms.wage) && balance(w, emp.payer) < terms.wage) add('funds', `${emp.name} cannot afford the first wage`);
    const staff = Object.values(society(w).employment.contracts).filter(c => live(c) && key(c.employer) === key(ref)).length;
    if (staff >= CAPACITY[ref.type]) add('capacity', `${emp.name} has no vacant positions`);
    if (Object.values(society(w).employment.contracts).some(c => c.status === 'offered' && c.worker === t.id && key(c.employer) === key(ref))) add('duplicate', 'An offer is already pending');
  }
  if (currentEmployment(w, t.id) || w.advancement?.jobs?.[t.id]) add('employed', `${displayName(w, t)} is already employed`);
  return reasons;
}

function fail(reasons) { const r = reasons[0]; throw new Refusal(r.code, r.text); }

export function employmentAction(w, id, b = {}) {
  const s = society(w).employment, actor = w.actors[id];
  if (!actor?.alive) refuse('unavailable', 'Character unavailable');
  if (b.action === 'apply') {
    const open = openPositions(w, id).find(p => b.employer && key(p.employer) === key(b.employer) && p.profession === b.profession);
    if (!open) refuse('position', 'That position is no longer open to you');
    const k = String(++s.serial), c = s.contracts[k] = {id: k, employer: {...open.employer}, worker: id, profession: open.profession, duty: open.duty, wage: open.wage, term: open.term,
      status: 'active', offered: w.day, expires: w.day, start: w.day, ends: w.day + open.term, nextPay: w.day + PAY_PERIOD, paid: 0, history: [{day: w.day, event: 'taken on'}]};
    adjustTrust(w, id, resolveEmployer(w, c.employer).contact, 2);
    for (const o of Object.values(s.contracts)) if (o !== c && o.worker === id && o.status === 'offered') close(w, o, 'declined', 'accepted elsewhere');
    return c;
  }
  if (b.action === 'offer') {
    const ref = b.employer ?? {type: 'household', id};
    const emp = resolveEmployer(w, ref);
    if (!emp || emp.authority !== id) refuse('authority', 'Only the head of a household, owner of an enterprise or leader of an institution may offer positions');
    const terms = {profession: b.profession, duty: b.duty, wage: b.wage, term: b.term};
    const reasons = employmentEligibility(w, ref, b.worker, terms);
    if (reasons.length) fail(reasons);
    const k = String(++s.serial);
    return s.contracts[k] = {id: k, employer: {type: ref.type, id: ref.id}, worker: b.worker, profession: b.profession, duty: b.duty,
      wage: b.wage, term: b.term, status: 'offered', offered: w.day, expires: w.day + OFFER_DAYS, paid: 0, history: [{day: w.day, event: 'offered'}]};
  }
  const c = s.contracts[b.contract];
  if (!c) refuse('unknown', 'Unknown contract');
  const emp = resolveEmployer(w, c.employer);
  if (b.action === 'accept' || b.action === 'decline') {
    if (c.worker !== id || c.status !== 'offered') refuse('authority', 'Only the person offered this position may respond');
    if (b.action === 'decline') return close(w, c, 'declined', b.reason === 'wage' ? 'wage' : 'declined');
    if (c.expires < w.day) return close(w, c, 'expired');
    const reasons = employmentEligibility(w, c.employer, id, c).filter(r => !['duplicate', 'capacity'].includes(r.code));
    if (reasons.length) fail(reasons);
    c.status = 'active'; c.start = w.day; c.ends = w.day + c.term; c.nextPay = w.day + PAY_PERIOD; c.history.push({day: w.day, event: 'accepted'});
    adjustTrust(w, id, emp.contact, 2);
    // A worker holds one position: the other pending offers lapse, which frees those employers' places.
    for (const o of Object.values(s.contracts)) if (o !== c && o.worker === id && o.status === 'offered') close(w, o, 'declined', 'accepted elsewhere');
    return c;
  }
  if (b.action === 'withdraw') {
    if (c.status !== 'offered' || emp?.authority !== id) refuse('authority', 'Only the employer may withdraw an offer');
    return close(w, c, 'withdrawn');
  }
  if (b.action === 'resign') {
    if (c.status !== 'active' || c.worker !== id) refuse('authority', 'Only the employee may resign');
    settle(w, c); return close(w, c, 'resigned');
  }
  if (b.action === 'dismiss') {
    if (c.status !== 'active' || emp?.authority !== id) refuse('authority', 'Only the employer may dismiss');
    settle(w, c); adjustTrust(w, c.worker, emp.contact, -10);
    return close(w, c, 'dismissed');
  }
  refuse('action', 'Unknown employment action');
}

// Pro-rata wages for days worked since the last pay day, if the employer can pay.
function settle(w, c) {
  const emp = resolveEmployer(w, c.employer);
  const days = Math.max(0, PAY_PERIOD - (c.nextPay - w.day));
  const owed = Math.floor(c.wage * days / PAY_PERIOD);
  if (emp && owed > 0 && balance(w, emp.payer) >= owed && w.actors[c.worker]) { moveGold(w, emp.payer, 'actor:' + c.worker, owed, 'final wage'); c.paid += owed; }
}
function close(w, c, status, reason) {
  // A term served out is remembered by the employer and by others; being put out is remembered too.
  const emp = c.status === 'active' ? resolveEmployer(w, c.employer) : null, worker = w.actors[c.worker];
  if (emp && worker && (status === 'completed' || status === 'dismissed')) {
    worker.renown = Math.max(0, (worker.renown ?? 0) + (status === 'completed' ? 2 : -1)); if (status === 'completed') adjustTrust(w, emp.contact, c.worker, 5);
    (worker.service_record ??= []).push({day: w.day, employer: emp.name, profession: c.profession, ended: status}); if (worker.service_record.length > 20) worker.service_record.shift();
  }
  c.status = status; c.closed = w.day; if (reason) c.reason = reason;
  c.history.push({day: w.day, event: status}); if (c.history.length > 20) c.history.splice(0, c.history.length - 20);
  return c;
}

// NPC worker decision on an offer: deterministic and explainable.
function npcDecision(w, c, secret) {
  const t = w.actors[c.worker], emp = resolveEmployer(w, c.employer);
  const reasons = employmentEligibility(w, c.employer, c.worker, c).filter(r => !['duplicate', 'capacity'].includes(r.code));
  if (reasons.length) return {accept: false, reason: reasons[0].code};
  const fair = fairWage(w, emp.region, c.profession, tier(t, c.profession));
  if (c.wage < Math.floor(fair * .75)) return {accept: false, reason: 'wage'};
  const trust = socialTrust(t, emp.contact);
  return draw(secret, c.id, t.id, 'employment') < .5 + (trust - 50) / 100 + (c.wage - fair) / 20 ? {accept: true} : {accept: false, reason: 'declined'};
}

// An NPC with several offers weighs them together: the most attractive (wage above the fair wage, then trust in
// the employer) is considered first; once one is accepted the others lapse as 'accepted elsewhere'.
export function offerAppeal(w, c) {
  const t = w.actors[c.worker], emp = resolveEmployer(w, c.employer);
  if (!t || !emp) return -Infinity;
  return (c.wage - fairWage(w, emp.region, c.profession, tier(t, c.profession))) + (socialTrust(t, emp.contact) - 50) / 10;
}
function decideOffers(w, offers, secret) {
  if (offers.length > 1) { const appeal = new Map(offers.map(c => [c, offerAppeal(w, c)])); offers.sort((x, y) => appeal.get(y) - appeal.get(x) || x.id.localeCompare(y.id)); }
  for (const c of offers) {
    if (c.status !== 'offered') continue; // lapsed because an earlier one was accepted
    const d = npcDecision(w, c, secret);
    if (d.accept) { try { employmentAction(w, c.worker, {action: 'accept', contract: c.id}); } catch (e) { close(w, c, 'declined', e.code ?? 'declined'); } }
    else close(w, c, 'declined', d.reason);
  }
}

export function employmentTick(w, secret = w.seed ?? 'iron-oath') {
  const s = society(w).employment;
  if (s.lastDay === w.day) return;
  s.lastDay = w.day;
  const pending = {};
  for (const c of Object.values(s.contracts)) {
    if (!live(c)) { if (w.day - (c.closed ?? w.day) > 180) delete s.contracts[c.id]; continue; }
    const emp = resolveEmployer(w, c.employer), t = w.actors[c.worker];
    if (!t?.alive || isMinor(w, t)) { close(w, c, c.status === 'offered' ? 'expired' : 'ended', 'worker unavailable'); continue; }
    if (!emp) { close(w, c, c.status === 'offered' ? 'expired' : 'ended', 'employer dissolved'); continue; }
    if (c.status === 'offered') {
      if (c.expires < w.day) { close(w, c, 'expired'); continue; }
      if (isAutonomousNpc(t) && w.day > c.offered) (pending[t.id] ??= []).push(c);
      continue;
    }
    if (isCaptive(w, t.id)) continue; // suspended, unpaid, until released
    if (t.regionId !== emp.region || !t.professions?.[c.profession]?.active) {
      c.absent = (c.absent ?? 0) + 1;
      if (c.absent > ABSENCE_LIMIT) close(w, c, 'ended', 'absent');
      continue;
    }
    c.absent = 0;
    if (w.day >= c.nextPay) {
      if (balance(w, emp.payer) < c.wage) { close(w, c, 'ended', 'unpaid'); adjustTrust(w, t.id, emp.contact, -15); continue; }
      moveGold(w, emp.payer, 'actor:' + t.id, c.wage, 'wage:' + c.profession);
      c.paid += c.wage; c.nextPay = w.day + PAY_PERIOD;
      careerCredit(t, c.profession, 2);
    }
    if (w.day >= c.ends) close(w, c, 'completed');
  }
  for (const offers of Object.values(pending)) decideOffers(w, offers, secret);
  if (w.day % 7 === 0 && s.lastHiring !== w.day) { s.lastHiring = w.day; autonomousHiring(w, secret); }
}

// Work a character may ask for today: real employers in their kingdom with the money and a free place, for a craft they practise. An
// employer who does not trust them offers nothing. Players and Sir Rowan hire only by their own choice, so they are never listed.
export function openPositions(w, id) {
  const a = w.actors[id]; if (!a?.alive || isMinor(w, a) || isCaptive(w, id) || currentEmployment(w, id) || w.advancement?.jobs?.[id]) return [];
  const trades = Object.keys(a.professions ?? {}).filter(p => a.professions[p].active && paths[p]); if (!trades.length) return [];
  const refs = [], npc = x => isAutonomousNpc(w.actors[x]) && x !== id;
  for (const i of Object.values(w.institutions?.records ?? {})) if (i.region === a.regionId && npc(i.leader) && i.treasury >= 40) refs.push({ref: {type: 'institution', id: i.id}, wants: null});
  for (const e of Object.values(w.enterprises?.records ?? {})) if (e.region === a.regionId && e.status === 'active' && npc(e.owner)) refs.push({ref: {type: 'enterprise', id: e.id}, wants: ['merchant', 'artisan', 'sailor', 'miner', 'soldier', 'swordsman', 'farmer']});
  for (const x of Object.values(w.actors)) if (x.regionId === a.regionId && x.alive && npc(x.id) && !isMinor(w, x) && (x.rank ?? 0) >= 3 && x.gold >= 150) refs.push({ref: {type: 'household', id: x.id}, wants: ['household', 'soldier', 'swordsman', 'farmer', 'explorer', 'scholar', 'physician']});
  const out = [];
  for (const {ref, wants} of refs) for (const p of trades) {
    if (wants && !wants.includes(p)) continue; const emp = resolveEmployer(w, ref); if (!emp || socialTrust(w.actors[emp.contact], id) < MIN_TRUST) continue;
    const t = tier(a, p), wage = fairWage(w, emp.region, p, t), terms = {profession: p, duty: p + ':' + t, wage, term: TERMS[0]};
    if (balance(w, emp.payer) < wage * 4 || employmentEligibility(w, ref, id, terms).some(r => r.code !== 'trust' && r.code !== 'duplicate')) continue;
    out.push({employer: ref, employerName: emp.name, ...terms, dutyName: duties(p)[t]?.name ?? null, trust: Math.round(socialTrust(w.actors[emp.contact], id))});
  }
  return out.sort((x, y) => y.wage - x.wage || y.trust - x.trust || key(x.employer).localeCompare(key(y.employer))).slice(0, 8);
}

// Weekly: a bounded number of NPC employers per region (at most 25 considered, 3 offers) offer a position to an unemployed local
// NPC who practises a fitting profession. Rowan and players never act automatically.
const HIRES_PER_REGION = 3, OFFERS_PER_SEEKER = 2; // two employers may compete for the same worker
function autonomousHiring(w, secret) {
  const s = society(w).employment;
  const employed = new Set(Object.values(s.contracts).filter(c => c.status === 'active').map(c => c.worker)), offers = {};
  for (const c of Object.values(s.contracts)) if (c.status === 'offered') offers[c.worker] = (offers[c.worker] ?? 0) + 1;
  const open = id => !employed.has(id) && (offers[id] ?? 0) < OFFERS_PER_SEEKER;
  for (const id of Object.keys(w.advancement?.jobs ?? {})) employed.add(id);
  const seekers = regionIndex(w, a => isAutonomousNpc(a) && a.alive && !isMinor(w, a) && !isCaptive(w, a.id) && !a.retired && open(a.id) && Object.values(a.professions ?? {}).some(c => c.active));
  const employers = {};
  for (const i of Object.values(w.institutions?.records ?? {})) if (isAutonomousNpc(w.actors[i.leader]) && i.treasury >= 40) (employers[i.region] ??= []).push({type: 'institution', id: i.id, wants: null});
  for (const e of Object.values(w.enterprises?.records ?? {})) if (e.status === 'active' && isAutonomousNpc(w.actors[e.owner]) && w.actors[e.owner].gold >= 80) (employers[e.region] ??= []).push({type: 'enterprise', id: e.id, wants: ['merchant', 'artisan', 'sailor', 'miner', 'soldier', 'swordsman']});
  for (const a of Object.values(w.actors)) if (isAutonomousNpc(a) && a.alive && !isMinor(w, a) && (a.rank ?? 0) >= 3 && a.gold >= Math.max(150, (a.livingReserve ?? 100) * 2)) (employers[a.regionId] ??= []).push({type: 'household', id: a.id, wants: ['household', 'soldier', 'farmer']});
  for (const [region, list] of Object.entries(employers)) {
    const pool = seekers[region] ?? [];
    if (!pool.length) continue;
    const order = new Map(list.map(x => [x, draw(secret, w.day, key(x), 'hire-order')]));
    list.sort((x, y) => order.get(x) - order.get(y));
    let made = 0, tried = 0;
    for (const ref of list) {
      if (made >= HIRES_PER_REGION || ++tried > 25) break;
      const emp = resolveEmployer(w, ref); if (!emp) continue;
      const start = Math.floor(draw(secret, w.day, key(ref), 'seeker') * pool.length);
      for (let k = 0; k < Math.min(pool.length, 12); k++) {
        const t = pool[(start + k) % pool.length];
        if (!open(t.id) || t.id === emp.authority) continue;
        const p = Object.keys(t.professions).find(p => t.professions[p].active && (!ref.wants || ref.wants.includes(p)));
        if (!p) continue;
        const tr = tier(t, p), wage = fairWage(w, region, p, tr);
        const terms = {profession: p, duty: p + ':' + tr, wage, term: TERMS[1]};
        if (employmentEligibility(w, ref, t.id, terms).length) continue;
        try { employmentAction(w, emp.authority, {action: 'offer', employer: ref, worker: t.id, ...terms}); offers[t.id] = (offers[t.id] ?? 0) + 1; made++; } catch {}
        break;
      }
    }
  }
}

// Private view for one character: their own contracts as worker, and contracts of employers they act for.
export function employmentView(w, id) {
  const s = society(w).employment, rows = [];
  for (const c of Object.values(s.contracts)) {
    const emp = resolveEmployer(w, c.employer);
    if (c.worker !== id && emp?.authority !== id) continue;
    rows.push({id: c.id, role: c.worker === id ? 'employee' : 'employer', employer: {...c.employer, name: emp?.name ?? 'Dissolved employer'},
      worker: c.worker, workerName: displayName(w, w.actors[c.worker]) ?? null, profession: c.profession, duty: duties(c.profession).find(d => d.id === c.duty)?.name ?? null,
      wage: c.wage, term: c.term, status: c.status, offered: c.offered, expires: c.status === 'offered' ? c.expires : null, start: c.start ?? null, ends: c.ends ?? null,
      nextPay: c.status === 'active' ? c.nextPay : null, paid: c.paid, reason: c.reason ?? null});
  }
  const a = w.actors[id];
  const employers = [];
  if (a?.alive && !isMinor(w, a)) {
    employers.push({type: 'household', id, name: a.name + "'s household"});
    for (const e of Object.values(w.enterprises?.records ?? {})) if (e.owner === id && e.status === 'active') employers.push({type: 'enterprise', id: e.id, name: e.name});
    for (const i of Object.values(w.institutions?.records ?? {})) if (i.leader === id) employers.push({type: 'institution', id: i.id, name: i.name});
  }
  return {contracts: rows, employers, terms: TERMS, payPeriod: PAY_PERIOD, capacity: CAPACITY, positions: openPositions(w, id), record: (a?.service_record ?? []).slice(-6).reverse()};
}

// Public, non-private fact: whom a person works for (active contracts only; no wages).
export function publicEmployment(w, id) {
  const c = currentEmployment(w, id); if (!c) return null;
  const emp = resolveEmployer(w, c.employer);
  return emp ? {employer: emp.name, type: c.employer.type, profession: c.profession} : null;
}
