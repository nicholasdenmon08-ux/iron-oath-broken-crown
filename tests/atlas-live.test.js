import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {seedWorld} from '../world.js';
import {initializeGeography, geographyView} from '../geography.js';
import {visualSettlement, routeTerrain, elevation} from '../atlas-terrain.js';
import {territory, politicalAtlas, liveActivity, encodePNG, rasterPNG, strengthLabel, REALM_COLORS} from '../atlas-live.js';
import {searchPlaces, settlementActions, armyActions, decodeGrid, rasterWidthFor, describeActivity, smoothLine} from '../atlas-client.js';
import {nextSteps} from '../integration-ui.js';

test('territory assigns every land cell and keeps fiefdom seats inside their own region', () => {
  const w = seedWorld(), g = initializeGeography(w), t = territory(g);
  let land = 0, assigned = 0;
  for (let j = 0; j < t.rows; j++) for (let i = 0; i < t.cols; i++) {
    const isLand = elevation((i + .5) * t.step, (j + .5) * t.step) > 0, c = t.cells[j * t.cols + i];
    if (isLand) { land++; if (c >= 0) assigned++; } else assert.equal(c, -1);
  }
  assert.equal(assigned, land);
  let inside = 0;
  for (const s of t.seats) {
    const c = t.cells[Math.min(t.rows - 1, Math.floor(s.y / t.step)) * t.cols + Math.min(t.cols - 1, Math.floor(s.x / t.step))];
    if (c >= 0 && t.seats[c].region === s.region) inside++;
  }
  assert.equal(inside, t.seats.length, 'every holding lies inside its own realm territory');
  assert.equal(territory(g), t, 'territory is cached per geography');
});

test('dynamic borders follow region ownership without touching canonical geography', () => {
  const w = seedWorld(), g = initializeGeography(w);
  const canonical = JSON.stringify(Object.values(g.places).map(p => [p.id, p.x, p.y, p.parent, p.region]));
  const p1 = politicalAtlas(w);
  assert.equal(p1.realms.length, 6);
  assert.deepEqual(p1.realms.map(r => r.color), REALM_COLORS);
  assert.ok(p1.borders.features.some(f => f.properties.kind === 'realm'));
  assert.ok(!p1.borders.features.some(f => f.properties.kind === 'region'), 'no internal region seams while each region is its own realm');
  const grid = decodeGrid(p1.grid.data, p1.grid.cols * p1.grid.rows);
  assert.equal(grid.length, 15000);
  assert.deepEqual([...new Set(grid)].filter(Boolean).sort(), [1, 2, 3, 4, 5, 6]);
  // A conquest merges two realms and turns their shared frontier into an internal region seam.
  w.regions['region-0'].owner = w.regions['region-1'].owner;
  const p2 = politicalAtlas(w);
  assert.notEqual(p2.signature, p1.signature);
  assert.equal(p2.realms.length, 5);
  assert.deepEqual(p2.realms[0].regions, ['region-0', 'region-1']);
  assert.ok(p2.borders.features.some(f => f.properties.kind === 'region'));
  assert.ok(p2.borders.features.filter(f => f.properties.kind === 'realm').length < p1.borders.features.filter(f => f.properties.kind === 'realm').length);
  // A player-held realm gets a house colour and the ruler's name.
  w.regions['region-2'].owner = 'mccray';
  const p3 = politicalAtlas(w), mine = p3.realms.find(r => r.owner === 'mccray');
  assert.equal(mine.name, w.actors.mccray.name);
  assert.ok(!REALM_COLORS.includes(mine.color));
  assert.equal(JSON.stringify(Object.values(g.places).map(p => [p.id, p.x, p.y, p.parent, p.region])), canonical);
  // Sieges mark contested regions.
  w.sieges = {'region-3': {id: 'mccray', progress: 10, tactic: 'standard'}};
  assert.deepEqual(politicalAtlas(w).contested.map(c => c.region), ['region-3']);
});

