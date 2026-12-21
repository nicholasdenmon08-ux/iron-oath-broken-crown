// Lane #23 increment 4 acceptance (Rowan, 2026-12-20): with tracks and trails delivered per cell, a route that
// crosses several cell boundaries is still drawn end to end before any local cell has loaded (route geometry
// comes whole from the server, from the stored journey, never re-planned); the split is exact against both the
// rendered payload and the authoritative planner graph, local cells included; and the manor/village relocation
// is visual only: graph nodes, map markers and route paths all agree, canonical coordinates untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography, geographyView} from '../geography.js';
import {transport, planRoute, storedRoute, routeGeometry, routePoints, atlasMainPayload, atlasLocalPayload} from '../travel-network.js';
import {LOCAL_CLASSES, localCellOf} from '../atlas-network.js';
import {activeRoutes} from '../travel-view.js';
import {atlasCoordinate} from '../atlas-terrain.js';
import {visualPosition} from '../atlas-cache.js';

const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
const t = transport(w), main = atlasMainPayload(w);
const A = ([x, y]) => atlasCoordinate(x, y).map(v => Math.round(v * 1e4) / 1e4);
const cellsOf = route => new Set(route.edges.map(i => localCellOf(...t.edges[i].pts[0]).join(',')));

// a village-to-village journey on local roads through at least three cells
function crossCellRoute() {
  const villages = t.nodes.filter(n => n.type === 'village');
  for (let i = 0; i < villages.length; i += 7) for (let j = i + 3; j < villages.length; j += 11) {
    const a = villages[i], b = villages[j]; if (Math.hypot(a.x - b.x, a.y - b.y) > 140 || Math.hypot(a.x - b.x, a.y - b.y) < 60) continue;
    const r = planRoute(w, a.id, b.id); if (!r) continue;
    if (cellsOf(r).size >= 3 && r.edges.some(k => LOCAL_CLASSES.has(t.edges[k].cls))) return r;
  }
  throw Error('no cross-cell route found');
}
const route = crossCellRoute();

test('a route across several cells is drawn end to end without any local cell loaded', () => {
  // what the client has before any /atlas/network/local fetch: the main payload only
  const mainEdges = new Set(main.edges.map(e => e.a + '>' + e.b + '>' + e.cls));
  const localLegs = route.edges.filter(i => !mainEdges.has(t.edges[i].a + '>' + t.edges[i].b + '>' + t.edges[i].cls));
  assert.ok(localLegs.length > 0, 'the route uses tracks or trails that only the local cells carry');
  assert.ok(cellsOf(route).size >= 3, 'crosses ' + cellsOf(route).size + ' cells');
  // the highlighted route is its own geometry from the server: every leg, whole, joined end to end
  const g = routeGeometry(w, route).geometry.coordinates, expected = [];
  route.edges.forEach((i, k) => { const e = t.edges[i]; for (const p of (e.a === route.via[k] ? e.pts : [...e.pts].reverse())) { const c = A(p); if (!expected.length || expected.at(-1)[0] !== c[0] || expected.at(-1)[1] !== c[1]) expected.push(c); } });
  assert.deepEqual(g, expected, 'no leg missing or cut');
  const near = (c, n) => Math.hypot(c[0] - A([n.x, n.y])[0], c[1] - A([n.x, n.y])[1]) < .0012; // 0.01 world units
  assert.ok(near(g[0], t.byId.get(route.from)) && near(g.at(-1), t.byId.get(route.to)), 'starts and ends at the markers');
  for (let k = 1; k < g.length; k++) assert.ok(Math.hypot(g[k][0] - g[k - 1][0], g[k][1] - g[k - 1][1]) < 1.5, 'continuous at vertex ' + k);
});

