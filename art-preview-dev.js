// Dev-only art preview (lane #37): lets Rowan or Merlin see an UNAPPROVED derivative in the real UI (e.g. the dark
// gatehouse in the Castle Delmont arrival panel via ?artPreview=gate3-dark) before accepting or rejecting it.
// It is NOT an approval path: nothing here touches assets/cinematic/manifest.json or the public catalogue, and the
// client stamps every preview "UNAPPROVED PREVIEW".
//
// Switch: every /dev/art-preview/ path answers 404 unless IRON_OATH_DEV_ART_PREVIEW=1, NODE_ENV is not 'production',
// no Railway variable is set and ART_PREVIEW_DIR is an absolute path. Off by default everywhere; never on Railway.
// Files are served only when their bytes match the committed record's sha256 (checked on every read).
import {readFileSync, existsSync, lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isAbsolute, resolve, sep} from 'node:path';

const RECORD = new URL('./dev/art-preview/previews.json', import.meta.url);
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/, FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp)$/, DIR = /^[A-Za-z0-9][A-Za-z0-9._-]*$/, HEX = /^[0-9a-f]{64}$/;
const TYPES = {jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp'};

export function artPreviewEnabled(env) {
  return env?.IRON_OATH_DEV_ART_PREVIEW === '1' && env.NODE_ENV !== 'production' && !Object.keys(env).some(k => k.startsWith('RAILWAY_')) && isAbsolute(env.ART_PREVIEW_DIR ?? '');
}

export function validatePreview(p) {
  const errs = [], at = `preview ${p?.id ?? '(no id)'}`;
  if (!ID.test(p?.id ?? '')) errs.push(`${at}: bad id`);
  if (!DIR.test(p?.dir ?? '')) errs.push(`${at}: dir must be one folder name`);
  if (p?.status !== 'unapproved') errs.push(`${at}: previews are unapproved by definition (approved art belongs in the cinematic manifest)`);
  if (!Array.isArray(p?.files) || !p.files.length) errs.push(`${at}: needs files`);
  for (const f of p?.files ?? []) if (!FILE.test(f?.file ?? '') || !HEX.test(f?.sha256 ?? '') || !(f.width > 0)) errs.push(`${at}: bad file record ${f?.file}`);
  if (p?.focal && !(p.focal.x >= 0 && p.focal.x <= 1 && p.focal.y >= 0 && p.focal.y <= 1)) errs.push(`${at}: focal must be 0..1`);
  return errs;
}

export function loadPreviews(read = () => (existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : {previews: []})) {
  const byId = new Map(), problems = [];
  for (const p of read().previews ?? []) { const e = validatePreview(p); if (e.length) problems.push(...e); else byId.set(p.id, p); }
  return {byId, problems};
}

// The public (client) shape: an ArtFrame-ready entry, always marked preview.
export const previewEntry = p => {
  const files = [...p.files].sort((a, b) => a.width - b.width), url = f => `/dev/art-preview/f/${p.id}/${encodeURIComponent(f.file)}`;
  return {id: 'preview:' + p.id, preview: true, status: 'unapproved', kind: p.kind ?? null, placeId: p.placeId ?? null, replaces: p.replaces ?? null,
    width: p.width, height: p.height, focal: p.focal ?? null, placeholder: p.placeholder ?? null, alt: p.title ?? '', note: p.caption ?? null,
    src: url(files.at(-1)), srcset: files.map(f => ({width: f.width, url: url(f)}))};
};

const sha = b => createHash('sha256').update(b).digest('hex');
export function previewFile(root, p, file) {
  const f = p.files.find(x => x.file === file); if (!f) return null;
  const base = resolve(root), path = resolve(base, p.dir, f.file);
  if (!path.startsWith(base + sep)) return null;
  try { if (lstatSync(path).isSymbolicLink()) return null; const b = readFileSync(path); return sha(b) === f.sha256 ? {bytes: b, type: TYPES[f.file.split('.').pop()]} : null; } catch { return null; }
}

export function artPreviewRoute(req, res, {env = process.env, json, previews = loadPreviews} = {}) {
  const path = (req.url ?? '').split('?')[0];
  if (!path.startsWith('/dev/art-preview/')) return false;
  if (req.method !== 'GET' || !artPreviewEnabled(env)) { json(res, 404, {error: 'Not found'}); return true; }
  const {byId} = previews(), m = /^\/dev\/art-preview\/([a-z0-9-]+)\.json$/.exec(path), f = /^\/dev\/art-preview\/f\/([a-z0-9-]+)\/([^/]+)$/.exec(path);
  const head = {'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'X-Iron-Oath-Preview': 'unapproved; dev only'};
  if (m && byId.has(m[1])) { res.writeHead(200, {...head, 'Content-Type': 'application/json'}); res.end(JSON.stringify({preview: previewEntry(byId.get(m[1]))})); return true; }
  if (f && byId.has(f[1])) {
    let name; try { name = decodeURIComponent(f[2]); } catch { name = ''; }
    const got = previewFile(env.ART_PREVIEW_DIR, byId.get(f[1]), name);
    if (got) { res.writeHead(200, {...head, 'Content-Type': got.type, 'Content-Length': got.bytes.length}); res.end(got.bytes); return true; }
  }
  json(res, 404, {error: 'Not found'}); return true;
}
