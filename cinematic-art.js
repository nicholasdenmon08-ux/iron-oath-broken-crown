// Cinematic artwork library (server side). Loads assets/cinematic/manifest.json, verifies every servable file
// against its recorded sha256 at load AND on every read, and exposes one request handler.
//
// Endpoints (GET/HEAD only):
//   /cinematic/manifest.json       public catalogue: approved, unrestricted, non-actor art + non-actor assignments
//   /cinematic/f/<file>            hash-verified file; immutable caching (the name contains the content hash).
//                                  Actor portraits and restricted art need a short-lived capability (?cap=...)
//                                  that is only issued by the authenticated portrait endpoint.
//   /cinematic/portrait/<actorId>  authenticated: the actor's assigned portrait if the viewer may see the actor
//   /cinematic-assign.js, /cinematic-ui.js   browser modules (lazy-loading helper and the shared rules)
//
// Privacy rule: a portrait is resolved by actor id only through a visibility predicate. The default predicate
// refuses concealed/protected heirs the viewer may not see (heir-privacy.js) and minors (under 18 or with a
// provisional age) unless the viewer is that child or a parent. Refusals look exactly like "no portrait".
import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {readFileSync, existsSync, lstatSync, realpathSync} from 'node:fs';
import {join, sep} from 'node:path';
import {validateCinematicManifest, indexCinematic, portraitFor, restricted, assignedIds, emptyManifest, ASSIGNMENT_KINDS} from './cinematic-assign.js';
import {hiddenHeirs} from './heir-privacy.js';

export const sha256 = buf => createHash('sha256').update(buf).digest('hex');
const TYPES = {png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp'};
const FILE_NAME = /^(derived\/[0-9a-f]{64}-\d{2,4}\.(jpg|png|webp)|originals\/[0-9a-f]{64}\.(png|jpg|webp))$/;
const CAP_TTL = 3600;

// Sniff the real format from magic bytes; extensions are never trusted.
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Pixel dimensions from the header (PNG IHDR, JPEG SOFn, WebP VP8/VP8L/VP8X). Returns null when unreadable.
export function imageDimensions(buf) {
  const f = sniffImage(buf);
  if (f === 'png') return buf.toString('latin1', 12, 16) === 'IHDR' ? {format: f, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)} : null;
  if (f === 'webp') {
    const kind = buf.toString('latin1', 12, 16);
    if (kind === 'VP8X' && buf.length >= 30) return {format: f, width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3)};
    if (kind === 'VP8L' && buf.length >= 25) { const b = buf.readUInt32LE(21); return {format: f, width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff)}; }
    if (kind === 'VP8 ' && buf.length >= 30) return {format: f, width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff};
    return null;
  }
  if (f === 'jpeg') {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) return {format: f, height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7)};
      if (marker === 0xda || len < 2) return null;
      i += 2 + len;
    }
  }
  return null;
}

// Remove EXIF/XMP/IPTC/comment segments (APP1, APP3-APP15, COM) from a JPEG so derivatives never carry
// camera, location or authoring metadata. APP0 (JFIF) and APP2 (ICC colour profile) are kept.
export function stripJpegMetadata(buf) {
  if (sniffImage(buf) !== 'jpeg') return buf;
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda) { out.push(buf.subarray(i)); return Buffer.concat(out); }
    const len = buf.readUInt16BE(i + 2), seg = buf.subarray(i, i + 2 + len);
    const drop = marker === 0xfe || marker === 0xe1 || (marker >= 0xe3 && marker <= 0xef);
    if (!drop) out.push(seg);
    i += 2 + len;
  }
  return buf; // unexpected structure: leave untouched rather than corrupt it
}

// Default visibility predicate for portraits looked up by actor id.
export function defaultCanSee(world, viewerId) {
  const hidden = hiddenHeirs(world, viewerId);
  return actorId => {
    const a = world?.actors?.[actorId];
    if (!a) return false;
    if (actorId === viewerId) return true;
    if (hidden.has(actorId)) return false;
    if (a.age < 18 || a.provisionalAge) return (a.parentIds ?? []).includes(viewerId);
    return true;
  };
}