test('a journey under way keeps its stored road: no re-planning when conditions change', () => {
  const a = Object.values(w.actors).find(x => x.alive && x.kind === 'npc');
  w.exploration ??= {journeys: {}, locations: {}, encounters: {}}; w.exploration.journeys ??= {};
  w.exploration.journeys[a.id] = {destination: route.to, origin: a.regionId, departed: w.day, due: w.day + route.days, food: route.food, route: storedRoute(route)};
  const before = activeRoutes(w, a.id).routes.find(r => r.kind === 'journey').geometry;
  // storms everywhere would change the best road for a new plan; the stored journey keeps its own
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'winter', condition: 'storm', travel: 40};
  const after = activeRoutes(w, a.id).routes.find(r => r.kind === 'journey').geometry;
  assert.deepEqual(after, before);
  assert.deepEqual(w.exploration.journeys[a.id].route.edges, route.edges, 'stored route untouched');
  delete w.exploration.journeys[a.id];
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
});

test('split is exact against the authoritative graph, close-zoom cells included', () => {
  const cells = main.local.cells.map(({cell: [x, y]}) => atlasLocalPayload(w, x, y));
  const sent = [main, ...cells].flatMap(p => p.edges), key = e => e.a + '>' + e.b + '>' + e.cls;
  assert.equal(sent.length, t.edges.length);
  const byKey = new Map(); for (const e of t.edges) byKey.set(key(e), [...(byKey.get(key(e)) ?? []), e]);
  for (const e of sent) { const g = byKey.get(key(e)); assert.ok(g?.length, 'sent edge not in the graph'); assert.ok(g.some(x => x.length === e.length && x.maxElevation === e.maxElevation && JSON.stringify(x.crossings) === JSON.stringify(e.crossings))); }
  // every authoritative drawn segment is served, exactly, by the part that owns its edge (local cells for
  // tracks and trails), and it lies on its planner edge (edge points are the same polyline rounded to 0.01)
  const drawn = part => new Set(part.roads.features.map(f => f.properties.cls + '|' + f.properties.mat + '|' + JSON.stringify(f.geometry.coordinates)));
  const mainSet = drawn(main), cellSet = new Map(cells.map(c => [c.cell.join(','), drawn(c)]));
  for (const s of t.built.roads.segments) {
    const e = t.edges[s.edge], owner = LOCAL_CLASSES.has(e.cls) ? cellSet.get(localCellOf(...e.pts[0]).join(',')) : mainSet;
    assert.ok(owner?.has(s.cls + '|' + s.mat + '|' + JSON.stringify(s.pts.map(A))), e.cls + ' ' + e.a + '>' + e.b + ' segment not served by its part');
    for (const p of s.pts) assert.ok(e.pts.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) <= .0071), 'segment vertex off its edge');
  }
  for (const e of t.edges) if (e.cls !== 'sea') assert.ok(t.built.roads.segments.some(s => t.edges[s.edge] === e), 'edge ' + e.a + '>' + e.b + ' is drawn');
});

test('relocation is visual only: graph nodes, map markers and paths agree', () => {
  const markers = new Map(geographyView(w).settlements.map(s => [s.id, s]));
  let checked = 0;
  for (const n of t.nodes) {
    const m = markers.get(n.id), p = w.geography.places[n.id]; if (!m) continue;
    assert.deepEqual([m.mapX, m.mapY], [n.x, n.y], n.id + ' marker and graph node');
    assert.deepEqual([m.x, m.y], [p.x, p.y], n.id + ' canonical position untouched');
    assert.deepEqual(visualPosition(p), [n.x, n.y]); checked++;
  }
  assert.ok(checked > 2000);
  // every road ends exactly at the markers of its two places
  for (const e of t.edges) if (e.cls !== 'sea') for (const [id, p] of [[e.a, e.pts[0]], [e.b, e.pts.at(-1)]]) { const n = t.byId.get(id); assert.ok(Math.hypot(n.x - p[0], n.y - p[1]) <= .0071, id + ' road end off its marker'); }
  // and a route path starts and ends at the markers of its origin and destination
  const pts = routePoints(w, route), a = markers.get(route.from), b = markers.get(route.to);
  assert.ok(Math.hypot(pts[0][0] - a.mapX, pts[0][1] - a.mapY) < .01 && Math.hypot(pts.at(-1)[0] - b.mapX, pts.at(-1)[1] - b.mapY) < .01);
});
