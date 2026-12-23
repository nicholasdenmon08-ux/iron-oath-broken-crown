// Wars between kingdoms: cause, occupation against sovereignty, terms of peace, vassals, supply, and crowns that act for themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick, recruit} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import {recordPresence, aggressiveRequest} from '../absence.js';
import {startSiege, siegeTick, siegeBlock} from '../layers.js';
import {engageBlock} from '../tactical/encounter.js';
import * as W from '../realm-wars.js';

const base = initializeStrategy(seedWorld(600)); initializeGeography(base);
const fresh = () => structuredClone(base), total = w => financialSnapshot(w).trackedTotal, SECRET = 'realm-wars-secret-0001';
const people = w => Object.keys(w.actors).length;
const week = w => { w.day = Math.floor(w.day / 7) * 7 + 7; W.realmWarsTick(w, SECRET); };
// A player who rules Ashford, with a captain sworn to them; Northreach is ruled by its crown.
function ruler(w, region = 'region-1') {
  const [a, c] = Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 25 && x.regionId === region && /^npc-/.test(x.id));
  Object.assign(a, {kind: 'player', accountId: 'acct', gold: 3000, food: 500}); (w.accounts ??= {}).acct = {id: 'acct', actorId: a.id}; w.regions[region].owner = a.id; recordPresence(w, 'acct');
  (w.fealty ??= {})[c.id] = {lord: a.id, loyalty: 80, tribute: 0, arrears: 0, lastDay: w.day}; c.gold = 3000; c.food = 2000; return {a, c};
}
const away = w => { w.absence.presence.acct.lastActive = Date.now() - 5 * 3600_000; };
function occupied(cause) {
  const w = fresh(), {a, c} = ruler(w); if (cause === 'grievance') W.grieve(w, 'region-1', 'region-2', 120, 'test');
  const war = W.declare(w, a.id, {from: 'region-1', to: 'region-2', cause}); recruit(w, c.id, 'levy', 80); c.regionId = 'region-2';
  startSiege(w, c.id, 'region-2'); w.sieges['region-2'].progress = 200; const before = total(w); siegeTick(w); assert.equal(total(w), before); return {w, a, c, war, r: w.regions['region-2']};
}

test('a war has a cause: a lawful one costs nothing, one without is held against its maker', () => {
  const w = fresh(), {a, c} = ruler(w), trust = x => w.actors['crown-3'].trust?.[a.id] ?? 50;
  assert.throws(() => W.declare(w, a.id, {from: 'region-1', to: 'region-2', cause: 'grievance'}), /no such cause/); assert.throws(() => W.declare(w, a.id, {from: 'region-3', to: 'region-2'}), /do not rule/);
  assert.throws(() => W.declare(w, c.id, {from: 'region-1', to: 'region-2'}), /do not rule/);
  const x = structuredClone(w); W.grieve(x, 'region-1', 'region-2', 120, 'test'); const just = W.declare(x, a.id, {from: 'region-1', to: 'region-2'}); assert.equal(just.cause, 'grievance'); assert.equal(x.fealty[c.id].loyalty, 80);
  const unrest = w.regions['region-1'].unrest, was = trust(); const bare = W.declare(w, a.id, {from: 'region-1', to: 'region-2'});
  assert.equal(bare.cause, 'conquest'); assert.ok(trust() < was); assert.equal(w.fealty[c.id].loyalty, 70); assert.equal(w.regions['region-1'].unrest, unrest + 10); assert.equal(w.treaties['region-1:region-2'], 'war');
  assert.throws(() => W.declare(w, a.id, {from: 'region-1', to: 'region-2'}), /already at war/); assert.ok(aggressiveRequest('/realm-war', {action: 'declare'})); assert.ok(!aggressiveRequest('/realm-war', {action: 'answer'}));
});

