// ROUND 155: the Castle Delmont showcase delivery path. Only an allowlisted, signed-in player can fetch the page or any asset; every asset
// must be in the manifest and match its sha256; nothing outside the volume's showcase directory is reachable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {showcaseAsset, releaseManifest} from '../preview-3d-gate.js';
import {buildShowcaseDocument, mountShowcase3d} from '../showcase-3d-entry.js';
import {startServer} from './support/isolated-server.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const root = new URL('../', import.meta.url);

function volume() {
  const dir = mkdtempSync(join(tmpdir(), 'showcase-vol-'));
  const good = Buffer.from('glTF-pretend-bytes-0123456789'), other = Buffer.from('another-file-body');
  mkdirSync(join(dir, 'showcase/bench'), {recursive: true}); mkdirSync(join(dir, 'showcase/g6'), {recursive: true});
  writeFileSync(join(dir, 'showcase/bench/ok.glb'), good); writeFileSync(join(dir, 'showcase/bench/tampered.glb'), Buffer.from('EVIL-bytes-same-len-as-gd!!!'.slice(0, other.length)));
  writeFileSync(join(dir, 'showcase/g6/npc.glb'), other); writeFileSync(join(dir, 'secret.txt'), 'outside the showcase dir');
  const manifest = {version: 1, g6: [{id: 'slice:g6-walk:npc', key: 'g6/npc.glb'}], files: {
    'bench/ok.glb': {bytes: good.length, sha256: sha(good), licence: 'CC0-1.0', approval: 'test'},
    'bench/tampered.glb': {bytes: other.length, sha256: sha(Buffer.from('the-original-bytes!')), licence: 'CC0-1.0', approval: 'test'},
    'bench/missing.glb': {bytes: 5, sha256: sha(Buffer.from('xxxxx')), licence: 'CC0-1.0', approval: 'test'},
    'g6/npc.glb': {bytes: other.length, sha256: sha(other), licence: 'CC0-1.0', approval: 'test'},
  }};
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  return {dir, manifest, good};
}

test('showcaseAsset serves only manifest files whose size and sha256 match, and nothing outside <volume>/showcase', () => {
  const v = volume(), env = {PREVIEW_3D_ASSET_DIR: v.dir};
  assert.deepEqual(showcaseAsset(env, 'bench/ok.glb', {manifest: v.manifest}).bytes, v.good);
  assert.equal(showcaseAsset(env, 'bench/tampered.glb', {manifest: v.manifest}), null, 'hash mismatch refused');
  assert.equal(showcaseAsset(env, 'bench/missing.glb', {manifest: v.manifest}), null, 'listed but absent');
  for (const bad of ['../secret.txt', 'bench/../../secret.txt', '/etc/passwd', 'bench/unlisted.glb', '', 'constructor', '__proto__', 'bench/ok.glb/'])
    assert.equal(showcaseAsset(env, bad, {manifest: v.manifest}), null, bad);
  assert.equal(showcaseAsset({}, 'bench/ok.glb', {manifest: v.manifest}), null, 'no volume configured');
  assert.equal(showcaseAsset({PREVIEW_3D_ASSET_DIR: 'relative/path'}, 'bench/ok.glb', {manifest: v.manifest}), null, 'volume must be absolute');
});

test('the committed release manifest lists every file the showcase requests, with hash, licence and approval record, and no quarantined source', () => {
  const mf = releaseManifest(), js = readFileSync(new URL('dev/slice/delmont-showcase.js', root), 'utf8');
  assert.ok(Object.keys(mf.files).length >= 40);
  for (const [key, r] of Object.entries(mf.files)) {
    assert.match(r.sha256, /^[0-9a-f]{64}$/, key); assert.ok(r.bytes > 0, key);
    assert.ok(r.licence && r.approval, key + ' needs a licence and an approval record');
    assert.ok(!/quarantine/i.test(JSON.stringify(r)), key);
  }
  for (const m of js.matchAll(/(?:BENCH_BASE|LOD_BASE|PROP_BASE) \+ '([^']+)'/g)) {
    if (m[1] === 'mk_') continue;
    const group = js.slice(Math.max(0, m.index - 0), m.index + m[0].length).startsWith('BENCH') ? 'bench' : js.slice(m.index, m.index + 8).startsWith('LOD') ? 'lod' : 'prop';
    assert.ok(mf.files[`${group}/${m[1]}`], 'manifest is missing ' + group + '/' + m[1]);
  }
  for (const m of js.matchAll(/loadSliceModel\('([^']+)'\)/g)) assert.ok(mf.g6.some(g => g.id === m[1] && mf.files[g.key]), 'manifest is missing G6 model ' + m[1]);
  assert.ok(mf.files['pilot10/castle-delmont-pilot10.glb']);
  // the Hyper3D-derived pieces carry their provenance note rather than a blanket CC0 claim
  for (const k of ['bench/delmont_knight_realistic.glb', 'bench/delmont_horse_realistic.glb']) assert.match(mf.files[k].licence, /Hyper3D/);
});

