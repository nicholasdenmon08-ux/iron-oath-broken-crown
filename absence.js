// The Right of Absence and the Law of the Displaced Crown (see docs/right-of-absence.md).
//
// 1. A player-controlled character cannot be killed by hostile action while their player is absent. Every
//    hostile death passes through hostileDeath(), which converts it into injury, captivity or defeat for a
//    protected character. world.js death() refuses an unguarded hostile death outright, and tags every death
//    with its cause so natural mortality (old age, dynasty system) stays auditably distinct.
// 2. Presence is server-authoritative: the last authenticated request per account, recorded by the server.
// 3. Absent players keep standing orders and may name a regent or steward; a declared vacation pauses the
//    sovereign inactivity clock under anti-exploitation rules.
// 4. Sovereign inactivity opens routine regency (7 days), then a council review (14), then lawful removal
//    proceedings (21) with at least 72 hours' notice. A timer never transfers a crown: removal needs an open
//    review, a named legitimate successor, a council majority and an explicit enactment by a councillor after
//    the notice, and competitive removal is OFF unless the operator switches it on.
// 5. A lawfully removed sovereign and their immediate household go into protected exile: crown holdings pass
//    to the successor, personal wealth, possessions, heirlooms and claims stay with the family.
//
// All windows use real-world timestamps (the world clock runs one game day per real hour), except the
// successor's grace period, which is counted in game days because the conflicts it pauses are game actions.

import {death, trade} from './world.js';
import {injure} from './life.js';
import {warLedger} from './warplus.js';
import {governanceAction} from './governance.js';
import {recordDisplacement, claimBasis} from './succession.js';
import {cancelMarch} from './army-movement.js';
import {transferGold} from './integration.js';
import {inTacticalBattle} from './tactical/encounter.js';

const HOUR = 3600000, DAY = 24 * HOUR, MINUTE = 60000;

export const ABSENCE_DEFAULTS = Object.freeze({
  afkMinutes: 10,              // idle this long: away from the keyboard, the Right of Absence applies
  absentMinutes: 60,           // idle this long: reported as absent (standing orders run)
  regencyDays: 7,              // routine regency for an inactive sovereign
  reviewDays: 14,              // formal council review becomes available
  removalDays: 21,             // lawful removal proceedings become eligible
  removalNoticeHours: 72,      // minimum notice between a council decision and enactment
  voteHours: 48,               // council voting window
  competitiveRemoval: false,   // master switch: no review or removal can be opened while false
  vacationNoticeHours: 12,     // a declared vacation takes effect after this response window
  vacationMaxDays: 30,
  vacationCooldownDays: 14,
  exileStipendGold: 50,        // most a crown treasury pays toward exile provisions (recorded transfer)
  exileStipendShare: 0.1,      // and never more than this share of the treasury
  exileFood: 10,               // food per exiled household member, moved from public stores, never created
  graceGameDays: 168,          // successor's grace from the displaced ruler (~7 real days at 1 day/hour)
  surplusReserve: 20,          // standing order "sell surplus": keep this many of each good
  surplusDailyCap: 10,         // and sell at most this many units of a good per day
  householdAllowance: 5,       // standing order "provide": weekly gold to each dependent child, own funds
});

const ENV = {
  afkMinutes: 'ABSENCE_AFK_MINUTES', absentMinutes: 'ABSENCE_ABSENT_MINUTES', regencyDays: 'ABSENCE_REGENCY_DAYS',
  reviewDays: 'ABSENCE_REVIEW_DAYS', removalDays: 'ABSENCE_REMOVAL_DAYS', removalNoticeHours: 'ABSENCE_REMOVAL_NOTICE_HOURS',
  voteHours: 'ABSENCE_VOTE_HOURS', vacationNoticeHours: 'ABSENCE_VACATION_NOTICE_HOURS', vacationMaxDays: 'ABSENCE_VACATION_MAX_DAYS',
  vacationCooldownDays: 'ABSENCE_VACATION_COOLDOWN_DAYS', exileStipendGold: 'ABSENCE_EXILE_STIPEND_GOLD',
  exileFood: 'ABSENCE_EXILE_FOOD', graceGameDays: 'ABSENCE_GRACE_GAME_DAYS',
};

// One place for configuration. Environment overrides are numeric and bounded; the 72-hour notice can be
// lengthened but never shortened, and competitive removal is only on when ABSENCE_COMPETITIVE_REMOVAL=on.
export function absenceConfig(env = (typeof process !== 'undefined' ? process.env : {}), overrides = {}) {
  const c = {...ABSENCE_DEFAULTS};
  for (const [k, name] of Object.entries(ENV)) {
    const v = Number(env?.[name]);
    if (env?.[name] !== undefined && env[name] !== '' && Number.isFinite(v) && v >= 0) c[k] = v;
  }
  c.competitiveRemoval = env?.ABSENCE_COMPETITIVE_REMOVAL === 'on';
  Object.assign(c, overrides);
  c.removalNoticeHours = Math.max(72, c.removalNoticeHours);
  c.reviewDays = Math.max(c.regencyDays, c.reviewDays);
  c.removalDays = Math.max(c.reviewDays, c.removalDays);
  c.absentMinutes = Math.max(c.afkMinutes, c.absentMinutes);
  return c;
}
const cfgOf = o => o?.cfg ?? absenceConfig();
const nowOf = o => Number.isFinite(o?.now) ? o.now : Date.now();
const need = (x, m) => { if (!x) throw Error(m); };

// ---- State and migration -----------------------------------------------------------------------------------

