// Atlas round 2 (v0.40.47): sea lanes for fleets, ships and sea marches; fog of war on those routes;
// phone label placement. Hidden movers must never reach a viewer, and sea routes must never cross land.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, portOf} from '../atlas-live.js';
import {seaLane, isSea, distanceToSea, anchorage, SEA_MARGIN} from '../atlas-sea.js';
import {atlasSight} from '../atlas-sight.js';
import {DAY_MS} from '../world-clock.js';

function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const adultIn = (region, skip = []) => Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === region && !skip.includes(a.id) && a.id !== 'mccray' && a.id !== 'rowan');
  return {w, viewer, adultIn};
}
const fromMap = ([lng, lat]) => [lng / .12 + 150, 100 - lat / .12];
// Every point of a line (sampled every tenth of a segment) is at sea, except within `near` of either end.
function landHits(points, ends, near = 12) {
  let hits = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    for (let f = 0; f <= 1; f += .1) {
      const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
      if (ends.some(e => Math.hypot(x - e[0], y - e[1]) < near)) continue;
      if (!isSea(x, y)) hits++;
    }
  }
  return hits;
}

test('ports stand on the coast and every pair of ports is joined by a sea lane that never crosses land', () => {
  const {w} = world();
  const regions = Object.keys(w.regions);
  for (const r of regions) assert.ok(distanceToSea(...portOf(w, r)) <= 3, r + ' port is on the coast');
  let detours = 0;
  for (const a of regions) for (const b of regions) {
    if (a >= b) continue;
    const pa = portOf(w, a), pb = portOf(w, b), lane = seaLane(pa, pb);
    assert.ok(lane.length > 2, a + '→' + b + ' follows the water, not a straight line');
    assert.deepEqual(lane[0], pa.map(v => Math.round(v * 1000) / 1000)); assert.deepEqual(lane.at(-1), pb.map(v => Math.round(v * 1000) / 1000));
    assert.equal(landHits(lane, [pa, pb]), 0, a + '→' + b + ' crosses land');
    for (const [x, y] of lane) assert.ok(x >= -SEA_MARGIN && x <= 300 + SEA_MARGIN && y >= -SEA_MARGIN && y <= 200 + SEA_MARGIN);
    if (landHits([pa, pb], [pa, pb]) > 0) detours++;
    assert.deepEqual(seaLane([...pa], [...pb]), lane, 'deterministic');
  }
  assert.ok(detours >= 5, 'many straight lines between ports would have crossed land: ' + detours);
  for (const r of regions) assert.ok(isSea(...anchorage(portOf(w, r), 'fleet-x')), r + ' anchorage is at sea');
});

test('a fleet under sail moves along its sea lane between world days', () => {
  const {w, viewer} = world();
  const here = viewer.regionId, from = 'region-0';
  w.maritime = {fleets: {'fleet-own': {id: 'fleet-own', owner: viewer.id, admiral: viewer.id, region: from, ships: 6, crew: 60, voyage: {from, to: here, due: w.day + 3}}}};
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  const f = liveActivity(w, viewer.id, {clockRunning: true, now: next - DAY_MS / 2}).items.find(i => i.kind === 'fleet');
  assert.ok(f?.own && f.sailing && f.motion, 'own fleet under sail with today\u2019s leg');
  const seg = f.motion.segment.map(fromMap), ends = [portOf(w, from), portOf(w, here)];
  assert.ok(seg.length > 2, 'today\u2019s leg bends with the coast');
  assert.equal(landHits(seg, ends), 0, 'today\u2019s leg stays at sea');
  assert.ok(isSea(...fromMap(f.position)) || ends.some(e => Math.hypot(fromMap(f.position)[0] - e[0], fromMap(f.position)[1] - e[1]) < 12), 'the fleet is drawn at sea');
  const docked = liveActivity(w, viewer.id).items.find(i => i.kind === 'fleet');
  w.maritime.fleets['fleet-own'].voyage = null; w.maritime.fleets['fleet-own'].region = here;
  const inPort = liveActivity(w, viewer.id).items.find(i => i.kind === 'fleet');
  assert.ok(docked && !inPort.sailing && isSea(...fromMap(inPort.position)), 'a fleet in port rides at anchor offshore');
});

