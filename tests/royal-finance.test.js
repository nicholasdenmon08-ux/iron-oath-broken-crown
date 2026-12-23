// Rulers' money: a household income from the kingdom's surplus, a purse that everyday offers cannot empty, and war funds.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import {royalHouseholdTick, HOUSEHOLD, treasuryReserve} from '../public-finance.js';
import {contextualOffers} from '../scale.js';
import * as W from '../realm-wars.js';

const base = initializeStrategy(seedWorld(600)); initializeGeography(base);
const fresh = () => structuredClone(base), total = w => financialSnapshot(w).trackedTotal, SECRET = 'royal-finance-secret-01';
const crown = w => w.actors['crown-1'], realm = w => w.regions['region-1'];

test('a ruler draws a weekly household income from the surplus, up to what the household needs', () => {
  const w = fresh(); crown(w).gold = 100; const before = total(w); w.day = 7; royalHouseholdTick(w);
  assert.equal(crown(w).gold, 200); assert.equal(total(w), before);
  crown(w).gold = HOUSEHOLD.target - 30; royalHouseholdTick(w); assert.equal(crown(w).gold, HOUSEHOLD.target); royalHouseholdTick(w); assert.equal(crown(w).gold, HOUSEHOLD.target);
  crown(w).gold = 0; w.missions.promised = {issuerId: 'crown-1', escrow: HOUSEHOLD.target}; royalHouseholdTick(w); assert.equal(crown(w).gold, 0, 'rewards already promised count as held');
});

test('a poor kingdom keeps a poor court: nothing is drawn from the reserve', () => {
  const w = fresh(); crown(w).gold = 0; realm(w).treasury = treasuryReserve(realm(w)) + 40; w.day = 7; royalHouseholdTick(w);
  assert.equal(crown(w).gold, 40); assert.equal(realm(w).treasury, treasuryReserve(realm(w))); royalHouseholdTick(w); assert.equal(crown(w).gold, 40);
});

test('everyday offers leave a ruler the household floor', () => {
  const w = fresh(); for (const r of Object.values(w.regions)) w.actors[r.owner].gold = HOUSEHOLD.floor;
  for (let d = 1; d <= 20; d++) { w.day = d; contextualOffers(w, SECRET); }
  for (const r of Object.values(w.regions)) assert.ok(w.actors[r.owner].gold >= HOUSEHOLD.floor);
});

test('an army is paid from the ruler\'s spare purse and the kingdom\'s surplus, never from nothing', () => {
  const w = fresh(); W.grieve(w, 'region-1', 'region-2', 199, 'test'); for (const r of Object.values(w.regions)) { r.unrest = 10; r.foodSupply = 200000; }
  crown(w).gold = HOUSEHOLD.floor; const treasury = realm(w).treasury, before = total(w); w.day = 28; W.realmWarsTick(w, SECRET);
  const war = Object.values(w.realmWars.records)[0]; assert.equal(war?.attacker, 'region-1'); W.realmWarsTick(w, SECRET);
  w.day = 56; W.realmWarsTick(w, SECRET);
  assert.ok(war.captains.attacker, 'a captain was commissioned'); assert.ok(war.public.attacker > 0); assert.ok(realm(w).treasury < treasury); assert.ok(realm(w).treasury >= treasuryReserve(realm(w)));
  assert.ok(crown(w).gold >= HOUSEHOLD.floor); assert.equal(total(w), before);
});

test('a hundred days of rule conserve gold and leave every ruler solvent', () => {
  const w = fresh(), before = total(w); for (let i = 0; i < 100; i++) tick(w, SECRET);
  assert.equal(total(w), before); assert.deepEqual(auditWorld(w).issues, []);
  for (const r of Object.values(w.regions)) assert.ok(w.actors[r.owner].gold > 0, r.id);
});
