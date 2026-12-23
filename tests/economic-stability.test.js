import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {financialSnapshot} from '../alpha-integrity.js';
import {budgetTick, wagePlan, treasuryReserve, treasuryGoal, affordable} from '../public-finance.js';
import {publicWorksTick} from '../public-works.js';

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
