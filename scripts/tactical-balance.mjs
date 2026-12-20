#!/usr/bin/env node
// Outcome distribution of seeded AI-against-AI field battles across force ratios, terrains, compositions and
// leadership, river battles by ratio (round 2: crossings and the crossing deadline), and siege assaults by
// force ratio and the gate's state. Pure engine runs, so no world, server or clock is involved. Prints JSON.
//   scripts/heavy.sh node scripts/tactical-balance.mjs [--seeds 12]
import {createBattle, deploy, aiDeployment, resolveTurn, aiOrders, report} from '../tactical/engine.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const SEEDS = Number(arg('seeds', 12));
export const COMPOSITIONS = {
  balanced: {infantry: .35, spearmen: .2, archers: .25, cavalry: .1, levy: .1},
  foot: {infantry: .4, spearmen: .3, levy: .3},
  horse: {cavalry: .35, lightCavalry: .25, infantry: .25, archers: .15},
  archers: {archers: .45, crossbow: .15, spearmen: .25, levy: .15},
};
export const TERRAINS = ['plains', 'farmland', 'forest', 'mountains', 'river', 'coast'];
const groups = (prefix, total, comp, leadership) => Object.entries(comp).map(([type, f], i) => ({id: prefix + type, type, count: Math.max(1, Math.round(total * f)),
  commander: i === 0 ? {id: prefix + 'cmd', name: prefix + ' commander', leadership, heroicDeeds: leadership > 60 ? 5 : 0} : null}));

export const SIEGE_ATTACK = {infantry: .35, engineer: .1, archers: .25, spearmen: .2, levy: .1};
export const GARRISON = {archers: .33, spearmen: .42, levy: .25};
export function play({seed, terrainKind, ratio, compA, compB, leadA = 50, leadB = 50, base = 120, siege = null, supply = null}) {
  let s = createBattle({seed, terrainKind, siege, supply, sides: [groups('a-', Math.round(base * ratio), siege ? SIEGE_ATTACK : COMPOSITIONS[compA], leadA), groups('b-', base, siege ? GARRISON : COMPOSITIONS[compB], leadB)]});
  s = deploy(deploy(s, 0, aiDeployment(s, 0)), 1, aiDeployment(s, 1));
  while (s.status === 'active') s = resolveTurn(s, s.turn, aiOrders(s, 0), aiOrders(s, 1));
  const r = report(s);
  return {winner: s.winner, outcome: s.outcome, turns: s.turn - 1, conserved: r.every(x => x.initial === x.survivors + x.fallen + x.captured), lossRate: r.map(x => Math.round(100 * (x.fallen + x.captured) / x.initial))};
}

export function measure(seeds = SEEDS, extra = false) {
  const buckets = {};
  const add = (key, res) => { const b = buckets[key] ??= {n: 0, strongWin: 0, weakWin: 0, draw: 0, nightfall: 0, turns: 0, strongLoss: 0, weakLoss: 0, conserved: true};
    b.n++; b.turns += res.turns; b.conserved &&= res.conserved; if (res.winner === 0) b.strongWin++; else if (res.winner === 1) b.weakWin++; else b.draw++; if (res.outcome === 'nightfall') b.nightfall++; b.strongLoss += res.lossRate[0]; b.weakLoss += res.lossRate[1]; };
  for (const ratio of [1, 1.3, 1.6, 2]) for (const terrainKind of TERRAINS) for (const comp of Object.keys(COMPOSITIONS)) for (let i = 0; i < seeds; i++) {
    const opp = Object.keys(COMPOSITIONS)[(i + TERRAINS.indexOf(terrainKind)) % 4];
    add('ratio ' + ratio, play({seed: `bal-${ratio}-${terrainKind}-${comp}-${i}`, terrainKind, ratio, compA: comp, compB: opp}));
  }
  for (const terrainKind of TERRAINS) for (let i = 0; i < seeds; i++) add('led 80 vs 50 at 1:1', play({seed: `lead-${terrainKind}-${i}`, terrainKind, ratio: 1, compA: 'balanced', compB: 'balanced', leadA: 80, leadB: 50}));
  for (const terrainKind of TERRAINS) for (let i = 0; i < seeds; i++) add('terrain ' + terrainKind, play({seed: `ter-${terrainKind}-${i}`, terrainKind, ratio: 1.3, compA: 'balanced', compB: 'balanced'}));
  if (extra) {
    for (const ratio of [1, 1.3, 2]) for (const comp of Object.keys(COMPOSITIONS)) for (let i = 0; i < seeds * 2; i++) add('river ratio ' + ratio, play({seed: `riv-${ratio}-${comp}-${i}`, terrainKind: 'river', ratio, compA: comp, compB: Object.keys(COMPOSITIONS)[i % 4]}));
    // Siege assaults on a 60-man garrison: the gate fresh (100) or battered by the siege (40); a starving garrison.
    for (const ratio of [1.5, 2, 3]) for (const gateHp of [100, 40]) for (let i = 0; i < seeds * 2; i++) add('siege ' + ratio + ':1 gate ' + gateHp, play({seed: `sg-${ratio}-${gateHp}-${i}`, terrainKind: 'siege', ratio, base: 60, siege: {gateHp, ladders: true}}));
    for (let i = 0; i < seeds * 2; i++) add('siege 2:1 gate 100 starving garrison', play({seed: `sgs-${i}`, terrainKind: 'siege', ratio: 2, base: 60, siege: {gateHp: 100, ladders: true}, supply: [100, 10]}));
  }
  for (const b of Object.values(buckets)) { for (const k of ['turns', 'strongLoss', 'weakLoss']) b[k] = Math.round(b[k] / b.n); for (const k of ['strongWin', 'weakWin', 'draw', 'nightfall']) b[k] = Math.round(100 * b[k] / b.n); }
  return buckets;
}

if (import.meta.url === 'file://' + process.argv[1]) console.log(JSON.stringify(measure(SEEDS, true), null, 1));
