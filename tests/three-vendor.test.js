// three.js r187 for the immersive travel view (lane #25): pinned, hash-checked, served under /vendor/three/ only for
// listed files, and lazy-loaded by a helper that no page imports yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {THREE_VERSION, THREE_FILES, threeAsset, immersiveDevFile} from '../three-vendor.js';
import {chooseTier, loadThree, probeGraphics, THREE_MODULE} from '../three-loader.js';
import {startServer} from './support/isolated-server.mjs';

const root = new URL('../', import.meta.url);
const sha = b => createHash('sha256').update(b).digest('hex');

test('three is pinned to exactly r187 (0.187.0) and every served file matches its pinned sha256', () => {
  assert.equal(THREE_VERSION, '0.187.0');
  assert.equal(JSON.parse(readFileSync(new URL('package.json', root))).dependencies.three, '0.187.0', 'an exact pin, no range');
  assert.equal(JSON.parse(readFileSync(new URL('node_modules/three/package.json', root))).version, THREE_VERSION);
  assert.match(JSON.parse(readFileSync(new URL('node_modules/three/package.json', root))).license, /^MIT$/);
  for (const name of Object.keys(THREE_FILES)) {
    const a = threeAsset(name); assert.ok(a && !a.error, name + ': ' + a?.error);
    assert.deepEqual(gunzipSync(a.gz), a.body);
    if (name.startsWith('addons/')) { assert.ok(!/from\s*['"]three['"]/.test(a.body.toString()), name + ': bare specifier rewritten'); assert.match(a.body.toString(), /from '\/vendor\/three\/three\.module\.js'/); }
    else assert.equal(sha(a.body), THREE_FILES[name].sha256);
  }
});

test('only listed files are served; a tampered copy is refused, not served', () => {
  for (const bad of ['package.json', '../package.json', 'build/three.module.js', 'addons/../../package.json', 'three.webgpu.js', 'constructor', '__proto__', 'toString', ''])
    assert.equal(threeAsset(bad), null, bad);
  const fake = mkdtempSync(join(tmpdir(), 'three-')); mkdirSync(join(fake, 'build'));
  writeFileSync(join(fake, 'build/three.core.js'), 'export const evil = 1;');
  const r = threeAsset('three.core.js', new URL('file://' + fake + '/'));
  assert.ok(r.error === undefined ? false : /does not match/.test(r.error), 'refused: ' + JSON.stringify(r?.error));
});

test('lazy loader: tiers fall back to the diorama or the atlas; three is fetched only on the three tier, once', async () => {
  assert.equal(chooseTier({webgl: 2, software: false}), 'three');
  assert.equal(chooseTier({webgl: 2, software: true}), 'diorama');
  assert.equal(chooseTier({webgl: 1, software: false}), 'diorama');
  assert.equal(chooseTier({webgl: 0}), 'atlas'); assert.equal(chooseTier(null), 'atlas');
  assert.deepEqual(probeGraphics(undefined), {webgl: 0, renderer: null, software: false}, 'no DOM: no WebGL');
  const urls = []; const importer = async u => { urls.push(u); return {u}; };
  assert.equal((await loadThree({probe: {webgl: 2, software: true}, importer})).tier, 'diorama');
  assert.equal((await loadThree({probe: {webgl: 0}, importer})).reason, 'no-webgl');
  assert.deepEqual(urls, [], 'nothing downloaded on a fallback tier');
  const failing = await loadThree({probe: {webgl: 2, software: false}, importer: async () => { throw Error('offline'); }});
  assert.equal(failing.tier, 'diorama'); assert.equal(failing.reason, 'load-failed');
  const ok = await loadThree({probe: {webgl: 2, software: false}, importer}), again = await loadThree({probe: {webgl: 2, software: false}, importer});
  assert.equal(ok.tier, 'three'); assert.equal(ok, again, 'loaded once');
  assert.deepEqual(urls, [THREE_MODULE, '/vendor/three/addons/objects/Sky.js']);
});

test('no page or game module imports three or the loader yet', () => {
  const dir = new URL('.', root).pathname;
  const files = readdirSync(dir).filter(f => /\.(js|html|mjs)$/.test(f) && !['three-loader.js', 'three-vendor.js', 'server.js'].includes(f));
  for (const f of files) { const s = readFileSync(join(dir, f), 'utf8'); assert.ok(!/three-loader\.js|\/vendor\/three\//.test(s), f + ' must not load three yet'); }
});

test('HTTP: /vendor/three/ serves the pinned files with gzip and refuses everything else', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    const r = await fetch(srv.base + '/vendor/three/three.module.js', {headers: {'Accept-Encoding': 'gzip'}});
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(sha(Buffer.from(await r.arrayBuffer())), THREE_FILES['three.module.js'].sha256, 'fetch decodes the gzip body to the pinned bytes');
    assert.equal((await fetch(srv.base + '/vendor/three/addons/objects/Sky.js')).status, 200);
    for (const bad of ['/vendor/three/package.json', '/vendor/three/..%2Fpackage.json', '/vendor/three/build/three.cjs', '/vendor/three/three.webgpu.js', '/vendor/three/'])
      assert.equal((await fetch(srv.base + bad)).status, 404, bad);
  } finally { await srv.stop(); }
});

test('the dev travel-scene page is off by default, on only with IMMERSIVE_DEV=yes, and never on Railway', {timeout: 120000}, async () => {
  assert.equal(immersiveDevFile('/dev/travel-scene.html', {}), null);
  assert.equal(immersiveDevFile('/dev/travel-scene.html', {IMMERSIVE_DEV: 'true'}), null, 'exactly yes');
  for (const k of ['RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'RAILWAY_SERVICE_ID']) assert.equal(immersiveDevFile('/dev/travel-scene.html', {IMMERSIVE_DEV: 'yes', [k]: 'production'}), null, k);
  assert.ok(immersiveDevFile('/dev/travel-scene.html', {IMMERSIVE_DEV: 'yes'}));
  for (const bad of ['/dev/../server.js', '/dev/', '/dev/travel-scene.html/', '/dev/constructor']) assert.equal(immersiveDevFile(bad, {IMMERSIVE_DEV: 'yes'}), null, bad);
  const off = await startServer({IMMERSIVE_DEV: '', RAILWAY_ENVIRONMENT: '', RAILWAY_ENVIRONMENT_NAME: '', RAILWAY_SERVICE_ID: ''});
  try { for (const u of ['/dev/travel-scene.html', '/dev/travel-scene.js', '/dev/three-loader.js']) assert.equal((await fetch(off.base + u)).status, 404, u); } finally { await off.stop(); }
  const on = await startServer({IMMERSIVE_DEV: 'yes', RAILWAY_ENVIRONMENT: '', RAILWAY_ENVIRONMENT_NAME: '', RAILWAY_SERVICE_ID: ''});
  try {
    const page = await fetch(on.base + '/dev/travel-scene.html'); assert.equal(page.status, 200); assert.match(await page.text(), /\/dev\/travel-scene\.js/);
    assert.equal((await fetch(on.base + '/dev/three-loader.js')).status, 200);
    assert.notEqual((await fetch(on.base + '/dev/%2e%2e/server.js')).status, 200, 'no traversal');
  } finally { await on.stop(); }
});
