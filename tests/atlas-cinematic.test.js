// Atlas-first landing and cinematic atlas (mailbox task #7).
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, peopleInSight, GENERIC_NAME, SEA_RGB} from '../atlas-live.js';
import {atlasSight} from '../atlas-sight.js';
import {clusterMovers, personActions, SETTLEMENT_GLYPHS, SEA, hexToRgb} from '../atlas-client.js';
import {landingPage} from '../nav-shell.js';
import {paintAt, paintExtent, climateAt, CLIMATES, seaDistance, DEEP_SEA} from '../atlas-paint.js';
import {tileBounds, validTile, tilePixels, TILE_MIN, TILE_MAX} from '../atlas-tiles.js';
import {elevation} from '../atlas-terrain.js';

const have = new Set(['Overview', 'Map', 'Military', 'Market']);

test('the game opens on the atlas; deep links are never hijacked', () => {
  assert.equal(landingPage({have}), 'Map', 'a plain sign-in lands on the atlas');
  assert.equal(landingPage({have, requested: 'Overview', s: {actor: {rite: {completed: true}}, upbringing: {rite: {prompt: 'x'}}}}), 'Map');
  assert.equal(landingPage({deep: 'Military', have}), 'Military', 'a deep link wins');
  assert.equal(landingPage({deep: 'Nowhere', have}), 'Map', 'an unknown deep link falls back to the atlas');

  assert.equal(landingPage({have: new Set(['Overview']), requested: 'Overview'}), 'Overview', 'no atlas page: the requested page');
});

function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 25 && a.regionId === 'region-5');
  viewer.kind = 'player'; viewer.accountId = 'acct-viewer';
  return {w, viewer};
}

test('people on the atlas: yourself and named adult NPCs in observed lands only; players, Rowan and minors never', () => {
  const {w, viewer} = world();
  const other = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 25 && a.regionId === 'region-5' && a.id !== viewer.id && GENERIC_NAME.test(a.name));
  other.kind = 'player'; other.accountId = 'acct-other'; other.name = 'Another Player';
  const minor = Object.values(w.actors).find(a => a.kind === 'npc' && a.age < 18 && a.regionId === 'region-5');
  const far = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 18 && a.regionId === 'region-0' && !GENERIC_NAME.test(a.name));
  w.actors.rowan.regionId = 'region-5';
  const {people, townsfolk} = peopleInSight(w, viewer.id);
  const ids = new Set(people.map(p => p.actorId));
  assert.ok(people.some(p => p.own && p.name === viewer.name), 'you are always on your map');
  assert.ok(people.filter(p => !p.own).length >= 3, 'the named people of your realm appear');
  assert.ok(!ids.has(other.id) && !JSON.stringify(people).includes('Another Player'), 'another player\u2019s whereabouts stay private');
  assert.ok(!ids.has('rowan'), 'Rowan is treated as a player');
  if (minor) assert.ok(!ids.has(minor.id), 'minors are never placed or named');
  if (far) assert.ok(!ids.has(far.id), 'people in lands you do not observe are not sent');
  const seen = atlasSight(w, viewer.id).seen;
  for (const p of people) assert.ok(seen.has(p.region));
  assert.ok(!people.some(p => !p.own && GENERIC_NAME.test(p.name)), 'generic inhabitants are counted, not named');
  assert.ok(townsfolk.some(t => t.region === 'region-5' && t.count > 10));
  // a person who is travelling is drawn as a traveller, not as a person standing in town
  const named = people.find(p => !p.own); (w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).journeys[named.actorId] = {destination: 'region-5', departed: w.day, due: w.day + 2};
  assert.ok(!peopleInSight(w, viewer.id).people.some(p => p.actorId === named.actorId));
  // a recorded location places the person exactly; otherwise the position is marked approximate
  const live = liveActivity(w, viewer.id);
  assert.ok(Array.isArray(live.people) && live.people.every(p => Array.isArray(p.position) && typeof p.approximate === 'boolean'));
});

test('continent view aggregates movers by region; your own forces and sieges stay individual', () => {
  const items = [
    {id: 'a', kind: 'army', region: 'r1', position: [0, 0]}, {id: 'b', kind: 'caravan', region: 'r1', position: [2, 2]}, {id: 'c', kind: 'army', region: 'r1', position: [1, 1]},
    {id: 'd', kind: 'army', own: true, region: 'r1', position: [0, 0]}, {id: 'e', kind: 'siege', region: 'r1', position: [0, 0]}, {id: 'f', kind: 'traveller', region: 'r2', position: [5, 5]}];
  const {singles, clusters} = clusterMovers(items, 'continent');
  assert.deepEqual(singles.map(i => i.id).sort(), ['d', 'e', 'f']);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].count, 3); assert.equal(clusters[0].lead, 'army'); assert.deepEqual(clusters[0].kinds, {army: 2, caravan: 1});
  assert.deepEqual(clusters[0].position, [1, 1]);
  assert.deepEqual(clusterMovers(items, 'local'), {singles: items, clusters: []}, 'closer in, every mover is its own marker');
});

