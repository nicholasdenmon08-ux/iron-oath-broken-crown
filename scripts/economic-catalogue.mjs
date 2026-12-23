// Generates data/economic-catalogue.json from the code itself, so it cannot drift from the rules.
//   node scripts/economic-catalogue.mjs [--sim data/economic-sim-summary.json] [--out data/economic-catalogue.json]
//
// Structured entries are computed from exported constants and formulas (market price curve, recipes, estates,
// wardrobe, crafting, recruitment, healers, companions, hospitality, trading-house scale, wages, taxes, rewards).
// Every literal gold amount in server code is also listed (scripts/economic-sites.mjs) and must be described in
// SITE_NOTES below: tests/economic-catalogue.test.js fails when a new literal price appears without a note, or when
// a price changes and this file was not regenerated.
//
// Acquisition times use the purchasing-power model (scripts/purchasing-power.mjs → data/economic-sim-summary.json):
// the median daily gross inflow and net saving of each archetype in the 600-NPC, 730-day simulation.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {ROOT, scanSites} from './economic-sites.mjs';
import {SITE_NOTES} from './economic-site-notes.mjs';
import {MARKET_TARGETS, DEFAULT_MARKET_TARGET, unitPrice, marketQuote} from '../market-price.js';
import {recipes} from '../production-chain.js';
import {craftCatalog} from '../possessions.js';
import {WARDROBE} from '../apparel.js';
import {units} from '../world.js';
import {healers} from '../life.js';
import {species} from '../household.js';
import {catalog as missions} from '../catalog.js';
import {COMMERCE, freightCost, storageFee} from '../commerce.js';
import {CAPACITY, TERMS} from '../employment.js';
import {FEES as LIBRARY_FEES} from '../library.js';
import {DAY_MS} from '../world-clock.js';
import {LODGING} from '../lodging.js';
import {POSTS} from '../castles.js';
import {ARCHETYPES, ARCHETYPE_LABELS} from '../economic-archetypes.js';

const args = process.argv.slice(2), opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const simPath = opt('--sim', join(ROOT, 'data/economic-sim-summary.json')), out = opt('--out', join(ROOT, 'data/economic-catalogue.json'));
const sim = existsSync(simPath) ? JSON.parse(readFileSync(simPath, 'utf8')) : null;
const src = f => readFileSync(join(ROOT, f), 'utf8');
const literalTable = (file, name) => { const m = src(file).match(new RegExp(`const ${name}=(\\{[^;]*?\\});`)); return m ? Function(`return (${m[1]})`)() : null; };

// --- Structured entries ------------------------------------------------------------------------------------------
const income = sim?.archetypes ?? null; // {worker: {inflowPerDay, netPerDay, ...}}
function acquisition(price) {
  if (!income || !Number.isFinite(price) || price <= 0) return null;
  return Object.fromEntries(ARCHETYPES.map(k => {
    const x = income[k]; if (!x) return [k, null];
    const gross = x.inflowPerDay > 0 ? Math.ceil(price / x.inflowPerDay) : null, saved = x.netPerDay > 0 ? Math.ceil(price / x.netPerDay) : null;
    return [k, {grossIncomeDays: gross, savingDays: saved, realHoursAtSaving: saved, note: saved == null ? 'not reachable from savings at the simulated rate' : undefined}];
  }));
}
const entries = [];
const add = e => entries.push({...e, acquisition: e.acquisition ?? acquisition(e.price ?? e.basePrice)});

