// Real-world notifications (P1, docs/notifications.md): one record per event, an in-game notice for every record,
// and optional real-world deliveries (Web Push now; email and SMS are interfaces that stay disabled until Nicholas
// approves a provider and any cost).
//
// Rules this module enforces:
//  - Text is server-authored. Titles and in-game text come from KINDS; callers may add `serverDetail`, which must
//    also be server-authored game text (never another player's free text). Push payloads carry only GENERIC text by
//    severity plus an in-game link: nothing about the character shows on a lock screen.
//  - Attempting a delivery is not receipt. Delivery statuses are queued | sent | failed | expired | suppressed, where
//    "sent" means the next hop (push service, digest) accepted it. Receipt is recorded separately and only from the
//    player: seenAt (the in-game notice was displayed), clickedAt (the system notification was tapped) and
//    acknowledgedAt (the player pressed Acknowledge in game while signed in). Only acknowledgedAt is acknowledgment.
//  - Response windows use real-world time (respondBy, epoch ms). Irreversible political outcomes must check
//    acknowledgment(w, id) and must not treat a sent notification as notice served.
//  - Minors (ageBand 'minor'): in-game notices only, never social contact categories, never email, push or SMS.
//  - Every record is persisted with the world (w.notify), so the delivery queue survives restarts.
import {randomBytes, createHash, timingSafeEqual} from 'node:crypto';

export const SEVERITIES = ['critical', 'important', 'routine'];
export const CATEGORIES = {
  military: 'Sieges and threats to your holdings',
  captivity: 'Captivity',
  politics: 'Political proceedings',
  succession: 'Succession',
  finance: 'Treasury and debts',
  estate: 'Estates and household',
  correspondence: 'Letters',
  social: 'Invitations from other players',
  system: 'Game and account'
};
// Categories a minor's account never receives, in any channel (they could open contact with adults).
const ADULT_ONLY = new Set(['social']);

export const KINDS = {
  'siege.incoming': {category: 'military', severity: 'critical', title: 'Your holding is under siege', text: 'An enemy force has laid siege to one of your holdings. Open your military council to respond.', link: '/#military'},
  'holding.threat': {category: 'military', severity: 'critical', title: 'A threat to your holdings', text: 'Hostile forces or a rising threaten one of your holdings. Open your military council to respond.', link: '/#military'},
  'captivity': {category: 'captivity', severity: 'critical', title: 'You have been taken captive', text: 'Your character is held captive. Open the game to see your captor\'s terms and your options.', link: '/#character'},
  'politics.removal': {category: 'politics', severity: 'critical', title: 'Proceedings to remove you have begun', text: 'Lawful proceedings to remove you from office have begun. You may answer them before the deadline.', link: '/#governance'},
  'politics.update': {category: 'politics', severity: 'important', title: 'News from court', text: 'There is political news that concerns you.', link: '/#governance'},
  'succession.crisis': {category: 'succession', severity: 'critical', title: 'A succession crisis', text: 'A rival claim has been pressed against your seat. Open the game to answer it.', link: '/#family'},
  'finance.distress': {category: 'finance', severity: 'critical', title: 'Your treasury is in distress', text: 'Your treasury is empty or your debts are mounting. Open the game to steady your finances.', link: '/#estates'},
  'estate.update': {category: 'estate', severity: 'routine', title: 'News from your estates', text: 'There is news from your estates.', link: '/#estates'},
  'correspondence.letter': {category: 'correspondence', severity: 'routine', title: 'A letter has arrived', text: 'A courier has delivered a letter to you. Read it in your correspondence.', link: '/#letters'},
  'notify.test': {category: 'system', severity: 'routine', title: 'Test notification', text: 'This is the test notification you asked for. Real-world notifications are working on this device.', link: '/#account'}
};
// For other departments (for example Right of Absence on branch phase3-absence) to add server-authored kinds.
export function registerKind(kind, def) {
  if (!/^[a-z]+(\.[a-z-]+)+$/.test(kind)) throw Error('invalid notification kind');
  if (!CATEGORIES[def?.category] || !SEVERITIES.includes(def?.severity) || typeof def.title !== 'string' || typeof def.text !== 'string') throw Error('invalid notification kind definition');
  KINDS[kind] = {category: def.category, severity: def.severity, title: def.title.slice(0, 80), text: def.text.slice(0, 280), link: safeLink(def.link)};
}

