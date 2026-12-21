// Immersive-travel vertical slice (lane #27), DEV ONLY and PROVISIONAL. Serves the slice page (dev/slice/*) and the
// slice's acquired 3D models. Read-only: nothing here changes the world.
//
// Switch (coordinator conditions, 2026-12-21): everything here answers 404 unless ALL of these hold:
//   IRON_OATH_DEV_SLICE=1, NODE_ENV is not 'production', and #25's immersive dev switch (IMMERSIVE_DEV=yes and no
//   Railway variable). Off by default everywhere; never on Railway.
//
// Models: this is NOT an approval path. The live model3d gate (model3d-gate.js) is unchanged and still serves
// nothing that is not approved. Here a model may be 'pending' (never 'rejected') and is served only to the dev page,
// stamped PROVISIONAL, and only when every other gate holds: a CC0 / CC-BY / MIT licence that permits commercial use
// and live WebGL delivery (CC-BY with its credit line, which the page shows), provenance with an https source,
// no refused marketplace, a model3d budget tier, and on disk the exact sha256, byte length, triangle count and
// embedded-texture figures (model3d-gate verifyModelFile). The files are read from SLICE_ASSET_DIR (a configured
// absolute path, e.g. Merlin's optimized/ folder); no model binary lives in the repository, and without that
// variable no model is served.
import {readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isAbsolute, resolve, sep} from 'node:path';
import {immersiveDevEnabled} from './three-vendor.js';
import {BUDGETS, verifyModelFile, MODEL_FILE} from './model3d-gate.js';

export const SLICE_VERSION = 1;
export const PROVISIONAL = 'PROVISIONAL \u2014 not accepted (dev slice; art approval belongs to Merlin/Rowan, final acceptance to Nicholas)';
export const SLICE_LICENCES = Object.freeze({
  'CC0-1.0': {credit: false}, 'MIT': {credit: false},
  'CC-BY-3.0': {credit: true}, 'CC-BY-4.0': {credit: true},
});
// The same refusals as the live gate (model3d-gate.js keeps its own list private and unchanged; a test keeps these in step).
export const REFUSED_SOURCES = Object.freeze([
  [/turbo\s*squid/i, 'TurboSquid models are refused for live WebGL delivery'],
  [/\bfab\b|fab\.com|unreal\s*(engine\s*)?marketplace|quixel|megascans/i, 'Fab / Unreal Marketplace models are refused for live WebGL delivery'],
  [/unity\s*asset\s*store|assetstore\.unity/i, 'Unity Asset Store models are refused for live WebGL delivery'],
  [/cgtrader/i, 'CGTrader models are refused for the slice'],
  [/codema/i, 'CODEMA is refused until its licence is verified'],
  [/\b(gpl|lgpl|agpl)\b|share-?alike|\bby-sa\b/i, 'GPL and share-alike assets are refused'],
]);
const ID = /^slice:[a-z0-9-]+(:[a-z0-9._-]+)+$/, DIR = /^[a-z0-9][a-z0-9_-]*$/, HEX = /^[0-9a-f]{64}$/;

export function sliceDevEnabled(env) {
  return env?.IRON_OATH_DEV_SLICE === '1' && env.NODE_ENV !== 'production' && immersiveDevEnabled(env);
}

