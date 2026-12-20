// Economies of scale (commerce.js): branches, factors, shipments, storage, staff, guild warehouses and market
// supply contracts. Every test checks that gold is only moved, never made or lost, and that NPC owners use the
// same actions as players.
import test from 'node:test';
import assert from 'node:assert/strict';
import {enterpriseAction as act, commerceTick, enterpriseView} from '../enterprise.js';
import {COMMERCE, freightCost, scaleOf, shipmentRisk, storageFee, businessTick, autonomousCommerce} from '../commerce.js';
import {marketQuote} from '../market-price.js';

const actor = (id, region, gold = 2000, extra = {}) => ({id, name: id, kind: 'player', alive: true, age: 30, gold, regionId: region, ...extra});
function world() {
  return {day: 1, treaties: {}, actors: {a: actor('a', 'A'), d: actor('d', 'A', 0), x: actor('x', 'B', 0)},
    regions: {
      A: {id: 'A', owner: 'd', tax: 5, treasury: 5000, population: 10000, neighbors: ['B'], market: {food: 1500, wood: 800, iron: 400}},
      B: {id: 'B', owner: 'x', tax: 5, treasury: 5000, population: 10000, neighbors: ['A'], market: {food: 300, wood: 100, iron: 40}}}};
}
const gold = w => Object.values(w.actors).reduce((n, a) => n + a.gold, 0) + Object.values(w.regions).reduce((n, r) => n + r.treasury, 0) +
  Object.values(w.advancement?.guilds ?? {}).reduce((n, g) => n + g.treasury, 0);
const weeks = (w, n, secret = 'commerce-test-secret') => { for (let i = 0; i < 7 * n; i++) { w.day++; commerceTick(w, secret); } };

test('a branch lets a factor buy, ship and sell without the owner travelling, and every coin is accounted for', () => {
  const w = world(), a = w.actors.a, total = gold(w);
  const e = act(w, 'a', {action: 'found', name: 'House of A'});
  assert.throws(() => act(w, 'a', {action: 'openBranch', business: e.id}), /branch/); // already its seat
  a.regionId = 'B'; act(w, 'a', {action: 'openBranch', business: e.id}); a.regionId = 'A';
  assert.deepEqual(scaleOf(w, e).locations, ['A', 'B']);
  assert.equal(w.regions.B.treasury, 5100, 'charter fee to the branch region');
  const c = act(w, 'a', {action: 'buy', business: e.id, good: 'iron', count: 60});
  act(w, 'a', {action: 'store', business: e.id, cargo: c.id});
  assert.throws(() => act(w, 'a', {action: 'sell', business: e.id, cargo: c.id}), /another market/, 'cannot sell where it was bought');
  act(w, 'a', {action: 'ship', business: e.id, cargo: c.id, to: 'B'});
  assert.equal(c.status, 'shipping'); assert.ok(c.freight > 0);
  while (c.status === 'shipping') { w.day++; commerceTick(w, 'safe-road-secret-0000'); }
  assert.equal(c.status, 'stored', 'arrived (this seed does not lose it)'); assert.equal(c.location, 'B');
  const revenue = marketQuote(w.regions.B, 'iron', c.count, false);
  a.regionId = 'A'; act(w, 'a', {action: 'sell', business: e.id, cargo: c.id});
  assert.equal(c.status, 'sold'); assert.equal(c.toll, Math.floor(revenue * 5 / 100));
  assert.equal(c.profit, revenue - c.toll - c.cost - c.freight);
  assert.equal(gold(w), total, 'gold conserved');
});

test('bulk consignments cost less freight per unit, and staff efficiency lowers it further', () => {
  for (const n of [1, 5, 10, 19, 20]) assert.equal(freightCost(n), Math.ceil(n / 5), 'small lots keep the original rate');
  assert.ok(freightCost(100) / 100 < freightCost(20) / 20);
  assert.ok(freightCost(100, 6) > freightCost(100, 3), 'longer roads cost more');
  assert.ok(freightCost(100, 3, 1.5) < freightCost(100, 3, 1));
});