// Market goods (resources and processed goods): the one price curve for every trade.
const seedRegionPrices = sim?.regionalPrices ?? null;
for (const good of ['food', 'wood', 'iron', ...Object.keys(recipes)]) {
  const target = MARKET_TARGETS[good] ?? DEFAULT_MARKET_TARGET, atTarget = {market: {[good]: target}}, scarce = {market: {[good]: Math.floor(target / 10)}};
  const recipe = recipes[good];
  const inputCost = recipe ? Object.entries(recipe.input).reduce((n, [k, q]) => n + q * unitPrice(MARKET_TARGETS[k] ?? DEFAULT_MARKET_TARGET, MARKET_TARGETS[k] ?? DEFAULT_MARKET_TARGET), 0) : null;
  add({id: 'resource:' + good, category: recipe ? 'processed good' : 'resource', name: good,
    basePrice: unitPrice(target, target), priceRange: [2, 50], marketTarget: target,
    pricing: 'unit price ceil(5·target/(stock+target/4)) clamped to 2..50; lots priced unit by unit (market-price.js marketQuote); sale = price − 1',
    regionalPrices: seedRegionPrices?.[good] ?? null,
    purchase: {units10AtTarget: marketQuote(atTarget, good, 10), units100AtTarget: marketQuote(atTarget, good, 100), units10Scarce: marketQuote(scarce, good, 10)},
    resale: {units10AtTarget: marketQuote(atTarget, good, 10, false), units100AtTarget: marketQuote(atTarget, good, 100, false)},
    materials: recipe ? recipe.input : null, labour: recipe ? {profession: recipe.profession, actionsPerBatch: 1, batchOutput: recipe.output} : null,
    productionTime: recipe ? '1 process action (once per actor turn)' : good === 'food' ? 'harvest daily; market production daily (economy.js, layers.js)' : 'background extraction daily',
    supplyDemand: good === 'food' ? {marketProductionPerDay: 'workers/0.6 × 0.018 × harvest × fertility (economy.js) + population/100 (layers.js)', marketConsumptionPerDay: 'population/90 (economy.js) + population/120 (layers.js)'}
      : good === 'wood' ? {marketProductionPerDay: 'timber 5 (economy.js) + population/300 (layers.js)', marketConsumptionPerDay: '4 + population/400'}
      : good === 'iron' ? {marketProductionPerDay: 'background iron 2 + population/600', marketConsumptionPerDay: '2 + population/900'} : {marketProductionPerDay: 'player and NPC processing only', marketConsumptionPerDay: 'none'},
    scarcity: 'price doubles roughly when stock falls to a third of target; floor 2 at gluts',
    transport: {freight10: freightCost(10), freight100: freightCost(100), rule: 'first 20 units 1 per 5, then 1 per 8, per 3 road days, ÷ efficiency (commerce.js)'},
    storage: {per50UnitsWeek: 1, guildPer100UnitsWeek: 1, spoilagePerWeek: good === 'food' ? COMMERCE.FOOD_SPOILAGE : 0},
    profitability: recipe ? {inputsAtTarget: inputCost, outputAtTarget: recipe.output * (unitPrice(DEFAULT_MARKET_TARGET, DEFAULT_MARKET_TARGET) - 1), note: 'processed-goods markets start empty, so early batches sell high and saturate'} : {note: 'trade profit = price gap between markets − spread − freight − toll − storage'},
    source: recipe ? 'production-chain.js recipes' : 'market-price.js'});
}

// Property.
const estatePrices = literalTable('estates.js', 'prices'), estateRevenue = {home: 1, farm: 8, shop: 12, estate: 20};
for (const [kind, price] of Object.entries(estatePrices)) {
  const weekly = estateRevenue[kind], net = weekly - Math.floor(weekly * 5 / 100);
  add({id: 'property:' + kind, category: 'property', name: kind, price, purchase: {price, payee: 'region treasury'}, resale: {price: 'negotiated (advancement resale/purchase, same region)'},
    recurringIncome: {weeklyRevenue: weekly, estateTaxPercentDefault: 5, netWeekly: net, paidFrom: 'region treasury (only while it can pay)'},
    profitability: {paybackWeeks: Math.ceil(price / net), annualReturnPercent: Math.round(net * 52 / price * 100)}, supply: 'one of each kind per site, fiefdom or village place', source: 'estates.js'});
}

// Trading houses and economies of scale.
add({id: 'business:trading-house', category: 'business', name: 'Trading house', price: 100, purchase: {price: 100, payee: 'region treasury'}, resale: {price: 'shares sold by consent (offerShare/acceptShare)'},
  recurring: {seat: 0}, capacity: {staff: CAPACITY.enterprise, activeHousesPerOwner: 1}, source: 'enterprise.js'});
add({id: 'business:branch', category: 'business', name: 'Branch (second or further location)', price: COMMERCE.BRANCH_FEE, purchase: {price: COMMERCE.BRANCH_FEE, payee: 'branch region treasury'},
  recurring: {upkeepPerWeek: COMMERCE.BRANCH_UPKEEP, closesAfterUnpaidWeeks: 3}, capacity: {maxBranches: COMMERCE.MAX_BRANCHES}, benefit: 'warehouse; factor buys, ships, sells and fills contracts without the owner travelling', source: 'commerce.js'});
