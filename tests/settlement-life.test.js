// NPC daily life, building interiors, time-free local movement and visible ageing (overnight-settlements).
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel} from '../exploration.js';
import {settlementView} from '../settlement-view.js';
import {tavernConversation} from '../social-memory.js';
import {townSchedules, hourOf, phaseOf, townBuildings, homeOf, GAME_DAY_MS} from '../npc-schedule.js';
import {interiorView, interiorAction, ALMS} from '../settlement-interiors.js';
import {appearanceOf} from '../appearance.js';

function city() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const place = Object.values(w.geography.places).filter(p => p.type === 'city')
    .sort((a, b) => Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === b.region).length - Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === a.region).length)[0];
  const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.kind === 'npc' && a.regionId === place.region);
  me.kind = 'player'; me.gold = 100; me.food = 50; explorationMap(w, me.id); w.exploration.locations[me.id] = place.id;
  // a full street: ten adults of the region recorded in this city (test setup only)
  for (const a of Object.values(w.actors).filter(a => a.alive && a.kind === 'npc' && a.age >= 18 && a.age < 50 && a.id !== me.id && !w.travel?.[a.id]).slice(0, 10)) { a.regionId = place.region; w.exploration.locations[a.id] = place.id; }
  const local = () => settlementView(w, me.id, place.id, {hour: 10}).people.filter(p => p.present && p.kind === 'npc');
  return {w, me, place, local};
}
const at = (w, place, me, hour) => settlementView(w, me.id, place.id, {hour});
const professional = (w, id, calling) => { w.actors[id].professions = {[calling]: {active: true, xp: 40}}; };

test('the hour of the day follows the persisted world clock, and phases cover the whole day', () => {
  const w = {clock: {nextTickAt: 1_000_000 + GAME_DAY_MS}};
  assert.equal(hourOf(w, 1_000_000), 0);
  assert.equal(hourOf(w, 1_000_000 + GAME_DAY_MS / 2), 12);
  assert.equal(hourOf(w, 1_000_000 + GAME_DAY_MS - 1), 23);
  assert.ok(hourOf({}, 5) >= 0 && hourOf({}, 5) < 24, 'no clock: real time within the hour');
  assert.deepEqual([0, 6, 9, 12, 15, 19, 23].map(phaseOf), ['night', 'dawn', 'morning', 'midday', 'afternoon', 'evening', 'night']);
});

test('schedules are deterministic per day and hour, and change with the time of day', () => {
  const {w, me, place} = city();
  const a = at(w, place, me, 10), b = at(w, place, me, 10), night = at(w, place, me, 1);
  assert.deepEqual(a.people.map(p => p.schedule), b.people.map(p => p.schedule));
  assert.equal(a.life.phase, 'morning'); assert.equal(night.life.phase, 'night');
  const npcs = night.people.filter(p => p.present && p.kind === 'npc');
  assert.ok(npcs.length >= 3, 'people live here');
  const home = npcs.filter(p => p.schedule.at === 'house' && p.schedule.indoors);
  assert.ok(home.length / npcs.length > .5, 'most people are at home at night');
  assert.ok(a.people.some((p, i) => JSON.stringify(p.schedule) !== JSON.stringify(night.people[i].schedule)), 'the morning differs from the night');
});

test('work follows profession and employment: the smith at the forge, the priest at services, guards on watch, merchants at stalls', () => {
  const {w, me, place, local} = city(), [smith, priest, guard, trader] = local();
  assert.ok(trader, 'four townspeople');
  professional(w, smith.id, 'artisan'); professional(w, priest.id, 'clergy'); professional(w, guard.id, 'soldier'); professional(w, trader.id, 'merchant');
  const B = townBuildings(w, place), day = at(w, place, me, 10), get = id => day.people.find(p => p.id === id).schedule;
  assert.ok(B.smithy && B.chapel && B.market, 'a city has a smithy, a chapel and a market');
  assert.equal(get(smith.id).at, 'smithy'); assert.match(get(smith.id).activity, /forge/); assert.equal(get(smith.id).indoors, true);
  assert.equal(get(trader.id).at, 'market'); assert.equal(get(trader.id).indoors, false);
  const g = get(guard.id); assert.ok(['barracks', 'keep', 'hall', 'market'].includes(g.at) || /asleep|mending/.test(g.activity), 'a guard is on watch, or sleeping off the night watch');
  assert.equal(at(w, place, me, 6).people.find(p => p.id === priest.id).schedule.at, 'chapel', 'the priest leads dawn prayers');
  w.day = Math.ceil((w.day + 1) / 7) * 7; // a holy day
  const holy = at(w, place, me, 9); assert.equal(holy.life.holyDay, true);
  assert.match(holy.people.find(p => p.id === priest.id).schedule.activity, /service/);
});

