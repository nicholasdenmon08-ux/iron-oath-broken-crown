// Road network audit (lane #23, increment 3): neighbouring-pair detours, components, crossings and the match
// between the rendered atlas roads and the planner's graph. No server, no saves. Usage: node scripts/road-audit.mjs
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {planRoute, transport, atlasMainPayload, atlasLocalPayload} from '../travel-network.js';
import {elevation, atlasCoordinate} from '../atlas-terrain.js';

// What stands on the straight line between two places: open sea, a lake, a river wider than a ford, or a ridge.
function shortest(t, a, b) { // shortest road by length (the planner picks the fastest)
  const dist = new Map([[a, 0]]), done = new Set();
  for (;;) { let n = null; for (const [m, d] of dist) if (!done.has(m) && (n === null || d < dist.get(n))) n = m; if (n === null) return Infinity; if (n === b) return dist.get(n); done.add(n); if (dist.get(n) > 200) return Infinity;
    for (const e of t.adj.get(n) ?? []) { const d = dist.get(n) + e.e.length; if (d < (dist.get(e.to) ?? Infinity)) dist.set(e.to, d); } }
}
function obstacle(t, a, b) {
  const s = shortest(t, a.id, b.id), d = Math.hypot(b.x - a.x, b.y - a.y);
  if (s <= Math.max(2 * d, d + 4)) return 'a direct ' + s.toFixed(1) + '-unit track or trail exists; the longer road is faster';
  const mask = t.built.water.mask, n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2)); let top = 0, sea = false, lake = false, river = 0;
  for (let i = 0; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n, h = elevation(x, y), wv = mask[Math.round(y) * 301 + Math.round(x)] ?? 0;
    top = Math.max(top, h); if (h === 0) sea = true; if (wv >= 99) lake = true; else river = Math.max(river, wv); }
  return sea ? 'open sea' : lake ? 'a lake' : top > 1500 ? 'high ground (' + Math.round(top) + ' m)' : river >= .9 ? 'a river (width ' + river.toFixed(1) + ')' : 'none: steep or crowded ground made the direct road too long';
}
export const EXCESS = 4; // a detour counts as excessive when over 2x and more than 4 units (about two hours) longer
export const K = 6; // a settlement's neighbours: its K nearest settlements of any kind, in any realm
export function roadAudit(w = initializeStrategy(seedWorld(600)), {sample = 1} = {}) {
  initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  const t = transport(w), nodes = t.nodes, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // neighbouring pairs (unordered, deduplicated)
  const seen = new Set(), pairs = [];
  nodes.forEach((a, i) => { if (i % sample) return; const near = nodes.filter(b => b !== a).sort((x, y) => d(a, x) - d(a, y) || (x.id < y.id ? -1 : 1)).slice(0, K);
    for (const b of near) { const k = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id; if (!seen.has(k)) { seen.add(k); pairs.push([a, b]); } } });
  const rows = pairs.map(([a, b]) => { const r = planRoute(w, a.id, b.id), s = d(a, b);
    return {a: a.id, b: b.id, kinds: [a.type, b.type].sort().join('-'), cross: a.region !== b.region, straight: s, length: r?.length ?? Infinity, ratio: r ? r.length / Math.max(s, .5) : Infinity, days: r?.days ?? null, time: r?.time ?? null, sea: !!r?.edges?.some(i => t.edges[i].cls === 'sea'), high: Math.max(elevation(a.x, a.y), elevation(b.x, b.y))}; });
  const q = (xs, p) => xs.length ? xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] : null;
  const summary = list => { const rs = list.map(r => r.ratio).sort((x, y) => x - y), ds = list.map(r => r.days).sort((x, y) => x - y);
    return {pairs: list.length, ratioMedian: +q(rs, .5)?.toFixed(2), ratioP90: +q(rs, .9)?.toFixed(2), ratioP99: +q(rs, .99)?.toFixed(2), ratioMax: +rs.at(-1)?.toFixed(2), over2: list.filter(r => r.ratio > 2).length, excessive: list.filter(r => r.ratio > 2 && r.length - r.straight > EXCESS).length, excessMax: +Math.max(...list.map(r => r.length - r.straight)).toFixed(1), daysMax: ds.at(-1), unreachable: list.filter(r => !Number.isFinite(r.length)).length}; };
  const byKind = {}; for (const r of rows) (byKind[r.kinds] ??= []).push(r);
  // components of the road graph (sea routes count as links)
  const comp = new Map(); let n = 0;
  for (const s of nodes) { if (comp.has(s.id)) continue; const stack = [s.id]; comp.set(s.id, n); while (stack.length) { const x = stack.pop(); for (const e of t.adj.get(x) ?? []) if (!comp.has(e.to)) { comp.set(e.to, n); stack.push(e.to); } } n++; }
  const landOnly = new Map(); let m = 0;
  for (const s of nodes) { if (landOnly.has(s.id)) continue; const stack = [s.id]; landOnly.set(s.id, m); while (stack.length) { const x = stack.pop(); for (const e of t.adj.get(x) ?? []) if (e.e.cls !== 'sea' && !landOnly.has(e.to)) { landOnly.set(e.to, m); stack.push(e.to); } } m++; }
  // crossings by road class
  const crossings = {}; for (const e of t.edges) for (const c of e.cross ?? []) { const k = e.cls + ':' + c.kind; crossings[k] = (crossings[k] ?? 0) + 1; }
  // render-graph alignment: every drawn road segment lies on a graph edge, and every graph edge is drawn
  // what a client receives: the main payload plus every local cell it advertises (increment 4 split delivery)
  const main = atlasMainPayload(w), cells = main.local.cells.map(({cell: [x, y]}) => atlasLocalPayload(w, x, y));
  const payload = {roads: {features: [main, ...cells].flatMap(p => p.roads.features)}, edges: [main, ...cells].flatMap(p => p.edges)}, key = p => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const edgePts = new Set(t.edges.filter(e => e.cls !== 'sea').flatMap(e => e.pts.map(key)));
  const drawn = payload.roads.features.length, payloadEdges = payload.edges.length;
  // drawn road vertices (atlas lng/lat) mapped back to world x/y must lie on a graph-edge vertex (within 0.05)
  const grid = new Map(), cell = p => Math.floor(p[0] * 5) + ':' + Math.floor(p[1] * 5);
  for (const e of t.edges) if (e.cls !== 'sea') for (const p of e.pts) { const k = cell(p); (grid.get(k) ?? grid.set(k, []).get(k)).push(p); }
  const onGraph = ([x, y]) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const p of grid.get((Math.floor(x * 5) + dx) + ':' + (Math.floor(y * 5) + dy)) ?? []) if (Math.hypot(p[0] - x, p[1] - y) < .05) return true; return false; };
  let offGraph = 0, drawnPoints = 0;
  for (const f of payload.roads.features) for (const [lng, lat] of f.geometry.coordinates) { drawnPoints++; if (!onGraph([lng / .12 + 150, 100 - lat / .12])) offGraph++; }
  return {nodes: nodes.length, edges: t.edges.length, all: summary(rows), byKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, summary(v)])), crossRealm: summary(rows.filter(r => r.cross)),
    worst: rows.filter(r => Number.isFinite(r.ratio) && r.ratio > 1.5).sort((x, y) => (y.length - y.straight) - (x.length - x.straight)).slice(0, 12).map(r => ({...r, obstacle: obstacle(t, t.byId.get(r.a), t.byId.get(r.b))})).map(r => ({...r, straight: +r.straight.toFixed(1), length: +r.length.toFixed(1), ratio: +r.ratio.toFixed(2)})),
    components: n, landComponents: m, seaEdges: t.edges.filter(e => e.cls === 'sea').length, crossings, render: {drawnSegments: drawn, payloadEdges, graphEdges: t.edges.length, edgePoints: edgePts.size, drawnPoints, offGraph}};
}
if (import.meta.url === 'file://' + process.argv[1]) console.log(JSON.stringify(roadAudit(), null, 1));