// Load and verify the library. Entries whose files are missing or tampered with are dropped (reported in problems).
export function loadCinematicLibrary({root, readFile = readFileSync, exists = existsSync} = {}) {
  const problems = [], files = new Map();
  const manifestPath = join(root, 'manifest.json');
  let m = emptyManifest();
  if (exists(manifestPath)) {
    try { m = JSON.parse(readFile(manifestPath, 'utf8')); } catch (e) { problems.push('cinematic manifest: ' + e.message); m = emptyManifest(); }
  }
  const errors = validateCinematicManifest(m);
  if (errors.length) { problems.push(...errors.map(e => 'cinematic manifest: ' + e)); m = emptyManifest(); }
  const portraitOwners = new Set(Object.values(m.assignments?.actors ?? {}).flatMap(assignedIds));
  const usable = [];
  for (const e of m.entries) {
    if (e.approval?.status !== 'approved') continue;
    const list = [...(e.derivatives ?? []).map(d => ({file: d.file, sha256: d.sha256})), ...(e.original ? [{file: e.original.file, sha256: e.sha256}] : [])];
    let ok = list.length > 0;
    for (const f of list) {
      const path = safePath(root, f.file);
      if (!path || !exists(path)) { problems.push(`${e.id}: ${f.file} missing`); ok = false; continue; }
      if (sha256(readFile(path)) !== f.sha256) { problems.push(`${e.id}: ${f.file} does not match its sha256`); ok = false; }
    }
    if (!ok) continue;
    const gated = restricted(e) || portraitOwners.has(e.id);
    for (const f of list) files.set(f.file, {path: safePath(root, f.file), sha256: f.sha256, gated});
    usable.push(e);
  }
  const verified = {...m, entries: usable};
  return {manifest: verified, lib: indexCinematic(verified), files, problems};
}

// Resolve a manifest file name inside root, refusing traversal and symlinks.
function safePath(root, file) {
  if (typeof file !== 'string' || !FILE_NAME.test(file)) return null;
  const path = join(root, file);
  try {
    if (lstatSync(path).isSymbolicLink()) return null;
    const real = realpathSync(path), base = realpathSync(root);
    if (!real.startsWith(base + sep)) return null;
  } catch { return path; } // missing: reported by the caller
  return path;
}

const publicEntry = (e, cap) => ({
  id: e.id, category: e.category, tags: e.tags ?? {}, width: e.dimensions.width, height: e.dimensions.height,
  placeholder: e.placeholder ?? null, alt: e.title ?? '', ...(e.approval?.scope ? {note: e.approval.scope} : {}), ...(e.focal ? {focal: {x: e.focal.x, y: e.focal.y}} : {}),
  src: fileUrl(e.derivatives?.length ? e.derivatives.at(-1).file : e.original.file, cap),
  srcset: (e.derivatives ?? []).map(d => ({width: d.width, url: fileUrl(d.file, cap)}))
});
const fileUrl = (file, cap) => '/cinematic/f/' + file + (cap ? '?cap=' + cap(file) : '');