test('fog of war on sea lanes: hidden fleets, ships and sea flows never reach the viewer', () => {
  const {w, viewer, adultIn} = world();
  const seen = atlasSight(w, viewer.id).seen, unseen = Object.keys(w.regions).filter(r => !seen.has(r));
  assert.ok(unseen.length >= 2 && seen.has(viewer.regionId));
  const [r1, r2] = unseen, here = viewer.regionId;
  const enemy = adultIn(r1), next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  w.maritime = {fleets: {
    'fleet-hidden': {id: 'fleet-hidden', owner: enemy.id, admiral: enemy.id, region: r1, ships: 40, crew: 400, voyage: {from: r1, to: r2, due: w.day + 2}},
    'fleet-docked': {id: 'fleet-docked', owner: enemy.id, admiral: enemy.id, region: r2, ships: 12, crew: 120},
    // Sailing out of the viewer's waters towards an unobserved coast: seen today, destination unknown.
    'fleet-leaving': {id: 'fleet-leaving', owner: enemy.id, admiral: enemy.id, region: here, ships: 3, crew: 30, voyage: {from: here, to: r2, due: w.day + 3}}}};
  w.routes = {'ship-hidden': {id: enemy.id, from: r1, to: r2, good: 'timber', quantity: 9, status: 'traveling', mode: 'sea', due: w.day + 2},
    'ship-half': {id: enemy.id, from: here, to: r1, good: 'wool', quantity: 5, status: 'traveling', mode: 'sea', due: w.day + 2}};
  const live = liveActivity(w, viewer.id, {clockRunning: true, now: next - DAY_MS / 3});
  const text = JSON.stringify(live);
  assert.ok(!text.includes(enemy.id), 'the owner id never leaks');
  const fleets = live.items.filter(i => i.kind === 'fleet');
  assert.equal(fleets.length, 1, 'only the fleet in observed waters is shown');
  const leaving = fleets[0];
  assert.equal(leaving.region, here); assert.equal(leaving.to, null); assert.equal(leaving.eta, null);
  assert.equal(leaving.ships, undefined, 'exact strength of a foreign fleet is hidden');
  assert.equal(leaving.motion.segment.length <= 24, true, 'only today\u2019s leg is sent, never the whole lane');
  assert.ok(!live.items.some(i => i.kind === 'ship'), 'ships between unobserved or half-observed coasts are hidden');
  assert.ok(!live.flows.some(f => f.sea), 'no sea trade flow is drawn for coasts the viewer does not observe');
  // The hidden fleet's lane is nowhere in the payload: none of its points is sent.
  const lane = seaLane(portOf(w, r1), portOf(w, r2)).map(([x, y]) => [Math.round(((x - 150) * .12) * 1e4) / 1e4, Math.round(((100 - y) * .12) * 1e4) / 1e4]);
  const sent = new Set(live.items.flatMap(i => [i.position, ...(i.motion?.segment ?? [])]).filter(Boolean).map(p => p.join(',')));
  assert.ok(!lane.slice(1, -1).some(p => sent.has(p.join(','))), 'no point of a hidden lane is sent');
});