export function absenceState(w, now = Date.now()) {
  const s = w.absence ??= {};
  s.version ??= 1;
  if (!Number.isFinite(s.since)) s.since = now; // inactivity is never counted from before this system existed
  for (const k of ['presence', 'orders', 'delegates', 'vacations', 'proceedings', 'exiles', 'stages']) if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {};
  if (!Array.isArray(s.audit)) s.audit = [];
  if (!Number.isSafeInteger(s.serial)) s.serial = 0;
  return s;
}

// Additive and idempotent: existing accounts, characters, possessions and histories are untouched. A save that
// predates this system loads byte-for-byte as it was; its state is created on first use (the first request or
// tick after loading), and inactivity is counted from that moment, never from the past. A save that has the
// state gets any missing or malformed parts repaired.
export function migrateAbsence(w, now = Date.now()) { if (w.absence !== undefined) { if (!w.absence || typeof w.absence !== 'object' || Array.isArray(w.absence)) w.absence = {}; absenceState(w, now); } return w; }

// ---- Presence ----------------------------------------------------------------------------------------------

export function controllingAccount(w, actorId) {
  if (!actorId) return null;
  for (const acct of Object.values(w.accounts ?? {})) if (acct.actorId === actorId || (Array.isArray(acct.characters) && acct.characters.includes(actorId))) return acct;
  const a = w.actors?.[actorId];
  return a?.accountId && w.accounts?.[a.accountId] ? w.accounts[a.accountId] : null;
}
export const playerControlled = (w, actorId) => !!controllingAccount(w, actorId);

// Called by the server for every authenticated request. Nothing about the request is stored.
export function recordPresence(w, accountId, now = Date.now()) {
  if (!w.accounts?.[accountId]) return null;
  const s = absenceState(w, now);
  const p = s.presence[accountId] ??= {firstSeen: now};
  const wasAway = !Number.isFinite(p.lastActive) || now - p.lastActive >= ABSENCE_DEFAULTS.afkMinutes * MINUTE;
  p.lastActive = now;
  // A sovereign who returns ends any removal proceeding against them that has not been enacted.
  const mine = characterIds(w, accountId);
  for (const pr of Object.values(s.proceedings)) if (['review', 'voting', 'notice'].includes(pr.status) && mine.includes(pr.sovereign)) {
    pr.status = 'withdrawn'; pr.closedAt = now; pr.closedDay = w.day; pr.reason = 'the sovereign returned';
  }
  if (wasAway) for (const id of mine) if (s.stages[id] && s.stages[id] !== 'active') s.stages[id] = 'active';
  return p;
}
const characterIds = (w, accountId) => { const a = w.accounts?.[accountId]; return a ? [...new Set([a.actorId, ...(Array.isArray(a.characters) ? a.characters : [])].filter(Boolean))] : []; };

export function vacationOf(w, accountId, now = Date.now()) {
  const v = w.absence?.vacations?.[accountId];
  if (!v || !['scheduled', 'active'].includes(v.status)) return null;
  if (now >= v.endsAt) { v.status = 'ended'; v.startedAt = v.startsAt; v.endedAt = v.endsAt; return null; }
  if (now >= v.startsAt) { v.status = 'active'; v.startedAt = v.startsAt; }
  return v;
}
const onVacation = (w, accountId, now) => vacationOf(w, accountId, now)?.status === 'active';

export function presenceOf(w, accountId, opts = {}) {
  const now = nowOf(opts), cfg = cfgOf(opts), s = absenceState(w, now);
  const last = s.presence[accountId]?.lastActive;
  const idle = Number.isFinite(last) ? Math.max(0, now - last) : Infinity;
  const vacation = onVacation(w, accountId, now);
  const state = vacation ? 'vacation' : idle < cfg.afkMinutes * MINUTE ? 'active' : idle < cfg.absentMinutes * MINUTE ? 'afk' : 'absent';
  return {state, lastActive: Number.isFinite(last) ? last : null, vacation};
}

// A player character is absent unless its account is active right now AND this is the character being played.
export function characterAbsent(w, actorId, opts = {}) {
  const acct = controllingAccount(w, actorId);
  if (!acct) return false;
  if (acct.actorId !== actorId) return true;
  return presenceOf(w, acct.id, opts).state !== 'active';
}

// ---- The central guard -------------------------------------------------------------------------------------

// Every way a character can be killed by another's hand. hostileDeath() refuses any other cause.
export const HOSTILE_CAUSES = Object.freeze(['personal-combat', 'battle', 'duel', 'assassination', 'execution', 'intrigue', 'captivity', 'murder']);
// The live call sites, checked by tests/right-of-absence.test.js against the source tree.
export const HOSTILE_DEATH_PATHS = Object.freeze([
  {file: 'tactical/encounter.js', cause: 'personal-combat', fallback: 'injury', note: 'single combat between named people in a field battle'},
  {file: 'tactical/encounter.js', cause: 'battle', fallback: 'injury', note: 'an officer falling with a destroyed formation'},
]);
const GUARD = Symbol('right-of-absence');

export function shieldOf(w, id, opts = {}) {
  const a = w.actors?.[id];
  if (!a?.alive) return null;
  if (playerControlled(w, id) && characterAbsent(w, id, opts)) return {reason: 'absence'};
  for (const x of Object.values(w.absence?.exiles ?? {})) {
    if (x.status !== 'active' || !x.household?.includes(id)) continue;
    if ((a.age ?? 18) < 18 || (!playerControlled(w, id) && characterAbsent(w, x.former, opts))) return {reason: 'protected exile'};
  }
  return null;
}

