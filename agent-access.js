// Rowan Autonomous Player bridge (v0.40): a dedicated, agent-controlled account for Sir Rowan Peregrine.
//
//  * Account: w.accounts.rowan = {id:'rowan', actorId:'rowan', agent:true, chatRestricted:true}. Rowan stays a
//    canonical `kind:'authority'` actor (Keeper of the Grand Library and Keeper of History): his actor id,
//    purse, possessions, relationships, history and Keeper roles are untouched. The account has no recovery key
//    and no browser session; it is reachable only with a scoped agent token.
//  * Tokens: 'rwa_' + 64 hex characters, minted by the operator (POST /operator/alpha/agent-token). Only the
//    sha256 digest is stored, with an expiry. Minting rotates (revokes every earlier token); revoke is explicit.
//  * Scope: an explicit route allowlist (ALLOW_GET / ALLOW_POST). Everything else answers 403, including every
//    operator, account, credential, billing, join, recovery, house/account-linking and messaging route.
//  * Limits (server-enforced): gold per action, gold per real UTC day, actions per real hour and per game day.
//    Spending is the gold that actually left Rowan's purse, measured from the conservation ledgers
//    (integration transferGold serials and society moveGold entries) and the purse itself, whichever is larger.
//    A spending breach rolls the action back and pauses the agent.
//  * Emergency pause: operator, Rowan himself, env ROWAN_AGENT_PAUSED=yes, or automatically on a breach.
//    While paused every gameplay action answers 423; reads, the journal and memory stay available.
//  * Memory and journal: w.agents.rowan.memory (bounded notes) and .journal (bounded, append-only log of
//    every agent action with reason, result and gold spent). Free text there is private to Rowan and the
//    operator: it is never shown to other players, so the free-text lock for players is unaffected.
//  * Double-action guard: while the agent is driving Rowan (live token, not paused, acted within
//    ACTIVE_DAYS game days) rowan.js's daily-life routine stands down. The Keeper's weekly office in
//    library.js stays server-driven, and the agent cannot use the library's Keeper business routes.
import {createHash, randomBytes} from 'node:crypto';
import {explorationMap} from './exploration.js';
import {relationshipView} from './relationships.js';
import {correspondenceView} from './correspondence.js';
import {estateView} from './estates.js';
import {careerEligible} from './professions.js';
import {faithEligible} from './faith.js';

export const AGENT_ID = 'rowan';
export const TOKEN_PREFIX = 'rwa_';
export const DEFAULT_LIMITS = Object.freeze({actionGold: 20, dailyGold: 60, actionsPerHour: 12, actionsPerGameDay: 6});
export const LIMIT_BOUNDS = Object.freeze({actionGold: [0, 500], dailyGold: [0, 2000], actionsPerHour: [0, 120], actionsPerGameDay: [0, 100]});
export const MEMORY_LIMIT = 200, MEMORY_TEXT = 500, JOURNAL_LIMIT = 500, REASON_TEXT = 240;
export const TOKEN_MAX_DAYS = 90, ACTIVE_DAYS = 3, OVERLIMIT_PAUSE = 5;
export const KEEPER_TITLES = Object.freeze(['Keeper of the Grand Library', 'Keeper of History']);
const LIBRARY = 'grand-library';
const digest = t => createHash('sha256').update(t).digest('hex');

// ---------- scope ----------
// Reads: the same player views any signed-in character has, scoped to Rowan by the server.
export const ALLOW_GET = Object.freeze(['/state', '/exploration', '/map', '/settlements', '/travel/preview', '/travel/routes',
  '/inspect', '/settlement', '/settlement-interior', '/knowledge', '/library', '/chronicles', '/notices', '/inbox', '/atlas/live',
  '/appearance', '/wardrobe', '/heirlooms', '/plans', '/world-clock',
  '/agent/context', '/agent/memory', '/agent/journal', '/agent/status']);
