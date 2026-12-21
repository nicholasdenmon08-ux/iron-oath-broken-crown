// How often do the PROVISIONAL lord-access thresholds (conversation-access.js: unrest >= UNREST_REFUSE, loyalty
// <= LOYALTY_REFUSE, vassal grievances) close a ruler's own lands on seeded worlds? (Owner, 2026-12-20: simulate
// 70 and report; keep provisional.) Each simulated day, for each region, a hypothetical ruler (an adult player
// citizen of that realm, made region owner only for the instant of the check and restored at once, so the
// simulation itself is never affected) asks to speak with a sample of the region's adult residents.
// Usage: node scripts/lord-access-sim.mjs [days=180]
import {seedWorld, tick} from '../world.js';
import {conversationAccess, UNREST_REFUSE, LOYALTY_REFUSE} from '../conversation-access.js';
import {residenceOf} from '../settlement-view.js';

export function simulate({actors = 600, secret = 'lord-access-simulation', days = 180, sample = 20} = {}) {
  const w = seedWorld(actors), codes = {}, unrest = [], loyalty = []; let checks = 0, regionDays = 0, closedRegionDays = 0;
  for (let d = 0; d < days; d++) {
    tick(w, secret);
    for (const r of Object.values(w.regions)) {
      regionDays++; unrest.push(r.unrest); loyalty.push(r.loyalty);
      const id = 'sim-ruler', owner = r.owner;
      w.actors[id] = {id, name: 'Ruler', kind: 'player', alive: true, age: 35, realm: r.realm, regionId: r.id, rank: 3, trust: {}, relationships: {}};
      r.owner = id;
      const people = Object.values(w.actors).filter(a => a.alive && a.kind === 'npc' && a.regionId === r.id && a.realm === r.realm && a.age >= 18).slice(0, sample);
      let refused = 0;
      for (const p of people) { const a = conversationAccess(w, id, p.id, {residence: residenceOf}); checks++; if (!a.allowed) { refused++; codes[a.code] = (codes[a.code] ?? 0) + 1; } }
      if (people.length && refused === people.length) closedRegionDays++;
      r.owner = owner; delete w.actors[id];
    }
  }
  const pct = (xs, q) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))];
  const refusedTotal = Object.values(codes).reduce((s, n) => s + n, 0);
  return {actors, secret, days, checks, refusalRate: +(refusedTotal / checks).toFixed(4), byCode: codes, regionDaysClosed: closedRegionDays, regionDays,
    unrest: {p50: pct(unrest, .5), p90: pct(unrest, .9), max: Math.max(...unrest), daysAtOrAbove: unrest.filter(u => u >= UNREST_REFUSE).length},
    loyalty: {p10: pct(loyalty, .1), min: Math.min(...loyalty), daysAtOrBelow: loyalty.filter(l => l <= LOYALTY_REFUSE).length}};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv[2] ?? 180);
  console.log(JSON.stringify({thresholds: {UNREST_REFUSE, LOYALTY_REFUSE}, runs: [
    simulate({days}), simulate({days, secret: 'lord-access-simulation-b'}), simulate({days, actors: 2000})]}, null, 1));
}
