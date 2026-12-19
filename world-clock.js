// World clock: one game day per real hour, scheduled from the persisted world rather than from process
// uptime. The previous clock was a setInterval started at boot, so every restart or deploy postponed the
// next day by a full hour (and nothing ran at all unless RUN_CLOCK=yes was set).
//
// Rules:
// - The next tick time lives in the world (w.clock.nextTickAt) and survives restarts and deploys.
// - At most ONE day is advanced per check: after downtime the world resumes, it never fast-forwards.
// - On schedule, the next tick keeps its cadence (no drift); after a long gap it restarts from now.
// - Re-entrancy is refused, and a save that conflicts (another instance wrote the same store) rolls back.

export const DAY_MS = 3600000;
export const CHECK_MS = 60000;

// Only the authoritative world advances time. Decided in this order, and always reported with its reason:
//  1. RUN_CLOCK=yes / RUN_CLOCK=no on the service (explicit configuration always wins);
//  2. WORLD_CLOCK_SERVICE_ID equal to this Railway service's id (stable: survives domain changes);
//  3. the world itself names this service as its clock (w.clock.authority, recorded on every tick), so a
//     world that has ticked here keeps ticking here even if its public address changes;
//  4. Railway production serving the private alpha's public domain (the original rule);
//  5. Railway production whose world store lives on the service's persistent volume: the service holding the
//     saved world advances it. Services without that volume (previews, the secondary service, staging) never
//     qualify, and a lease beside the world stops two processes ticking it.
export const AUTHORITATIVE_DOMAIN = 'iron-oath-broken-crown-production-3ae5b9d1.up.railway.app';
export function clockAuthority(env = process.env, {worldPath = null, claimed = null} = {}) {
  if (env.RUN_CLOCK === 'yes') return {enabled: true, reason: 'RUN_CLOCK=yes'};
  if (env.RUN_CLOCK === 'no') return {enabled: false, reason: 'RUN_CLOCK=no'};
  const envName = env.RAILWAY_ENVIRONMENT_NAME ?? env.RAILWAY_ENVIRONMENT, service = env.RAILWAY_SERVICE_ID;
  if (env.WORLD_CLOCK_SERVICE_ID && service) return env.WORLD_CLOCK_SERVICE_ID === service ? {enabled: true, reason: 'WORLD_CLOCK_SERVICE_ID matches this service'} : {enabled: false, reason: 'WORLD_CLOCK_SERVICE_ID names another service'};
  if (!envName) return {enabled: false, reason: 'not hosted (no Railway environment); set RUN_CLOCK=yes to run a local clock'};
  if (envName !== 'production') return {enabled: false, reason: 'Railway environment ' + envName + ' is not production'};
  if (claimed && service) return claimed === service ? {enabled: true, reason: 'the world names this service as its clock'} : {enabled: false, reason: 'the world names another service as its clock'};
  const domain = env.WORLD_CLOCK_AUTHORITY_DOMAIN || AUTHORITATIVE_DOMAIN, own = [env.RAILWAY_PUBLIC_DOMAIN, env.RAILWAY_STATIC_URL].filter(Boolean).map(d => d.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  if (own.includes(domain)) return {enabled: true, reason: 'serves the alpha domain ' + domain};
  const vol = env.RAILWAY_VOLUME_MOUNT_PATH?.replace(/\/$/, '');
  if (vol && worldPath && (worldPath === vol || worldPath.startsWith(vol + '/'))) return {enabled: true, reason: 'holds the persisted world on its volume ' + vol};
  return {enabled: false, reason: 'production service without the alpha domain (' + (own.join(', ') || 'no public domain') + ') or the world volume'};
}
export function clockEnabled(env = process.env, opts) { return clockAuthority(env, opts).enabled; }

// What the clock last did, for /world-clock and operator diagnostics (process memory, so it survives rollbacks).
export const clockStatus = {enabled: false, reason: null, bootAt: new Date().toISOString(), checks: 0, lastCheckAt: null, lastResult: null, lastTickAt: null, lastError: null, lastErrorAt: null, failures: 0, consecutiveFailures: 0};

// Cross-process exclusion: a lease file beside the world. Acquired with an exclusive create of a short-lived
// mutex, so two processes sharing a volume can never both hold it; a crashed holder's lease expires.
export function fileLease(path, {fs, holder, ttl = 10 * 60000, now = Date.now}) {
  const lock = path + '.mutex';
  return {
    acquire() {
      let fd;
      try { fd = fs.openSync(lock, 'wx'); } catch {
        try { if (now() - fs.statSync(lock).mtimeMs > 30000) fs.unlinkSync(lock); } catch {} // stale mutex from a crash
        return false;
      }
      try {
        let cur = null; try { cur = JSON.parse(fs.readFileSync(path, 'utf8')); } catch {}
        if (cur && cur.holder !== holder && cur.expires > now()) return false;
        fs.writeFileSync(path, JSON.stringify({holder, expires: now() + ttl}), {mode: 0o600});
        return true;
      } finally { fs.closeSync(fd); try { fs.unlinkSync(lock); } catch {} }
    },
    release() { try { const cur = JSON.parse(fs.readFileSync(path, 'utf8')); if (cur.holder === holder) fs.writeFileSync(path, JSON.stringify({holder, expires: 0}), {mode: 0o600}); } catch {} },
  };
}

export function clockState(w, now = Date.now()) {
  const c = w.clock ??= {};
  if (!Number.isFinite(c.nextTickAt)) c.nextTickAt = now; // first run after this repair: the overdue day runs once
  return c;
}

export function nextAfter(c, now, period = DAY_MS) {
  return now - c.nextTickAt < period ? c.nextTickAt + period : now + period;
}

// Advance the world by one day if it is due. Returns true when a day passed.
// lease: optional cross-process lease ({acquire()}); persistedNext: optional reader of the schedule as saved
// by any process (a day already taken elsewhere is never taken twice).
export function clockCheck({getWorld, setWorld, tick, save, now = Date.now, period = DAY_MS, log = () => {}, lease, persistedNext, authority = null, status = clockStatus}) {
  const w = getWorld(), t = now(), c = clockState(w, t);
  status.checks++; status.lastCheckAt = new Date(t).toISOString();
  if (c.running) delete c.running; // a flag saved by an interrupted tick must never freeze the world (one process per world: see the lease)
  if (t < c.nextTickAt) { status.lastResult = 'not due'; return false; }
  if (lease && !lease.acquire()) { status.lastResult = 'lease held by another process'; return false; }
  const saved = persistedNext?.();
  if (Number.isFinite(saved) && saved > c.nextTickAt) { log('another process already advanced the world; not ticking'); c.nextTickAt = saved; status.lastResult = 'already advanced elsewhere'; lease?.release?.(); return false; }
  const before = structuredClone(w);
  c.running = true;
  try {
    tick(w);
    c.lastTickAt = t; c.nextTickAt = nextAfter(c, t, period); c.ticks = (c.ticks ?? 0) + 1;
    if (authority) c.authority = authority;
    delete c.running;
    save(w);
    status.lastResult = 'ticked to day ' + w.day; status.lastTickAt = new Date(t).toISOString(); status.consecutiveFailures = 0;
    log('world day ' + w.day + ' (next at ' + new Date(c.nextTickAt).toISOString() + ')');
    return true;
  } catch (e) {
    setWorld(before); delete before.clock?.running;
    status.lastResult = 'tick failed'; status.lastError = String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ').slice(0, 400); status.lastErrorAt = new Date(t).toISOString(); status.failures++; status.consecutiveFailures++;
    log('world tick failed: ' + (e?.stack ?? e));
    return false;
  } finally { delete w.clock?.running; lease?.release?.(); }
}

export function startClock(opts) {
  const run = () => { try { clockCheck(opts); } catch (e) { opts.log?.('clock check failed: ' + e.message); } };
  const timer = setInterval(run, opts.checkMs ?? CHECK_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}

// When the next day (and a given later day) will arrive in real time, for player-facing estimates.
export function realTimeOfDay(w, day, period = DAY_MS) {
  const c = w.clock;
  if (!c || !Number.isFinite(c.nextTickAt) || day <= w.day) return null;
  return new Date(c.nextTickAt + (day - w.day - 1) * period).toISOString();
}