// Gameplay actions: explore and travel, visit settlements and buildings, talk and correspond (templates only),
// trade and acquire property, pursue a profession, missions, research. Military, political, governance, tax,
// family, account and house routes are excluded, as are the library's Keeper business and institution funds
// (the Keeper's weekly office in library.js handles those; the agent must not double-act).
export const ALLOW_POST = Object.freeze(['/personal-travel', '/road-encounter', '/venue', '/settlement-interior',
  '/tavern-conversation', '/trade', '/economy', '/property', '/enterprise', '/society', '/knowledge', '/career',
  '/livelihood', '/decide', '/branch', '/abandon', '/equip', '/wardrobe', '/heal', '/train', '/craft-item',
  '/production-chain', '/hospitality', '/notices/read']);
// Agent-only routes that are not gameplay actions (allowed while paused).
export const AGENT_POST = Object.freeze(['/agent/memory', '/agent/pause']);
const SOCIETY_SYSTEMS = new Set(['correspondence', 'relationships', 'mentorship', 'employment']);
const ECONOMY_DENY = new Set(['regencyClaim', 'guildVote']);

// Body-level refusals inside allowed routes (403 like any other out-of-scope request).
function bodyScope(path, body) {
  if (path === '/society') {
    if (!SOCIETY_SYSTEMS.has(body?.system)) return 'society system not in agent scope';
    if (body.system === 'relationships' && body.action === 'preference') return 'social preferences are not in agent scope';
  }
  if (path === '/economy' && ECONOMY_DENY.has(body?.action)) return 'political economy actions are not in agent scope';
  return null;
}
export function routeAllowed(method, path, body) {
  if (method === 'GET') return ALLOW_GET.includes(path);
  if (method !== 'POST') return false;
  if (AGENT_POST.includes(path)) return true;
  return ALLOW_POST.includes(path) && !bodyScope(path, body);
}

// ---------- state ----------
export function agentState(w) {
  w.agents ??= {};
  const s = w.agents[AGENT_ID] ??= {};
  s.account ??= AGENT_ID; s.tokens ??= {}; s.limits ??= {...DEFAULT_LIMITS}; s.paused ??= null;
  s.usage ??= {hour: {key: null, count: 0}, gameDay: {day: null, count: 0}, realDay: {key: null, gold: 0}, overLimit: 0};
  s.memory ??= []; s.journal ??= []; s.serial ??= 0; s.memorySerial ??= 0; s.lastActionDay ??= null;
  return s;
}
const nowIso = now => new Date(now).toISOString();
function journal(w, entry, now = Date.now()) {
  const s = agentState(w);
  s.journal.push({seq: ++s.serial, at: nowIso(now), day: w.day, ...entry});
  if (s.journal.length > JOURNAL_LIMIT) s.journal.splice(0, s.journal.length - JOURNAL_LIMIT);
  return s.journal.at(-1);
}

