// Asset manifest shared with Merlin Studios (the single art-production and asset-management pipeline).
// The game never hard-codes a production asset: every rendered component has a stable key, and an
// APPROVED manifest entry with a file for that key replaces the engine-painted art at that key.
// Gameplay coordinates, collision footprints and identities come from the simulation, never from art.
import {createHash} from 'node:crypto';

export const STATUSES = ['approved', 'pending', 'rejected', 'interim'];
export const METHODS = ['human', 'ai-generated', 'cc0-pack', 'procedural'];
const KEY = /^[a-z]+(:[A-Za-z0-9_.-]+)+$/;
const FILE = /^[a-z0-9][a-z0-9/_-]*\.(png|webp)$/;
const REQUIRED = ['id', 'category', 'use', 'kingdom', 'provenance', 'licence', 'approval', 'version', 'perspective', 'format'];

// Returns a list of human-readable problems; an empty list means the manifest is valid.
export function validateManifest(m) {
  const errors = [], ids = new Set(), hashes = new Map();
  if (!m || !Array.isArray(m.entries)) return ['manifest has no entries array'];
  for (const [i, e] of m.entries.entries()) {
    const at = `entry ${i} (${e?.id ?? 'no id'})`;
    for (const k of REQUIRED) if (e?.[k] == null || e[k] === '') errors.push(`${at}: missing ${k}`);
    if (e?.id && !KEY.test(e.id)) errors.push(`${at}: id must be a stable key like building:Ashford:tavern`);
    if (ids.has(e?.id)) errors.push(`${at}: duplicate id`); ids.add(e?.id);
    if (e?.provenance && !METHODS.includes(e.provenance.method)) errors.push(`${at}: provenance.method must be one of ${METHODS.join(', ')}`);
    if (e?.provenance?.method === 'ai-generated' && !(e.provenance.generator && e.provenance.prompt)) errors.push(`${at}: AI-generated art must record generator and prompt`);
    if (e?.licence && typeof e.licence.commercialUse !== 'boolean') errors.push(`${at}: licence.commercialUse must be true or false`);
    if (e?.approval && !STATUSES.includes(e.approval.status)) errors.push(`${at}: approval.status must be one of ${STATUSES.join(', ')}`);
    if (e?.approval?.status === 'approved' && e.provenance?.method !== 'procedural' && !(e.approval.by && e.approval.date)) errors.push(`${at}: approved art must record who approved it and when`);
    if (e?.approval?.status === 'approved' && e.licence?.commercialUse !== true) errors.push(`${at}: cannot approve art without commercial-use rights`);
    if (e?.file != null) {
      if (!FILE.test(e.file) || e.file.includes('..')) errors.push(`${at}: file must be a relative .png or .webp path`);
      if (!/^[0-9a-f]{64}$/.test(e.sha256 ?? '')) errors.push(`${at}: file needs its sha256`);
      else if (hashes.has(e.sha256)) errors.push(`${at}: exact duplicate of ${hashes.get(e.sha256)}`); else hashes.set(e.sha256, e.id);
      if (!(e.dimensions?.width > 0 && e.dimensions?.height > 0)) errors.push(`${at}: file needs dimensions`);
      if (!Array.isArray(e.anchor) || e.anchor.length !== 2) errors.push(`${at}: file needs an anchor [x, y] (the footprint's north corner, in pixels)`);
    }
  }
  return errors;
}

// Only approved entries with a file may replace engine art; everything else is ignored.
export function approvedOverrides(m) {
  return Object.fromEntries((m?.entries ?? []).filter(e => e.approval?.status === 'approved' && e.file && FILE.test(e.file)).map(e => [e.id, {file: e.file, anchor: e.anchor, res: e.resolution ?? 2, sha256: e.sha256, version: e.version, footprint: e.footprintCells ?? null}]));
}

export const sha256 = buf => createHash('sha256').update(buf).digest('hex');

// Verify files on disk match the manifest (hash and presence). read(file) returns a Buffer or null.
export function verifyFiles(m, read) {
  const problems = [];
  for (const e of m.entries.filter(e => e.file)) { const b = read(e.file); if (!b) problems.push(`${e.id}: file ${e.file} is missing`); else if (sha256(b) !== e.sha256) problems.push(`${e.id}: ${e.file} does not match its sha256`); }
  return problems;
}

// Load the production art library at startup: the repository manifest plus, when MERLIN_ART_ROOT is set,
// Merlin's game manifest. Only approved entries whose files exist and match their hash are served.
export function loadArtLibrary({repoDir, merlinRoot, readFile, exists}) {
  const sources = [{root: repoDir + '/assets/art', manifest: repoDir + '/assets/manifest.json'}];
  if (merlinRoot) sources.push({root: merlinRoot + '/game', manifest: merlinRoot + '/game-manifest.json'});
  const overrides = {}, files = new Map(), problems = [];
  for (const src of sources) {
    if (!exists(src.manifest)) continue;
    let m; try { m = JSON.parse(readFile(src.manifest, 'utf8')); } catch (e) { problems.push(src.manifest + ': ' + e.message); continue; }
    const errors = validateManifest(m); if (errors.length) { problems.push(...errors.map(e => src.manifest + ': ' + e)); continue; }
    for (const [id, o] of Object.entries(approvedOverrides(m))) {
      const path = src.root + '/' + o.file;
      if (!exists(path)) { problems.push(id + ': approved file missing'); continue; }
      if (sha256(readFile(path)) !== o.sha256) { problems.push(id + ': file does not match its approved hash'); continue; }
      overrides[id] = {url: '/assets/art/' + o.file, anchor: o.anchor, res: o.res, version: o.version, footprint: o.footprint}; files.set(o.file, path);
    }
  }
  return {overrides, files, problems};
}
