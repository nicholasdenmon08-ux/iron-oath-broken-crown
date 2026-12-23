// Offline: what a larger named population costs and how many castles its people can honestly staff. Never touches a live world.
//   node scripts/castle-staffing-bench.mjs <named people> [days=14]
import {performance} from 'node:perf_hooks';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {ROLES} from '../castles.js';
const n = Number(process.argv[2] ?? 600), days = Number(process.argv[3] ?? 14), t0 = performance.now();
const w = initializeStrategy(seedWorld(n)), seedMs = Math.round(performance.now() - t0), ms = [], steps = {};
for (let d = 0; d < days; d++) { const t = performance.now(); let last = t; tick(w, 'castle-staffing-bench-secret', k => { const now = performance.now(); steps[k] = (steps[k] ?? 0) + now - last; last = now; }); ms.push(performance.now() - t); }
const forts = Object.values(w.geography.places).filter(p => p.type === 'fortress'), staffed = Object.values(w.castles ?? {}), filled = staffed.reduce((s, c) => s + ROLES.filter(r => c.posts[r]).length, 0), sorted = [...ms].sort((a, b) => a - b);
console.log(JSON.stringify({asked: n, named: Object.values(w.actors).filter(a => a.alive && a.kind === 'npc').length, castles: forts.length, staffed: staffed.length, withSteward: staffed.filter(c => c.posts.steward).length, postsFilled: filled, wagesPerWeek: staffed.reduce((s, c) => s + ROLES.reduce((x, r) => x + (c.posts[r]?.wage ?? 0), 0), 0),
  seedMs, medianDayMs: Math.round(sorted[days >> 1]), worstDayMs: Math.round(sorted.at(-1)), heapMB: Math.round(process.memoryUsage().heapUsed / 1e6), saveMB: Math.round(JSON.stringify(w).length / 1e5) / 10, slowest: Object.entries(steps).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ' ' + Math.round(v / days) + 'ms/day')}));