const audit = (w, entry) => { const s = absenceState(w); s.audit.push(entry); if (s.audit.length > 1000) s.audit.splice(0, s.audit.length - 1000); };
const DEATH_WORDS = {'personal-combat': 'single combat', battle: 'the battle', duel: 'the duel', assassination: 'an attempt on their life', execution: 'a sentence of death', intrigue: 'a plot against them', captivity: 'harsh captivity', murder: 'an attack'};

// The only route to a hostile death. A protected character suffers the fallback instead: injury (default),
// captivity (needs a living adult captor) or defeat (driven from the field). Battles and their other
// consequences are unaffected: only the death is converted.
export function hostileDeath(w, id, {cause, by = null, battle = null, fallback = 'injury', severity = 60, captor = null} = {}, opts = {}) {
  need(HOSTILE_CAUSES.includes(cause), 'unknown hostile cause');
  need(['injury', 'captivity', 'defeat'].includes(fallback), 'unknown fallback');
  const a = w.actors[id];
  if (!a?.alive) return {outcome: 'none'};
  const shield = shieldOf(w, id, opts);
  if (!shield) {
    death(w, id, {kind: 'hostile', cause, by, battle, [GUARD]: true});
    audit(w, {day: w.day, actor: id, cause, by, outcome: 'died'});
    return {outcome: 'died'};
  }
  let outcome = fallback;
  if (outcome === 'captivity') {
    const c = w.actors[captor], l = warLedger(w);
    if (c?.alive && (c.age ?? 0) >= 18 && captor !== id && (a.age ?? 18) >= 18 && !l.captives[id]) l.captives[id] = {captor, units: {}, ransom: 20, day: w.day, battle, spared: true};
    else outcome = 'injury';
  }
  if (outcome === 'injury') injure(w, id, cause === 'duel' ? 'duel' : 'battle', Math.max(1, Math.min(90, Math.round(severity))));
  const text = a.name + ' survived ' + (DEATH_WORDS[cause] ?? 'an attack') + (outcome === 'injury' ? ', gravely wounded.' : outcome === 'captivity' ? ' and was taken captive.' : ' and was driven from the field.');
  // Chronicle note visible to the character's own player only; it says nothing about presence or schedules.
  (w.journal ??= []).push({day: w.day, actor: id, event: 'spared', text});
  audit(w, {day: w.day, actor: id, cause, by, outcome, protected: shield.reason});
  return {outcome, spared: true};
}

// Called by world.js death(): tags every death, and refuses a hostile death that did not come through the
// guard. Unattributed deaths (operator repairs, tests) are allowed and tagged as such.
export function authorizeDeath(w, id, cause) {
  const kind = cause?.kind ?? 'unattributed';
  need(['natural', 'hostile', 'unattributed'].includes(kind), 'unknown death kind');
  if (kind === 'hostile') need(cause[GUARD] === true, 'hostile death must pass the Right of Absence guard');
  return {kind, cause: cause?.cause ?? (kind === 'natural' ? 'natural causes' : 'unrecorded'), by: cause?.by ?? null, battle: cause?.battle ?? null, day: w.day};
}

// Forced marriage: nobody marries a player character who is not there to consent.
export function marriageRefusal(w, x, y, opts = {}) {
  for (const id of [x, y]) if (playerControlled(w, id) && characterAbsent(w, id, opts)) return 'an absent player cannot be married';
  return null;
}

// ---- Standing orders, delegation and vacation -------------------------------------------------------------

export const ORDER_CHOICES = Object.freeze({military: ['hold', 'retreat', 'defend'], economic: ['trade', 'pause', 'sellSurplus'], household: ['maintain', 'provide']});
export const DEFAULT_ORDERS = Object.freeze({military: 'hold', economic: 'trade', household: 'maintain'});
export const ordersOf = (w, id) => ({...DEFAULT_ORDERS, ...(w.absence?.orders?.[id] ?? {})});

const adultAlive = (w, id) => { const a = w.actors[id]; return a?.alive && (a.age ?? 0) >= 18 && !w.warLedger?.captives?.[id] ? a : null; };
const ownedRegions = (w, id) => Object.values(w.regions).filter(r => r.owner === id);

// Requests a player on vacation, or a displaced ruler during the successor's grace, may not make.
export function aggressiveRequest(url, body = {}) {
  if (['/battle', '/tactical/engage', '/siege', '/war', '/rebellion'].includes(url)) return true;
  if (url === '/realm-war' && ['declare', 'call'].includes(body?.action)) return true;
  if (url === '/succession' && ['claim', 'enforceClaim', 'plot', 'defect'].includes(body?.action)) return true;
  if (url === '/court' && ['faction', 'fund'].includes(body?.action)) return true;
  return false;
}
export function requestRefusal(w, accountId, id, url, body, opts = {}) {
  const now = nowOf(opts);
  if (!aggressiveRequest(url, body)) return null;
  if (onVacation(w, accountId, now)) return 'You are on declared vacation: end it before taking aggressive action';
  const x = Object.values(w.absence?.exiles ?? {}).find(x => x.status === 'active' && w.day < x.graceUntilDay && (x.former === id || x.household?.includes(id) || controllingAccount(w, x.former)?.id === accountId));
  if (x) return 'The new authority has a period of grace: hostile action by the displaced ruler waits until day ' + x.graceUntilDay;
  return null;
}