add({id: 'recurring:storage', category: 'recurring expense', name: 'Warehouse storage', price: 1, unit: 'per 50 units a week (guild members: per 100, plus 1 gold dues)', examples: {units100: storageFee(100, false), units100Guild: storageFee(100, true) + COMMERCE.GUILD_DUES}, source: 'commerce.js'});
add({id: 'service:freight', category: 'service', name: 'Freight', price: freightCost(10), unit: '10 units, 3 road days', examples: {units20: freightCost(20), units100: freightCost(100), units100Efficient: freightCost(100, 3, 1.5), units100SixDays: freightCost(100, 6)}, source: 'commerce.js'});
add({id: 'contract:market-supply', category: 'contract', name: 'Market supply contract', price: null, terms: {quantityPerWeek: [COMMERCE.CONTRACT_MIN, COMMERCE.CONTRACT_MAX], weeks: [1, COMMERCE.CONTRACT_WEEKS], price: 'average market quote of the whole volume at signing', penaltyShare: COMMERCE.CONTRACT_PENALTY, breachAfterMisses: COMMERCE.CONTRACT_MISSES, availability: 'only while that market is short of the good; one per region and good'}, source: 'commerce.js'});
add({id: 'tax:market-toll', category: 'tax', name: 'Market toll on enterprise sales', price: null, rate: 'region tax rate (default 5 %) of the sale', payee: 'the region where goods are sold', source: 'commerce.js marketToll'});

// Wages.
add({id: 'wage:subsistence', category: 'wage', name: 'Daily subsistence wage', price: 3, unit: 'gold a day at most', rule: 'one seventh of the treasury above its reserve, shared equally, max 3 (public-finance.js wagePlan)', payer: 'region treasury'});
add({id: 'wage:employment', category: 'wage', name: 'Employment wage (weekly)', price: null, rule: 'fair wage 3 + 2·tier + local demand/20, 1..100 a week (employment.js fairWage)', terms: TERMS, payer: 'employer purse or institution treasury'});
add({id: 'wage:professional', category: 'wage', name: 'Professional pay (careerTick)', price: null, rule: 'paid from the region treasury for each practised day; scales with level and local demand (professions.js)', simulatedPerDay: sim?.professionalPayPerDay ?? null});

// Taxes and recurring expenses.
add({id: 'tax:daily-purse', category: 'tax', name: 'Daily purse tax', price: null, rate: 'region tax/1000 of the purse a day (default 5 → 0.5 % a day)', payee: 'region treasury', source: 'world.js tick'});
add({id: 'tax:estate', category: 'tax', name: 'Estate tax', price: null, rate: 'estate tax rate (default 5 %) withheld from weekly estate revenue', source: 'estates.js'});
add({id: 'recurring:army-upkeep', category: 'recurring expense', name: 'Army upkeep', price: 1, unit: 'gold per soldier a day', payee: 'region treasury', source: 'world.js tick'});
add({id: 'recurring:household-food', category: 'recurring expense', name: 'Household food', price: null, rule: '1 food a week plus 1 per dependent child, bought at the market quote above the living reserve (livelihood.js)'});

// Items, services and other purchases.
for (const [type, t] of Object.entries(WARDROBE)) add({id: 'item:wardrobe:' + type, category: 'item', name: t.name, price: t.price, purchase: {price: t.price, payee: 'region market'}, resale: {price: null, note: 'no resale route'}, source: 'apparel.js'});
for (const [type, [profession, , material]] of Object.entries(craftCatalog)) add({id: 'item:crafted:' + type, category: 'item', name: type.replace(/_/g, ' '), basePrice: Math.max(10, marketQuote({market: {[material === 'iron' ? 'iron' : 'wood']: MARKET_TARGETS[material === 'iron' ? 'iron' : 'wood']}}, material === 'iron' ? 'iron' : 'wood', 3)),
  materials: {[material === 'iron' ? 'iron' : 'wood']: 3}, labour: {profession: 'artisan (crafter)', usedBy: profession, perDay: 1}, purchase: {price: 'max(10, market quote of 3 materials)', payee: 'region'}, resale: {price: null, note: 'no resale route'}, source: 'possessions.js'});
