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
import {validateHandoffCandidate} from './dev/slice/asset-integration.js';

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
    const errs = e?.privateOnly || e?.licence?.id === 'private-derivative'
      ? validateHandoffCandidate(e, {context: 'private-dev'})
      : validateSliceModel(e);
    if (errs.length) { refused.push(...errs); continue; }
    if (byId.has(e.id)) { refused.push(`slice model ${e.id}: duplicate id`); continue; }
    const p = sliceModelPath(root, e); if (!p) { refused.push(`slice model ${e.id}: SLICE_ASSET_DIR is not set to an absolute path`); continue; }
    const bytes = read(p), bad = verifyModelFile(e, bytes, sha); if (bad.length) { refused.push(...bad.map(x => x.replace(/^model /, 'slice model '))); continue; }
    byId.set(e.id, {e, bytes});
    models.push({id: e.id, url: '/dev/slice/model/' + encodeURIComponent(e.id), tier: e.tier, triangles: e.triangles, bytes: e.bytes, use: e.use ?? null,
      privateOnly: Boolean(e.privateOnly), licence: e.licence.id, credit: e.licence.credit ?? null, provenance: {source: e.provenance.source, url: e.provenance.url}, approval: e.approval.status});
  }
  return {models, refused, byId, root: !!root};
}

