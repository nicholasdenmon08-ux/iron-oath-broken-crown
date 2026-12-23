// Travelling companions: explicitly chosen sworn officers share their lord's road, its stops, and its end.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick as worldTick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, travelPlan, explorationTick, configureRoadEncounters, roadEncounterAction, cancelJourney, stopJourney, stopPlan, releaseRoadPauses, localTown} from '../exploration.js';
import {armyAction, releaseFrozenMovement} from '../army-movement.js';
import {commandAction} from '../battle-command.js';
import {journeyView, travelPreview, roadActivities} from '../travel-view.js';
import {travelScene} from '../travel-scene.js';
import {liveActivity} from '../atlas-live.js';
import {planRoute} from '../travel-network.js';
import {recordPresence} from '../absence.js';
import {residenceOf} from '../settlement-view.js';
import {partyOf} from '../travel-party.js';
import {personalCombat, boutView} from '../personal-combat.js';

const SECRET = 'x'.repeat(32), NOW = 1_900_000_000_000, HOME = 'region-5-p0-c0-f0-fort';
function setup(n = 6) {
  let w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const people = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !Object.values(w.regions).some(r => r.owner === x.id) && !Object.values(w.geography.places).some(p => p.commander === x.id || p.governor === x.id));
  const a = people[0], officers = people.slice(-n), ids = officers.map(o => o.id);
  Object.assign(a, {kind: 'player', accountId: 'acct', soldiers: 0, army: {}, food: 400, gold: 400, health: 100}); (w.accounts ??= {}).acct = {id: 'acct', actorId: a.id};
  explorationMap(w, a.id); w.exploration.locations[a.id] = HOME;
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  w.battleCommand = {plans: {}, offers: {}, officers: {}}; w.fealty ??= {};
  officers.forEach((o, i) => { Object.assign(o, {health: 90 - i, soldiers: 0, items: {s: {id: 's', type: 'arming_sword', durability: 80 - i}}, equipment: {main: 's'}, relationships: {[a.id]: {trust: 60 + i}}});
    w.battleCommand.officers[o.id] = {officer: o.id, lord: a.id, status: 'active', day: w.day}; w.fealty[o.id] = {lord: a.id, loyalty: 70 + i, grievances: 0}; w.exploration.locations[o.id] = HOME; });
  const far = Object.values(w.geography.places).filter(p => p.region === 'region-0' && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1).find(p => planRoute(w, HOME, p.id)?.days >= 4).id;
  recordPresence(w, 'acct', NOW);
  return {w, a, ids, far};
}
const ask = (w, id, officer, join = true) => armyAction(w, id, {action: 'companion', officer, join});
const nextDay = w => { w.day++; explorationTick(w, SECRET); };
const who = (w, ids) => ids.map(id => { const x = w.actors[id]; return JSON.stringify([x.id, x.name, x.items, x.equipment, x.relationships, x.professions, x.gold, x.food, w.fealty[id].loyalty, w.fealty[id].lord, w.battleCommand.officers[id].status]); });
const roads = (t, on = true) => { configureRoadEncounters({enabled: on, base: 1, adjust: false, now: () => NOW}); t.after(() => configureRoadEncounters({})); };
const same = (w, id, ids) => { const {paused, lastPause, food, ...j} = w.exploration.journeys[id]; for (const x of ids) { const {with: lord, food: f, ...k} = w.exploration.journeys[x]; assert.equal(lord, id); assert.deepEqual(k, j); } };

