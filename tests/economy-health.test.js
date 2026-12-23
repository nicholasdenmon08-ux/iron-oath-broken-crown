import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick, death} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {provisionsTick} from '../provisions.js';
import {financialSnapshot} from '../alpha-integrity.js';
import {wagePlan, treasuryReserve, releaseGranary, MARKET_FOOD_TARGET} from '../public-finance.js';
import {newWorld, addActor} from '../engine.js';

const residents = (n, regionId = 'r') => Object.fromEntries(Array.from({length: n}, (_, i) => [`p${i}`, {id: `p${i}`, kind: 'npc', alive: true, regionId, gold: 0}]));

test('daily wages share the treasury above its reserve equally and never draw it below the reserve', () => {
  const w = {day: 5, regions: {r: {id: 'r', population: 10000, treasury: 500 + 7 * 25}}, actors: residents(10)};
  assert.equal(treasuryReserve(w.regions.r), 500);
  const pay = wagePlan(w), paid = Object.values(w.actors).map(a => pay(a));
  assert.equal(paid.reduce((n, x) => n + x, 0), 25); // pool = (675 - 500) / 7
  assert.ok(Math.max(...paid) - Math.min(...paid) <= 1, 'equal shares up to one coin');
  // The odd coins rotate with the day, so nobody is permanently last in line.
  const later = wagePlan(w, 6), paidLater = Object.values(w.actors).map(a => later(a));
  assert.notDeepEqual(paid, paidLater);
  // At or below the reserve nobody is paid from the treasury.
  w.regions.r.treasury = 499; const none = wagePlan(w);
  assert.ok(Object.values(w.actors).every(a => none(a) === 0));
  // Never more than the old 3-gold daily wage.
  w.regions.r.treasury = 1e6; const rich = wagePlan(w);
  assert.ok(Object.values(w.actors).every(a => rich(a) === 3));
});

test('a seeded world keeps every region treasury at or above its reserve after wages are paid', () => {
  const w = initializeStrategy(seedWorld(600));
  for (const r of Object.values(w.regions)) r.treasury = 700; // a lean treasury, as after a long run
  let before = {}, lowest = Infinity;
  for (let d = 0; d < 21; d++) tick(w, 'economy-health-test-secret', name => {
    if (name === 'start') before = Object.fromEntries(Object.values(w.regions).map(r => [r.id, r.treasury]));
    if (name !== 'regional and authority actions') return;
    // Wages are paid in this step; they may not take a treasury below its reserve (the old rule emptied it).
    for (const r of Object.values(w.regions)) { lowest = Math.min(lowest, r.treasury); assert.ok(r.treasury >= Math.min(before[r.id], treasuryReserve(r)), `${r.id} day ${w.day}: ${before[r.id]} -> ${r.treasury}`); }
  });
  assert.ok(lowest >= 500, `lowest treasury after wages ${lowest}`);
});

test('the granary releases only its surplus to the market and the food total is unchanged', () => {
  const r = {foodDemand: 100, foodSupply: 5000, market: {food: 200}};
  assert.equal(releaseGranary(r), 2 * MARKET_FOOD_TARGET - 200);
  assert.equal(r.foodSupply + r.market.food, 5200);
  assert.equal(r.market.food, 2 * MARKET_FOOD_TARGET);
  assert.equal(releaseGranary(r), 0, 'market already at its ceiling');
  const lean = {foodDemand: 100, foodSupply: 1500, market: {food: 0}};
  assert.equal(releaseGranary(lean), 100); // keeps 14 days of demand in the granary
  assert.equal(lean.foodSupply, 1400);
  const deficit = {foodDemand: 100, foodSupply: 900, market: {food: 0}};
  assert.equal(releaseGranary(deficit), 0);
});

test('weekly provisions conserve food across granary, reserve, market and neighbours', () => {
  const w = {day: 7, regions: {
    a: {id: 'a', foodDemand: 100, foodSupply: 50, grainReserve: 0, treasury: 1000, neighbors: ['b'], market: {food: 0}},
    b: {id: 'b', foodDemand: 100, foodSupply: 9000, grainReserve: 0, treasury: 0, neighbors: ['a'], market: {food: 0}}}};
  const food = () => Object.values(w.regions).reduce((n, r) => n + r.foodSupply + r.grainReserve + r.market.food, 0);
  const gold = () => Object.values(w.regions).reduce((n, r) => n + r.treasury, 0);
  const before = [food(), gold()];
  provisionsTick(w);
  assert.deepEqual([food(), gold()], before);
  assert.ok(w.regions.a.foodSupply > 50, 'deficit region bought relief');
  assert.ok(w.regions.b.market.food > 0, 'surplus region released grain to its market');
});