test('labels: zoom tiers, priority, variable anchors, map controls and the screen edge', async () => {
  const c = await import('../atlas-client.js');
  // tiers relative to the zoom that fits the continent; phones wait longer
  assert.equal(c.labelTier('city', 2.3 + 2.6, 2.3), true); assert.equal(c.labelTier('village', 2.3 + 2.6, 2.3), false);
  assert.equal(c.labelTier('village', 2.3 + 4.6, 2.3), true); assert.equal(c.labelTier('village', 2.3 + 4.6, 2.3, true), false, 'phones show villages later');
  assert.equal(c.labelTier('kingdom', 9, 2.3), false, 'realm names are not settlement labels');
  for (const t of ['city', 'fortress', 'religious', 'fiefdom']) assert.ok(c.LABEL_TIERS[t] <= c.LABEL_TIERS.village);
  // a crowded phone screen: 390 x 600 with a search bar on top and controls at the bottom
  const width = 390, height = 600, chrome = [{l: 8, t: 8, r: 334, b: 52}, {l: 8, t: 60, r: 382, b: 84}, {l: 8, t: 556, r: 200, b: 592}, {l: 350, t: 520, r: 382, b: 592}];
  const cands = [];
  for (let i = 0; i < 60; i++) cands.push({id: 'p' + String(i).padStart(2, '0'), x: 20 + (i * 53) % 350, y: 30 + (i * 37) % 560, w: 60 + (i % 5) * 14, h: 14, priority: i % 4});
  const pick = c.placeLabels(cands, {width, height, obstacles: chrome});
  const placed = [...pick.values()].filter(Boolean).map(v => v.box);
  assert.ok(placed.length >= 10 && placed.length < cands.length, 'some names fit, the rest wait for more zoom: ' + placed.length);
  for (let i = 0; i < placed.length; i++) {
    const b = placed[i];
    assert.ok(b.l >= 3 && b.t >= 3 && b.r <= width - 3 && b.b <= height - 3, 'inside the view');
    for (const o of chrome) assert.ok(!c.boxesOverlap(o, b), 'clear of the controls');
    for (let j = i + 1; j < placed.length; j++) assert.ok(!c.boxesOverlap(b, placed[j]), 'no two labels overlap');
  }
  assert.ok(new Set([...pick.values()].filter(Boolean).map(v => v.side)).size >= 3, 'labels use variable anchors');
  // priority: the most important of two colliding names always wins, whatever the input order
  const city = {id: 'z-city', x: 100, y: 200, w: 80, h: 14, priority: 0, sides: ['bottom']}, village = {id: 'a-village', x: 104, y: 203, w: 80, h: 14, priority: 5, sides: ['bottom']};
  assert.ok(c.placeLabels([village, city], {width, height}).get('z-city')); assert.equal(c.placeLabels([village, city], {width, height}).get('a-village'), null);
  assert.deepEqual(c.placeLabels(cands, {width, height, obstacles: chrome}), pick, 'deterministic');
  // a label against the right edge moves to the left of its icon
  assert.equal(c.placeLabels([{id: 'e', x: 370, y: 300, w: 60, h: 14, priority: 0, sides: ['right', 'left']}], {width, height}).get('e').side, 'left');
  assert.deepEqual(c.labelOffset('bottom', 60, 14), [0, 15]); assert.deepEqual(c.labelOffset('left', 60, 14), [-38, 0]);
});

test('hillshade from the canonical heights: transparent at sea, shadow and light on the slopes, baked into the raster', async () => {
  const {reliefPixels, withRelief, shadeAt} = await import('../atlas-relief.js');
  const {elevation, terrainRaster} = await import('../atlas-terrain.js');
  const {px, width, height} = reliefPixels(300);
  assert.equal(height, 200); assert.equal(px.length, 300 * 200 * 4);
  let sea = 0, seaOpaque = 0, dark = 0, light = 0, maxA = 0;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const k = (j * width + i) * 4, a = px[k + 3];
    if (elevation(i + .5, j + .5) === 0) { sea++; if (a) seaOpaque++; continue; }
    maxA = Math.max(maxA, a); if (a > 20) (px[k] < 100 ? dark++ : light++);
  }
  assert.ok(sea > 1000); assert.equal(seaOpaque, 0, 'the sea is left untouched');
  assert.ok(dark > 500 && light > 500, 'both shadowed and sunlit slopes: ' + dark + '/' + light);
  assert.ok(maxA <= 150, 'subtle: the painted terrain always shows through');
  assert.ok(shadeAt(150, 65) >= 0 && shadeAt(150, 65) <= 1);
  const base = terrainRaster(300, 200), shaded = withRelief(base, 300, 200);
  assert.equal(shaded.length, base.length); assert.notDeepEqual(shaded, base);
  let changedSea = 0, darker = 0;
  for (let k = 0; k < 300 * 200; k++) {
    const x = k % 300 + .5, y = Math.floor(k / 300) + .5, d = shaded[k * 3] - base[k * 3];
    if (elevation(x, y) === 0 && d) changedSea++;
    if (d < -10) darker++;
  }
  assert.equal(changedSea, 0); assert.ok(darker > 500, 'shadowed slopes are darker in the served raster');
});