test('a person at a known settlement offers its travel and view actions; nothing invented otherwise', () => {
  const s = {actor: {id: 'me', regionId: 'region-1', age: 30, gold: 0, soldiers: 0}, destinations: []};
  const place = {id: 'region-1-village-1', name: 'Oakby', type: 'village', region: 'region-1', regionName: 'Ashford'};
  const acts = personActions({name: 'Lord X'}, place, s);
  assert.ok(acts.some(a => a.travel?.to === place.id) && acts.some(a => a.open === 'settlement'));
  assert.ok(!acts.some(a => /Buy/.test(a.label)), 'a person\u2019s sheet is about finding them, not buying land');
  assert.deepEqual(personActions({name: 'Lord X'}, null, s), []);
  assert.deepEqual(SETTLEMENT_GLYPHS, ['city', 'fortress', 'fiefdom', 'religious', 'village']);
});

test('cinematic paint: deep sea matches the map background, shallows near the coast, kingdoms keep their own climate', () => {
  assert.deepEqual(SEA_RGB, DEEP_SEA); assert.deepEqual(hexToRgb(SEA), DEEP_SEA);
  // a point far out at sea is deep; one just off the coast is lighter
  let coastal = null; for (let x = 0; x < 150 && !coastal; x += .5) if (elevation(x, 100) > 0) coastal = [x - 1, 100];
  assert.ok(coastal && seaDistance(...coastal) < 2);
  const deep = paintAt(1, 1), shallow = paintAt(...coastal), lum = c => c[0] + c[1] + c[2];
  assert.ok(lum(shallow) > lum(deep) + 40, 'shallows are lighter than the open sea');
  assert.equal(seaDistance(150, 100), 0, 'land has no sea distance');
  // Yamamah (arid) is warmer and drier than Valewood (oak woods)
  const yam = climateAt(50, 50), vale = climateAt(50, 150);
  assert.ok(yam.low[0] > vale.low[0] + 30 && yam.forest < vale.forest);
  assert.deepEqual(CLIMATES.map(k => k.kingdom), ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark']);
  // deterministic
  assert.deepEqual(paintExtent(30, 20), paintExtent(30, 20));
});

test('detail tiles cover only the atlas, only at local zooms, and are seamless with the paint', () => {
  assert.ok(validTile(7, 64, 64)); assert.ok(!validTile(7, 0, 0), 'far outside the atlas'); assert.ok(!validTile(TILE_MIN - 1, 32, 32)); assert.ok(!validTile(TILE_MAX + 1, 512, 512));
  assert.ok(!validTile(7.5, 64, 64) && !validTile(7, -1, 64));
  const b = tileBounds(7, 64, 63), b2 = tileBounds(7, 65, 63);
  assert.equal(b.east, b2.west, 'neighbouring tiles share an edge');
  // the tile's first pixel is the paint at that pixel's canonical centre
  const size = 16, px = tilePixels(7, 64, 63, size);
  const lng = b.west + (b.east - b.west) * .5 / size, n = 128, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (63 + .5 / size) / n))) * 180 / Math.PI;
  const c = paintAt(lng / .12 + 150, 100 - lat / .12, (b.east - b.west) / size / .12).map(v => Math.max(0, Math.min(255, v)));
  assert.deepEqual([...px.slice(0, 3)], c.map(Math.floor));
});

