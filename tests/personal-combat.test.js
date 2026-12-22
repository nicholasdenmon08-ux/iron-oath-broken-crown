// Friendly bouts: the recovered party combat engine reached through a real road encounter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, resolveEncounter, personalTravel, explorationTick, configureRoadEncounters, roadEncounterAction, journeyOrigin, cancelJourney} from '../exploration.js';
import {planRoute} from '../travel-network.js';
import {recordPresence} from '../absence.js';
import {personalCombat, boutView, BOUT_ACTIONS} from '../personal-combat.js';
import {startServer} from './support/isolated-server.mjs';

const SECRET = 'x'.repeat(32);
function setup({companion = false} = {}) {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const [a, foe, friend] = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5');
  a.kind = 'player'; for (const x of [a, foe, friend]) x.health = 100;
  explorationMap(w, a.id);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  w.exploration.encounters[a.id] = {day: w.day, place: w.exploration.locations[a.id], contact: foe.id, name: foe.name, kind: 'roadside pilgrim'};
  if (companion) (w.battleCommand ??= {officers: {}}).officers = {[friend.id]: {officer: friend.id, lord: a.id, status: 'active'}};
  return {w, a, foe, friend};
}
const fight = (w, id, action = 'attack') => { let v = boutView(w, id), n = 0; while (v.status === 'active' && n++ < 25) v = personalCombat(w, id, {action}, SECRET); return v; };
const gold = w => Object.values(w.actors).reduce((n, a) => n + (a.gold ?? 0), 0);

test('a duel runs to a result: one turn spent, no gold moved, nobody dies, recorded once', () => {
  const {w, a, foe} = setup(), before = gold(w), events = w.chronicles?.events.length ?? 0;
  assert.equal(boutView(w, a.id).available, true);
  const v0 = personalCombat(w, a.id, {action: 'start'}, SECRET);
  assert.deepEqual(v0.fighters.map(f => f.id), [a.id, foe.id]);
  const v = fight(w, a.id);
  assert.equal(v.status, 'resolved'); assert.ok(['won', 'lost', 'draw'].includes(v.result));
  assert.ok(a.alive && foe.alive); assert.equal(gold(w), before);
  assert.equal(a.turnBudget.used, 1); assert.equal(w.chronicles.events.length, events + 1);
  assert.throws(() => personalCombat(w, a.id, {action: 'attack'}, SECRET), /No bout/);
  assert.throws(() => personalCombat(w, a.id, {action: 'start'}, SECRET), /already crossed/);
  assert.equal(a.turnBudget.used, 1, 'a refusal costs nothing');
});

test('a sworn officer fights beside you, two against two; anyone else is refused', () => {
  const {w, a, foe, friend} = setup({companion: true});
  assert.deepEqual(boutView(w, a.id).companions.map(c => c.id), [friend.id]);
  assert.throws(() => personalCombat(w, a.id, {action: 'start', companion: foe.id}, SECRET), /companion/);
  const v0 = personalCombat(w, a.id, {action: 'start', companion: friend.id}, SECRET);
  assert.deepEqual([0, 1].map(s => v0.fighters.filter(f => f.side === s).length), [2, 2]);
  assert.equal(new Set(v0.fighters.map(f => f.id)).size, 4);
  assert.equal(personalCombat(w, a.id, {action: 'attack', target: v0.fighters[3].id}, SECRET).round, 1);
  const end = personalCombat(w, a.id, {action: 'surrender'}, SECRET);
  assert.equal(end.status, 'resolved', 'the bout ends when you yield'); assert.equal(end.result, 'lost');
});

test('the same choices give the same bout, a reload keeps it, and the seed is never stored or shown', () => {
  const x = setup(), y = setup();
  for (const s of [x, y]) { personalCombat(s.w, s.a.id, {action: 'start'}, SECRET); personalCombat(s.w, s.a.id, {action: 'attack'}, SECRET); }
  y.w = JSON.parse(JSON.stringify(y.w));
  assert.equal(y.w.personalBouts[y.a.id].encounter.seed, '');
  assert.deepEqual(fight(x.w, x.a.id), fight(y.w, y.a.id));
  assert.ok(!('seed' in boutView(x.w, x.a.id)));
});

