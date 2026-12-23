// Offline, seeded treasury audit (never touches the live world or saves).
//   node scripts/treasury-flows.mjs [days=365] [npcs=600] [--from=366] [--levy=0.15] [--tax=N] [--json out.json]
// Every change of every kingdom's treasury is attributed: by ledger reason where gold moved through transferGold, and by
// tick step where a subsystem changed the balance directly. Rows add up exactly to the change in the balance.
import {writeFileSync} from 'node:fs';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import {demographicCapacity, demographics, conditions} from '../demography.js';

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [days = 365, npcs = 600] = process.argv.slice(2).filter(a => !a.startsWith('--')).map(Number);
const w = initializeStrategy(seedWorld(npcs)), regions = Object.values(w.regions), flows = Object.fromEntries(regions.map(r => [r.id, {}]));
const levy = Number(opt.levy ?? 0);
if (opt.tax !== undefined) for (const r of regions) r.tax = Number(opt.tax);
// A standing levy raised from the kingdom's own adults under its crown, kept at the given share of all adults.
const keepLevy = () => { if (levy) for (const r of regions) { const a = w.actors[r.owner]; if (!a?.alive) continue; const n = Math.max(0, Math.floor(demographics(r).adults * levy) - (r.mobilizedPopulation ?? 0)); if (n) { r.mobilizedPopulation = (r.mobilizedPopulation ?? 0) + n; a.recruitOrigins ??= {}; a.recruitOrigins[r.id] = (a.recruitOrigins[r.id] ?? 0) + n; a.army ??= {}; a.army.levy = (a.army.levy ?? 0) + n; a.soldiers += n; } } };
const gold0 = financialSnapshot(w).trackedTotal, series = [], famine = Object.fromEntries(regions.map(r => [r.id, 0])); let seen = w.integration?.serial ?? 0;
for (let d = 1; d <= days; d++) {
  if (d === Number(opt.from)) for (const id in flows) flows[id] = {}; // count flows from this day only
  keepLevy(); let last = Object.fromEntries(regions.map(r => [r.id, r.treasury]));
  tick(w, 'treasury-flows-audit-secret', name => {
    const direct = {}; for (const r of regions) { direct[r.id] = r.treasury - last[r.id]; last[r.id] = r.treasury; }
    const ledger = w.integration?.ledger ?? [], add = (id, why, n) => { if (n) { const f = flows[id]; f[why] = (f[why] ?? 0) + n; } };
    let i = ledger.length; while (i > 0 && ledger[i - 1].id > seen) i--;
    for (const t of ledger.slice(i)) for (const [k, s] of [[t.from, -1], [t.to, 1]]) if (k.startsWith('region:')) { const id = k.slice(7); add(id, t.reason.split(':')[0], s * t.amount); direct[id] -= s * t.amount; }
    seen = w.integration?.serial ?? seen; for (const id in direct) add(id, 'direct: ' + name, direct[id]);
  });
  for (const r of regions) if (r.foodSupply < r.foodDemand) famine[r.id]++;
  if (d % 365 === 0 && days > 365) console.log(`year ${d / 365}: ` + regions.map(r => `${r.realm.slice(0, 4)} ${r.treasury}g ${r.population}p ${conditions(w, r).days}d`).join('  ') + ` gold ${financialSnapshot(w).trackedTotal}`);
  if (d === 1 || d % 30 === 0 || d === days) series.push({day: d, regions: regions.map(r => ({realm: r.realm, treasury: r.treasury, purse: r.demography?.purse ?? 0, population: r.population, unrest: r.unrest, foodDays: conditions(w, r).days, market: {...r.market}}))});
}
const kinds = {}; for (const a of Object.values(w.actors)) { const k = a.kind === 'authority' ? 'crowns and authorities' : 'named people'; kinds[k] = (kinds[k] ?? 0) + a.gold; }
const result = {days, npcs, levy, gold: [gold0, financialSnapshot(w).trackedTotal], auditOk: auditWorld(w).ok, balances: financialSnapshot(w).balances, holders: kinds, regions: regions.map(r => { const c = demographicCapacity(r), f = Object.entries(flows[r.id]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  return {id: r.id, realm: r.realm, treasury: r.treasury, purse: r.demography?.purse ?? 0, population: r.population, famineDays: famine[r.id], foodDays: conditions(w, r).days, unrest: r.unrest, workers: c.workers, mobilized: r.mobilizedPopulation ?? 0, trade: r.trade ?? null, budget: r.budget ?? null, irrigation: r.irrigation ?? null, market: r.market, income: f.filter(x => x[1] > 0).reduce((n, x) => n + x[1], 0), spending: -f.filter(x => x[1] < 0).reduce((n, x) => n + x[1], 0), flows: Object.fromEntries(f)}; }), series};
if (opt.json) writeFileSync(opt.json, JSON.stringify(result));
console.log(`day ${days}, ${npcs} named people, gold ${result.gold.join(' -> ')}, audit ${result.auditOk ? 'ok' : 'FAILED'}, balances ${JSON.stringify(result.balances)} ${JSON.stringify(kinds)}`);
for (const s of series.filter((_, i) => series.length < 14 || i % Math.ceil(series.length / 12) === 0)) console.log(`day ${s.day}: ` + s.regions.map(r => `${r.realm.slice(0, 4)} ${r.treasury}`).join('  '));
for (const r of result.regions) { console.log(`\n${r.realm}: treasury ${r.treasury} purse ${r.purse} pop ${r.population} famine ${r.famineDays}d food ${r.foodDays}d unrest ${r.unrest} workers ${r.workers} soldiers ${r.mobilized} in ${r.income} out ${r.spending} market ${JSON.stringify(r.market)}`);
  if (r.trade) console.log('  trade ' + JSON.stringify(r.trade) + ' wages/week ' + r.budget?.weekly); console.log('  ' + Object.entries(r.flows).slice(0, Number(opt.top ?? 14)).map(([k, n]) => `${k} ${n > 0 ? '+' : ''}${n}`).join('; ')); }
