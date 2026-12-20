// Offline, seeded economy-health probe (never touches the live world or saves).
//   node scripts/economy-health.mjs [days=120] [npcs=3000] [seed=economy-health-1] [--json out.json]
// Per region and per day: food (granary/foodSupply, market food, grain reserve), treasury and unrest.
// Per subsystem (tick checkpoints): cumulative deltas of each quantity, so every source and sink is attributed.
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {financialSnapshot} from '../alpha-integrity.js';

const args = process.argv.slice(2), jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null;
const days = Number(args[0] ?? 120), npcs = Number(args[1] ?? 3000), seed = args[2] ?? 'economy-health-1';
const secret = createHash('sha256').update(seed).digest('hex');
// The live server runs initializeStrategy on every /state request (it sets region neighbours); match it unless --bare.
const bare = args.includes('--bare'); if (bare) args.splice(args.indexOf('--bare'), 1);
// --learned: adversarial stacking check. Every region holds level-100 agriculture and law works and every adult has
// level 100 in law, languages and military science, re-imposed at every checkpoint so knowledgeTick cannot lower it.
const learnedMode = args.includes('--learned'); if (learnedMode) args.splice(args.indexOf('--learned'), 1);
const saturate = w => { const k = w.knowledge ??= {}; k.regionLevels ??= {}; k.learning ??= {};
  for (const r of Object.values(w.regions)) k.regionLevels[r.id] = {...(k.regionLevels[r.id] ?? {}), agriculture: 100, law: 100};
  for (const a of Object.values(w.actors)) if (a.alive && (a.age ?? 0) >= 18) { const l = k.learning[a.id] ??= {}; l.fields = {...(l.fields ?? {}), law: 100, languages: 100, 'military-science': 100}; } };
const w = bare ? seedWorld(Number(args[1] ?? 3000)) : initializeStrategy(seedWorld(Number(args[1] ?? 3000))), regions = () => Object.values(w.regions);
const actorFood = () => { let n = 0; for (const a of Object.values(w.actors)) n += Number.isFinite(a.food) ? a.food : 0; return n; };
const snap = () => {
  const out = {gold: financialSnapshot(w).trackedTotal, actorFood: actorFood()};
  for (const r of regions()) out[r.id] = {food: r.foodSupply, market: r.market?.food ?? 0, reserve: r.grainReserve ?? 0, treasury: r.treasury, unrest: r.unrest};
  return out;
};
const attribution = {}; // subsystem -> {gold, actorFood, food, market, reserve, treasury, unrest}
const add = (name, k, d) => { if (!d) return; const a = attribution[name] ??= {}; a[k] = (a[k] ?? 0) + d; };
const series = [], start = performance.now(); let worst = 0;
const initial = snap();
for (let i = 0; i < days; i++) {
  let last = snap(); const t0 = performance.now();
  tick(w, secret, name => {
    if (learnedMode && (name === 'start' || name === 'knowledgeTick(w,secret)')) saturate(w);
    const now = snap();
    add(name, 'gold', now.gold - last.gold); add(name, 'actorFood', now.actorFood - last.actorFood);
    for (const r of regions()) for (const k of ['food', 'market', 'reserve', 'treasury', 'unrest']) add(name, k, now[r.id][k] - last[r.id][k]);
    last = now;
  });
  worst = Math.max(worst, performance.now() - t0);
  const s = snap();
  series.push({day: w.day, gold: s.gold, actorFood: s.actorFood, regions: regions().map(r => ({id: r.id, realm: r.realm, pop: r.population, demand: r.foodDemand,
    food: r.foodSupply, market: r.market?.food ?? 0, reserve: r.grainReserve ?? 0, treasury: r.treasury, unrest: r.unrest, harvest: r.weather?.harvest,
    fiscalPressure: r.fiscalPressure ?? 0}))});
}
const elapsed = performance.now() - start;
const table = (d) => regions().map(r => { const x = series[d - 1].regions.find(q => q.id === r.id); return `${r.realm.padEnd(10)} pop ${String(x.pop).padStart(6)} food ${String(x.food).padStart(7)} /dem ${String(x.demand).padStart(5)} market ${String(x.market).padStart(6)} reserve ${String(x.reserve).padStart(6)} treasury ${String(x.treasury).padStart(7)} unrest ${String(x.unrest).padStart(3)}`; }).join('\n');
for (const d of [1, 30, 60, 90, 120, 180, 365].filter(d => d <= days).concat(days % 30 ? [days] : [])) console.log(`--- day ${d}\n${table(d)}`);
const top = (k) => Object.entries(attribution).filter(([, v]) => v[k]).sort((a, b) => Math.abs(b[1][k]) - Math.abs(a[1][k])).slice(0, 12).map(([n, v]) => `  ${n}: ${v[k]}`).join('\n');
for (const k of ['gold', 'treasury', 'food', 'market', 'reserve', 'actorFood', 'unrest']) console.log(`=== ${k} by subsystem (cumulative, all regions)\n${top(k)}`);
const end = series.at(-1), famineDays = series.reduce((n, s) => n + s.regions.filter(r => r.food < r.demand).length, 0);
const summary = {seed, days, npcs, goldStart: initial.gold, goldEnd: end.gold, actorFoodStart: initial.actorFood, actorFoodEnd: end.actorFood,
  regionFamineDays: famineDays, emptyTreasuryDays: series.reduce((n, s) => n + s.regions.filter(r => r.treasury < 50).length, 0),
  unrestOver80Days: series.reduce((n, s) => n + s.regions.filter(r => r.unrest >= 80).length, 0),
  avgUnrestEnd: Math.round(end.regions.reduce((n, r) => n + r.unrest, 0) / end.regions.length), elapsedMs: Math.round(elapsed), msPerDay: Math.round(elapsed / days), worstDayMs: Math.round(worst)};
console.log(JSON.stringify(summary));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({summary, attribution, series}));