export function createCinematicLibrary(options = {}) {
  const repoDir = options.repoDir ?? new URL('.', import.meta.url).pathname.replace(/\/$/, '');
  const root = options.root ?? process.env.CINEMATIC_ART_ROOT ?? join(repoDir, 'assets/cinematic');
  const loaded = loadCinematicLibrary({root, readFile: options.readFile, exists: options.exists});
  const key = options.capabilityKey ?? randomBytes(32); // per process, never stored or committed
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  const sign = (file, exp) => createHmac('sha256', key).update(`${file}:${exp}`).digest('hex').slice(0, 32);
  const cap = file => { const exp = now() + CAP_TTL; return `${exp}.${sign(file, exp)}`; };
  const capOk = (file, value) => {
    const m = /^(\d{1,12})\.([0-9a-f]{32})$/.exec(value ?? '');
    if (!m || Number(m[1]) < now()) return false;
    const a = Buffer.from(m[2]), b = Buffer.from(sign(file, Number(m[1])));
    return timingSafeEqual(a, b);
  };
  const publicCatalogue = () => {
    const owners = new Set(Object.values(loaded.manifest.assignments?.actors ?? {}).flatMap(assignedIds));
    const entries = loaded.manifest.entries.filter(e => !restricted(e) && !owners.has(e.id)).map(e => publicEntry(e));
    const keep = new Set(entries.map(e => e.id)), assignments = {};
    for (const kind of Object.keys(ASSIGNMENT_KINDS)) if (kind !== 'actors') assignments[kind] = Object.fromEntries(Object.entries(loaded.manifest.assignments?.[kind] ?? {}).filter(([, v]) => assignedIds(v).every(id => keep.has(id))));
    return {schema: loaded.manifest.schema, entries, assignments};
  };
  const catalogueBody = JSON.stringify(publicCatalogue()), catalogueTag = '"' + sha256(catalogueBody).slice(0, 32) + '"';

  function send(res, status, headers, body, head) { res.writeHead(status, {'X-Content-Type-Options': 'nosniff', ...headers}); res.end(head ? undefined : body); }
  const notFound = (res, head) => send(res, 404, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}, JSON.stringify({error: 'Artwork unavailable'}), head);

  // Returns true when the request was handled. Call once before authentication (catalogue, files, modules) and
  // once after it with {world, viewer} (portraits by actor id). Without a context the portrait path is left alone.
  function route(req, res, ctx = null) {
    const raw = req.url ?? '', path = raw.split('?')[0];
    if (!(path.startsWith('/cinematic/') || path === '/cinematic-ui.js' || path === '/cinematic-assign.js' || path === '/art-frame.js')) return false;
    if (path.startsWith('/cinematic/portrait/') && !ctx) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, {Allow: 'GET, HEAD', 'Content-Type': 'application/json'}, JSON.stringify({error: 'read only'})); return true; }
    const head = req.method === 'HEAD';
    if (path === '/cinematic-ui.js' || path === '/cinematic-assign.js' || path === '/art-frame.js') {
      send(res, 200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache'}, readFileSync(join(repoDir, path.slice(1))), head); return true;
    }
    if (path === '/cinematic/manifest.json') {
      if (req.headers?.['if-none-match'] === catalogueTag) { send(res, 304, {ETag: catalogueTag}, '', true); return true; }
      send(res, 200, {'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ETag: catalogueTag}, catalogueBody, head); return true;
    }
    if (path.startsWith('/cinematic/f/')) {
      let file;
      try { file = decodeURIComponent(path.slice('/cinematic/f/'.length)); } catch { notFound(res, head); return true; }
      const f = loaded.files.get(file);
      if (!f) { notFound(res, head); return true; }
      const capValue = new URLSearchParams(raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : '').get('cap');
      if (f.gated && !capOk(file, capValue)) { notFound(res, head); return true; }
      let body;
      try { body = readFileSync(f.path); } catch { notFound(res, head); return true; }
      if (sha256(body) !== f.sha256) { notFound(res, head); return true; } // changed on disk since load: never serve it
      const ext = file.split('.').pop();
      send(res, 200, {'Content-Type': TYPES[ext], 'Content-Length': body.length, ETag: '"' + f.sha256 + '"',
        'Cache-Control': f.gated ? 'private, max-age=3600' : 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'same-origin'}, body, head);
      return true;
    }
    if (path.startsWith('/cinematic/portrait/')) {
      let actorId;
      try { actorId = decodeURIComponent(path.slice('/cinematic/portrait/'.length)); } catch { notFound(res, head); return true; }
      const canSee = ctx.canSee ?? (ctx.world && ctx.viewer ? defaultCanSee(ctx.world, ctx.viewer) : null);
      const e = portraitFor(loaded.lib, actorId, {canSee, season: ctx.season});
      if (!e) { notFound(res, head); return true; }
      send(res, 200, {'Content-Type': 'application/json', 'Cache-Control': 'private, no-store'}, JSON.stringify({portrait: publicEntry(e, cap)}), head); return true;
    }
    notFound(res, head); return true;
  }

  return {route, lib: loaded.lib, manifest: loaded.manifest, problems: loaded.problems, publicCatalogue, root};
}