test('zoom hierarchy: six capitals and up to 18 landmarks at the continent, nothing moved or removed', async () => {
  const {settlementRanks, rankVisible} = await import('../atlas-client.js');
  const {seedWorld} = await import('../world.js');
  const {initializeGeography} = await import('../geography.js');
  const w = seedWorld(); initializeGeography(w);
  const all = Object.values(w.geography.places).filter(p => ['city', 'fortress', 'religious', 'fiefdom', 'village'].includes(p.type));
  const before = JSON.stringify(all.map(p => [p.id, p.x, p.y]));
  const kingdoms = Object.values(w.geography.places).filter(p => p.type === 'kingdom');
  const r = settlementRanks(all, kingdoms);
  assert.equal(r.size, all.length, 'every settlement keeps a rank');
  assert.equal([...r.values()].filter(v => v === 0).length, 6, 'one capital per realm');
  const continent = [...r.values()].filter(v => rankVisible(v, 2.3, 2.3)).length;
  assert.ok(continent >= 6 && continent <= 24, 'continent shows capitals and a few landmarks: ' + continent);
  assert.ok([...r.values()].filter(v => rankVisible(v, 2.3 + 1.2, 2.3)).length < 120, 'regional zoom stays sparse');
  assert.equal(rankVisible(5, 2.3 + 3.5, 2.3), true, 'villages appear up close');
  assert.equal(settlementRanks([{id: 'region-5-p0-c0-f0-fort', type: 'fortress', x: 1, y: 1, garrisoned: true}], []).get('region-5-p0-c0-f0-fort'), 1, 'a garrisoned castle is a landmark');
  assert.equal(JSON.stringify(all.map(p => [p.id, p.x, p.y])), before, 'coordinates untouched');
});

test('terrain tiles: Terrarium round-trip, flat sea, mountains stand above lowland', async () => {
  const {encodeTerrarium, decodeTerrarium, demHeight, demTilePNG, validDemTile} = await import('../atlas-dem.js');
  for (const h of [0, 1, 1234.5, 30000]) assert.ok(Math.abs(decodeTerrarium(...encodeTerrarium(h)) - h) < .01);
  assert.equal(demHeight(-5, 50), 0);
  assert.ok(demHeight(150, 66) > demHeight(150, 150), 'the central range is higher than the southern plain');
  assert.equal(validDemTile(9, 0, 0), false); assert.equal(demTilePNG(2, 0, 0), null);
  assert.ok(demTilePNG(5, 15, 15).length > 100);
});

test('landmarks: approved summer kit sprites for Westmark and Ashford only, every key exists in the manifest', async () => {
  const {landmarkSprite, LANDMARK_USE} = await import('../atlas-client.js');
  const {readFileSync} = await import('node:fs');
  const man = JSON.parse(readFileSync(new URL('../assets/baked/westmark/manifest.json', import.meta.url), 'utf8'));
  assert.ok(man.approvedUses.some(u => u.use === LANDMARK_USE && /7893372268/.test(u.ref)), 'scoped approval recorded');
  assert.equal(man.approval, 'pending Rowan/Merlin review', 'global approval field untouched');
  const keys = new Set(man.sprites.map(s => s.key));
  assert.equal(landmarkSprite({id: 'region-5-p0-c0-f0', type: 'fortress', rank: 3}, 'Westmark'), 'baked:Westmark:keep:0:summer');
  assert.equal(landmarkSprite({id: 'region-5-p0-c0-f0', type: 'city', rank: 0}, 'Westmark'), 'baked:Westmark:hall:0:summer');
  assert.equal(landmarkSprite({id: 'region-1-x', type: 'fortress', rank: 3}, 'Ashford'), null, 'no keep in the Ashford kit: castle glyph');
  assert.equal(landmarkSprite({id: 'region-1-x', type: 'religious', rank: 4}, 'Ashford'), 'baked:Ashford:chapel:0:summer');
  assert.equal(landmarkSprite({id: 'region-0-x', type: 'city', rank: 0}, 'Yamamah'), null, 'no kit for other realms');
  for (const style of ['Westmark', 'Ashford']) for (const type of ['city', 'fortress', 'religious', 'fiefdom', 'village']) for (let i = 0; i < 40; i++) {
    const k = landmarkSprite({id: 'region-x-' + type + i, type, rank: i % 6}, style); if (k !== null) assert.ok(keys.has(k), k);
  }
});

test('notable people: leaders at the continent, office-holders by kingdom, everyone close in; crests escape names', async () => {
  const {peopleForBand, monogram, personCrestSvg} = await import('../atlas-client.js');
  const list = [{id: 'me', own: true}, {id: 'r', tier: 0}, {id: 'l', tier: 1}, {id: 'p', tier: 2}];
  assert.deepEqual(peopleForBand(list, 'continent').map(p => p.id), ['me', 'r']);
  assert.deepEqual(peopleForBand(list, 'region').map(p => p.id), ['me', 'r', 'l']);
  assert.deepEqual(peopleForBand(list, 'local').map(p => p.id), ['me', 'r', 'l', 'p']);
  assert.equal(peopleForBand(Array.from({length: 20}, (_, i) => ({id: 'x' + i, tier: 0})), 'continent').length, 6);
  assert.equal(monogram('Lord Delmont'), 'D'); assert.equal(monogram('Halvar Skold'), 'HS');
  assert.ok(!personCrestSvg({name: '<script>', relation: 'allied'}).includes('<script>'));
});
test('notable people from real state: rulers and fief-holders ranked first, with a relation, and fog respected', async () => {
  const {peopleInSight} = await import('../atlas-live.js');
  const {seedWorld} = await import('../world.js');
  const w = seedWorld(); const viewer = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && !a.accountId);
  const {people} = peopleInSight(w, viewer.id);
  const others = people.filter(p => !p.own);
  assert.ok(others.length > 0);
  for (let i = 1; i < others.length; i++) assert.ok(others[i - 1].tier <= others[i].tier, 'ranked by tier');
  for (const p of others) { assert.ok(['allied', 'realm', 'foreign'].includes(p.relation)); assert.ok(!('gold' in p) && !('age' in p), 'no personal data'); }
});