function engagedReason(w, id) {
  if (inTacticalBattle(w, id)) return 'a battle is under way';
  for (const [region, sg] of Object.entries(w.sieges ?? {})) if (sg && (sg.id === id || w.regions[region]?.owner === id)) return 'a siege is under way';
  const t = w.travel?.[id];
  if (t && (w.actors[id]?.soldiers ?? 0) > 0) { const dest = w.regions[t.destination]; if (dest && dest.owner && dest.owner !== id && dest.realm !== w.actors[id]?.realm) return 'your army is marching on another realm'; }
  if (Object.values(w.absence?.proceedings ?? {}).some(p => p.sovereign === id && ['review', 'voting', 'notice'].includes(p.status))) return 'council proceedings concerning you are under way';
  return null;
}

export function absenceAction(w, accountId, id, b = {}, opts = {}) {
  const now = nowOf(opts), cfg = cfgOf(opts), s = absenceState(w, now), a = w.actors[id];
  need(a?.alive && controllingAccount(w, id)?.id === accountId, 'character unavailable');
  switch (b.action) {
    case 'orders': {
      const next = ordersOf(w, id);
      for (const k of Object.keys(ORDER_CHOICES)) if (b[k] !== undefined) { need(ORDER_CHOICES[k].includes(b[k]), 'invalid ' + k + ' order'); next[k] = b[k]; }
      s.orders[id] = {...next, updatedDay: w.day};
      return s.orders[id];
    }
    case 'delegate': {
      need((a.age ?? 0) >= 18, 'an adult must name their own regent');
      need(['regent', 'steward'].includes(b.scope ?? 'regent'), 'invalid delegation');
      const t = adultAlive(w, b.delegate);
      need(t && t.id !== id, 'the delegate must be a free, living adult');
      const scope = b.scope ?? 'regent', rec = {delegate: t.id, scope, day: w.day, appointments: []};
      for (const r of ownedRegions(w, id)) {
        if (t.regionId !== r.id) continue;
        const key = scope === 'steward' ? r.id : r.id + ':' + scope, old = w.governance?.appointments?.[key];
        if (old?.ruler === id && ['pending', 'active'].includes(old.status)) governanceAction(w, id, {action: 'revoke', region: r.id, office: scope});
        governanceAction(w, id, {action: 'appoint', region: r.id, office: scope, advisor: t.id, limit: Number.isSafeInteger(b.limit) ? Math.min(10000, Math.max(0, b.limit)) : 100});
        rec.appointments.push(key);
      }
      s.delegates[id] = rec;
      return rec;
    }
    case 'revokeDelegate': {
      const rec = s.delegates[id];
      need(rec, 'no delegate named');
      for (const key of rec.appointments ?? []) { const x = w.governance?.appointments?.[key]; if (x?.ruler === id && ['pending', 'active'].includes(x.status)) governanceAction(w, id, {action: 'revoke', region: x.region, office: x.office ?? 'steward'}); }
      delete s.delegates[id];
      return null;
    }
    case 'vacation': {
      const days = b.days;
      need(Number.isSafeInteger(days) && days >= 1 && days <= cfg.vacationMaxDays, 'vacation must be 1-' + cfg.vacationMaxDays + ' days');
      const v = s.vacations[accountId];
      need(!vacationOf(w, accountId, now), 'a vacation is already declared');
      if (v?.endedAt && v.startedAt && now - v.endedAt < cfg.vacationCooldownDays * DAY) throw Error('another vacation may be declared ' + cfg.vacationCooldownDays + ' days after the last ended');
      for (const cid of characterIds(w, accountId)) { const why = engagedReason(w, cid); if (why) throw Error('vacation unavailable: ' + why); }
      const startsAt = now + cfg.vacationNoticeHours * HOUR;
      return s.vacations[accountId] = {declaredAt: now, startsAt, endsAt: startsAt + days * DAY, days, status: 'scheduled'};
    }
    case 'endVacation': {
      const v = vacationOf(w, accountId, now);
      need(v, 'no vacation to end');
      if (v.status === 'scheduled') { v.status = 'cancelled'; v.endedAt = now; return v; } // never took effect: no cooldown
      v.status = 'ended'; v.startedAt = v.startsAt; v.endedAt = now;
      return v;
    }
    default: throw Error('unknown absence action');
  }
}

// ---- Sovereign inactivity and lawful removal ---------------------------------------------------------------

// Real days since the account was last active, not counting time covered by a vacation.
export function inactiveDays(w, accountId, opts = {}) {
  const now = nowOf(opts), s = absenceState(w, now);
  if (onVacation(w, accountId, now)) return 0;
  const v = s.vacations[accountId];
  const since = Math.max(s.presence[accountId]?.lastActive ?? s.since, v?.status === 'ended' ? v.endedAt ?? 0 : 0);
  return Math.max(0, (now - since) / DAY);
}

export function sovereignStage(w, id, opts = {}) {
  const cfg = cfgOf(opts), acct = controllingAccount(w, id), regions = ownedRegions(w, id);
  if (!acct || !regions.length) return {sovereign: false, stage: 'none', regions: []};
  if (onVacation(w, acct.id, nowOf(opts))) return {sovereign: true, stage: 'vacation', regions: regions.map(r => r.id), days: 0};
  const days = inactiveDays(w, acct.id, opts);
  const stage = days >= cfg.removalDays ? 'removal' : days >= cfg.reviewDays ? 'review' : days >= cfg.regencyDays ? 'regency' : 'active';
  return {sovereign: true, stage, regions: regions.map(r => r.id), days: Math.floor(days)};
}