test('apprentices work beside their mentor; minors and concealed heirs are never placed or named', () => {
  const {w, me, place, local} = city(), [smith, student, heir] = local();
  professional(w, smith.id, 'artisan');
  w.society ??= {}; w.society.mentorship ??= {bonds: {}}; w.society.mentorship.bonds ??= {};
  w.society.mentorship.bonds.b1 = {id: 'b1', mentor: smith.id, student: student.id, profession: 'artisan', status: 'active'};
  let v = at(w, place, me, 10);
  const s = v.people.find(p => p.id === student.id).schedule, m = v.people.find(p => p.id === smith.id).schedule;
  assert.equal(s.building, m.building, 'same workplace'); assert.equal(s.apprenticeOf, smith.id); assert.deepEqual(s.with.map(x => x.id), [smith.id]);
  assert.match(m.activity, new RegExp('teaching ' + student.name));
  // the student becomes a minor: no longer listed, and the mentor's line no longer names them
  w.actors[student.id].age = 15;
  v = at(w, place, me, 10);
  assert.equal(v.people.some(p => p.id === student.id), false);
  const m2 = v.people.find(p => p.id === smith.id).schedule;
  assert.doesNotMatch(m2.activity, new RegExp(student.name)); assert.match(m2.activity, /with an apprentice/);
  assert.equal(JSON.stringify(v).includes('"' + student.id + '"'), false, 'the minor appears nowhere in the view');
  // a concealed heir is equally absent, and absent from everyone's company
  w.protectedHeirs = {h: {heir: heir.id, status: 'protected', parent: 'nobody'}};
  w.actors[heir.id].relationships = {[smith.id]: {bond: 'friend', acknowledged: true}}; w.actors[smith.id].relationships = {[heir.id]: {bond: 'friend', acknowledged: true}};
  for (const hour of [1, 6, 10, 12, 15, 19]) assert.equal(JSON.stringify(at(w, place, me, hour)).includes('"' + heir.id + '"'), false, 'hour ' + hour);
});

test('evenings follow relationships and circumstances: friends visit, families gather, the inn fills', () => {
  const {w, me, place, local} = city(), people = local();
  const [a, b] = people;
  w.actors[a.id].relationships = {[b.id]: {bond: 'friend', acknowledged: true}}; w.actors[b.id].relationships = {[a.id]: {bond: 'friend', acknowledged: true}};
  const kinds = new Set(); let friendSeen = false;
  for (let d = 0; d < 21; d++) {
    w.day += 1;
    const v = at(w, place, me, 19);
    for (const p of v.people.filter(p => p.present && p.kind === 'npc')) { kinds.add(p.schedule.at); if (p.id === a.id && p.schedule.with.some(x => x.id === b.id)) friendSeen = true; }
  }
  assert.ok(kinds.has('tavern') && kinds.has('house'), 'evenings at the inn and at home: ' + [...kinds]);
  assert.ok(friendSeen, 'friends spend evenings together');
  w.actors[a.id].health = 20;
  assert.match(at(w, place, me, 10).people.find(p => p.id === a.id).schedule.activity, /recover/);
});

