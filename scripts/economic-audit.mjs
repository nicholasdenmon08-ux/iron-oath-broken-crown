// Offline, seeded economic audit (never touches the live world or saves).
//   node scripts/economic-audit.mjs [days=730] [npcs=600] [seed=economic-audit-1] [--json out.json] [--perf]
// Records, at checkpoints: gold by holder kind, purse distribution (Gini, top 1 %), purses and net savings by
// economic archetype, market price index, enterprises, estates, and every gold flow by ledger reason, split into
// sources (into purses), transfers and sinks (out of purses). --perf skips the per-subsystem probes and reports only
// speed, as the overnight 10k figure did.
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {financialSnapshot} from '../alpha-integrity.js';
import {marketPrice} from '../economy.js';
import {archetypeIndex, ARCHETYPES} from '../economic-archetypes.js';

const args = process.argv.slice(2), take = f => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; };
const flag = f => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
const jsonOut = take('--json'), perf = flag('--perf');
const days = Number(args[0] ?? 730), npcs = Number(args[1] ?? 600), seed = args[2] ?? 'economic-audit-1';
const secret = createHash('sha256').update(seed).digest('hex');
const t0 = performance.now();
const w = initializeStrategy(seedWorld(npcs));
const seedMs = performance.now() - t0;

const adults = () => Object.values(w.actors).filter(a => a.alive && (a.kind === 'authority' || ((a.age ?? 0) >= 18 && ['npc', 'player'].includes(a.kind))));
const median = xs => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const gini = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length, sum = s.reduce((a, b) => a + b, 0); if (!n || !sum) return 0; let c = 0; s.forEach((x, i) => { c += (2 * (i + 1) - n - 1) * x; }); return +(c / (n * sum)).toFixed(3); };
const enterpriseCash = () => Object.values(w.enterprises?.records ?? {}).reduce((n, e) => n + (e.cash ?? 0), 0);
const cohort = Object.fromEntries(adults().map(a => [a.id, a.gold]));
const goods = ['food', 'wood', 'iron'];