for (const [type, [perUnit, power, upkeep]] of Object.entries(units)) add({id: 'item:recruit:' + type, category: 'military', name: type, price: perUnit * 5, unit: 'per soldier', stats: {cost: perUnit, power, upkeep}, recurring: {upkeepPerDay: 1}, payee: 'region treasury', source: 'world.js units'});
for (const [type, h] of Object.entries(healers)) add({id: 'service:healer:' + type, category: 'service', name: type + ' healer', price: h.cost, source: 'life.js'});
for (const [type, s] of Object.entries(species)) add({id: 'item:companion:' + type, category: 'item', name: type, price: s.cost, recurring: {lifeYears: s.life}, source: 'household.js'});
const gatherings = literalTable('hospitality.js', 'types');
for (const [kind, [gold, food, trust]] of Object.entries(gatherings)) add({id: 'service:hospitality:' + kind, category: 'service', name: kind, price: gold, unit: 'plus 2 gold and 2 food a guest', materials: {food}, benefit: {trust}, reward: kind === 'tournament' ? {prize: 20, from: 'region treasury'} : null, source: 'hospitality.js'});
for (const [kind, l] of Object.entries(LODGING)) add({id: 'service:lodging:' + kind, category: 'service', name: l.label, price: l.price, unit: 'a night for each sleeper', materials: {food: l.food ?? 0}, benefit: {health: l.health}, payee: kind === 'castle' ? 'the host (0 for a welcome guest)' : 'region', source: 'lodging.js'});
for (const [role, p] of Object.entries(POSTS)) add({id: 'wage:castle:' + role, category: 'reward', name: p.title + ' (castle household)', price: p.wage, unit: 'a week', payer: 'the castle\u2019s lord, or the region treasury', source: 'castles.js'});
for (const [k, v] of Object.entries(LIBRARY_FEES)) add({id: 'service:library:' + k, category: 'service', name: 'Grand Library ' + k, price: v, source: 'library.js FEES'});

// Rewards.
const rewards = missions.map(m => m.reward?.gold ?? 0).filter(g => g > 0).sort((a, b) => a - b);
add({id: 'reward:missions', category: 'reward', name: 'Mission rewards', price: null, templates: missions.length, withGold: rewards.length, gold: {min: rewards[0], median: rewards[rewards.length >> 1], p90: rewards[Math.floor(rewards.length * .9)], max: rewards.at(-1)},
  rule: 'escrowed from the issuer when offered; paid once by outcome (success 100 %, partial or failure less), remainder back to the issuer (engine.js)'});
add({id: 'reward:estate-revenue', category: 'reward', name: 'Estate revenue', price: null, rule: 'weekly from the region treasury (see property:*)'});
add({id: 'reward:tournament', category: 'reward', name: 'Tournament prize', price: 20, payer: 'region treasury', note: 'hosting costs 50 gold + 2 a guest'});

// Literal sites.
const sites = scanSites();
const groups = {};
for (const [key, s] of Object.entries(sites)) {
  const g = s.file + '|' + s.context, note = SITE_NOTES[g];
  (groups[g] ??= {id: 'site:' + g, category: note?.[0] ?? 'UNREVIEWED', description: note?.[1] ?? 'UNREVIEWED: describe this price in scripts/economic-catalogue.mjs SITE_NOTES', literals: []}).literals.push({kind: s.kind, label: s.label || undefined, amount: s.literal, count: s.count});
}

const archetypeIncome = income ? Object.fromEntries(ARCHETYPES.map(k => [k, {label: ARCHETYPE_LABELS[k], ...income[k]}])) : null;
const doc = {
  generated: 'scripts/economic-catalogue.mjs (do not edit by hand)',
  clock: {gameDayMs: DAY_MS, realHoursPerGameDay: DAY_MS / 3600000, note: 'world-clock.js: one game day per real hour; 730 game days ≈ 30.4 real days'},
  simulation: sim ? {source: sim.source, npcs: sim.npcs, days: sim.days, seed: sim.seed} : null,
  archetypeIncome,
  counts: {entries: entries.length, siteGroups: Object.keys(groups).length, sites: Object.keys(sites).length},
  entries,
  codeSites: Object.values(groups).sort((a, b) => a.id.localeCompare(b.id)),
  siteKeys: Object.keys(sites).sort(),
};
writeFileSync(out, JSON.stringify(doc, null, 1) + '\n');
console.log(`catalogue: ${entries.length} entries, ${Object.keys(groups).length} literal price groups (${Object.keys(sites).length} sites) → ${out}`);
const unreviewed = Object.values(groups).filter(g => g.category === 'UNREVIEWED');
if (unreviewed.length) { console.error('UNREVIEWED:', unreviewed.map(g => g.id).join(', ')); process.exitCode = 1; }
