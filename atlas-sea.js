// Sea lanes for the strategic atlas (atlas round 2, v0.40.47). Ships, war fleets, sea marches and sea trade
// flows used to be drawn as a straight line between two ports, which cut across headlands and whole
// kingdoms. Here they follow the water: a least-cost search over the canonical elevation field
// (atlas-terrain.js, elevation 0 = sea) that keeps a couple of leagues off the shore, like a coasting
// lane, and never crosses land.
//
// Deterministic and read-only: a pure function of canonical geography, cached per port pair. Fog of war is
// unaffected; callers decide what a viewer may see and only ever send today's leg of a route.
import {elevation} from './atlas-terrain.js';

export const SEA_VERSION = 1;
// The canonical map is 300 x 200; the search grid adds a margin of open sea (M cells) all round, because
// the continent's north coast and a southern island touch the edge of the painted map and would otherwise
// split the ocean in two. Beyond the raster the atlas background is the same sea colour.
export const SEA_MARGIN = 2;
const M = SEA_MARGIN, W = 300 + 2 * M, H = 200 + 2 * M, N = W * H;
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
const cellOf = (x, y) => Math.min(H - 1, Math.max(0, Math.floor(y) + M)) * W + Math.min(W - 1, Math.max(0, Math.floor(x) + M));
const centre = k => [k % W - M + .5, Math.floor(k / W) - M + .5];

let FIELD = null;
// water[k]: 1 for sea cells. dist[k]: cells from a sea cell to the nearest land, or from a land cell to the
// nearest sea (8-connected breadth-first search).
export function seaField() {
  if (FIELD) return FIELD;
  const water = new Uint8Array(N), dist = new Int16Array(N).fill(-1);
  for (let k = 0; k < N; k++) { const [x, y] = centre(k); water[k] = x < 0 || y < 0 || x > 300 || y > 200 || elevation(x, y) === 0 ? 1 : 0; }
  // distance from each cell to the nearest cell of the other kind (8-connected)
  let frontier = [];
  for (let k = 0; k < N; k++) {
    const x = k % W, y = (k - x) / W;
    for (const [dx, dy] of STEPS) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= W || v >= H) continue; if (water[v * W + u] !== water[k]) { dist[k] = 1; frontier.push(k); break; } }
  }
  for (let d = 2; frontier.length; d++) {
    const next = [];
    for (const k of frontier) { const x = k % W, y = (k - x) / W; for (const [dx, dy] of STEPS) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= W || v >= H) continue; const q = v * W + u; if (dist[q] === -1 && water[q] === water[k]) { dist[q] = d; next.push(q); } } }
    frontier = next;
  }
  for (let k = 0; k < N; k++) if (dist[k] === -1) dist[k] = 99;
  return FIELD = {water, dist};
}
export const isSea = (x, y) => seaField().water[cellOf(x, y)] === 1;
// Cells from a land point to the nearest sea cell (0 at sea): how coastal a place really is.
export function distanceToSea(x, y) { const {water, dist} = seaField(), k = cellOf(x, y); return water[k] ? 0 : dist[k]; }

// The cost of sailing through a sea cell: hugging the shore is slow and dangerous, the open ocean a
// little dearer than a coasting lane two to six leagues out.
function cellCost(d) { return d <= 1 ? 6 : d === 2 ? 1.6 : d <= 6 ? 1 : d <= 12 ? 1.15 : 1.35; }

// The sea cell where a ship from a land (or sea) point puts out: the nearest one at least two cells off the
// shore if there is one close by, otherwise the nearest sea cell. Deterministic (scan order breaks ties).
export function launchCell(point) {
  const {water, dist} = seaField(), [px, py] = point;
  let best = -1, score = Infinity;
  const R = 40, cx = Math.floor(px) + M, cy = Math.floor(py) + M;
  for (let v = Math.max(0, cy - R); v <= Math.min(H - 1, cy + R); v++) for (let u = Math.max(0, cx - R); u <= Math.min(W - 1, cx + R); u++) {
    const k = v * W + u; if (!water[k]) continue;
    const [x, y] = centre(k), s = Math.hypot(x - px, y - py) + (dist[k] < 2 ? 3 : 0);
    if (s < score) { score = s; best = k; }
  }
  return best;
}

// A* over sea cells (8-connected; a diagonal step may not slip between two land cells).
function search(from, to) {
  const {water, dist} = seaField();
  const g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const [tx, ty] = centre(to), h = k => { const [x, y] = centre(k); return Math.hypot(x - tx, y - ty); };
  const heap = []; // [f, k], ties broken by cell index for determinism
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = e => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
  g[from] = 0; push([h(from), from]);
  while (heap.length) {
    const [, k] = pop(); if (closed[k]) continue; closed[k] = 1;
    if (k === to) break;
    const x = k % W, y = (k - x) / W;
    for (const [dx, dy, len] of STEPS) {
      const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= W || v >= H) continue;
      const q = v * W + u; if (!water[q] || closed[q]) continue;
      if (dx && dy && (!water[y * W + u] || !water[v * W + x])) continue;
      const c = g[k] + len * cellCost(dist[q]);
      if (c < g[q]) { g[q] = c; prev[q] = k; push([c + h(q), q]); }
    }
  }
  if (!closed[to]) return null;
  const out = [];
  for (let k = to; k !== -1; k = prev[k]) out.push(k);
  return out.reverse();
}

function simplify(pts, tol) {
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
function chaikin(pts, rounds) {
  let p = pts;
  for (let r = 0; r < rounds && p.length > 2; r++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) { const [ax, ay] = p[i], [bx, by] = p[i + 1]; q.push([ax * .75 + bx * .25, ay * .75 + by * .25], [ax * .25 + bx * .75, ay * .25 + by * .75]); }
    q.push(p.at(-1)); p = q;
  }
  return p;
}
const r3 = v => Math.round(v * 1000) / 1000;

const laneCache = new Map();
// The sailing route between two ports (canonical 0-300 x 0-200 points): out from the first port to open
// water, along the lane, and in to the second. Falls back to the straight line only if no sea joins them.
export function seaLane(a, b) {
  if (!a || !b) return null;
  const key = a.map(r3).join(',') + '>' + b.map(r3).join(',');
  if (laneCache.has(key)) return laneCache.get(key);
  const s = launchCell(a), t = launchCell(b), cells = s >= 0 && t >= 0 ? search(s, t) : null;
  let path;
  if (!cells) path = [a, b];
  else {
    const mid = simplify(cells.map(centre), .35);
    path = [a, ...simplify(chaikin(mid, 2), .05), b].map(p => [r3(p[0]), r3(p[1])]);
  }
  laneCache.set(key, path);
  if (laneCache.size > 256) laneCache.delete(laneCache.keys().next().value);
  return path;
}

// Where a fleet lies at anchor off a port: a sea cell near the port's launch cell, spread a little by key so
// several fleets in one port do not sit on top of each other. Always at sea.
export function anchorage(point, key = '') {
  const {water} = seaField(), s = launchCell(point); if (s < 0) return point;
  let h = 2166136261; for (const c of String(key)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const [x, y] = centre(s), angle = ((h >>> 0) % 360) * Math.PI / 180, r = 1 + ((h >>> 9) % 3);
  const u = x + Math.cos(angle) * r, v = y + Math.sin(angle) * r;
  return water[cellOf(u, v)] ? [r3(u), r3(v)] : [x, y];
}
