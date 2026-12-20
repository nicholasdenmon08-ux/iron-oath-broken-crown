// Purchasing-power model for five economic archetypes over 7, 30, 90, 365 and 730 game days, from an
// economic-audit run (scripts/economic-audit.mjs --json). Writes data/economic-sim-summary.json (read by the
// catalogue) and prints the markdown tables used in docs/economic-audit.md.
//   node scripts/purchasing-power.mjs <audit.json> [--out data/economic-sim-summary.json] [--label after]
//
// Two measures for each archetype:
//  - gross income: the mean daily inflow per person of that archetype (each person's day netted once), × days;
//    for rulers (crowns) this is purse churn through mission escrow, not personal income;
//  - savings: the cohort's median purse change since day 0 at that checkpoint (what is left after living costs).
// Real time: world-clock.js advances one game day per real hour (DAY_MS = 3 600 000), so 7 game days are 7 real
// hours and 730 game days are about 30 real days.
import {readFileSync, writeFileSync} from 'node:fs';
import {DAY_MS} from '../world-clock.js';
import {ARCHETYPES, ARCHETYPE_LABELS} from '../economic-archetypes.js';

const args = process.argv.slice(2), opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : d; };
const out = opt('--out', null), label = opt('--label', 'run');
const run = JSON.parse(readFileSync(args[0], 'utf8'));
const HORIZONS = [7, 30, 90, 365, 730], hoursPerDay = DAY_MS / 3600000;
const BASKET = [['a week of food (7 units)', 7 * 3], ['arming sword', 40], ['home', 60], ['horse', 60], ['trading house', 100], ['farm', 120], ['shop', 180], ['ten levy soldiers', 500], ['estate', 400], ['branch + a year of upkeep', 100 + 52 * 3]].sort((a, b) => a[1] - b[1]);
const at = d => run.series.find(s => s.day === d) ?? run.series.filter(s => s.day <= d).at(-1);
const summary = {source: label, seed: run.summary.seed, npcs: run.summary.npcs, days: run.summary.days, clock: {realHoursPerGameDay: hoursPerDay}, archetypes: {}, horizons: {}, regionalPrices: {}};
for (const k of ARCHETYPES) {
  const b = run.byArchetype?.[k] ?? {inflowPerDay: 0, outflowPerDay: 0, named: {}};
  summary.archetypes[k] = {label: ARCHETYPE_LABELS[k], inflowPerDay: b.inflowPerDay, outflowPerDay: b.outflowPerDay, netPerDay: +(b.inflowPerDay - b.outflowPerDay).toFixed(3), namedFlowsPerDay: b.named};
}
// A ruler's personal purse here is a crown's, which only churns mission escrow. What a ruler commands is the regional
// treasury, so the ruler's income is the treasury's: all named flows into regions less those out, per region-day.
{
  const regions = 6, days = run.summary.days; // seedWorld always builds six regions
  let inflow = 0, outflow = 0;
  for (const [k, f] of Object.entries(run.flows ?? {})) { if (/\[actor→region\]$/.test(k)) inflow += f.gold; if (/\[region→actor\]$/.test(k)) outflow += f.gold; }
  if (inflow) summary.archetypes.ruler = {...summary.archetypes.ruler, inflowPerDay: +(inflow / days / regions).toFixed(3), outflowPerDay: +(outflow / days / regions).toFixed(3), netPerDay: +((inflow - outflow) / days / regions).toFixed(3), basis: 'regional treasury (named ledger flows per region-day)'};
}
for (const h of HORIZONS) {
  const s = at(h); if (!s) continue;
  summary.horizons[h] = {realTime: h * hoursPerDay < 48 ? `${h * hoursPerDay} hours` : `${(h * hoursPerDay / 24).toFixed(1)} days`, day: s.day,
    archetypes: Object.fromEntries(ARCHETYPES.map(k => { const a = s.archetypes[k], inc = summary.archetypes[k].inflowPerDay * h;
      return [k, {people: a.n, medianPurse: a.medianGold, medianSaved: a.medianSaved, grossIncome: Math.round(inc),
        affordableFromPurse: BASKET.filter(([, p]) => p <= a.medianGold).map(([n]) => n), affordableFromSavings: BASKET.filter(([, p]) => p <= a.medianSaved).map(([n]) => n)}]; }))};
}
const last = run.series.at(-1);
for (const g of ['food', 'wood', 'iron']) summary.regionalPrices[g] = {firstDay: run.series[0].prices[g], lastDay: last.prices[g]};
if (out) writeFileSync(out, JSON.stringify(summary, null, 1) + '\n');

// Markdown.
const md = [];
md.push(`### Income by archetype (${label}: ${run.summary.npcs} NPCs × ${run.summary.days} days, seed ${run.summary.seed})`, '', '| archetype | mean gross inflow / person-day | mean outflow | mean net | largest named flows (gold per person-day) |', '|---|---|---|---|---|');
for (const k of ARCHETYPES) { const a = summary.archetypes[k]; md.push(`| ${a.label} | ${a.inflowPerDay} | ${a.outflowPerDay} | ${a.netPerDay} | ${Object.entries(a.namedFlowsPerDay).slice(0, 4).map(([r, g]) => `${r} ${g}`).join('; ')} |`); }
md.push('', `### Purchasing power (${label})`, '', '| horizon (real time) | archetype | people | median purse | median saved since day 0 | gross income | affordable from purse |', '|---|---|---|---|---|---|---|');
for (const [h, x] of Object.entries(summary.horizons)) for (const k of ARCHETYPES) { const a = x.archetypes[k]; if (!a.people) continue; md.push(`| ${h} days (${x.realTime}) | ${ARCHETYPE_LABELS[k]} | ${a.people} | ${a.medianPurse} | ${a.medianSaved} | ${a.grossIncome} | ${a.affordableFromPurse.join(', ') || '—'} |`); }
console.log(md.join('\n'));
