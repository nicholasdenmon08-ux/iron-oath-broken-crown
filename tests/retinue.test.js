// Living retinue: missions away from the lord, solo and shared missions, orders to the rest, and real reunions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick as worldTick} from '../world.js';
import {initializeStrategy, march} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {issue, decide, advance, missionOf, npcDecisions} from '../engine.js';
import {catalog} from '../catalog.js';
import {explorationMap, personalTravel, explorationTick, configureRoadEncounters, localTown, cancelJourney, travelPlan} from '../exploration.js';
import {armyAction} from '../army-movement.js';
import {retinueTick, retinueView, configureRetinue, allocation, willing, SHARE} from '../retinue.js';
import {partyView, joinBlock, travelsWith} from '../travel-party.js';
import {boutView} from '../personal-combat.js';
import {travelScene} from '../travel-scene.js';
import {liveActivity} from '../atlas-live.js';
import {planRoute} from '../travel-network.js';
import {recordPresence} from '../absence.js';

const SECRET = 'x'.repeat(32), NOW = 1_900_000_000_000, HOME = 'region-5-p0-c0-f0-fort';
const T = catalog.find(t => t.category === 'exploration' && !t.authority && !t.institution && !t.faithRequired && !t.professionRequired && t.reward.gold >= 40);
function setup(n = 4) {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const people = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && x.realm === w.regions['region-5'].realm && !Object.values(w.regions).some(r => r.owner === x.id) && !Object.values(w.geography.places).some(p => p.commander === x.id || p.governor === x.id));
  const a = people[0], officers = people.slice(-n), ids = officers.map(o => o.id);
  Object.assign(a, {kind: 'player', accountId: 'acct', soldiers: 0, army: {}, food: 900, gold: 900, health: 100, rank: 3}); (w.accounts ??= {}).acct = {id: 'acct', actorId: a.id};
  explorationMap(w, a.id); w.exploration.locations[a.id] = HOME;
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  w.battleCommand = {plans: {}, offers: {}, officers: {}}; w.fealty ??= {};
  officers.forEach((o, i) => { Object.assign(o, {health: 95, soldiers: 0, gold: 500, food: 500, rank: 3, skill: 100, ambition: 'knowledge', items: {s: {id: 's', type: 'arming_sword', durability: 80 - i}}, equipment: {main: 's'}});
    w.battleCommand.officers[o.id] = {officer: o.id, lord: a.id, status: 'active', day: w.day}; w.fealty[o.id] = {lord: a.id, loyalty: 90, grievances: 0}; w.exploration.locations[o.id] = HOME; });
  const towns = Object.values(w.geography.places).filter(p => p.region === 'region-5' && ['city', 'village'].includes(p.type)).map(p => ({id: p.id, r: planRoute(w, HOME, p.id)})).filter(x => x.r && x.id !== HOME).sort((p, q) => p.r.days - q.r.days || (p.id < q.id ? -1 : 1));
  const far = Object.values(w.geography.places).filter(p => p.region === 'region-0' && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1).find(p => planRoute(w, HOME, p.id)?.days >= 4).id;
  recordPresence(w, 'acct', NOW);
  return {w, a, id: a.id, ids, far, inland: towns.filter(t => t.r.via.length > 3).at(-1).id, near: towns.find(t => t.r.days >= 2)?.id ?? towns.at(-1).id};
}
const mission = (w, k = 'm1', t = {}) => { const issuer = w.actors['crown-5'] ?? w.actors[w.regions['region-5'].owner]; issuer.gold += 5000; const m = issue(w, {id: k, templateId: T.id, regionId: 'region-5', issuerId: issuer.id, expiresIn: 60}); Object.assign(m, {difficulty: 0}, t); return m; };
const order = (w, id, b) => armyAction(w, id, {...b, do: b.action, action: 'retinue'}, {secret: SECRET});
const day = w => { advance(w, w.day + 1, SECRET); explorationTick(w, SECRET); retinueTick(w, SECRET); };
const reload = x => { x.w = JSON.parse(JSON.stringify(x.w)); x.a = x.w.actors[x.id]; };
const gold = w => Object.values(w.actors).reduce((s, x) => s + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((s, r) => s + (r.treasury ?? 0), 0) + Object.values(w.missions).reduce((s, m) => s + (m.escrow ?? 0), 0);
test.beforeEach(() => { configureRoadEncounters({}); configureRetinue(); });

test('A+B: a companion leaves for a mission, the lord travels on, and they meet again: 5% is paid exactly once', () => {
  const s = setup(), {id, ids, far} = s; const m = mission(s.w), [x, y] = ids;
  for (const o of [x, y]) armyAction(s.w, id, {action: 'companion', officer: o, join: true});
  const kept = JSON.stringify([s.w.actors[x].items.s, s.w.actors[x].equipment, s.w.actors[x].name]), count = Object.keys(s.w.actors).length, total = gold(s.w);
  assert.match(order(s.w, id, {action: 'dispatch', officer: x, mission: 'm1', meet: far}).message, /sets out.*5%/);
  assert.equal(m.assignment.actorId, x); assert.match(joinBlock(s.w, id, x), /Away on your orders/);
  assert.throws(() => order(s.w, id, {action: 'dispatch', officer: x, mission: 'm1'}));
  personalTravel(s.w, id, far); assert.ok(travelsWith(s.w, id, y)); assert.ok(!travelsWith(s.w, id, x)); assert.equal(s.w.exploration.journeys[x], undefined);
  let arrived = null, met = null;
  for (let i = 0; i < 80 && !met; i++) {
    const before = s.w.actors[x].regionId, j = s.w.exploration.journeys[x]; day(s.w); reload(s);
    if (s.w.actors[x].regionId !== before) assert.ok(j && j.due <= s.w.day, 'the kingdom changes only on arrival by road');
    if (!s.w.exploration.journeys[id]) arrived ??= s.w.day;
    if (!s.w.retinue.away[x]) met = s.w.day;
    else assert.ok(!partyView(s.w, id).present.some(p => p.id === x), 'not beside the lord while away');
  }
  const r = retinueView(s.w, id).reports.find(q => q.event === 'reunited'), won = s.w.missions.m1.outcome.gold;
  assert.ok(met > arrived, 'took real time'); assert.equal(s.w.exploration.locations[x], far); assert.equal(r.earned, won); assert.ok(won > 0);
  assert.equal(r.paid, Math.floor(won * .05)); assert.ok(r.paid > 0); assert.equal(JSON.stringify([s.w.actors[x].items.s, s.w.actors[x].equipment, s.w.actors[x].name]).replace(/"durability":\d+/g, ''), kept.replace(/"durability":\d+/g, ''));
  assert.equal(Object.keys(s.w.actors).length, count); assert.equal(gold(s.w), total, 'no gold made or lost');
  const purse = s.a.gold; for (let i = 0; i < 5; i++) { day(s.w); reload(s); } assert.equal(s.a.gold, purse, 'paid once');
  assert.ok(partyView(s.w, id).present.some(p => p.id === x), 'rides with the lord again');
});

test('A: sent from the road at the next stop, with their own provisions, and the rest ride on', () => {
  const s = setup(), {w, a, id, ids, inland: far} = s; mission(w); for (const o of ids.slice(0, 2)) armyAction(w, id, {action: 'companion', officer: o, join: true});
  personalTravel(w, id, far); assert.throws(() => order(w, id, {action: 'dispatch', officer: ids[0], mission: 'm1'}), /first day/);
  day(w); const j = w.exploration.journeys[id], due = j.due, food = j.food, mine = w.actors[ids[0]].food;
  order(w, id, {action: 'dispatch', officer: ids[0], mission: 'm1'});
  const k = w.exploration.journeys[ids[0]]; assert.equal(k.with, undefined); assert.equal(k.detached, id); assert.ok(k.due > w.day); assert.equal(w.exploration.journeys[id].due, due); assert.ok(travelsWith(w, id, ids[1]));
  assert.ok(food - w.exploration.journeys[id].food >= w.actors[ids[0]].food - mine, 'provisions are divided, not made');
  assert.equal(w.missions.m1.assignment.due, k.due + w.missions.m1.duration, 'work starts on arrival');
  assert.ok(!liveActivity(w, w.regions['region-5'].owner, {now: NOW}).items.some(i => i.traveller?.id === ids[0]), 'the detached journey is not shown to others');
  for (let i = 0; i < 90 && w.retinue.away[ids[0]]; i++) day(w); assert.equal(w.retinue.away[ids[0]], undefined); assert.equal(localTown(w, w.exploration.locations[ids[0]]), localTown(w, w.exploration.locations[id]));
});

test('F: the lord turns back or moves on: the companion looks at the meeting place, then follows by road', () => {
  const {w, id, ids, far} = setup(); mission(w); order(w, id, {action: 'dispatch', officer: ids[0], mission: 'm1', meet: far}); personalTravel(w, id, far); day(w); cancelJourney(w, id);
  let there = false; for (let i = 0; i < 120 && w.retinue.away[ids[0]]; i++) { day(w); there ||= w.exploration.locations[ids[0]] === far; }
  assert.ok(there, 'went to the agreed place'); assert.equal(w.exploration.locations[id], HOME); assert.equal(localTown(w, w.exploration.locations[ids[0]] ?? HOME), HOME); assert.equal(w.retinue.away[ids[0]], undefined);
});

test('C: the lord undertakes a mission alone for the full reward while the retinue waits, or rides ahead under command', () => {
  for (const how of ['wait', 'rendezvous']) {
    const {w, a, id, ids, near} = setup(); const m = mission(w), food = a.food;
    assert.throws(() => order(w, id, {action: 'order', order: how, officers: ids.slice(0, 2), commander: ids[3], place: near}), /who commands/);
    order(w, id, {action: 'order', order: how, officers: ids.slice(0, 2), commander: ids[0], place: near});
    if (how === 'rendezvous') { assert.ok(a.food < food); assert.equal(w.exploration.journeys[ids[1]].destination, near); }
    a.skill = 100; decide(w, {missionId: 'm1', actorId: id, decision: 'accept', approach: m.approaches.find(x => !['assault', 'defend'].includes(x)), secret: SECRET});
    assert.throws(() => personalTravel(w, id, near), /mission/); const purse = a.gold;
    while (m.status === 'active') { day(w); if (m.status === 'active') assert.ok(ids.slice(0, 2).every(x => w.retinue.away[x])); }
    assert.equal(a.gold - purse, Math.floor(m.reward.gold * (m.status === 'success' ? 1 : .4))); assert.equal(m.outcome.shares, undefined);
    if (how === 'rendezvous') { for (let i = 0; i < 10; i++) day(w); assert.equal(w.exploration.locations[ids[0]], near); const v = retinueView(w, id).away[0]; assert.equal(v.beside, false); assert.equal(v.commander.id, ids[0]); personalTravel(w, id, near); for (let i = 0; i < 30 && w.exploration.journeys[id]; i++) day(w); }
    day(w); assert.deepEqual(w.retinue.away, {}, how);
  }
});

test('D: invited companions answer for themselves; terms are shown first and kept', () => {
  const {w, a, id, ids} = setup(); const m = mission(w); w.fealty[ids[1]].loyalty = 32; w.actors[ids[1]].ambition = 'wealth';
  const ask = order(w, id, {action: 'invite', mission: 'm1', companions: [ids[0], ids[1]]}).asked;
  assert.equal(ask.answers.find(x => x.id === ids[0]).yes, true); assert.equal(ask.answers.find(x => x.id === ids[1]).yes, false, 'above 30 is only the right to be asked');
  assert.throws(() => order(w, id, {action: 'begin', mission: 'm1', companions: [ids[0], ids[1]]}), /declines/);
  assert.throws(() => order(w, id, {action: 'begin', mission: 'm1', companions: [ids[0]]}), /Ask them first/); assert.equal(m.status, 'available');
  const {terms} = order(w, id, {action: 'invite', mission: 'm1', companions: [ids[0]]}).asked; assert.equal(terms.reduce((t, x) => t + x.gold, 0), m.reward.gold); assert.equal(terms.reduce((t, x) => t + x.experience, 0), m.reward.experience);
  const total = gold(w); a.skill = 100; order(w, id, {action: 'begin', mission: 'm1', companions: [ids[0]]}); const had = [a.gold, w.actors[ids[0]].gold];
  assert.equal(missionOf(w, ids[0]), m); assert.match(joinBlock(w, id, ids[0]), /mission/); mission(w, 'm2'); npcDecisions(w, SECRET); assert.notEqual(w.missions.m2.assignment?.actorId, ids[0]);
  while (m.status === 'active') day(w);
  const won = Math.floor(m.reward.gold * (m.status === 'success' ? 1 : .4)); assert.equal(a.gold - had[0] + w.actors[ids[0]].gold - had[1], won); assert.equal(m.outcome.shares[ids[0]], Math.floor(won / 2));
  assert.equal(gold(w), total + 5000, 'only the second mission\'s fixture purse is new');
});

test('E: a grown heir leads, decides, and earns most of the experience; a child cannot be taken', () => {
  const {w, a, id, ids} = setup(); const m = mission(w), h = w.actors[ids[0]]; delete w.battleCommand.officers[h.id]; delete w.fealty[h.id]; Object.assign(h, {parentIds: [id], age: 19, relationships: {[id]: {trust: 90}}});
  h.age = 15; assert.throws(() => order(w, id, {action: 'invite', mission: 'm1', companions: [h.id], leader: h.id}), /not eligible|Too young/); h.age = 19;
  assert.throws(() => order(w, id, {action: 'invite', mission: 'm1', companions: [ids[1]], leader: ids[1]}), /grown child/);
  order(w, id, {action: 'invite', mission: 'm1', companions: [h.id, ids[1]], leader: h.id}); const xp = [h, a, w.actors[ids[1]]].map(x => x.experience), purse = [h.gold, a.gold];
  order(w, id, {action: 'begin', mission: 'm1', companions: [h.id, ids[1]], leader: h.id}); assert.equal(m.assignment.actorId, h.id); assert.equal(a.gold, purse[1] - m.cost.gold); assert.equal(h.gold, purse[0], 'the lord provides');
  assert.throws(() => personalTravel(w, id, 'region-5-city-0'), /./); assert.equal(missionOf(w, id), m);
  while (m.status === 'active') day(w);
  const got = [h, a, w.actors[ids[1]]].map((x, i) => x.experience - xp[i]), all = Math.floor(m.reward.experience * (m.status === 'success' ? 1 : .4));
  assert.equal(got[0] + got[1] + got[2], all); assert.ok(got[0] > got[1] + got[2], 'the leader earns most'); assert.equal(got[1], got[2]);
  day(w); assert.deepEqual(w.retinue.shared, {}); assert.match(retinueView(w, id).reports[0].event, /ended/);
});

test('F: capture, death, failure and lost service pay nothing and never move anyone', () => {
  for (const how of ['captive', 'dead', 'left', 'failure']) {
    const {w, a, id, ids, far} = setup(), x = ids[0]; const m = mission(w, 'm1', how === 'failure' ? {difficulty: 0} : {}); order(w, id, {action: 'dispatch', officer: x, mission: 'm1', meet: far});
    if (how === 'captive') (w.warLedger ??= {}).captives = {[x]: {}}; if (how === 'dead') w.actors[x].alive = false; if (how === 'left') w.battleCommand.officers[x].status = 'ended'; if (how === 'failure') m.difficulty = 1000;
    const purse = a.gold; for (let i = 0; i < 25; i++) day(w);
    assert.equal(a.gold, purse, how); if (how !== 'left') assert.equal(m.outcome.gold, 0, how);
    if (how === 'captive') { assert.ok(w.retinue.away[x]); assert.equal(w.exploration.journeys[x], undefined); assert.ok(!/captiv|missing/i.test(JSON.stringify(retinueView(w, id).away)), 'the lord is not told'); w.warLedger.captives = {}; for (let i = 0; i < 90 && w.retinue.away[x]; i++) day(w); assert.equal(w.retinue.away[x], undefined); assert.equal(a.gold, purse); }
    if (how === 'dead' || how === 'left') assert.equal(w.retinue.away[x], undefined);
  }
});

test('an unknown location is not presence; hidden heirs, players and busy officers cannot be sent', () => {
  const {w, a, id, ids} = setup(); mission(w); const go = x => order(w, id, {action: 'dispatch', officer: x, mission: 'm1'});
  const other = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'city' && p.id !== HOME).id;
  w.exploration.locations[ids[0]] = other; assert.throws(() => go(ids[0]), /cannot go/);
  delete w.exploration.locations[id]; assert.throws(() => go(ids[1]), /whereabouts|meet them there/); w.exploration.locations[id] = HOME;
  w.actors[ids[1]].accountId = 'q'; assert.throws(() => go(ids[1]), /own journeys/); w.actors[ids[2]].soldiers = 5; assert.throws(() => go(ids[2]), /soldiers/);
  for (const bad of ['__proto__', 'nobody', null]) assert.throws(() => go(bad)); assert.deepEqual(w.retinue?.away ?? {}, {});
  assert.throws(() => configureRetinue({sharePercent: 4})); assert.throws(() => configureRetinue({sharePercent: 11})); assert.equal(configureRetinue({sharePercent: 10}), 10); assert.equal(retinueView(w, id).share.percent, 10); assert.equal(SHARE.initial, 5);
});

