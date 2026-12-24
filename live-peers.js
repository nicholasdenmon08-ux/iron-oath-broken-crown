// The other players in a walkable castle, for any scene that can draw them. This module sends your position, hears theirs, and works out
// where each should be drawn this frame: a moment late, between two known positions, so they glide instead of jumping.
// The scene supplies: me() -> {scene, zone, x, z, yaw, mounted, horse: [x, z, yaw]}, and
// join(id, name, look) -> {update(pose), dress?(look), remove()} (or a promise of it). look: {figure, worn, heraldry} (appearance.js publicLook).
const DELAY = 220, FAST = 110, IDLE = 500;
export const turnTo = (from, to, k) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + d * k; };

export function poseAt(seen, at) { // seen: positions in time order; earlier ones that are no longer needed are dropped
  while (seen.length > 2 && seen[1].t <= at) seen.shift();
  const a = seen[0], b = seen[1] ?? a, gap = Math.max(1, b.t - a.t), far = Math.hypot(b.x - a.x, b.z - a.z), jump = a.zone !== b.zone || far > 6 || a.mounted !== b.mounted;
  const k = b === a || jump ? 1 : Math.max(0, Math.min(1, (at - a.t) / gap)), mix = (p, q) => p + (q - p) * k, x = mix(a.x, b.x), z = mix(a.z, b.z), yaw = turnTo(a.yaw, b.yaw, k);
  const pace = b === a || jump || at > b.t + 250 ? 0 : far / Math.max(0.05, gap / 1000);
  return {zone: b.zone, x, z, yaw, mounted: b.mounted, pace, horse: b.mounted ? [x, z, yaw] : b.horse};
}

export function startLive({send, me, join, onSlot = null, onBack = null, onMine = null, onNote = null, now = () => performance.now(), wait = setTimeout, unwait = clearTimeout}) {
  const peers = new Map(), looks = new Map(); let alive = true, timer = null, slot = null, mineRev = null, failures = 0, last = '', movedAt = 0, note = '';
  const say = text => { if (text !== note) { note = text; onNote?.(text); } };
  const drop = id => { const p = peers.get(id); if (!p) return; peers.delete(id); p.body?.remove(); };
  async function meet(o) {
    const p = {name: o.name, seen: [], body: null, pose: null, rev: o.rev, look: looks.get(o.rev) ?? null}; peers.set(o.id, p); let body = null;
    try { body = await join(o.id, o.name, p.look); } catch { if (peers.get(o.id) === p) peers.delete(o.id); return; }
    if (!alive || peers.get(o.id) !== p) body?.remove(); else { p.body = body; if (p.rev !== o.rev) body?.dress?.(p.look); }
  }
  function hear(r) {
    if (slot === null && Number.isInteger(r.slot)) { slot = r.slot; if (slot) onSlot?.(slot); } else if (r.back) onBack?.(r.back);
    if (r.mine && r.mine !== mineRev) { mineRev = r.mine; onMine?.(); } // your own arms or gear changed: the scene re-dresses your figure too
    const t = now(), here = new Set();
    for (const {look, ...o} of r.others ?? []) { if (look) looks.set(o.rev, look); here.add(o.id); if (!peers.has(o.id)) meet(o); const p = peers.get(o.id); if (p.rev !== o.rev && looks.has(o.rev)) { p.rev = o.rev; p.look = looks.get(o.rev); p.body?.dress?.(p.look); } p.seen.push({...o, t: t - Math.min(500, o.age)}); if (p.seen.length > 12) p.seen.shift(); }
    for (const id of [...peers.keys()]) if (!here.has(id)) drop(id);
    say(r.full ? 'The castle is crowded: others are not shown.' : peers.size ? 'Here with you: ' + [...peers.values()].map(p => p.name).join(', ') : '');
  }
  async function beat() {
    if (!alive) return; const mine = me(), key = JSON.stringify(mine); if (key !== last) { last = key; movedAt = now(); }
    try { const r = await send({...mine, looks: [...peers.values()].map(p => p.rev).filter(Boolean)}); if (!alive) return; hear(r); failures = 0; }
    catch { if (++failures === 3) { for (const id of [...peers.keys()]) drop(id); say('Other players cannot be shown just now.'); } }
    if (alive) timer = wait(beat, failures ? Math.min(8000, 500 * 2 ** failures) : peers.size || now() - movedAt < 1500 ? FAST : IDLE);
  }
  beat();
  return {
    draw() { const at = now() - DELAY; for (const p of peers.values()) if (p.body && p.seen.length) { p.pose = poseAt(p.seen, at); p.body.update(p.pose); } },
    list: () => [...peers.values()].map(p => ({name: p.name, at: p.pose ? [p.pose.zone, p.pose.x.toFixed(1), p.pose.z.toFixed(1), p.pose.mounted ? 'mounted' : 'foot', p.pose.pace.toFixed(1)].join(' ') : null})),
    stop() { if (!alive) return; alive = false; unwait(timer); for (const id of [...peers.keys()]) drop(id); Promise.resolve(send({leave: true})).catch(() => {}); },
  };
}
