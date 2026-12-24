// The layered 2D figure: a clothed body and one sheet for each wearable piece (scripts/character-bake). Served only to signed-in players,
// from CHARACTER_ART_DIR/<body>/, and only when a file matches: the body's list against the hash pinned here, each picture against that list.
//   GET /character/base/status.json | /character/base/<man|woman>/base-character.json | /character/base/<man|woman>/<picture>.webp
// Unset folder, a missing file or a mismatch = not served, and the wardrobe shows the crest as before. IRON_OATH_CHARACTER_ART=0 turns it off.
import {existsSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isAbsolute, join} from 'node:path';
import {CHARACTER_ART_PINS} from './gameplay-core/asset-records.js';
const sha = b => createHash('sha256').update(b).digest('hex'), cache = new Map();
const read0 = p => existsSync(p) ? readFileSync(p) : null;
const dirOf = env => env?.IRON_OATH_CHARACTER_ART === '0' || !env?.CHARACTER_ART_DIR || !isAbsolute(env.CHARACTER_ART_DIR) ? null : env.CHARACTER_ART_DIR;
export function characterArt(body, name, {env = process.env, pins = CHARACTER_ART_PINS, read = read0} = {}) {
  const dir = dirOf(env), pin = Object.hasOwn(pins, body) ? pins[body] : null; if (!dir || !pin || !/^[a-z0-9-]+\.(webp|json)$/.test(name)) return null;
  const key = [dir, body, name, pin].join('|'); if (cache.has(key)) return cache.get(key);
  const bytes = read(join(dir, body, name)); if (!bytes) return null;
  if (name === 'base-character.json') { if (sha(bytes) !== pin) return null; }
  else { const list = characterArt(body, 'base-character.json', {env, pins, read}); if (!list) return null; const m = JSON.parse(list.bytes), rec = m.files[name] ?? Object.values(m.layers).find(l => l.file === name); if (!rec || rec.bytes !== bytes.length || rec.sha256 !== sha(bytes)) return null; }
  const v = {bytes, type: name.endsWith('.webp') ? 'image/webp' : 'application/json'}; cache.set(key, v); return v;
}
export const characterBodies = (o = {}) => Object.keys(o.pins ?? CHARACTER_ART_PINS).filter(b => characterArt(b, 'base.webp', o));
// Call only once the caller's session is known. True when the request was answered.
export function characterArtRoute(req, res, {json, ...o}) {
  const path = (req.url ?? '').split('?')[0]; if (!path.startsWith('/character/base/')) return false;
  if (req.method !== 'GET') { json(res, 405, {error: 'Method not allowed'}); return true; }
  if (path === '/character/base/status.json') { const bodies = characterBodies(o); json(res, 200, {enabled: bodies.length > 0, bodies}); return true; }
  const m = /^\/character\/base\/([a-z]+)\/([a-z0-9-]+\.(?:webp|json))$/.exec(path), a = m && characterArt(m[1], m[2], o); if (!a) { json(res, 404, {error: 'Not found'}); return true; }
  res.writeHead(200, {'Content-Type': a.type, 'Content-Length': a.bytes.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff'}); res.end(a.bytes); return true;
}