test('specialised staff raise the lot cap and efficiency, coopers halve spoilage and guards lower risk; all are on the payroll', () => {
  const w = world(), e = act(w, 'a', {action: 'found', name: 'House'});
  const base = scaleOf(w, e);
  assert.deepEqual([base.lotCap, base.efficiency, base.spoilage], [COMMERCE.LOT_CAP, 1, COMMERCE.FOOD_SPOILAGE]);
  const hire = (id, profession, xp) => { w.actors[id] = actor(id, 'A', 0, {professions: {[profession]: {active: true, xp}}}); (w.society ??= {employment: {contracts: {}}}).employment ??= {contracts: {}}; w.society.employment.contracts['k' + id] = {id: 'k' + id, employer: {type: 'enterprise', id: e.id}, worker: id, profession, status: 'active', wage: 5}; };
  hire('m1', 'merchant', 120); hire('m2', 'sailor', 0); hire('c1', 'artisan', 0); hire('g1', 'soldier', 200);
  const s = scaleOf(w, e);
  assert.equal(s.lotCap, COMMERCE.LOT_CAP + 2 * COMMERCE.LOT_PER_STAFF);
  assert.ok(s.efficiency > 1.3, `efficiency ${s.efficiency}`);
  assert.equal(s.spoilage, COMMERCE.FOOD_SPOILAGE / 2);
  assert.ok(shipmentRisk(w, e, 'A', 'B') < COMMERCE.SHIP_RISK);
  w.treaties['A:B'] = 'war';
  assert.ok(shipmentRisk(w, e, 'A', 'B') > COMMERCE.SHIP_RISK, 'war raises risk');
  // The larger lot is usable: 150 units in one order.
  assert.ok(act(w, 'a', {action: 'buy', business: e.id, good: 'food', count: 150}));
  assert.throws(() => act(w, 'a', {action: 'buy', business: e.id, good: 'food', count: 201}), /cargo unavailable/);
});

test('warehouses charge storage, guild members store at half rate and pay dues, food spoils, and branch upkeep is due weekly', () => {
  const w = world(), a = w.actors.a, e = act(w, 'a', {action: 'found', name: 'House'}), total = gold(w);
  a.regionId = 'B'; act(w, 'a', {action: 'openBranch', business: e.id}); a.regionId = 'A';
  const c = act(w, 'a', {action: 'buy', business: e.id, good: 'food', count: 100});
  act(w, 'a', {action: 'store', business: e.id, cargo: c.id});
  const g0 = a.gold, b0 = w.regions.B.treasury, a0 = w.regions.A.treasury;
  w.day = 6; weeks(w, 1);
  assert.equal(a0 + storageFee(100, false), w.regions.A.treasury, 'storage 1 per 50 units to the region');
  assert.equal(w.regions.B.treasury - b0, COMMERCE.BRANCH_UPKEEP);
  assert.equal(c.count, 100 - Math.floor(100 * COMMERCE.FOOD_SPOILAGE), 'food spoils in store');
  assert.equal(g0 - a.gold, storageFee(100, false) + COMMERCE.BRANCH_UPKEEP);
  w.advancement = {guilds: {'A:merchant': {region: 'A', profession: 'merchant', members: {a: {joined: 1}}, treasury: 0}}};
  const g1 = a.gold; weeks(w, 1);
  assert.equal(g1 - a.gold, storageFee(c.count, true) + COMMERCE.GUILD_DUES + COMMERCE.BRANCH_UPKEEP);
  assert.equal(w.advancement.guilds['A:merchant'].treasury, COMMERCE.GUILD_DUES);
  assert.equal(gold(w), total);
});

test('three unpaid weeks close a branch; its factor sells what it can and returns the rest to the owner', () => {
  const w = world(), a = w.actors.a, e = act(w, 'a', {action: 'found', name: 'House'});
  a.regionId = 'B'; act(w, 'a', {action: 'openBranch', business: e.id});
  const c = act(w, 'a', {action: 'buy', business: e.id, good: 'wood', count: 20}); act(w, 'a', {action: 'store', business: e.id, cargo: c.id});
  a.regionId = 'A'; w.actors.d.gold += a.gold; a.gold = 0; const total = gold(w); w.day = 6; weeks(w, 3);
  assert.equal(e.branches[0].status, 'closed');
  assert.equal(c.status, 'held', 'goods bought in B cannot be sold back into B by the factor; they return to the owner');
  assert.equal(gold(w), total);
});

