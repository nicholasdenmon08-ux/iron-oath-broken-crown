// Immersive-travel vertical slice (lane #27): the dev-only switch and model route (never an approval bypass), the
// slice's pure core (server truth only: path following, pace, cameras, light, people, approach/ignore, fallback),
// and the kit tooling. The live model3d gate stays unchanged and still refuses every unapproved model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {sliceDevEnabled, sliceRoute, validateSliceModel, sliceLibrary, sliceModelPath, REFUSED_SOURCES, SLICE_LICENCES} from '../slice-dev.js';
import {approvedModelRecords, loadModelLibrary, validateModel3d, glbStats} from '../model3d-gate.js';
import {objToGlb, parseMtl} from '../scripts/slice/obj2glb.mjs';
import {embedImages} from '../scripts/slice/embed-glb-textures.mjs';
import * as C from '../dev/slice/slice-core.js';
import * as B from '../dev/benchmark/bench-core.js';
import {startServer} from './support/isolated-server.mjs';

const ON = {IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'development', IMMERSIVE_DEV: 'yes'};
const sha = b => createHash('sha256').update(b).digest('hex');
const OBJ = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvn 0 0 1\nusemtl Stone\nf 1//1 2//1 3//1 4//1\n', MTL = 'newmtl Stone\nKd 0.5 0.4 0.3\n';
function record(glb, over = {}) {
  const s = glbStats(glb);
  return {id: 'slice:test-kit:quad', dir: 'test-kit', file: 'quad.glb', tier: 'prop', sha256: sha(glb), bytes: glb.length, triangles: s.triangles, textureBytes: s.textureBytes, maxTextureEdge: s.maxTextureEdge,
    licence: {id: 'CC0-1.0', name: 'CC0', commercialUse: true, webglDelivery: true}, provenance: {method: 'test', source: 'test kit', url: 'https://example.org/kit'}, approval: {status: 'pending'}, ...over};
}
function fakeRes() { const r = {status: 0, headers: {}, body: null, writeHead(s, h) { r.status = s; Object.assign(r.headers, h); }, end(b) { r.body = b; } }; return r; }
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('switch: off unless IRON_OATH_DEV_SLICE=1, NODE_ENV is not production, IMMERSIVE_DEV=yes and no Railway variable', () => {
  assert.equal(sliceDevEnabled(ON), true);
  for (const env of [{}, {...ON, IRON_OATH_DEV_SLICE: undefined}, {...ON, IRON_OATH_DEV_SLICE: 'yes'}, {...ON, NODE_ENV: 'production'}, {...ON, IMMERSIVE_DEV: undefined},
    {...ON, RAILWAY_ENVIRONMENT: 'production'}, {...ON, RAILWAY_ENVIRONMENT_NAME: 'x'}, {...ON, RAILWAY_SERVICE_ID: 'x'}]) {
    assert.equal(sliceDevEnabled(env), false, JSON.stringify(env));
    for (const url of ['/dev/slice/', '/dev/slice/slice.js', '/dev/slice/models', '/dev/slice/model/slice%3Akenney-castle%3Agate']) {
      const res = fakeRes(); assert.equal(sliceRoute({method: 'GET', url}, res, {env, json: jsonFn}), true); assert.equal(res.status, 404, url + ' ' + JSON.stringify(env));
    }
  }
  const res = fakeRes(); assert.equal(sliceRoute({method: 'GET', url: '/atlas'}, res, {env: ON, json: jsonFn}), false, 'other routes are untouched');
  const post = fakeRes(); sliceRoute({method: 'POST', url: '/dev/slice/models'}, post, {env: ON, json: jsonFn}); assert.equal(post.status, 404, 'GET only');
});

