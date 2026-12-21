// Physically grounded roads and waterways for the strategic atlas.
//
// Waterways keep the canonical river courses from atlas-terrain.js (buildRivers) and add what a cartographer
// would draw: width that grows downstream and with every tributary, meanders that widen on flat lowland,
// deltas where large rivers meet the sea, lakes where a river ends in a basin, and floodplains.
//
// Roads are routed over the same elevation field with a least-cost search: steep slopes and high passes are
// expensive, open sea is impassable, rivers are crossed where the route chooses to bridge or ford them, and
// later roads reuse earlier ones so the network forms trunks instead of a spider web. Road class follows the
// settlements it joins (highways between cities and across kingdoms, roads to towns, castles and shrines,
// tracks to villages, trails in the mountains); surface material follows climate, class and altitude.
//
// Everything is deterministic from canonical coordinates. Settlement ids, positions and ownership are only
// read, never changed. The edge list doubles as a transport graph (length, class, crossings) for gameplay.
import {elevation, buildRivers, atlasCoordinate} from './atlas-terrain.js';

export const NETWORK_VERSION = 1;
const W = 300, H = 200, N = (W + 1) * (H + 1);
const idx = (x, y) => y * (W + 1) + x;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const kingdomAt = (x, y) => clamp(Math.floor(y / 100), 0, 1) * 3 + clamp(Math.floor(x / 100), 0, 2);
export const CLIMATE = ['arid', 'temperate', 'cold', 'forest', 'fen', 'maritime']; // Yamamah, Ashford, Northreach, Valewood, Dunmere, Westmark

let ELEV = null;
function elevGrid() {
  if (ELEV) return ELEV;
  ELEV = new Float32Array(N);
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) ELEV[idx(x, y)] = elevation(x, y);
  return ELEV;
}
function hash(a, b) { let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + 19373; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }

// ---- geometry helpers -------------------------------------------------------------------------
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  return out;
}
function chaikin(pts, rounds = 2) {
  let p = pts;
  for (let r = 0; r < rounds && p.length > 2; r++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) { const [ax, ay] = p[i], [bx, by] = p[i + 1]; q.push([ax * .75 + bx * .25, ay * .75 + by * .25], [ax * .25 + bx * .75, ay * .25 + by * .75]); }
    q.push(p.at(-1)); p = q;
  }
  return p;
}
function simplify(pts, tol = .18) { // drop nearly collinear points (keeps ends)
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = out.at(-1), [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const d = Math.abs((cx - ax) * (ay - by) - (ax - bx) * (cy - ay)) / (Math.hypot(cx - ax, cy - ay) || 1);
    if (d > tol) out.push(pts[i]);
  }
  out.push(pts.at(-1));
  return out;
}
const lengthOf = pts => pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
const toAtlas = pts => pts.map(([x, y]) => atlasCoordinate(x, y).map(v => Math.round(v * 1e4) / 1e4));

// ---- waterways --------------------------------------------------------------------------------
// Meander: perpendicular sinuous offset, larger on flat lowland, fading to zero at both ends and at junctions.
function meander(pts, seed, scale = 1) {
  const p = densify(pts, .6), total = lengthOf(p); let s = 0;
  const out = p.map(([x, y], i) => {
    if (i) s += Math.hypot(x - p[i - 1][0], y - p[i - 1][1]);
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const flat = clamp(1 - elevation(x, y) / 1100, .15, 1), fade = Math.min(1, s / 3, (total - s) / 3);
    const wave = Math.sin(s * 1.15 + seed) * .62 + Math.sin(s * .43 + seed * 2.3) * .55;
    const off = wave * flat * fade * scale;
    const nx = x - dy / len * off, ny = y + dx / len * off;
    return elevation(nx, ny) > 0 || elevation(x, y) === 0 ? [nx, ny] : [x, y]; // never meander out into the sea
  });
  return chaikin(out, 2);
}
function nearestOn(pts, q) { let best = 0, d = Infinity; pts.forEach((p, i) => { const e = Math.hypot(p[0] - q[0], p[1] - q[1]); if (e < d) { d = e; best = i; } }); return best; }