test('cached /map geometry is identical to the uncached computation', () => {
  const w = seedWorld(), g = initializeGeography(w);
  for (const parent of [null, 'region-2']) {
    const v = geographyView(w, parent);
    for (const s of v.settlements.slice(0, 400)) {
      assert.equal(s.x, g.places[s.id].x); assert.equal(s.y, g.places[s.id].y);
      assert.deepEqual([s.mapX, s.mapY], visualSettlement(s.x, s.y, s.id));
    }
    const roads = g.roads.filter(([a, b]) => g.places[a] && g.places[b] && (parent === null || g.places[a].region === g.places[parent].region));
    for (let i = 0; i < 300; i++) {
      const [a, b] = roads[i], p = g.places[a], q = g.places[b];
      assert.deepEqual(v.roads[i].points, routeTerrain(visualSettlement(p.x, p.y, p.id), visualSettlement(q.x, q.y, q.id)));
    }
  }
});

test('live activity shows armies and trade under fog of war without mutating the world', () => {
  const w = seedWorld();
  const viewer = w.actors.mccray;
  viewer.soldiers = 60;
  w.travel = {mccray: {destination: 'region-4', due: w.day + 1, weatherDelay: 0}};
  const foe = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.regionId === viewer.regionId && a.age >= 18 && a.id !== 'mccray');
  foe.soldiers = 150;
  const hidden = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.regionId === 'region-0');
  hidden.soldiers = 900;
  w.routes = {
    'mccray:0:a': {id: 'mccray', from: viewer.regionId, to: viewer.regionId, good: 'food', quantity: 20, mode: 'land', due: w.day + 2, status: 'traveling'},
    'other:0:b': {id: hidden.id, from: 'region-0', to: 'region-2', good: 'iron', quantity: 9, mode: 'land', due: w.day + 2, status: 'traveling'},
  };
  const before = JSON.stringify(w);
  const live = liveActivity(w, 'mccray');
  assert.equal(JSON.stringify(w), before, 'liveActivity must not change simulation state');
  const mine = live.items.find(i => i.kind === 'army' && i.own);
  assert.equal(mine.soldiers, 60); assert.equal(mine.marching, true); assert.equal(mine.destination, 'region-4');
  assert.ok(mine.progress > 0 && mine.progress <= 1);
  const theirs = live.items.find(i => i.kind === 'army' && i.actorId === foe.id);
  assert.equal(theirs.soldiers, undefined, 'enemy exact strength is hidden'); assert.equal(theirs.strength, 'host');
  assert.ok(!live.items.some(i => i.actorId === hidden.id), 'armies in unobserved regions are hidden');
  const caravans = live.items.filter(i => i.kind === 'caravan');
  assert.equal(caravans.length, 1); assert.equal(caravans[0].quantity, 20);
  for (const i of live.items) { assert.ok(Math.abs(i.position[0]) <= 18 && Math.abs(i.position[1]) <= 12); assert.ok(!('key' in i)); }
  assert.equal(strengthLabel(5), 'band'); assert.equal(strengthLabel(25), 'company'); assert.equal(strengthLabel(600), 'great host');
  // Minor commanders are never named.
  foe.age = 15;
  assert.equal(liveActivity(w, 'mccray').items.find(i => i.actorId === foe.id).commander, null);
});

test('atlas services accept older saves without optional state', () => {
  const w = seedWorld();
  for (const k of ['routes', 'travel', 'sieges', 'campaigns', 'warLedger']) delete w[k];
  for (const r of Object.values(w.regions)) delete r.weather;
  const live = liveActivity(w, 'mccray');
  assert.ok(Array.isArray(live.items));
  assert.equal(politicalAtlas(w).realms.length, 6);
});

test('PNG raster encoding is valid and lossless', () => {
  const rgb = new Uint8Array(4 * 3 * 3).map((_, i) => (i * 37) & 255);
  const png = encodePNG(rgb, 4, 3);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 4); assert.equal(png.readUInt32BE(20), 3);
  const idatLen = png.readUInt32BE(33), raw = inflateSync(png.subarray(41, 41 + idatLen));
  const out = [];
  for (let y = 0; y < 3; y++) { assert.equal(raw[y * 13], 1); for (let x = 0; x < 12; x++) out.push((raw[y * 13 + 1 + x] + (x >= 3 ? out[y * 12 + x - 3] : 0)) & 255); }
  assert.deepEqual(out, [...rgb]);
  assert.throws(() => encodePNG(rgb, 5, 3));
  const small = rasterPNG(750);
  assert.equal(small.width, 750); assert.equal(small.height, 500);
  assert.equal(rasterPNG(123).width, 1500, 'unsupported widths fall back to the default');
});

