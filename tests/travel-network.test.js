// Functional transport (v0.40 Phase II): the road and waterway network drives journeys, marches and caravans.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy, march, marchPlan} from '../strategy.js';
import {explorationMap, personalTravel, travelPlan, explorationTick} from '../exploration.js';
import {planRoute, routeGeometry, seatOf, transport, nodeFor} from '../travel-network.js';
import {travelPreview, activeRoutes} from '../travel-view.js';
import {initializeGeography} from '../geography.js';

function traveller(region = 'region-1') {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === region);
  a.kind = 'player'; a.soldiers = 0; a.army = {}; a.food = 200; a.gold = 200;
  explorationMap(w, a.id);
  return {w, a};
}
const places = (w, region, type) => Object.values(w.geography.places).filter(p => p.region === region && p.type === type).sort((x, y) => x.id.localeCompare(y.id));
const clear = (w, season = 'summer') => { for (const r of Object.values(w.regions)) r.weather = {...r.weather, season, condition: 'clear', travel: 100}; };

test('every settlement is reachable from its kingdom seat, deterministically, without moving any settlement', () => {
  const {w} = traveller(), before = JSON.stringify(w.geography.places);
  clear(w);
  for (const r of Object.keys(w.regions)) {
    const seat = seatOf(w, r);
    for (const p of places(w, r, 'village').filter((_, i) => i % 37 === 0)) {
      const a = planRoute(w, seat, p.id), b = planRoute(w, seat, p.id);
      assert.ok(a && a.days >= 1, 'route to ' + p.id);
      assert.deepEqual(a, b);
      assert.equal(a.via[0], seat); assert.equal(a.via.at(-1), p.id);
    }
  }
  assert.equal(JSON.stringify(w.geography.places), before, 'canonical geography untouched');
  assert.equal(nodeFor(w, places(w, 'region-1', 'city')[0].id + '-tavern'), places(w, 'region-1', 'city')[0].id, 'a tavern resolves to its town');
});

test('journey time follows distance and road class: near places are quick, far ones slow', () => {
  const {w} = traveller(); clear(w);
  const seat = seatOf(w, 'region-1'), vs = places(w, 'region-1', 'village');
  const routes = vs.map(v => planRoute(w, seat, v.id)).sort((x, y) => x.length - y.length);
  assert.ok(routes[0].days <= 2, 'the nearest village is a short trip');
  assert.ok(routes.at(-1).days > routes[0].days, 'the farthest village takes longer');
  const neighbour = planRoute(w, seat, seatOf(w, w.regions['region-1'].neighbors[0]));
  assert.ok(neighbour.days >= 2 && neighbour.days <= 7, 'neighbouring capitals: ' + neighbour.days + ' days');
  const army = planRoute(w, seat, seatOf(w, w.regions['region-1'].neighbors[0]), {mode: 'army', party: 90});
  assert.ok(army.days >= neighbour.days, 'an army is no faster than a rider');
  assert.equal(army.food, Math.ceil(90 * army.days / 3));
});

test('seasons and weather: spring floods fords, winter snow closes passes, storms slow every road', () => {
  const {w} = traveller(); clear(w, 'summer');
  const t = transport(w);
  // a deep ford that is still the way in spring (since lane #23's local roads, many have a dry way round)
  clear(w, 'spring');
  const fordEdge = t.edges.find(e => e.cross?.some(c => c.kind === 'ford' && c.w >= 1.2) && planRoute(w, e.a, e.b).edges.includes(e.i));
  clear(w, 'summer');
  const passEdge = t.edges.find(e => e.maxElevation > 1500 && e.cls !== 'track');
  assert.ok(fordEdge && passEdge, 'the network has deep fords and mountain passes');
  const summerFord = planRoute(w, fordEdge.a, fordEdge.b);
  clear(w, 'spring'); const springFord = planRoute(w, fordEdge.a, fordEdge.b);
  assert.ok(springFord.risks.some(r => r.kind === 'swollen-ford'));
  assert.ok(springFord.days >= summerFord.days);
  clear(w, 'winter'); const winterPass = planRoute(w, passEdge.a, passEdge.b);
  assert.ok(winterPass.risks.some(r => r.kind === 'snowbound-pass'));
  clear(w, 'summer'); const summerPass = planRoute(w, passEdge.a, passEdge.b);
  assert.ok(winterPass.days > summerPass.days || winterPass.days === summerPass.days && summerPass.days === 1);
  const seat = seatOf(w, 'region-1'), far = seatOf(w, w.regions['region-1'].neighbors[0]);
  const calm = planRoute(w, seat, far);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, condition: 'storm', travel: 50};
  assert.ok(planRoute(w, seat, far).days > calm.days, 'storms slow the same road');
});

test('a personal journey stores the planned road; the route shown is the route travelled', () => {
  const {w, a} = traveller(); clear(w);
  const dest = places(w, 'region-1', 'village')[40];
  const preview = travelPreview(w, a.id, dest.id);
  assert.ok(preview.ok, preview.why);
  const food = a.food, j = personalTravel(w, a.id, dest.id);
  assert.equal(j.due - j.departed, preview.route.days);
  assert.equal(a.food, food - preview.route.food);
  const shown = activeRoutes(w, a.id).routes[0];
  assert.equal(shown.kind, 'journey');
  assert.deepEqual(shown.geometry, preview.route.geometry, 'atlas line equals the preview and the stored route');
  assert.ok(shown.geometry.geometry.coordinates.length > 2);
  w.day = j.due; explorationTick(w, 's'.repeat(32));
  assert.equal(w.exploration.locations[a.id], dest.id, 'arrives where the route ends');
});

