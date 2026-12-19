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

// Only the authoritative world advances time. Explicit RUN_CLOCK wins; otherwise the clock runs only on the
// production service that serves the private alpha's public domain. Being on Railway is not enough: other
// services (staging, the secondary service, previews) never tick unless RUN_CLOCK=yes is set on them.
export const AUTHORITATIVE_DOMAIN = 'iron-oath-broken-crown-production-3ae5b9d1.up.railway.app';
export function clockEnabled(env = process.env) {
  if (env.RUN_CLOCK === 'yes') return true;
  if (env.RUN_CLOCK === 'no') return false;
  const domain = env.WORLD_CLOCK_AUTHORITY_DOMAIN || AUTHORITATIVE_DOMAIN;
  return env.RAILWAY_ENVIRONMENT_NAME === 'production' && env.RAILWAY_PUBLIC_DOMAIN === domain;
}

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
export function clockCheck({getWorld, setWorld, tick, save, now = Date.now, period = DAY_MS, log = () => {}, lease, persistedNext}) {
  const w = getWorld(), t = now(), c = clockState(w, t);
  if (c.running || t < c.nextTickAt) return false;
  if (lease && !lease.acquire()) return false;
  const saved = persistedNext?.();
  if (Number.isFinite(saved) && saved > c.nextTickAt) { log('another process already advanced the world; not ticking'); c.nextTickAt = saved; return false; }
  const before = structuredClone(w);
  c.running = true;
  try {
    tick(w);
    c.lastTickAt = t; c.nextTickAt = nextAfter(c, t, period); c.ticks = (c.ticks ?? 0) + 1;
    delete c.running;
    save(w);
    log('world day ' + w.day + ' (next at ' + new Date(c.nextTickAt).toISOString() + ')');
    return true;
  } catch (e) {
    setWorld(before); delete before.clock?.running;
    log('world tick failed: ' + e.message);
    return false;
  } finally { delete w.clock?.running; }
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