test('acceptance: four companions cross a border, fight five against five, ride on, survive reloads and arrive together', t => {
  roads(t); let {w, a, ids, far} = setup(); const four = ids.slice(0, 4), left = ids.slice(4), id = a.id;
  const kept = who(w, ids), leftBefore = JSON.stringify(left.map(x => [w.actors[x], w.battleCommand.officers[x]])), count = Object.keys(w.actors).length;
  const alone = travelPlan(w, id, far).route; for (const x of four) ask(w, id, x);
  assert.throws(() => ask(w, id, left[0]), /At most 4/);
  const plan = travelPlan(w, id, far); assert.equal(plan.route.food, alone.food * 5); assert.equal(plan.route.toll, alone.toll); assert.equal(plan.route.days, alone.days);
  const food = a.food, gold = a.gold; personalTravel(w, id, far); assert.equal(a.food, food - alone.food * 5); assert.equal(a.gold, gold - alone.toll);
  same(w, id, four);
  const reload = () => { w = JSON.parse(JSON.stringify(w)); a = w.actors[id]; };
  let fought = false;
  for (let i = 0; i < 60 && w.exploration.journeys[id]; i++) {
    nextDay(w); reload(); const m = w.exploration.encounters[id]; if (!w.exploration.journeys[id]) break;
    same(w, id, four); for (const x of left) assert.equal(w.exploration.journeys[x], undefined);
    if (!m?.road) continue;
    if (!fought && m.region !== a.regionId) {
      const foe = w.actors[m.contact]; foe.health = 100; foe.relationships = {...foe.relationships, [id]: {trust: 60}};
      const offer = boutView(w, id); assert.deepEqual(offer.companions.map(c => c.id).sort(), [...four].sort(), 'only those who came'); assert.ok(offer.seconds.length >= 4);
      assert.throws(() => personalCombat(w, id, {action: 'start', companions: [left[0]]}, SECRET), /not here/);
      let v = personalCombat(w, id, {action: 'start', companions: four}, SECRET); assert.equal(v.fighters.length, 10);
      for (let n = 0; n < 25 && v.status === 'active'; n++) { v = personalCombat(w, id, {action: 'attack'}, SECRET); reload(); }
      assert.equal(v.status, 'resolved'); fought = true;
    }
    roadEncounterAction(w, id, {choice: 'continue'});
  }
  assert.ok(fought, 'a bout was fought across the border');
  for (const x of [id, ...four]) { assert.equal(w.actors[x].regionId, 'region-0'); assert.equal(w.exploration.locations[x], far); assert.equal(w.exploration.journeys[x], undefined); }
  assert.ok(!four.includes(w.exploration.encounters[id]?.contact), 'your own companion does not stop you on arrival');
  assert.deepEqual(who(w, ids), kept); assert.equal(Object.keys(w.actors).length, count);
  assert.equal(JSON.stringify(left.map(x => [w.actors[x], w.battleCommand.officers[x]])), leftBefore); assert.ok(left.every(x => w.exploration.locations[x] === HOME));
  // and home again: back to their own households
  delete w.exploration.encounters[id]; a.food = 400; for (const x of four) w.actors[x].health = 90; roads(t, false);
  for (const x of four) w.battleCommand.officers[x].home.place = 'region-5-city-test'; w.battleCommand.officers[four[0]].home = {place: localTown(w, HOME), known: false};
  personalTravel(w, id, HOME); for (let i = 0; i < 40 && w.exploration.journeys[id]; i++) nextDay(w);
  for (const x of four) assert.equal(w.actors[x].regionId, 'region-5');
  assert.equal(w.exploration.locations[four[1]], HOME); assert.equal(w.exploration.locations[four[0]], undefined, 'home: back to their own household and duties'); assert.equal(w.battleCommand.officers[four[0]].home, undefined);
});

test('an officer with no recorded place is at their own household, not beside their lord', () => {
  const {w, a, ids, far} = setup(1), x = ids[0]; delete w.exploration.locations[x]; const home = residenceOf(w, w.actors[x]); assert.notEqual(home, HOME);
  assert.throws(() => ask(w, a.id, x), /meet them there/); assert.deepEqual(boutView(w, a.id)?.companions ?? [], []); personalTravel(w, a.id, far); assert.equal(w.exploration.journeys[x], undefined);
  const s = setup(1); delete s.w.exploration.locations[s.ids[0]]; s.w.exploration.locations[s.a.id] = residenceOf(s.w, s.w.actors[s.ids[0]]); ask(s.w, s.a.id, s.ids[0]); assert.equal(partyOf(s.w, s.a.id).length, 0);
});

test('nobody comes unless asked; an officer can be asked to stay again', () => {
  const {w, a, ids, far} = setup(2); ask(w, a.id, ids[0]); ask(w, a.id, ids[0], false);
  personalTravel(w, a.id, far); assert.deepEqual(Object.keys(w.exploration.journeys), [a.id]);
  assert.throws(() => ask(w, a.id, ids[0]), /on the road/);
  assert.match(roadActivities(w, a.id).find(x => x.key === 'company').why, /Nobody travels/);
});