const FILES = Object.freeze({
  '/dev/slice/': ['dev/slice/index.html', 'text/html; charset=utf-8'], '/dev/slice/index.html': ['dev/slice/index.html', 'text/html; charset=utf-8'],
  '/dev/slice/slice.js': ['dev/slice/slice.js', 'text/javascript; charset=utf-8'], '/dev/slice/slice-core.js': ['dev/slice/slice-core.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/fallback.js': ['dev/slice/fallback.js', 'text/javascript; charset=utf-8'], '/dev/slice/slice.css': ['dev/slice/slice.css', 'text/css; charset=utf-8'],
  // pilot #10 (Castle Delmont map-to-ground): the castle page, behind the same switch
  '/dev/slice/castle.html': ['dev/slice/castle.html', 'text/html; charset=utf-8'], '/dev/slice/castle.js': ['dev/slice/castle.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/castle-core.js': ['dev/slice/castle-core.js', 'text/javascript; charset=utf-8'],
  // DELMONT-PLAYABLE-70: isolated playable Delmont vertical slice prototype (dev only, PROVISIONAL)
  '/dev/slice/delmont.html': ['dev/slice/delmont.html', 'text/html; charset=utf-8'], '/dev/slice/delmont.js': ['dev/slice/delmont.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/delmont-showcase.html': ['dev/slice/delmont-showcase.html', 'text/html; charset=utf-8'], '/dev/slice/delmont-showcase.js': ['dev/slice/delmont-showcase.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/delmont-core.js': ['dev/slice/delmont-core.js', 'text/javascript; charset=utf-8'], '/dev/slice/delmont.css': ['dev/slice/delmont.css', 'text/css; charset=utf-8'],
  // TACTICAL-FORMATIONS-80 / 81 / 82 / 84: private tactical 3D + audio benchmark (dev only, PROVISIONAL)
  '/dev/slice/tactical-bench.html': ['dev/slice/tactical-bench.html', 'text/html; charset=utf-8'], '/dev/slice/tactical-bench.js': ['dev/slice/tactical-bench.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/tactical-formations.js': ['dev/slice/tactical-formations.js', 'text/javascript; charset=utf-8'], '/dev/slice/tactical-combat-fx.js': ['dev/slice/tactical-combat-fx.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/tactical-crowd-bench.js': ['dev/slice/tactical-crowd-bench.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/tactical-film-grade.js': ['dev/slice/tactical-film-grade.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/character-appearance.js': ['dev/slice/character-appearance.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/asset-integration.js': ['dev/slice/asset-integration.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/scene-assembler.js': ['dev/slice/scene-assembler.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/living-scene-adapter.js': ['dev/slice/living-scene-adapter.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/personal-combat-fx.js': ['dev/slice/personal-combat-fx.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/company-combat-replay.js': ['dev/slice/company-combat-replay.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/company-skirmish.html': ['dev/slice/company-skirmish.html', 'text/html; charset=utf-8'],
  '/dev/slice/company-skirmish.js': ['dev/slice/company-skirmish.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/company-10v10.json': ['tests/fixtures/company-10v10.json', 'application/json; charset=utf-8'],
  '/dev/slice/battle-replay-player.js': ['dev/slice/battle-replay-player.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/tactical-battle.html': ['dev/slice/tactical-battle.html', 'text/html; charset=utf-8'],
  '/dev/slice/tactical-battle.js': ['dev/slice/tactical-battle.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/battle-plains.json': ['tests/fixtures/battle-plains.json', 'application/json; charset=utf-8'],
  '/dev/slice/wardrobe-3d.html': ['dev/slice/wardrobe-3d.html', 'text/html; charset=utf-8'],
  '/dev/slice/wardrobe-3d.js': ['dev/slice/wardrobe-3d.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/wardrobe-3d-catalog.js': ['dev/slice/wardrobe-3d-catalog.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/kingdom-scene-themes.js': ['dev/slice/kingdom-scene-themes.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/settlement-walk-interactions.js': ['dev/slice/settlement-walk-interactions.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/settlement-street.html': ['dev/slice/settlement-street.html', 'text/html; charset=utf-8'],
  '/dev/slice/settlement-street.js': ['dev/slice/settlement-street.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/royal-council-ui.js': ['dev/slice/royal-council-ui.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/tactical-audio.js': ['dev/slice/tactical-audio.js', 'text/javascript; charset=utf-8'],
  '/dev/slice/tactical-audio-manifest.json': ['dev/slice/tactical-audio-manifest.json', 'application/json; charset=utf-8'],
});
// ---------- pilot #10: one PROCEDURAL model of our own (licence 'own', as model3d-gate LIVE_LICENCES), dev only ----------
// The record (dev/slice/pilot10.json) binds the file to its sha256, byte length, triangle and texture figures (checked
// on every read with model3d-gate verifyModelFile) and to the canonical source fingerprint it was built from. The file
// is read from PILOT10_ASSET_DIR (an absolute path; Merlin's Inbox/pilot-10); no model binary lives in the repository.
// It is never an approval: approval.status must stay 'pending' here (the page stamps it PROVISIONAL).
const PILOT_MANIFEST = new URL('./dev/slice/pilot10.json', import.meta.url);
export function validatePilotModel(e) {
  const at = `pilot model ${e?.id ?? '(no id)'}`, errs = [];
  if (e?.id !== 'pilot10:castle-delmont') errs.push(`${at}: id must be pilot10:castle-delmont`);
  if (!MODEL_FILE.test(e?.file ?? '') || String(e?.file).includes('..')) errs.push(`${at}: file must be a relative .glb path`);
  if (!HEX.test(e?.sha256 ?? '')) errs.push(`${at}: file needs its sha256`);
  if (e?.licence?.id !== 'own' || e?.licence?.method !== 'procedural') errs.push(`${at}: only our own procedural geometry is served here (licence.id own, method procedural)`);
  if (e?.licence?.thirdPartyImages !== false) errs.push(`${at}: the GLB must carry no third-party images (the page paints it with the CC0 carriers it already serves)`);
  if (!e?.provenance?.generator || !/^[0-9a-f]{16}$/.test(e?.provenance?.sourceFingerprint ?? '')) errs.push(`${at}: provenance needs its generator and the canonical source fingerprint`);
  const b = BUDGETS[e?.tier]; if (!b || b.group !== 'building') errs.push(`${at}: tier must be a building budget`);
  for (const k of ['triangles', 'bytes', 'textureBytes', 'maxTextureEdge']) { if (!(Number.isInteger(e?.[k]) && e[k] >= (k === 'triangles' || k === 'bytes' ? 1 : 0))) errs.push(`${at}: needs ${k}`); else if (b && e[k] > b[k]) errs.push(`${at}: ${k} ${e[k]} is over the ${e.tier} budget`); }
  if (e?.approval?.status !== 'pending') errs.push(`${at}: the pilot model is served only as pending (PROVISIONAL), never as approved here`);
  return errs;
}
export function pilotModel({record, root, read = p => (existsSync(p) ? readFileSync(p) : null)}) {
  const errs = validatePilotModel(record); if (errs.length) return {errs};
  if (!root || !isAbsolute(root)) return {errs: ['pilot model: PILOT10_ASSET_DIR is not set to an absolute path']};
  const base = resolve(root), p = resolve(base, record.file); if (!p.startsWith(base + sep)) return {errs: ['pilot model: path escapes PILOT10_ASSET_DIR']};
  const bytes = read(p), bad = verifyModelFile(record, bytes, sha); return bad.length ? {errs: bad} : {bytes, errs: []};
}
const MANIFEST = new URL('./dev/slice/models.json', import.meta.url);
const HANDOFF_124_MANIFEST = new URL('./dev/slice/handoff-124.json', import.meta.url);
const HANDOFF_127_MANIFEST = new URL('./dev/slice/handoff-127.json', import.meta.url);
let cached = null;
function library(env) {
  const root = env.SLICE_ASSET_DIR ?? '', stamp = root + '|' + Math.floor(Date.now() / 10000); // re-verified at most every 10 s
  if (cached?.stamp !== stamp) {
    const base = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')).models ?? [] : [];
    const extra124 = existsSync(HANDOFF_124_MANIFEST) ? JSON.parse(readFileSync(HANDOFF_124_MANIFEST, 'utf8')).models ?? [] : [];
    const extra127 = existsSync(HANDOFF_127_MANIFEST) ? JSON.parse(readFileSync(HANDOFF_127_MANIFEST, 'utf8')).models ?? [] : [];
    cached = {stamp, lib: sliceLibrary({manifest: {models: [...base, ...extra124, ...extra127]}, root})};
  }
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
  if (path === '/dev/slice/pilot10/info' || path === '/dev/slice/pilot10/model') {
    const record = existsSync(PILOT_MANIFEST) ? JSON.parse(readFileSync(PILOT_MANIFEST, 'utf8')) : null, got = pilotModel({record, root: env.PILOT10_ASSET_DIR ?? ''});
    if (path.endsWith('/info')) { json(res, 200, {v: SLICE_VERSION, provisional: PROVISIONAL, id: record?.id ?? null, procedural: true, served: !got.errs.length, refused: got.errs, triangles: record?.triangles ?? null, bytes: record?.bytes ?? null, sourceFingerprint: record?.provenance?.sourceFingerprint ?? null, approval: record?.approval?.status ?? null}); return true; }
    if (got.errs.length) { json(res, 404, {error: 'Not found'}); return true; }
    res.writeHead(200, {...head, 'Content-Type': 'model/gltf-binary', 'Content-Length': got.bytes.length}); res.end(got.bytes); return true;
  }
  if (path.startsWith('/dev/slice/benchmark-asset/')) {
    const file = decodeURIComponent(path.slice('/dev/slice/benchmark-asset/'.length));
    const ALLOWED = new Set([
      'delmont_knight_realistic.glb', 'delmont_gatehouse.glb', 'delmont_horse_realistic.glb',
      'delmont_gothic_hall.glb', 'delmont_royal_bridge.glb',
      'fir_sapling_lod1.glb', 'shrub_01_lod1.glb', 'boulder_01_lod1.glb', 'lantern_iron_lod.glb',
      'ph_goblets_lod.glb', 'ph_candleholder_lod.glb', 'ph_metal_jug_lod.glb',
      'ph_wooden_bowl_lod.glb', 'ph_fern_lod.glb', 'ph_castle_door_lod.glb',
    ]);
    const dir = env.BENCHMARK_DELMONT_DIR ?? '';
    if (!ALLOWED.has(file) || !isAbsolute(dir)) { json(res, 404, {error: 'Not found'}); return true; }
    const target = resolve(dir, file);
    if (!target.startsWith(resolve(dir) + sep) || !existsSync(target)) { json(res, 404, {error: 'Not found'}); return true; }
    const bytes = readFileSync(target);
    res.writeHead(200, {...head, 'Content-Type': 'model/gltf-binary', 'Content-Length': bytes.length}); res.end(bytes); return true;
  }
  if (path.startsWith('/dev/slice/townsperson/')) {
    const file = decodeURIComponent(path.slice('/dev/slice/townsperson/'.length));
    const ALLOWED_TP = new Set([
      'ashford_farmer_f.glb', 'ashford_farmer_m.glb', 'dunmere_scout_m.glb', 'northreach_hunter_f.glb',
      'valewood_forester_m.glb', 'valewood_ranger_f.glb', 'westmark_labourer_m.glb', 'yamamah_weaver_f.glb',
    ]);
    const dir = env.TOWNSPEOPLE_DIR ?? '';
    if (!ALLOWED_TP.has(file) || !isAbsolute(dir)) { json(res, 404, {error: 'Not found'}); return true; }
    const target = resolve(dir, file);
    if (!target.startsWith(resolve(dir) + sep) || !existsSync(target)) { json(res, 404, {error: 'Not found'}); return true; }
    const bytes = readFileSync(target);
    res.writeHead(200, {...head, 'Content-Type': 'model/gltf-binary', 'Content-Length': bytes.length}); res.end(bytes); return true;
  }
  if (path.startsWith('/dev/slice/delmont-prop/')) {
    const file = decodeURIComponent(path.slice('/dev/slice/delmont-prop/'.length));
    const ALLOWED_PROPS = new Map([
      ['ph_WoodenChair_01_1k.glb', 'delmont52/ph_WoodenChair_01_1k.glb'],
      ['ph_WoodenTable_01_1k.glb', 'delmont52/ph_WoodenTable_01_1k.glb'],
      ['ph_WoodenTable_02_1k.glb', 'delmont52/ph_WoodenTable_02_1k.glb'],
      ['ph_painted_wooden_bench_1k.glb', 'delmont52/ph_painted_wooden_bench_1k.glb'],
      ['ph_lantern_chandelier_01_1k.glb', 'delmont52/ph_lantern_chandelier_01_1k.glb'],
      ['ph_Barrel_01_1k.glb', 'delmont52/ph_Barrel_01_1k.glb'],
      ['ph_wine_barrel_01_1k.glb', 'delmont52/ph_wine_barrel_01_1k.glb'],
      ['g6_male_villager_a.glb', 'delmont52/g6_male_villager_a.glb'],
      ['g6_male_villager_b.glb', 'delmont52/g6_male_villager_b.glb'],
      ['g6_female_villager_a.glb', 'delmont52/g6_female_villager_a.glb'],
      ['g6_female_villager_b.glb', 'delmont52/g6_female_villager_b.glb'],
      ['mk_anvil.glb', 'smithy154/mk_anvil.glb'],
      ['mk_weaponstand.glb', 'smithy154/mk_weaponstand.glb'],
      ['mk_sword_bronze.glb', 'smithy154/mk_sword_bronze.glb'],
      ['mk_axe_bronze.glb', 'smithy154/mk_axe_bronze.glb'],
      ['mk_shield_wooden.glb', 'smithy154/mk_shield_wooden.glb'],
      ['mk_workbench.glb', 'smithy154/mk_workbench.glb'],
      ['mk_bucket_metal.glb', 'smithy154/mk_bucket_metal.glb'],
      ['mk_barrel.glb', 'smithy154/mk_barrel.glb'],
      ['mk_torch_metal.glb', 'smithy154/mk_torch_metal.glb'],
      ['mk_pickaxe_bronze.glb', 'smithy154/mk_pickaxe_bronze.glb'],
      ['mk_chest_wood.glb', 'smithy154/mk_chest_wood.glb'],
      ['mk_crate_wooden.glb', 'smithy154/mk_crate_wooden.glb'],
      ['mk_workbench_drawers.glb', 'smithy154/mk_workbench_drawers.glb'],
      ['sword_g6.glb', 'slice38-g6-sword/sword_g6.glb'],
      ['kite_shield_lod1400.glb', 'slice9c-polyhaven-kite-shield/kite_shield_lod1400.glb'],
      ['castle_wall_slates_diff_1k.jpg', 'slice27d-polyhaven-castle_wall_slates/castle_wall_slates_diff_1k.jpg'],
      ['castle_wall_slates_nor_gl_1k.jpg', 'slice27d-polyhaven-castle_wall_slates/castle_wall_slates_nor_gl_1k.jpg'],
      ['castle_wall_slates_arm_1k.jpg', 'slice27d-polyhaven-castle_wall_slates/castle_wall_slates_arm_1k.jpg'],
      ['cobblestone_floor_08_diff_1k.jpg', 'polyhaven-cobblestone_floor_08/cobblestone_floor_08_diff_1k.jpg'],
      ['cobblestone_floor_08_nor_gl_1k.jpg', 'polyhaven-cobblestone_floor_08/cobblestone_floor_08_nor_gl_1k.jpg'],
      ['cobblestone_floor_08_arm_1k.jpg', 'polyhaven-cobblestone_floor_08/cobblestone_floor_08_arm_1k.jpg'],
      ['dirt_floor_diff_1k.jpg', 'polyhaven-dirt_floor/dirt_floor_diff_1k.jpg'],
      ['dirt_floor_nor_gl_1k.jpg', 'polyhaven-dirt_floor/dirt_floor_nor_gl_1k.jpg'],
      ['dirt_floor_arm_1k.jpg', 'polyhaven-dirt_floor/dirt_floor_arm_1k.jpg'],
    ]);
    const rel = ALLOWED_PROPS.get(file);
    const dir = env.DELMONT_OPT_DIR ?? '';
    if (!rel || !isAbsolute(dir)) { json(res, 404, {error: 'Not found'}); return true; }
    const target = resolve(dir, rel);
    if (!target.startsWith(resolve(dir) + sep) || !existsSync(target)) { json(res, 404, {error: 'Not found'}); return true; }
    const bytes = readFileSync(target);
    const ct = file.endsWith('.jpg') ? 'image/jpeg' : 'model/gltf-binary';
    res.writeHead(200, {...head, 'Content-Type': ct, 'Content-Length': bytes.length}); res.end(bytes); return true;
  }
  if (path.startsWith('/dev/slice/polyhaven-lod/')) {
    const file = decodeURIComponent(path.slice('/dev/slice/polyhaven-lod/'.length));
    const ALLOWED_LOD = new Set([
      'fir_sapling_lod_phone.glb',
      'fir_sapling_medium_lod_phone.glb',
      'pine_sapling_medium_lod_phone.glb',
      'pine_sapling_small_lod_phone.glb',
      'tree_small_02_lod_phone.glb',
      'island_tree_01_lod_phone.glb',
      'shrub_01_lod_phone.glb',
      'pine_roots_lod_phone.glb',
      'root_cluster_01_lod_phone.glb',
      'dead_tree_trunk_02_lod_phone.glb',
      'tree_stump_02_lod_phone.glb',
      'bark_debris_01_lod_phone.glb',
      'rock_moss_set_01_lod_phone.glb',
      'boulder_01_lod_phone.glb',
      'flower_heliophila_lod_phone.glb',
    ]);
    const dir = env.POLYHAVEN_LOD_DIR ?? '';
    if (!ALLOWED_LOD.has(file) || !isAbsolute(dir)) { json(res, 404, {error: 'Not found'}); return true; }
    const target = resolve(dir, file);
    if (!target.startsWith(resolve(dir) + sep) || !existsSync(target)) { json(res, 404, {error: 'Not found'}); return true; }
    const bytes = readFileSync(target);
    res.writeHead(200, {...head, 'Content-Type': 'model/gltf-binary', 'Content-Length': bytes.length}); res.end(bytes); return true;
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