// ---------- migration (idempotent) ----------
export function keeperStatus(w) {
  const r = w.actors?.[AGENT_ID], i = w.institutions?.records?.[LIBRARY];
  const titles = KEEPER_TITLES.filter(t => r?.canonicalTitles?.includes(t));
  return {
    actor: !!r, alive: !!r?.alive, kind: r?.kind ?? null, oath: r?.enduringOath ?? null, titles,
    library: i ? {founded: true, keeper: i.keeper ?? null, leader: i.leader ?? null, member: !!i.members?.[AGENT_ID], politicsKeeper: i.politics?.keeper ?? null} : {founded: false},
    ok: !!r?.alive && titles.length === KEEPER_TITLES.length && (!i || (i.keeper === AGENT_ID && i.leader === AGENT_ID && !!i.members?.[AGENT_ID]))
  };
}
// Gives Rowan his agent account, removes any claimability, and verifies (and if needed restores) his
// canonical Keeper offices. Never touches his purse, possessions, relationships or history.
export function migrateRowanAgent(w, now = Date.now()) {
  const r = w.actors?.[AGENT_ID];
  if (!r) return {ok: false, reason: 'no rowan actor'};
  const changes = [];
  w.accounts ??= {};
  const holder = Object.values(w.accounts).find(a => a.actorId === AGENT_ID && a.id !== AGENT_ID);
  if (holder) return {ok: false, reason: 'another account (' + holder.id.slice(0, 8) + ') holds rowan: left in place for operator review', keeper: keeperStatus(w)};
  if (!w.accounts[AGENT_ID]) {
    w.accounts[AGENT_ID] = {id: AGENT_ID, ageBand: 'adult', actorId: AGENT_ID, blocked: [], membership: 'free', agent: true, chatRestricted: true, created: nowIso(now)};
    changes.push('account created');
  } else {
    const a = w.accounts[AGENT_ID];
    if (a.actorId !== AGENT_ID) return {ok: false, reason: 'account id rowan is bound to another actor'};
    if (!a.agent) { a.agent = true; changes.push('account marked agent'); }
    if (!a.chatRestricted) { a.chatRestricted = true; changes.push('free text locked'); }
    if (a.recoveryDigest) { delete a.recoveryDigest; changes.push('recovery key removed'); }
  }
  // No browser sessions for the agent account: only scoped agent tokens.
  for (const [k, s] of Object.entries(w.sessions ?? {})) if (s.id === AGENT_ID) { delete w.sessions[k]; changes.push('browser session removed'); }
  if (w.canonicalInvites?.[AGENT_ID]) { delete w.canonicalInvites[AGENT_ID]; changes.push('canonical invite removed'); }
  r.agentControlled = true;
  // Keeper offices: the titles, the oath, and the Grand Library's keeper/leader/membership.
  r.canonicalTitles ??= [];
  for (const t of KEEPER_TITLES) if (!r.canonicalTitles.includes(t)) { r.canonicalTitles.push(t); changes.push('title recorded: ' + t); }
  if (r.enduringOath !== 'preserve-grand-library') { r.enduringOath = 'preserve-grand-library'; changes.push('oath recorded'); }
  const i = w.institutions?.records?.[LIBRARY];
  if (i) {
    const restored = [];
    if (i.keeper !== AGENT_ID) { restored.push('keeper ' + (i.keeper ?? 'none')); i.keeper = AGENT_ID; }
    if (!i.members?.[AGENT_ID]) { i.members ??= {}; i.members[AGENT_ID] = {joined: w.day}; restored.push('membership'); }
    if (i.leader !== AGENT_ID) { restored.push('leader ' + (i.leader ?? 'none')); i.leader = AGENT_ID; delete i.nominee; }
    if (i.politics && i.politics.keeper !== AGENT_ID) { i.politics.keeper = AGENT_ID; restored.push('politics keeper'); }
    if (restored.length) {
      (i.history ??= []).push({day: w.day, event: 'keeper office restored', actor: AGENT_ID, audit: 'rowan-agent migration', was: restored.join('; ')});
      (w.rowanJournal ??= []).push({day: w.day, goal: 'restore the library', region: i.region, text: 'The Grand Library\'s rolls are set right: I remain its Keeper.'});
      changes.push('keeper office restored (' + restored.join('; ') + ')');
    }
  } else changes.push('grand library not yet founded: institutions founds it with keeper rowan on the next day');
  agentState(w);
  if (changes.length) journal(w, {kind: 'migration', result: changes.join('; ')}, now);
  return {ok: true, changes, keeper: keeperStatus(w)};
}

