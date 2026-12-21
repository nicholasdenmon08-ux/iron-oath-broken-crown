// The `model3d` asset category (immersive travel view, lane #25; owner decision 8, 2026-12-20): live 3D models
// (binary glTF, .glb) for the WebGL travel view. A model is OFF unless every gate below holds; one failed gate
// refuses it. Nothing here approves anything: approval is a record written by an authorised reviewer.
//
// Gates, all required:
// 1. Licence: an entry from LIVE_LICENCES (CC0, MIT or our own work) that explicitly permits live browser/WebGL
//    delivery (licence.webglDelivery === true) and commercial use. A model delivered live can be extracted from
//    the browser, so licences that grant only baked imagery are refused. TurboSquid, Fab (and its Unreal
//    Marketplace / Quixel / Megascans lineage) and the Unity Asset Store are refused outright, whatever the entry
//    claims; CODEMA is refused until its licence is verified (a code change, after the owner records it).
// 2. Integrity: the file's sha256, and on disk the exact byte length.
// 3. Provenance: a method, a source and a URL (or, for our own work, an author).
// 4. Performance: a tier from BUDGETS, with a triangle count and a byte size inside that tier's budget. On disk
//    the GLB is parsed: it must be a self-contained glTF 2.0 binary (no external or data URIs), use no required
//    extension outside REQUIRED_EXTENSIONS, and its triangle count must equal the recorded one.
// 5. Art approval: approval.status 'approved' by Nicholas, Rowan or Merlin, with a date. Never set by tooling.
//
// Isolation (coordination note, lane #10 shares the manifest): models live in their OWN manifest section,
// `models: [...]`, beside `entries`. asset-manifest.js is not changed and never reads that section, so the 2D
// webp/png path is untouched; a .glb placed in `entries` is still refused there by the existing 2D file rule.
export const LIVE_LICENCES = Object.freeze(['CC0-1.0', 'MIT', 'own']);
export const APPROVERS = Object.freeze(['Nicholas', 'Rowan', 'Merlin']);
// Per-tier budgets. hero, npc and mount come from the immersive travel design (LOD0 hero <=12k triangles, LOD1 NPC
// <=3k, horse <=5k). prop and foliage are PROVISIONAL (the design asks for instanced props without a number); the
// byte budgets are PROVISIONAL too, sized for the mid-phone tier (<=64 MB texture memory, KTX2 textures).
export const BUDGETS = Object.freeze({
  hero: Object.freeze({triangles: 12000, bytes: 3 * 1024 * 1024}),
  npc: Object.freeze({triangles: 3000, bytes: 1024 * 1024}),
  mount: Object.freeze({triangles: 5000, bytes: 2 * 1024 * 1024}),
  prop: Object.freeze({triangles: 1500, bytes: 256 * 1024}),
  foliage: Object.freeze({triangles: 800, bytes: 128 * 1024}),
});
export const REQUIRED_EXTENSIONS = Object.freeze(['KHR_texture_basisu', 'KHR_mesh_quantization', 'KHR_materials_unlit', 'KHR_texture_transform']);
export const MODEL_FILE = /^[a-z0-9][a-z0-9/_-]*\.glb$/;
const HEX = /^[0-9a-f]{64}$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
const REFUSED_SOURCES = [
  [/turbo\s*squid/i, 'TurboSquid models are refused for live WebGL delivery (baked stills only)'],
  [/\bfab\b|fab\.com|unreal\s*(engine\s*)?marketplace|quixel|megascans/i, 'Fab / Unreal Marketplace models are refused for live WebGL delivery (baked stills only)'],
  [/unity\s*asset\s*store|assetstore\.unity/i, 'Unity Asset Store models are refused for live WebGL delivery'],
  [/codema/i, 'CODEMA is refused until its licence is verified'],
];

const MODEL_ID = /^model:[a-z]+(:[A-Za-z0-9_.-]+)+$/;