test('buildShowcaseDocument rewrites the two relative imports to blob URLs, marks preview mode, and fails loudly if the page changed', () => {
  const html = '<html><body><script type="module" src="./delmont-showcase.js"></script></body></html>';
  const js = "import {a} from './living-scene-adapter.js';\nimport {b} from './character-appearance.js';\nexport const x = 1;";
  let n = 0; const made = [];
  const out = buildShowcaseDocument({html, js, adapter: 'A', appearance: 'B', makeUrl: t => { made.push(t); return 'blob:test/' + (++n); }});
  assert.equal(out.urls.length, 3);
  assert.match(made[2], /from "blob:test\/1"/); assert.match(made[2], /from "blob:test\/2"/); assert.ok(!made[2].includes("'./"));
  assert.match(out.doc, /__IRON_OATH_SHOWCASE_PREVIEW = true/); assert.match(out.doc, /src="blob:test\/3"/);
  const dyn = buildShowcaseDocument({html, js: js + "\nconst m = await import('/some/root/path.js'); const n = await import(\"/other.js\");", adapter: 'A', appearance: 'B', makeUrl: t => t, origin: 'https://game.example'});
  assert.match(dyn.urls[2], /import\("https:\/\/game\.example"\s*\+\s*'\/some\/root\/path\.js'\)/); assert.match(dyn.urls[2], /import\("https:\/\/game\.example"\s*\+\s*"\/other\.js"\)/);
  assert.throws(() => buildShowcaseDocument({html, js: 'export const y = 2;', adapter: '', appearance: '', makeUrl: () => 'u'}), /import not found/);
  assert.throws(() => buildShowcaseDocument({html: '<html></html>', js, adapter: '', appearance: '', makeUrl: () => 'u'}), /script tag/);
});

test('mountShowcase3d sends the Bearer header on every request, stops if the preview is not enabled, and builds an iframe on success', async () => {
  const calls = [];
  const page = '<script type="module" src="./delmont-showcase.js"></script>', js = "import 'x' from './living-scene-adapter.js'; import './character-appearance.js'".replace("import 'x' from", 'import {a} from').replace("import './character", "import {b} from './character");
  const mkFetch = ok => async (url, opts) => { calls.push([url, opts?.headers?.Authorization]); const body = url.endsWith('showcase.html') ? page : (url.endsWith('delmont-showcase.js') ? js : 'x'); return {ok: url.endsWith('/config') ? ok : true, status: ok ? 200 : 404, text: async () => body}; };
  await assert.rejects(() => mountShowcase3d({replaceChildren() {}}, {token: 't0k', fetchImpl: mkFetch(false), doc: {}}), /not enabled/);
  assert.equal(calls.length, 1, 'nothing but the config probe was fetched');
  const el = () => ({children: [], className: '', style: {}, append(...c) { this.children.push(...c); }, remove() {}, set textContent(v) { this._t = v; }});
  const doc = {createElement: () => el()}; let staged = null;
  const handle = await mountShowcase3d({replaceChildren: n => { staged = n; }}, {token: 't0k', fetchImpl: mkFetch(true), doc, makeBlobUrl: () => 'blob:x'});
  assert.ok(staged && handle.frame.srcdoc.includes('__IRON_OATH_SHOWCASE_PREVIEW'));
  assert.ok(calls.every(([, auth]) => auth === 'Bearer t0k'), 'every request authenticated');
});

