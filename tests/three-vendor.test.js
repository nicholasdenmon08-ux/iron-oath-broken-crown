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
import {chooseTier, loadThree, probeGraphics, THREE_MODULE, THREE_WEBGPU_MODULE, detectWebGPU, loadRenderer} from '../three-loader.js';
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
    if (name.startsWith('addons/')) { assert.ok(!/from\s*['"]three['"]/.test(a.body.toString()), name + ': bare specifier rewritten'); assert.match(a.body.toString(), /from '\/vendor\/three\/three\.(module|webgpu)\.js'/); }
    else assert.equal(sha(a.body), THREE_FILES[name].sha256);
  }
});

test('only listed files are served; a tampered copy is refused, not served', () => {
  for (const bad of ['package.json', '../package.json', 'build/three.module.js', 'addons/../../package.json', 'build/three.cjs', 'three.webgpu.nodes.js', 'constructor', '__proto__', 'toString', ''])
    assert.ok(threeAsset(bad) === null, bad);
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

// The one reviewed exception (ROWAN release review efc1f47): the flag-gated Nicholas-only settlement 3D entry.
const THREE_GATED_ENTRY = 'settlement-3d-entry.js';

test('no page or game module imports three or the loader, except the one allowlisted flag-gated settlement 3D entry', () => {
  const dir = new URL('.', root).pathname;
  const files = readdirSync(dir).filter(f => /\.(js|html|mjs)$/.test(f) && !['three-loader.js', 'three-vendor.js', 'server.js', THREE_GATED_ENTRY].includes(f));
  for (const f of files) { const s = readFileSync(join(dir, f), 'utf8'); assert.ok(!/three-loader\.js|\/vendor\/three\//.test(s), f + ' must not load three'); }
});

test('positive: the allowlisted entry loads only pinned /vendor/three/ files, lazily inside its mount function (never at module load)', () => {
  const s = readFileSync(new URL(THREE_GATED_ENTRY, root), 'utf8');
  const lines = s.split('\n');
  const hits = lines.filter(l => /\/vendor\/three\//.test(l));
  assert.ok(hits.length >= 1);
  for (const l of hits) {
    assert.match(l, /import\(['"]\/vendor\/three\//, 'dynamic import() only: ' + l.trim());
    const m = /\/vendor\/three\/([^'"]+)/.exec(l)[1];
    assert.ok(Object.hasOwn(THREE_FILES, m), 'only a pinned, hash-checked file: ' + m);
  }
  assert.ok(!/^\s*import\s[^(]*['"]\/vendor\/three\//m.test(s) && !/^\s*import\s[^(]*three-loader/m.test(s), 'no static import of three at module load');
});

test('negative: the only importer of the entry is the Daily-life settlement view, behind the server-computed preview3d flag, and never statically', () => {
  const dir = new URL('.', root).pathname;
  const importers = readdirSync(dir).filter(f => /\.(js|html|mjs)$/.test(f) && f !== THREE_GATED_ENTRY && readFileSync(join(dir, f), 'utf8').includes(THREE_GATED_ENTRY));
  // server.js only lists it as a servable client module; integration-ui.js is the sole importer.
  assert.deepEqual(importers.sort(), ['integration-ui.js', 'server.js']);
  const ui = readFileSync(new URL('integration-ui.js', root), 'utf8');
  assert.ok(!/^\s*import\s[^(]*settlement-3d-entry/m.test(ui), 'never a static import');
  const at = ui.indexOf("import('./settlement-3d-entry.js");
  assert.ok(at > 0);
  const guard = ui.lastIndexOf('ctx.s?.preview3d', at);
  assert.ok(guard > 0 && at - guard < 400, 'the dynamic import sits directly under the preview3d check');
  const srv = readFileSync(new URL('server.js', root), 'utf8');
  assert.match(srv, /preview3d:preview3dAllowed\(process\.env,\{accountId,actorId:id\}\)/, 'the flag is computed server-side from the allowlist');
  assert.ok(!/preview3d\s*[:=]\s*(true|1)\b/.test(srv), 'never hard-coded on');
});

test('negative: the preview gate is off by default and for every non-allowlisted caller; production without the env flag never loads 3D', async () => {
  const {preview3dAllowed: allowed, preview3dEnabled: enabled} = await import('../preview-3d-gate.js');
  assert.equal(enabled({}), false);
  assert.equal(enabled({IRON_OATH_PREVIEW_3D: '1'}), false, 'flag without an allowlist is still off');
  assert.equal(enabled({IRON_OATH_PREVIEW_3D: 'true', PREVIEW_3D_ACCOUNTS: 'a1'}), false, 'exactly 1');
  assert.equal(allowed({}, {accountId: 'a1', actorId: 'x'}), false);
  const on = {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACCOUNTS: 'a1'};
  assert.equal(allowed(on, {accountId: 'a1'}), true, 'positive: the allowlisted account');
  assert.equal(allowed(on, {accountId: 'a2', actorId: 'z'}), false, 'another account');
  assert.equal(allowed(on, {}), false, 'unauthenticated');
});

test('HTTP: with the preview flag off, the 3D preview and its assets are 404 to an unauthenticated caller and vendored three still serves only pinned files', {timeout: 120000}, async () => {
  const srv = await startServer({IRON_OATH_PREVIEW_3D: '', PREVIEW_3D_ACTORS: '', PREVIEW_3D_ACCOUNTS: ''});
  try {
    for (const u of ['/preview/delmont-3d/config', '/preview/delmont-3d/models', '/preview/delmont-3d/delmont.js', '/preview/delmont-3d/model/x'])
      assert.notEqual((await fetch(srv.base + u)).status, 200, u);
    assert.equal((await fetch(srv.base + '/vendor/three/package.json')).status, 404);
  } finally { await srv.stop(); }
});

test('HTTP: /vendor/three/ serves the pinned files with gzip and refuses everything else', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    const r = await fetch(srv.base + '/vendor/three/three.module.js', {headers: {'Accept-Encoding': 'gzip'}});
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(sha(Buffer.from(await r.arrayBuffer())), THREE_FILES['three.module.js'].sha256, 'fetch decodes the gzip body to the pinned bytes');
    assert.equal((await fetch(srv.base + '/vendor/three/addons/objects/Sky.js')).status, 200);
    for (const bad of ['/vendor/three/package.json', '/vendor/three/..%2Fpackage.json', '/vendor/three/build/three.cjs', '/vendor/three/three.webgpu.nodes.js', '/vendor/three/'])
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

test('WebGPU (Cinematic tier only): three.webgpu.js pinned and hash-checked, specifiers rewritten for SkyMesh', () => {
  for (const n of ['three.webgpu.js', 'three.tsl.js']) { const a = threeAsset(n); assert.ok(a && !a.error, n); assert.equal(sha(a.body), THREE_FILES[n].sha256); }
  const sky = threeAsset('addons/objects/SkyMesh.js').body.toString();
  assert.ok(!/from\s*['"]three(\/webgpu|\/tsl)?['"]/.test(sky), 'no bare specifiers left');
  assert.match(sky, /from '\/vendor\/three\/three\.webgpu\.js'/); assert.match(sky, /from '\/vendor\/three\/three\.tsl\.js'/);
});

test('WebGPU loads only after detection passes, only for Cinematic, and falls back to WebGL2 otherwise', async () => {
  const hw = {webgl: 2, software: false}, urls = [], importer = async u => { urls.push(u); return {u}; };
  const gpu = adapter => ({gpu: {requestAdapter: async () => adapter}});
  assert.equal((await detectWebGPU(undefined, hw)).reason, 'no-webgpu');
  assert.equal((await detectWebGPU({}, hw)).reason, 'no-webgpu');
  assert.equal((await detectWebGPU(gpu(null), hw)).reason, 'no-adapter');
  assert.equal((await detectWebGPU(gpu({isFallbackAdapter: true}), hw)).reason, 'fallback-adapter');
  assert.equal((await detectWebGPU(gpu({info: {isFallbackAdapter: true}}), hw)).reason, 'fallback-adapter');
  assert.equal((await detectWebGPU(gpu({}), {webgl: 2, software: true})).reason, 'software-gl');
  assert.equal((await detectWebGPU({gpu: {requestAdapter: async () => { throw Error('denied'); }}}, hw)).reason, 'webgpu-error');
  assert.equal((await detectWebGPU(gpu({}), hw)).webgpu, true);
  // Not Cinematic: WebGL2, and three.webgpu.js is never requested, even where WebGPU exists.
  for (const quality of ['high', 'standard', 'mobile', 'performance']) assert.equal((await loadRenderer({quality, probe: hw, nav: gpu({}), importer})).renderer, 'webgl2', quality);
  // Cinematic without WebGPU: the WebGL2 fallback, with the reason.
  for (const [nav, reason] of [[{}, 'no-webgpu'], [gpu(null), 'no-adapter'], [gpu({isFallbackAdapter: true}), 'fallback-adapter']]) {
    const r = await loadRenderer({quality: 'cinematic', probe: hw, nav, importer}); assert.equal(r.renderer, 'webgl2'); assert.equal(r.tier, 'three'); assert.equal(r.webgpuReason, reason);
  }
  assert.ok(!urls.includes(THREE_WEBGPU_MODULE), 'nothing WebGPU was downloaded on any fallback');
  // Cinematic, WebGPU detected but the module fails: WebGL2.
  const broken = await loadRenderer({quality: 'cinematic', probe: hw, nav: gpu({}), importer: async u => { if (u === THREE_WEBGPU_MODULE) throw Error('offline'); return importer(u); }});
  assert.equal(broken.renderer, 'webgl2'); assert.equal(broken.webgpuReason, 'load-failed');
  // Software GL never reaches WebGPU, whatever the quality: the diorama.
  assert.equal((await loadRenderer({quality: 'cinematic', probe: {webgl: 2, software: true}, nav: gpu({}), importer})).tier, 'diorama');
  // Cinematic with WebGPU: three.webgpu.js and the WebGPU sky.
  const seen = []; const ok = await loadRenderer({quality: 'cinematic', probe: hw, nav: gpu({}), importer: async u => { seen.push(u); return {u}; }});
  assert.equal(ok.renderer, 'webgpu'); assert.deepEqual(seen, [THREE_WEBGPU_MODULE, '/vendor/three/addons/objects/SkyMesh.js']);
});