test('taking a kingdom is occupation: the holder rules, the sovereign keeps the right, and its life goes on', () => {
  const seed = fresh(), {w, a, r, war} = occupied('grievance'), then = seed.regions['region-2'];
  assert.equal(r.owner, a.id); assert.equal(r.occupation.sovereign, 'crown-2'); assert.equal(r.realm, 'Northreach'); assert.equal(r.population, then.population); assert.deepEqual(r.market, then.market);
  assert.equal(people(w), people(seed)); assert.equal(war.taken.length, 1); const v = W.realmWarView(w, a.id); assert.equal(v.occupied[0].mine, true); assert.ok(!('consent' in W.realmWarView(w, 'crown-3').occupied[0]), 'others see only who holds what');
});

test('occupation is an obligation: neglect ends in a rising, care in acceptance, and coin only moves', () => {
  const hard = occupied(); hard.r.occupation.stance = 'requisition'; hard.r.unrest = 80; hard.c.regionId = 'region-1'; const gold = total(hard.w); let n = 0;
  while (hard.r.owner === hard.a.id && n++ < 20) week(hard.w); assert.equal(hard.r.owner, 'crown-2', 'the people restored their sovereign'); assert.ok(n < 20); assert.equal(total(hard.w), gold);
  const kind = occupied(); W.offerPeace(kind.w, kind.a.id, kind.war.id, {}); kind.war.offer = null; kind.w.treaties['region-1:region-2'] = 'peace'; W.realmWarAction(kind.w, kind.a.id, {action: 'administer', region: 'region-2', stance: 'conciliate'});
  assert.throws(() => W.realmWarAction(kind.w, 'crown-3', {action: 'administer', region: 'region-2', stance: 'garrison'})); kind.r.unrest = 20; const coin = total(kind.w);
  for (let i = 0; i < 70 && kind.r.occupation; i++) { kind.w.regions['region-1'].treasury = Math.max(kind.w.regions['region-1'].treasury, 0); kind.r.foodSupply = 1e6; week(kind.w); kind.r.unrest = Math.min(kind.r.unrest, 20); if (i === 40) assert.ok(kind.r.occupation, 'never sooner than a year'); }
  assert.equal(kind.r.occupation, undefined); assert.equal(kind.r.owner, kind.a.id); assert.equal(total(kind.w), coin);
});

test('Right of Absence: no rising unseats an absent ruler, and no peace binds a player who has not agreed', () => {
  const {w, a, r, war} = occupied(); r.occupation.stance = 'requisition'; r.occupation.consent = 0; r.unrest = 100; w.absence.presence.acct.lastActive = Date.now() - 5 * 3600_000; for (let i = 0; i < 6; i++) week(w); assert.equal(r.owner, a.id);
  war.offer = {by: 'defender', terms: {reparations: 5000, cede: [], restore: ['region-2'], prisoners: true}, day: w.day, due: w.day + 14}; week(w); assert.equal(war.status, 'active'); assert.equal(r.owner, a.id);
  assert.throws(() => W.answerPeace(w, 'crown-3', war.id, true), /not yours/);
});

test('peace has terms: restoration and reparations are carried out, prisoners go home, and a truce holds', () => {
  const {w, a, r, war} = occupied('grievance'); const [p] = Object.values(w.actors).filter(x => x.kind === 'npc' && x.realm === 'Northreach' && x.age >= 20); (w.warLedger ??= {captives: {}}).captives ??= {}; w.warLedger.captives[p.id] = {captor: a.id, units: {}, ransom: 20, day: w.day};
  assert.throws(() => W.offerPeace(w, a.id, war.id, {cede: ['region-3']}), /occupied in this war/); W.offerPeace(w, a.id, war.id, {restore: ['region-2'], reparations: 1200}); assert.ok(W.acceptable(w, war), 'a beaten crown takes it');
  const before = total(w), out = W.answerPeace(w, 'crown-2', war.id, true); assert.ok(out.accepted); assert.equal(r.owner, 'crown-2'); assert.ok(!r.occupation); assert.ok(!w.warLedger.captives[p.id]); assert.equal(w.treaties['region-1:region-2'], 'peace');
  const had = r.treasury = 5000, mine = w.regions['region-1'].treasury, all = total(w); week(w); assert.equal(r.treasury, had - 100); assert.equal(w.regions['region-1'].treasury, mine + 100); assert.equal(total(w), all); assert.ok(before > 0);
  assert.ok(W.truceUntil(w, 'region-1', 'region-2')); assert.throws(() => W.answerPeace(w, 'crown-2', war.id, true));
});