// ---------- tokens ----------
export function mintAgentToken(w, {days = 30, label = 'agent'} = {}, now = Date.now()) {
  if (!w.accounts?.[AGENT_ID]?.agent) throw Error('Rowan agent account missing: run the migration first');
  if (!Number.isInteger(days) || days < 1 || days > TOKEN_MAX_DAYS) throw Error('days must be 1-' + TOKEN_MAX_DAYS);
  if (typeof label !== 'string' || !/^[A-Za-z0-9 ._-]{1,40}$/.test(label)) throw Error('invalid label');
  const s = agentState(w), revoked = Object.keys(s.tokens).length;
  s.tokens = {};
  const token = TOKEN_PREFIX + randomBytes(32).toString('hex'), d = digest(token);
  s.tokens[d] = {created: now, expires: now + days * 86400000, label};
  journal(w, {kind: 'token', result: 'token minted (' + label + ', ' + days + ' days)' + (revoked ? '; ' + revoked + ' earlier token(s) revoked' : '')}, now);
  return {token, id: d.slice(0, 12), expires: nowIso(now + days * 86400000), revoked};
}
export function revokeAgentTokens(w, now = Date.now()) {
  const s = agentState(w), n = Object.keys(s.tokens).length;
  s.tokens = {};
  journal(w, {kind: 'token', result: n + ' token(s) revoked'}, now);
  return n;
}
const bearer = req => { const h = req.headers?.authorization; return typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7) : null; };
export const isAgentToken = t => typeof t === 'string' && t.startsWith(TOKEN_PREFIX);
function tokenValid(w, token, now) {
  if (!/^rwa_[a-f0-9]{64}$/.test(token)) return false;
  const t = w.agents?.[AGENT_ID]?.tokens?.[digest(token)];
  const a = w.accounts?.[AGENT_ID];
  return !!(t && t.expires > now && a?.agent && !a.suspended && w.actors?.[AGENT_ID]?.alive);
}

// ---------- limits and pause ----------
export function effectiveLimits(w, env = process.env) {
  const s = agentState(w), out = {};
  for (const k of Object.keys(DEFAULT_LIMITS)) {
    const envKey = 'ROWAN_AGENT_' + k.replace(/[A-Z]/g, c => '_' + c).toUpperCase();
    const v = s.limits[k] ?? DEFAULT_LIMITS[k], e = Number(env[envKey]);
    out[k] = env[envKey] !== undefined && env[envKey] !== '' && Number.isFinite(e) && e >= 0 ? Math.min(v, e) : v;
  }
  return out;
}
export function pauseStatus(w, env = process.env) {
  if (env.ROWAN_AGENT_PAUSED === 'yes') return {paused: true, by: 'environment', reason: 'ROWAN_AGENT_PAUSED=yes'};
  const p = agentState(w).paused;
  return p ? {paused: true, ...p} : {paused: false};
}
export function setPause(w, paused, by, reason = '', now = Date.now()) {
  const s = agentState(w);
  const why = String(reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, REASON_TEXT);
  if (paused) { s.paused = {by, reason: why, at: nowIso(now), day: w.day}; journal(w, {kind: 'pause', result: 'paused by ' + by, reason: why}, now); }
  else { const was = s.paused; s.paused = null; s.usage.overLimit = 0; journal(w, {kind: 'resume', result: 'resumed by ' + by + (was ? ' (was paused by ' + was.by + ')' : ''), reason: why}, now); }
  return s.paused;
}
function usage(w, now) {
  const u = agentState(w).usage, hour = nowIso(now).slice(0, 13), day = nowIso(now).slice(0, 10);
  if (u.hour.key !== hour) u.hour = {key: hour, count: 0};
  if (u.gameDay.day !== w.day) u.gameDay = {day: w.day, count: 0};
  if (u.realDay.key !== day) u.realDay = {key: day, gold: 0};
  return u;
}
// The agent counts as "driving Rowan" while a live token exists, the agent is not paused and it acted recently.
export function agentDriving(w, env = process.env, now = Date.now()) {
  const s = w.agents?.[AGENT_ID];
  if (!s || !w.accounts?.[AGENT_ID]?.agent || w.accounts[AGENT_ID].suspended) return false;
  if (!Object.values(s.tokens ?? {}).some(t => t.expires > now)) return false;
  if (pauseStatus(w, env).paused) return false;
  return Number.isInteger(s.lastActionDay) && w.day - s.lastActionDay <= ACTIVE_DAYS;
}

// ---------- request handling ----------
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,47}$/;
// A summary of the request body: short identifiers only, never free text.
export function bodySummary(body) {
  const out = {};
  for (const [k, v] of Object.entries(body ?? {}).slice(0, 12)) {
    if (!/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && SAFE.test(v)) out[k] = v;
  }
  return out;
}
const cleanReason = r => typeof r === 'string' ? r.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, REASON_TEXT) : '';
const pathOf = req => String(req.url ?? '').split('?')[0];

