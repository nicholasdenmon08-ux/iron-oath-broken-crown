// Isolated travel balance measurement (no server, no saves). Prints journey-time distributions for the
// road-network planner so speed constants in travel-network.js can be checked against the old fixed rule
// (1 day inside a kingdom, 3 days to a neighbouring kingdom, armies 2 days kingdom to kingdom).
// Usage: node scripts/travel-balance.mjs [--samples 400]
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {planRoute, seatOf, transport} from '../travel-network.js';

const n = Number(process.argv[process.argv.indexOf('--samples') + 1]) || 400;
const t0 = performance.now();
const w = initializeStrategy(seedWorld(600)), g = initializeGeography(w);
transport(w); const built = performance.now() - t0;
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const places = Object.values(g.places).filter(p => ['village', 'city', 'fortress', 'religious', 'fiefdom'].includes(p.type));
const byRegion = r => places.filter(p => p.region === r);
const pct = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const report = (label, xs) => console.log(label.padEnd(44), 'p10', pct(xs, .1), ' median', pct(xs, .5), ' p90', pct(xs, .9), ' max', Math.max(...xs), ' n', xs.length);
function setWeather(season, condition, travel) { for (const r of Object.values(w.regions)) r.weather = {...r.weather, season, condition, travel}; }
const times = [];
for (const [label, season, condition, travel] of [['clear spring', 'spring', 'clear', 100], ['clear summer', 'summer', 'clear', 100], ['winter snow', 'winter', 'snow', 70]]) {
  setWeather(season, condition, travel);
  const inside = [], kingdomStart = [], neighbour = [], army = [], caravan = [];
  for (let i = 0; i < n; i++) {
    const r = pick(Object.keys(w.regions)), list = byRegion(r), a = pick(list), b = pick(list);
    const s = performance.now(); const route = planRoute(w, a.id, b.id); times.push(performance.now() - s);
    if (route) inside.push(route.days);
    const k = planRoute(w, r, pick(list).id); if (k) kingdomStart.push(k.days);
  }
  for (const r of Object.values(w.regions)) for (const q of r.neighbors ?? []) {
    const f = planRoute(w, seatOf(w, r.id), seatOf(w, q)); if (f) neighbour.push(f.days);
    const m = planRoute(w, seatOf(w, r.id), seatOf(w, q), {mode: 'army', party: 100}); if (m) army.push(m.days);
    const c = planRoute(w, seatOf(w, r.id), seatOf(w, q), {mode: 'caravan', party: 30}); if (c) caravan.push(c.days);
  }
  console.log('\n' + label);
  report('personal, two settlements in one kingdom', inside);
  report('personal, from kingdom (no place) to settlement', kingdomStart);
  report('personal, capital to neighbouring capital', neighbour);
  report('army, capital to neighbouring capital', army);
  report('caravan, capital to neighbouring capital', caravan);
}
console.log('\nnetwork build ' + Math.round(built) + ' ms; route planning median ' + pct(times, .5).toFixed(1) + ' ms, p99 ' + pct(times, .99).toFixed(1) + ' ms');
