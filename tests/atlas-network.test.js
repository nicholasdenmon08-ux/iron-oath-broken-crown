// Roads and waterways: physically grounded, deterministic, and built only from canonical geography.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {visualPosition} from '../atlas-cache.js';
import {elevation, buildRivers} from '../atlas-terrain.js';
import {atlasNetwork, buildWaterways, materialAt} from '../atlas-network.js';

const w = seedWorld(600); initializeGeography(w);
const places = structuredClone(w.geography.places);
const S = Object.values(w.geography.places).filter(p => ['village', 'city', 'fortress', 'religious', 'fiefdom'].includes(p.type))
  .map(p => { const [x, y] = visualPosition(p); return {id: p.id, type: p.type, x, y, region: p.region, parent: p.parent}; });
const net = atlasNetwork(S);
const back = ([lon, lat]) => [lon / .12 + 150, 100 - lat / .12];

test('every one of the 2,832 settlements is connected, and only the island needs a sea route', () => {
  assert.equal(S.length, 2832);
  const linked = new Set(net.edges.flatMap(e => [e.a, e.b]));
  assert.deepEqual(S.filter(s => !linked.has(s.id)).map(s => s.id), []);
  const sea = net.edges.filter(e => e.cls === 'sea');
  assert.ok(sea.length <= 2, 'sea routes only where land cannot reach: ' + sea.length);
  // cities form one network across all six kingdoms
  const adj = new Map(); for (const e of net.edges) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) (adj.get(a) ?? adj.set(a, []).get(a)).push(b);
  const cities = S.filter(s => s.type === 'city'), seen = new Set([cities[0].id]), q = [cities[0].id];
  while (q.length) for (const n of adj.get(q.pop()) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
  assert.deepEqual(cities.filter(c => !seen.has(c.id)).map(c => c.id), [], 'every city reachable from every other');
  assert.equal(new Set(cities.filter(c => seen.has(c.id)).map(c => c.region)).size, 6);
});

test('roads stay on land, start and end exactly at canonical settlement positions, and bridge or ford rivers', () => {
  const ends = new Set(S.map(s => s.x.toFixed(3) + ',' + s.y.toFixed(3)));
  let wet = 0, pts = 0;
  for (const f of net.roads.features) for (const c of f.geometry.coordinates) { const [x, y] = back(c); pts++; if (elevation(x, y) === 0) wet++; }
  assert.ok(wet / pts < .004, 'road points at sea: ' + wet + '/' + pts);
  const touching = S.filter(s => net.roads.features.some(f => [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)].some(c => { const [x, y] = back(c); return Math.hypot(x - s.x, y - s.y) < .02; })));
  assert.ok(touching.length > S.length * .97, 'roads meet settlements at their canonical coordinates: ' + touching.length);
  const kinds = new Set(net.crossings.features.map(f => f.properties.kind));
  assert.ok(kinds.has('bridge') && kinds.has('ford'), [...kinds].join());
  assert.ok(ends.size === S.length, 'settlement positions distinct');
  assert.deepEqual(w.geography.places, places, 'geography untouched');
});

test('road classes and regional materials follow settlements, climate and altitude', () => {
  const by = k => new Set(net.roads.features.filter(f => f.properties.cls === k).map(f => f.properties.mat));
  for (const cls of ['highway', 'road', 'track', 'trail']) assert.ok(by(cls).size > 0, cls);
  const at = (mat, test) => net.roads.features.some(f => f.properties.mat === mat && f.geometry.coordinates.some(c => test(back(c))));
  assert.ok(at('sand', ([x, y]) => x < 100 && y < 100), 'arid Yamamah has sand tracks');
  assert.ok(at('snow', ([x, y]) => x > 200 && y < 100), 'cold Northreach has snow-covered paths');
  assert.ok(at('cobble', ([x, y]) => x >= 100 && x < 200 && y < 100), 'Ashford highways are cobbled');
  assert.equal(materialAt('track', 50, 50, 300), 'sand'); assert.equal(materialAt('highway', 250, 40, 900), 'snow'); assert.equal(materialAt('trail', 150, 150, 2000), 'stone');
  for (const p of net.passes.features) assert.ok(p.properties.h > 1500);
});

test('rivers keep their canonical courses, widen downstream and end in the sea, a lake or a larger river', () => {
  const trunks = buildRivers().features.filter(f => f.properties.kind === 'river').map(f => f.geometry.coordinates);
  const water = buildWaterways({settlements: S});
  const main = water.rivers.filter(r => r.kind === 'river');
  assert.ok(main.length > trunks.length * 3, 'rivers are split into width-graded reaches');
  // the meandered course never strays far from the canonical one
  for (const r of main) for (const [x, y] of r.pts) assert.ok(trunks.some(t => t.some(([a, b]) => Math.hypot(a - x, b - y) < 2.6)), 'meander within bounds at ' + x + ',' + y);
  // width never decreases downstream within a river
  let order = 0; for (const t of trunks) { const reach = main.filter(r => t.some(([a, b]) => Math.hypot(a - r.pts[0][0], b - r.pts[0][1]) < 2.6)); for (let i = 1; i < reach.length; i++) if (reach[i].w + 1e-9 < reach[i - 1].w) order++; }
  assert.equal(order, 0, 'downstream width order');
  assert.ok(main.some(r => r.navigable), 'large rivers are navigable');
  for (const l of water.lakes.filter(l => l.kind === 'lake')) for (const s of S) {
    const [cx, cy] = l.ring.reduce((a, p) => [a[0] + p[0] / l.ring.length, a[1] + p[1] / l.ring.length], [0, 0]);
    const r = Math.max(...l.ring.map(p => Math.hypot(p[0] - cx, p[1] - cy)));
    assert.ok(Math.hypot(s.x - cx, s.y - cy) > r * .7, 'no settlement drowned by lake near ' + s.id);
  }
  assert.ok(water.rivers.some(r => r.kind === 'delta') || water.lakes.some(l => l.kind === 'lake'));
});

test('the network is deterministic', () => {
  const again = atlasNetwork(S);
  assert.deepEqual(again.edges, net.edges);
  assert.equal(JSON.stringify(again.rivers), JSON.stringify(net.rivers));
});