// Called once per request after the POST body is parsed and before any other route. Returns null when the
// request does not carry an agent token; otherwise a response {status, body, save?} or null after marking
// req.ioAgent for the ordinary player route that follows.
export function agentGate(w, req, body, env = process.env, now = Date.now()) {
  const token = bearer(req);
  if (!isAgentToken(token)) return null;
  const method = req.method, path = pathOf(req);
  if (!tokenValid(w, token, now)) return {status: 401, body: {error: 'agent token invalid, expired or revoked'}};
  const reason = cleanReason(req.headers['x-agent-reason']);
  // Pre-check (body not yet read): refuse out-of-scope routes before billing webhooks or body parsing.
  if (body === undefined) return method === 'POST' && (ALLOW_POST.includes(path) || AGENT_POST.includes(path)) ? null : {status: 403, body: {error: 'route not permitted for the agent token'}};
  if (!routeAllowed(method, path, body)) {
    journal(w, {kind: 'denied', method, path: path.slice(0, 60), result: 'outside agent scope'}, now);
    return {status: 403, body: {error: 'route not permitted for the agent token'}};
  }
  if (path.startsWith('/agent/')) return agentRoute(w, req, method, path, body, reason, env, now);
  if (method === 'POST') {
    const p = pauseStatus(w, env);
    if (p.paused) return {status: 423, body: {error: 'Rowan agent is paused', paused: p}};
    const lim = effectiveLimits(w, env), u = usage(w, now);
    const over = u.hour.count >= lim.actionsPerHour ? 'actions per hour' : u.gameDay.count >= lim.actionsPerGameDay ? 'actions per game day' : null;
    if (over) {
      u.overLimit++;
      journal(w, {kind: 'limit', path, reason, result: 'refused: ' + over + ' limit reached'}, now);
      if (u.overLimit >= OVERLIMIT_PAUSE) setPause(w, true, 'limit', 'repeated attempts beyond the ' + over + ' limit', now);
      return {status: 429, body: {error: 'agent ' + over + ' limit reached', limits: lim}, save: u.overLimit >= OVERLIMIT_PAUSE};
    }
  }
  req.ioAgent = {path, method, reason, body: bodySummary(body), at: now};
  return null;
}
export const agentAccount = (w, req) => req.ioAgent ? AGENT_ID : null;