test('atlas client helpers rank search results and gate contextual actions', () => {
  const places = [{name: 'Ashford', type: 'kingdom'}, {name: 'Ashhaven 2', type: 'city'}, {name: 'Old Ash Mill', type: 'village'}, {name: 'Brightwater', type: 'fiefdom'}, {name: 'Cashmere', type: 'village'}];
  assert.deepEqual(searchPlaces(places, 'ash').map(p => p.name), ['Ashford', 'Ashhaven 2', 'Old Ash Mill', 'Cashmere']);
  assert.deepEqual(searchPlaces(places, '  '), []);
  const s = {actor: {id: 'me', regionId: 'region-1', age: 25, soldiers: 0}, destinations: [{id: 'region-0'}], regions: [{id: 'region-1', owner: 'crown-1'}], opponents: [{id: 'foe', name: 'Foe'}]};
  const local = {id: 'region-1-p0-c0-f0-v0', type: 'village', region: 'region-1'}, abroad = {id: 'region-0-p0-c0-f0', type: 'fiefdom', region: 'region-0', regionName: 'Yamamah'};
  assert.deepEqual(settlementActions(local, s).filter(a => a.path).map(a => a.path), ['/personal-travel']);
  assert.deepEqual(settlementActions(abroad, s).filter(a => a.path).map(a => a.path), ['/route']);
  s.actor.soldiers = 30;
  assert.deepEqual(settlementActions(abroad, s).filter(a => a.path).map(a => a.path), ['/march', '/route']);
  assert.ok(settlementActions(local, s).some(a => a.path === '/siege' && a.confirm));
  if (['city', 'fiefdom', 'fortress', 'village', 'religious'].includes(local.type)) assert.ok(settlementActions(local, s).some(a => a.open === 'settlement' && a.place === local.id), 'settlements open the street view');
  s.actor.age = 12;
  assert.ok(!settlementActions(local, s).some(a => a.path === '/siege'), 'minors cannot start sieges from the atlas');
  s.actor.age = 25;
  assert.deepEqual(armyActions({kind: 'army', actorId: 'foe'}, s).map(a => a.body), [{defender: 'foe'}]);
  assert.deepEqual(armyActions({kind: 'army', actorId: 'neutral'}, s), []);
  assert.deepEqual(armyActions({kind: 'army', actorId: 'foe', own: true}, s), []);
  assert.equal(rasterWidthFor(390, 3), 750); assert.equal(rasterWidthFor(1200, 1), 1125); assert.equal(rasterWidthFor(1600, 2), 1500);
  assert.match(describeActivity({kind: 'caravan', own: true, quantity: 5, good: 'food', from: 'a', to: 'b', eta: 1}), /Your caravan carrying 5 food .* 1 day$/);
});

test('player guide links real pages and reflects the character', () => {
  const fresh = nextSteps({day: 0, actor: {id: 'me', age: 20, soldiers: 0}, integration: {turnsRemaining: 3}, missions: [{status: 'available'}]});
  const pages = fresh.map(s => s.page);
  for (const p of ['Missions', 'Professions', 'Military', 'Fealty', 'Campaigns', 'Map']) assert.ok(pages.includes(p), p);
  assert.ok(fresh.some(s => /A royal dispatch awaits/.test(s.text)));
  const child = nextSteps({day: 4, actor: {id: 'me', age: 10, soldiers: 0}, missions: []});
  assert.ok(!child.some(s => ['Military', 'Professions', 'Campaigns'].includes(s.page)), 'children are not steered to adult systems');
});