// The sovereign's council: court officers they appointed, active governance appointees and sworn vassals.
export function councilOf(w, sovereign) {
  const ids = new Set();
  for (const o of Object.values(w.court?.offices ?? {})) if (o.lord === sovereign) ids.add(o.holder);
  for (const x of Object.values(w.governance?.appointments ?? {})) if (x.ruler === sovereign && x.status === 'active') ids.add(x.advisor);
  for (const [v, f] of Object.entries(w.fealty ?? {})) if (f?.lord === sovereign) ids.add(v);
  ids.delete(sovereign);
  return [...ids].filter(x => adultAlive(w, x)).sort();
}

export function legitimateSuccessor(w, sovereign, candidate, opts = {}) {
  const t = adultAlive(w, candidate);
  if (!t || candidate === sovereign) return false;
  if (playerControlled(w, candidate) && characterAbsent(w, candidate, opts)) return false;
  return ownedRegions(w, sovereign).every(r => claimBasis(w, candidate, r));
}

const OPEN = ['review', 'voting', 'notice'];
function tally(w, p, now, cfg) {
  const council = councilOf(w, p.sovereign).filter(x => x !== p.successor);
  const yes = council.filter(x => p.votes[x] === true).length;
  const decided = council.every(x => Object.hasOwn(p.votes, x)) || now >= p.voteEndsAt;
  if (!decided) return p;
  if (council.length >= 2 && yes >= 2 && yes > council.length / 2) {
    p.status = 'notice'; p.decidedAt = now; p.noticeEndsAt = now + cfg.removalNoticeHours * HOUR;
    const sov = w.actors[p.sovereign];
    (w.notices ??= []).push({actor: p.sovereign, day: w.day, kind: 'removal-notice', text: 'Your council has voted to transfer your crown to ' + (w.actors[p.successor]?.name ?? 'a successor') + '. Return to the realm before the notice ends to set the decision aside.'});
    (w.journal ??= []).push({day: w.day, actor: p.sovereign, event: 'removal notice', text: 'The council of ' + (sov?.name ?? 'the realm') + ' resolved on lawful removal, subject to notice.'});
  } else { p.status = 'rejected'; p.closedAt = now; p.closedDay = w.day; }
  return p;
}

export function councilAction(w, id, b = {}, opts = {}) {
  const now = nowOf(opts), cfg = cfgOf(opts), s = absenceState(w, now);
  need(adultAlive(w, id), 'eligible adult required');
  switch (b.action) {
    case 'openReview': {
      need(cfg.competitiveRemoval, 'Lawful removal is not active in this world');
      const st = sovereignStage(w, b.sovereign, opts);
      need(councilOf(w, b.sovereign).includes(id), 'only the sovereign\'s council may open a review');
      need(['review', 'removal'].includes(st.stage), 'a council review is not yet available');
      need(!Object.values(s.proceedings).some(p => p.sovereign === b.sovereign && OPEN.includes(p.status)), 'a review is already open');
      const key = String(++s.serial);
      return s.proceedings[key] = {id: key, sovereign: b.sovereign, regions: st.regions, opener: id, status: 'review', openedAt: now, day: w.day, votes: {}};
    }
    case 'proposeRemoval': {
      need(cfg.competitiveRemoval, 'Lawful removal is not active in this world');
      const p = s.proceedings[b.record];
      need(p?.status === 'review' && councilOf(w, p.sovereign).includes(id), 'proceeding unavailable');
      need(sovereignStage(w, p.sovereign, opts).stage === 'removal', 'removal proceedings are not yet eligible');
      need(b.successor !== id || councilOf(w, p.sovereign).length > 2, 'a proposer naming themself needs a wider council');
      need(legitimateSuccessor(w, p.sovereign, b.successor, opts), 'the successor must be a free adult with a lawful claim');
      Object.assign(p, {status: 'voting', successor: b.successor, proposer: id, proposedAt: now, voteEndsAt: now + cfg.voteHours * HOUR, votes: b.successor === id ? {} : {[id]: true}});
      return tally(w, p, now, cfg);
    }
    case 'vote': {
      const p = s.proceedings[b.record];
      need(p?.status === 'voting' && councilOf(w, p.sovereign).includes(id) && id !== p.successor && !Object.hasOwn(p.votes, id) && typeof b.yes === 'boolean', 'vote unavailable');
      p.votes[id] = b.yes;
      return tally(w, p, now, cfg);
    }
    case 'enactRemoval': {
      need(cfg.competitiveRemoval, 'Lawful removal is not active in this world');
      const p = s.proceedings[b.record];
      need(p?.status === 'notice', 'no removal awaits enactment');
      need(now >= p.noticeEndsAt, 'the notice period has not ended');
      need(p.votes[id] === true && councilOf(w, p.sovereign).includes(id), 'only a councillor who voted for removal may enact it');
      // Re-check everything at the moment of enactment: a timer alone never transfers a crown.
      need(sovereignStage(w, p.sovereign, opts).stage === 'removal', 'the sovereign is no longer absent');
      const council = councilOf(w, p.sovereign).filter(x => x !== p.successor), yes = council.filter(x => p.votes[x] === true).length;
      need(council.length >= 2 && yes >= 2 && yes > council.length / 2, 'the council majority no longer holds');
      need(legitimateSuccessor(w, p.sovereign, p.successor, opts), 'the successor is no longer eligible');
      displaceCrown(w, p, opts);
      p.status = 'enacted'; p.enactedAt = now; p.enactedDay = w.day; p.enactedBy = id;
      return p;
    }
    default: throw Error('unknown council action');
  }
}