test('Right of Absence and the whole daily simulation: an absent lord loses nobody and the share still waits for the meeting', () => {
  const s = setup(), {id, ids, far} = s; mission(s.w); order(s.w, id, {action: 'dispatch', officer: ids[0], mission: 'm1', meet: far}); personalTravel(s.w, id, far);
  for (let i = 0; i < 60 && s.w.retinue.away[ids[0]]; i++) { worldTick(s.w, SECRET); reload(s); const others = Object.values(s.w.missions).filter(m => m.status === 'active' && m.assignment.actorId === ids[0]); assert.ok(others.length <= 1, 'one duty at a time'); }
  assert.equal(s.w.retinue.away[ids[0]], undefined); assert.equal(s.w.retinue.reports.filter(r => r.event === 'reunited' && r.person === ids[0]).length, 1); assert.equal(s.w.exploration.locations[id], far);
});

test('the scene names who is beside the lord and who is detached, without a live position', () => {
  const {w, id, ids, far} = setup(); mission(w); armyAction(w, id, {action: 'companion', officer: ids[1], join: true}); order(w, id, {action: 'dispatch', officer: ids[0], mission: 'm1', meet: far}); personalTravel(w, id, far); day(w);
  const v = travelScene(w, id, {now: NOW}); assert.deepEqual(v.companions.map(x => x.id), [ids[1]]); assert.deepEqual(v.detached.map(x => x.id), [ids[0]]); const d = v.detached[0];
  assert.equal(d.beside, false); assert.equal(d.lastKnown.place, HOME); assert.equal(d.meet.id, far); assert.ok(d.expected > w.day); assert.equal(d.x, undefined);
});
