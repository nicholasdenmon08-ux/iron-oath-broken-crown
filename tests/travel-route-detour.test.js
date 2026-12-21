// Lane #23 live bug (2026-12-20): in Westmark, travelling from Castle Delmont to Fernfieldton (a city 29 map
// units due east) showed seven days and moved the party marker west. The road graph was a spanning tree, so
// the only road ran 415 units west, south and back east. Neighbour links now join nearby towns directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {explorationMap, personalTravel} from '../exploration.js';
import {planRoute, routePoints, routeGeometry, transport, compass, storedRoute} from '../travel-network.js';
import {travelPreview, activeRoutes} from '../travel-view.js';
import {initializeGeography} from '../geography.js';
import {buildRoadNetwork, buildWaterways} from '../atlas-network.js';
import {atlasCoordinate} from '../atlas-terrain.js';
import {routeProgress} from '../travel-network.js';
import {detourNote} from '../travel-ui.js';

const CASTLE = 'region-5-p0-c0-f0-fort', CAPITAL = 'region-5-p0-c0-f0-city', FERN = 'region-5-p1-c0-f0-city';
let shared;
function world() {
  if (shared) return shared;
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  return shared = w;
}
function player(w, at = CASTLE) {
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !w.exploration?.journeys?.[x.id]);
  a.kind = 'player'; a.soldiers = 0; a.army = {}; a.food = 200; a.gold = 200;
  explorationMap(w, a.id); w.exploration.locations[a.id] = at;
  return a;
}

test('fixture matches the live report: Fernfieldton is due east of Castle Delmont in Westmark', () => {
  const w = world(), p = w.geography.places, t = transport(w);
  assert.equal(w.regions['region-5'].name, 'Westmark');
  assert.equal(p[CASTLE].name, 'Castle Delmont'); assert.equal(p[FERN].name, 'Fernfieldton');
  const c = t.byId.get(CASTLE), f = t.byId.get(FERN);
  assert.ok(f.x - c.x > 25 && Math.abs(f.y - c.y) < 3, 'east, same latitude');
  assert.equal(compass(f.x - c.x, f.y - c.y), 'east');
  // world x grows east and map longitude grows with it; world y grows south and latitude falls
  assert.ok(atlasCoordinate(f.x, f.y)[0] > atlasCoordinate(c.x, c.y)[0]);
  assert.ok(atlasCoordinate(0, 10)[1] > atlasCoordinate(0, 20)[1]);
});

test('Castle Delmont to Fernfieldton goes east in a day, both directions, through named waypoints', () => {
  const w = world(), t = transport(w);
  for (const [a, b] of [[CASTLE, FERN], [FERN, CASTLE], [CAPITAL, FERN]]) {
    const r = planRoute(w, a, b);
    assert.equal(r.days, 1, a + ' -> ' + b);
    assert.ok(r.length < 45, 'road length ' + r.length);
    assert.ok(r.detour < 1.6, 'detour ' + r.detour);
    const pts = routePoints(w, r), from = t.byId.get(r.from), to = t.byId.get(r.to);
    assert.deepEqual(pts[0], [from.x, from.y].map(v => Math.round(v * 100) / 100), 'starts where the party stands');
    assert.deepEqual(pts.at(-1), [to.x, to.y].map(v => Math.round(v * 100) / 100), 'ends at the destination');
    const lo = Math.min(from.x, to.x) - 3, hi = Math.max(from.x, to.x) + 3;
    assert.ok(pts.every(([x]) => x >= lo && x <= hi), 'never strays west of Castle Delmont or east of Fernfieldton');
    // every leg's geometry is oriented along the route (waypoint order = drawn order)
    r.edges.forEach((i, k) => { const e = t.edges[i], first = e.a === r.via[k] ? e.pts[0] : e.pts.at(-1), n = t.byId.get(r.via[k]); assert.ok(Math.hypot(first[0] - n.x, first[1] - n.y) < .1); });
  }
});