test('each incompatible duty or condition gives its reason, and an officer who becomes unable stays behind', () => {
  const cases = {
    'Held captive': (w, x) => { (w.warLedger ??= {}).captives = {[x.id]: {}}; }, 'Leading a march': (w, x) => { (w.travel ??= {})[x.id] = {due: 9}; }, soldiers: (w, x) => { x.soldiers = 5; },
    'Rules a kingdom': (w, x) => { w.regions['region-5'].owner = x.id; }, 'Pledged': (w, x) => { (w.pledges ??= {})[x.id] = {lord: 'q'}; }, mission: (w, x) => { (w.missions ??= {}).m = {status: 'active', assignment: {actorId: x.id}}; },
    'Under contract': (w, x) => { ((w.society ??= {}).employment ??= {contracts: {}}).contracts.c = {id: 'c', worker: x.id, status: 'active', profession: 'physician'}; },
    'not here with you': (w, x) => { x.regionId = 'region-1'; }, 'meet them there': (w, x) => { w.exploration.locations[x.id] = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'city').id; },
    'badly hurt': (w, x) => { x.health = 40; }, 'Not loyal enough': (w, x) => { w.fealty[x.id].loyalty = 30; }, 'sworn officer': (w, x) => { delete w.fealty[x.id]; },
    'own journeys': (w, x) => { x.accountId = 'other'; }, 'battle': (w, x) => { w.battleCommand.plans[x.id] = {status: 'active'}; }, 'Only adults': (w, x) => { x.age = 17; }};
  for (const [why, change] of Object.entries(cases)) {
    const {w, a, ids, far} = setup(2), x = w.actors[ids[0]]; ask(w, a.id, ids[0]); change(w, x, a);
    const p = travelPreview(w, a.id, far), region = x.regionId;
    assert.match(p.company.staying[0]?.why ?? '', new RegExp(why), why); assert.equal(p.company.food, 0);
    assert.throws(() => ask(w, a.id, ids[0]), new RegExp(why)); personalTravel(w, a.id, far);
    assert.equal(w.exploration.journeys[x.id], undefined, why); assert.equal(x.regionId, region);
  }
  const {w, a, ids} = setup(1); for (const [o, j] of [['__proto__', true], ['nobody', true], [ids[0], 'yes'], [null, true]]) assert.throws(() => ask(w, a.id, o, j));
});

test('turning back, stopping early, cancelling and a freeze repair keep the party together and refund their food', () => {
  for (const how of ['cancel', 'freeze', 'back', 'stop']) {
    const {w, a, ids, far} = setup(3), two = ids.slice(0, 2); for (const x of two) ask(w, a.id, x);
    const food = a.food; personalTravel(w, a.id, far); const spent = food - a.food;
    if (how === 'cancel' || how === 'freeze') { how === 'cancel' ? cancelJourney(w, a.id) : releaseFrozenMovement(w, a.id, 'test'); assert.equal(a.food, food); assert.deepEqual(w.exploration.journeys, {}); for (const x of two) assert.equal(w.actors[x].regionId, 'region-5'); continue; }
    nextDay(w); if (how === 'back') cancelJourney(w, a.id); else { if (!stopPlan(w, a.id)) continue; stopJourney(w, a.id); }
    same(w, a.id, two); const to = w.exploration.journeys[a.id].destination; assert.ok(a.food > food - spent, how);
    for (let i = 0; i < 40 && w.exploration.journeys[a.id]; i++) nextDay(w);
    for (const x of [a.id, ...two]) { assert.equal(w.exploration.locations[x], to, how); assert.equal(w.exploration.journeys[x], undefined); }
  }
});

test('a companion captured on the way drops out alone; if the lord is, nobody is carried on', () => {
  const {w, a, ids, far} = setup(2); for (const x of ids) ask(w, a.id, x); personalTravel(w, a.id, far); nextDay(w);
  (w.warLedger ??= {}).captives = {[ids[0]]: {}}; nextDay(w); assert.equal(w.exploration.journeys[ids[0]], undefined); same(w, a.id, [ids[1]]);
  assert.throws(() => { w.actors[a.id].soldiers = 5; commandAction(w, a.id, {action: 'delegate', officer: ids[1], count: 2}, SECRET); }, /delegation unavailable/); w.actors[a.id].soldiers = 0;
  w.warLedger.captives[a.id] = {}; nextDay(w); assert.deepEqual(w.exploration.journeys, {}); assert.equal(w.actors[ids[1]].regionId, 'region-5');
});

