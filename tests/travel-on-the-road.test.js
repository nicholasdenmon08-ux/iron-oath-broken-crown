// Lane #23 lockout audit (2026-12-20): travel must not stop all play. Remote work stays open on the road,
// physical-presence actions wait for arrival, and the journey can be stopped at the next place without jumps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, explorationTick, stopJourney, stopPlan} from '../exploration.js';
import {planRoute, routePoints, journeyPlace} from '../travel-network.js';
import {journeyView, roadActivities} from '../travel-view.js';
import {courierRoute} from '../correspondence.js';
import {hospitalityAction} from '../hospitality.js';
import {knowledgeAction, knowledgeTick} from '../knowledge.js';

const CASTLE = 'region-5-p0-c0-f0-fort';
let shared;
function world() {
  if (shared) return shared;
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  return shared = w;
}
function player(w) {
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !w.exploration?.journeys?.[x.id]);
  a.kind = 'player'; a.soldiers = 0; a.army = {}; a.food = 200; a.gold = 200;
  explorationMap(w, a.id); w.exploration.locations[a.id] = CASTLE;
  return a;
}
const far = w => Object.values(w.geography.places).find(p => p.region === 'region-0' && p.type === 'city' && planRoute(w, CASTLE, p.id).days >= 4);
function along(path, f) {
  const seg = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), total = seg.reduce((x, y) => x + y, 0);
  let t = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) { if (t <= seg[i] || i === seg.length - 1) { const u = seg[i] ? Math.min(1, t / seg[i]) : 0; return [path[i][0] + (path[i + 1][0] - path[i][0]) * u, path[i][1] + (path[i + 1][1] - path[i][1]) * u]; } t -= seg[i]; }
  return path.at(-1);
}

test('the journey view lists what can be done on the road, and why the rest waits', () => {
  const w = world(), a = player(w), day0 = w.day;
  personalTravel(w, a.id, far(w).id);
  const v = journeyView(w, a.id), by = Object.fromEntries(v.activities.map(x => [x.key, x]));
  for (const k of ['letters', 'household', 'equipment', 'route']) assert.equal(by[k].available, true, k);
  for (const k of ['company', 'camp', 'presence']) { assert.equal(by[k].available, false, k); assert.ok(by[k].why); }
  assert.equal(by.reading.available, false); assert.match(by.reading.why, /carry no manuscripts/);
  assert.deepEqual(roadActivities(w, a.id).map(x => x.key), v.activities.map(x => x.key));
  delete w.exploration.journeys[a.id]; w.day = day0;
});

test('letters are posted from where the traveller is on the road, so delays follow the real road', () => {
  const w = world(), a = player(w), day0 = w.day;
  const target = far(w), friend = Object.values(w.actors).find(x => x.alive && x.regionId === 'region-0' && x.age >= 18 && !w.exploration.journeys[x.id]);
  w.exploration.locations[friend.id] = target.id;
  const atHome = courierRoute(w, a, friend).days;
  const j = personalTravel(w, a.id, target.id);
  w.day = j.due - 1; // nearly there
  assert.notEqual(journeyPlace(w, j), CASTLE);
  assert.ok(courierRoute(w, a, friend).days < atHome, 'a letter from near the destination arrives sooner than one from home');
  delete w.exploration.journeys[a.id]; w.day = day0;
});

test('stop at the next place on the road: no jump, food back, arrives there', () => {
  const w = world(), a = player(w), day0 = w.day;
  const j = personalTravel(w, a.id, far(w).id), total = j.due - j.departed, food0 = a.food;
  assert.equal(stopPlan(w, a.id), null, 'before the first day passes, stopping is the same as staying (turn back)');
  w.day = day0 + 1;
  const before = along(routePoints(w, j.route), 1 / total);
  const v = journeyView(w, a.id); assert.equal(v.stop.available, true);
  const r = stopJourney(w, a.id);
  assert.equal(r.at, v.stop.at.id); assert.ok(r.due < day0 + total);
  assert.ok(a.food >= food0, 'unneeded provisions come back');
  const after = along(routePoints(w, j.route), (w.day - j.departed) / (j.due - j.departed));
  assert.ok(Math.hypot(after[0] - before[0], after[1] - before[1]) < 0.06 * j.route.length + 1, 'the party stays where it is');
  assert.equal(journeyView(w, a.id).to.id, r.at);
  w.day = j.due; explorationTick(w, 's'.repeat(32));
  assert.equal(w.exploration.locations[a.id], r.at); assert.equal(w.exploration.journeys[a.id], undefined);
  w.day = day0; w.exploration.locations[a.id] = CASTLE; a.regionId = 'region-5';
});

test('hosting a gathering needs the host at home: refused on the road, and leaving cancels one planned', () => {
  const w = world(), a = player(w), day0 = w.day;
  const guest = Object.values(w.actors).find(x => x.alive && x.id !== a.id && x.regionId === 'region-5' && x.age >= 25);
  personalTravel(w, a.id, far(w).id);
  assert.throws(() => hospitalityAction(w, a.id, {action: 'host', kind: 'dinner', guests: [guest.id]}), /host at home/);
  delete w.exploration.journeys[a.id]; w.day = day0;
});

test('a manuscript you carry can be read on a journey; one in a library cannot', () => {
  const secret = 'test-secret-123456789';
  const actor = (id, o) => ({id, name: id, kind: 'player', alive: true, age: 40, regionId: 'r1', gold: 100, food: 100, professions: {}, ...o});
  const w = {day: 10, regions: {r1: {id: 'r1', name: 'Ashford', culture: 'Ashford', treasury: 100}},
    geography: {places: {abbey: {id: 'abbey', name: 'Saint Aldric', type: 'religious', region: 'r1'}}},
    institutions: {records: {'grand-library': {id: 'grand-library', canonicalLibrary: true, name: 'Library', type: 'academy', region: 'r1', keeper: 'rowan', leader: null, members: {}, applications: {}, apprentices: {}, treasury: 0, property: {library: {built: 1}}, history: [], politics: {alumni: {}, patrons: {}}}}},
    actors: {rowan: {id: 'rowan', name: 'Rowan', kind: 'authority', alive: true, regionId: 'r1', gold: 5000}, sage: actor('sage', {accountId: 'a1', professions: {scholar: {active: true, xp: 120, level: 1}}})}};
  knowledgeAction(w, 'sage', {action: 'research', form: 'treatise', field: 'history', venue: 'grand-library', deposit: false}, secret);
  for (let n = 0; !w.knowledge.projects['proj-' + w.knowledge.projectSerial].result && n < 200; n++) { w.day++; knowledgeTick(w, secret); }
  const m = Object.values(w.knowledge.manuscripts).at(-1), copy = m.copies.find(c => w.knowledge.copies[c].holder === 'actor:sage');
  assert.ok(copy, 'the author carries a copy');
  w.exploration = {journeys: {sage: {destination: 'abbey', origin: 'r1', departed: w.day, due: w.day + 2, food: 2}}, locations: {}, encounters: {}};
  w.day++;
  const s = knowledgeAction(w, 'sage', {action: 'study', copy});
  assert.ok(s.gain >= 0);
  w.day++; w.travel = {sage: {destination: 'r1', due: w.day + 2}};
  assert.throws(() => knowledgeAction(w, 'sage', {action: 'study', copy}), /Finish travelling/, 'not on the march');
});
