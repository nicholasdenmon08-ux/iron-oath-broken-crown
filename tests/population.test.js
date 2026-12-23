// A living population: births, deaths, marriage, ageing, migration and war, with everybody counted once and nobody made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {demographics, demographicTick, migrationTick, reconcileMobilized, militaryDemographicLoss, households, joinPopulation} from '../demography.js';
import {placePopulations, populationTick, peopleAccount, stewardshipView, populationReport, placeView, apportion} from '../population.js';
import {holdingReportTick} from '../visibility.js';
import {siegeTick} from '../layers.js';
const total = o => Object.values(o).reduce((s, n) => s + n, 0);
const land = (x = {}) => ({id: 'r', realm: 'R', population: 10000, foodSupply: 40000, foodDemand: 1000, unrest: 30, tax: 5, infrastructure: 60, treasury: 0, ...x});
// food is held at a set number of days so that only the population moves
function years(r, n, days, more = {}) { const w = {day: 0, regions: {r}, actors: {}, ...more}; for (let i = 0; i < n * 365; i++) { w.day++; r.foodSupply = days * r.foodDemand; demographicTick(w); } return w; }
const rate = (r, k, n) => r.demography[k] / n / 10000 * 100;

test('ordinary years: about 4 in 100 are born, over 3 in 100 die, and the kingdom grows a little', () => {
  const r = land(); years(r, 5, 20); const b = rate(r, 'births', 5), d = rate(r, 'deaths', 5); assert.ok(b >= 3.5 && b <= 4.6, 'births ' + b); assert.ok(d >= 3 && d <= 4, 'deaths ' + d); assert.ok(b - d >= .5 && b - d <= 1.2, 'growth ' + (b - d));
  assert.equal(r.population, 10000 + r.demography.births - r.demography.deaths); assert.ok(r.demography.marriages > 0);
});
test('favourable conditions grow faster, within two in a hundred; famine, plague and siege shrink a kingdom, and it recovers', () => {
  const good = land({unrest: 0}), plain = land(); years(good, 5, 90); years(plain, 5, 20); assert.ok(good.population > plain.population); assert.ok((good.population / 10000) ** .2 <= 1.021);
  for (const [r, days, more, cause] of [[land(), .4, {}, 'hunger'], [land({plagueSeverity: 60}), 20, {}, 'sickness'], [land(), 20, {sieges: {r: {id: 'x'}}}, 'war']]) { const w = years(r, 2, days, more); assert.ok(r.population < 10000, cause + ' ' + r.population); assert.ok(r.demography.causes[cause] > 0, cause);
    const low = r.population; r.plagueSeverity = 0; delete w.sieges; for (let i = 0; i < 1095; i++) { w.day++; r.foodSupply = 60 * r.foodDemand; demographicTick(w); } assert.ok(r.population > low, 'recovers from ' + cause); }
});
test('children come of age, couples marry and are widowed, households follow, and a late step uses the days that passed', () => {
  const r = land(); demographics(r); const h = households(r); years(r, 10, 20); const d = r.demography; assert.equal(d.children + d.adults + d.elders, r.population); assert.ok(d.married <= d.adults && d.married % 2 === 0); assert.ok(households(r) > h);
  const a = land(), b = land(); const w = {day: 28, regions: {a, b: {...b, id: 'b'}}, actors: {}}; demographicTick(w); w.day = 84; w.regions.b.demography.lastDay = 56; demographicTick(w); assert.ok(a.demography.births > w.regions.b.demography.births * 1.3);
});
test('a million people cost no more than ten thousand', () => { const time = n => { const r = land({population: n, foodDemand: n / 10}), t = process.hrtime.bigint(); years(r, 20, 20); return Number(process.hrtime.bigint() - t); }; time(10000); assert.ok(time(2_000_000) < 20 * time(10000) + 5e7); });

test('migration moves people without losing any, across open borders but never to an enemy', () => {
  const mk = () => ({day: 28, actors: {}, treaties: {}, regions: {a: land({id: 'a', realm: 'A', foodSupply: 100, neighbors: ['b']}), b: land({id: 'b', realm: 'B', unrest: 5, neighbors: ['a']})}});
  const w = mk(); migrationTick(w); assert.ok(w.regions.b.population > 10000); assert.equal(w.regions.a.population + w.regions.b.population, 20000); assert.equal(w.regions.a.demography.emigrants, w.regions.b.demography.immigrants);
  const war = mk(); war.treaties['a:b'] = 'war'; migrationTick(war); assert.equal(war.regions.b.population, 10000);
});