test('cession makes the conqueror sovereign; breaking the truce or defaulting is a betrayal everyone remembers', () => {
  const {w, a, c, r, war} = occupied(); W.offerPeace(w, a.id, war.id, {cede: ['region-2']}); W.answerPeace(w, 'crown-2', war.id, true); assert.equal(r.owner, a.id); assert.ok(!r.occupation); assert.ok(w.displacedDynasties.some(d => d.former === 'crown-2' && d.renounced)); assert.ok(!W.causesOf(w, 'crown-2', 'region-2').includes('reclaim'));
  const x = occupied(); W.offerPeace(x.w, x.a.id, x.war.id, {restore: ['region-2']}); W.answerPeace(x.w, 'crown-2', x.war.id, true); const loyal = x.w.fealty[x.c.id].loyalty; W.declare(x.w, x.a.id, {from: 'region-1', to: 'region-2'});
  assert.equal(x.w.realmWars.breaches.length, 1); assert.ok(x.w.fealty[x.c.id].loyalty <= loyal - 15); assert.ok(x.w.chronicles.events.some(e => e.type === 'oath-broken')); assert.ok(c.alive);
});

test('vassals answer by their loyalty: freely, for pay, or not at all', () => {
  const w = fresh(), {a, c} = ruler(w); recruit(w, c.id, 'levy', 30); assert.throws(() => W.callVassal(w, a.id, c.id), /not at war/); W.declare(w, a.id, {from: 'region-1', to: 'region-2'});
  w.fealty[c.id].loyalty = 20; assert.equal(W.callVassal(w, a.id, c.id).joined, false); w.fealty[c.id].loyalty = 55; const ask = W.callVassal(w, a.id, c.id); assert.deepEqual([ask.joined, ask.price], [false, 60]); assert.equal(c.soldiers, 30);
  const gold = total(w); assert.ok(W.callVassal(w, a.id, c.id, {pay: true}).joined); assert.equal(total(w), gold); assert.equal(a.soldiers, 30); assert.equal(c.soldiers, 0);
});

test('an army lives on its kingdom: the granary feeds it, and men unfed or unpaid go home alive', () => {
  const w = fresh(), {a, c} = ruler(w); recruit(w, c.id, 'levy', 60); c.food = 0; W.declare(w, a.id, {from: 'region-1', to: 'region-2'}); const r = w.regions['region-1'], store = r.foodSupply = 50000; week(w); assert.ok(c.food >= 42); assert.equal(store - r.foodSupply, c.food); assert.equal(c.soldiers, 60);
  c.food = 0; c.gold = 0; r.foodSupply = 0; const mobilized = r.mobilizedPopulation, deaths = r.demography.deaths; week(w); assert.equal(c.soldiers, 54); assert.equal(r.mobilizedPopulation, mobilized - 6); assert.equal(r.demography.deaths, deaths);
});

test('crowns act for themselves: war for a cause, real captains and men, an end, and nothing created', () => {
  const w = fresh(); W.grieve(w, 'region-1', 'region-2', 199, 'test'); for (const r of Object.values(w.regions)) { r.unrest = 10; r.foodSupply = 200000; } const before = total(w), n = people(w); w.day = 27;
  for (let i = 0; i < 90; i++) tick(w, SECRET); const s = w.realmWars, war = Object.values(s.records)[0]; assert.equal(war?.cause, 'grievance'); assert.ok(s.history.some(e => e.type === 'army-raised')); const c = w.actors[Object.values(war.captains)[0]]; assert.ok(c.alive && c.age >= 18); assert.equal(w.fealty[c.id].lord, w.actors[war.rulers.attacker] && s.history.find(e => e.type === 'army-raised' && e.actor === c.id).realm === 'Ashford' ? 'crown-1' : 'crown-2');
  assert.equal(total(w), before); assert.ok(people(w) >= n); assert.deepEqual(auditWorld(w).issues, []);
});