export function buildWaterways({settlements = []} = {}) {
  const raw = buildRivers().features;
  const trunks = raw.filter(f => f.properties.kind === 'river').map(f => f.geometry.coordinates);
  const tribs = raw.filter(f => f.properties.kind === 'tributary').map(f => f.geometry.coordinates);
  const rivers = [], lakes = [], deltas = [], mask = new Float32Array(N), crossings = [];
  const mark = (x, y, w) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = Math.round(x) + dx, v = Math.round(y) + dy; if (u < 0 || v < 0 || u > W || v > H) continue; if (dx && dy) continue; const k = idx(u, v); mask[k] = Math.max(mask[k], dx || dy ? w * .5 : w); } };
  const near = (x, y, r) => settlements.some(s => Math.hypot(s.x - x, s.y - y) < r);
  const processed = [];
  trunks.forEach((t, ri) => {
    const m = meander(t, ri * 1.7 + .3, 1);
    // tributaries joining this trunk, by position along it
    const joins = tribs.map(b => ({b, at: nearestOn(t, b.at(-1)), d: Math.hypot(t[nearestOn(t, b.at(-1))][0] - b.at(-1)[0], t[nearestOn(t, b.at(-1))][1] - b.at(-1)[1])})).filter(j => j.d < 1.5);
    processed.push({t, m, joins, ri});
  });
  for (const {t, m, joins, ri} of processed) {
    // discharge: base flow grows with distance travelled; each tributary adds to it below its junction
    const total = lengthOf(m); let s = 0;
    const width = m.map((p, i) => {
      if (i) s += Math.hypot(p[0] - m[i - 1][0], p[1] - m[i - 1][1]);
      const along = s / total, joined = joins.filter(j => j.at / (t.length - 1) <= along).length;
      return clamp(.7 + 2.3 * Math.sqrt(along) + joined * .32, .7, 4.6);
    });
    for (let i = 0; i < m.length - 1; i += 6) {
      const seg = m.slice(i, Math.min(m.length, i + 7)), w = width[Math.min(m.length - 1, i + 3)];
      rivers.push({kind: 'river', w: Math.round(w * 100) / 100, navigable: w >= 2.6, order: w >= 3 ? 3 : w >= 1.8 ? 2 : 1, pts: seg});
      for (const p of seg) mark(p[0], p[1], w);
    }
    const end = m.at(-1), endW = width.at(-1);
    if (elevation(...t.at(-1)) === 0 || elevation(end[0], end[1]) === 0) {
      // delta: distributaries fan out over the last stretch where the river reaches the sea
      if (endW >= 2.4) {
        const k = Math.max(0, m.length - 22), root = m[k], dir = [end[0] - root[0], end[1] - root[1]], len = Math.hypot(...dir) || 1;
        for (const side of [-1, 1]) {
          const tip = [end[0] + (-dir[1] / len) * side * 2.6 + dir[0] / len * 1.2, end[1] + (dir[0] / len) * side * 2.6 + dir[1] / len * 1.2];
          const mid = [(root[0] + tip[0]) / 2 + (-dir[1] / len) * side * .8, (root[1] + tip[1]) / 2 + (dir[0] / len) * side * .8];
          const arm = chaikin([root, mid, tip], 2);
          deltas.push({kind: 'delta', w: Math.round(endW * .45 * 100) / 100, navigable: false, order: 1, pts: arm});
        }
        lakes.push({kind: 'deltaMarsh', ring: blob(end[0] + dir[0] / len * -1.5, end[1] + dir[1] / len * -1.5, 3.2, 2.2, ri, Math.atan2(dir[1], dir[0]))});
      }
    } else {
      // the river ends in a basin with no lower outlet: a lake, kept clear of settlements
      let r = 1.4 + endW * .9; while (r > 1 && near(end[0], end[1], r + .6)) r -= .3;
      lakes.push({kind: 'lake', ring: blob(end[0], end[1], r, r * .72, ri + 40, hash(ri, 9) * Math.PI)});
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (Math.hypot(dx, dy) <= r) { const u = Math.round(end[0]) + dx, v = Math.round(end[1]) + dy; if (u >= 0 && v >= 0 && u <= W && v <= H) mask[idx(u, v)] = 99; }
    }
  }
  tribs.forEach((b, i) => {
    const host = processed.find(p => p.joins.some(j => j.b === b));
    const m = meander(b, i * 2.9 + 1.1, .45);
    if (host) m[m.length - 1] = host.m[nearestOn(host.m, b.at(-1))]; // meet the meandered trunk exactly
    const w = .55 + .25 * hash(i, 3);
    rivers.push({kind: 'tributary', w: Math.round(w * 100) / 100, navigable: false, order: 1, pts: m});
    for (const p of m) mark(p[0], p[1], w);
  });
  return {rivers: [...rivers, ...deltas], lakes, mask, crossings};
}
function blob(cx, cy, rx, ry, seed, rot) {
  const ring = [];
  for (let k = 0; k < 28; k++) {
    const a = k / 28 * Math.PI * 2, wob = 1 + .18 * Math.sin(a * 3 + seed) + .1 * Math.sin(a * 5 + seed * 1.7);
    const x = Math.cos(a) * rx * wob, y = Math.sin(a) * ry * wob;
    ring.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  ring.push(ring[0]);
  return ring;
}

// ---- least-cost routing -----------------------------------------------------------------------
class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) { const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (v[p] <= val) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop() { const k = this.k, v = this.v, top = k[0], last = k.pop(), lv = v.pop(); if (k.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= k.length) break; if (c + 1 < k.length && v[c + 1] < v[c]) c++; if (v[c] >= lv) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = last; v[i] = lv; } return top; }
  get size() { return this.k.length; }
}
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
const RANK = {trail: 0, track: 1, road: 2, highway: 3};
function makeRouter(water) {
  const E = elevGrid(), g = new Float64Array(N), from = new Int32Array(N), stamp = new Uint32Array(N), closed = new Uint32Array(N), used = new Uint8Array(N);
  let gen = 0;
  const cellCost = k => { const h = E[k]; if (h === 0) return Infinity; return 1 + (h > 1500 ? 1.6 : 0) + (h > 2200 ? 4 : 0); };
  function route(a, b, cls, {share = true} = {}) {
    const ax = clamp(Math.round(a[0]), 0, W), ay = clamp(Math.round(a[1]), 0, H), bx = clamp(Math.round(b[0]), 0, W), by = clamp(Math.round(b[1]), 0, H);
    const start = idx(ax, ay), goal = idx(bx, by), rank = RANK[cls];
    gen++; const heap = new Heap(); g[start] = 0; stamp[start] = gen; from[start] = -1; heap.push(start, 0);
    const reuse = .42, limit = Math.max(20000, Math.hypot(bx - ax, by - ay) ** 2 * 60);
    let expanded = 0;
    while (heap.size) {
      const k = heap.pop(); if (closed[k] === gen) continue; closed[k] = gen;
      if (k === goal) break;
      if (++expanded > limit) return null;
      const x = k % (W + 1), y = (k - x) / (W + 1);
      for (const [dx, dy] of STEPS) {
        const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u > W || v > H) continue;
        const q = idx(u, v); if (closed[q] === gen) continue;
        const base = cellCost(q); if (base === Infinity && q !== goal) continue;
        const dist = Math.hypot(dx, dy), slope = Math.abs(E[q] - E[k]) / dist / 100;
        let c = dist * (Math.min(base, 9) + slope * slope * (rank >= 2 ? 2.2 : 1.4));
        if (Math.abs(dx) === 2 || Math.abs(dy) === 2) { const mid = idx(x + Math.sign(dx), y + Math.sign(dy)); if (E[mid] === 0) continue; }
        const wv = water[q]; if (wv > 0 && water[k] === 0) c += wv >= 99 ? 400 : 3 + wv * (rank >= 2 ? 2.2 : 4); // crossing onto a river or lake
        if (share) { if (used[q] >= rank && used[q]) c *= reuse; else if (used[q]) c *= .7; }
        const nd = g[k] + c;
        if (stamp[q] !== gen || nd < g[q]) { stamp[q] = gen; g[q] = nd; from[q] = k; heap.push(q, nd + Math.hypot(bx - u, by - v) * (share ? reuse : 1)); }
      }
    }
    if (closed[goal] !== gen) return null;
    const cells = []; for (let k = goal; k !== -1; k = from[k]) cells.push(k);
    cells.reverse();
    for (const k of cells) used[k] = Math.max(used[k], rank || 1);
    return cells;
  }
  return {route};
}

