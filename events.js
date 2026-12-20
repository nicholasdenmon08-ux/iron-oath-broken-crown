// Server-Sent Events (GET /events): a one-way stream of lightweight hints — new notices, world-clock days — so the
// client need not poll. Polling stays as the fallback (docs/notifications.md).
//  - EventSource cannot send an Authorization header, and session tokens never go in URLs (they would reach logs
//    and history). The client first POSTs /events/ticket with its session; the ticket is random, single-use,
//    expires in 30 s, is stored only as a hash, and is bound to that session. A stream closes when the session ends.
//  - Events carry no private text: {id, severity} for notices, {day, nextTickAt} for the clock. The client fetches
//    the details through the normal authenticated routes.
//  - Caps: per account (default 3) and global (default 200). Heartbeat comment every ~25 s.
//  - Streams hold no reference to the world: everything is read through getWorld(), so a rollback or restore that
//    replaces the world object is seen at once. closeAll() ends every stream (server shutdown).
import {randomBytes, createHash} from 'node:crypto';

const sha = s => createHash('sha256').update(String(s)).digest('hex');

export function createEventHub({sessionValid, getWorld = () => null, perAccount = 3, global = 200, heartbeatMs = 25000, ticketTtlMs = 30000, maxTickets = 2000, now = () => Date.now()} = {}) {
  const tickets = new Map(), streams = new Map(); // ticketHash -> {accountId, sessionHash, expires}; accountId -> Set<conn>
  let total = 0, seq = 0, lastDay = null;
  const sweep = () => { const t = now(); for (const [k, v] of tickets) if (v.expires <= t) tickets.delete(k); };

  function issueTicket(accountId, sessionToken) {
    sweep();
    if (tickets.size >= maxTickets) throw Error('Too many pending stream tickets; try again shortly');
    const ticket = randomBytes(32).toString('hex');
    tickets.set(sha(ticket), {accountId, sessionHash: sha(sessionToken), expires: now() + ticketTtlMs});
    return {ticket, expiresIn: Math.floor(ticketTtlMs / 1000)};
  }
  // Single use: the ticket is deleted whether or not it is still valid.
  function redeem(ticket) {
    if (typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) return null;
    const k = sha(ticket), t = tickets.get(k);
    tickets.delete(k);
    if (!t || t.expires <= now()) return null;
    if (!sessionValid(t.sessionHash, t.accountId)) return null;
    return t;
  }
  function write(c, text) { try { c.res.write(text); } catch { close(c); } }
  function close(c) {
    if (c.closed) return; c.closed = true; clearInterval(c.hb);
    const set = streams.get(c.accountId); set?.delete(c); if (set && !set.size) streams.delete(c.accountId);
    total--;
    try { c.res.end(); } catch {}
  }
  // Handles GET /events?ticket=... completely (status, headers, stream). Returns true when it took the request.
  function open(req, res) {
    const u = new URL(req.url, 'http://x');
    const grant = redeem(u.searchParams.get('ticket'));
    const deny = (status, error) => { res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}); res.end(JSON.stringify({error})); return true; };
    if (!grant) return deny(401, 'sign in required');
    const mine = streams.get(grant.accountId);
    if (total >= global) return deny(503, 'live updates are busy; polling instead');
    if (mine && mine.size >= perAccount) return deny(429, 'too many live connections for this account');
    res.writeHead(200, {'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no'});
    req.socket?.setKeepAlive?.(true); req.socket?.setTimeout?.(0);
    const c = {accountId: grant.accountId, sessionHash: grant.sessionHash, res, closed: false};
    (mine ?? streams.set(grant.accountId, new Set()).get(grant.accountId)).add(c); total++;
    write(c, 'retry: 5000\n\n');
    const w = getWorld();
    emit(c, 'hello', {day: w?.day ?? null, nextTickAt: w?.clock?.nextTickAt ?? null});
    // Heartbeat; also ends the stream as soon as the session is signed out or expires.
    c.hb = setInterval(() => { if (!sessionValid(c.sessionHash, c.accountId)) { emit(c, 'signedout', {}); return close(c); } write(c, ': hb\n\n'); }, heartbeatMs);
    c.hb.unref?.();
    req.on('close', () => close(c)); res.on('error', () => close(c));
    return true;
  }
  function emit(c, event, data) { write(c, 'id: ' + (++seq) + '\nevent: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); }
  function send(accountId, event, data) { for (const c of [...(streams.get(accountId) ?? [])]) emit(c, event, data); }
  function broadcast(event, data) { for (const set of [...streams.values()]) for (const c of [...set]) emit(c, event, data); }
  // World-clock days, read through getWorld() (so ticks, restores and rollbacks are all seen).
  function watchClock(intervalMs = 5000) {
    const t = setInterval(() => { const w = getWorld(); if (!w) return; if (lastDay !== null && w.day !== lastDay) broadcast('clock', {day: w.day, nextTickAt: w.clock?.nextTickAt ?? null}); lastDay = w.day; }, intervalMs);
    t.unref?.(); return () => clearInterval(t);
  }
  function closeAll() { for (const set of [...streams.values()]) for (const c of [...set]) { emit(c, 'shutdown', {}); close(c); } }
  const stats = () => ({streams: total, accounts: streams.size, tickets: tickets.size});
  return {issueTicket, redeem, open, send, broadcast, watchClock, closeAll, stats};
}
