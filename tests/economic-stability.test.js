import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {financialSnapshot} from '../alpha-integrity.js';
import {budgetTick, wagePlan, treasuryReserve, treasuryGoal, affordable} from '../public-finance.js';
import {publicWorksTick, yieldOf, coppice, timberCut, isArid, dailyHarvest} from '../public-works.js';
import {provisionsTick} from '../provisions.js';
import {commerceTick} from '../layers.js';
import {livelihoodTick} from '../livelihood.js';
import {ecology} from '../ecology.js';
import {demographics} from '../demography.js';
import {fleetAction} from '../maritime.js';

const people = (n, extra = {}) => Object.fromEntries(Array.from({length: n}, (_, i) => [`p${i}`, {id: `p${i}`, kind: 'npc', alive: true, age: 30, regionId: 'r', gold: 0, soldiers: 0, ...extra}]));
// One kingdom with a steady weekly income and steady duties; returns the treasury after each week and the wages paid.
function years(treasury, income, duties, weeks) {
  const r = {id: 'r', population: 10000, treasury}, w = {day: 0, regions: {r}, actors: people(100)}, out = []; let wages = 0;
  for (let day = 1; day <= weeks * 7; day++) {
    budgetTick(w, day); const pay = wagePlan(w, day); let paid = 0; for (const a of Object.values(w.actors)) paid += pay(a);
    r.treasury -= paid; r.budget.wages += paid; wages += paid;
    if (day % 7 === 0) { r.treasury = Math.max(0, r.treasury + income - duties); out.push(r.treasury); }
  }
  return {out, wages, r};
}

test('a kingdom that earns more than its duties cost keeps a working treasury and still pays wages', () => {
  const {out, wages, r} = years(5000, 1600, 700, 104);
  assert.ok(Math.min(...out) > 5 * treasuryReserve(r), `lowest ${Math.min(...out)}`);
  assert.ok(wages > .8 * 900 * 104, `the surplus is paid out, not hoarded: ${wages}`);
  const poor = years(700, 1600, 700, 104); assert.ok(poor.out.at(-1) > .6 * treasuryGoal(poor.r), `a lean treasury recovers: ${poor.out.at(-1)}`);
});
test('duties above income are a real deficit: wages stop and the treasury falls', () => {
  const {out, r} = years(5000, 700, 900, 52); assert.ok(out.at(-1) < out[0] / 5, `${out[0]} -> ${out.at(-1)}`); assert.equal(r.budget.weekly, 0);
});
test('standing payments are met in full by a sound treasury and shrink with a poor one', () => {
  const r = {population: 10000, treasury: 2500, budget: {}}; assert.equal(affordable(r, 8), 8); r.treasury = 1250; assert.equal(affordable(r, 8), 4); r.treasury = 10; assert.equal(affordable(r, 8), 1); assert.equal(affordable(r, 0), 0);
});
test('a crown levy is paid from the treasury to the people; men a commander pays himself are not paid twice', () => {
  const mk = () => ({day: 7, treaties: {}, actors: {c: {id: 'c', kind: 'authority', alive: true, age: 40, regionId: 'r', gold: 0, soldiers: 900, recruitOrigins: {r: 900}}}, regions: {r: {id: 'r', realm: 'Ashford', population: 10000, foodDemand: 1000, foodSupply: 60000, treasury: 5000, tax: 0, unrest: 0, mobilizedPopulation: 900, market: {food: 1000, wood: 500, iron: 200}}}});
  const w = mk(), total = () => w.regions.r.treasury + (w.regions.r.demography?.purse ?? 0); publicWorksTick(w);
  assert.equal(w.regions.r.demography.week.mustered, 225); assert.equal(total(), 5000);
  const own = mk(); own.actors.c.kind = 'npc'; publicWorksTick(own); assert.equal(own.regions.r.demography.week.mustered, undefined);
  const broke = mk(); broke.regions.r.treasury = 100; publicWorksTick(broke); assert.equal(broke.regions.r.demography.week.unpaid, 125);
});
test('a commander\'s army pay goes to the soldiers\' households, not into the ruler\'s treasury', () => {
  const w = initializeStrategy(seedWorld(600)), a = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 18 && !a.accountId); a.gold = 500; a.soldiers = 40; a.army = {levy: 40};
  const gold = financialSnapshot(w).trackedTotal; tick(w, 'economic-stability-test-secret');
  const pay = w.integration.ledger.filter(t => t.reason === 'army upkeep' && t.from === 'actor:' + a.id); assert.equal(pay[0].amount, 40); assert.ok(pay.every(t => t.to === 'commons:' + a.regionId)); assert.equal(financialSnapshot(w).trackedTotal, gold);
});