// surface by climate, class and altitude
export function materialAt(cls, x, y, h = elevation(x, y)) {
  const climate = CLIMATE[kingdomAt(x, y)];
  if (h > 1650 || cls === 'trail') return h > 1500 && (climate === 'cold' || h > 2300) ? 'snow' : 'stone';
  if (climate === 'cold' && h > (cls === 'highway' ? 700 : 450)) return 'snow';
  if (climate === 'arid') return cls === 'highway' ? 'flagstone' : 'sand';
  if (cls === 'highway') return climate === 'temperate' || climate === 'maritime' ? 'cobble' : 'gravel';
  if (cls === 'road') return climate === 'fen' ? 'causeway' : 'gravel';
  return 'earth';
}

export function buildRoadNetwork(settlements, water = new Float32Array(N), {neighbourLinks = true, localLinks = true} = {}) {
  const router = makeRouter(water), E = elevGrid();
  const byId = new Map(settlements.map(s => [s.id, s]));
  const cities = settlements.filter(s => s.type === 'city');
  const edges = [], segments = [], crossings = [], milestones = [], passes = [];
  const connected = new Set();
  function add(a, b, cls, maxLength = Infinity, {share = true} = {}) {
    const cells = router.route([a.x, a.y], [b.x, b.y], cls, {share}); if (!cells) return false;
    let pts = cells.map(k => { const x = k % (W + 1); return [x, (k - x) / (W + 1)]; });
    pts[0] = [a.x, a.y]; pts[pts.length - 1] = [b.x, b.y];
    if (pts.length < 2) pts = [[a.x, a.y], [b.x, b.y]]; // two places in one routing cell: a short road from marker to marker
    // crossings where the route steps from land onto water
    const cross = [];
    for (let i = 1; i < cells.length; i++) if (water[cells[i]] > 0 && water[cells[i - 1]] === 0) {
      const [x, y] = pts[i], wv = water[cells[i]], prev = pts[i - 1];
      const kind = wv >= 99 ? 'ferry' : wv >= 3.2 && cls !== 'highway' ? 'ferry' : cls === 'track' || cls === 'trail' || wv < .9 ? 'ford' : 'bridge';
      cross.push({kind, x, y, w: wv, bearing: Math.atan2(y - prev[1], x - prev[0]), cls});
    }
    pts = chaikin(simplify(pts, .12), 2);
    if (lengthOf(pts) > maxLength) return false;
    let top = null;
    for (const p of pts) { const h = elevation(p[0], p[1]); if (!top || h > top.h) top = {h, p}; }
    if (top && top.h > 1500 && (cls === 'highway' || cls === 'road') && !passes.some(q => Math.hypot(q.x - top.p[0], q.y - top.p[1]) < 5)) passes.push({x: top.p[0], y: top.p[1], h: Math.round(top.h), cls});
    // split into runs of one surface material
    let run = [pts[0]], mat = materialAt(cls, ...pts[0]);
    for (let i = 1; i < pts.length; i++) {
      const m = materialAt(cls, ...pts[i]); run.push(pts[i]);
      if (m !== mat && run.length > 2) { segments.push({cls, mat, pts: run, edge: edges.length}); run = [pts[i]]; mat = m; }
    }
    if (run.length > 1) segments.push({cls, mat, pts: run, edge: edges.length});
    if (cls === 'highway') { let s = 0, next = 5; for (let i = 1; i < pts.length; i++) { s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s >= next && s < lengthOf(pts) - 2) { milestones.push({x: pts[i][0], y: pts[i][1]}); next += 6; } } }
    for (const c of cross) if (!crossings.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 1.2)) crossings.push(c);
    edges.push({a: a.id, b: b.id, cls, length: Math.round(lengthOf(pts) * 10) / 10, crossings: cross.map(c => c.kind), maxElevation: Math.round(top?.h ?? 0),
      // server-only detail for travel planning (stripped from the atlas payload)
      cross: cross.map(c => ({kind: c.kind, w: Math.round(c.w * 10) / 10, x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10})), pts: pts.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]), climb: Math.round(pts.reduce((n, p, i) => i ? n + Math.max(0, elevation(p[0], p[1]) - elevation(pts[i - 1][0], pts[i - 1][1])) : 0, 0))});
    connected.add(a.id); connected.add(b.id);
    return true;
  }
  // 1. highways: a minimum spanning tree over every city (it crosses kingdom borders), then each capital to
  //    the capitals of neighbouring kingdoms so the realms are joined by direct high roads.
  const inTree = new Set(cities.length ? [cities[0].id] : []), mst = [];
  while (inTree.size < cities.length) {
    let best = null;
    for (const a of cities) if (inTree.has(a.id)) for (const b of cities) if (!inTree.has(b.id)) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = {a, b, d}; }
    inTree.add(best.b.id); mst.push(best);
  }
  for (const {a, b} of mst.sort((p, q) => p.d - q.d)) add(a, b, 'highway');
  const capitals = cities.filter(c => /-p0-c0-f0-city$/.test(c.id));
  for (const a of capitals) for (const b of capitals) if (a.id < b.id) {
    const ka = kingdomAt(a.x, a.y), kb = kingdomAt(b.x, b.y), adjacent = Math.abs(ka % 3 - kb % 3) + Math.abs(Math.floor(ka / 3) - Math.floor(kb / 3)) === 1;
    if (adjacent) add(a, b, 'highway');
  }
  // 2. roads: towns (fiefdom seats), castles and religious sites to the nearest city or already-connected town
  const hubs = () => settlements.filter(s => connected.has(s.id) && (s.type === 'city' || s.type === 'fiefdom'));
  const towns = settlements.filter(s => s.type === 'fiefdom' || s.type === 'fortress' || s.type === 'religious')
    .sort((p, q) => nearestDist(p, cities) - nearestDist(q, cities));
  for (const t of towns) {
    const pool = hubs().filter(h => h.id !== t.id && h.region === t.region); if (!pool.length) continue;
    const target = pool.reduce((best, h) => (Math.hypot(h.x - t.x, h.y - t.y) * (h.type === 'city' ? .8 : 1) < Math.hypot(best.x - t.x, best.y - t.y) * (best.type === 'city' ? .8 : 1) ? h : best));
    const mountain = elevation(t.x, t.y) > 1500 || elevation(target.x, target.y) > 1500;
    add(t, target, t.type === 'fortress' && mountain ? 'trail' : 'road');
  }
  // 3. tracks: each village to its own manor (fiefdom), or the nearest connected place
  for (const v of settlements.filter(s => s.type === 'village')) {
    const parent = byId.get(v.parent);
    const target = parent && connected.has(parent.id) ? parent : settlements.filter(s => connected.has(s.id) && s.region === v.region).reduce((b, s) => (!b || Math.hypot(s.x - v.x, s.y - v.y) < Math.hypot(b.x - v.x, b.y - v.y) ? s : b), null);
    if (target) add(v, target, elevation(v.x, v.y) > 1600 ? 'trail' : 'track');
  }
  // 4. islands: places the land network cannot reach are joined among themselves by tracks, and to the
  //    nearest connected coastal settlement by a sea route (sailing, not a road).
  const sea = [], land = landComponents(), comp = s => land[idx(clamp(Math.round(s.x), 0, W), clamp(Math.round(s.y), 0, H))];
  // a stranded place on the mainland just joins its nearest connected neighbour by land
  for (const v of settlements.filter(s => !connected.has(s.id))) {
    const near = settlements.filter(s => connected.has(s.id) && comp(s) === comp(v)).sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[0];
    if (near) add(v, near, v.type === 'city' ? 'highway' : v.type === 'village' ? 'track' : 'road');
  }
  for (let left = settlements.filter(s => !connected.has(s.id)); left.length; left = settlements.filter(s => !connected.has(s.id) && !sea.some(r => r.stranded === s.id))) {
    const isle = comp(left[0]), group = left.filter(s => comp(s) === isle);
    const seed = group.find(s => s.type === 'city') ?? group.find(s => s.type === 'fiefdom') ?? group[0];
    const port = settlements.filter(s => connected.has(s.id)).reduce((b, s) => (!b || Math.hypot(s.x - seed.x, s.y - seed.y) < Math.hypot(b.x - seed.x, b.y - seed.y) ? s : b), null);
    if (!port) break;
    const d = Math.hypot(port.x - seed.x, port.y - seed.y);
    sea.push({a: seed.id, b: port.id, pts: [[seed.x, seed.y], [(seed.x + port.x) / 2 + (port.y - seed.y) * .12, (seed.y + port.y) / 2 - (port.x - seed.x) * .12], [port.x, port.y]]});
    edges.push({a: seed.id, b: port.id, cls: 'sea', length: Math.round(d * 10) / 10, crossings: [], maxElevation: 0, cross: [], pts: [[seed.x, seed.y], [port.x, port.y]], climb: 0});
    connected.add(seed.id);
    for (const v of group) if (v !== seed && add(v, seed, v.type === 'village' ? 'track' : 'road') === false) sea.push({stranded: v.id});
  }
  // 5. neighbour links (travel lane #23, live bug 2026-12-20): steps 1-3 form a spanning tree, so two towns a
  //    few miles apart could be joined only by a loop through distant hubs (Westmark's capital to Fernfieldton,
  //    29 units east, routed 415 units west and around). A greedy spanner joins every pair of nearby towns and
  //    cities whose best existing road is far longer than the distance between them. Appended after every
  //    older edge, so edge indices stored on journeys already under way keep their meaning.
  if (neighbourLinks) linkNeighbours(settlements, edges, add);
  // 6. local roads (increment 3): villages, castles and shrines were joined only to their own manor or hub, so
  //    a village a mile from the next manor's castle went round by both manors. The same spanner, over every
  //    settlement within a short reach, adds tracks (roads between castles, shrines and towns). Appended after
  //    step 5, so routes stored on journeys keep their edges.
  if (neighbourLinks && localLinks) linkNeighbours(settlements, edges, add, LOCAL_LINK);
  return {edges, segments, crossings, milestones, passes, sea: sea.filter(r => r.pts)};
}
export const NEIGHBOUR_LINK = Object.freeze({reach: 36, ratio: 1.8, slack: 8, kinds: ['city', 'fiefdom']});
export const LOCAL_LINK = Object.freeze({reach: 12, ratio: 2, slack: 4, kinds: ['city', 'fiefdom', 'fortress', 'religious', 'village']});
function linkNeighbours(settlements, edges, add, {reach, ratio, slack, kinds} = NEIGHBOUR_LINK) {
  const hubs = settlements.filter(s => kinds.includes(s.type)), adj = new Map(settlements.map(s => [s.id, []]));
  const link = e => { adj.get(e.a)?.push([e.b, e.length]); adj.get(e.b)?.push([e.a, e.length]); };
  edges.forEach(link);
  const roadDistance = (from, to, cap) => { // shortest road length, abandoned beyond cap
    const dist = new Map([[from, 0]]), heap = new Heap(), done = new Set(); heap.push(from, 0);
    while (heap.size) {
      const n = heap.pop(); if (done.has(n)) continue; done.add(n);
      const d = dist.get(n); if (n === to) return d; if (d > cap) return Infinity;
      for (const [m, l] of adj.get(n) ?? []) if (!done.has(m) && d + l < (dist.get(m) ?? Infinity)) { dist.set(m, d + l); heap.push(m, d + l); }
    }
    return Infinity;
  };
  const pairs = [];
  for (let i = 0; i < hubs.length; i++) for (let j = i + 1; j < hubs.length; j++) {
    const a = hubs[i], b = hubs[j], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d <= reach) pairs.push([d, a, b]);
  }
  pairs.sort((p, q) => p[0] - q[0] || (p[1].id + p[2].id < q[1].id + q[2].id ? -1 : 1));
  for (const [d, a, b] of pairs) {
    const limit = Math.max(d * ratio, d + slack);
    if (roadDistance(a.id, b.id, limit) <= limit) continue;
    const mountain = elevation(a.x, a.y) > 1600 || elevation(b.x, b.y) > 1600;
    // no sensible direct line (sea, high ridge) leaves the old road as the way
    const cls = a.type === 'city' && b.type === 'city' ? 'highway' : mountain ? 'trail' : a.type === 'village' || b.type === 'village' ? 'track' : 'road';
    // trunk-sharing can bend a short local road along an older one; if so, try once more on its own line
    const local = kinds.includes('village');
    if (local ? add(a, b, cls, limit) || add(a, b, cls, limit * 1.5, {share: false}) : add(a, b, cls, limit * 1.5)) link(edges.at(-1));
  }
}
function landComponents() {
  const E = elevGrid(), label = new Int32Array(N).fill(-1); let next = 0;
  for (let k = 0; k < N; k++) {
    if (label[k] !== -1 || E[k] === 0) continue;
    const stack = [k]; label[k] = next;
    while (stack.length) { const c = stack.pop(), x = c % (W + 1), y = (c - x) / (W + 1);
      for (const [dx, dy] of STEPS.slice(0, 8)) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u > W || v > H) continue; const q = idx(u, v); if (label[q] === -1 && E[q] > 0) { label[q] = next; stack.push(q); } } }
    next++;
  }
  return label;
}
const nearestDist = (p, list) => list.reduce((d, q) => Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)), Infinity);

