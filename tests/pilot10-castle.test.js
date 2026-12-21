// Pilot #10 (Castle Delmont map-to-ground), DEV ONLY: the castle page and its one procedural model sit behind the dev
// slice switch (404 in production and on Railway), the model record admits only our own procedural geometry with no
// third-party images and never as approved, the walk and its cameras come from the model's anchors, the hall shows
// only the people the game's interior view lists (adult NPCs), and the source export reads canonical data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {sliceRoute, validatePilotModel, pilotModel} from '../slice-dev.js';
import {glbStats} from '../model3d-gate.js';
import {objToGlb, parseMtl} from '../scripts/slice/obj2glb.mjs';
import * as K from '../dev/slice/castle-core.js';
import {heraldryOf} from '../appearance.js';
import {seedWorld} from '../world.js';

const ON = {IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'development', IMMERSIVE_DEV: 'yes'};
const sha = b => createHash('sha256').update(b).digest('hex');
function fakeRes() { const r = {status: 0, headers: {}, body: null, writeHead(s, h) { r.status = s; Object.assign(r.headers, h); }, end(b) { r.body = b; } }; return r; }
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };
const GLB = objToGlb('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvn 0 0 1\nusemtl Stone\nf 1//1 2//1 3//1 4//1\n', parseMtl('newmtl Stone\nKd 0.5 0.4 0.3\n'));
function record(over = {}) { const s = glbStats(GLB); return {id: 'pilot10:castle-delmont', file: 'castle-delmont-pilot10.glb', tier: 'building-hero', sha256: sha(GLB), bytes: GLB.length, triangles: s.triangles, textureBytes: s.textureBytes, maxTextureEdge: s.maxTextureEdge,
  licence: {id: 'own', method: 'procedural', thirdPartyImages: false}, provenance: {generator: 'tools/blender/pilot10_castle.py', sourceFingerprint: '0123456789abcdef'}, approval: {status: 'pending'}, ...over}; }

test('pilot #10 pages and model answer 404 unless the dev slice switch is on (production, Railway, default)', () => {
  for (const env of [{}, {...ON, NODE_ENV: 'production'}, {...ON, RAILWAY_ENVIRONMENT: 'production'}, {...ON, IRON_OATH_DEV_SLICE: undefined}, {...ON, IMMERSIVE_DEV: undefined}])
    for (const url of ['/dev/slice/castle.html', '/dev/slice/castle.js', '/dev/slice/castle-core.js', '/dev/slice/pilot10/info', '/dev/slice/pilot10/model']) {
      const res = fakeRes(); assert.equal(sliceRoute({method: 'GET', url}, res, {env, json: jsonFn}), true); assert.equal(res.status, 404, url + ' ' + JSON.stringify(env));
    }
  for (const url of ['/dev/slice/castle.html', '/dev/slice/castle.js', '/dev/slice/castle-core.js']) { const res = fakeRes(); sliceRoute({method: 'GET', url}, res, {env: ON, json: jsonFn}); assert.equal(res.status, 200, url); assert.match(res.headers['X-Iron-Oath-Provisional'], /not approved/); }
  const info = fakeRes(); sliceRoute({method: 'GET', url: '/dev/slice/pilot10/info'}, info, {env: {...ON, PILOT10_ASSET_DIR: ''}, json: jsonFn});
  assert.equal(info.status, 200); assert.equal(info.body.served, false, 'no asset dir: nothing served'); assert.equal(info.body.procedural, true);
  const model = fakeRes(); sliceRoute({method: 'GET', url: '/dev/slice/pilot10/model'}, model, {env: {...ON, PILOT10_ASSET_DIR: ''}, json: jsonFn}); assert.equal(model.status, 404);
});

