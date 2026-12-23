// Circulation (CLIVE-CONTINUATION-131): buyers pay sellers, and houses and fiefs spend what they pile up. Gold only changes hands.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {transferGold} from '../integration.js';
import {financialSnapshot} from '../alpha-integrity.js';
import {canPay, marketFunds, payMerchant, PEOPLE_SHARE} from '../market-funds.js';
import {treasuryGoal} from '../public-finance.js';
import {HOUSE, institutionUpkeep} from '../institutions.js';

const secret = 'economic-circulation-secret';
const world = (days = 8) => { const w = initializeStrategy(seedWorld(600)); for (let i = 0; i < days; i++) tick(w, secret); return w; };
const total = w => financialSnapshot(w).trackedTotal;

test('the people pay the merchant first, the treasury the rest, and no gold is made or lost', () => {
  const w = world(), r = w.regions['region-1'], a = Object.values(w.actors).find(x => x.kind === 'npc' && x.alive);
  r.demography.purse = 100; const before = total(w), gold = a.gold, treasury = r.treasury, own = 100 * PEOPLE_SHARE;
  payMerchant(w, r, a.id, own + 40, 'test sale');
  assert.equal(r.demography.purse, 100 - own); assert.equal(r.treasury, treasury - 40); assert.equal(a.gold, gold + own + 40); assert.equal(total(w), before);
});

test('a poor kingdom keeps the last quarter of its goal: the sale is refused and nothing moves', () => {
  const w = world(), r = w.regions['region-1'], a = Object.values(w.actors).find(x => x.kind === 'npc' && x.alive);
  r.treasury = Math.floor(treasuryGoal(r) / 4) + 10; r.demography.purse = 0; assert.equal(marketFunds(r), 10); assert.ok(canPay(r, 10)); assert.ok(!canPay(r, 11));
  const gold = a.gold, treasury = r.treasury; assert.throws(() => payMerchant(w, r, a.id, 11, 'test sale'), /cannot pay/);
  assert.equal(a.gold, gold); assert.equal(r.treasury, treasury);
});

test('a house led by an autonomous character spends above its reserve on its people; a player\'s house and the Grand Library do not', () => {
  const w = world(60), houses = Object.values(w.institutions.records).filter(i => !i.closed);
  const i = houses.find(x => !x.canonicalLibrary && w.actors[x.leader]?.kind === 'npc' && !w.actors[x.leader].accountId); assert.ok(i, 'an NPC-led house exists');
  i.treasury = HOUSE.reserve + 1300; const before = total(w), spent = institutionUpkeep(w, i);
  assert.ok(spent > 0); assert.equal(i.treasury, HOUSE.reserve + 1300 - spent); assert.equal(total(w), before);
  i.treasury = HOUSE.reserve; assert.equal(institutionUpkeep(w, i), 0);
  i.treasury = 2000; w.actors[i.leader].kind = 'player'; assert.equal(institutionUpkeep(w, i), 0); assert.equal(i.treasury, 2000);
  const library = houses.find(x => x.canonicalLibrary); if (library) { library.treasury = 5000; assert.equal(institutionUpkeep(w, library), 0); }
});

test('institutions and fiefs can be paid from and to, never beyond what they hold', () => {
  const w = world(), i = Object.values(w.institutions.records)[0], f = Object.values(w.fiefdoms ?? {})[0];
  for (const [key, x] of [['institution:' + i?.id, i], ['fiefdom:' + f?.id, f]]) { if (!x) continue;
    x.treasury = 50; const before = total(w), purse = w.regions['region-0'].demography.purse ?? 0;
    transferGold(w, key, 'commons:region-0', 30, 'test'); assert.equal(x.treasury, 20); assert.equal(w.regions['region-0'].demography.purse, purse + 30); assert.equal(total(w), before);
    assert.throws(() => transferGold(w, key, 'commons:region-0', 21, 'test')); assert.equal(x.treasury, 20); }
});

test('ninety days of the living world keep every coin', () => {
  const w = initializeStrategy(seedWorld(600)), start = total(w);
  for (let i = 0; i < 90; i++) tick(w, secret);
  assert.equal(total(w), start); assert.ok(financialSnapshot(w).audit?.ok ?? true);
});