// GeoJSON for the atlas (atlas coordinates), plus the transport edge list.
export function buildNetwork(settlements) {
  const water = buildWaterways({settlements});
  return {water, roads: buildRoadNetwork(settlements, water.mask)};
}
// Split delivery (lane #23 increment 4, phone cost): highways, roads, sea routes and the waterways go in the
// main payload; tracks and trails (village and mountain roads, drawn only at local zoom) come per grid cell.
// Every road edge is in exactly one part, whole: a track or trail edge, its drawn segments and its crossings
// belong to the cell holding the edge's first point. The union of the parts is atlasNetwork's full payload.
export const LOCAL_CELL = 50; // world units: a 6 x 4 grid over the 300 x 200 atlas
export const LOCAL_CLASSES = new Set(['track', 'trail']);
export const localCellOf = (x, y) => [clamp(Math.floor(x / LOCAL_CELL), 0, Math.ceil(W / LOCAL_CELL) - 1), clamp(Math.floor(y / LOCAL_CELL), 0, Math.ceil(H / LOCAL_CELL) - 1)];
function edgeCell(built, i) { const e = built.roads.edges[i], p = e.pts?.[0] ?? [0, 0]; return localCellOf(p[0], p[1]).join(','); }
export function atlasNetworkMain(built) {
  const full = atlasNetwork(null, built), local = i => LOCAL_CLASSES.has(built.roads.edges[i]?.cls);
  const segs = sortedSegments(built);
  return {...full, roads: {type: 'FeatureCollection', features: segs.filter(s => !local(s.edge)).map(roadFeature)},
    crossings: {type: 'FeatureCollection', features: built.roads.crossings.filter(c => !LOCAL_CLASSES.has(c.cls)).map(crossingFeature)},
    edges: full.edges.filter(e => !LOCAL_CLASSES.has(e.cls)),
    local: {cell: LOCAL_CELL, classes: [...LOCAL_CLASSES], url: '/atlas/network/local?cell={cx},{cy}', cells: localCells(built)}};
}
// Per cell: the atlas bbox [west, south, east, north] of everything that cell serves (its edges can run past
// the cell's own square), so a client fetches exactly the cells whose content meets the view.
export function localCells(built) {
  const box = new Map(), grow = (key, x, y) => { const [lng, lat] = atlasCoordinate(x, y), b = box.get(key) ?? box.set(key, [lng, lat, lng, lat]).get(key); b[0] = Math.min(b[0], lng); b[1] = Math.min(b[1], lat); b[2] = Math.max(b[2], lng); b[3] = Math.max(b[3], lat); };
  built.roads.edges.forEach((e, i) => { if (LOCAL_CLASSES.has(e.cls)) { const key = edgeCell(built, i); for (const p of e.pts) grow(key, p[0], p[1]); } });
  for (const c of built.roads.crossings) if (LOCAL_CLASSES.has(c.cls)) grow(localCellOf(c.x, c.y).join(','), c.x, c.y);
  for (const s of built.roads.segments) if (LOCAL_CLASSES.has(s.cls)) { const key = edgeCell(built, s.edge); for (const p of s.pts) grow(key, p[0], p[1]); }
  return [...box].sort(([a], [b]) => a.localeCompare(b)).map(([key, b]) => ({cell: key.split(',').map(Number), bbox: b.map((v, i) => (i < 2 ? Math.floor : Math.ceil)(v * 1e3) / 1e3 + 0)})); // rounded outward
}
export function atlasNetworkLocal(built, cx, cy) {
  const key = cx + ',' + cy, mine = i => LOCAL_CLASSES.has(built.roads.edges[i]?.cls) && edgeCell(built, i) === key;
  const edges = built.roads.edges.map((e, i) => [e, i]).filter(([, i]) => mine(i));
  const crossingCell = c => localCellOf(c.x, c.y).join(',') === key;
  return {version: NETWORK_VERSION, cell: [cx, cy],
    roads: {type: 'FeatureCollection', features: sortedSegments(built).filter(s => mine(s.edge)).map(roadFeature)},
    crossings: {type: 'FeatureCollection', features: built.roads.crossings.filter(c => LOCAL_CLASSES.has(c.cls) && crossingCell(c)).map(crossingFeature)},
    edges: edges.map(([{pts, cross, climb, ...e}]) => e)};
}
const ORDER = {trail: 0, track: 1, road: 2, highway: 3};
const sortedSegments = built => built.roads.segments.slice().sort((a, b) => ORDER[a.cls] - ORDER[b.cls]);
const roadFeature = s => ({type: 'Feature', properties: {cls: s.cls, mat: s.mat, rank: ORDER[s.cls]}, geometry: {type: 'LineString', coordinates: toAtlas(s.pts)}});
const crossingFeature = c => ({type: 'Feature', properties: {kind: c.kind, cls: c.cls, w: c.w, bearing: Math.round(-c.bearing * 180 / Math.PI)}, geometry: {type: 'Point', coordinates: atlasCoordinate(c.x, c.y).map(v => Math.round(v * 1e4) / 1e4)}});