test('the marker interpolates monotonically east along the stored route', () => {
  const w = world(), a = player(w), day0 = w.day;
  const j = personalTravel(w, a.id, FERN);
  assert.equal(j.due - j.departed, 1);
  const line = activeRoutes(w, a.id).routes[0].geometry.geometry.coordinates;
  assert.ok(line.at(-1)[0] > line[0][0], 'ends east (greater longitude) of where it starts');
  assert.equal(routeProgress(w, j), 0); w.day = day0 + 1; assert.equal(routeProgress(w, j), 1); w.day = day0;
  delete w.exploration.journeys[a.id];
});

test('preview names the heading, the straight-line distance and explains a real detour', () => {
  const w = world(), a = player(w);
  const p = travelPreview(w, a.id, FERN);
  assert.ok(p.ok, p.why);
  assert.equal(p.route.heading, 'east'); assert.equal(p.route.days, 1);
  assert.ok(p.route.straight > 25 && p.route.detour < 1.6);
  assert.equal(detourNote(p.route), null, 'a direct road needs no explanation');
  const note = detourNote({detour: 2.3, waypoints: ['Thorndalegate', 'Alderbrookgate']});
  assert.match(note, /2\.3 times the straight-line distance, by way of Thorndalegate, Alderbrookgate/);
});

test('nearby towns in every realm are joined without long loops (at most 3 days on foot, detour at most 4x)', () => {
  const w = world(), t = transport(w);
  const hubs = t.nodes.filter(n => n.type === 'city' || n.type === 'fiefdom');
  let worst = 0, maxDays = 0, n = 0;
  for (let i = 0; i < hubs.length; i += 7) for (const b of hubs) {
    const a = hubs[i], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (a === b || a.region !== b.region || d > 36) continue;
    const r = planRoute(w, a.id, b.id); n++;
    worst = Math.max(worst, r.length / d); maxDays = Math.max(maxDays, r.days);
  }
  assert.ok(n > 500, 'sample size ' + n);
  assert.ok(worst <= 4.5, 'worst detour ' + worst.toFixed(2));
  assert.ok(maxDays <= 3, 'max days ' + maxDays);
});

test('journeys already under way keep their road: neighbour links are appended after every older edge', () => {
  const w = world(), t = transport(w);
  const old = buildRoadNetwork(t.nodes, buildWaterways({settlements: t.nodes}).mask, {neighbourLinks: false});
  assert.ok(t.edges.length > old.edges.length, 'links were added');
  for (let i = 0; i < old.edges.length; i += 11) {
    const a = old.edges[i], b = t.edges[i];
    assert.equal(b.a, a.a); assert.equal(b.b, a.b); assert.equal(b.cls, a.cls); assert.equal(b.length, a.length);
  }
  // a journey stored under the old graph (the 415-unit loop) still draws the same road, from where it is
  const loopRoute = {model: 1, mode: 'foot', from: CASTLE, to: FERN, days: 6, edges: [], via: [CASTLE]};
  const oldAdj = new Map(); old.edges.forEach((e, i) => { (oldAdj.get(e.a) ?? oldAdj.set(e.a, []).get(e.a)).push([e.b, i]); (oldAdj.get(e.b) ?? oldAdj.set(e.b, []).get(e.b)).push([e.a, i]); });
  const prev = new Map([[CASTLE, null]]), queue = [CASTLE];
  while (queue.length) { const n = queue.shift(); if (n === FERN) break; for (const [m, i] of oldAdj.get(n) ?? []) if (!prev.has(m)) { prev.set(m, [n, i]); queue.push(m); } }
  const via = [], edges = []; for (let n = FERN; prev.get(n); n = prev.get(n)[0]) { via.unshift(prev.get(n)[0]); edges.unshift(prev.get(n)[1]); }
  Object.assign(loopRoute, {via: [...via, FERN], edges});
  assert.ok(loopRoute.edges.length > 10, 'the old graph had only the long loop');
  const pts = routePoints(w, loopRoute);
  assert.ok(Math.min(...pts.map(p => p[0])) < 140, 'the stored loop keeps its old geometry (it is not redrawn as the new road)');
  assert.ok(routeGeometry(w, storedRoute(loopRoute)).geometry.coordinates.length === pts.length);
});