// Lock-screen text: generic by severity, never the kind, names, places or amounts.
export const PUSH_TEXT = {
  critical: {title: 'Iron Oath: urgent', body: 'An urgent matter needs your attention in the realm.'},
  important: {title: 'Iron Oath', body: 'There is news that concerns you in the realm.'},
  routine: {title: 'Iron Oath', body: 'You have new notices in the realm.'},
  digest: {title: 'Iron Oath', body: 'You have new notices waiting in the realm.'},
  test: {title: 'Iron Oath', body: 'This is your test: notifications work on this device.'}
};

const HOUR = 3600e3, DAY = 24 * HOUR;
export const TTL = {critical: DAY, important: 12 * HOUR, routine: 6 * HOUR};
export const MAX_ATTEMPTS = 6, RECORDS_PER_ACCOUNT = 200, SUBS_PER_ACCOUNT = 5;
export const backoff = (attempts, retryAfterSeconds = null) => Math.max(Math.min(30 * 60e3, 30e3 * 2 ** Math.max(0, attempts - 1)), (retryAfterSeconds ?? 0) * 1000);

export function defaultPrefs() {
  const cats = {};
  for (const c of Object.keys(CATEGORIES)) cats[c] = {critical: c !== 'social', important: !['social', 'correspondence'].includes(c), routine: false};
  return {push: false, email: false, sms: false, timezone: 'UTC', quiet: {enabled: false, start: '22:00', end: '07:00'}, criticalBreaksQuiet: false,
    categories: cats, modes: {important: 'immediate', routine: 'digest'}, digest: 'daily', digestHour: 8};
}

export function state(w) {
  const n = (w.notify ??= {});
  n.prefs ??= {}; n.subs ??= {}; n.records ??= {}; n.digest ??= {}; n.serial ??= 0;
  return n;
}
export function isMinor(w, accountId) { return w.accounts?.[accountId]?.ageBand === 'minor'; }
const verifiedAdult = (w, accountId) => w.accounts?.[accountId]?.ageBand === 'adult' && w.accounts[accountId].ageVerified === true;

