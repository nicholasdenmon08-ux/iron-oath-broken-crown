// Pacing table (lane #23): modelled time on the road (days, unrounded, clear summer) for the journey classes
// in the approved pacing canon, by travel mode. No server, no saves. Usage: node scripts/travel-pacing.mjs
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {planRoute, seatOf, transport} from '../travel-network.js';
import {elevation} from '../atlas-terrain.js';

export function pacingTable(w = initializeStrategy(seedWorld(600)), modes = ['foot', 'mounted', 'caravan', 'army']) {
  const g = initializeGeography(w), t = transport(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  const P = Object.values(g.places), node = id => t.byId.get(id), d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const fiefs = P.filter(p => p.type === 'fiefdom'), sample = (xs, k) => xs.filter((_, i) => i % Math.max(1, Math.floor(xs.length / k)) === 0);
  const pairs = {
    'nearby village': sample(fiefs, 60).map(f => [f.id, f.id + '-v2']),
    'neighbouring town': sample(fiefs, 60).map(f => { const a = node(f.id), b = t.nodes.filter(n => n.region === a.region && n.id !== a.id && (n.type === 'fiefdom' || n.type === 'city')).sort((x, y) => d(a, x) - d(a, y))[0]; return [a.id, b.id]; }),
    'nearby castle': sample(fiefs, 60).map(f => { const a = node(f.id), b = t.nodes.filter(n => n.region === a.region && n.type === 'fortress' && n.id !== f.id + '-fort').sort((x, y) => d(a, x) - d(a, y))[0]; return [a.id, b.id]; }),
    'ordinary journey in one realm': Object.keys(w.regions).flatMap(r => { const c = t.nodes.filter(n => n.region === r && (n.type === 'city' || n.type === 'fiefdom')); return sample(c, 12).map((a, i) => [a.id, c[(i * 37 + 11) % c.length].id]); }),
    'neighbouring kingdom (capitals)': Object.keys(w.regions).flatMap(r => Object.keys(w.regions).filter(q => q > r).map(q => [seatOf(w, r), seatOf(w, q)])).filter(([a, b]) => { const A = node(a), B = node(b); return A && B && Math.abs(Math.floor(A.x / 100) - Math.floor(B.x / 100)) + Math.abs(Math.floor(A.y / 100) - Math.floor(B.y / 100)) === 1; }),
    'across the continent': [['region-0', 'region-5'], ['region-2', 'region-3']].map(([r, q]) => [seatOf(w, r), seatOf(w, q)]),
    'mountain ascent (to a place above 1,500 m)': t.nodes.filter(n => n.type !== 'village' && elevation(n.x, n.y) > 1500).slice(0, 40).map(n => { const b = t.nodes.filter(m => m.region === n.region && m.type === 'city').sort((x, y) => d(n, x) - d(n, y))[0]; return [b.id, n.id]; }),
  };
  const out = {};
  for (const [k, list] of Object.entries(pairs)) {
    out[k] = {n: list.length};
    for (const m of modes) { const rs = list.map(([a, b]) => planRoute(w, a, b, {mode: m})).filter(Boolean); out[k][m + 'Days'] = [Math.min(...rs.map(r => r.days)), Math.max(...rs.map(r => r.days))]; const xs = rs.map(r => r.time).filter(Number.isFinite).sort((x, y) => x - y); out[k][m] = xs.length ? [xs[Math.floor(xs.length * .1)], xs[xs.length >> 1], xs[Math.floor(xs.length * .9)]].map(v => Math.round(v * 100) / 100) : null; }
  }
  return out;
}
if (import.meta.url === 'file://' + process.argv[1]) for (const [k, v] of Object.entries(pacingTable())) console.log(k.padEnd(44), JSON.stringify(v));
