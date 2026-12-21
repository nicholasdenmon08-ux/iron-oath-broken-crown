// Lane #23 increment 4: the atlas network is delivered in two parts so a phone downloads less up front.
// The main /atlas/network payload carries highways, roads, sea routes and the waterways; tracks and trails
// come per 50-unit cell from /atlas/network/local?cell=cx,cy. Every edge is sent exactly once, whole and exact,
// and the parts together are exactly the planner's graph (no simplification, nothing dropped or doubled).
import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {transport, atlasPayload, atlasMainPayload, atlasLocalPayload} from '../travel-network.js';
import {LOCAL_CLASSES, localCellOf} from '../atlas-network.js';

const w = initializeStrategy(seedWorld(600));
const t = transport(w), full = atlasPayload(w), main = atlasMainPayload(w);
const cells = main.local.cells.map(({cell: [x, y]}) => atlasLocalPayload(w, x, y));
const parts = [main, ...cells];
const edgeKey = e => JSON.stringify(e), featKey = f => JSON.stringify(f);
const multiset = list => { const m = new Map(); for (const k of list) m.set(k, (m.get(k) ?? 0) + 1); return m; };

test('main payload holds the trunk network only and is under 300 KB gzipped', () => {
  const size = gzipSync(JSON.stringify(main)).length;
  assert.ok(size <= 300 * 1024, 'main payload ' + size + ' B gzipped');
  for (const f of main.roads.features) assert.ok(!LOCAL_CLASSES.has(f.properties.cls), f.properties.cls);
  for (const e of main.edges) assert.ok(!LOCAL_CLASSES.has(e.cls), e.cls);
  for (const f of main.crossings.features) assert.ok(!LOCAL_CLASSES.has(f.properties.cls));
  for (const k of ['rivers', 'lakes', 'milestones', 'passes', 'seaRoutes']) assert.deepEqual(main[k], full[k], k);
  for (const c of cells) {
    for (const f of c.roads.features) assert.ok(LOCAL_CLASSES.has(f.properties.cls));
    for (const e of c.edges) assert.ok(LOCAL_CLASSES.has(e.cls));
  }
});

test('the union of the payloads is the graph: every edge, segment and crossing exactly once', () => {
  // edges: the multiset over all parts equals the full graph's edge list, and no edge is in two parts
  const sent = parts.flatMap(p => p.edges.map(edgeKey));
  assert.equal(sent.length, t.edges.length);
  assert.deepEqual(multiset(sent), multiset(full.edges.map(edgeKey)));
  assert.equal(new Set(sent).size, multiset(full.edges.map(edgeKey)).size, 'no edge sent twice');
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const a = new Set(parts[i].edges.map(edgeKey)); for (const e of parts[j].edges) assert.ok(!a.has(edgeKey(e)), 'edge in two parts');
  }
  // drawn segments and crossings: same multiset as the undivided payload, geometry byte for byte
  assert.deepEqual(multiset(parts.flatMap(p => p.roads.features.map(featKey))), multiset(full.roads.features.map(featKey)));
  assert.deepEqual(multiset(parts.flatMap(p => p.crossings.features.map(featKey))), multiset(full.crossings.features.map(featKey)));
});

test('each local edge lives in the cell of its first point, and the advertised bbox covers its content', () => {
  for (const [i, c] of cells.entries()) {
    const [cx, cy] = c.cell, bbox = main.local.cells[i].bbox;
    for (const e of c.edges) { const g = t.edges.find(x => x.a === e.a && x.b === e.b && x.cls === e.cls); assert.deepEqual(localCellOf(...g.pts[0]), [cx, cy]); }
    for (const f of [...c.roads.features, ...c.crossings.features]) {
      const pts = f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const [lng, lat] of pts) assert.ok(lng >= bbox[0] && lat >= bbox[1] && lng <= bbox[2] && lat <= bbox[3], 'cell ' + cx + ',' + cy + ' content outside its bbox');
    }
  }
  // a cell nobody advertises is empty, not an error
  const empty = atlasLocalPayload(w, 40, 40);
  assert.equal(empty.edges.length + empty.roads.features.length + empty.crossings.features.length, 0);
});
