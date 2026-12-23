// DELMONT-PREVIEW-RC-77 security, allowlist, license, tamper & isolation test suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {
  preview3dEnabled, preview3dAllowed, preview3dLibrary, preview3dRoute,
  PREVIEW_MODEL_IDS, PREVIEW_ALLOWED_LICENCES,
} from '../preview-3d-gate.js';
import {sliceDevEnabled, sliceRoute, validateSliceModel} from '../slice-dev.js';
import {objToGlb, parseMtl} from '../scripts/slice/obj2glb.mjs';
import {glbStats} from '../model3d-gate.js';

const sha = b => createHash('sha256').update(b).digest('hex');
const OBJ = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvn 0 0 1\nusemtl Stone\nf 1//1 2//1 3//1 4//1\n', MTL = 'newmtl Stone\nKd 0.5 0.4 0.3\n';

function fakeRes() {
  return {status: 0, headers: {}, body: null, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = b; }};
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

const PROD_PREVIEW_ENV = {
  NODE_ENV: 'production',
  RAILWAY_SERVICE_ID: 'iron-oath-prod',
  IRON_OATH_PREVIEW_3D: '1',
  PREVIEW_3D_ACTORS: 'delmont',
};

test('feature gate is OFF by default and requires BOTH flag and non-empty allowlist', () => {
  assert.equal(preview3dEnabled({}), false);
  assert.equal(preview3dEnabled({IRON_OATH_PREVIEW_3D: '1'}), false, 'empty allowlist stays OFF');
  assert.equal(preview3dEnabled({PREVIEW_3D_ACTORS: 'delmont'}), false, 'missing flag stays OFF');
  assert.equal(preview3dEnabled(PROD_PREVIEW_ENV), true);

  // Dev slice stays strictly OFF in production / Railway even when preview 3D is enabled!
  assert.equal(sliceDevEnabled({...PROD_PREVIEW_ENV, IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes'}), false);
  const devRes = fakeRes();
  sliceRoute({method: 'GET', url: '/dev/slice/delmont.html'}, devRes, {env: {...PROD_PREVIEW_ENV, IRON_OATH_DEV_SLICE: '1', IMMERSIVE_DEV: 'yes'}, json: jsonFn});
  assert.equal(devRes.status, 404, '/dev/slice/* remains 404 on Railway/production');
});

test('route strictly enforces authenticated Nicholas-only allowlist (unauthenticated & other players get 404)', () => {
  const urls = ['/preview/delmont-3d/config', '/preview/delmont-3d/models', '/preview/delmont-3d/', '/preview/delmont-3d/delmont.js'];

  // 1. Unauthenticated caller -> 404 on every endpoint
  for (const url of urls) {
    const res = fakeRes();
    assert.equal(preview3dRoute({method: 'GET', url}, res, {env: PROD_PREVIEW_ENV, accountId: null, actorId: null, json: jsonFn}), true);
    assert.equal(res.status, 404, `unauthenticated ${url} must 404`);
  }

  // 2. Authenticated non-allowlisted player -> 404 on every endpoint
  assert.equal(preview3dAllowed(PROD_PREVIEW_ENV, {accountId: 'acc-other', actorId: 'npc-1-2'}), false);
  for (const url of urls) {
    const res = fakeRes();
    preview3dRoute({method: 'GET', url}, res, {env: PROD_PREVIEW_ENV, accountId: 'acc-other', actorId: 'npc-1-2', json: jsonFn});
    assert.equal(res.status, 404, `non-allowlisted ${url} must 404`);
  }

  // 3. Authenticated Nicholas (delmont) -> 200 with private no-store & isolated-nonpersistent contract
  assert.equal(preview3dAllowed(PROD_PREVIEW_ENV, {accountId: 'acc-nicholas', actorId: 'delmont'}), true);
  const cfg = fakeRes();
  preview3dRoute({method: 'GET', url: '/preview/delmont-3d/config'}, cfg, {env: PROD_PREVIEW_ENV, accountId: 'acc-nicholas', actorId: 'delmont', json: jsonFn});
  assert.equal(cfg.status, 200);
  assert.equal(cfg.body.mode, 'isolated-nonpersistent');
  assert.equal(cfg.body.provisional, true);
  assert.equal(cfg.body.fallbackUrl, '/');
  assert.equal(cfg.body.expectedModels, PREVIEW_MODEL_IDS.length);

  // Static preview asset serves private no-store + noindex headers
  const page = fakeRes();
  preview3dRoute({method: 'GET', url: '/preview/delmont-3d/'}, page, {env: PROD_PREVIEW_ENV, accountId: 'acc-nicholas', actorId: 'delmont', json: jsonFn});
  assert.equal(page.status, 200);
  assert.equal(page.headers['Cache-Control'], 'private, no-store');
  assert.equal(page.headers['X-Robots-Tag'], 'noindex, nofollow');
  assert.match(String(page.headers['X-Iron-Oath-Preview']), /authenticated-only/);

  // POST rejected with 404 (GET only)
  const post = fakeRes();
  preview3dRoute({method: 'POST', url: '/preview/delmont-3d/config'}, post, {env: PROD_PREVIEW_ENV, accountId: 'acc-nicholas', actorId: 'delmont', json: jsonFn});
  assert.equal(post.status, 404);
});

test('manifest & private model loader: all 21 Delmont models are CC0-1.0, within budget, tamper-checked & root-jailed', () => {
  const manifest = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8'));
  const byId = new Map(manifest.models.map(m => [m.id, m]));
  assert.equal(PREVIEW_MODEL_IDS.length, 21);
  let totalBytes = 0;
  for (const id of PREVIEW_MODEL_IDS) {
    const rec = byId.get(id);
    assert.ok(rec, `preview model ${id} exists in models.json`);
    assert.deepEqual(validateSliceModel(rec), [], `preview model ${id} passes slice validation`);
    assert.ok(PREVIEW_ALLOWED_LICENCES.has(rec.licence.id), `preview model ${id} must be CC0-1.0 or MIT`);
    totalBytes += rec.bytes;
  }
  assert.ok(totalBytes < 10 * 1024 * 1024, `total preview payload ${(totalBytes / 1048576).toFixed(2)} MB stays under 10 MB`);

  // Tamper, licence, and missing-root enforcement on private asset dir
  const root = mkdtempSync(join(tmpdir(), 'preview-3d-'));
  const glb = objToGlb(OBJ, parseMtl(MTL)), st = glbStats(glb);
  try {
    mkdirSync(join(root, 'kit'));
    writeFileSync(join(root, 'kit/item.glb'), glb);
    const validRec = {
      id: PREVIEW_MODEL_IDS[0], dir: 'kit', file: 'item.glb', tier: 'prop',
      sha256: sha(glb), bytes: glb.length, triangles: st.triangles, textureBytes: st.textureBytes, maxTextureEdge: st.maxTextureEdge,
      licence: {id: 'CC0-1.0', name: 'CC0', commercialUse: true, webglDelivery: true},
      provenance: {method: 'test', source: 'cc0-pack', url: 'https://example.org/pack'},
      approval: {status: 'pending'},
    };
    assert.equal(preview3dLibrary({manifest: {models: [validRec]}, root}).models.length, 1);
    assert.equal(preview3dLibrary({manifest: {models: [validRec]}, root: ''}).models.length, 0, 'unset root serves nothing');
    assert.equal(preview3dLibrary({manifest: {models: [{...validRec, sha256: sha(Buffer.from('bad'))}]}, root}).models.length, 0, 'tampered sha refused');
    assert.equal(preview3dLibrary({manifest: {models: [{...validRec, licence: {...validRec.licence, id: 'CC-BY-4.0', credit: 'Author CC BY 4.0'}}]}, root}).models.length, 0, 'non-CC0/MIT refused');
    assert.equal(preview3dLibrary({manifest: {models: [{...validRec, approval: {status: 'rejected'}}]}, root}).models.length, 0, 'rejected model refused');
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