test('minors, provisional ages, players, hidden heirs, captives and the badly hurt never fight', () => {
  const cases = {
    minor: ({foe}) => { foe.age = 17; }, provisional: ({foe}) => { foe.provisionalAge = true; }, player: ({foe}) => { foe.accountId = 'x'; },
    hidden: ({w, foe}) => { w.protectedHeirs = {h: {heir: foe.id, parent: 'p', guardian: 'g', status: 'protected'}}; },
    captive: ({w, foe}) => { (w.warLedger ??= {}).captives = {[foe.id]: {}}; }, hurt: ({foe}) => { foe.health = 49; },
    selfHurt: ({a}) => { a.health = 49; }, selfMinor: ({a}) => { a.age = 17; }, gone: ({foe}) => { foe.regionId = 'region-0'; },
    unwilling: ({a, foe}) => { foe.relationships = {[a.id]: {trust: 10}}; foe.trust = {}; foe.travelContacts = {}; }};
  for (const [name, change] of Object.entries(cases)) {
    const s = setup(); change(s);
    assert.equal(boutView(s.w, s.a.id).available, false, name);
    assert.throws(() => personalCombat(s.w, s.a.id, {action: 'start'}, SECRET), undefined, name);
  }
});

test('weapons and armour change the fight; a broken or carried weapon does not', () => {
  const dealt = (type, armour, {durability = 100, worn = true} = {}) => {
    const {w, a, foe} = setup();
    a.items = type ? {i: {id: 'i', type, durability}} : {}; a.equipment = type && worn ? {main: 'i'} : {};
    foe.items = {t: {id: 't', type: 'coat_of_plates', durability: 100}}; foe.equipment = armour ? {torso: 't'} : {};
    personalCombat(w, a.id, {action: 'start'}, SECRET);
    const e = w.personalBouts[a.id].encounter; e.fighters[1].stamina = 0; // the opponent cannot block: only the blow differs
    return 100 - personalCombat(w, a.id, {action: 'attack'}, SECRET).fighters[1].hp;
  };
  const [bare, spear, sword, pollaxe] = [null, 'war_spear', 'arming_sword', 'pollaxe'].map(t => dealt(t));
  assert.ok(bare < spear && spear <= sword && sword < pollaxe, [bare, spear, sword, pollaxe].join());
  assert.ok(dealt('pollaxe', true) < pollaxe, 'armour softens the same blow');
  assert.equal(dealt('pollaxe', false, {durability: 0}), bare); assert.equal(dealt('pollaxe', false, {worn: false}), bare);
});

test('wounds are temporary, equipment and soldiers are untouched, and the journey resumes', () => {
  for (const action of ['attack', 'heavy', 'block', 'parry', 'dodge', 'recover', 'surrender']) {
    const {w, a, foe} = setup(); a.food = 500; a.gold = 500; a.soldiers = 6; a.army = {levy: 6};
    a.items = {i: {id: 'i', type: 'arming_sword', durability: 60}}; a.equipment = {main: 'i'};
    const kept = () => JSON.stringify([a.items, a.equipment, a.army, a.soldiers, a.gold, a.food, a.skill, a.renown, a.insight, a.trust, foe.gold, foe.items, foe.trust, foe.relationships]), before = kept();
    personalCombat(w, a.id, {action: 'start'}, SECRET); assert.equal(fight(w, a.id, action).status, 'resolved', action);
    assert.equal(kept(), before, action);
    for (const x of [a, foe]) { assert.ok(x.alive && x.health >= 88, action); assert.ok((x.injuries ?? []).every(i => i.severity <= 12)); }
    resolveEncounter(w, a.id, 'continue');
    const to = Object.values(w.geography.places).find(p => p.region === 'region-0' && p.type === 'city');
    assert.equal(personalTravel(w, a.id, to.id).destination, to.id, action);
    for (let i = 0; i < 40 && w.exploration.journeys[a.id]; i++) { w.day++; explorationTick(w, SECRET); }
    assert.equal(w.exploration.locations[a.id], to.id); assert.equal(a.soldiers, 6);
  }
});

test('invalid actions are refused; moving on or a new day ends the bout without a wound', () => {
  const {w, a} = setup();
  assert.throws(() => personalCombat(w, a.id, {action: 'attack'}, SECRET), /No bout/);
  personalCombat(w, a.id, {action: 'start'}, SECRET);
  for (const action of ['retreat', 'kill', undefined, '__proto__']) assert.throws(() => personalCombat(w, a.id, {action}, SECRET), /Unknown/);
  resolveEncounter(w, a.id, 'continue');
  assert.equal(boutView(w, a.id), null); assert.equal(a.health, 100);
  const s = setup(); personalCombat(s.w, s.a.id, {action: 'start'}, SECRET); s.w.day++;
  assert.throws(() => personalCombat(s.w, s.a.id, {action: 'attack'}, SECRET), /No bout/); assert.equal(s.a.health, 100);
});

test('the settlement page offers every action the server accepts', () => {
  const ui = readFileSync(new URL('../settlement-client.js', import.meta.url), 'utf8');
  for (const a of BOUT_ACTIONS) assert.match(ui, new RegExp(a + ": '"));
});