test('consequences feed reports what changed between two states', async () => {
  const {consequences} = await import('../integration-ui.js');
  const {snapshot} = await import('../integration-ui.js');
  const regions = [{id: 'region-0', name: 'Yamamah'}, {id: 'region-1', name: 'Ashford'}];
  const before = {day: 2, actor: {id: 'me', gold: 300, food: 100, soldiers: 5, renown: 0}, region: {name: 'Ashford'}, regions, travel: {destination: 'region-0'},
    routes: [{to: 'region-0', good: 'food', quantity: 10, due: 4, status: 'traveling'}], missions: [{id: 'm1', title: 'Find a courier', status: 'available'}], properties: []};
  const after = {...before, day: 5, actor: {...before.actor, gold: 340, food: 92}, region: {name: 'Yamamah'}, travel: null,
    routes: [{to: 'region-0', good: 'food', quantity: 10, due: 4, status: 'sold'}], missions: [{id: 'm1', title: 'Find a courier', status: 'success', assignment: {actorId: 'me'}}], properties: [{}]};
  const lines = consequences(snapshot(before), after);
  for (const expected of ['3 days passed (now day 5).', 'Gold +40 (now 340).', 'Provisions -8 (now 92).', 'You are now in Yamamah.', 'Your army completed its march.', 'Caravan of 10 food to Yamamah: sold.', 'Find a courier: success.', 'You acquired 1 property.'])
    assert.ok(lines.includes(expected), expected + ' in ' + JSON.stringify(lines));
  assert.deepEqual(consequences(null, after), []);
  assert.deepEqual(consequences(snapshot(after), after), []);
});

test('player characters receive contextual missions without changing NPC offers', async () => {
  const W = await import('../world.js');
  const run = withPlayer => {
    const w = W.seedWorld();
    if (withPlayer) w.actors.probe = {...structuredClone(w.actors['npc-1-0']), id: 'probe', name: 'Probe', kind: 'player', age: 20, regionId: 'region-1', realm: 'Ashford', professions: {}, gold: 300, food: 100, soldiers: 0};
    for (let d = 0; d < 3; d++) W.tick(w, 'secret-0123456789abcdef0123');
    return w;
  };
  const w = run(true);
  assert.ok(Object.values(w.missions).some(m => m.targetId === 'probe' && m.status === 'available'), 'a player receives a dispatch within three days');
  const npcOffers = x => Object.values(x.missions).filter(m => m.id.startsWith('context:') && m.targetId !== 'probe').map(m => m.id).sort();
  assert.ok(npcOffers(w).length > 0);
});

test('live feed distinguishes a quiet world from fog of war; rivers are smoothed', () => {
  const w = seedWorld();
  assert.equal(liveActivity(w, 'mccray').quiet, true, 'seed world has no armies or caravans anywhere');
  const far = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.regionId === 'region-0');
  far.soldiers = 30;
  const live = liveActivity(w, 'mccray');
  assert.equal(live.quiet, false);
  assert.ok(!live.items.some(i => i.actorId === far.id), 'quiet flag reveals existence only, not location');
  const line = [[0, 0], [2, 0], [2, 2]], smooth = smoothLine(line);
  assert.deepEqual(smooth[0], [0, 0]); assert.deepEqual(smooth.at(-1), [2, 2]);
  assert.ok(smooth.length > line.length);
});

test('raster edge feathering blends only open sea, never canonical land', async () => {
  const {terrainRaster, elevation} = await import('../atlas-terrain.js');
  const {featherEdges, SEA_RGB} = await import('../atlas-live.js');
  const w = 300, h = 200, raw = terrainRaster(w, h), out = featherEdges(raw, w, h);
  let changed = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y * w + x) * 3, same = raw[k] === out[k] && raw[k + 1] === out[k + 1] && raw[k + 2] === out[k + 2];
    if (elevation(x, y) > 0) assert.ok(same, 'land pixel changed at ' + x + ',' + y);
    else if (!same) changed++;
  }
  assert.ok(changed > 0);
  assert.deepEqual([...out.slice(0, 3)], SEA_RGB, 'the corner is exactly the map background colour');
});
