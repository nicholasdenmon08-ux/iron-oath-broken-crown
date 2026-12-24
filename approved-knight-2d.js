// Lane #46 (ported minimally for rc-58 from d197e13): the approved knight as 2D sprite sheets for the existing 2D figure
// renderers. The appearance is the executive-approved Hyper3D knight (reported by the coordinator, 2026-12-21); export
// rights owner-confirmed (mailbox 7923252755). Offline bake: lane #46 scripts/knight-sprites/bake.mjs (not ported).
// rc-58: the flag is DEFAULT ON (live has no IRON_OATH_* env and nobody can change it) with an explicit kill switch:
//   IRON_OATH_APPROVED_KNIGHT_2D=0   -> every /knight/2d/* answer is 404 and the client draws the fallback (rollback).
// The sprite bytes are NOT in git (the repo is public). They are served from APPROVED_KNIGHT_2D_DIR (absolute) or, when
// that is unset, from <repo>/assets/knight-2d/ (absent unless the owner decides to ship the bytes). A file missing or not
// matching its pinned record (gameplay-core/asset-records.js) is never served; the client then draws Gravity's
// portrait/crest fallback (paperdoll.js), never a placeholder knight and never a stick figure. Heraldry is NOT in the sheets.
//   GET /knight/2d/status.json | /knight/2d/knight-sprites.json | /knight/2d/<layer>.png
//   GET /gameplay-core/knight-core.js (the arms painter imported by knight-2d.js; served only while the flag is on)
// Serving sword.png/shield.png is NOT drawing them: paperdoll.js keeps the test-only props off (allowTestOnlyProps=false).
import {existsSync, readFileSync} from 'node:fs';
import {isAbsolute, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {KNIGHT2D_RECORD} from './gameplay-core/asset-records.js';

export const KNIGHT2D_KILL = ['0', 'off', 'false', 'no'];
const flagOn = v => !KNIGHT2D_KILL.includes(String(v ?? '').trim().toLowerCase());
// Lane #54: no stick figures (figure-art.js reads `noStickFigures` from the status probe). rc-58: default ON, =0 kills it.
// As in #54 it IMPLIES the approved-knight path: to turn the knight art off, set BOTH flags to 0. Without servable sprites
// knights (and everyone else) draw an honest marker/portrait.
export const noStickFiguresEnabled = (env = process.env) => flagOn(env?.IRON_OATH_NO_STICK_FIGURES);
export const knight2dEnabled = (env = process.env) => flagOn(env?.IRON_OATH_APPROVED_KNIGHT_2D) || noStickFiguresEnabled(env);
export const KNIGHT2D_DEFAULT_DIR = fileURLToPath(new URL('./assets/knight-2d/', import.meta.url));
export const knight2dDir = (env = process.env) => env?.APPROVED_KNIGHT_2D_DIR || KNIGHT2D_DEFAULT_DIR;
const read0 = p => (existsSync(p) ? readFileSync(p) : null);
const sha = b => createHash('sha256').update(b).digest('hex');
const cache = new Map();
// {bytes, type} of a served file, or null (killed, bad dir, missing, or not matching its record)
export function knight2dAsset(name, env = process.env, {read = read0} = {}) {
  if (!knight2dEnabled(env) || !/^[a-z-]+\.(png|json)$/.test(name)) return null;
  const root = knight2dDir(env); if (!root || !isAbsolute(root)) return null;
  const rec = name === 'knight-sprites.json' ? KNIGHT2D_RECORD.manifest : KNIGHT2D_RECORD.files[name]; if (!rec) return null;
  const base = resolve(root), p = resolve(base, name); if (!p.startsWith(base + sep)) return null;
  const key = p + '|' + rec.sha256, memo = read === read0; if (memo && cache.has(key)) return cache.get(key);
  const bytes = read(p); if (!bytes || bytes.length !== rec.bytes || sha(bytes) !== rec.sha256) return null;
  const v = {bytes, type: name.endsWith('.png') ? 'image/png' : 'application/json'}; if (memo) cache.set(key, v); return v;
}
// every pinned file present and matching
export const knight2dReady = (env = process.env, o) => !!knight2dAsset('knight-sprites.json', env, o) && Object.keys(KNIGHT2D_RECORD.files).every(f => knight2dAsset(f, env, o));
// true when the request was answered
// signedIn: the pictures are private, so before the session is known (false) they are left for the caller to refuse.
export function knight2dRoute(req, res, {json, env = process.env, signedIn = false}) {
  const path = (req.url ?? '').split('?')[0], status = path === '/knight/2d/status.json', m = /^\/knight\/2d\/([a-z-]+\.(?:png|json))$/.exec(path);
  const core = path === '/gameplay-core/knight-core.js';
  const any = knight2dEnabled(env) || noStickFiguresEnabled(env);
  if (!m && !status && !(core && any)) return false;
  if (m && !status && !signedIn) return false;
  if (req.method !== 'GET') { json(res, 405, {error: 'Method not allowed'}); return true; }
  if (core) { res.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache'}); res.end(readFileSync(new URL('./gameplay-core/knight-core.js', import.meta.url))); return true; }
  if (status) { if (!any) { json(res, 404, {error: 'Not found'}); return true; } // both killed: indistinguishable from no route
    // enabled (the knight art) only when every pinned file is servable, so paperdoll.js never starts loading a kit that cannot load
    const on = knight2dEnabled(env) && knight2dReady(env); json(res, 200, {enabled: on, ok: on, noStickFigures: noStickFiguresEnabled(env)}); return true; }
  if (!knight2dEnabled(env)) { json(res, 404, {error: 'Not found'}); return true; } // knight killed: no sprite bytes
  const a = knight2dAsset(m[1], env); if (!a) { json(res, 404, {error: 'Not found'}); return true; }
  res.writeHead(200, {'Content-Type': a.type, 'Content-Length': a.bytes.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff'}); res.end(a.bytes); return true;
}