test('pilot model record: own procedural geometry only, no third-party images, never approved here, verified bytes', () => {
  assert.deepEqual(validatePilotModel(record()), []);
  for (const [over, re] of [[{licence: {id: 'CC0-1.0', method: 'procedural', thirdPartyImages: false}}, /own procedural/], [{licence: {id: 'own', method: 'image-to-3d', thirdPartyImages: false}}, /own procedural/],
    [{licence: {id: 'own', method: 'procedural', thirdPartyImages: true}}, /third-party images/], [{approval: {status: 'approved'}}, /never as approved/], [{tier: 'prop'}, /building budget/],
    [{provenance: {generator: 'x'}}, /fingerprint/], [{file: '../x.glb'}, /relative/], [{triangles: 130000}, /over the building-hero budget/]]) assert.ok(validatePilotModel(record(over)).some(e => re.test(e)), JSON.stringify(over));
  const dir = mkdtempSync(join(tmpdir(), 'pilot10-')); try {
    writeFileSync(join(dir, 'castle-delmont-pilot10.glb'), GLB);
    const ok = pilotModel({record: record(), root: dir}); assert.deepEqual(ok.errs, []); assert.equal(ok.bytes.length, GLB.length);
    assert.match(pilotModel({record: record({sha256: 'f'.repeat(64)}), root: dir}).errs[0], /sha256/);
    assert.match(pilotModel({record: record(), root: 'relative/dir'}).errs[0], /absolute/);
    const res = fakeRes(); // the repository's own record: valid as a record (whatever the local asset dir holds)
    const repo = JSON.parse(readFileSync(new URL('../dev/slice/pilot10.json', import.meta.url), 'utf8')); assert.deepEqual(validatePilotModel(repo), []); assert.equal(repo.approval.status, 'pending');
    void res;
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('the walk: ordered steps, each station derived from the model anchors; missing anchors give no camera', () => {
  assert.deepEqual(K.FLOW.map(s => s.id), ['approach', 'gate', 'courtyard', 'hall', 'exit', 'leave']);
  for (const s of K.FLOW) if (s.next) assert.ok(K.stepOf(s.next), s.id + ' -> ' + s.next);
  assert.equal(K.FLOW.filter(s => s.reads).map(s => s.reads).join(), '/settlement-interior', 'only the hall reads the server');
  const a = {gate_main: [0, 0, -1.2], approach: [0, 0, 30], courtyard: [-4.5, 0, -27], keep_door: [1.5, 0, -22.4], hall_entry: [1.5, .6, -26.4], hall_dais: [2.25, .6, -32.1], banner_gate: [0, 8.5, 3.9], banner_hall: [2.25, 9.8, -36.2]};
  for (const id of K.STATION_IDS) { const s = K.stationFor(id, a); assert.ok(s && s.pos.length === 3 && s.look.length === 3 && s.fov > 20 && s.fov < 90, id); }
  assert.ok(K.stationFor('gate', a).pos[2] > a.gate_main[2], 'the gate shot stands outside, facing the banners');
  assert.ok(K.stationFor('hall', a).interior && K.stationFor('hall', a).pos[2] < a.keep_door[2], 'the hall camera is inside the keep');
  assert.equal(K.stationFor('gate', {}), null); assert.equal(K.stationFor('hall', {gate_main: [0, 0, 0]}), null); assert.equal(K.stationFor('nowhere', a), null);
});

test('the hall shows only the adults the interior view lists, nobody invented; the sky is never black', () => {
  const view = {occupants: [{id: 'b', name: 'Ser Bran', age: 40, kind: 'npc', role: 'Castellan'}, {id: 'a', name: 'Ada', age: 30, kind: 'npc', activity: 'at court'}, {id: 'c', name: 'Child', age: 9, kind: 'npc'},
    {id: 'y', name: 'Youth', age: 16, kind: 'npc'}, {id: 'p', name: 'A player', age: 30, kind: 'player'}, {id: 'u', name: 'No age', kind: 'npc'}]};
  const ppl = K.hallPeople(view);
  assert.deepEqual(ppl.map(p => p.id), ['a', 'b']); assert.equal(ppl[1].label, 'Ser Bran, Castellan'); assert.ok(ppl.every(p => p.kind === 'resident' && p.key === 'resident:' + p.id && p.figure === null));
  assert.deepEqual(K.hallPeople(null), []); assert.equal(K.hallPeople({occupants: Array.from({length: 9}, (_, i) => ({id: 'n' + i, name: 'N' + i, age: 30, kind: 'npc'}))}).length, 6);
  for (const c of ['clear', 'rain', 'storm', 'fog', 'snow', undefined]) for (const ph of ['day', 'dawn', 'evening', 'night']) {
    const s = K.skyColours(c, ph); for (const hex of [s.top, s.horizon]) { const n = parseInt(hex.slice(1), 16), l = .2126 * (n >> 16) + .7152 * (n >> 8 & 255) + .0722 * (n & 255); assert.ok(l > 25, c + '/' + ph + ' ' + hex); }
  }
});

test('canon arms used by the pilot banners: Delmont argent and sable, fess, crescent, no cross', () => {
  const w = seedWorld(600), lord = w.actors.delmont ?? Object.values(w.actors).find(a => a.house === 'delmont'); const h = heraldryOf(w, lord);
  assert.equal(h.division, 'fess'); assert.equal(h.charge, 'crescent'); assert.doesNotMatch(JSON.stringify(h), /cross|saltire/);
  const py = readFileSync(new URL('../tools/blender/pilot10_castle.py', import.meta.url), 'utf8'); assert.match(py, /division'\) == 'fess' and ARMS.get\('charge'\) == 'crescent'/);
});

test('the source export reads canonical data only and is stable (Castle Delmont, gates, keep door, interiors)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pilot10-src-')); try {
    const out = join(dir, 's.json'); execFileSync(process.execPath, [new URL('../scripts/pilot10/export-castle-source.mjs', import.meta.url).pathname, out], {stdio: 'ignore'});
    const d = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(d.place.id, 'region-5-p0-c0-f0-fort'); assert.equal(d.place.name, 'Castle Delmont'); assert.equal(d.readOnly, true);
    assert.ok(d.footprint.gates.some(g => g[2] === 'x')); const keep = d.footprint.buildings.find(b => b.kind === 'keep'); assert.ok(keep?.door);
    assert.ok(d.interiors.some(i => i.id === 'civic:keep')); assert.match(d.fingerprint, /^[0-9a-f]{16}$/);
    const rec = JSON.parse(readFileSync(new URL('../dev/slice/pilot10.json', import.meta.url), 'utf8'));
    assert.equal(rec.provenance.sourceFingerprint, d.fingerprint, 'the served model was built from the current canonical data');
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
