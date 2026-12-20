#!/usr/bin/env node
// NPC military life cost on the world tick: a seeded world, NPC lords of two realms at war with armies in the same
// kingdom, and a besieged town; runs npcWarTick for several days and reports battles fought and milliseconds.
//   scripts/heavy.sh node scripts/npc-war-perf.mjs [--days 10] [--lords 8]
import {seedWorld, recruit} from '../world.js';
import {declareWar} from '../strategy.js';
import {startSiege} from '../layers.js';
import {npcWarTick, npcWarState} from '../tactical/npc-war.js';
import {fieldBattleHeadless} from '../tactical/encounter.js';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? Number(process.argv[i + 1]) : d; };
export function stage({lords = 8, seed = 0} = {}) {
  const w = seedWorld(); declareWar(w, 'region-0', 'region-1');
  const mk = (id, region, kinds) => { const a = w.actors[id]; a.age = 30; a.gold = 5000; a.food = 200; for (const [k, n] of Object.entries(kinds)) if (n > 0) recruit(w, a.id, k, n); a.regionId = 'region-0'; return a; };
  const A = [], B = [];
  for (let i = 0; i < lords; i++) { A.push(mk('npc-0-' + (i + 1), 'region-0', {spear: 30 + 5 * (i % 3), archer: 15, levy: 20 + 7 * ((i + seed) % 4), heavyCavalry: i % 2 ? 8 : 0})); B.push(mk('npc-1-' + (i + 1), 'region-1', {sword: 20 + 4 * (i % 3), archer: 10, levy: 15, lightCavalry: i % 3 ? 6 : 0})); }
  return {w, A, B};
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const days = arg('days', 10), lords = arg('lords', 8);
  // 1) single headless battles
  const one = []; for (let i = 0; i < 12; i++) { const {w, A, B} = stage({lords: 1, seed: i}); const t = performance.now(); fieldBattleHeadless(w, A[0].id, B[0].id, 'perf-secret-' + i); one.push(performance.now() - t); }
  one.sort((a, b) => a - b);
  // 2) daily ticks in a crowded war zone
  const {w} = stage({lords}); const ticks = [];
  for (let d = 0; d < days; d++) { const t = performance.now(); npcWarTick(w, 'perf-secret'); ticks.push(performance.now() - t); w.day++; }
  const st = npcWarState(w), ev = {}; for (const e of st.log) ev[e.event] = (ev[e.event] ?? 0) + 1;
  ticks.sort((a, b) => a - b);
  console.log(JSON.stringify({headlessBattleMs: {median: +one[6].toFixed(1), max: +one.at(-1).toFixed(1)}, tickMs: {median: +ticks[Math.floor(days / 2)].toFixed(1), max: +ticks.at(-1).toFixed(1)}, perf: st.perf, events: ev}, null, 1));
}