function ledgerOutflow(before, after, from) {
  let gold = 0;
  const b = before.integration, a = after.integration;
  if (a?.ledger) { const since = b?.serial ?? 0; for (let k = a.ledger.length - 1; k >= 0 && a.ledger[k].id > since; k--) if (a.ledger[k].from === from) gold += a.ledger[k].amount; }
  // moveGold between Rowan and an institution bypasses transferGold; it is only in the society ledger.
  const bl = before.society?.ledger ?? [], al = after.society?.ledger ?? [];
  const last = bl.length ? JSON.stringify(bl.at(-1)) : null;
  for (let k = al.length - 1, n = 0; k >= 0 && n < 500; k--, n++) {
    if (last && JSON.stringify(al[k]) === last) break;
    const e = al[k];
    if (e.from === from && (e.to?.startsWith('institution:'))) gold += e.amount;
  }
  return gold;
}
// After a successful agent action, before saving. Returns null to save normally, or a response after rolling
// the world back to `before` (the action is undone) when a spending limit was exceeded.
export function agentSettle(w, before, req, env = process.env, now = Date.now()) {
  const x = req.ioAgent; if (!x) return null;
  const g0 = before.actors?.[AGENT_ID]?.gold ?? 0, g1 = w.actors?.[AGENT_ID]?.gold ?? 0;
  const spent = Math.max(0, g0 - g1, ledgerOutflow(before, w, 'actor:' + AGENT_ID));
  const lim = effectiveLimits(w, env), u = usage(w, now);
  const breach = spent > lim.actionGold ? 'per-action gold limit (' + spent + ' > ' + lim.actionGold + ')'
    : u.realDay.gold + spent > lim.dailyGold ? 'daily gold limit (' + (u.realDay.gold + spent) + ' > ' + lim.dailyGold + ')' : null;
  if (breach) {
    const world = before;
    journal(world, {kind: 'limit', path: x.path, body: x.body, reason: x.reason, result: 'rolled back: ' + breach, goldSpent: 0, attempted: spent}, now);
    setPause(world, true, 'limit', breach, now);
    return {world, status: 423, body: {error: 'spending limit exceeded: action undone and agent paused', breach}};
  }
  u.hour.count++; u.gameDay.count++; u.realDay.gold += spent; u.overLimit = 0;
  const s = agentState(w); s.lastActionDay = w.day;
  const effects = [];
  const a0 = before.actors?.[AGENT_ID], a1 = w.actors?.[AGENT_ID];
  if (g1 !== g0) effects.push('gold ' + (g1 > g0 ? '+' : '') + (g1 - g0));
  if ((a1?.food ?? 0) !== (a0?.food ?? 0)) effects.push('food ' + ((a1?.food ?? 0) - (a0?.food ?? 0) > 0 ? '+' : '') + ((a1?.food ?? 0) - (a0?.food ?? 0)));
  if (a1?.regionId !== a0?.regionId) effects.push('region ' + a1?.regionId);
  const loc0 = before.exploration?.locations?.[AGENT_ID], loc1 = w.exploration?.locations?.[AGENT_ID];
  if (loc0 !== loc1) effects.push('location ' + (loc1 ?? 'none'));
  if (!!w.exploration?.journeys?.[AGENT_ID] !== !!before.exploration?.journeys?.[AGENT_ID]) effects.push(w.exploration?.journeys?.[AGENT_ID] ? 'journey begun' : 'journey ended');
  journal(w, {kind: 'action', path: x.path, body: x.body, reason: x.reason, result: 'ok', goldSpent: spent, effects}, now);
  return null;
}
export function agentFailed(w, req, message, now = Date.now()) {
  const x = req.ioAgent; if (!x || !w) return;
  try { journal(w, {kind: 'failed', path: x.path, body: x.body, reason: x.reason, result: 'refused by the game: ' + String(message ?? '').slice(0, 160), goldSpent: 0}, now); } catch {}
}