test('slice model records: every gate but approval still applies, and rejected models are never served', () => {
  const glb = objToGlb(OBJ, parseMtl(MTL)), ok = record(glb);
  assert.deepEqual(validateSliceModel(ok), []);
  const bad = (over, re) => { const e = validateSliceModel({...ok, ...over}); assert.ok(e.some(x => re.test(x)), JSON.stringify(over) + ' -> ' + e.join('; ')); };
  bad({approval: {status: 'rejected'}}, /rejected/);
  bad({licence: {...ok.licence, id: 'CC-BY-4.0'}}, /credit line/);
  assert.deepEqual(validateSliceModel({...ok, licence: {...ok.licence, id: 'CC-BY-4.0', credit: '"Thing" by Someone, CC BY 4.0'}}), [], 'CC-BY with its credit line is allowed');
  bad({licence: {...ok.licence, id: 'CC-BY-SA-4.0'}}, /licence\.id/);
  bad({licence: {...ok.licence, id: 'GPL-3.0'}}, /licence\.id|GPL/);
  bad({licence: {...ok.licence, encrypted: true}}, /never encrypted/);
  bad({licence: {...ok.licence, commercialUse: false}}, /commercial/);
  bad({licence: {...ok.licence, webglDelivery: false}}, /WebGL/);
  for (const src of ['Fab.com listing', 'TurboSquid', 'CGTrader', 'CODEMA pack', 'Unity Asset Store', 'a GPL model', 'share-alike']) bad({provenance: {...ok.provenance, source: src}}, /refused/);
  bad({provenance: {method: 'x', source: 'y', url: 'http://insecure'}}, /https/);
  bad({tier: 'prop', triangles: 99999}, /over the prop budget/);
  bad({sha256: 'abc'}, /sha256/);
  bad({dir: '../escape'}, /dir/);
  bad({file: '../x.glb'}, /relative/);
  assert.ok(Object.keys(SLICE_LICENCES).every(k => /^(CC0-1\.0|MIT|CC-BY-[34]\.0)$/.test(k)), 'CC0, MIT and CC-BY only: no share-alike, no GPL');
  assert.equal(REFUSED_SOURCES.length >= 6, true);
});