test('every atlas marker skips the per-frame GPU depth readback on 3D terrain', async () => {
  const {readFileSync} = await import('node:fs');
  const src = readFileSync(new URL('../atlas-client.js', import.meta.url), 'utf8');
  const all = src.match(/new maplibregl\.Marker\(/g).length, wrapped = src.match(/opaqueOnTerrain\(new maplibregl\.Marker\(/g)?.length ?? 0;
  assert.equal(wrapped, all);
  const {opaqueOnTerrain} = await import('../atlas-client.js');
  const el = {style: {opacity: '.2'}}, m = opaqueOnTerrain({getElement: () => el}); m._updateOpacity(); assert.equal(el.style.opacity, '1');
});

test('landmark sprites stand on their footprint centre, not its corner', async () => {
  const {footprintCentre} = await import('../atlas-client.js');
  const keep = {res: 2, anchor: [539, 724], footprint: [11, 9]};
  assert.deepEqual(footprintCentre(keep, {tileWidth: 64, tileHeight: 32}), [269.5 + 32, 362 + 160]);
  assert.deepEqual(footprintCentre({res: 1, anchor: [10, 10], footprint: [4, 4]}), [10, 74]);
});

test('a settlement scene sleeps while its stage is hidden (back on the atlas) and wakes when shown', async () => {
  const {syncLoopToStage, stageVisible} = await import('../game-engine.js');
  const loop = {sleeping: false, sleep() { this.sleeping = true; }, wake() { this.sleeping = false; }}, game = {loop};
  const stage = {isConnected: true, clientWidth: 400, clientHeight: 300, rects: 1, getClientRects() { return {length: this.rects}; }};
  const doc = {hidden: false};
  assert.equal(syncLoopToStage(game, stage, doc), true); assert.equal(loop.sleeping, false);
  stage.rects = 0; stage.clientWidth = 0; // section hidden (display:none)
  assert.equal(syncLoopToStage(game, stage, doc), false); assert.equal(loop.sleeping, true, 'asleep while hidden');
  stage.rects = 1; stage.clientWidth = 400;
  syncLoopToStage(game, stage, doc); assert.equal(loop.sleeping, false, 'awake when shown');
  doc.hidden = true; syncLoopToStage(game, stage, doc); assert.equal(loop.sleeping, true, 'asleep in a background tab');
  // real Phaser TimeStep: only `running` exists (no `sleeping`); a loop put to sleep must wake again
  const real = {running: true, sleep() { this.running = false; }, wake() { this.running = true; }}, g2 = {loop: real};
  stage.rects = 0; stage.clientWidth = 0; doc.hidden = false; syncLoopToStage(g2, stage, doc); assert.equal(real.running, false, 'sleeps while hidden');
  stage.rects = 1; stage.clientWidth = 400; syncLoopToStage(g2, stage, doc); assert.equal(real.running, true, 'wakes when shown (loop.sleeping does not exist in Phaser)');
  assert.equal(stageVisible({isConnected: false}, {hidden: false}), false, 'detached');
});

test('3D terrain is skipped on software WebGL renderers', async () => {
  const {softwareRenderer} = await import('../atlas-client.js');
  const mapWith = r => ({painter: {context: {gl: {getExtension: () => ({UNMASKED_RENDERER_WEBGL: 1}), getParameter: () => r}}}});
  assert.equal(softwareRenderer(mapWith('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')), true);
  assert.equal(softwareRenderer(mapWith('llvmpipe (LLVM 15.0.7, 256 bits)')), true);
  assert.equal(softwareRenderer(mapWith('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')), false);
  assert.equal(softwareRenderer({}), false);
  assert.equal(softwareRenderer(mapWith('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)')), false, 'integrated GPUs keep 3D');
  assert.equal(softwareRenderer(mapWith('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)')), true);
  assert.equal(softwareRenderer(mapWith('Mali-G78')), false);
});