export function atlasNetwork(settlements, built = buildNetwork(settlements)) {
  const {water, roads} = built;
  const F = (geometry, properties) => ({type: 'Feature', properties, geometry});
  const pt = (x, y) => ({type: 'Point', coordinates: atlasCoordinate(x, y).map(v => Math.round(v * 1e4) / 1e4)});
  const order = {trail: 0, track: 1, road: 2, highway: 3};
  return {
    version: NETWORK_VERSION,
    rivers: {type: 'FeatureCollection', features: water.rivers.map(r => F({type: 'LineString', coordinates: toAtlas(r.pts)}, {kind: r.kind, w: r.w, navigable: r.navigable, order: r.order}))},
    lakes: {type: 'FeatureCollection', features: water.lakes.map(l => F({type: 'Polygon', coordinates: [toAtlas(l.ring)]}, {kind: l.kind}))},
    roads: {type: 'FeatureCollection', features: roads.segments.sort((a, b) => order[a.cls] - order[b.cls]).map(s => F({type: 'LineString', coordinates: toAtlas(s.pts)}, {cls: s.cls, mat: s.mat, rank: order[s.cls]}))},
    crossings: {type: 'FeatureCollection', features: roads.crossings.map(c => F(pt(c.x, c.y), {kind: c.kind, cls: c.cls, w: c.w, bearing: Math.round(-c.bearing * 180 / Math.PI)}))},
    milestones: {type: 'FeatureCollection', features: roads.milestones.map(m => F(pt(m.x, m.y), {kind: 'milestone'}))},
    passes: {type: 'FeatureCollection', features: roads.passes.map(p => F(pt(p.x, p.y), {kind: 'pass', h: p.h}))},
    seaRoutes: {type: 'FeatureCollection', features: roads.sea.map(r => F({type: 'LineString', coordinates: toAtlas(chaikin(r.pts, 3))}, {kind: 'sea'}))},
    edges: roads.edges.map(({pts, cross, climb, ...e}) => e),
  };
}
