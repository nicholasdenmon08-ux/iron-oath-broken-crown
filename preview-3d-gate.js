// DELMONT-PREVIEW-RC-77: Scoped, production-safe, authenticated Nicholas-only opt-in 3D journey preview gate.
//
// Security invariants:
// 1. OFF by default everywhere: requires IRON_OATH_PREVIEW_3D === '1' AND a non-empty allowlist
//    (PREVIEW_3D_ACTORS and/or PREVIEW_3D_ACCOUNTS).
// 2. Authenticated allowlisted caller ONLY: unauthenticated callers and non-allowlisted authenticated
//    accounts ALWAYS receive 404 (never leaking existence or assets).
// 3. Does NOT loosen /dev/slice/* (slice-dev.js) or IMMERSIVE_DEV — dev endpoints stay 404 on Railway/production.
// 4. Serves ONLY CC0-1.0 / MIT verified GLB files from private PREVIEW_3D_ASSET_DIR (e.g. mounted volume),
//    checked with exact sha256 + verifyModelFile + path-escape refusal, with private no-store headers.
// 5. Explicitly labeled PROVISIONAL & isolated-nonpersistent by default: preserves live Atlas fallback
//    and authoritative server rules with zero teleportation and zero duplicate rewards.
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isAbsolute, resolve, sep} from 'node:path';
import {validateSliceModel, sliceModelPath} from './slice-dev.js';
import {verifyModelFile} from './model3d-gate.js';
import {MODELS} from './dev/slice/delmont-core.js';
import {PRIVATE_ONLY_CANDIDATES} from './dev/slice/asset-integration.js';

export const PREVIEW_3D_VERSION = 1;
export const PREVIEW_3D_PROVISIONAL_BANNER =
  'PROVISIONAL OPT-IN 3D PREVIEW — Nicholas-only private evaluation; nonpersistent local 3D movement (live Atlas & world unchanged).';
export const PREVIEW_ALLOWED_LICENCES = Object.freeze(new Set(['CC0-1.0', 'MIT']));
export const PREVIEW_MODEL_IDS = Object.freeze([...new Set([...Object.values(MODELS), 'slice:g6-walk:g6_male_loadout'])]);

const parseList = v => new Set(String(v ?? '').split(',').map(s => s.trim()).filter(Boolean));
const sha = b => createHash('sha256').update(b).digest('hex');

export function preview3dEnabled(env) {
  if (env?.IRON_OATH_PREVIEW_3D !== '1') return false;
  const actors = parseList(env?.PREVIEW_3D_ACTORS);
  const accounts = parseList(env?.PREVIEW_3D_ACCOUNTS);
  return actors.size > 0 || accounts.size > 0;
}

export function preview3dAllowed(env, {accountId = null, actorId = null} = {}) {
  if (!preview3dEnabled(env)) return false;
  if (!accountId && !actorId) return false;
  const actors = parseList(env?.PREVIEW_3D_ACTORS);
  const accounts = parseList(env?.PREVIEW_3D_ACCOUNTS);
  if (actorId && actors.has(String(actorId))) return true;
  if (accountId && accounts.has(String(accountId))) return true;
  return false;
}

export function preview3dLibrary({manifest, root, read = p => (existsSync(p) ? readFileSync(p) : null)}) {
  const allowedIds = new Set(PREVIEW_MODEL_IDS);
  const models = [], refused = [], byId = new Map();
  for (const e of Array.isArray(manifest?.models) ? manifest.models : []) {
    if (!allowedIds.has(e?.id)) continue;
    if (e?.privateOnly || PRIVATE_ONLY_CANDIDATES.has(e?.id)) {
      refused.push(`preview model ${e?.id}: private-only derivative refused outside private dev slice`);
      continue;
    }
    const errs = validateSliceModel(e);
    if (!PREVIEW_ALLOWED_LICENCES.has(e?.licence?.id)) errs.push(`preview model ${e?.id}: only CC0-1.0 or MIT permitted in private preview`);
    if (errs.length) { refused.push(...errs); continue; }
    if (byId.has(e.id)) continue;
    const p = sliceModelPath(root, e);
    if (!p) { refused.push(`preview model ${e.id}: PREVIEW_3D_ASSET_DIR must be an absolute path`); continue; }
    const bytes = read(p);
    const bad = verifyModelFile(e, bytes, sha);
    if (bad.length) { refused.push(...bad); continue; }
    byId.set(e.id, {e, bytes});
    models.push({
      id: e.id, url: '/preview/delmont-3d/model/' + encodeURIComponent(e.id),
      tier: e.tier, triangles: e.triangles, bytes: e.bytes,
      licence: e.licence.id, sha256: e.sha256, approval: e.approval.status,
    });
  }
  return {models, refused, byId, root: !!(root && isAbsolute(root))};
}