test('seasons: the in-game season washes the land, the sea and winter frost are untouched', async () => {
  const {seasonalAtlas, GROUND} = await import('../atlas-season.js');
  const c = await import('../atlas-client.js');
  const {w, viewer} = world();
  const seen = atlasSight(w, viewer.id).seen, set = season => { for (const r of Object.values(w.regions)) r.weather = {season, condition: 'clear', harvest: 100, travel: 100, trade: 100, visibility: 100}; };
  set('autumn'); const autumn = seasonalAtlas(w, seen);
  set('winter'); const winter = seasonalAtlas(w, seen);
  assert.ok(autumn.counts[GROUND.wash] > 10000, 'autumn colours the open land');
  assert.ok(!winter.counts[GROUND.wash] || winter.counts[GROUND.wash] < autumn.counts[GROUND.wash] / 10, 'winter is frost and snow instead');
  const codes = Uint8Array.from([0, GROUND.wash, GROUND.wash, GROUND.snowcap]);
  const spring = c.seasonPixels(codes, 4, 1, 'spring'), fall = c.seasonPixels(codes, 4, 1, 'autumn'), cold = c.seasonPixels(codes, 4, 1, 'winter');
  assert.equal(spring[3], 0, 'sea stays clear'); assert.ok(spring[7] > 0 && spring[5] > spring[4], 'spring is green');
  assert.ok(fall[4] > fall[6] && fall[7] > 0, 'autumn is russet'); assert.equal(cold[7], 0, 'no wash in winter');
  assert.ok(fall[7] <= 60, 'a light wash, never a flood of colour');
  assert.ok(c.seasonPixels(codes, 4, 1)[15] > 150, 'snow caps unchanged');
});

test('road and river layers pass the MapLibre style validator (one zoom interpolation per expression)', async () => {
  const fake = () => ({getContext: () => new Proxy({}, {get: (t, k) => k === 'getImageData' ? () => ({width: 1, height: 1, data: new Uint8ClampedArray(4)}) : () => {}, set: () => true}), width: 0, height: 0});
  globalThis.document = {createElement: fake};
  try {
    const spec = await import('../node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs');
    const mod = await import('../atlas-network-layers.js');
    const layers = [], sources = {}, fc = {type: 'FeatureCollection', features: []};
    const map = {getSource: id => sources[id], addSource: (id, s) => { sources[id] = s; }, getLayer: id => layers.find(l => l.id === id), addLayer: l => layers.push(l), hasImage: () => false, addImage() {}, setPaintProperty() {}, setLayoutProperty() {}, on() {}, getZoom: () => 5};
    mod.addNetworkLayers(map, {rivers: fc, lakes: fc, roads: fc, crossings: fc, milestones: fc, passes: fc, seaRoutes: fc}, {});
    const errors = spec.validateStyleMin({version: 8, sources: Object.fromEntries(Object.keys(sources).map(k => [k, {type: 'geojson', data: fc}])), layers});
    assert.ok(layers.length >= 20);
    assert.deepEqual(errors.map(e => e.message), []);
    for (const id of ['net-bank', 'net-reedsL', 'net-shine', 'net-road-edge', 'net-rutsR']) assert.ok(layers.some(l => l.id === id), id);
  } finally { delete globalThis.document; }
});

test('mover markers stay absolutely positioned, so each is drawn where it really is', async () => {
  const {readFile} = await import('node:fs/promises');
  const src = await readFile(new URL('../atlas-client.js', import.meta.url), 'utf8');
  const css = src.slice(src.indexOf('const ATLAS_CSS'), src.indexOf('function injectAtlasStyles'));
  assert.ok(css.length > 100);
  assert.ok(!/\.ioActivity\s*\{[^}]*position\s*:\s*(relative|static)/.test(css), 'a relative position takes markers out of MapLibre\u2019s absolute layout');
  assert.match(css, /\.maplibregl-marker\.ioActivity\{position:absolute\}/);
  assert.ok(!/node\.className\s*=/.test(src), 'mover classes are swapped with classList, keeping MapLibre\u2019s maplibregl-marker classes');
  assert.match(src, /entry\.node\.classList\.add\(\.\.\.cls\)/);
  const c = await import('../atlas-client.js');
  assert.ok(c.moverLayer({kind: 'army', own: true}) > c.moverLayer({kind: 'siege'}), 'your own army is tapped before a siege on the same spot');
  assert.ok(c.moverLayer({kind: 'army', own: true}) > c.moverLayer({kind: 'column', own: true}), 'your army above reinforcements arriving to it');
  assert.ok(c.moverLayer({kind: 'caravan', relation: 'allied'}) > c.moverLayer({kind: 'army', relation: 'observed'}));
  assert.ok(c.moverLayer({kind: 'army', stale: true}) < c.moverLayer({kind: 'weather'}), 'stale sightings lie underneath');
});