test('an heirless NPC\'s gold passes to the regional treasury; a player\'s is left untouched', () => {
  const w = newWorld(); w.regions.r = {id: 'r', treasury: 0, realm: 'A'};
  addActor(w, {id: 'old', kind: 'npc', realm: 'A', regionId: 'r', gold: 120, food: 0, soldiers: 0, age: 80});
  addActor(w, {id: 'pc', kind: 'player', realm: 'A', regionId: 'r', gold: 90, food: 0, soldiers: 0, age: 80});
  const total = () => w.actors.old.gold + w.actors.pc.gold + w.regions.r.treasury;
  death(w, 'old'); death(w, 'pc');
  assert.equal(w.regions.r.treasury, 120); assert.equal(w.actors.old.gold, 0); assert.equal(w.actors.pc.gold, 90);
  assert.equal(total(), 210);
});

// Explicit registry of the subsystems allowed to change the world's total food. Anything else that creates
// or destroys food fails this test; transfers (granary, reserve, market, households, regions) must net to zero.
const FOOD_SOURCES_AND_SINKS = new Set([
  'regional and authority actions', // harvest minus population consumption (world.js)
  'civilizationTick(w,secret)',     // seasonal gathering / storm losses
  'economicTick(w)',                // market production minus market consumption
  'layerTick(w)',                   // commerceTick market production and caravans
  'livelihoodTick(w)',              // regional specialty output
  'careerTick(w,secret,issue)',     // farmers' produce
  'autonomousProduction(w)',        // food used as a production input
  'productionTick(w)',              // production-chain deliveries and inputs
  'npcDecisions(w,secret)',         // food spent on missions and household eating
  'hospitalityTick(w)',             // feasts consume food
  'rowanDailyLife',                 // Rowan's own meals
  'planMerchantRoutes(w)',          // caravan provisions
  'strategyTick(w)',                // marching armies eat (food cost of a march)
  'castleTick',                     // a castle household eats from its stores; restocking only moves grain, counted below
  'propertyProductionTick(w)',      // worksite recipes turn granary food into household food at a ratio
  'businessTick(w,secret)',         // trading-house food spoils in warehouses and in transit, or is lost on the road (commerce.js)
]);

test('conservation over 21 days: gold is constant and food changes only through registered sources and sinks', () => {
  const w = initializeStrategy(seedWorld(600));
  const food = () => { let n = 0; for (const a of Object.values(w.actors)) n += a.food ?? 0; for (const r of Object.values(w.regions)) n += r.foodSupply + (r.grainReserve ?? 0) + (r.market?.food ?? 0);
    for (const c of Object.values(w.enterprises?.cargo ?? {})) if (c.good === 'food' && ['held', 'stored', 'shipping'].includes(c.status)) n += c.count; for (const c of Object.values(w.castles ?? {})) n += c.stores; return n; }; // trading-house cargo is a food store too
  const gold0 = financialSnapshot(w).trackedTotal, unexplained = {};
  for (let d = 0; d < 21; d++) {
    let last = food();
    tick(w, 'economy-health-test-secret', name => {
      const now = food();
      if (now !== last && !FOOD_SOURCES_AND_SINKS.has(name)) unexplained[name] = (unexplained[name] ?? 0) + now - last;
      last = now;
    });
    assert.equal(financialSnapshot(w).trackedTotal, gold0, `gold drifted on day ${w.day}`);
  }
  assert.deepEqual(unexplained, {}, 'food created or destroyed outside the registry');
});

test('a market that runs low buys spare granary grain from a neighbour, not from an enemy, conserving food and gold', () => {
  const mk = () => ({day: 7, treaties: {}, regions: {
    y: {id: 'y', foodDemand: 100, foodSupply: 300, grainReserve: 0, treasury: 500, neighbors: ['a'], market: {food: 50}},
    a: {id: 'a', foodDemand: 100, foodSupply: 2000, grainReserve: 1400, treasury: 0, neighbors: ['y'], market: {food: 2000}}}});
  const w = mk(), food = () => Object.values(w.regions).reduce((n, r) => n + r.foodSupply + r.grainReserve + r.market.food, 0);
  const gold = () => Object.values(w.regions).reduce((n, r) => n + r.treasury, 0), before = [food(), gold()];
  provisionsTick(w);
  assert.deepEqual([food(), gold()], before);
  assert.ok(w.regions.y.market.food >= MARKET_FOOD_TARGET / 2, `market restocked to ${w.regions.y.market.food}`);
  assert.ok(w.regions.a.foodSupply >= 14 * 100, 'the seller keeps two weeks of grain');
  assert.ok(w.regions.a.treasury > 0, 'the seller was paid');
  const war = mk(); war.treaties = {'a:y': 'war'}; provisionsTick(war);
  assert.equal(war.regions.y.market.food, 50, 'no trade with an enemy');
});

test('a hungry granary draws on its own reserve every day, not only on the weekly pass', () => {
  const w = {day: 9, regions: {y: {id: 'y', foodDemand: 100, foodSupply: 40, grainReserve: 500, treasury: 0, market: {food: 0}}}};
  provisionsTick(w);
  assert.equal(w.regions.y.foodSupply, 200); assert.equal(w.regions.y.grainReserve, 340);
  const fed = {day: 9, regions: {y: {id: 'y', foodDemand: 100, foodSupply: 150, grainReserve: 500, treasury: 0, market: {food: 0}}}};
  provisionsTick(fed); assert.equal(fed.regions.y.grainReserve, 500, 'untouched when tomorrow is covered');
});