test('the live model3d gate is unchanged: a pending slice asset is never an approved live model', () => {
  const glb = objToGlb(OBJ, parseMtl(MTL)), rec = record(glb), live = {...rec, id: 'model:prop:quad', category: 'model3d', format: 'glb', use: 'x', version: 1};
  assert.deepEqual(approvedModelRecords({models: [live]}), [], 'pending is not approved');
  assert.deepEqual(validateModel3d(live), [], 'the record itself is well formed');
  const dir = mkdtempSync(join(tmpdir(), 'slice-live-')); mkdirSync(join(dir, 'assets/art'), {recursive: true});
  try {
    writeFileSync(join(dir, 'assets/art/quad.glb'), glb); writeFileSync(join(dir, 'assets/manifest.json'), JSON.stringify({models: [{...live, file: 'quad.glb'}]}));
    const lib = loadModelLibrary({repoDir: dir, readFile: (p, enc) => readFileSync(p, enc), exists: p => { try { readFileSync(p); return true; } catch { return false; } }, hash: sha});
    assert.deepEqual(lib.models, {}, 'the live library lists nothing pending');
    const ccby = validateModel3d({...live, licence: {...live.licence, id: 'CC-BY-4.0'}}); assert.ok(ccby.some(e => /licence\.id/.test(e)), 'the live gate still refuses CC-BY');
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('slice library: files under SLICE_ASSET_DIR must match their record exactly; nothing escapes the root; no root, no models', () => {
  const root = mkdtempSync(join(tmpdir(), 'slice-assets-')), glb = objToGlb(OBJ, parseMtl(MTL));
  try {
    mkdirSync(join(root, 'test-kit')); writeFileSync(join(root, 'test-kit/quad.glb'), glb);
    const rec = record(glb), good = sliceLibrary({manifest: {models: [rec]}, root});
    assert.equal(good.models.length, 1); assert.equal(good.models[0].approval, 'pending'); assert.equal(good.models[0].url, '/dev/slice/model/' + encodeURIComponent(rec.id)); assert.deepEqual(good.refused, []);
    assert.equal(sliceLibrary({manifest: {models: [rec]}, root: ''}).models.length, 0, 'unset root: nothing served');
    assert.equal(sliceLibrary({manifest: {models: [rec]}, root: 'relative/path'}).models.length, 0, 'relative root refused');
    const tampered = sliceLibrary({manifest: {models: [{...rec, sha256: sha(Buffer.from('other'))}]}, root}); assert.equal(tampered.models.length, 0); assert.match(tampered.refused.join(), /sha256/);
    const lying = sliceLibrary({manifest: {models: [{...rec, triangles: rec.triangles + 1}]}, root}); assert.equal(lying.models.length, 0); assert.match(lying.refused.join(), /triangles/);
    assert.equal(sliceModelPath(root, {dir: 'test-kit', file: '../../etc/passwd.glb'}), null, 'paths that escape the root are refused');
    assert.equal(sliceLibrary({manifest: {models: [rec, rec]}, root}).models.length, 1, 'duplicate ids once');
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('repository: slice records validate, carry provenance, licence and sha256, and no model binary is committed', () => {
  const m = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8'));
  assert.ok(m.models.length >= 40);
  for (const e of m.models) { assert.deepEqual(validateSliceModel(e), [], e.id); assert.equal(e.approval.status, 'pending', 'tooling never approves'); assert.match(e.provenance.registryKey, /:/); }
  const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(f => f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)]);
  assert.deepEqual(walk(new URL('../dev/slice', import.meta.url).pathname).filter(f => /\.(glb|gltf|fbx|obj|blend|png|jpg|ktx2)$/i.test(f)), []);
  const castle = new Set(C.castleLayout().map(p => 'slice:kenney-castle:' + p.piece)), ids = new Set(m.models.map(e => e.id));
  for (const id of castle) assert.ok(ids.has(id), 'castle layout uses only recorded kit pieces: ' + id);
  for (const p of [...C.TOWN_PIECES, ...C.TOWN_PROPS]) assert.ok(ids.has('slice:quaternius-village:' + p), p);
});

test('kit tooling: OBJ conversion keeps the authored geometry; texture embedding makes a GLB self-contained without touching geometry', () => {
  const glb = objToGlb(OBJ, parseMtl(MTL)), s = glbStats(glb);
  assert.equal(s.error, undefined); assert.equal(s.triangles, 2, 'a quad is fan-triangulated into two triangles');
  const g = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  assert.deepEqual(g.materials[0].pbrMetallicRoughness.baseColorFactor, [.5, .4, .3, 1]);
  // embedding: a GLB that references an external PNG becomes self-contained and passes the gate's parser
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000100000001008020000009091683600000000', 'hex');
  const bin = glb.subarray(20 + glb.readUInt32LE(12) + 8);
  const pack = gj => { let j = Buffer.from(JSON.stringify(gj)); if (j.length % 4) j = Buffer.concat([j, Buffer.alloc(4 - j.length % 4, 0x20)]); const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
    head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + bin.length, 8); jh.writeUInt32LE(j.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4); return Buffer.concat([head, jh, j, bh, bin]); };
  const external = pack({...g, images: [{uri: 'Textures/colormap.png'}], textures: [{source: 0}]});
  assert.match(glbStats(external).error, /self-contained/);
  const fixed = embedImages(external, uri => { assert.equal(uri, 'Textures/colormap.png'); return png; }), fs = glbStats(fixed);
  assert.equal(fs.error, undefined); assert.equal(fs.triangles, 2); assert.equal(fs.maxTextureEdge, 16);
  assert.throws(() => embedImages(pack({...g, images: [{uri: 'https://x/y.png'}]}), () => png), /remote/);
});

// ---------- the pure core ----------
const lngLat = ([x, y]) => [(x - 150) * .12, (100 - y) * .12];
const scene = (over = {}) => ({v: 1, serverNow: 1000, day: 5, light: {hour: 9, phase: 'morning'}, weather: {condition: 'clear', season: 'summer'}, travelling: true,
  journey: {kind: 'traveller', mode: 'foot', x: 10, y: 10, progress: .25, motion: {t0: 0, t1: 4000, segment: [lngLat([10, 10]), lngLat([12, 10])]}, road: []},
  presentation: {moving: true, gait: 'walk', walkSpeed: 1.4, stageMetresPerUnit: 1000, animationRate: 1}, nearby: {items: [], people: []}, ...over});

test('path following: the party is where the server says, interpolated inside the motion window, never ahead; a stopped clock does not move it', () => {
  const s = scene();
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
  near(C.serverPoint(s, 0).x, 10); near(C.serverPoint(s, 2000).x, 11); near(C.serverPoint(s, 4000).x, 12);
  near(C.serverPoint(s, 99999).x, 12); // clamped to the leg's end: never ahead of the server
  near(C.serverPoint(s, -500).x, 10);
  const stopped = scene({journey: {...s.journey, x: 10.5, y: 10, motion: undefined}});
  assert.deepEqual([C.serverPoint(stopped, 0).x, C.serverPoint(stopped, 5000).x], [10.5, 10.5]);
  assert.equal(C.serverNow(s, 100, 600), 1500);
  assert.equal(C.stageScale(s), 1000, 'spatial compression: the server presentation scale while moving');
  assert.equal(C.stageScale(scene({presentation: {moving: false, stageMetresPerUnit: 1000}})), 200, 'at rest: #26\u2019s 200 m per map unit');
  // the follower eases to the target and never overshoots it
  let at = 0; for (let i = 0; i < 100; i++) at = C.follow(at, 10, 1.4, .1); assert.equal(at, 10);
  assert.ok(C.follow(0, 10, 1.4, .1) <= 10); assert.equal(C.follow(0, 500, 1.4, .1), 500, 'a jump beyond the snap distance snaps (a new server position)');
});

test('pace and gait: walking at the server pace, riding faster, running only to catch up, resting when the server says so', () => {
  const foot = C.gaitFor(scene(), 0), ride = C.gaitFor(scene({journey: {...scene().journey, mode: 'mounted'}, presentation: {moving: true, walkSpeed: 2.1, animationRate: 1, stageMetresPerUnit: 900}}), 0);
  assert.deepEqual([foot.gait, foot.speed], ['walk', 1.4]); assert.deepEqual([ride.gait, ride.speed, ride.mounted], ['ride', 2.1, true]);
  assert.ok(ride.speed > foot.speed, 'mounted is faster');
  const behind = C.gaitFor(scene(), 10); assert.equal(behind.gait, 'run'); assert.ok(behind.speed > foot.speed);
  assert.equal(C.gaitFor(scene({journey: {...scene().journey, mode: 'mounted'}}), 10).gait, 'canter');
  assert.deepEqual([C.gaitFor(scene({presentation: {moving: false}}), 0).gait, C.gaitFor(scene({presentation: {moving: false}}), 0).speed], ['idle', 0], 'a stopped clock: no invented motion');
  assert.ok(C.clipRate(2.8, 1.4) === 2 && C.clipRate(100, 1) === 3 && C.clipRate(0, 1) === .2);
});

test('cameras: third person chases, first person sees from the eyes (higher when mounted), and the toggle cycles', () => {
  assert.equal(C.nextCameraMode('third'), 'first'); assert.equal(C.nextCameraMode('first'), 'third');
  const third = C.cameraFor('third', [0, 0], [1, 0]), first = C.cameraFor('first', [0, 0], [1, 0]), rider = C.cameraFor('first', [0, 0], [1, 0], {mounted: true});
  assert.ok(third.pos[0] < 0 && third.look[0] > 0, 'behind the party, looking ahead'); assert.ok(first.pos[0] >= 0 && first.h < 2, 'at the eyes'); assert.ok(rider.h > first.h, 'a rider sees from higher');
});

test('light: S1 passage bounce halved from round 3, a mild lift under the arch only, S6 rim stronger than the key', () => {
  for (const k of ['day', 'evening', 'overcast', 'night']) {
    assert.equal(C.LOOKS[k].passage, B.LOOKS[k].passage / 2, k);
    assert.ok(C.exposureFor(k, true) <= C.exposureFor(k, false), 'no exposure lift under the arch');
    const out = C.passageLights(C.LOOKS[k], false), inn = C.passageLights(C.LOOKS[k], true);
    for (const f of ['partyKey', 'partyRim', 'fill']) assert.ok(inn[f] < out[f] && inn[f] > 0, k + ' ' + f + ' dimmed in the passage, never off');
  }
  for (const k of ['day', 'evening']) assert.ok(C.LOOKS[k].partyRim > C.LOOKS[k].partyKey, k + ': rim over key (no flat front light)');
});

test('people: only the scene\u2019s nearby entries and the caller\u2019s own encounter become figures; nothing is invented', () => {
  const s = scene({nearby: {items: [{id: 'caravan-x', kind: 'caravan', merchant: 'Ada', x: 11, y: 10, heading: 90}], people: [{id: 'person-y', name: 'Lord Bram', role: 'Commander of Castle Delmont', x: 10, y: 11}]}});
  assert.deepEqual(C.visiblePeople(s, null).map(p => p.key), ['caravan-x', 'person-y']);
  assert.deepEqual(C.visiblePeople(scene(), null), [], 'an empty road stays empty');
  const withEnc = C.visiblePeople(scene(), {encounter: {name: 'Mira', kind: 'roadside pilgrim', contact: 'npc-1'}});
  assert.deepEqual(withEnc.map(p => [p.key, p.kind]), [['encounter', 'encounter']]);
  assert.ok(!JSON.stringify(withEnc).includes('npc-1'), 'the encounter figure carries no actor id');
  assert.deepEqual(C.visiblePeople(scene({nearby: {items: [{id: 'z', kind: 'traveller'}], people: []}}), null), [], 'an entry without a position is not placed');
});

test('approach and ignore use the existing systems only: /road-encounter listen/continue; on the road nobody else can be stopped', () => {
  assert.deepEqual(C.actionFor({kind: 'encounter'}, 'approach'), {route: '/road-encounter', body: {choice: 'listen'}});
  assert.deepEqual(C.actionFor({kind: 'encounter'}, 'ignore'), {route: '/road-encounter', body: {choice: 'continue'}});
  for (const kind of ['person', 'caravan', 'traveller', 'army']) { assert.equal(C.actionFor({kind}, 'approach').route, null); assert.equal(C.actionFor({kind}, 'ignore').route, null); }
  assert.match(C.actionFor({kind: 'person'}, 'approach').note, /cannot stop to talk while travelling/);
  assert.throws(() => C.actionFor({kind: 'encounter'}, 'attack'));
});

test('fallback: the layered 2D view whenever three.js is not the tier, or on request', () => {
  assert.deepEqual(C.viewFor({tier: 'three'}, ''), {view: '3d', reason: null});
  assert.deepEqual(C.viewFor({tier: 'diorama', reason: 'software-gl'}, ''), {view: '2d', reason: 'software-gl'});
  assert.deepEqual(C.viewFor({tier: 'atlas', reason: 'no-webgl'}, ''), {view: '2d', reason: 'no-webgl'});
  assert.equal(C.viewFor({tier: 'three'}, '?tier=high&view=2d').view, '2d');
});

test('HTTP: the slice is 404 with the switch off and served with it on (page, core, model list stamped PROVISIONAL)', async () => {
  const off = await startServer({IMMERSIVE_DEV: 'yes', IRON_OATH_DEV_SLICE: '', NODE_ENV: 'development'});
  try { for (const u of ['/dev/slice/', '/dev/slice/models', '/dev/slice/slice.js']) assert.equal((await fetch(off.base + u)).status, 404, u); }
  finally { await off.stop(); }
  const prod = await startServer({IMMERSIVE_DEV: 'yes', IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'production'});
  try { assert.equal((await fetch(prod.base + '/dev/slice/models')).status, 404, 'production mode'); }
  finally { await prod.stop(); }
  const on = await startServer({IMMERSIVE_DEV: 'yes', IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'development', SLICE_ASSET_DIR: ''});
  try {
    const page = await fetch(on.base + '/dev/slice/'); assert.equal(page.status, 200); assert.match(await page.text(), /PROVISIONAL/);
    for (const u of ['/dev/slice/slice.js', '/dev/slice/slice-core.js', '/dev/slice/fallback.js', '/dev/slice/slice.css']) assert.equal((await fetch(on.base + u)).status, 200, u);
    const models = await (await fetch(on.base + '/dev/slice/models')).json();
    assert.match(models.provisional, /PROVISIONAL/); assert.deepEqual(models.models, [], 'no SLICE_ASSET_DIR: no model is served'); assert.equal(models.assetRoot, false);
    assert.equal((await fetch(on.base + '/dev/slice/model/slice%3Akenney-castle%3Agate')).status, 404);
  } finally { await on.stop(); }
});

// ---------- the slice against the real world model ----------
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {personalTravel, explorationMap, explorationTick} from '../exploration.js';
import {planRoute, storedRoute} from '../travel-network.js';
import {travelScene} from '../travel-scene.js';
import {isMinor} from '../society-common.js';
import {hiddenHeirs} from '../heir-privacy.js';

const CASTLE = 'region-5-p0-c0-f0-fort', TOWN = 'region-5-p0-c0-f0-city';
let shared;
function corridorWorld() {
  if (!shared) { const w = initializeStrategy(seedWorld(600)); initializeGeography(w); for (const r of Object.values(w.regions)) r.weather = {...r.weather, condition: 'clear', travel: 100}; shared = w; }
  const w = structuredClone(shared);
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !x.accountId); a.kind = 'player'; a.soldiers = 0; a.food = 200; a.gold = 200;
  explorationMap(w, a.id); w.exploration.locations[a.id] = CASTLE; personalTravel(w, a.id, TOWN, {mode: 'foot'});
  return {w, a};
}

test('people on the corridor: a real adult traveller meeting the player appears; a minor, a concealed heir and Rowan on the same road never do', () => {
  const {w, a} = corridorWorld(), plan = planRoute(w, TOWN, CASTLE, {mode: 'foot'}), hidden = hiddenHeirs(w, a.id);
  const pool = Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.regionId === 'region-5' && !x.accountId && x.id !== 'rowan' && !/inhabitant \d+$/i.test(x.name) && !w.exploration.journeys[x.id] && !(x.soldiers > 0));
  const adult = pool.find(x => x.age >= 25 && !isMinor(w, x) && !hidden.has(x.id)), minor = pool.find(x => isMinor(w, x));
  assert.ok(adult && minor, 'the seeded world has both');
  const others = [adult, minor]; if (w.actors.rowan) { w.actors.rowan.regionId = 'region-5'; others.push(w.actors.rowan); }
  for (const n of others) w.exploration.journeys[n.id] = {destination: CASTLE, origin: 'region-5', departed: w.day, due: w.day + plan.days, food: 1, route: storedRoute(plan)};
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  const s = travelScene(w, a.id, {now: next - 3600000 * .5, clockRunning: true}), seen = C.visiblePeople(s, null), text = JSON.stringify(seen);
  assert.ok(seen.some(p => p.label.includes(adult.name)), 'the adult traveller is on the road');
  assert.ok(!text.includes(minor.name), 'never the minor');
  assert.ok(!/rowan/i.test(text), 'never Rowan');
  assert.ok(seen.every(p => p.source === 'nearby'), 'every figure comes from the scene');
});

test('Right of Absence: the journey arrives on the server with no view open, and the character is unharmed; the page can only answer an encounter', () => {
  const {w, a} = corridorWorld(), health = a.health;
  for (let i = 0; i < 3 && w.exploration.journeys[a.id]; i++) { w.day++; explorationTick(w, 'slice-secret'); }
  assert.equal(w.exploration.journeys[a.id], undefined); assert.equal(w.exploration.locations[a.id], TOWN, 'arrived by the server alone');
  assert.equal(a.alive, true); assert.equal(a.health, health);
  const src = ['../dev/slice/slice.js', '../dev/slice/fallback.js'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const writes = [...src.matchAll(/api\(([^)]*),\s*([^)]+)\)/g)].map(m => m[0]);
  assert.deepEqual(writes, ['api(a.route, a.body)'], 'the only request with a body is the player\u2019s own approach / ignore');
  const routes = new Set(['encounter', 'person', 'caravan', 'traveller'].flatMap(k => ['approach', 'ignore'].map(c => C.actionFor({kind: k}, c).route)));
  assert.deepEqual([...routes].sort(), ['/road-encounter', null].sort(), 'and that goes only to the existing encounter route');
  assert.ok(!/setTimeout\([^)]*(road-encounter|personal-travel)/.test(src) && !/personal-travel|\/army|\/march/.test(src), 'the page never moves, stops or reroutes the journey');
});