// Problems with one slice model record (empty when every recorded gate holds).
export function validateSliceModel(e) {
  const at = `slice model ${e?.id ?? '(no id)'}`, errs = [];
  if (!ID.test(e?.id ?? '')) errs.push(`${at}: id must look like slice:<kit>:<piece>`);
  if (!DIR.test(e?.dir ?? '')) errs.push(`${at}: dir must be one folder name under SLICE_ASSET_DIR`);
  if (!MODEL_FILE.test(e?.file ?? '') || String(e?.file).includes('..')) errs.push(`${at}: file must be a relative .glb path`);
  if (!HEX.test(e?.sha256 ?? '')) errs.push(`${at}: file needs its sha256`);
  const lic = e?.licence ?? {}, prov = e?.provenance ?? {}, rule = Object.hasOwn(SLICE_LICENCES, lic.id ?? '') ? SLICE_LICENCES[lic.id] : null;
  if (!rule) errs.push(`${at}: licence.id must be one of ${Object.keys(SLICE_LICENCES).join(', ')} (got ${lic.id ?? 'none'})`);
  if (rule?.credit && !(typeof lic.credit === 'string' && lic.credit.length > 8)) errs.push(`${at}: a CC-BY asset needs its visible credit line`);
  if (lic.commercialUse !== true) errs.push(`${at}: the licence must grant commercial use`);
  if (lic.webglDelivery !== true) errs.push(`${at}: the licence must permit live WebGL delivery`);
  if (lic.encrypted) errs.push(`${at}: CC-BY / CC0 slice assets are never encrypted (CC BY 4.0 \u00a72(a)(5)(B))`);
  const said = JSON.stringify([lic, prov]);
  for (const [re, why] of REFUSED_SOURCES) if (re.test(said)) errs.push(`${at}: ${why}`);
  if (!prov.method || !prov.source || !/^https:\/\//.test(prov.url ?? '')) errs.push(`${at}: provenance needs a method, a source and an https URL`);
  const b = BUDGETS[e?.tier];
  if (!b) errs.push(`${at}: tier must be one of ${Object.keys(BUDGETS).join(', ')}`);
  for (const [k, lim] of [['triangles', 'triangles'], ['bytes', 'bytes'], ['textureBytes', 'textureBytes'], ['maxTextureEdge', 'maxTextureEdge']]) {
    if (!(Number.isInteger(e?.[k]) && e[k] >= (k === 'triangles' || k === 'bytes' ? 1 : 0))) errs.push(`${at}: needs ${k}`);
    else if (b && e[k] > b[lim]) errs.push(`${at}: ${k} ${e[k]} is over the ${e.tier} budget of ${b[lim]}`);
  }
  const st = e?.approval?.status;
  if (!['pending', 'approved'].includes(st)) errs.push(`${at}: approval.status must be pending or approved (rejected models are never served)`);
  return errs;
}

const sha = b => createHash('sha256').update(b).digest('hex');
// Resolve a record's file under the asset root, refusing anything that escapes it.
export function sliceModelPath(root, e) {
  if (!root || !isAbsolute(root)) return null;
  const base = resolve(root), p = resolve(base, e.dir, e.file);
  return p.startsWith(base + sep) ? p : null;
}

// {models: [{id, url, tier, triangles, licence, credit, provenance, approval}], refused: [problems], root: bool}
export function sliceLibrary({manifest, root, read = p => (existsSync(p) ? readFileSync(p) : null)}) {
  const models = [], refused = [], byId = new Map();
  for (const e of Array.isArray(manifest?.models) ? manifest.models : []) {
    const errs = validateSliceModel(e); if (errs.length) { refused.push(...errs); continue; }
    if (byId.has(e.id)) { refused.push(`slice model ${e.id}: duplicate id`); continue; }
    const p = sliceModelPath(root, e); if (!p) { refused.push(`slice model ${e.id}: SLICE_ASSET_DIR is not set to an absolute path`); continue; }
    const bytes = read(p), bad = verifyModelFile(e, bytes, sha); if (bad.length) { refused.push(...bad.map(x => x.replace(/^model /, 'slice model '))); continue; }
    byId.set(e.id, {e, bytes});
    models.push({id: e.id, url: '/dev/slice/model/' + encodeURIComponent(e.id), tier: e.tier, triangles: e.triangles, bytes: e.bytes, use: e.use ?? null,
      licence: e.licence.id, credit: e.licence.credit ?? null, provenance: {source: e.provenance.source, url: e.provenance.url}, approval: e.approval.status});
  }
  return {models, refused, byId, root: !!root};
}

const FILES = Object.freeze({
  '/dev/slice/': ['dev/slice/index.html', 'text/html; charset=utf-8'], '/dev/slice/index.html': ['dev/slice/index.html', 'text/html; charset=utf-8'],
  '/dev/slice/slice.js': ['dev/slice/slice.js', 'text/javascript; charset=utf-8'], '/dev/slice/slice-core.js': ['dev/slice/slice-core.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/fallback.js': ['dev/slice/fallback.js', 'text/javascript; charset=utf-8'], '/dev/slice/slice.css': ['dev/slice/slice.css', 'text/css; charset=utf-8'],
});
const MANIFEST = new URL('./dev/slice/models.json', import.meta.url);
let cached = null;
function library(env) {
  const root = env.SLICE_ASSET_DIR ?? '', stamp = root + '|' + Math.floor(Date.now() / 10000); // re-verified at most every 10 s
  if (cached?.stamp !== stamp) cached = {stamp, lib: sliceLibrary({manifest: existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {models: []}, root})};
  return cached.lib;
}

// The route handler for server.js. Returns true when it answered.
export function sliceRoute(req, res, {env = process.env, json}) {
  const path = req.url.split('?')[0];
  if (!path.startsWith('/dev/slice/')) return false;
  if (req.method !== 'GET' || !sliceDevEnabled(env)) { json(res, 404, {error: 'Not found'}); return true; }
  const head = {'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'X-Iron-Oath-Provisional': 'dev slice; not approved'};
  if (path === '/dev/slice/models') {
    const lib = library(env);
    json(res, 200, {v: SLICE_VERSION, provisional: PROVISIONAL, assetRoot: lib.root, models: lib.models, refused: lib.refused}); return true;
  }
  if (path.startsWith('/dev/slice/model/')) {
    const id = decodeURIComponent(path.slice('/dev/slice/model/'.length)), hit = library(env).byId.get(id);
    if (!hit) { json(res, 404, {error: 'Not found'}); return true; }
    res.writeHead(200, {...head, 'Content-Type': 'model/gltf-binary', 'Content-Length': hit.bytes.length}); res.end(hit.bytes); return true;
  }
  const f = Object.hasOwn(FILES, path) ? FILES[path] : null;
  if (!f) { json(res, 404, {error: 'Not found'}); return true; }
  res.writeHead(200, {...head, 'Content-Type': f[1]}); res.end(readFileSync(new URL('./' + f[0], import.meta.url))); return true;
}
