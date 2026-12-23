// A population that works: harvests, homes, roads, ore, taxes and levies all draw on the same people, and gold only changes hands.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {demographics, demographicCapacity, demographicTick, migrationTick, demobilize} from '../demography.js';
import {publicWorksTick, dailyHarvest, labour, effort, worksReport, crewed} from '../public-works.js';
import {populationTick, stewardshipView} from '../population.js';
import {economicTick} from '../economy.js';
import {commerceTick} from '../layers.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
const gold = w => financialSnapshot(w).trackedTotal;
function world(x = {}) { const w = initializeStrategy(seedWorld(600)); w.sieges ??= {}; for (const r of Object.values(w.regions)) { demographics(r); r.weather = {harvest: 100}; } const r = w.regions['region-1']; Object.assign(r, {foodSupply: 40000, unrest: 0}, x); return {w, r}; }
const month = (w, n = 1) => { for (let i = 0; i < n * 4; i++) { w.day += 7; demographicTick(w); migrationTick(w); populationTick(w); publicWorksTick(w); } };

test('raising soldiers takes hands from the fields and shops, and sending them home gives them back', () => {
  const {w, r} = world(), a = w.actors['npc-1-0']; a.gold = 20000; const before = dailyHarvest(w, r), ore = crewed(w, r, 20), room = demographicCapacity(r).recruitable; recruit(w, a.id, 'levy', 1200);
  assert.equal(before - dailyHarvest(w, r), 1200 / .6 * .18); assert.ok(crewed(w, r, 20) < ore); assert.equal(demographicCapacity(r).recruitable, room - 1200); assert.throws(() => recruit(w, a.id, 'levy', 1), /cannot recruit/);
  assert.equal(worksReport(w, r).recruitCost, 30); a.regionId = 'region-1'; demobilize(w, a.id, 1200); assert.equal(dailyHarvest(w, r), before);
});
test('market goods follow the workforce', () => {
  const goods = mob => { const {w, r} = world(); r.mobilizedPopulation = mob; w.day = 1; const m = {...r.market}; commerceTick(w); economicTick(w); return ['food', 'wood', 'iron'].map(g => r.market[g] - m[g]); };
  const all = goods(0), few = goods(3000); for (let i = 0; i < 3; i++) assert.ok(few[i] < all[i], i + ': ' + few[i] + ' < ' + all[i]);
});
test('homes are built only with hands, gold and timber, and the builders leave the fields for that month', () => {
  const build = x => { const {w, r} = world({treasury: 5000}); demographics(r).housing = 10000; r.market.wood = 2000; Object.assign(r, x.r); Object.assign(w, x.w); month(w); return {w, r, d: r.demography}; };
  const ok = build({}); assert.ok(ok.d.works.homes > 100); assert.ok(ok.d.housing > 10000); assert.equal(ok.d.builders, ok.d.works.crew); assert.equal(demographicCapacity(ok.r).farmhands, demographicCapacity(ok.r).workers - ok.d.builders); assert.ok(ok.r.market.wood < 2000); assert.ok(ok.d.works.paid > 0);
  assert.match(build({r: {treasury: 0}}).d.works.why, /treasury/); const bare = build({r: {market: {food: 1000, wood: 40, iron: 0}}}); assert.equal(bare.d.works.homes, 0); assert.match(bare.d.works.why, /timber/); assert.equal(bare.r.infrastructure, 59, 'roads decay without upkeep');
  const siege = build({w: {sieges: {'region-1': {id: 'x', progress: 0}}}}); assert.equal(siege.d.works.homes, 0); assert.ok(siege.d.housing < 10000); assert.equal(labour(siege.w, siege.r), demographicCapacity(siege.r).workers / .6 * .5);
});
test('the common purse: wages in, taxes and purchases out, never a coin made, and heavy taxes defeat themselves', () => {
  const {w, r} = world(); const total = gold(w); for (const a of Object.values(w.actors)) if (a.regionId === 'region-1' && a.kind === 'npc') a.gold += 300; const all = gold(w); assert.ok(all > total); month(w, 3);
  assert.equal(gold(w), all); assert.ok(r.demography.purse > 0 && r.demography.week.taxed > 0 && r.demography.week.spent > 0); assert.equal(auditWorld(w).issues.length, 0); const hired = r.demography.week.hired; r.tax = 20; month(w); assert.ok(r.demography.week.hired < hired / 2);
});
test('overtaxed and besieged people leave; a prosperous kingdom draws them, and they bring their savings', () => {
  for (const x of [{r: {tax: 18}}, {w: {sieges: {'region-1': {id: 'x', progress: 0}}}}]) { const {w, r} = world(); for (const q of Object.values(w.regions)) { q.unrest = 5; q.foodSupply = 40000; } Object.assign(r, x.r); Object.assign(w, x.w); r.demography.purse = 1000; const people = () => Object.values(w.regions).reduce((s, q) => s + q.population - (q.demography.births - q.demography.deaths), 0); const n = people(), g = gold(w); month(w, 2); assert.ok(r.demography.emigrants > 0); assert.equal(people(), n); assert.equal(gold(w), g); }
});
test('effort follows need: scarce goods get more hands, full barns fewer', () => { assert.equal(effort(5, 14, 730), 1.2); assert.equal(effort(30, 14, 730), 1); assert.equal(effort(2000, 14, 730), .4); assert.ok(effort(300, 14, 730) < 1); });
test('the ruler sees people, work, food, recruits, homes and what holds building back; state survives a reload', () => {
  const {w, r} = world(); r.owner = 'npc-1-0'; month(w, 2); const v = stewardshipView(w, 'npc-1-0')[0].report; assert.equal(v.workforce.ordinary + v.workforce.builders + v.workforce.soldiers, v.people.adults); assert.ok(v.output.food > 0 && v.housing.room > 0 && v.works.crew > 0 && v.month.births > 0);
  const copy = JSON.parse(JSON.stringify(w)); assert.deepEqual(stewardshipView(copy, 'npc-1-0'), stewardshipView(w, 'npc-1-0')); month(w); month(copy); assert.deepEqual(copy.regions, w.regions, 'a reloaded world goes on exactly the same');
});