// ---------- /agent/* (Rowan's own routes) ----------
const TOPICS = new Set(['person', 'place', 'plan', 'ambition', 'mission', 'defect', 'other']);
function agentRoute(w, req, method, path, body, reason, env, now) {
  const s = agentState(w), q = new URL(req.url, 'http://x').searchParams;
  if (method === 'GET' && path === '/agent/status') return {status: 200, body: statusView(w, env, now)};
  if (method === 'GET' && path === '/agent/context') return {status: 200, body: agentContext(w, env, now)};
  if (method === 'GET' && path === '/agent/journal') {
    const since = Number(q.get('since') ?? 0), limit = Math.min(200, Math.max(1, Number(q.get('limit') ?? 50) || 50));
    return {status: 200, body: {entries: s.journal.filter(e => e.seq > since).slice(-limit), limit: JOURNAL_LIMIT}};
  }
  if (method === 'GET' && path === '/agent/memory') return {status: 200, body: {notes: s.memory, limit: MEMORY_LIMIT, textLimit: MEMORY_TEXT}};
  if (method === 'POST' && path === '/agent/memory') {
    if (body?.op === 'remove') {
      const n = s.memory.length; s.memory = s.memory.filter(m => m.id !== body.id);
      return {status: n === s.memory.length ? 404 : 200, body: {ok: n !== s.memory.length}, save: true};
    }
    if (body?.op !== 'add' && body?.op !== undefined) return {status: 400, body: {error: 'op must be add or remove'}};
    const topic = TOPICS.has(body?.topic) ? body.topic : null, text = typeof body?.text === 'string' ? body.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim() : '';
    const subject = typeof body?.subject === 'string' && SAFE.test(body.subject) ? body.subject : null;
    if (!topic || !text) return {status: 400, body: {error: 'topic (' + [...TOPICS].join(', ') + ') and text required'}};
    if (text.length > MEMORY_TEXT) return {status: 400, body: {error: 'text longer than ' + MEMORY_TEXT + ' characters'}};
    const note = {id: 'm' + (++s.memorySerial), day: w.day, at: nowIso(now), topic, subject, text};
    s.memory.push(note);
    const evicted = s.memory.length > MEMORY_LIMIT ? s.memory.splice(0, s.memory.length - MEMORY_LIMIT).length : 0;
    return {status: 200, body: {ok: true, note, evicted}, save: true};
  }
  if (method === 'POST' && path === '/agent/pause') {
    if (typeof body?.paused !== 'boolean') return {status: 400, body: {error: 'paused (boolean) required'}};
    const p = pauseStatus(w, env);
    if (body.paused) { if (!p.paused) setPause(w, true, 'rowan', reason || body.reason, now); return {status: 200, body: {paused: pauseStatus(w, env)}, save: true}; }
    if (p.paused && p.by !== 'rowan') return {status: 403, body: {error: 'only the operator can lift a pause set by ' + p.by}};
    if (p.paused) setPause(w, false, 'rowan', reason || body.reason, now);
    return {status: 200, body: {paused: pauseStatus(w, env)}, save: true};
  }
  return {status: 404, body: {error: 'not found'}};
}
function statusView(w, env, now) {
  const s = agentState(w), u = usage(w, now);
  return {agent: AGENT_ID, paused: pauseStatus(w, env), limits: effectiveLimits(w, env), configured: s.limits,
    usage: {thisHour: u.hour.count, thisGameDay: u.gameDay.count, goldToday: u.realDay.gold, overLimitAttempts: u.overLimit},
    driving: agentDriving(w, env, now), lastActionDay: s.lastActionDay, day: w.day,
    tokens: Object.entries(s.tokens).map(([d, t]) => ({id: d.slice(0, 12), label: t.label, created: nowIso(t.created), expires: nowIso(t.expires), live: t.expires > now})),
    journalEntries: s.journal.length, memoryNotes: s.memory.length, keeper: keeperStatus(w),
    scope: {get: ALLOW_GET, post: [...ALLOW_POST, ...AGENT_POST]}};
}
const PLACE_ORDER = ['library', 'religious', 'tavern', 'city', 'village', 'fortress', 'fiefdom'];
const placeRank = p => { const i = PLACE_ORDER.indexOf(p.type); return i < 0 ? 99 : i; };
const tryView = f => { try { return f(); } catch (e) { return {unavailable: e.message}; } };
// What Rowan knows, through the same views as any player: his own region and venue (fog of war), people at
// his venue, his own letters, bonds, estates and dispatches. Nothing about other regions' people or purses.
export function agentContext(w, env = process.env, now = Date.now()) {
  const id = AGENT_ID, a = w.actors[id], s = agentState(w);
  const ex = tryView(() => explorationMap(w, id));
  const placeName = pid => w.geography?.places?.[pid]?.name ?? null;
  const missions = Object.values(w.missions ?? {}).filter(m => m.realm === a.realm && ((m.status === 'available' && careerEligible(m, a) && faithEligible(m, a) && m.category !== 'childhood' && (!m.targetId || m.targetId === id) && !m.responses?.[id] && m.issuerId !== id) || m.assignment?.actorId === id))
    .slice(0, 20).map(m => ({id: m.id, title: m.title ?? m.objective ?? m.type ?? null, category: m.category ?? null, status: m.status, approaches: m.approaches ?? [], cost: m.cost ?? null, expires: m.expires ?? null, due: m.assignment?.due ?? null, mine: m.assignment?.actorId === id}));
  const letters = tryView(() => correspondenceView(w, id));
  const bonds = tryView(() => relationshipView(w, id));
  return {
    day: w.day, season: w.season ?? null,
    paused: pauseStatus(w, env), limits: effectiveLimits(w, env), usage: statusView(w, env, now).usage,
    self: {id, name: a?.name, kind: a?.kind, alive: !!a?.alive, gold: a?.gold ?? 0, food: a?.food ?? 0, health: a?.health ?? 100, learning: a?.learning ?? null,
      regionId: a?.regionId, region: w.regions?.[a?.regionId]?.name ?? null, realm: a?.realm ?? null, titles: a?.canonicalTitles ?? [], oath: a?.enduringOath ?? null},
    location: ex.unavailable ? ex : {place: ex.location, name: placeName(ex.location), venue: ex.venue, town: ex.town ?? null, journey: ex.journey ? {to: ex.journey.destination ?? ex.journey.to ?? null, arrives: ex.journey.arrives ?? ex.journey.due ?? null} : null, encounter: ex.encounter ? {name: ex.encounter.name ?? null, kind: ex.encounter.kind ?? null} : null},
    nearby: ex.unavailable ? {} : {
      people: (ex.contacts ?? []).slice(0, 20),
      places: [...(ex.places ?? [])].sort((x, y) => placeRank(x) - placeRank(y) || x.id.localeCompare(y.id)).slice(0, 80).map(p => ({id: p.id, name: p.name, type: p.type, parent: p.parent ?? null})),
      neighbouringTowns: (ex.neighborPlaces ?? []).slice(0, 30)
    },
    obligations: {missions: missions.filter(m => m.mine), estates: tryView(() => estateView(w, id).slice(0, 20).map(e => ({id: e.id, kind: e.kind, place: e.place})))},
    openMissions: missions.filter(m => !m.mine),
    letters: letters.unavailable ? letters : {unread: letters.inbox.filter(l => !l.read).map(l => ({id: l.id, from: l.from, fromName: l.fromName, template: l.template})).slice(0, 10), sent: letters.outbox.slice(0, 10).map(l => ({to: l.to, toName: l.toName, template: l.template, status: l.status}))},
    bonds: bonds.unavailable ? bonds : {bonds: bonds.bonds.slice(0, 30), requests: bonds.requests.slice(0, 10)},
    keeper: keeperStatus(w),
    memory: s.memory.slice(-15),
    journal: s.journal.slice(-10)
  };
}