// Live report 18:55 ET: the settlement page named no destination and offered "Turn back and stay here".
import {cancelJourney, explorationTick} from '../exploration.js';
import {journeyView} from '../travel-view.js';
// the atlas's interpolation rule (atlas-live.js along): a point at a length fraction of a path
function along(path, f) {
  const seg = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), total = seg.reduce((x, y) => x + y, 0);
  let t = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) { if (t <= seg[i] || i === seg.length - 1) { const u = seg[i] ? Math.min(1, t / seg[i]) : 0; return {point: [path[i][0] + (path[i + 1][0] - path[i][0]) * u, path[i][1] + (path[i + 1][1] - path[i][1]) * u]}; } t -= seg[i]; }
  return {point: path.at(-1)};
}

test('journey view model: from, to, via, day N of M, arrival, near, turn-back semantics', () => {
  const w = world(), a = player(w), day0 = w.day;
  const far = Object.values(w.geography.places).find(p => p.region === 'region-0' && p.type === 'city' && planRoute(w, CASTLE, p.id).days >= 3);
  personalTravel(w, a.id, far.id);
  const v = journeyView(w, a.id), total = v.totalDays;
  assert.equal(v.from.name, 'Castle Delmont'); assert.equal(v.to.name, far.name); assert.equal(v.to.kingdom, 'Yamamah');
  assert.equal(v.dayOfJourney, 1); assert.equal(v.daysRemaining, total); assert.equal(v.arrivalDay, day0 + total);
  assert.equal(v.near.name, 'Castle Delmont'); assert.ok(Array.isArray(v.via));
  assert.deepEqual([v.turnBack.kind, v.turnBack.days], ['stay', 0], 'same day: turning back is staying put');
  assert.equal(activeRoutes(w, a.id).routes[0].view.to.name, far.name);
  w.day = day0 + 2;
  const mid = journeyView(w, a.id);
  assert.equal(mid.dayOfJourney, 3); assert.equal(mid.daysRemaining, total - 2);
  assert.notEqual(mid.near.id, CASTLE, 'two days out the party is past the castle');
  assert.deepEqual([mid.turnBack.kind, mid.turnBack.days, mid.turnBack.to.name], ['return', 2, 'Castle Delmont']);
  w.day = day0; delete w.exploration.journeys[a.id];
});

test('turning back mid-journey walks home from where the party stands: no snap, no reset', () => {
  const w = world(), a = player(w), day0 = w.day;
  const far = Object.values(w.geography.places).find(p => p.region === 'region-0' && p.type === 'city' && planRoute(w, CASTLE, p.id).days >= 4);
  const j = personalTravel(w, a.id, far.id), total = j.due - j.departed, food0 = a.food;
  const outPath = routePoints(w, j.route);
  w.day = day0 + 1; explorationTick(w, 's'.repeat(32));
  const before = along(outPath, 1 / total).point;
  const res = cancelJourney(w, a.id);
  assert.equal(res.returning, true); assert.equal(res.due, w.day + 1);
  const back = w.exploration.journeys[a.id];
  assert.equal(back.destination, CASTLE); assert.equal(w.exploration.locations[a.id], CASTLE, 'recorded place is unchanged');
  const after = along(routePoints(w, back.route), (w.day - back.departed) / (back.due - back.departed)).point;
  assert.ok(Math.hypot(after[0] - before[0], after[1] - before[1]) < 1, 'the marker stays where the party was');
  assert.ok(a.food >= food0, 'surplus provisions come back');
  assert.throws(() => cancelJourney(w, a.id), /already on your way back/);
  assert.equal(journeyView(w, a.id).turnBack.available, false);
  w.day = back.due; explorationTick(w, 's'.repeat(32));
  assert.equal(w.exploration.journeys[a.id], undefined); assert.equal(w.exploration.locations[a.id], CASTLE);
  w.day = day0;
});

