// The atlas client's half of the split network (lane #23 increment 4): /atlas/network carries the trunk roads,
// and tracks and trails come per cell. At close zoom, over any viewport, the roads and crossings the atlas
// holds must be exactly those of the undivided network: the main payload plus the cells it fetched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {atlasPayload, atlasMainPayload, atlasLocalPayload} from '../travel-network.js';

const fakeCanvas = () => ({getContext: () => new Proxy({}, {get: (t, k) => k === 'getImageData' ? () => ({width: 1, height: 1, data: new Uint8ClampedArray(4)}) : () => {}, set: () => true}), width: 0, height: 0});
globalThis.document ??= {createElement: fakeCanvas};
const mod = await import('../atlas-network-layers.js');

const w = initializeStrategy(seedWorld(600));
const full = atlasPayload(w), main = JSON.parse(JSON.stringify(atlasMainPayload(w)));
const BASE = 2.3;
const key = f => JSON.stringify(f);
const coords = f => f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates;
const inView = v => f => coords(f).some(([x, y]) => x >= v[0] && x <= v[2] && y >= v[1] && y <= v[3]);
const sorted = list => list.map(key).sort();

function fakeMap(zoom, view) {
  const data = {}, sources = {'net-roads': {setData: d => { data.roads = d; }}, 'net-crossings': {setData: d => { data.crossings = d; }}};
  const b = {getWest: () => view[0], getSouth: () => view[1], getEast: () => view[2], getNorth: () => view[3]};
  return {data, zoom, view, getZoom() { return this.zoom; }, getBounds() { const v = this.view; return {getWest: () => v[0], getSouth: () => v[1], getEast: () => v[2], getNorth: () => v[3]}; }, getSource: id => sources[id], b};
}
const fetcher = () => { const calls = []; return {calls, fetchJson: async url => { calls.push(url); const m = /cell=(\d+),(\d+)/.exec(url); return JSON.parse(JSON.stringify(atlasLocalPayload(w, +m[1], +m[2]))); }}; };

test('at close zoom every road and crossing in view equals the main payload plus the fetched cells', async () => {
  const views = [[-2, -1.5, 2, 1.5], [-17, -11, -13, -8], [10, 4, 14, 7], [-6, 8, -3, 11], [3, -10, 7, -7]];
  let localSeen = 0;
  for (const v of views) {
    const map = fakeMap(BASE + 3.4, v), f = fetcher(), ln = mod.createLocalNetwork(map, main, {base: BASE, fetchJson: f.fetchJson});
    await ln.update();
    assert.ok(map.data.roads, 'roads merged for view ' + v);
    const want = full.roads.features.filter(inView(v)), got = map.data.roads.features.filter(inView(v));
    assert.deepEqual(sorted(got), sorted(want), 'roads in view ' + v);
    assert.deepEqual(sorted(map.data.crossings.features.filter(inView(v))), sorted(full.crossings.features.filter(inView(v))), 'crossings in view ' + v);
    localSeen += want.filter(r => r.properties.cls === 'track' || r.properties.cls === 'trail').length;
    // only cells whose bbox meets the view, each once
    assert.deepEqual(f.calls.slice().sort(), mod.localCellsInView(main.local, v).map(c => mod.localCellUrl(main.local, c)).sort());
    // lesser classes first, so trunk roads draw on top
    const ranks = map.data.roads.features.map(r => r.properties.rank); assert.deepEqual(ranks, ranks.slice().sort((a, b) => a - b));
  }
  assert.ok(localSeen > 50, 'the views hold tracks and trails (' + localSeen + ')');
});

test('nothing is fetched below base + 3.0, and no cell is fetched twice', async () => {
  const map = fakeMap(BASE + 2.9, [-30, -20, 30, 20]), f = fetcher(), ln = mod.createLocalNetwork(map, main, {base: BASE, fetchJson: f.fetchJson});
  await ln.update(); assert.equal(f.calls.length, 0); assert.equal(map.data.roads, undefined, 'the trunk network is left as it is');
  map.zoom = BASE + 3.0; map.view = [-2, -1.5, 2, 1.5];
  await Promise.all([ln.update(), ln.update()]); const first = f.calls.length; assert.ok(first > 0);
  map.view = [-2.5, -1.5, 1.5, 1.5]; await ln.update(); map.view = [-2, -1.5, 2, 1.5]; await ln.update();
  assert.equal(new Set(f.calls).size, f.calls.length, 'each cell fetched once');
  assert.deepEqual(ln.loaded(), [...new Set(f.calls)].map(u => /cell=(\d+,\d+)/.exec(u)[1]).sort());
});

test('a failed cell is retried on the next move and the trunk network stays drawn meanwhile', async () => {
  let fail = true; const calls = [];
  const map = fakeMap(BASE + 3.5, [-2, -1.5, 2, 1.5]);
  const ln = mod.createLocalNetwork(map, main, {base: BASE, fetchJson: async url => { calls.push(url); if (fail) throw new Error('offline'); const m = /cell=(\d+),(\d+)/.exec(url); return atlasLocalPayload(w, +m[1], +m[2]); }});
  const warn = console.warn; console.warn = () => {};
  try { await ln.update(); } finally { console.warn = warn; }
  assert.equal(map.data.roads, undefined); assert.deepEqual(ln.loaded(), []);
  fail = false; await ln.update(); assert.ok(ln.loaded().length > 0 && map.data.roads.features.length > main.roads.features.length);
});

test('the client fetches local cells after the main network and on every move', async () => {
  const {readFile} = await import('node:fs/promises');
  const src = await readFile(new URL('../atlas-client.js', import.meta.url), 'utf8');
  assert.match(src, /atlas-network-layers\.js\?v=7/);
  assert.match(src, /createLocalNetwork\(map, net, \{base: B\}\); map\.on\('moveend', ln\.update\)/);
  assert.equal(mod.LOCAL_FETCH_FROM, 3.0);
  assert.ok(JSON.stringify(mod.roadFilterFor(BASE)).includes(String(BASE + 3.3)), 'tracks and trails draw from base + 3.3');
});