const PREVIEW_FILES = Object.freeze({
  '/preview/delmont-3d/': ['dev/slice/delmont.html', 'text/html; charset=utf-8'],
  '/preview/delmont-3d/index.html': ['dev/slice/delmont.html', 'text/html; charset=utf-8'],
  '/preview/delmont-3d/delmont.js': ['dev/slice/delmont.js', 'text/javascript; charset=utf-8'],
  '/preview/delmont-3d/delmont-core.js': ['dev/slice/delmont-core.js', 'text/javascript; charset=utf-8'],
  '/preview/delmont-3d/delmont.css': ['dev/slice/delmont.css', 'text/css; charset=utf-8'],
  '/preview/delmont-3d/character-appearance.js': ['dev/slice/character-appearance.js', 'text/javascript; charset=utf-8'],
  '/preview/delmont-3d/living-scene-adapter.js': ['dev/slice/living-scene-adapter.js', 'text/javascript; charset=utf-8'],
  '/preview/delmont-3d/asset-integration.js': ['dev/slice/asset-integration.js', 'text/javascript; charset=utf-8'],
  '/preview/delmont-3d/scene-assembler.js': ['dev/slice/scene-assembler.js', 'text/javascript; charset=utf-8'],
  '/preview/delmont-3d/showcase.html': ['dev/slice/delmont-showcase.html', 'text/html; charset=utf-8'],
  '/preview/delmont-3d/delmont-showcase.js': ['dev/slice/delmont-showcase.js', 'text/javascript; charset=utf-8'],
});

// ROUND 155: the Castle Delmont showcase (knight, horse, castle, smithy, river). Every file it needs is listed with its sha256 in
// dev/slice/release-assets.json and lives on the private volume under <PREVIEW_3D_ASSET_DIR>/showcase/<group>/<file>. Nothing is served
// that is not in the manifest, and a file whose size or hash differs from the manifest is refused (404), never served.
const RELEASE_URL = new URL('./dev/slice/release-assets.json', import.meta.url);
const releaseCache = new Map();
// PREVIEW_3D_RELEASE_MANIFEST (absolute path) lets an alternate volume or a test supply its own manifest; the default is the committed one.
export function releaseManifest(env = {}) {
  const alt = env?.PREVIEW_3D_RELEASE_MANIFEST, key = alt && isAbsolute(alt) ? alt : 'default';
  if (!releaseCache.has(key)) {
    const file = key === 'default' ? RELEASE_URL : key;
    releaseCache.set(key, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {files: {}, g6: []});
  }
  return releaseCache.get(key);
}
const hashOk = new Map();   // path -> "mtimeMs:size" already verified against the manifest hash
export function showcaseAsset(env, key, {manifest = releaseManifest(env)} = {}) {
  const entry = Object.hasOwn(manifest.files ?? {}, key) ? manifest.files[key] : null;
  const root = env?.PREVIEW_3D_ASSET_DIR ?? '';
  if (!entry || !root || !isAbsolute(root)) return null;
  const base = resolve(root, 'showcase'), p = resolve(base, key);
  if (!p.startsWith(base + sep) || !existsSync(p)) return null;
  const st = statSync(p); if (st.size !== entry.bytes) return null;
  const bytes = readFileSync(p), stamp = st.mtimeMs + ':' + st.size;
  if (hashOk.get(p) !== stamp) { if (sha(bytes) !== entry.sha256) return null; hashOk.set(p, stamp); }
  return {bytes, entry};
}
const ASSET_TYPES = {'.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png'};
const MANIFEST_URL = new URL('./dev/slice/models.json', import.meta.url);
let cached = null;
function loadLibrary(env) {
  const root = env.PREVIEW_3D_ASSET_DIR ?? '';
  const stamp = root + '|' + Math.floor(Date.now() / 10000);
  if (cached?.stamp !== stamp) {
    const manifest = existsSync(MANIFEST_URL) ? JSON.parse(readFileSync(MANIFEST_URL, 'utf8')) : {models: []};
    cached = {stamp, lib: preview3dLibrary({manifest, root})};
  }
  return cached.lib;
}

