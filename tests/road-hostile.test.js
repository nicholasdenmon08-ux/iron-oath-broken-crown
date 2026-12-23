// Robbers on the road (road-hostile.js), behind ROAD_HOSTILE (default OFF): who they are, the three answers, the fight, and what
// stays afterwards. Nobody dies, nobody is created, every coin is accounted for, and absent players are left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import * as X from '../exploration.js';
import {planRoute} from '../travel-network.js';
import {recordPresence} from '../absence.js';
import {personalCombat, boutView} from '../personal-combat.js';
import {configureHostileRoads, hostileRoadsFromEnv, hostileStop, hostileRoadsTick, robbersFor, HOSTILE} from '../road-hostile.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import {roadStopModel} from '../road-encounter-card.js';
import {warPlusTick} from '../warplus.js';
import {recoveryTick} from '../life.js';
import {dutyBlock} from '../travel-party.js';
import {socialTrust} from '../trust-store.js';

const SECRET = 'hostile-road-secret-0001', NOW = 1_800_000_000_000, CASTLE = 'region-5-p0-c0-f0-fort';
const on = (now = NOW) => { X.configureRoadEncounters({enabled: true, base: 1, adjust: false, now: () => now}); configureHostileRoads({enabled: true}); };
test.afterEach(() => { X.configureRoadEncounters({}); configureHostileRoads({}); });
const base = initializeStrategy(seedWorld(600)); initializeGeography(base);
for (const r of Object.values(base.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
const total = w => financialSnapshot(w).trackedTotal;

// A present player on the road, stopped by one robber or, with companions, by a band.
function robbed({companions = 0, gold = 200, robberSkill} = {}) {
  const w = structuredClone(base); on();
  const folk = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !x.accountId && !(x.soldiers > 0) && x.id !== 'rowan' && !dutyBlock(w, x.id)).sort((p, q) => p.id < q.id ? -1 : 1);
  const [a, ...rest] = folk, friends = rest.slice(0, companions), robbers = rest.slice(companions, companions * 2 + 1);
  Object.assign(a, {kind: 'player', accountId: 'acct', soldiers: 0, army: {}, food: 400, gold, health: 100}); (w.accounts ??= {}).acct = {id: 'acct', actorId: a.id};
  X.explorationMap(w, a.id); w.exploration.locations[a.id] = CASTLE; recordPresence(w, 'acct', NOW);
  for (const x of [...friends, ...robbers]) x.health = 100;
  for (const x of robbers) { x.gold = 5; if (robberSkill) x.skill = robberSkill; }
  const to = Object.values(w.geography.places).filter(p => p.region === 'region-0' && p.type === 'city').find(p => planRoute(w, CASTLE, p.id)?.days >= 4);
  const j = X.personalTravel(w, a.id, to.id);
  w.battleCommand ??= {}; w.battleCommand.officers ??= {}; w.fealty ??= {};
  for (const x of friends) { w.battleCommand.officers[x.id] = {officer: x.id, lord: a.id, status: 'active', accompany: true}; w.fealty[x.id] = {lord: a.id, loyalty: 60}; w.exploration.journeys[x.id] = {...structuredClone(j), with: a.id}; }
  w.exploration.encounters[a.id] = {day: w.day, place: CASTLE, region: 'region-5', contact: robbers[0].id, name: robbers[0].name, kind: 'robber', road: true, hostile: true, band: robbers.map(x => x.id), demand: 20};
  w.exploration.journeys[a.id].paused = {day: w.day, at: CASTLE, held: 0};
  return {w, a, friends, robbers, j: w.exploration.journeys[a.id]};
}
const act = (w, a, choice, secret = SECRET) => X.roadEncounterAction(w, a.id, {choice}, secret);
const finish = (w, id, order = 'attack') => { let v = personalCombat(w, id, {action: 'start'}, SECRET), n = 0; while (v.status === 'active' && n++ < 25) v = personalCombat(w, id, {action: order}, SECRET); return v; };

test('OFF by default and only by its own switch: no stop turns hostile and bandits do not gather', () => {
  assert.deepEqual(hostileRoadsFromEnv({}), {enabled: false}); assert.deepEqual(hostileRoadsFromEnv({ROAD_HOSTILE: '1'}), {enabled: true});
  const {w, a, robbers} = robbed(); configureHostileRoads({}); w.regions['region-5'].banditStrength = 100; w.day = 7;
  for (let i = 0; i < 50; i++) assert.equal(hostileStop(w, a.id, 'region-5', robbers, 'secret-' + i), null);
  w.regions['region-5'].banditStrength = 0; hostileRoadsTick(w); assert.equal(w.regions['region-5'].banditStrength, 0);
});

test('robbers are real people with a reason; friends, kin, officers, the busy, minors and the brotherhood never are', () => {
  const {w, a, robbers: [x]} = robbed(); const could = () => robbersFor(w, a.id, 'region-5', [x]).length === 1;
  assert.ok(could()); x.gold = 5000; assert.ok(!could(), 'the well-off have no reason'); (x.trust ??= {})[a.id] = 0; x.relationships = {[a.id]: {trust: 0, bond: 'rival'}}; assert.ok(could(), 'a grudge is one');
  x.relationships = {[a.id]: {trust: 90}}; x.trust[a.id] = 90; x.gold = 5; assert.ok(!could(), 'friends do not'); delete x.relationships[a.id]; delete x.trust[a.id]; assert.ok(could());
  for (const [k, v] of [['age', 16], ['health', 30], ['company', 'open-road'], ['spouse', a.id], ['kind', 'player'], ['soldiers', 10]]) { const was = x[k]; x[k] = v; assert.ok(!could(), k); if (was === undefined) delete x[k]; else x[k] = was; }
  assert.ok(could()); const people = Object.keys(w.actors).length; w.regions['region-5'].banditStrength = 80; let n = 0;
  for (let i = 0; i < 300; i++) { const s = hostileStop(w, a.id, 'region-5', [x], 'seed-' + i); if (s) { n++; assert.deepEqual(s.band, [x.id]); assert.equal(s.demand, 20); } }
  assert.ok(n > 80 && n < 160, 'the share follows bandit strength, capped at 40%: ' + n); assert.equal(Object.keys(w.actors).length, people);
  a.health = 40; for (let i = 0; i < 50; i++) assert.equal(hostileStop(w, a.id, 'region-5', [x], 'seed-' + i), null, 'the badly hurt are left alone');
});

test('paying: the coins go to the robbers, the road opens, and it cannot be paid twice', () => {
  const {w, a, robbers, j} = robbed(), before = total(w); assert.match(roadStopModel(X.roadEncounterView(w, a.id)).text, /want.* 20 gold/);
  for (const go of [X.cancelJourney, X.stopJourney, X.rerouteJourney]) assert.throws(() => go(w, a.id), /bar the road/);
  assert.throws(() => act(w, a, 'continue'), /bar the road/); const r = act(w, a, 'pay');
  assert.equal(r.taken, 20); assert.equal(a.gold, 180); assert.equal(robbers[0].gold, 25); assert.equal(total(w), before); assert.ok(!j.paused); assert.throws(() => act(w, a, 'pay'));
});

test('getting away is a chance taken once; being caught doubles the price', () => {
  const seen = new Set();
  for (let i = 0; i < 12 && seen.size < 2; i++) {
    const {w, a} = robbed(), r = act(w, a, 'flee', 'flee-secret-number-' + i); seen.add(r.escaped);
    if (r.escaped) { assert.equal(a.gold, 200); assert.ok(!w.exploration.encounters[a.id]); }
    else { assert.equal(X.roadEncounterView(w, a.id).demand, 40); assert.throws(() => act(w, a, 'flee'), /already caught/); act(w, a, 'pay'); assert.equal(a.gold, 160); }
  }
  assert.equal(seen.size, 2);
});

test('a won fight: no turn spent, wounds and worn arms stay, the road is safer, and the caught are judged once', () => {
  for (const verdict of ['spare', 'hand-over']) {
    const {w, a, robbers: [x]} = robbed({robberSkill: 10}); Object.assign(a, {skill: 100, military: {experience: 100}}); const before = total(w), r = w.regions['region-5'], bandits = r.banditStrength, turns = JSON.stringify(w.integration?.turns ?? null), trust = socialTrust(x, a.id);
    a.items = {s: {id: 's', type: 'dueling_blade', durability: 50, history: []}}; a.equipment = {tool: 's'};
    const v = finish(w, a.id); assert.equal(v.result, 'won'); assert.equal(v.outcome.taken, 0); assert.equal(JSON.stringify(w.integration?.turns ?? null), turns);
    assert.ok(a.alive && x.alive); assert.equal(a.items.s.durability, 49); assert.equal(r.banditStrength, bandits - 1); assert.ok(socialTrust(x, a.id) < trust); assert.equal(total(w), before);
    if (v.outcome.caught.length) { assert.ok(x.health < 100 || v.fighters[1].status === 'surrendered'); act(w, a, verdict); assert.throws(() => act(w, a, verdict));
      if (verdict === 'hand-over') { const c = w.warLedger.captives[x.id]; assert.equal(c.captor, r.owner); w.day = c.until; warPlusTick(w); assert.ok(!w.warLedger.captives[x.id], 'served and freed'); }
      else assert.equal(robbersFor(w, a.id, 'region-5', [x]).length, 0, 'they keep off the road'); }
    act(w, a, 'continue'); assert.ok(!w.exploration.journeys[a.id].paused);
  }
});

test('losing, yielding and breaking away cost gold once and never a life; wounds take days to heal', () => {
  const cost = {};
  for (const order of ['surrender', 'retreat']) { const {w, a} = robbed(), before = total(w), v = finish(w, a.id, order); assert.equal(v.result, 'lost'); cost[order] = 200 - a.gold; assert.equal(total(w), before); assert.throws(() => personalCombat(w, a.id, {action: 'attack'}, SECRET)); assert.equal(200 - a.gold, cost[order]); act(w, a, 'continue'); }
  assert.deepEqual(cost, {surrender: 40, retreat: 20});
  const {w, a} = robbed({robberSkill: 100}); a.skill = 10; a.health = 50; const v = finish(w, a.id, 'recover');
  assert.equal(v.result, 'lost'); assert.ok(a.alive && a.health >= 1 && a.health <= 20); assert.ok(a.injuries.length); let days = 0; while (a.health < 50 && days < 99) { recoveryTick(w); days++; } assert.ok(days >= 10, 'days to be fit again: ' + days);
});

test('companions on the road fight beside you against a band no larger than your party, and remember it', () => {
  const {w, a, friends, robbers} = robbed({companions: 2}); assert.equal(robbers.length, 3); const offer = boutView(w, a.id); assert.equal(offer.companions.length, 2); assert.equal(offer.seconds.length, 3);
  const people = Object.keys(w.actors).length, before = total(w), v = finish(w, a.id); assert.equal(v.fighters.length, 6); assert.ok(['won', 'lost', 'draw'].includes(v.result));
  assert.equal(Object.keys(w.actors).length, people); assert.equal(total(w), before); assert.ok([...friends, ...robbers, a].every(x => x.alive)); assert.deepEqual(auditWorld(w).issues ?? [], auditWorld(base).issues ?? []);
  if (v.result === 'won' || v.wounded.some(x => friends.some(f => f.id === x))) assert.ok(friends.some(f => w.fealty[f.id].loyalty !== 60));
});

test('Right of Absence: a player who leaves while held, even mid-fight, rides on unharmed and unrobbed', () => {
  for (const mid of [false, true]) { const {w, a} = robbed(); if (mid) personalCombat(w, a.id, {action: 'start'}, SECRET); on(NOW + 3 * 3600_000); w.day++; X.explorationTick(w, SECRET);
    assert.ok(!w.exploration.encounters[a.id]); assert.ok(!w.exploration.journeys[a.id].paused); assert.equal(a.gold, 200); assert.equal(a.health, 100); assert.equal(boutView(w, a.id), null); }
});

test('a save in the middle of a fight goes on the same way', () => {
  const {w, a} = robbed(); personalCombat(w, a.id, {action: 'start'}, SECRET); personalCombat(w, a.id, {action: 'attack'}, SECRET); const copy = JSON.parse(JSON.stringify(w));
  for (const x of [w, copy]) { let v = boutView(x, a.id), n = 0; while (v.status === 'active' && n++ < 25) v = personalCombat(x, a.id, {action: 'attack'}, SECRET); }
  assert.deepEqual(copy.exploration.encounters[a.id], w.exploration.encounters[a.id]); assert.equal(copy.actors[a.id].health, w.actors[a.id].health); assert.ok(!JSON.stringify(boutView(w, a.id)).includes(SECRET));
});

test('outlaws gather in hungry, angry country and no further than its state explains', () => {
  const w = structuredClone(base); on(); const [r, q] = Object.values(w.regions); for (const x of [r, q]) x.banditStrength = 0; r.unrest = 60; r.foodSupply = 0; q.unrest = 0; q.foodSupply = 1e6;
  for (w.day = 7; w.day < 7 * 80; w.day += 7) hostileRoadsTick(w); assert.ok(r.banditStrength > q.banditStrength + 20, r.banditStrength + ' ' + q.banditStrength); assert.ok(r.banditStrength <= HOSTILE.height);
});