function checkpoint() {
  const fin = financialSnapshot(w), people = adults(), kind = archetypeIndex(w), purses = people.filter(a => a.kind !== 'authority').map(a => a.gold); // distribution over people, not crowns
  const top = [...purses].sort((a, b) => b - a), total = purses.reduce((a, b) => a + b, 0);
  const byArch = {};
  for (const a of people) { const k = kind(a); (byArch[k] ??= {n: 0, gold: [], saved: []}); byArch[k].n++; byArch[k].gold.push(a.gold); if (a.id in cohort) byArch[k].saved.push(a.gold - cohort[a.id]); }
  const prices = Object.fromEntries(goods.map(g => { const ps = Object.values(w.regions).filter(r => r.market).map(r => marketPrice(r, g)); return [g, {avg: +(ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(2), min: Math.min(...ps), max: Math.max(...ps)}]; }));
  const stocks = Object.fromEntries(goods.map(g => [g, Object.values(w.regions).reduce((n, r) => n + (r.market?.[g] ?? 0), 0)]));
  const ent = Object.values(w.enterprises?.records ?? {}), cargo = Object.values(w.enterprises?.cargo ?? {});
  const estates = Object.values(w.estates?.records ?? {}), holders = {};
  for (const e of estates) holders[e.owner] = (holders[e.owner] ?? 0) + 1;
  return {
    day: w.day, trackedGold: fin.trackedTotal, untrackedEnterpriseCash: enterpriseCash() - (fin.balances.enterpriseCash ?? 0), balances: fin.balances,
    purses: {adults: people.length, total, gini: gini(purses), top1pct: +(top.slice(0, Math.max(1, Math.ceil(top.length / 100))).reduce((a, b) => a + b, 0) / Math.max(1, total)).toFixed(3), max: top[0] ?? 0, median: median(purses)},
    archetypes: Object.fromEntries(ARCHETYPES.map(k => { const x = byArch[k] ?? {n: 0, gold: [], saved: []}; return [k, {n: x.n, medianGold: median(x.gold), meanGold: x.n ? Math.round(x.gold.reduce((a, b) => a + b, 0) / x.n) : 0, medianSaved: median(x.saved), cohort: x.saved.length}]; })),
    prices, marketStock: stocks,
    enterprises: {active: ent.filter(e => e.status === 'active').length, total: ent.length, cargoSold: cargo.filter(c => c.status === 'sold').length, cargoHeld: cargo.filter(c => c.status === 'held').length, profit: ent.reduce((n, e) => n + (e.profit ?? 0), 0), branches: ent.reduce((n, e) => n + (e.branches?.length ?? 0), 0), contracts: Object.values(w.commerce?.contracts ?? {}).filter(c => c.status === 'active').length},
    estates: {count: estates.length, owners: Object.keys(holders).length, maxHeld: Math.max(0, ...Object.values(holders))},
    actorFood: Object.values(w.actors).reduce((n, a) => n + (a.food ?? 0), 0), maxActorFood: Math.max(...Object.values(w.actors).map(a => a.food ?? 0)),
    treasury: Object.values(w.regions).reduce((n, r) => n + r.treasury, 0), maxUnrest: Math.max(...Object.values(w.regions).map(r => r.unrest)),
  };
}

// Gold flows by ledger reason (integration ledger has serial ids; society ledger is read by day).
const flows = {}, byArchetype = Object.fromEntries(ARCHETYPES.map(k => [k, {actorDays: 0, inflow: 0, outflow: 0, named: {}}]));
const kindOf = ref => ref.split(':')[0];
let lastSerial = w.integration?.serial ?? 0, dayKind = archetypeIndex(w);
function readLedger() {
  for (const t of w.integration?.ledger ?? []) {
    if (t.id <= lastSerial) continue;
    const reason = String(t.reason ?? '?').replace(/[0-9]+/g, '#'), key = `${reason} [${kindOf(t.from)}→${kindOf(t.to)}]`;
    const f = flows[key] ??= {n: 0, gold: 0}; f.n++; f.gold += t.amount;
    for (const [ref, sign] of [[t.to, 1], [t.from, -1]]) { if (!ref.startsWith('actor:')) continue; const x = w.actors[ref.slice(6)]; if (!x) continue;
      const k = dayKind(x), n = byArchetype[k].named; n[reason] = (n[reason] ?? 0) + sign * t.amount; }
  }
  lastSerial = w.integration?.serial ?? lastSerial;
}
// Per-subsystem change of total purse gold and total treasury (sources vs sinks for players and NPCs).
const subsystem = {};
const purseTotal = () => { let n = 0; for (const a of Object.values(w.actors)) n += Number.isFinite(a.gold) ? a.gold : 0; return n; };
const treasuryTotal = () => Object.values(w.regions).reduce((n, r) => n + r.treasury, 0);

const series = [checkpoint()], marks = new Set([7, 30, 90, 180, 365, 540, 730, days]);
const start = performance.now(); let worst = 0, drift = 0;
const gold0 = series[0].trackedGold + series[0].untrackedEnterpriseCash;
for (let i = 0; i < days; i++) {
  const d0 = performance.now();
  if (perf) tick(w, secret);
  else {
    // Per-actor daily change by archetype: gross daily inflow and outflow (each person's day netted once).
    dayKind = archetypeIndex(w);
    const start0 = new Map(); for (const a of Object.values(w.actors)) if (a.alive && (a.kind === 'authority' || (a.age ?? 0) >= 18)) start0.set(a, a.gold);
    let p = purseTotal(), t = treasuryTotal(), e = enterpriseCash();
    tick(w, secret, name => {
      const p2 = purseTotal(), t2 = treasuryTotal(), e2 = enterpriseCash(), s = subsystem[name] ??= {purses: 0, treasury: 0, enterpriseCash: 0};
      s.purses += p2 - p; s.treasury += t2 - t; s.enterpriseCash += e2 - e; p = p2; t = t2; e = e2;
    });
    readLedger();
    for (const [a, g] of start0) { const k = dayKind(a), x = byArchetype[k], d = a.gold - g; x.actorDays++; if (d > 0) x.inflow += d; else x.outflow -= d; }
  }
  worst = Math.max(worst, performance.now() - d0);
  if (marks.has(w.day)) { const c = checkpoint(); series.push(c); drift = c.trackedGold + c.untrackedEnterpriseCash - gold0; if (!perf) console.error(`day ${w.day}: gold ${c.trackedGold}+${c.untrackedEnterpriseCash} gini ${c.purses.gini} food ${c.prices.food.avg} wood ${c.prices.wood.avg} iron ${c.prices.iron.avg} ent ${c.enterprises.active}`); }
}
const elapsed = performance.now() - start;
const mem = process.memoryUsage();
const summary = {seed, days, npcs, seedMs: Math.round(seedMs), msPerDay: Math.round(elapsed / days), daysPerSecond: +(days / (elapsed / 1000)).toFixed(2), worstDayMs: Math.round(worst), heapMB: Math.round(mem.heapUsed / 1048576), goldDrift: drift};
const out = {summary, series, byArchetype: Object.fromEntries(Object.entries(byArchetype).map(([k, v]) => [k, {...v, inflowPerDay: v.actorDays ? +(v.inflow / v.actorDays).toFixed(3) : 0, outflowPerDay: v.actorDays ? +(v.outflow / v.actorDays).toFixed(3) : 0, named: Object.fromEntries(Object.entries(v.named).map(([r, g]) => [r, +(g / Math.max(1, v.actorDays)).toFixed(4)]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 15))}])), flows: Object.fromEntries(Object.entries(flows).sort((a, b) => b[1].gold - a[1].gold)), subsystem: Object.fromEntries(Object.entries(subsystem).filter(([, v]) => v.purses || v.treasury || v.enterpriseCash).sort((a, b) => Math.abs(b[1].purses) - Math.abs(a[1].purses)))};
console.log(JSON.stringify(summary));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out, null, 1));
