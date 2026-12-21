// Switch-off equivalence proof for mid-journey road encounters (lane #12). Runs one seeded world for N days through
// the real day tick (world.js tick), with player-controlled travellers setting out, arriving and answering arrival
// encounters, and prints a SHA-256 of the whole saved state. Uses only code that existed before lane #12, so the
// same script runs against the pre-lane tree and against this branch with ROAD_ENCOUNTERS_V2 off:
//   node scripts/lane12/road-equivalence.mjs <repoDir> [days]
// Equal hashes mean byte-for-byte equal world state. tests/road-encounters-v2.test.js imports simulate() too.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export const SECRET = 'lane12-equivalence-secret-0001';
export const NOW = Date.UTC(2026, 11, 21, 12); // fixed presence time: nothing in the run reads the wall clock for state

export async function simulate(repoDir, days = 30, {configure} = {}) {
  const at = f => import(pathToFileURL(resolve(repoDir, f)).href);
  const {seedWorld, tick} = await at('world.js'), {initializeStrategy} = await at('strategy.js'), {initializeGeography} = await at('geography.js');
  const X = await at('exploration.js'), {recordPresence} = await at('absence.js');
  configure?.(X);
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const players = ['region-5', 'region-1', 'region-3'].map((region, i) => {
    const a = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === region && !x.accountId).sort((p, q) => p.id < q.id ? -1 : 1)[0];
    const acct = 'acct-eq-' + i;
    Object.assign(a, {kind: 'player', accountId: acct, soldiers: 0, army: {}, food: 400, gold: 300});
    (w.accounts ??= {})[acct] = {id: acct, actorId: a.id};
    return a;
  });
  const log = [];
  for (let d = 0; d < days; d++) {
    for (const [i, a] of players.entries()) {
      if (!a.alive) continue;
      recordPresence(w, a.accountId, NOW);
      const v = X.explorationMap(w, a.id);
      if (v.encounter) { try { log.push(['answer', w.day, a.id, X.resolveEncounter(w, a.id, (d + i) % 2 ? 'listen' : 'continue').choice]); } catch (e) { log.push(['answer-refused', w.day, a.id, e.message]); } continue; }
      if (v.journey) continue;
      const options = [...v.neighborPlaces.map(p => p.id), ...v.places.filter(p => p.type === 'city' || p.type === 'village').map(p => p.id)].filter(id => id !== v.location).sort();
      if (!options.length) continue;
      const to = options[(d * 7 + i * 3) % options.length];
      try { const j = X.personalTravel(w, a.id, to); log.push(['travel', w.day, a.id, to, j.due ?? 0]); } catch (e) { log.push(['travel-refused', w.day, a.id, to, e.message]); }
    }
    tick(w, SECRET);
  }
  // Two things differ between two runs of the SAME code and are normalised: the tick's own wall-clock timings
  // (every "perf" record's *Ms fields) and records keyed by crypto.randomUUID(), renamed in order of first appearance.
  // Anything else shows.
  const ids = new Map(), timings = (k, v) => k === 'perf' && v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, /Ms$/.test(n) ? 0 : x])) : v;
  const state = JSON.stringify(w, timings).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, u => { if (!ids.has(u)) ids.set(u, 'uuid-' + ids.size); return ids.get(u); });
  return {days, day: w.day, hash: createHash('sha256').update(state).digest('hex'), bytes: state.length, journeys: log.filter(l => l[0] === 'travel').length, answers: log.filter(l => l[0] === 'answer').length, log};
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await simulate(process.argv[2] ?? '.', Number(process.argv[3] ?? 30));
  console.log(JSON.stringify({dir: resolve(process.argv[2] ?? '.'), days: r.days, day: r.day, hash: r.hash, bytes: r.bytes, journeys: r.journeys, answers: r.answers}));
}