// Problems with a model3d entry's record (empty when every recorded gate holds). The files are checked separately.
export function validateModel3d(e) {
  const at = `model ${e?.id ?? '(no id)'}`, errs = [];
  if (!MODEL_ID.test(e?.id ?? '')) errs.push(`${at}: id must be a stable key like model:figure:mannequin`);
  for (const k of ['use', 'version']) if (e?.[k] == null || e[k] === '') errs.push(`${at}: missing ${k}`);
  if (e?.category !== 'model3d') errs.push(`${at}: 3D models must use the model3d category`);
  if (e?.format !== 'glb') errs.push(`${at}: format must be glb`);
  if (!MODEL_FILE.test(e?.file ?? '') || String(e?.file).includes('..')) errs.push(`${at}: file must be a relative .glb path`);
  if (!HEX.test(e?.sha256 ?? '')) errs.push(`${at}: file needs its sha256`);
  const lic = e?.licence ?? {}, prov = e?.provenance ?? {};
  if (!LIVE_LICENCES.includes(lic.id)) errs.push(`${at}: licence.id must be one of ${LIVE_LICENCES.join(', ')} (got ${lic.id ?? 'none'})`);
  if (lic.webglDelivery !== true) errs.push(`${at}: the licence must record that it permits live browser/WebGL delivery`);
  if (lic.commercialUse !== true) errs.push(`${at}: the licence must grant commercial use`);
  const said = JSON.stringify([lic, prov]);
  for (const [re, why] of REFUSED_SOURCES) if (re.test(said)) errs.push(`${at}: ${why}`);
  if (!prov.method) errs.push(`${at}: provenance needs a method`);
  if (lic.id === 'own' ? !prov.author : !(prov.source && /^https:\/\//.test(prov.url ?? ''))) errs.push(`${at}: provenance needs ${lic.id === 'own' ? 'an author' : 'a source and an https URL'}`);
  const b = BUDGETS[e?.tier];
  if (!b) errs.push(`${at}: tier must be one of ${Object.keys(BUDGETS).join(', ')}`);
  if (!(Number.isInteger(e?.triangles) && e.triangles > 0)) errs.push(`${at}: needs its triangle count`);
  else if (b && e.triangles > b.triangles) errs.push(`${at}: ${e.triangles} triangles is over the ${e.tier} budget of ${b.triangles}`);
  if (!(Number.isInteger(e?.bytes) && e.bytes > 0)) errs.push(`${at}: needs its byte size`);
  else if (b && e.bytes > b.bytes) errs.push(`${at}: ${e.bytes} bytes is over the ${e.tier} budget of ${b.bytes}`);
  const ap = e?.approval ?? {};
  if (!['approved', 'pending', 'rejected'].includes(ap.status)) errs.push(`${at}: approval.status must be approved, pending or rejected`);
  if (ap.status === 'approved' && !(APPROVERS.includes(ap.by) && DATE.test(ap.date ?? ''))) errs.push(`${at}: approval must name Nicholas, Rowan or Merlin and a date`);
  return errs;
}

// Parse a binary glTF: {triangles} or {error}. Self-contained files only (every buffer and image in the binary chunk).
export function glbStats(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 20) return {error: 'not a GLB'};
    if (buf.readUInt32LE(0) !== 0x46546c67 || buf.readUInt32LE(4) !== 2) return {error: 'not a glTF 2.0 binary'};
    if (buf.readUInt32LE(8) !== buf.length) return {error: 'GLB length does not match the file'};
    const len = buf.readUInt32LE(12);
    if (buf.readUInt32LE(16) !== 0x4e4f534a || 20 + len > buf.length) return {error: 'GLB has no JSON chunk'};
    const g = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
    if ((g.buffers ?? []).some(b => b.uri != null) || (g.images ?? []).some(i => i.uri != null)) return {error: 'GLB references external or embedded-URI data; it must be self-contained'};
    const bad = (g.extensionsRequired ?? []).filter(x => !REQUIRED_EXTENSIONS.includes(x));
    if (bad.length) return {error: 'GLB requires unsupported extensions: ' + bad.join(', ')};
    const acc = g.accessors ?? [], count = i => Number.isInteger(acc[i]?.count) ? acc[i].count : 0;
    const meshTris = (g.meshes ?? []).map(m => (m.primitives ?? []).reduce((s, p) => {
      const n = p.indices != null ? count(p.indices) : count(p.attributes?.POSITION), mode = p.mode ?? 4;
      return s + (mode === 4 ? Math.floor(n / 3) : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
    }, 0));
    const uses = new Array(meshTris.length).fill(0);
    for (const n of g.nodes ?? []) if (Number.isInteger(n.mesh) && n.mesh < uses.length) uses[n.mesh]++;
    return {triangles: meshTris.reduce((s, t, i) => s + t * Math.max(1, uses[i]), 0)};
  } catch (e) { return {error: 'GLB unreadable: ' + e.message}; }
}

// Check a model's file on disk against its record. bytes: the file's contents. Empty list = the file passes.
export function verifyModelFile(e, bytes, hash) {
  const at = `model ${e.id}`;
  if (!bytes) return [`${at}: file ${e.file} is missing`];
  if (hash(bytes) !== e.sha256) return [`${at}: file does not match its sha256`];
  if (bytes.length !== e.bytes) return [`${at}: file is ${bytes.length} bytes, the record says ${e.bytes}`];
  const s = glbStats(bytes);
  if (s.error) return [`${at}: ${s.error}`];
  if (s.triangles !== e.triangles) return [`${at}: file has ${s.triangles} triangles, the record says ${e.triangles}`];
  return [];
}

// Problems with a manifest's `models` section (empty when valid or absent): every record, duplicate ids and files.
export function validateModels(m) {
  if (m?.models == null) return [];
  if (!Array.isArray(m.models)) return ['models must be a list'];
  const errs = [], ids = new Set(), hashes = new Map();
  for (const e of m.models) {
    errs.push(...validateModel3d(e));
    if (ids.has(e?.id)) errs.push(`model ${e?.id}: duplicate id`); ids.add(e?.id);
    if (HEX.test(e?.sha256 ?? '')) { if (hashes.has(e.sha256)) errs.push(`model ${e.id}: exact duplicate of ${hashes.get(e.sha256)}`); else hashes.set(e.sha256, e.id); }
  }
  return errs;
}

// Records that pass every recorded gate and are approved. Files must still pass verifyModelFile before use.
export const approvedModelRecords = m => (Array.isArray(m?.models) ? m.models : []).filter(e => e?.approval?.status === 'approved' && !validateModel3d(e).length);

// The live model library, from the same manifests as the 2D art library (the repository's assets/manifest.json and,
// with MERLIN_ART_ROOT, Merlin's game manifest). A refused model is reported and dropped; the rest of its section
// still loads. Only approved, verified models are listed. Nothing serves them yet (no route).
export function loadModelLibrary({repoDir, merlinRoot, readFile, exists, hash}) {
  const sources = [{root: repoDir + '/assets/art', manifest: repoDir + '/assets/manifest.json'}];
  if (merlinRoot) sources.push({root: merlinRoot + '/game', manifest: merlinRoot + '/game-manifest.json'});
  const models = {}, problems = [];
  for (const src of sources) {
    if (!exists(src.manifest)) continue;
    let m; try { m = JSON.parse(readFile(src.manifest, 'utf8')); } catch (e) { problems.push(src.manifest + ': ' + e.message); continue; }
    if (m?.models != null && !Array.isArray(m.models)) { problems.push(src.manifest + ': models must be a list'); continue; }
    for (const e of m?.models ?? []) {
      const errs = validateModel3d(e); if (errs.length) { problems.push(...errs.map(x => src.manifest + ': ' + x)); continue; }
      if (e.approval.status !== 'approved') continue;
      if (models[e.id]) { problems.push(`model ${e.id}: duplicate id`); continue; }
      const path = src.root + '/' + e.file, bad = verifyModelFile(e, exists(path) ? readFile(path) : null, hash);
      if (bad.length) { problems.push(...bad); continue; }
      models[e.id] = {file: e.file, path, tier: e.tier, triangles: e.triangles, bytes: e.bytes, sha256: e.sha256, version: e.version};
    }
  }
  return {models, problems};
}