// ---- The Law of the Displaced Crown -------------------------------------------------------------------------

export function exileHousehold(w, former, successor) {
  const a = w.actors[former], ids = [former];
  const spouse = w.actors[a?.spouse];
  // The spouse goes too unless they are someone else's player character, who keeps their own agency.
  if (spouse?.alive && spouse.id !== successor && controllingAccount(w, spouse.id)?.id === controllingAccount(w, former)?.id) ids.push(spouse.id);
  else if (spouse?.alive && spouse.id !== successor && !playerControlled(w, spouse.id)) ids.push(spouse.id);
  for (const c of Object.values(w.actors)) if (c.alive && c.id !== successor && (c.age ?? 0) < 18 && (c.parentIds ?? []).includes(former)) ids.push(c.id);
  return [...new Set(ids)];
}

function safeHaven(w, from, successor, removed) {
  const here = w.regions[from];
  const ok = r => r && r.owner !== successor && !removed.includes(r.id) && !w.sieges?.[r.id];
  if (ok(here)) return here.id;
  const score = r => (r.foodSupply - r.foodDemand >= 0 ? 1000 : 0) - (r.unrest ?? 0);
  const near = (here?.neighbors ?? []).map(x => w.regions[x]).filter(ok).sort((x, y) => score(y) - score(x) || x.id.localeCompare(y.id));
  if (near.length) return near[0].id;
  const any = Object.values(w.regions).filter(ok).sort((x, y) => score(y) - score(x) || x.id.localeCompare(y.id));
  return any[0]?.id ?? from;
}

export function displaceCrown(w, p, opts = {}) {
  const now = nowOf(opts), cfg = cfgOf(opts), s = absenceState(w, now);
  const former = p.sovereign, successor = p.successor, a = w.actors[former], heir = w.actors[successor];
  const regions = ownedRegions(w, former);
  need(regions.length && heir?.alive, 'nothing to transfer');
  const removed = regions.map(r => r.id);
  // Crown holdings and institutional authority pass to the successor.
  for (const r of regions) {
    recordDisplacement(w, r, former, successor);
    r.owner = successor;
    r.unrest = Math.min(100, (r.unrest ?? 0) + 5);
  }
  if (w.fealty?.[successor]?.lord === former) delete w.fealty[successor];
  for (const [v, f] of Object.entries(w.fealty ?? {})) if (f?.lord === former && removed.includes(w.actors[v]?.regionId) && v !== successor) {
    let lord = successor, seen = new Set([v]), cycle = false;
    while (lord) { if (seen.has(lord)) { cycle = true; break; } seen.add(lord); lord = w.fealty?.[lord]?.lord; }
    if (!cycle) f.lord = successor;
  }
  for (const [key, o] of Object.entries(w.court?.offices ?? {})) if (o.lord === former && removed.includes(o.region)) {
    const next = successor + ':' + o.role;
    if (!w.court.offices[next] && o.holder !== successor) { w.court.offices[next] = {...o, lord: successor}; delete w.court.offices[key]; }
  }
  for (const x of Object.values(w.governance?.appointments ?? {})) if (x.ruler === former && removed.includes(x.region) && ['pending', 'active'].includes(x.status)) x.status = 'ended';
  // Protected exile for the former sovereign and their immediate household, provisioned by recorded
  // transfers from the crown treasury and public stores; personal wealth, possessions and heirlooms stay put.
  const household = exileHousehold(w, former, successor);
  const haven = safeHaven(w, a.regionId, successor, removed);
  const treasury = regions.sort((x, y) => y.treasury - x.treasury)[0];
  const stipend = Math.min(cfg.exileStipendGold, Math.floor((treasury?.treasury ?? 0) * cfg.exileStipendShare));
  if (stipend > 0) transferGold(w, 'region:' + treasury.id, 'actor:' + former, stipend, 'exile provision');
  let food = 0;
  for (const m of household) {
    const x = w.actors[m];
    const store = regions.find(r => r.foodSupply > 0);
    const n = store ? Math.min(Math.max(0, cfg.exileFood - (x.food ?? 0)), store.foodSupply) : 0;
    if (n > 0) { store.foodSupply -= n; x.food = (x.food ?? 0) + n; food += n; }
    const moves = !playerControlled(w, m) || controllingAccount(w, m)?.id === controllingAccount(w, former)?.id;
    if (moves && x.regionId !== haven && !w.travel?.[m]) { w.travel ??= {}; w.travel[m] = {destination: haven, due: w.day + 3, exile: true}; }
  }
  for (const d of w.displacedDynasties ?? []) if (d.former === former && removed.includes(d.region) && !d.restored && d.day === w.day) Object.assign(d, {lawful: true, exileDestination: haven, graceUntilDay: w.day + cfg.graceGameDays});
  const x = s.exiles[former] = {former, successor, regions: removed, household, haven, since: now, day: w.day, graceUntilDay: w.day + cfg.graceGameDays, provisions: {gold: stipend, food}, proceeding: p.id, status: 'active'};
  (w.notices ??= []).push({actor: former, day: w.day, kind: 'displaced-crown', text: 'By lawful decision of your council, your holdings passed to ' + heir.name + '. You and your household are under protection in ' + (w.regions[haven]?.name ?? 'exile') + '. Your personal wealth, possessions, heirlooms and claims remain yours.'});
  (w.journal ??= []).push({day: w.day, actor: former, event: 'displaced crown', text: 'Went into protected exile; holdings passed to ' + heir.name + ' by council decision.'});
  for (const r of regions) (w.reports ??= []).push({day: w.day, region: r.id, text: 'By decision of the council, ' + heir.name + ' now holds ' + r.name + '. ' + (a.name ?? 'The former ruler') + ' has gone into exile under protection.'});
  return x;
}

