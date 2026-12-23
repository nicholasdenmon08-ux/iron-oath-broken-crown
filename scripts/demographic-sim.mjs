#!/usr/bin/env node
// Isolated population and economy run over 1, 10 or 100 years: no server, no save, no named characters acting. It calls the
// game's own daily rules for weather, harvest, markets, granaries, births, migration and public works, so a century takes seconds.
//   node scripts/demographic-sim.mjs [years=100] [--people N] [--war] [--levy SHARE] [--json]
// --people: starting people per kingdom. --war: kingdom 1 is besieged in years 20-22. --levy: share of adults kept under arms from year 5.
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {economicTick} from '../economy.js';
import {commerceTick} from '../layers.js';
import {livelihoodTick} from '../livelihood.js';
import {provisionsTick} from '../provisions.js';
import {ecologyTick} from '../ecology.js';
import {mineralDiscoveryTick} from '../production-chain.js';
import {demographics, demographicTick, migrationTick} from '../demography.js';
import {populationTick, placePopulations} from '../population.js';
import {publicWorksTick, dailyHarvest} from '../public-works.js';
import {wagePlan, budgetTick} from '../public-finance.js';
import {transferGold} from '../integration.js';
import {regionalWeather} from '../weather.js';
import {financialSnapshot} from '../alpha-integrity.js';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : Number(args[i + 1]); };
const years = Number(args.find(a => /^\d+$/.test(a)) ?? 100), people = opt('--people', 10000), levy = opt('--levy', 0), war = args.includes('--war');
const w = initializeStrategy(seedWorld(600)); w.livelihood = {contracts: {}, serial: 0, lastDay: -1}; const R = Object.values(w.regions), folk = Object.values(w.actors).filter(a => a.kind === 'npc');
for (const r of R) if (people !== 10000) { r.population = people; r.foodDemand = people / 10; r.foodSupply = people / 2; r.treasury = people / 2; r.market.food = people / 10; }
const gold = financialSnapshot(w).trackedTotal, rows = [], show = new Set([1, 2, 5, 10, 20, 22, 25, 50, 75, 100, years]); let bad = 0;
const row = y => { const s = f => R.reduce((n, r) => n + (f(r) ?? 0), 0); rows.push({year: y, population: s(r => r.population), byKingdom: R.map(r => r.population).join(' '), foodDays: R.map(r => Math.floor((r.foodSupply + (r.grainReserve ?? 0)) / r.foodDemand)).join(' '), marketFood: s(r => r.market.food), wood: s(r => r.market.wood), iron: s(r => r.market.iron), treasury: s(r => r.treasury), purse: s(r => r.demography.purse), named: folk.reduce((n, a) => n + a.gold, 0), soldiers: s(r => r.mobilizedPopulation), housing: s(r => r.demography.housing), infrastructure: R.map(r => r.infrastructure).join(' '), treasuries: R.map(r => r.treasury).join(' '), irrigation: R[0].irrigation ?? 0}); };
for (let day = 1; day <= years * 365; day++) {
  if (war) { if (day === 20 * 365) w.sieges = {'region-1': {id: 'crown-0', progress: 0}}; if (day === 22 * 365) delete w.sieges['region-1']; }
  if (levy && day >= 5 * 365 && day % 28 === 0) for (const r of R) r.mobilizedPopulation = Math.floor(demographics(r).adults * levy);
  budgetTick(w, day); const wage = wagePlan(w, day); // the ordinary daily round of gold: wages out, taxes in
  for (const r of R) { r.weather = regionalWeather({day, regionId: r.id, climate: r.climate ?? (r.realm === 'Yamamah' ? 'arid' : 'temperate')}); r.foodSupply = Math.max(0, r.foodSupply + dailyHarvest(w, r) - r.foodDemand); r.unrest = Math.max(0, Math.min(100, r.unrest + (r.foodSupply < r.foodDemand ? 4 : -1) + (r.tax > 12 ? 2 : 0))); }
  for (const a of folk) { const r = w.regions[a.regionId], pay = Math.min(r.treasury, wage(a)); r.treasury -= pay; a.gold += pay; r.budget.wages += pay; const tax = Math.min(a.gold, Math.floor(a.gold * r.tax / 1000)); a.gold -= tax; r.treasury += tax; }
  w.day = day; ecologyTick(w); mineralDiscoveryTick(w); w.routes ??= {}; commerceTick(w); economicTick(w); if (day % 7 === 0) { w.livelihood.lastDay = -1; const keep = w.actors; w.actors = {}; livelihoodTick(w); w.actors = keep; }
  provisionsTick(w); demographicTick(w); migrationTick(w); populationTick(w); publicWorksTick(w);
  if (day % 28 === 0) for (const r of R) { const d = r.demography; if (d.children + d.adults + d.elders !== r.population || Object.values(placePopulations(w, r)).reduce((a, b) => a + b, 0) !== r.population) bad++; }
  if (day % 365 === 0 && show.has(day / 365)) row(day / 365);
}
const moved = R.map(r => ({kingdom: r.name, births: r.demography.births, deaths: r.demography.deaths, in: r.demography.immigrants ?? 0, out: r.demography.emigrants ?? 0, causes: r.demography.causes, forest: Math.round(r.ecology.forest), ore: r.mineralDeposit?.remaining, trade: r.trade ?? null, works: r.demography.works?.why ?? 'done'}));
const out = {years, people, levy, war, rows, kingdoms: moved, books: {populationMismatches: bad, goldBefore: gold, goldAfter: financialSnapshot(w).trackedTotal}};
if (args.includes('--json')) console.log(JSON.stringify(out, null, 1)); else { for (const r of rows) console.log(JSON.stringify(r)); for (const k of moved) console.log(JSON.stringify(k)); console.log(JSON.stringify(out.books)); }