// Authenticated route handler for /preview/delmont-3d/*. MUST be invoked ONLY after session auth
// resolves {accountId, actorId}. Returns true when it handled the request.
// standing: is this character at the castle now? An allowed player who is elsewhere is told so and gets no scene.
// ROUND 158: every 3D file is content-addressed by its verified sha256, so the browser may keep it (still private: authenticated,
// never shared caches) and revalidate with the hash; an unchanged file costs a 304 instead of re-sending megabytes.
function sendVerified(req, res, head, sha256, type, bytes) {
  const etag = '"' + sha256 + '"';
  const h = {...head, 'Cache-Control': 'private, max-age=31536000, immutable', 'ETag': etag};
  if (String(req.headers?.['if-none-match'] ?? '').split(',').some(t => t.trim().replace(/^W\//, '') === etag)) { res.writeHead(304, h); res.end(); return; }
  res.writeHead(200, {...h, 'Content-Type': type, 'Content-Length': bytes.length});
  res.end(bytes);
}

export function preview3dRoute(req, res, {env = process.env, accountId = null, actorId = null, standing = () => true, json}) {
  const path = req.url.split('?')[0];
  if (!path.startsWith('/preview/delmont-3d/')) return false;
  if (req.method !== 'GET' || !preview3dAllowed(env, {accountId, actorId})) {
    json(res, 404, {error: 'Not found'});
    return true;
  }
  if (!standing()) { json(res, 409, {error: 'You are not at Castle Delmont. Travel there to explore it.'}); return true; }
  const head = {
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Iron-Oath-Preview': 'authenticated-only; provisional; nonpersistent',
  };
  if (path === '/preview/delmont-3d/config') {
    const lib = loadLibrary(env);
    json(res, 200, {
      v: PREVIEW_3D_VERSION,
      enabled: true,
      // the detailed Castle Delmont showcase is offered only when its verified files are installed under <asset dir>/showcase
      showcase: !!env.PREVIEW_3D_ASSET_DIR && existsSync(env.PREVIEW_3D_ASSET_DIR + '/showcase'),
      mode: 'isolated-nonpersistent',
      provisional: true,
      banner: PREVIEW_3D_PROVISIONAL_BANNER,
      fallbackUrl: '/',
      assetRootConfigured: lib.root,
      availableModels: lib.models.length,
      expectedModels: PREVIEW_MODEL_IDS.length,
      refused: lib.refused,
    });
    return true;
  }
  if (path === '/preview/delmont-3d/showcase-models') {
    const mf = releaseManifest(env);
    json(res, 200, {v: PREVIEW_3D_VERSION, provisional: true, models: (mf.g6 ?? []).filter(g => Object.hasOwn(mf.files, g.key)).map(g => ({id: g.id, url: '/preview/delmont-3d/asset/' + g.key}))});
    return true;
  }
  if (path.startsWith('/preview/delmont-3d/asset/')) {
    let key = ''; try { key = decodeURIComponent(path.slice('/preview/delmont-3d/asset/'.length)); } catch { /* malformed */ }
    const hit = key && !key.includes('..') ? showcaseAsset(env, key) : null;
    if (!hit) { json(res, 404, {error: 'Not found'}); return true; }
    const ext = key.slice(key.lastIndexOf('.'));
    sendVerified(req, res, head, hit.entry.sha256, ASSET_TYPES[ext] ?? 'application/octet-stream', hit.bytes);
    return true;
  }
  if (path === '/preview/delmont-3d/models') {
    const lib = loadLibrary(env);
    json(res, 200, {
      v: PREVIEW_3D_VERSION,
      provisional: true,
      banner: PREVIEW_3D_PROVISIONAL_BANNER,
      assetRoot: lib.root,
      models: lib.models,
      refused: lib.refused,
    });
    return true;
  }
  if (path.startsWith('/preview/delmont-3d/model/')) {
    const id = decodeURIComponent(path.slice('/preview/delmont-3d/model/'.length));
    const hit = loadLibrary(env).byId.get(id);
    if (!hit) { json(res, 404, {error: 'Not found'}); return true; }
    sendVerified(req, res, head, hit.e.sha256, 'model/gltf-binary', hit.bytes);
    return true;
  }
  const f = Object.hasOwn(PREVIEW_FILES, path) ? PREVIEW_FILES[path] : null;
  if (!f) { json(res, 404, {error: 'Not found'}); return true; }
  res.writeHead(200, {...head, 'Content-Type': f[1]});
  res.end(readFileSync(new URL('./' + f[0], import.meta.url)));
  return true;
}
