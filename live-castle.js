// Where players are standing inside a walkable castle, second by second. Held in memory only: never saved, never part of the world, and
// it decides nothing (no items, no fights, no doors). Each exchange sends your own position and returns the others' in the same castle.
import {createHash} from 'node:crypto';
const HALL = {x: 30, z0: -30, z1: 30};
// The two walkable scenes have different ground plans, so a position means something only within its own scene.
const SCENES = {basic: {exterior: {x: 22.5, z0: -15.5, z1: 36.5}, tavern: {x: 22.5, z0: -5.7, z1: 6.7}}, showcase: {exterior: {x: 140, z0: -140, z1: 140}, hall: HALL, armory: HALL, stables: HALL}};
export const TOP_SPEED = 11.5, STALE_MS = 6000, MAX_ROOM = 12;
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const revOf = look => createHash('sha256').update(JSON.stringify(look)).digest('hex').slice(0, 12);
const r2 = v => Math.round(v * 100) / 100;

export function readPosition(b) {
  const plan = Object.hasOwn(SCENES, b?.scene ?? '') ? SCENES[b.scene] : null, zone = plan && Object.hasOwn(plan, b.zone ?? '') ? plan[b.zone] : null, out = plan?.exterior, h = b?.horse;
  if (!zone || !num(b.x, -zone.x, zone.x) || !num(b.z, zone.z0, zone.z1) || !num(b.yaw, -7, 7) || typeof b.mounted !== 'boolean') return null;
  if (!Array.isArray(h) || h.length !== 3 || !num(h[0], -out.x - 4, out.x + 4) || !num(h[1], out.z0, out.z1) || !num(h[2], -7, 7)) return null;
  if (b.mounted && b.zone !== 'exterior') return null;
  return {scene: b.scene, zone: b.zone, x: r2(b.x), z: r2(b.z), yaw: r2(b.yaw), mounted: b.mounted, horse: h.map(r2)};
}

export function createLiveCastle({now = () => Date.now()} = {}) {
  const rooms = new Map();
  const roomOf = place => rooms.get(place) ?? rooms.set(place, new Map()).get(place);
  function leave(id, except = null) { for (const [place, room] of rooms) if (place !== except) { room.delete(id); if (!room.size) rooms.delete(place); } }
  // still(id): may that player still be here? Asked every time, so someone who left or lost access disappears at once.
  // hidden(id): these two have blocked each other, so neither is shown to the other.
  function exchange({place: town, id, name, body, still, hidden = () => false, look = () => null}) {
    if (body?.leave === true) { leave(id); return {others: []}; }
    const p = readPosition(body); if (!p) throw Error('Invalid position');
    const place = town + '|' + p.scene; leave(id, place); const room = roomOf(place), t = now();
    for (const [k, v] of room) if (k !== id && (t - v.at > STALE_MS || !still(k))) room.delete(k);
    let me = room.get(id), refused = false;
    if (me && t - me.at > STALE_MS) me = null;
    if (!me) {
      if (room.size >= MAX_ROOM) return {full: true, others: []};
      const used = new Set([...room.values()].map(v => v.slot)); let slot = 0; while (used.has(slot)) slot++;
      me = {slot, p, at: t, reach: 6};
    } else {
      // Nobody runs faster than a horse: distance is paid for by the time that has passed. Doors change the zone, not the pace.
      const reach = Math.min(8, me.reach + TOP_SPEED * 1.15 * (t - me.at) / 1000), far = p.zone === me.p.zone ? Math.hypot(p.x - me.p.x, p.z - me.p.z) : 0;
      if (far > reach) { refused = true; me = {...me, at: t, reach}; } else me = {...me, p, at: t, reach: reach - far};
    }
    me.name = name; if (!me.look || t - me.lookAt > 1000) { me.look = look(); me.lookAt = t; me.rev = revOf(me.look); } room.set(id, me);
    const known = Array.isArray(body.looks) ? body.looks.slice(0, 24) : []; // what they wear is sent once, and again only when it changes
    const others = [...room].filter(([k]) => k !== id && !hidden(k)).map(([k, v]) => ({id: k, name: v.name, slot: v.slot, age: t - v.at, ...v.p, rev: v.rev, ...(known.includes(v.rev) ? {} : {look: v.look})}));
    return {slot: me.slot, mine: me.rev, ...(refused ? {back: me.p} : {}), others};
  }
  return {exchange, leave, size: (place, scene = 'basic') => rooms.get(place + '|' + scene)?.size ?? 0};
}