test('HTTP: showcase page, models list and assets are 404 unless the flag is on AND the caller is allowlisted; tampered, unlisted and traversal paths are 404 even for the allowlisted player', {timeout: 240000}, async () => {
  const v = volume();
  const off = await startServer({IRON_OATH_PREVIEW_3D: '', PREVIEW_3D_ACTORS: '', PREVIEW_3D_ACCOUNTS: ''});
  let token, actorId;
  try {
    token = await off.join('Showcase Tester'); actorId = (await off.call('/state', {token})).data.actor.id;
    for (const p of ['showcase.html', 'delmont-showcase.js', 'showcase-models', 'asset/bench/ok.glb']) assert.equal((await off.call('/preview/delmont-3d/' + p, {token})).status, 404, 'off: ' + p);
  } finally { await off.stop({keep: true}); }
  // a4dc152: the gate also requires the player to stand at Castle Delmont (409 otherwise), so place the tester there.
  { const f = join(off.dir, 'world.json'), w = JSON.parse(readFileSync(f, 'utf8')); w.actors[actorId].regionId = 'region-5';
    ((w.exploration ??= {}).locations ??= {})[actorId] = 'region-5-p0-c0-f0-fort'; delete w.travel?.[actorId]; delete w.exploration.journeys?.[actorId]; writeFileSync(f, JSON.stringify(w)); }
  const env = {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: actorId, PREVIEW_3D_ASSET_DIR: v.dir, PREVIEW_3D_RELEASE_MANIFEST: join(v.dir, 'manifest.json')};
  const on = await startServer(env, {dir: off.dir});
  try {
    const get = (p, tk = token) => on.call('/preview/delmont-3d/' + p, {token: tk});
    assert.equal((await get('config')).data.showcase, true, 'config says the showcase files are installed');
    assert.equal((await get('showcase.html')).status, 200);
    assert.equal((await get('delmont-showcase.js')).status, 200);
    const models = await get('showcase-models'); assert.equal(models.status, 200);
    assert.deepEqual(models.data.models.map(m => m.id), ['slice:g6-walk:npc']);
    const a = await fetch(on.base + '/preview/delmont-3d/asset/bench/ok.glb', {headers: {Authorization: 'Bearer ' + token}});
    assert.equal(a.status, 200); assert.equal(a.headers.get('content-type'), 'model/gltf-binary'); assert.equal(a.headers.get('etag'), '"' + sha(v.good) + '"');
    assert.deepEqual(Buffer.from(await a.arrayBuffer()), v.good);
    // round 158: content-addressed, kept privately by the browser, revalidated by hash with a body-less 304
    assert.equal(a.headers.get('cache-control'), 'private, max-age=31536000, immutable');
    const again = await fetch(on.base + '/preview/delmont-3d/asset/bench/ok.glb', {headers: {Authorization: 'Bearer ' + token, 'If-None-Match': a.headers.get('etag')}});
    assert.equal(again.status, 304); assert.equal((await again.arrayBuffer()).byteLength, 0);
    const stranger = await fetch(on.base + '/preview/delmont-3d/asset/bench/ok.glb', {headers: {'If-None-Match': a.headers.get('etag')}});
    assert.notEqual(stranger.status, 304, 'a hash alone never bypasses sign-in'); assert.notEqual(stranger.status, 200);
    for (const bad of ['asset/bench/tampered.glb', 'asset/bench/missing.glb', 'asset/bench/unlisted.glb', 'asset/..%2Fsecret.txt', 'asset/bench%2F..%2F..%2Fsecret.txt', 'asset/'])
      assert.equal((await get(bad)).status, 404, bad);
    const other = await on.join('Other Showcase Tester');
    for (const p of ['showcase.html', 'showcase-models', 'asset/bench/ok.glb']) assert.equal((await get(p, other)).status, 404, 'other player: ' + p);
    assert.notEqual((await on.call('/preview/delmont-3d/asset/bench/ok.glb')).status, 200, 'unauthenticated');
  } finally { await on.stop(); }
});