test('provisions are checked for the whole party; riding together needs a mount each', () => {
  const {w, a, ids, far} = setup(1); ask(w, a.id, ids[0]); (w.companions ??= {pets: {}, letters: {}, watches: {}, serial: 0}).pets.h = {id: 'h', owner: a.id, alive: true, species: 'horse'};
  assert.equal(travelPlan(w, a.id, far).route.mode, 'foot'); assert.match(travelPlan(w, a.id, far, {mode: 'mounted'}).why, /no horse/);
  w.companions.pets.k = {id: 'k', owner: ids[0], alive: true, species: 'horse'}; assert.equal(travelPlan(w, a.id, far).route.mode, 'mounted');
  a.food = travelPlan(w, a.id, far).route.food - 1; assert.throws(() => personalTravel(w, a.id, far), /1 companion/); assert.deepEqual(w.exploration.journeys, {});
});

test('Right of Absence: an absent player is not stopped or held, and the party rides on whole', t => {
  roads(t); const {w, a, ids, far} = setup(4); for (const x of ids) ask(w, a.id, x); personalTravel(w, a.id, far);
  nextDay(w); assert.ok(w.exploration.journeys[a.id].paused, 'stopped while present'); const due = w.exploration.journeys[a.id].due;
  configureRoadEncounters({enabled: true, base: 1, adjust: false, now: () => NOW + 864e5}); const health = ids.map(x => w.actors[x].health);
  nextDay(w); assert.equal(w.exploration.journeys[a.id].due, due); same(w, a.id, ids); releaseRoadPauses(w);
  for (let i = 0; i < 40 && w.exploration.journeys[a.id]; i++) { nextDay(w); assert.ok(!w.exploration.encounters[a.id]?.road); }
  for (const x of ids) assert.equal(w.exploration.locations[x], far); assert.deepEqual(ids.map(x => w.actors[x].health), health);
});

test('an officer far from home still rides back with you after a quarrel', () => {
  const {w, a, ids, far} = setup(1); ask(w, a.id, ids[0]); personalTravel(w, a.id, far); for (let i = 0; i < 40 && w.exploration.journeys[a.id]; i++) nextDay(w);
  w.fealty[ids[0]].loyalty = 10; delete w.exploration.encounters[a.id]; personalTravel(w, a.id, HOME); same(w, a.id, ids);
});

test('the whole daily simulation runs around a travelling party without splitting it', () => {
  const {w, a, ids, far} = setup(4); for (const x of ids) ask(w, a.id, x); personalTravel(w, a.id, far);
  for (let i = 0; i < 12 && w.exploration.journeys[a.id]; i++) { worldTick(w, SECRET); for (const x of ids) { assert.equal(w.actors[x].regionId, a.regionId); assert.equal(w.exploration.journeys[x]?.with, w.exploration.journeys[a.id] ? a.id : undefined); } }
  for (const x of [a.id, ...ids]) assert.equal(w.exploration.locations[x], far);
});

test('presence for the page and for rendering names the party to its lord, and to nobody else', () => {
  const {w, a, ids, far} = setup(3), two = ids.slice(0, 2).sort(); for (const x of two) ask(w, a.id, x); personalTravel(w, a.id, far);
  assert.deepEqual(journeyView(w, a.id).companions.map(c => c.id), two);
  const s = travelScene(w, a.id, {now: NOW}); assert.equal(s.travelling, true); assert.deepEqual(s.companions.map(c => c.id), two); assert.ok(s.companions.every(c => c.figure && c.name));
  assert.equal(explorationMap(w, a.id).party.officers.find(o => o.id === two[0]).status, 'travelling');
  const ruler = w.regions['region-5'].owner;
  if (ruler && ruler !== a.id) for (const x of two) assert.ok(!liveActivity(w, ruler, {now: NOW}).items.some(i => i.kind === 'traveller' && i.traveller?.id === x));
});