// Return paths. Foreign patronage (asylum), restoration movements (claims) and reinvention (enterprise,
// livelihood) are existing systems, listed in the view; these add the two that had no mechanism.
export function exileAction(w, id, b = {}, opts = {}) {
  const now = nowOf(opts), s = absenceState(w, now);
  need(adultAlive(w, id), 'eligible adult required');
  switch (b.action) {
    case 'petitionReturn': {
      const x = s.exiles[id];
      need(x?.status === 'active' && x.petition?.status !== 'pending', 'no return to petition');
      x.petition = {kind: 'return', status: 'pending', day: w.day};
      return x;
    }
    case 'offerSettlement': {
      const x = s.exiles[id];
      need(x?.status === 'active' && x.petition?.status !== 'pending', 'no settlement to offer');
      need(Number.isSafeInteger(b.gold) && b.gold >= 0 && b.gold <= 100000, 'invalid settlement');
      x.petition = {kind: 'settlement', gold: b.gold, status: 'pending', day: w.day};
      return x;
    }
    case 'answer': {
      const x = s.exiles[b.former];
      need(x?.status === 'active' && x.petition?.status === 'pending' && x.regions.some(r => w.regions[r]?.owner === id) && typeof b.accept === 'boolean', 'nothing to answer');
      if (!b.accept) { x.petition.status = 'declined'; return x; }
      if (x.petition.kind === 'settlement') {
        const g = x.petition.gold;
        if (g > 0) transferGold(w, 'actor:' + id, 'actor:' + x.former, g, 'peaceful settlement of claims');
        for (const d of w.displacedDynasties ?? []) if (d.former === x.former && x.regions.includes(d.region) && !d.restored) d.renounced = true;
        x.status = 'settled';
      } else x.status = 'returned';
      x.petition.status = 'accepted'; x.closedDay = w.day;
      return x;
    }
    default: throw Error('unknown exile action');
  }
}

// ---- Daily tick ----------------------------------------------------------------------------------------------

export function absenceTick(w, opts = {}) {
  const now = nowOf(opts), cfg = cfgOf(opts), s = absenceState(w, now);
  for (const acct of Object.values(w.accounts ?? {})) vacationOf(w, acct.id, now);
  for (const acct of Object.values(w.accounts ?? {})) for (const id of characterIds(w, acct.id)) {
    const a = w.actors[id];
    if (!a?.alive) continue;
    const st = sovereignStage(w, id, opts);
    if (st.sovereign && st.stage !== (s.stages[id] ?? 'active')) {
      if (st.stage === 'regency') for (const rid of st.regions) (w.reports ??= []).push({day: w.day, region: rid, text: 'The council of ' + w.regions[rid].name + ' governs under a regency in the ruler\'s absence.'});
      s.stages[id] = st.stage;
    }
    if (['absent', 'vacation'].includes(presenceOf(w, acct.id, opts).state)) applyStandingOrders(w, id, cfg);
  }
  for (const p of Object.values(s.proceedings)) {
    if (!OPEN.includes(p.status)) continue;
    const sov = w.actors[p.sovereign];
    if (!sov?.alive || !ownedRegions(w, p.sovereign).length) { p.status = 'closed'; p.closedAt = now; continue; }
    if (!cfg.competitiveRemoval) continue;
    if (p.status === 'voting') {
      for (const v of councilOf(w, p.sovereign)) {
        const n = w.actors[v];
        if (v === p.successor || Object.hasOwn(p.votes, v) || n.kind !== 'npc' || n.accountId || playerControlled(w, v) || v === 'rowan') continue;
        p.votes[v] = (w.fealty?.[v]?.lord === p.sovereign ? w.fealty[v].loyalty ?? 50 : 50) < 50;
      }
      tally(w, p, now, cfg);
    }
  }
  for (const x of Object.values(s.exiles)) {
    if (x.status !== 'active') continue;
    if ((w.displacedDynasties ?? []).some(d => d.former === x.former && x.regions.includes(d.region) && d.restored)) x.status = 'restored';
  }
}

function applyStandingOrders(w, id, cfg) {
  const a = w.actors[id], o = ordersOf(w, id);
  // Military: retreat recalls a march on a foreign power, defend recalls any march away from home.
  const t = w.travel?.[id];
  if (t && !t.exile && (a.soldiers ?? 0) > 0) {
    const dest = w.regions[t.destination];
    const aggressive = dest && dest.owner !== id && dest.realm !== a.realm;
    const away = dest && dest.owner !== id;
    if ((o.military === 'retreat' && aggressive) || (o.military === 'defend' && away)) try { cancelMarch(w, id, {reason: 'standing-orders'}); } catch {}
  }
  if (o.military === 'defend') for (const x of Object.values(w.governance?.appointments ?? {})) if (x.ruler === id && x.status === 'active' && ['marshal', 'castellan', 'regent'].includes(x.office) && x.orders && !x.orders.defense) x.orders.defense = true;
  // Economic: sell surplus goods at market (gold conserved by trade()); "pause" and "trade" make no new trades.
  if (o.economic === 'sellSurplus') {
    const r = w.regions[a.regionId];
    for (const [good, n] of Object.entries(a.inventory ?? {})) {
      const surplus = Math.min(cfg.surplusDailyCap, n - cfg.surplusReserve);
      if (surplus > 0 && r?.market && Object.hasOwn(r.market, good)) try { trade(w, id, good, surplus, false); } catch {}
    }
  }
  // Household: a weekly allowance from the player's own purse to dependent children who have little.
  if (o.household === 'provide' && w.day % 7 === 0) for (const c of Object.values(w.actors)) {
    if (!c.alive || (c.age ?? 0) >= 18 || !(c.parentIds ?? []).includes(id) || (c.gold ?? 0) >= 20) continue;
    const g = Math.min(cfg.householdAllowance, Math.floor(a.gold ?? 0));
    if (g > 0) transferGold(w, 'actor:' + id, 'actor:' + c.id, g, 'household allowance');
  }
}

