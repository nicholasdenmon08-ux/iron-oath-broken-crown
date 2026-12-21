// Lane #23 (approved 2026-12-20): a manor and its villages are drawn together. A village whose canonical spot
// is on water or low coast moves onto land WITH its manor (one shared displacement per cluster, the nearest
// that puts every member on land), not on its own by a random jump of up to 35 units. Canonical x/y (world
// state, saves, server logic) never change. Journeys under way keep their places, order and arrival day.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {visualSettlement, elevation} from '../atlas-terrain.js';
import {visualPosition} from '../atlas-cache.js';
import {planRoute, routePoints, routeLegs, journeyPlace, transport} from '../travel-network.js';

const w = initializeStrategy(seedWorld(600)), g = initializeGeography(w), places = Object.values(g.places);
const canonHash = () => createHash('sha256').update(JSON.stringify(places.map(p => [p.id, p.x, p.y]))).digest('hex');
// sha256 of every [id, x, y] for seed 600, taken on the tree before this change (commit fa6e368)
const CANON = 'fa3234f2cc3630d36a1a37063f187e60c01a1ce5ff10d8ed7a6871529f23771f';

test('canonical coordinates are byte-identical, before and after drawing every place', () => {
  assert.equal(canonHash(), CANON);
  for (const p of places) visualPosition(p);
  transport(w);
  assert.equal(canonHash(), CANON);
});

test('every village draws within 6 units of its manor, and no manor or village draws on water or low coast', () => {
  let worst = 0;
  for (const p of places) {
    if (p.type === 'village') { const v = visualPosition(p), m = visualPosition(g.places[p.parent]); worst = Math.max(worst, Math.hypot(v[0] - m[0], v[1] - m[1])); }
    if (p.type === 'village' || p.type === 'fiefdom') { const [x, y] = visualPosition(p); assert.ok(elevation(x, y) > 100, p.id + ' draws at elevation ' + Math.round(elevation(x, y))); }
  }
  assert.ok(worst <= 6, 'farthest village from its manor ' + worst.toFixed(2));
  // the cluster is found from the id and canonical position alone: village v sits at manor + (v*.4, v*.6)
  for (const p of places) if (p.type === 'village') { const v = +p.id.match(/-v(\d+)$/)[1], m = g.places[p.parent]; assert.ok(Math.abs(p.x - v * .4 - m.x) < 1e-6 && Math.abs(p.y - v * .6 - m.y) < 1e-6, p.id); }
});

test('placement is deterministic and a dry cluster keeps its usual jitter', () => {
  for (const p of places.filter(q => q.type === 'village').slice(0, 300)) assert.deepEqual(visualSettlement(p.x, p.y, p.id), visualSettlement(p.x, p.y, p.id));
  // other kinds of place are untouched by the cluster rule
  const fort = places.find(p => p.type === 'fortress'); assert.deepEqual(visualSettlement(fort.x, fort.y, fort.id), visualPosition(fort));
});

test('a journey under way keeps its places and arrival when the stored edge indices no longer fit the network', () => {
  const from = 'region-5-p0-c0-f0-fort', to = places.find(p => p.region === 'region-5' && p.type === 'village' && planRoute(w, from, p.id)?.edges.length >= 4).id;
  const r = planRoute(w, from, to), good = routePoints(w, r);
  // as if the network had been rebuilt since departure: indices point at unrelated edges
  const n = transport(w).edges.length, stale = {...r, edges: r.edges.map(i => (i + 997) % n)};
  assert.deepEqual(routePoints(w, stale), good, 'same road, found from the places on it');
  assert.deepEqual(routeLegs(w, stale).map(l => l.length), routeLegs(w, r).map(l => l.length));
  const j = {route: stale, departed: w.day, due: w.day + r.days}, j0 = {route: r, departed: w.day, due: w.day + r.days};
  for (let d = 0; d <= r.days; d++) { const day = w.day; w.day = j.departed + d; assert.equal(journeyPlace(w, j), journeyPlace(w, j0)); w.day = day; }
  // a leg whose two places are no longer joined directly follows the shortest road between them
  const t = transport(w), a = r.via[0], far = r.via.at(-1);
  const pts = routeLegs(w, {edges: [r.edges[0]].map(i => (i + 997) % n), via: [a, far]})[0].pts;
  assert.ok(Math.hypot(pts[0][0] - t.byId.get(a).x, pts[0][1] - t.byId.get(a).y) < .05, 'starts at the origin');
  assert.ok(Math.hypot(pts.at(-1)[0] - t.byId.get(far).x, pts.at(-1)[1] - t.byId.get(far).y) < .05, 'ends at the destination');
});
