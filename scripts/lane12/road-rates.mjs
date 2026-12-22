// Observed mid-journey encounter rates (lane #12, approved rule 1) from a seeded simulation, switch ON with the
// approved 30% base and the adjustment weights in exploration.js ROAD_RATE. Players travel continuously through the
// real exploration tick; every stop is answered at once ("continue"), so holds do not shape the numbers.
//   node scripts/lane12/road-rates.mjs [journeys]
// Reports: eligible travel days (rolls), stops, observed stop rate, the mean adjusted rate the rolls used (expected),
// the rate by road class and territory, and the guards (double rolls, stops on an arrival day, active encounters).
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export async function observeRates(repoDir = '.', {journeys = 300, secret = 'lane12-rates-secret-0001', players = 12} = {}) {
  const at = f => import(pathToFileURL(resolve(repoDir, f)).href);
  const {seedWorld} = await at('world.js'), {initializeStrategy} = await at('strategy.js'), {initializeGeography} = await at('geography.js');
  const X = await at('exploration.js'), {recordPresence} = await at('absence.js');
  const NOW = Date.UTC(2026, 11, 21, 12);
  X.configureRoadEncounters({enabled: true, now: () => NOW});
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  const regions = Object.keys(w.regions).sort(), ps = [];
  for (let i = 0; i < players; i++) {
    const region = regions[i % regions.length];
    const a = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === region && !x.accountId && !x.soldiers).sort((p, q) => p.id < q.id ? -1 : 1)[Math.floor(i / regions.length)];
    Object.assign(a, {kind: 'player', accountId: 'acct-rate-' + i, soldiers: 0, army: {}, food: 100000, gold: 1000});
    (w.accounts ??= {})[a.accountId] = {id: a.accountId, actorId: a.id}; ps.push(a);
  }
  const out = {journeys: 0, eligibleDays: 0, stops: 0, sumRate: 0, doubleRolls: 0, arrivalDayStops: 0, maxActive: 0, byRoad: {}, byTerritory: {}};
  const bump = (o, k, stop, rate) => { const x = o[k] ??= {days: 0, stops: 0, sumRate: 0}; x.days++; x.stops += stop ? 1 : 0; x.sumRate += rate; };
  let n = 0;
  for (let guard = 0; out.journeys < journeys && guard < journeys * 20; guard++) {
    for (const a of ps) {
      recordPresence(w, a.accountId, NOW);
      const v = X.explorationMap(w, a.id);
      if (v.encounter) { if (v.encounter.road) X.roadEncounterAction(w, a.id, {choice: 'continue'}); else X.resolveEncounter(w, a.id, 'continue'); }
      if (w.exploration.journeys[a.id]) continue;
      const options = [...v.neighborPlaces.map(p => p.id), ...v.places.filter(p => ['city', 'village'].includes(p.type)).map(p => p.id)].filter(id => id !== v.location).sort();
      const to = options[(n++ * 7919) % options.length];
      try { X.personalTravel(w, a.id, to); out.journeys++; } catch {}
    }
    const before = Object.fromEntries(ps.map(a => [a.id, w.exploration.journeys[a.id]?.due]));
    w.day++; X.explorationTick(w, secret);
    for (const a of ps) {
      const j = w.exploration.journeys[a.id], enc = w.exploration.encounters[a.id];
      if (enc?.road && enc.day === w.day && before[a.id] != null && w.day >= before[a.id]) out.arrivalDayStops++;
      out.maxActive = Math.max(out.maxActive, enc ? 1 : 0);
      if (!j?.roadChecks || j.roadChecks.day !== w.day) continue;
      const steps = j.roadChecks.steps; if (new Set(steps).size !== steps.length) out.doubleRolls++;
      const {rate, factors} = X.roadRate(w, a.id, j), stop = !!(enc?.road && enc.day === w.day);
      out.eligibleDays++; out.sumRate += rate; if (stop) out.stops++;
      bump(out.byRoad, factors?.road ?? 'none', stop, rate); bump(out.byTerritory, factors?.territory < 1 ? 'wilderness' : 'settled', stop, rate);
    }
  }
  X.configureRoadEncounters({});
  const fmt = o => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, {days: x.days, stops: x.stops, observed: Math.round(x.stops / x.days * 1000) / 1000, expected: Math.round(x.sumRate / x.days * 1000) / 1000}]));
  return {journeys: out.journeys, days: w.day, eligibleDays: out.eligibleDays, stops: out.stops, observed: Math.round(out.stops / Math.max(1, out.eligibleDays) * 1000) / 1000,
    expected: Math.round(out.sumRate / Math.max(1, out.eligibleDays) * 1000) / 1000, doubleRolls: out.doubleRolls, arrivalDayStops: out.arrivalDayStops, maxActive: out.maxActive,
    byRoad: fmt(out.byRoad), byTerritory: fmt(out.byTerritory)};
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(await observeRates('.', {journeys: Number(process.argv[2] ?? 300)}), null, 1));