// ---- View --------------------------------------------------------------------------------------------------

export function absenceView(w, accountId, id, opts = {}) {
  const now = nowOf(opts), cfg = cfgOf(opts), s = absenceState(w, now), a = w.actors[id];
  const pres = presenceOf(w, accountId, opts), v = vacationOf(w, accountId, now) ?? s.vacations[accountId] ?? null;
  const st = sovereignStage(w, id, opts), exile = s.exiles[id] ?? Object.values(s.exiles).find(x => x.status === 'active' && x.household.includes(id));
  const shield = shieldOf(w, id, opts);
  const minor = (a?.age ?? 0) < 18;
  const mine = Object.values(s.proceedings).filter(p => p.sovereign === id && ['voting', 'notice', 'enacted'].includes(p.status)).map(p => ({id: p.id, status: p.status, successor: w.actors[p.successor]?.name ?? null, noticeEndsAt: p.noticeEndsAt ?? null}));
  const council = minor ? [] : Object.values(s.proceedings).filter(p => councilOf(w, p.sovereign).includes(id)).map(p => ({id: p.id, sovereign: p.sovereign, sovereignName: w.actors[p.sovereign]?.name, status: p.status, successor: p.successor ?? null, myVote: p.votes?.[id] ?? null, noticeEndsAt: p.noticeEndsAt ?? null}));
  const reviewable = minor || !cfg.competitiveRemoval ? [] : [...new Set(Object.values(w.regions).map(r => r.owner))].filter(o => o && o !== id && councilOf(w, o).includes(id)).map(o => ({sovereign: o, name: w.actors[o]?.name, stage: sovereignStage(w, o, opts).stage})).filter(x => ['review', 'removal'].includes(x.stage));
  return {
    presence: {state: pres.state},
    protected: !!shield, protection: shield ? (shield.reason === 'absence' ? 'Your character cannot be killed by hostile action while you are away.' : 'Your household is under the protection of exile.') : null,
    rightOfAbsence: 'While you are away, your character cannot be killed by hostile action: injury, captivity, defeat and lawful political consequences still apply.',
    orders: ordersOf(w, id), choices: ORDER_CHOICES,
    delegate: s.delegates[id] ? {...s.delegates[id], name: w.actors[s.delegates[id].delegate]?.name ?? null} : null,
    vacation: v ? {status: v.status, startsAt: v.startsAt, endsAt: v.endsAt, endedAt: v.endedAt ?? null} : null,
    sovereign: st.sovereign ? {stage: st.stage, regions: st.regions} : null,
    proceedingsAgainstMe: mine, council, reviewable,
    exile: exile ? {status: exile.status, former: exile.former === id, haven: w.regions[exile.haven]?.name ?? exile.haven, graceUntilDay: exile.graceUntilDay, petition: exile.petition ?? null,
      returnPaths: exile.former === id && exile.status === 'active' ? [
        {path: 'negotiated return', route: '/absence/exile', body: {action: 'petitionReturn'}},
        {path: 'foreign patronage', route: '/succession', body: {action: 'asylum', region: exile.regions[0]}, needs: 'destination'},
        {path: 'found a new household', route: '/household', body: {}, note: 'Household and family pages'},
        {path: 'peaceful settlement of claims', route: '/absence/exile', body: {action: 'offerSettlement', gold: 0}},
        {path: 'restoration movement', route: '/succession', body: {action: 'claim', region: exile.regions[0]}, note: w.day < exile.graceUntilDay ? 'after day ' + exile.graceUntilDay : null},
        {path: 'commercial or political reinvention', route: '/enterprise', body: {}, note: 'Enterprise, livelihood and court pages'},
      ] : []} : null,
    pendingAnswers: Object.values(s.exiles).filter(x => x.status === 'active' && x.petition?.status === 'pending' && x.regions.some(r => w.regions[r]?.owner === id)).map(x => ({former: x.former, name: w.actors[x.former]?.name, kind: x.petition.kind, gold: x.petition.gold ?? 0})),
    rules: {afkMinutes: cfg.afkMinutes, regencyDays: cfg.regencyDays, reviewDays: cfg.reviewDays, removalDays: cfg.removalDays, removalNoticeHours: cfg.removalNoticeHours, vacationMaxDays: cfg.vacationMaxDays, vacationCooldownDays: cfg.vacationCooldownDays, competitiveRemoval: cfg.competitiveRemoval},
  };
}

// A crown's armies never press a player who is away (Right of Absence). True when no player is behind the attacker and any of the
// people who would bear the blow is a player's character who is not actively present.
export function crownMustHold(w, attacker, ...bearers) {
  if (controllingAccount(w, attacker)) return false;
  return bearers.some(id => id && controllingAccount(w, id) && characterAbsent(w, id));
}