function world() { const w = initializeStrategy(seedWorld(600)); for (const r of Object.values(w.regions)) demographics(r); w.sieges ??= {}; return w; }
test('settlements share the kingdom total exactly, move people among themselves, and survive a reload', () => {
  const w = world(), r = w.regions['region-1']; assert.equal(total(placePopulations(w, r)), 10000); assert.equal(r.demography.places, undefined, 'reading stores nothing');
  w.day = 28; w.castles = {'region-1-p0-c0-f0-fort': {posts: {steward: {id: 'npc-1-1'}}, condition: 80}}; demographicTick(w); populationTick(w); assert.equal(total(r.demography.places), r.population); const before = r.demography.places['region-1-p0-c0-f0'];
  for (let i = 0; i < 24; i++) { w.day += 28; r.foodSupply = 20000; demographicTick(w); populationTick(w); assert.equal(total(r.demography.places), r.population); }
  assert.ok(r.demography.places['region-1-p0-c0-f0'] > before, 'a kept castle draws people'); joinPopulation(r, -500); assert.equal(total(placePopulations(w, r)), r.population);
  const copy = JSON.parse(JSON.stringify(w)); assert.deepEqual(placePopulations(copy, copy.regions['region-1']), placePopulations(w, r)); assert.equal(placeView(w, 'region-1-p0-c0-f0-city').population, r.demography.places['region-1-p0-c0-f0-city'] - placeLoss(w, r));
  assert.deepEqual(apportion(10, [['a', 1], ['b', 1], ['c', 1]]), {a: 4, b: 3, c: 3});
});
const placeLoss = (w, r) => r.demography.places['region-1-p0-c0-f0-city'] - placePopulations(w, r)['region-1-p0-c0-f0-city'];

test('soldiers are counted once: raised from the adults, buried when they fall, home when their commander dies', () => {
  const w = world(), r = w.regions['region-1'], a = w.actors['npc-1-0'], b = w.actors['npc-1-1']; a.gold = b.gold = 5000; const people = peopleAccount(w, r); recruit(w, a.id, 'levy', 200); recruit(w, b.id, 'levy', 50);
  let p = peopleAccount(w, r); assert.equal(p.counted, 10000); assert.equal(p.workers, people.workers - 250); assert.equal(p.soldiers, 250); assert.equal(p.workers + p.soldiers + p.children + p.elders, p.counted);
  militaryDemographicLoss(w, a, 100); a.soldiers -= 100; p = peopleAccount(w, r); assert.equal(p.counted, 9960); assert.equal(p.wounded, 60); b.alive = false; w.day = 28; reconcileMobilized(w); assert.equal(peopleAccount(w, r).soldiers, 160, 'the dead lord’s levy went home');
});
test('men lost in a siege are lost to the kingdom that raised them', () => {
  const w = world(), a = w.actors['npc-1-0'], r = w.regions['region-1']; a.gold = 5000; recruit(w, a.id, 'levy', 400); a.regionId = 'region-2'; a.food = 100; w.treaties['region-1:region-2'] = 'war'; w.regions['region-2'].fortification = 1000;
  const d = w.actors['npc-2-0']; d.gold = 5000; recruit(w, d.id, 'levy', 100); d.soldiers = 0; d.army = {}; (w.warLedger ??= {captives: {}, garrisons: {}}).garrisons = {'region-2-p0-c0-f0-fort': {owner: d.id, units: {levy: 100}}}; w.warLedger.captives ??= {}; w.sieges['region-2'] = {id: a.id, progress: 0, tactic: 'assault'};
  siegeTick(w); const lost = 400 - a.soldiers; assert.ok(lost > 0); assert.equal(r.population, 10000 - Math.ceil(lost * .4)); assert.ok(w.regions['region-2'].population < 10000);
});

test('only rulers and their appointed stewards see the books, and a distant one sees the last report', () => {
  const w = world(), r = w.regions['region-1'], id = 'npc-1-0', a = w.actors[id]; w.day = 28; demographicTick(w); populationTick(w); assert.deepEqual(stewardshipView(w, id), []);
  w.governance = {appointments: {'region-1': {region: 'region-1', office: 'steward', ruler: r.owner, advisor: id, status: 'active'}}}; assert.equal(stewardshipView(w, id)[0].as, 'steward'); w.governance.appointments['region-1'].status = 'revoked'; assert.deepEqual(stewardshipView(w, id), []);
  r.owner = id; Object.assign(a, {kind: 'player', accountId: 'x'}); holdingReportTick(w); const v = stewardshipView(w, id)[0]; assert.equal(v.live, true); assert.equal(v.report.people.counted, r.population); assert.equal(v.largest[0].id, 'region-1-p0-c0-f0-city'); assert.equal(v.report.year.births, r.demography.births);
  const then = r.population; a.regionId = 'region-2'; r.demography.adults -= 1000; r.population -= 1000; const far = stewardshipView(w, id)[0]; assert.equal(far.live, false); assert.equal(far.report.people.counted, then); assert.deepEqual(far.largest, []); assert.ok(populationReport(w, r).people.counted < then);
});
