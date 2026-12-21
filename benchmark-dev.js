// Cinematic benchmark environment (lane #26), DEV ONLY. Serves dev/benchmark/* and a corridor description under
// /dev/benchmark/, behind exactly the same switch as #25's dev page (three-vendor.js immersiveDevEnabled:
// IMMERSIVE_DEV=yes and never on Railway). Read-only: nothing here changes the world.
//
// The corridor description is public atlas geography only: the two named places' names and the positions the
// atlas and the road network already draw them at (travel-network.js transport nodes), plus the edge's class
// and length. It names no person and describes no journey; the party and everything near it come only from
// GET /travel/scene.
import {immersiveDevEnabled} from './three-vendor.js';
import {transport} from './travel-network.js';
import {CORRIDORS, DEFAULT_CORRIDOR} from './dev/benchmark/bench-core.js';

const FILES = Object.freeze({
  '/dev/benchmark/': ['dev/benchmark/index.html', 'text/html; charset=utf-8'],
  '/dev/benchmark/index.html': ['dev/benchmark/index.html', 'text/html; charset=utf-8'],
  '/dev/benchmark/bench.js': ['dev/benchmark/bench.js', 'text/javascript; charset=utf-8'],
  '/dev/benchmark/bench-core.js': ['dev/benchmark/bench-core.js', 'text/javascript; charset=utf-8'],
  '/dev/benchmark/bench.css': ['dev/benchmark/bench.css', 'text/css; charset=utf-8'],
});

export function benchmarkDevFile(path, env) {
  if (!immersiveDevEnabled(env) || !Object.hasOwn(FILES, path)) return null;
  const [rel, type] = FILES[path];
  return {path: new URL('./' + rel, import.meta.url), type};
}

// {id, label, castle:{id,name,x,y}, town:{id,name,x,y}, edge:{id, cls, length}} or null for an unknown corridor.
export function corridorInfo(w, id = DEFAULT_CORRIDOR) {
  const c = Object.hasOwn(CORRIDORS, id) ? CORRIDORS[id] : null; if (!c) return null;
  const t = transport(w), places = w.geography?.places ?? {};
  const node = pid => { const n = t.byId.get(pid), p = places[pid]; return n && p ? {id: pid, name: p.name, x: Math.round(n.x * 1000) / 1000, y: Math.round(n.y * 1000) / 1000} : null; };
  const castle = node(c.castle), town = node(c.town);
  if (!castle || !town) return null;
  // Edge ids are positional and move when the network gains roads, so the corridor is the edge joining its two places
  // (c.edge is only a hint, used when it still joins them).
  const ends = [c.castle, c.town].sort().join(), joinsBoth = e => e && [e.a, e.b].sort().join() === ends;
  const ei = joinsBoth(t.edges[c.edge]) ? c.edge : t.edges.findIndex(joinsBoth), e = t.edges[ei];
  if (!e) return null;
  return {id: c.id, label: c.label, castle, town, edge: {id: ei, cls: e.cls, length: e.length, joins: true}};
}

// The route handler for server.js. Returns true when it answered.
export function benchmarkRoute(req, res, {w, env = process.env, readFileSync, json}) {
  const path = req.url.split('?')[0];
  if (req.method !== 'GET' || !path.startsWith('/dev/benchmark/')) return false;
  if (!immersiveDevEnabled(env)) { json(res, 404, {error: 'Not found'}); return true; }
  if (path === '/dev/benchmark/corridor') {
    const id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? DEFAULT_CORRIDOR, info = corridorInfo(w, id);
    json(res, info ? 200 : 404, info ?? {error: 'Unknown corridor'}); return true;
  }
  const f = benchmarkDevFile(path, env);
  if (!f) { json(res, 404, {error: 'Not found'}); return true; }
  res.writeHead(200, {'Content-Type': f.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'});
  res.end(readFileSync(f.path)); return true;
}