test('a supply contract only serves a short market, at the average price of its whole volume, first come; misses cost a penalty', () => {
  const w = world(), a = w.actors.a, e = act(w, 'a', {action: 'found', name: 'House'}), total = gold(w);
  a.regionId = 'B'; act(w, 'a', {action: 'openBranch', business: e.id}); a.regionId = 'A';
  assert.throws(() => act(w, 'a', {action: 'contract', business: e.id, region: 'A', good: 'iron', quantity: 10, weeks: 4}), /not short/);
  const volume = 40, k = act(w, 'a', {action: 'contract', business: e.id, region: 'B', good: 'iron', quantity: 10, weeks: 4});
  assert.equal(k.price, Math.floor(marketQuote(w.regions.B, 'iron', volume, false) / volume));
  assert.ok(k.price < marketQuote(w.regions.B, 'iron', 1, false), 'the locked price prices in the saturation');
  assert.throws(() => act(w, 'a', {action: 'contract', business: e.id, region: 'B', good: 'iron', quantity: 10, weeks: 4}), /already holds/);
  // Goods bought in B itself cannot fill a B contract.
  a.regionId = 'B'; const local = act(w, 'a', {action: 'buy', business: e.id, good: 'iron', count: 10}); act(w, 'a', {action: 'store', business: e.id, cargo: local.id}); a.regionId = 'A';
  w.day = 14; businessTick(w, 's');
  assert.equal(k.missed, 1); assert.ok(k.penalties > 0);
  // Supply from A, shipped to B, then deliveries succeed.
  const c = act(w, 'a', {action: 'buy', business: e.id, good: 'iron', count: 40, at: 'A'});
  assert.equal(c.status, 'stored'); act(w, 'a', {action: 'ship', business: e.id, cargo: c.id, to: 'B'});
  while (c.status === 'shipping') { w.day++; businessTick(w, 'safe-road-secret-0000'); }
  const before = w.regions.B.market.iron;
  for (let i = 0; i < 40 && k.status === 'active'; i++) { w.day++; businessTick(w, 'safe-road-secret-0000'); }
  assert.equal(k.status, 'fulfilled'); assert.equal(k.delivered, 4);
  assert.ok(w.regions.B.market.iron >= before + 30, 'the market received the goods');
  assert.equal(gold(w), total);
  assert.ok(enterpriseView(w, 'a').contracts.some(x => x.id === k.id));
});

test('NPC owners use the same actions: a rich NPC house opens a branch where it stands, contracts with that short market and supplies it from its seat', () => {
  const w = world(), a = w.actors.a; a.kind = 'npc'; a.gold = 3000;
  const e = act(w, 'a', {action: 'found', name: 'NPC House'}), total = gold(w);
  a.regionId = 'B'; w.day = 7; autonomousCommerce(w, (id, b) => act(w, id, b));
  assert.equal(e.branches?.length, 1, 'opened a branch where it stood');
  const k = Object.values(w.commerce.contracts)[0];
  assert.deepEqual([k?.region, k?.business, k?.status], ['B', e.id, 'active'], 'a supply contract with the short market');
  const moving = Object.values(w.enterprises.cargo).filter(c => c.status === 'shipping');
  assert.equal(moving.length, 1); assert.equal(moving[0].origin, 'A'); assert.equal(moving[0].to, 'B'); assert.equal(moving[0].good, k.good);
  for (let i = 0; i < 40; i++) { w.day++; commerceTick(w, 'safe-road-secret-0000'); }
  assert.ok(k.delivered >= 1, 'deliveries made');
  assert.equal(gold(w), total);
});
test('no billing tier changes any economic quantity', async () => {
  const {readFileSync} = await import('node:fs');
  for (const f of ['market-price.js', 'economy.js', 'commerce.js', 'enterprise.js', 'production-chain.js', 'estates.js', 'employment.js', 'livelihood.js', 'fiscal.js', 'public-finance.js'])
    assert.ok(!/billing|patron'|royal'|entitlement/.test(readFileSync(new URL('../' + f, import.meta.url), 'utf8')), f + ' reads billing state');
});