// ---------- operator routes (/operator/alpha/agent*, already behind the operator secret) ----------
export function operatorAgentRoute(w, req, body, env = process.env, now = Date.now()) {
  const path = pathOf(req), method = req.method;
  if (path === '/operator/alpha/agent-token' && method === 'POST') {
    if (body?.revoke === true) return {status: 200, body: {revoked: revokeAgentTokens(w, now)}, save: true};
    if (!w.accounts?.[AGENT_ID]?.agent) migrateRowanAgent(w, now);
    return {status: 200, body: mintAgentToken(w, {days: body?.days ?? 30, label: body?.label ?? 'agent'}, now), save: true};
  }
  if (path === '/operator/alpha/agent' && method === 'GET') return {status: 200, body: statusView(w, env, now)};
  if (path === '/operator/alpha/agent' && method === 'POST') {
    const out = {};
    if (body?.migrate === true) out.migration = migrateRowanAgent(w, now);
    if (body?.limits !== undefined) {
      if (!body.limits || typeof body.limits !== 'object') throw Error('limits must be an object');
      const s = agentState(w), entries = Object.entries(body.limits);
      for (const [k, v] of entries) {
        const b = LIMIT_BOUNDS[k];
        if (!b || !Number.isInteger(v) || v < b[0] || v > b[1]) throw Error('invalid limit ' + k);
      }
      for (const [k, v] of entries) s.limits[k] = v;
      journal(w, {kind: 'limits', result: 'operator set limits ' + JSON.stringify(s.limits)}, now);
    }
    if (typeof body?.paused === 'boolean') setPause(w, body.paused, 'operator', body.reason, now);
    return {status: 200, body: {...out, status: statusView(w, env, now)}, save: true};
  }
  if (path === '/operator/alpha/agent-journal' && method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams, s = agentState(w);
    const since = Number(q.get('since') ?? 0), limit = Math.min(500, Math.max(1, Number(q.get('limit') ?? 100) || 100));
    return {status: 200, body: {entries: s.journal.filter(e => e.seq > since).slice(-limit), memory: q.get('memory') === '1' ? s.memory : undefined, status: statusView(w, env, now)}};
  }
  return null;
}