test('real server: the settlement page is offered the bout, plays it to the end and travels on', async () => {
  let srv = await startServer({RUN_CLOCK: 'no'});
  try {
    const token = await srv.join('Bout Tester', 'region-1'), file = join(srv.dir, 'world.json');
    const none = await srv.call('/personal-combat', {token, body: {action: 'start'}});
    assert.notEqual(none.status, 200); assert.match(JSON.stringify(none.data), /Nobody has stopped you/);
    const at = (await srv.call('/exploration', {token})).data, place = at.town ?? at.places.find(p => ['city', 'village'].includes(p.type)).id;
    await srv.stop({keep: true});
    const w = JSON.parse(readFileSync(file, 'utf8')), a = Object.values(w.actors).find(x => x.name === 'Bout Tester');
    const foe = Object.values(w.actors).find(x => x.alive && x.kind === 'npc' && !x.accountId && x.age >= 25 && !x.provisionalAge && x.regionId === a.regionId);
    w.exploration = {...w.exploration, journeys: {}, locations: {...w.exploration?.locations, [a.id]: place}, encounters: {[a.id]: {day: w.day, place, contact: foe.id, name: foe.name, kind: 'roadside pilgrim'}}};
    writeFileSync(file, JSON.stringify(w));
    srv = await startServer({RUN_CLOCK: 'no'}, {dir: srv.dir});
    const seen = async () => { const r = await srv.call('/settlement?place=' + encodeURIComponent(place), {token}); assert.equal(r.status, 200, place + JSON.stringify(r.data).slice(0, 200)); return r.data.exploration.bout; };
    assert.equal((await seen()).available, true, 'the page receives the offer');
    assert.equal((await srv.call('/personal-combat', {token, body: {action: 'start'}})).status, 200);
    let bout = await seen(); assert.equal(bout.status, 'active'); assert.ok(!JSON.stringify(bout).includes('seed'));
    for (let i = 0; i < 25 && bout.status === 'active'; i++) bout = (await srv.call('/personal-combat', {token, body: {action: 'attack'}})).data.result;
    assert.equal(bout.status, 'resolved'); assert.equal((await seen()).result, bout.result);
    assert.equal((await srv.call('/road-encounter', {token, body: {choice: 'continue'}})).status, 200);
    const ex = (await srv.call('/exploration', {token})).data; assert.equal(ex.encounter, null); assert.equal(ex.bout, null);
    const to = [...ex.places, ...ex.neighborPlaces].find(p => ['city', 'village'].includes(p.type) && p.id !== ex.location && p.id !== ex.town).id;
    assert.equal((await srv.call('/personal-travel', {token, body: {destination: to}})).status, 200);
    assert.equal((await srv.call('/exploration', {token})).data.journey.destination, to);
  } finally { await srv.stop(); }
});

// ---- Mid-journey: the same bout, offered where the road stop (exploration.js, ROAD_ENCOUNTERS_V2) holds the party.
const NOW = 1_900_000_000_000;
const nextDay = w => { w.day++; explorationTick(w, SECRET); };
function onTheRoad(t, {border = false, holdDays} = {}) {
  configureRoadEncounters({enabled: true, base: 1, adjust: false, holdDays, now: () => NOW}); t.after(() => configureRoadEncounters({}));
  const {w, a} = setup(); delete w.exploration.encounters[a.id];
  Object.assign(a, {accountId: 'acct-bout', soldiers: 0, army: {}, food: 200, gold: 200}); (w.accounts ??= {})['acct-bout'] = {id: 'acct-bout', actorId: a.id};
  const from = 'region-5-p0-c0-f0-fort'; w.exploration.locations[a.id] = from;
  const to = Object.values(w.geography.places).filter(p => p.region === 'region-0' && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1).find(p => planRoute(w, from, p.id)?.days >= 4).id;
  personalTravel(w, a.id, to); recordPresence(w, 'acct-bout', NOW);
  // Across the border: keep riding past earlier stops until whoever stops the party belongs to the next kingdom.
  for (let i = 0; i < 40; i++) {
    nextDay(w); const m = w.exploration.encounters[a.id]; if (!w.exploration.journeys[a.id]) break;
    if (m?.road && (!border || m.region !== a.regionId)) break;
    if (m) roadEncounterAction(w, a.id, {choice: 'continue'});
  }
  const m = w.exploration.encounters[a.id]; assert.ok(m?.road && w.exploration.journeys[a.id].paused, 'stopped mid-journey');
  const foe = w.actors[m.contact]; foe.health = 100; foe.relationships = {...foe.relationships, [a.id]: {...foe.relationships?.[a.id], trust: 60}};
  return {w, a, foe, m, to, from};
}
const ride = (w, id) => { for (let i = 0; i < 60 && w.exploration.journeys[id]; i++) { nextDay(w); if (w.exploration.encounters[id]?.road) roadEncounterAction(w, id, {choice: 'continue'}); } };