test('regression: a pending road encounter no longer blocks the next journey; refusals say why', () => {
  const {w, a} = traveller(); clear(w);
  const [one, two] = places(w, 'region-1', 'village');
  w.exploration.encounters[a.id] = {day: w.day, place: one.id, contact: 'x', name: 'A stranger', kind: 'wandering scholar'};
  assert.ok(travelPlan(w, a.id, two.id).ok, 'an encounter is not a reason to refuse');
  personalTravel(w, a.id, two.id);
  assert.equal(w.exploration.encounters[a.id], undefined, 'setting out moves on from the encounter');
  assert.throws(() => personalTravel(w, a.id, one.id), /already on the road/);
  const {w: w2, a: b} = traveller(); b.food = 0;
  assert.throws(() => personalTravel(w2, b.id, places(w2, 'region-1', 'village')[60].id), /Insufficient provisions: \d+ food needed/);
  b.food = 100; b.soldiers = 30;
  personalTravel(w2, b.id, places(w2, 'region-1', 'village')[60].id); // lane #96: soldiers accompany their commander
  assert.equal(b.soldiers, 30); assert.ok(w2.exploration.journeys[b.id]);
});

test('marches follow the road from the army to the neighbouring seat; tolls go to the treasury', () => {
  const {w, a} = traveller(); clear(w);
  a.soldiers = 60; a.army = {levy: 60}; a.food = 500; a.gold = 500;
  const to = w.regions['region-1'].neighbors[0], plan = marchPlan(w, a.id, to);
  assert.ok(plan.via.at(-1) === seatOf(w, to));
  const treasury = w.regions['region-1'].treasury, gold = a.gold;
  march(w, a.id, to);
  const m = w.travel[a.id];
  assert.equal(m.due - m.departed, plan.days); assert.equal(m.cost, plan.food);
  assert.equal(a.gold, gold - plan.toll); assert.equal(w.regions['region-1'].treasury, treasury + plan.toll);
  assert.equal(activeRoutes(w, a.id).routes[0].kind, 'march');
  assert.equal(a.soldiers, 60, 'no soldiers lost to planning');
});

test('old saves: a journey and a march without a stored route still complete', () => {
  const {w, a} = traveller(); clear(w);
  const dest = places(w, 'region-1', 'village')[3];
  w.exploration.journeys[a.id] = {destination: dest.id, origin: 'region-1', due: w.day + 1};
  assert.equal(activeRoutes(w, a.id).routes[0].geometry, null);
  w.day += 1; explorationTick(w, 's'.repeat(32));
  assert.equal(w.exploration.locations[a.id], dest.id);
});

test('preview privacy: bandit and weather warnings only for observed kingdoms', () => {
  const {w, a} = traveller(); clear(w);
  const to = w.regions['region-1'].neighbors[0];
  for (const r of Object.values(w.regions)) r.banditStrength = 90;
  a.soldiers = 20; a.army = {levy: 20};
  const view = travelPreview(w, a.id, to, 'army');
  assert.ok(view.route.risks.some(t => t.endsWith(w.regions['region-1'].name)), 'own kingdom is observed');
  assert.ok(!view.route.risks.some(t => /Bandits/.test(t) && t.endsWith(w.regions[to].name)), 'foreign bandit strength is intelligence');
  assert.equal(travelPreview(w, a.id, 'region-1', 'army').ok, false);
});

test('a world day with travelling NPCs stays within budget and consistent', () => {
  const {w} = traveller(); clear(w);
  const t0 = performance.now(); tick(w, 's'.repeat(32)); const ms = performance.now() - t0;
  assert.ok(ms < 8000, 'one day ' + Math.round(ms) + ' ms');
  for (const [id, j] of Object.entries(w.exploration?.journeys ?? {})) assert.ok(j.due > w.day - 1 && w.actors[id], 'journeys are live');
});

test('the atlas draws a marching army on its stored road and an encamped army at its camp', async () => {
  const {liveActivity} = await import('../atlas-live.js');
  const {routePoints} = await import('../travel-network.js');
  const {w, a} = traveller(); clear(w);
  a.soldiers = 40; a.army = {levy: 40}; a.food = 500; a.gold = 500;
  march(w, a.id, w.regions['region-1'].neighbors[0]);
  const m = w.travel[a.id]; w.day = m.departed + Math.floor((m.due - m.departed) / 2);
  const item = liveActivity(w, a.id).items.find(i => i.kind === 'army' && i.own);
  const pts = routePoints(w, m.route), near = Math.min(...pts.map(p => Math.hypot(p[0] - item.x, p[1] - item.y)));
  assert.ok(near < 1.5, 'army sits on its road (' + near.toFixed(2) + ')');
  delete w.travel[a.id]; a.regionId = 'region-1';
  const camp = places(w, 'region-1', 'village')[5]; w.encampments = {[a.id]: {place: camp.id, region: 'region-1'}};
  const still = liveActivity(w, a.id).items.find(i => i.kind === 'army' && i.own);
  const {visualPosition} = await import('../atlas-cache.js'); const [cx, cy] = visualPosition(camp);
  assert.ok(Math.hypot(still.x - cx, still.y - cy) < .5, 'camped army is at its camp');
});
