// Isolated, deterministic world soak with activity metrics (no server, no saves touched).
//   node scripts/world-metrics-soak.mjs [days=365] [npcs=600]
import {seedWorld, tick} from '../world.js';
import assert from 'node:assert/strict';

const days = Number(process.argv[2] ?? 365), npcs = Number(process.argv[3] ?? 600);
const checkpoints = new Set([1, 7, 30, 90, 180, 365, days]);
const w = seedWorld(npcs), started = Date.now(), out = [];
const sum = (xs, f) => xs.reduce((n, x) => n + (f(x) || 0), 0);

export function metrics(w) {
  const alive = Object.values(w.actors).filter(a => a.alive), adults = alive.filter(a => a.age >= 18);
  const armed = alive.filter(a => a.soldiers > 0 && a.kind !== 'crown');
  const routes = Object.values(w.routes ?? {});
  const institutions = Object.values(w.institutions?.records ?? {});
  return {
    day: w.day, alive: alive.length, adults: adults.length, married: alive.filter(a => a.spouse).length,
    armedActors: armed.length, soldiers: sum(armed, a => a.soldiers), crownSoldiers: sum(alive.filter(a => a.kind === 'crown'), a => a.soldiers),
    marching: Object.keys(w.travel ?? {}).length, sieges: Object.keys(w.sieges ?? {}).length,
    campaigns: Object.values(w.campaigns?.records ?? {}).filter(c => c.status === 'active').length,
    wars: Object.values(w.wars ?? w.diplomacy?.wars ?? {}).length,
    battles: (w.reports ?? []).filter(r => /battle|defeat|victor/i.test(r.text ?? '')).length,
    owners: [...new Set(Object.values(w.regions).map(r => r.owner))].length,
    routesTraveling: routes.filter(r => r.status === 'traveling').length, routesSold: routes.filter(r => r.status === 'sold').length, routesTotal: routes.length,
    institutions: institutions.length,
    actorGold: sum(alive, a => a.gold), regionTreasury: sum(Object.values(w.regions), r => r.treasury),
    actorFood: sum(alive, a => a.food), regionFood: sum(Object.values(w.regions), r => r.foodSupply),
    avgUnrest: Math.round(sum(Object.values(w.regions), r => r.unrest) / Object.keys(w.regions).length),
  };
}

for (let i = 0; i < days; i++) {
  tick(w, 'metrics-soak-fixed-seed');
  for (const a of Object.values(w.actors)) for (const k of ['gold', 'food', 'soldiers'])
    assert(Number.isFinite(a[k] ?? 0) && (a[k] ?? 0) >= 0, `day ${w.day}: ${a.id} invalid ${k}=${a[k]}`);
  if (checkpoints.has(w.day)) { const m = metrics(w); out.push(m); console.error(JSON.stringify(m)); }
}
console.log(JSON.stringify({passed: true, days, npcs, elapsedMs: Date.now() - started, checkpoints: out}));