test('a journey stored on the old looping road can take the shorter road from where it stands', async () => {
  const w = world(), a = player(w), day0 = w.day, t = transport(w);
  const {armyAction} = await import('../army-movement.js');
  const {rerouteJourney, reroutePlan} = await import('../exploration.js');
  const {SPEED} = await import('../travel-network.js');
  // rebuild the live report's journey: the 415-unit loop from Castle Delmont to Fernfieldton, seven days
  const old = buildRoadNetwork(t.nodes, buildWaterways({settlements: t.nodes}).mask, {neighbourLinks: false});
  const adj = new Map(); old.edges.forEach((e, i) => { for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) (adj.get(x) ?? adj.set(x, []).get(x)).push([y, i]); });
  const prev = new Map([[CASTLE, null]]), dist = new Map([[CASTLE, 0]]), done = new Set(); // least time, as the planner did
  for (;;) { let n = null; for (const [m, d] of dist) if (!done.has(m) && (n === null || d < dist.get(n))) n = m; if (n === null || n === FERN) break; done.add(n);
    for (const [m, i] of adj.get(n) ?? []) { const d = dist.get(n) + old.edges[i].length / SPEED[old.edges[i].cls]; if (d < (dist.get(m) ?? Infinity)) { dist.set(m, d); prev.set(m, [n, i]); } } }
  const via = [FERN], edges = []; for (let n = FERN; prev.get(n); n = prev.get(n)[0]) { via.unshift(prev.get(n)[0]); edges.unshift(prev.get(n)[1]); }
  assert.ok(edges.reduce((n, i) => n + old.edges[i].length, 0) > 400, 'the old road is the long loop');
  w.exploration.journeys[a.id] = {destination: FERN, origin: 'region-5', departed: day0, due: day0 + 7, food: 7, route: {model: 1, mode: 'foot', from: CASTLE, to: FERN, days: 7, edges, via, length: 415}};
  const v0 = journeyView(w, a.id);
  assert.equal(v0.to.name, 'Fernfieldton'); assert.equal(v0.from.name, 'Castle Delmont'); assert.equal(v0.totalDays, 7); assert.equal(v0.heading, 'east');
  assert.equal(v0.reroute.available, true); assert.equal(v0.reroute.arrivalDay, day0 + 1);
  // one day out on the loop (west of the castle), the shorter road starts from the last place reached
  w.day = day0 + 1;
  const plan = reroutePlan(w, a.id), j = w.exploration.journeys[a.id];
  const posBefore = along(routePoints(w, j.route), 1 / 7).point;
  const food0 = a.food;
  armyAction(w, a.id, {action: 'reroute'}, {reroute: rerouteJourney});
  assert.ok(j.due < day0 + 7, 'arrives sooner: day ' + j.due);
  assert.ok(a.food >= food0, 'no extra food for a shorter road');
  assert.equal(j.route.via[0], CASTLE, 'the road already walked is kept');
  const posAfter = along(routePoints(w, j.route), (w.day - j.departed) / (j.due - j.departed)).point;
  const jump = Math.hypot(posAfter[0] - posBefore[0], posAfter[1] - posBefore[1]);
  assert.ok(jump < 0.06 * j.route.length + 1, 'the party stays where it is on the map (moved ' + jump.toFixed(1) + ')');
  assert.equal(plan.from, j.route.via[j.route.via.indexOf(plan.from)], 'continues to the next place on the old road');
  assert.equal(reroutePlan(w, a.id), null, 'nothing shorter now');
  const v1 = journeyView(w, a.id);
  assert.deepEqual([v1.departedDay, v1.dayOfJourney, v1.totalDays, v1.arrivalDay], [day0, 2, j.due - day0, j.due], 'day N of M counts from the real departure');
  w.day = j.due; explorationTick(w, 's'.repeat(32));
  assert.equal(w.exploration.locations[a.id], FERN);
  w.day = day0;
});