for (const ending of ['finish', 'yield', 'decline']) test('mid-journey ' + ending + ': the party stays where it stands, then rides the same road to the same place', t => {
  const {w, a, foe, to, from} = onTheRoad(t), j = w.exploration.journeys[a.id], before = structuredClone(j), food = a.food, purse = gold(w), town = w.exploration.locations[a.id];
  if (ending === 'decline') {
    foe.relationships[a.id].trust = 10;
    assert.match(boutView(w, a.id).reason, /do not trust you/); assert.throws(() => personalCombat(w, a.id, {action: 'start'}, SECRET), /do not trust you/);
    assert.equal(a.turnBudget?.used ?? 0, 0, 'a refusal costs nothing');
  } else {
    assert.equal(explorationMap(w, a.id).bout.available, true, 'the page is offered the bout');
    personalCombat(w, a.id, {action: 'start'}, SECRET);
    const v = ending === 'yield' ? personalCombat(w, a.id, {action: 'surrender'}, SECRET) : fight(w, a.id);
    assert.equal(v.status, 'resolved'); if (ending === 'yield') assert.equal(v.result, 'lost');
    assert.throws(() => personalCombat(w, a.id, {action: 'start'}, SECRET), /already crossed blades/); assert.equal(a.turnBudget.used, 1, 'paid for once');
  }
  assert.deepEqual(j, before, 'the bout does not move the journey'); assert.equal(w.exploration.locations[a.id], town);
  assert.equal(roadEncounterAction(w, a.id, {choice: 'continue'}).resumed, true);
  const k = w.exploration.journeys[a.id];
  assert.equal(k.paused, undefined); assert.equal(k.destination, to); assert.equal(k.due, before.due); assert.deepEqual(k.route, before.route);
  assert.equal(a.food, food); assert.equal(gold(w), purse); assert.ok(a.alive && foe.alive);
  assert.equal(boutView(w, a.id), null); assert.throws(() => roadEncounterAction(w, a.id, {choice: 'continue'}), /No available encounter/);
  assert.equal(journeyOrigin(w, a.id), from);
  ride(w, a.id); assert.equal(w.exploration.locations[a.id], to, 'arrives where it set out for');
});

test('mid-journey across a border: whoever stops you there can spar though you still count as from home', t => {
  const {w, a, foe, m} = onTheRoad(t, {border: true});
  assert.notEqual(m.region, a.regionId); assert.equal(foe.regionId, m.region);
  assert.equal(boutView(w, a.id).available, true); assert.equal(personalCombat(w, a.id, {action: 'start'}, SECRET).status, 'active');
});

test('mid-journey overnight: the bout keeps through a held day and a reload, and is never paid for twice', t => {
  let {w, a} = onTheRoad(t);
  personalCombat(w, a.id, {action: 'start'}, SECRET); const due = w.exploration.journeys[a.id].due;
  nextDay(w); w = JSON.parse(JSON.stringify(w)); a = w.actors[a.id];
  assert.equal(w.exploration.journeys[a.id].due, due + 1, 'held one day, none lost'); assert.equal(boutView(w, a.id).status, 'active');
  assert.throws(() => personalCombat(w, a.id, {action: 'start'}, SECRET), /already crossed blades/);
  assert.equal(fight(w, a.id).status, 'resolved');
});

test('mid-journey Right of Absence: a player who leaves during a bout is not hurt and rides on; turning back ends it', t => {
  const {w, a, to} = onTheRoad(t); personalCombat(w, a.id, {action: 'start'}, SECRET);
  const {health, gold: purse, food} = a, due = w.exploration.journeys[a.id].due;
  configureRoadEncounters({enabled: true, base: 1, adjust: false, now: () => NOW + 864e5}); nextDay(w);
  assert.equal(boutView(w, a.id), null); assert.throws(() => personalCombat(w, a.id, {action: 'attack'}, SECRET), /No bout/);
  assert.deepEqual([a.health, a.gold, a.food], [health, purse, food]);
  const j = w.exploration.journeys[a.id]; assert.equal(j.paused, undefined); assert.equal(j.destination, to); assert.equal(j.due, due);
  const o = onTheRoad(t); personalCombat(o.w, o.a.id, {action: 'start'}, SECRET); cancelJourney(o.w, o.a.id);
  assert.equal(boutView(o.w, o.a.id), null);
});