export function prefsOf(w, accountId) {
  const base = defaultPrefs(), p = state(w).prefs[accountId] ?? {};
  const merged = {...base, ...p, quiet: {...base.quiet, ...p.quiet}, modes: {...base.modes, ...p.modes}, categories: {...base.categories}};
  for (const c of Object.keys(CATEGORIES)) merged.categories[c] = {...base.categories[c], ...p.categories?.[c]};
  if (isMinor(w, accountId)) { merged.push = merged.email = merged.sms = false; merged.categories.social = {critical: false, important: false, routine: false}; }
  return merged;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function validTimezone(tz) {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-GB', {timeZone: tz}); return true; } catch { return false; }
}
// Strict patch: unknown keys and wrong types are refused, so preferences never hold free text.
export function setPrefs(w, accountId, patch = {}) {
  if (!w.accounts?.[accountId]) throw Error('unknown account');
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('invalid preferences');
  const cur = prefsOf(w, accountId), next = structuredClone(cur), minor = isMinor(w, accountId);
  const bool = (v, name) => { if (typeof v !== 'boolean') throw Error('invalid ' + name); return v; };
  for (const [k, v] of Object.entries(patch)) {
    switch (k) {
      case 'push': next.push = bool(v, 'push'); if (v && minor) throw Error('Real-world notifications are not available for this account'); break;
      case 'email': next.email = bool(v, 'email');
        if (v && !verifiedAdult(w, accountId)) throw Error('Email notifications need a verified adult account');
        if (v && !emailTransport().enabled) throw Error('Email notifications are not available yet');
        break;
      case 'sms': if (bool(v, 'sms')) throw Error('SMS notifications are not available'); next.sms = false; break;
      case 'timezone': if (!validTimezone(v)) throw Error('invalid timezone'); next.timezone = v; break;
      case 'criticalBreaksQuiet': next.criticalBreaksQuiet = bool(v, 'criticalBreaksQuiet'); break;
      case 'quiet':
        if (!v || typeof v !== 'object') throw Error('invalid quiet hours');
        for (const [qk, qv] of Object.entries(v)) {
          if (qk === 'enabled') next.quiet.enabled = bool(qv, 'quiet hours');
          else if (qk === 'start' || qk === 'end') { if (!HHMM.test(qv)) throw Error('invalid quiet hours'); next.quiet[qk] = qv; }
          else throw Error('invalid quiet hours');
        }
        break;
      case 'categories':
        if (!v || typeof v !== 'object') throw Error('invalid categories');
        for (const [c, sev] of Object.entries(v)) {
          if (!CATEGORIES[c] || !sev || typeof sev !== 'object') throw Error('invalid category');
          for (const [s, on] of Object.entries(sev)) { if (!SEVERITIES.includes(s)) throw Error('invalid severity'); next.categories[c][s] = bool(on, 'category'); }
        }
        break;
      case 'modes':
        if (!v || typeof v !== 'object') throw Error('invalid modes');
        for (const [s, m] of Object.entries(v)) { if (!['important', 'routine'].includes(s) || !['immediate', 'digest'].includes(m)) throw Error('invalid mode'); next.modes[s] = m; }
        break;
      case 'digest': if (!['hourly', 'daily'].includes(v)) throw Error('invalid digest frequency'); next.digest = v; break;
      case 'digestHour': if (!Number.isInteger(v) || v < 0 || v > 23) throw Error('invalid digest hour'); next.digestHour = v; break;
      default: throw Error('unknown preference: ' + String(k).slice(0, 32));
    }
  }
  if (minor) next.categories.social = {critical: false, important: false, routine: false};
  state(w).prefs[accountId] = next;
  if (patch.digest !== undefined || patch.digestHour !== undefined || patch.timezone !== undefined) delete state(w).digest[accountId];
  return next;
}

// ---- time in the player's own timezone ----
export function localMinutes(now, tz) {
  const parts = new Intl.DateTimeFormat('en-GB', {timeZone: validTimezone(tz) ? tz : 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(now));
  const get = t => Number(parts.find(p => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}
const toMin = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export function inQuietHours(prefs, now) {
  if (!prefs.quiet?.enabled) return false;
  const m = localMinutes(now, prefs.timezone), s = toMin(prefs.quiet.start), e = toMin(prefs.quiet.end);
  if (s === e) return false;
  return s < e ? m >= s && m < e : m >= s || m < e;
}
// Epoch ms when quiet hours next end (to the minute; DST is re-checked at send time).
export function quietEndsAt(prefs, now) {
  const m = localMinutes(now, prefs.timezone), e = toMin(prefs.quiet.end);
  const mins = ((e - m) + 1440) % 1440 || 1440;
  return now - (now % 60e3) + mins * 60e3;
}
export function nextDigestAt(prefs, now) {
  if (prefs.digest === 'hourly') return now - (now % HOUR) + HOUR;
  const m = localMinutes(now, prefs.timezone), mins = ((prefs.digestHour * 60 - m) + 1440) % 1440 || 1440;
  return now - (now % 60e3) + mins * 60e3;
}

// ---- transports for channels that need approval ----
// Email: an HTTPS-API provider only (Railway blocks SMTP). None is approved, so the default transport is disabled.
// NOTIFY_EMAIL_TRANSPORT=console (development) logs that an email WOULD be sent, never the address or any token.
export function emailTransport(env = process.env) {
  if (env.NOTIFY_EMAIL_TRANSPORT === 'console') return {name: 'console', enabled: true, send: async ({template, accountHash}) => { console.log('[notify email:console] template=' + template + ' account=' + accountHash); return {ok: true, status: 'console'}; }};
  return {name: 'disabled', enabled: false, send: async () => ({ok: false, permanent: true, error: 'email provider not approved'})};
}
// SMS: interface only. Disabled until Nicholas approves the cost; phone numbers are not collected.
export const smsTransport = {name: 'disabled', enabled: false, send: async () => ({ok: false, permanent: true, error: 'SMS not approved'})};

// ---- listeners (the server forwards new notices to open /events streams) ----
const listeners = new Set();
export function onNotify(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const safeLink = link => typeof link === 'string' && /^\/(#[a-z0-9-]*)?$/.test(link) ? link : '/';
const cleanDetail = s => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 280) : null;
const hashId = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

function accountRecords(w, accountId) { return (state(w).records[accountId] ??= []); }
function newId(w) { const n = state(w); n.serial++; return 'n-' + n.serial.toString(36) + '-' + randomBytes(4).toString('hex'); }

// The integration hook: notify(w, accountId, {kind, severity?, dedupeKey?, dedupeWindowMs?, respondBy?, serverDetail?, link?})
// Returns {id, duplicate} or {suppressed: reason}. Never throws for preference reasons; throws on programming errors.
export function notify(w, accountId, spec = {}, now = Date.now()) {
  const a = w.accounts?.[accountId];
  if (!a) throw Error('unknown account');
  const def = KINDS[spec.kind];
  if (!def) throw Error('unknown notification kind: ' + String(spec.kind).slice(0, 40));
  const severity = spec.severity ?? def.severity;
  if (!SEVERITIES.includes(severity)) throw Error('invalid severity');
  const category = def.category;
  if (isMinor(w, accountId) && ADULT_ONLY.has(category)) return {suppressed: 'minor'};
  const list = accountRecords(w, accountId);
  const dedupeKey = String(spec.dedupeKey ?? spec.kind).slice(0, 120), window = spec.dedupeWindowMs ?? DAY;
  const dup = list.find(r => r.dedupeKey === dedupeKey && now - r.createdAt < window);
  if (dup) return {id: dup.id, duplicate: true};
  const respondBy = Number.isFinite(spec.respondBy) && spec.respondBy > now ? Math.floor(spec.respondBy) : null;
  const r = {id: newId(w), accountId, kind: spec.kind, category, severity, title: def.title, text: def.text, detail: cleanDetail(spec.serverDetail),
    link: safeLink(spec.link ?? def.link), day: w.day ?? null, createdAt: now, respondBy, expiresAt: respondBy ?? now + TTL[severity], dedupeKey,
    clickToken: randomBytes(16).toString('hex'), seenAt: null, clickedAt: null, acknowledgedAt: null, test: spec.kind === 'notify.test' || undefined, deliveries: []};
  r.deliveries.push({id: r.id + ':ingame', channel: 'ingame', status: 'sent', sentAt: now, note: 'posted to the in-game notices'});
  planDeliveries(w, r, now);
  list.push(r);
  prune(list, now);
  for (const fn of listeners) { try { fn(r); } catch {} }
  return {id: r.id, duplicate: false};
}
// Convenience for game code that knows the character rather than the account.
export function notifyActor(w, actorId, spec, now = Date.now()) {
  const accountId = Object.keys(w.accounts ?? {}).find(k => w.accounts[k].actorId === actorId);
  return accountId ? notify(w, accountId, spec, now) : {suppressed: 'no account'};
}

function planDeliveries(w, r, now) {
  const accountId = r.accountId, p = prefsOf(w, accountId), minor = isMinor(w, accountId), test = !!r.test;
  const add = (channel, status, extra = {}) => r.deliveries.push({id: r.id + ':' + channel + ':' + r.deliveries.length, channel, status, attempts: 0, ...extra});
  const wanted = test || p.categories[r.category]?.[r.severity] === true;
  // Web Push
  const subs = state(w).subs[accountId] ?? [];
  if (minor) add('push', 'suppressed', {reason: 'minor account: in-game notices only'});
  else if (!p.push) add('push', 'suppressed', {reason: 'push is off'});
  else if (!subs.length) add('push', 'suppressed', {reason: 'no device subscribed'});
  else if (!wanted) add('push', 'suppressed', {reason: 'category or severity turned off'});
  else if (!test && r.severity !== 'critical' && p.modes[r.severity] === 'digest') add('digest', 'queued', {note: 'held for the next digest'});
  else {
    let at = now;
    if (!test && inQuietHours(p, now) && !(r.severity === 'critical' && p.criticalBreaksQuiet)) at = quietEndsAt(p, now);
    for (const s of subs) add('push', 'queued', {target: s.id, nextAttemptAt: at, heldForQuietHours: at > now || undefined});
  }
  // Email (interface only until a provider is approved)
  if (p.email && !minor && verifiedAdult(w, accountId) && wanted && r.severity !== 'routine') {
    if (emailTransport().enabled) add('email', 'queued', {nextAttemptAt: now});
    else add('email', 'suppressed', {reason: 'email provider not approved'});
  }
  // SMS cannot be enabled (setPrefs refuses it); recorded only if a stored preference somehow asks for it.
  if (p.sms && r.severity === 'critical') add('sms', 'suppressed', {reason: 'SMS not approved'});
}

function settled(r) { return r.deliveries.every(d => d.status !== 'queued'); }
function prune(list, now) {
  for (const r of list) for (const d of r.deliveries) if (d.status === 'queued' && now > r.expiresAt) { d.status = 'expired'; d.expiredAt = now; }
  while (list.length > RECORDS_PER_ACCOUNT) {
    const i = list.findIndex(r => settled(r) && (r.acknowledgedAt || r.severity !== 'critical'));
    list.splice(i >= 0 ? i : 0, 1);
  }
}

// ---- the player's side of receipt ----
export function findRecord(w, id) {
  for (const [accountId, list] of Object.entries(state(w).records)) { const r = list.find(x => x.id === id); if (r) return {accountId, r}; }
  return null;
}
export function acknowledge(w, accountId, id, now = Date.now()) {
  const r = (state(w).records[accountId] ?? []).find(x => x.id === id);
  if (!r) throw Error('notice unavailable');
  r.seenAt ??= now; r.acknowledgedAt ??= now;
  // Anything still waiting (quiet hours, digest, retries) is no longer needed once the player has acknowledged in game.
  for (const d of r.deliveries) if (d.status === 'queued') { d.status = 'expired'; d.expiredAt = now; d.reason = 'acknowledged in game first'; }
  return {id, acknowledgedAt: r.acknowledgedAt};
}
export function markSeen(w, accountId, ids, now = Date.now()) {
  const set = new Set(Array.isArray(ids) ? ids.slice(0, 100).map(String) : []);
  let n = 0;
  for (const r of state(w).records[accountId] ?? []) if (set.has(r.id) && !r.seenAt) { r.seenAt = now; n++; }
  return {seen: n};
}
// From the service worker, without a session: the click token proves only that this notification was tapped.
export function recordClick(w, id, token, now = Date.now()) {
  const hit = typeof id === 'string' && typeof token === 'string' && token.length === 32 ? findRecord(w, id) : null;
  if (!hit) return false;
  const a = Buffer.from(hit.r.clickToken), b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  hit.r.clickedAt ??= now;
  return true;
}
// For game rules with deadlines (for example removal proceedings): what is actually known about receipt.
export function acknowledgment(w, id, now = Date.now()) {
  const hit = findRecord(w, id);
  if (!hit) return null;
  const r = hit.r, ext = r.deliveries.filter(d => d.channel !== 'ingame');
  return {id, kind: r.kind, createdAt: r.createdAt, respondBy: r.respondBy,
    deliveredExternally: ext.some(d => d.status === 'sent'), // handed to a push service or digest: NOT receipt
    seen: !!r.seenAt, clicked: !!r.clickedAt, acknowledged: !!r.acknowledgedAt, acknowledgedAt: r.acknowledgedAt,
    overdue: !!r.respondBy && now > r.respondBy && !r.acknowledgedAt};
}

// In-game notices (merged into GET /notices): unacknowledged records, newest first.
export function inGameNotices(w, accountId, limit = 20) {
  return (state(w).records[accountId] ?? []).filter(r => !r.acknowledgedAt).slice(-limit).reverse()
    .map(r => ({id: r.id, title: r.title, text: r.detail ? r.text + ' ' + r.detail : r.text, severity: r.severity, category: r.category, link: r.link,
      createdAt: r.createdAt, respondBy: r.respondBy}));
}

// ---- subscriptions ----
export function subscribe(w, accountId, sub, {allowed} = {}, now = Date.now()) {
  if (!w.accounts?.[accountId]) throw Error('unknown account');
  if (isMinor(w, accountId)) throw Error('Real-world notifications are not available for this account');
  const endpoint = sub?.endpoint, p256dh = sub?.keys?.p256dh, auth = sub?.keys?.auth;
  if (typeof endpoint !== 'string' || endpoint.length > 1024 || !(allowed ?? (() => true))(endpoint)) throw Error('unsupported push service');
  if (typeof p256dh !== 'string' || Buffer.from(p256dh, 'base64url').length !== 65 || typeof auth !== 'string' || Buffer.from(auth, 'base64url').length !== 16) throw Error('invalid subscription keys');
  const n = state(w), id = hashId(endpoint);
  // One device, one account: a browser re-subscribing under another character stops receiving the old one's notices.
  for (const [other, list] of Object.entries(n.subs)) if (other !== accountId) n.subs[other] = list.filter(s => s.id !== id);
  const list = (n.subs[accountId] ??= []).filter(s => s.id !== id);
  list.push({id, endpoint, keys: {p256dh, auth}, created: now});
  n.subs[accountId] = list.slice(-SUBS_PER_ACCOUNT);
  n.prefs[accountId] = {...prefsOf(w, accountId), push: true};
  return {id};
}
export function unsubscribe(w, accountId, id) {
  const n = state(w), list = n.subs[accountId] ?? [];
  n.subs[accountId] = list.filter(s => s.id !== id && s.endpoint !== id);
  if (!n.subs[accountId].length) n.prefs[accountId] = {...prefsOf(w, accountId), push: false};
  return {removed: list.length - n.subs[accountId].length};
}

// ---- what the settings card shows (never endpoints, keys or click tokens) ----
export function notifyView(w, accountId, {vapidPublicKey = null} = {}) {
  const host = e => { try { return new URL(e).hostname.split('.').slice(-2).join('.'); } catch { return 'unknown'; } };
  return {prefs: prefsOf(w, accountId), prefsSaved: !!state(w).prefs[accountId], minor: isMinor(w, accountId), vapidPublicKey: isMinor(w, accountId) ? null : vapidPublicKey,
    categories: CATEGORIES, severities: SEVERITIES,
    channels: {push: !isMinor(w, accountId), email: emailTransport().enabled && verifiedAdult(w, accountId) ? 'available' : 'pending approval', sms: 'pending approval'},
    devices: (state(w).subs[accountId] ?? []).map(s => ({id: s.id, service: host(s.endpoint), created: s.created})),
    history: (state(w).records[accountId] ?? []).slice(-30).reverse().map(r => ({id: r.id, title: r.title, severity: r.severity, category: r.category, createdAt: r.createdAt,
      respondBy: r.respondBy, seenAt: r.seenAt, clickedAt: r.clickedAt, acknowledgedAt: r.acknowledgedAt,
      deliveries: r.deliveries.map(d => ({channel: d.channel, status: d.status, attempts: d.attempts ?? 0, sentAt: d.sentAt ?? null, reason: d.reason ?? d.error ?? null, heldForQuietHours: !!d.heldForQuietHours}))}))};
}

export function sendTest(w, accountId, now = Date.now()) {
  const res = notify(w, accountId, {kind: 'notify.test', dedupeKey: 'notify.test', dedupeWindowMs: 60e3}, now);
  if (res.duplicate) throw Error('A test notification was sent less than a minute ago');
  return res;
}

// ---- the push payload: generic text, an in-game link, and the click token ----
export function pushPayload(r, {digestCount} = {}) {
  const t = r.test ? PUSH_TEXT.test : digestCount ? PUSH_TEXT.digest : PUSH_TEXT[r.severity];
  return {title: t.title, body: t.body, url: '/#notices', tag: r.severity === 'critical' ? 'io-urgent' : 'io-notices', nid: r.id, ct: r.clickToken,
    ...(r.severity === 'critical' ? {requireInteraction: true} : {})};
}
const URGENCY = {critical: 'high', important: 'normal', routine: 'low'};

// ---- the dispatcher: one pass over the persistent queue ----
// transports.push(sub, payload, {ttl, urgency, topic}) -> {ok, status, gone, permanent, retryAfter, error}
// After every await the CURRENT world is re-read (a request rollback or backup restore may have replaced it) and the
// delivery is found again by id; if it is gone the result is dropped.
const inflight = new Set();
export async function dispatch(getWorld, {transports = {}, now = () => Date.now(), limit = 50} = {}) {
  let w = getWorld(), t = now(), changed = false;
  const work = [];
  for (const [accountId, list] of Object.entries(state(w).records)) {
    prune(list, t);
    for (const r of list) for (const d of r.deliveries) {
      if (d.status !== 'queued' || d.channel === 'digest' || inflight.has(d.id) || (d.nextAttemptAt ?? 0) > t) continue;
      if (t > r.expiresAt) { d.status = 'expired'; d.expiredAt = t; changed = true; continue; }
      const p = prefsOf(w, accountId);
      if (d.channel === 'push' && !r.test && inQuietHours(p, t) && !(r.severity === 'critical' && p.criticalBreaksQuiet)) {
        d.nextAttemptAt = quietEndsAt(p, t); d.heldForQuietHours = true; changed = true; continue;
      }
      if (work.length < limit) work.push({accountId, rid: r.id, did: d.id});
    }
  }
  changed = collectDigests(w, t) || changed;
  for (const job of work) {
    const cur = locate(getWorld(), job);
    if (!cur) continue;
    const {r, d} = cur;
    inflight.add(d.id);
    let result;
    try {
      if (d.channel === 'push') {
        const sub = (state(getWorld()).subs[job.accountId] ?? []).find(s => s.id === d.target);
        if (!sub) result = {ok: false, permanent: true, error: 'device unsubscribed'};
        else if (!transports.push) result = {ok: false, error: 'push transport unavailable'};
        else result = await transports.push(sub, pushPayload(r, {digestCount: r.digestCount}), {ttl: Math.max(0, Math.floor((r.expiresAt - t) / 1000)), urgency: URGENCY[r.severity], topic: r.severity === 'critical' ? undefined : 'io-' + r.severity});
      } else if (d.channel === 'email') {
        const mail = transports.email ?? emailTransport();
        result = await mail.send({template: r.kind, accountHash: hashId(job.accountId)});
      } else result = {ok: false, permanent: true, error: 'unknown channel'};
    } catch (e) { result = {ok: false, error: 'transport error'}; }
    finally { inflight.delete(d.id); }
    const after = locate(getWorld(), job), t2 = now();
    if (!after || after.d.status !== 'queued') continue;
    applyResult(getWorld(), job.accountId, after.d, result, t2);
    changed = true;
  }
  return {changed, attempted: work.length};
}
function locate(w, {accountId, rid, did}) {
  const r = (state(w).records[accountId] ?? []).find(x => x.id === rid), d = r?.deliveries.find(x => x.id === did);
  return r && d ? {r, d} : null;
}
function applyResult(w, accountId, d, res, t) {
  d.attempts = (d.attempts ?? 0) + 1; d.lastAttemptAt = t; d.httpStatus = res.status ?? null;
  if (res.ok) { d.status = 'sent'; d.sentAt = t; d.error = null; d.note = 'accepted by the push service (not proof of receipt)'; return; }
  d.error = String(res.error ?? 'failed').slice(0, 80);
  if (res.gone && d.target) { const n = state(w); n.subs[accountId] = (n.subs[accountId] ?? []).filter(s => s.id !== d.target); }
  if (res.gone || res.permanent) { d.status = 'failed'; d.failedAt = t; return; }
  if (d.attempts >= MAX_ATTEMPTS) { d.status = 'failed'; d.failedAt = t; d.error = 'retries exhausted: ' + d.error; return; }
  d.nextAttemptAt = t + backoff(d.attempts, res.retryAfter);
}

// Digests: once an account's digest time comes (outside quiet hours), every waiting digest item becomes one
// summary record whose push deliveries go through the normal queue. Items say "sent" (to the digest) and name it.
function collectDigests(w, t) {
  let changed = false;
  const n = state(w);
  for (const [accountId, list] of Object.entries(n.records)) {
    const waiting = list.filter(r => r.deliveries.some(d => d.channel === 'digest' && d.status === 'queued'));
    if (!waiting.length) continue;
    const p = prefsOf(w, accountId);
    const due = (n.digest[accountId] ??= {nextAt: nextDigestAt(p, t)});
    if (t < due.nextAt) continue;
    if (inQuietHours(p, t)) { due.nextAt = quietEndsAt(p, t); changed = true; continue; }
    due.nextAt = nextDigestAt(p, t + 60e3);
    const subs = n.subs[accountId] ?? [];
    const digestId = newId(w);
    const severity = waiting.some(r => r.severity === 'important') ? 'important' : 'routine';
    const d = {id: digestId, accountId, kind: 'digest', category: 'system', severity, title: 'Digest', text: waiting.length + ' notices', link: '/#notices', day: w.day ?? null,
      createdAt: t, respondBy: null, expiresAt: t + TTL.routine, dedupeKey: digestId, clickToken: randomBytes(16).toString('hex'), seenAt: null, clickedAt: null,
      acknowledgedAt: t, digestCount: waiting.length, items: waiting.map(r => r.id), deliveries: []};
    // The digest is a carrier, not a notice: it is "acknowledged" at birth so it never shows in game.
    for (const s of subs) d.deliveries.push({id: digestId + ':push:' + s.id, channel: 'push', status: p.push ? 'queued' : 'suppressed', attempts: 0, target: s.id, nextAttemptAt: t, reason: p.push ? undefined : 'push is off'});
    for (const r of waiting) for (const x of r.deliveries) if (x.channel === 'digest' && x.status === 'queued') {
      if (subs.length && p.push) { x.status = 'sent'; x.sentAt = t; x.digest = digestId; x.note = 'included in a digest'; }
      else { x.status = 'expired'; x.expiredAt = t; x.reason = 'no device subscribed at digest time'; }
    }
    if (d.deliveries.length) list.push(d);
    changed = true;
  }
  return changed;
}

// ---- critical-event scanner: derives player-facing critical events from world state ----
// Condition-based and deduplicated: each condition has a stable key (siege region + attacker, captivity day, claim
// id, ...) so it notifies once per occurrence. Run after every world tick and periodically.
export function scanCritical(w, now = Date.now()) {
  const byActor = {};
  for (const [aid, a] of Object.entries(w.accounts ?? {})) if (a.actorId && !a.suspended) byActor[a.actorId] = aid;
  const out = [];
  const fire = (actorId, kind, key, window = 7 * DAY) => { const aid = byActor[actorId]; if (!aid || w.actors?.[actorId]?.alive === false) return; const r = notify(w, aid, {kind, dedupeKey: key, dedupeWindowMs: window}, now); if (r.id && !r.duplicate) out.push({accountId: aid, kind, id: r.id}); };
  // Captivity
  for (const [id, c] of Object.entries(w.warLedger?.captives ?? {})) fire(id, 'captivity', 'captivity:' + id + ':' + (c?.day ?? ''), 30 * DAY);
  // Sieges of a player's holdings
  for (const [region, s] of Object.entries(w.sieges ?? {})) { const owner = w.regions?.[region]?.owner; if (owner && s?.id !== owner) fire(owner, 'siege.incoming', 'siege:' + region + ':' + s?.id); }
  // Threats to holdings: a rising against the player's rule, or an army at war marching on their land
  for (const c of Object.values(w.rebellions?.coalitions ?? {})) if (c?.status === 'active' && c.lord) fire(c.lord, 'holding.threat', 'rising:' + c.id);
  const regionOf = dest => w.regions?.[dest] ? dest : w.geography?.places?.[dest]?.region;
  for (const [mover, t] of Object.entries(w.travel ?? {})) {
    const region = regionOf(t?.destination), owner = w.regions?.[region]?.owner, m = w.actors?.[mover];
    if (!owner || owner === mover || !m || !(m.soldiers > 0)) continue;
    const from = m.regionId, at = from && region ? [from, region].sort().join(':') : null;
    if (at && w.treaties?.[at] === 'war') fire(owner, 'holding.threat', 'march:' + mover + ':' + (t.departed ?? t.due ?? '') + ':' + region);
  }
  // Succession crisis: an active rival claim against the player's seat
  for (const [cid, c] of Object.entries(w.succession?.claims ?? {})) if (c?.status === 'active' && c.incumbent && w.regions?.[c.region]?.owner === c.incumbent) fire(c.incumbent, 'succession.crisis', 'claim:' + cid);
  // Serious financial distress: debt (negative gold) or rent arrears of two weeks or more
  for (const actorId of Object.keys(byActor)) { const a = w.actors?.[actorId]; if (a && (a.gold ?? 0) < 0) fire(actorId, 'finance.distress', 'finance:debt:' + actorId, DAY); }
  for (const l of Object.values(w.economy?.leases ?? {})) if (l?.status === 'active' && l.tenant && (l.arrears ?? 0) >= 2 * (l.rent ?? 0) && l.arrears > 0) fire(l.tenant, 'finance.distress', 'finance:arrears:' + l.id, DAY);
  // Letters delivered today to a player (routine: digest by default)
  for (const l of Object.values(w.society?.correspondence?.letters ?? {})) if (l?.status === 'delivered' && !l.read && l.delivered >= (w.day ?? 0) - 1 && byActor[l.to]) fire(l.to, 'correspondence.letter', 'letter:' + l.id, 30 * DAY);
  return out;
}