test('no crown starts a war on a kingdom an absent player rules, without a cause, or while hungry', () => {
  for (const [why, set] of [['an absent player', w => { ruler(w, 'region-2'); away(w); }], ['no cause', w => { w.realmWars.grievances = {}; }], ['hunger', w => { w.regions['region-1'].foodSupply = 100; }], ['a truce', w => { w.realmWars.truces['region-1:region-2'] = 9999; }]]) {
    const w = fresh(); W.grieve(w, 'region-1', 'region-2', 199, 'test'); for (const r of Object.values(w.regions)) { r.unrest = 10; r.foodSupply = 200000; } w.day = 28; const control = structuredClone(w); W.realmWarsTick(control, SECRET); assert.equal(Object.keys(control.realmWars.records).length, 1); set(w); W.realmWarsTick(w, SECRET); assert.equal(Object.keys(w.realmWars.records).length, 0, why); }
});

test('a save carries the war, and an old save without one goes on', () => {
  const {w, war} = occupied(), copy = JSON.parse(JSON.stringify(w)); assert.deepEqual(copy.realmWars.records[war.id], JSON.parse(JSON.stringify(war))); week(copy); const old = fresh(); delete old.realmWars; old.treaties['region-1:region-2'] = 'war'; old.day = 28; W.realmWarsTick(old, SECRET); assert.ok(W.realmWarView(old, 'crown-1').wars.length === 0);
});

test('a crown may make war on a present player, but presses no one who is away', () => {
  const w = fresh(); const {a, c} = ruler(w, 'region-2'); W.grieve(w, 'region-1', 'region-2', 199, 'test'); for (const r of Object.values(w.regions)) { r.unrest = 10; r.foodSupply = 200000; } w.day = 28; W.realmWarsTick(w, SECRET);
  const war = Object.values(w.realmWars.records)[0]; assert.equal(war.defender, 'region-2'); assert.ok(w.notices.some(n => n.actor === a.id), 'the player is told');
  const foe = Object.values(w.actors).find(x => x.kind === 'npc' && x.realm === w.regions['region-1'].realm && x.age >= 25); Object.assign(foe, {regionId: 'region-2', soldiers: 100, army: {levy: 100}, food: 5000}); delete w.travel[foe.id]; c.regionId = 'region-2'; c.soldiers = 40; c.army = {levy: 40};
  assert.equal(engageBlock(w, foe.id, c.id), null); assert.equal(siegeBlock(w, foe.id, 'region-2'), null); startSiege(w, foe.id, 'region-2'); siegeTick(w); const progress = w.sieges['region-2'].progress; assert.ok(progress > 0);
  away(w); const food = foe.food; for (let i = 0; i < 30; i++) siegeTick(w); assert.equal(w.sieges['region-2'].progress, progress, 'the siege stands idle'); assert.equal(foe.food, food); assert.equal(w.regions['region-2'].owner, a.id);
  assert.match(engageBlock(w, foe.id, c.id), /away/); delete w.sieges['region-2']; assert.match(siegeBlock(w, foe.id, 'region-2'), /away/);
});

test('time alone never turns occupation of a player\'s kingdom into sovereignty', () => {
  const w = fresh(); const {a} = ruler(w, 'region-2'); const r = w.regions['region-2']; r.owner = 'crown-1'; r.occupation = {sovereign: a.id, holder: 'crown-1', captain: 'crown-1', since: 0, war: null, stance: 'garrison', consent: 100}; r.unrest = 0; r.foodSupply = 1e5; w.day = 2000;
  for (let i = 0; i < 20; i++) week(w); assert.equal(r.occupation?.sovereign, a.id);
});