test('wells and canals spare a dry kingdom part of a drought and change nothing elsewhere', () => {
  const dry = {realm: 'Yamamah', climate: 'arid'}, green = {realm: 'Ashford', climate: 'temperate', irrigation: 80};
  assert.ok(isArid(dry) && isArid({realm: 'Yamamah'}) && !isArid(green)); assert.equal(yieldOf(green, 45), 45); assert.equal(yieldOf(dry, 100), 100);
  assert.ok(yieldOf(dry, 45) > 45 && yieldOf({...dry, irrigation: 80}, 45) > yieldOf(dry, 45) + 20); assert.ok(yieldOf({...dry, irrigation: 80}, 45) < 90, 'a drought still hurts');
});
test('canals are dug by paid crews and silt up when nobody keeps them', () => {
  const r = {id: 'r', realm: 'Yamamah', climate: 'arid', population: 10000, foodDemand: 1000, foodSupply: 60000, treasury: 5000, tax: 5, unrest: 0, infrastructure: 60, market: {food: 1000, wood: 2000, iron: 200}}, w = {day: 0, treaties: {}, actors: {}, regions: {r}};
  const gold = () => r.treasury + (r.demography?.purse ?? 0); for (w.day = 7; w.day <= 28; w.day += 7) publicWorksTick(w);
  assert.equal(r.irrigation, 2); assert.equal(gold(), 5000); assert.ok(r.demography.works.crew >= 100 && r.market.wood < 2000);
  r.treasury = 0; r.demography.purse = 0; for (; w.day <= 56; w.day += 7) publicWorksTick(w); assert.equal(r.irrigation, 1);
});
test('a short kingdom buys grain ahead and pays with its iron; gold and goods are conserved, and war closes the road', () => {
  const mk = () => ({day: 7, actors: {}, treaties: {}, regions: {
    y: {id: 'y', realm: 'Yamamah', climate: 'arid', population: 10000, foodDemand: 1000, foodSupply: 20000, grainReserve: 0, treasury: 5000, neighbors: ['a'], market: {food: 2000, wood: 1500, iron: 3000}},
    a: {id: 'a', realm: 'Ashford', population: 10000, foodDemand: 1000, foodSupply: 200000, grainReserve: 14000, treasury: 5000, neighbors: ['y'], market: {food: 2000, wood: 1500, iron: 0}}}});
  const sum = w => ['food', 'iron', 'gold'].map(k => Object.values(w.regions).reduce((n, r) => n + (k === 'gold' ? r.treasury : (r.market[k] ?? 0) + (k === 'food' ? r.foodSupply + r.grainReserve : 0)), 0));
  const w = mk(), before = sum(w); provisionsTick(w); assert.deepEqual(sum(w), before);
  assert.ok(w.regions.y.trade.bought.food > 1000 && w.regions.y.trade.sold.iron >= 50, JSON.stringify(w.regions.y.trade)); assert.ok(w.regions.y.treasury >= treasuryReserve(w.regions.y));
  const lean = mk(); lean.regions.a.treasury = 2000; provisionsTick(lean); assert.ok(lean.regions.a.trade.bought.iron >= 25, 'a bare market is restocked even from a lean treasury'); assert.ok(lean.regions.a.treasury > 1500);
  const war = mk(); war.treaties['a:y'] = 'war'; provisionsTick(war); assert.equal(war.regions.y.trade, undefined);
});

test('iron comes out of the ground and wood out of the forest, in every market tick', () => {
  const w = initializeStrategy(seedWorld(600)); w.routes = {}; w.livelihood = {contracts: {}, serial: 0, lastDay: -1}; w.day = 7; w.actors = {}; const before = {};
  for (const r of Object.values(w.regions)) { r.mineralDeposit = {remaining: 5000, extracted: 0}; before[r.id] = r.market.iron; ecology(r); }
  commerceTick(w); livelihoodTick(w); const eaten = r => Math.floor(r.population / 900);
  for (const r of Object.values(w.regions)) { assert.ok(r.mineralDeposit.extracted > 0); assert.equal(r.market.iron, before[r.id] + r.mineralDeposit.extracted - eaten(r)); }
  for (const r of Object.values(w.regions)) { r.mineralDeposit.remaining = 0; r.market.iron = 100; } commerceTick(w); for (const r of Object.values(w.regions)) assert.ok(r.market.iron < 100, 'an empty mine gives nothing');
});
test('a stripped or closed forest yields less, and foresters leave it alone until it recovers', () => {
  const r = {id: 'r', population: 10000, unrest: 0, market: {}}, e = ecology(r), w = {day: 27, regions: {r}}, cap = e.capacity.forest;
  assert.equal(coppice(r), 1); e.forest = cap / 10; assert.ok(coppice(r) <= .25); assert.equal(timberCut(w, r), 0); e.policy.protectedForest = true; assert.equal(coppice(r), 0);
});
test('soldiers are not also farmers: a levy lowers the harvest by the hands it takes', () => {
  const r = {id: 'r', realm: 'Ashford', climate: 'temperate', population: 10000, foodDemand: 1000, foodSupply: 20000, unrest: 0, market: {}}, w = {day: 1, regions: {r}, actors: {}}, full = dailyHarvest(w, r);
  r.mobilizedPopulation = Math.floor(demographics(r).adults * .15); assert.ok(Math.abs(dailyHarvest(w, r) / full - .85) < .01);
});
test('a new fleet is crewed from the kingdom\'s own people, never from nowhere', () => {
  const w = initializeStrategy(seedWorld(600)), coast = Object.values(w.geography.places).find(p => p.terrain === 'coast').region, r = w.regions[coast], a = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 18 && a.regionId === coast);
  (w.warLedger ??= {}).ships = {[a.id]: 3}; a.gold = 1000; const d = demographics(r), was = d.adults, people = r.population; fleetAction(w, a.id, {action: 'create', ships: 2});
  assert.equal(d.adults, was - 20); assert.equal(r.population, people - 20); r.mobilizedPopulation = d.adults; assert.throws(() => fleetAction(w, a.id, {action: 'create', ships: 1}), /too few hands/);
});