test('interiors: the smithy holds the smith, the chapel takes alms into the treasury, homes have their household', () => {
  const {w, me, place, local} = city(), [smith, priest] = local();
  professional(w, smith.id, 'artisan'); professional(w, priest.id, 'clergy');
  const B = townBuildings(w, place);
  const forge = interiorView(w, me.id, place.id, B.smithy.id, {hour: 10});
  assert.equal(forge.building.kind, 'smithy'); assert.ok(forge.occupants.some(o => o.id === smith.id));
  assert.ok(forge.actions.some(x => x.id === 'mentor' && x.body.other === smith.id));
  const chapel = interiorView(w, me.id, place.id, B.chapel.id, {hour: 10});
  assert.ok(chapel.actions.some(x => x.id === 'alms'));
  const region = w.regions[place.region], gold = me.gold, treasury = region.treasury;
  interiorAction(w, me.id, {action: 'alms', place: place.id, building: B.chapel.id});
  assert.equal(me.gold, gold - ALMS); assert.equal(region.treasury, treasury + ALMS, 'conserved: from purse to treasury');
  assert.throws(() => interiorAction(w, me.id, {action: 'alms', place: place.id, building: B.chapel.id}), /already/);
  const sleeper = at(w, place, me, 2).people.find(p => p.present && p.kind === 'npc' && p.schedule.at === 'house');
  const house = interiorView(w, me.id, place.id, sleeper.schedule.building, {hour: 2});
  assert.equal(house.building.kind, 'house'); assert.ok(house.occupants.some(o => o.id === sleeper.id));
  assert.equal(sleeper.schedule.building, homeOf(w, w.actors[sleeper.id], B.houses));
  if (B.barracks || B.keep) assert.ok(interiorView(w, me.id, place.id, (B.barracks ?? B.keep).id, {hour: 10}).actions.some(x => x.id === 'drill'));
  assert.throws(() => interiorView(w, me.id, place.id, 'civic:nowhere'), /no such building/);
  assert.throws(() => interiorView(w, me.id, place.id, 'house:9999'), /no such building/);
  w.exploration.locations[me.id] = Object.values(w.geography.places).find(p => p.type === 'city' && p.region !== place.region).id;
  assert.throws(() => interiorView(w, me.id, place.id, B.smithy.id), /Travel to/);
});

test('walking, entering and leaving buildings and talking never advance game time', () => {
  const {w, me, place, local} = city();
  w.clock = {nextTickAt: Date.now() + 1234567};
  const clock = () => JSON.stringify([w.day, w.clock, w.exploration.journeys[me.id] ?? null, w.travel?.[me.id] ?? null, me.food]);
  const before = clock();
  const B = townBuildings(w, place), tavern = B.tavern;
  // walk into the tavern, back out, and on to the library if the town has one
  const inn = personalTravel(w, me.id, tavern.placeId); assert.equal(inn.days, 0); assert.equal(w.exploration.locations[me.id], tavern.placeId);
  assert.equal(clock(), before, 'entering the tavern');
  personalTravel(w, me.id, place.id); assert.equal(w.exploration.locations[me.id], place.id); assert.equal(clock(), before, 'leaving the tavern');
  if (B.library) { personalTravel(w, me.id, B.library.placeId); personalTravel(w, me.id, place.id); assert.equal(clock(), before, 'the library and back'); }
  // entering and leaving the town's own buildings is a read: the whole world is untouched
  settlementView(w, me.id, place.id); // the first read lazily creates the empty society ledgers (society-common.js), as before
  const snapshot = JSON.stringify(w);
  for (const b of [B.smithy, B.chapel, B.hall, B.barracks, B.keep, B.stable].filter(Boolean)) interiorView(w, me.id, place.id, b.id);
  interiorView(w, me.id, place.id, 'house:0');
  for (const h of [0, 6, 10, 12, 15, 19, 23]) settlementView(w, me.id, place.id, {hour: h});
  assert.ok(JSON.stringify(w) === snapshot, 'looking around and stepping inside change nothing');
  // talking
  const other = local()[0];
  w.actors[other.id].trust = {[me.id]: 60};
  tavernConversation(w, me.id, other.id);
  assert.equal(clock(), before, 'talking');
});

test('visible ageing: child, youth, adult and elder come from persistent age; identity does not change', () => {
  const w = initializeStrategy(seedWorld(600)), a = Object.values(w.actors).find(x => x.alive && x.kind === 'npc');
  const look = age => { a.age = age; return appearanceOf(w, a.id); };
  const [child, youth, adult, elder] = [8, 15, 30, 70].map(look);
  assert.deepEqual([child, youth, adult, elder].map(x => x.body.stage), ['child', 'youth', 'adult', 'elder']);
  assert.equal(child.identity.beard, -1); assert.ok(elder.body.stoop > 0); assert.equal(adult.body.stoop, 0);
  assert.equal(child.identity.face, elder.identity.face, 'the same face through life');
  assert.ok(elder.identity.hair[2] > 60, 'greying hair');
});
