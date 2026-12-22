// Lane #46 approved 2D knight, as minimally ported into rc-58 (server route + sha pins + iso-town/settlement call sites;
// the compositor is Gravity's paperdoll.js). rc-58 flag: IRON_OATH_APPROVED_KNIGHT_2D default ON, =0 kill switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir, homedir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {knight2dRoute, knight2dAsset, knight2dEnabled, knight2dReady, KNIGHT2D_DEFAULT_DIR} from '../approved-knight-2d.js';
import {KNIGHT2D_RECORD} from '../gameplay-core/asset-records.js';
import {ROLE} from '../iso-painter.js';

const res = () => { const r = {code: 0, body: ''}; r.writeHead = c => { r.code = c; }; r.end = b => { r.body = b; }; return r; };
const json = (r, c, b) => { r.code = c; r.body = JSON.stringify(b); };
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SPRITES = join(homedir(), 'Movies/Merlin Studios/Inbox/optimized/knight-sprites46');

test('rc-58 flag: default ON when unset; =0 (or off/false/no) is the kill switch', () => {
  assert.equal(knight2dEnabled({}), true);
  assert.equal(knight2dEnabled({IRON_OATH_APPROVED_KNIGHT_2D: '1'}), true);
  for (const v of ['0', 'off', 'false', 'no', ' 0 ', 'OFF']) assert.equal(knight2dEnabled({IRON_OATH_APPROVED_KNIGHT_2D: v}), false, v);
});
test('kill switch: every 2D knight route answers 404 (indistinguishable from no route); other paths fall through', () => {
  const env = {IRON_OATH_APPROVED_KNIGHT_2D: '0', APPROVED_KNIGHT_2D_DIR: SPRITES};
  for (const url of ['/knight/2d/status.json', '/knight/2d/body.png', '/knight/2d/knight-sprites.json', '/knight/2d/sword.png']) { const r = res(); assert.equal(knight2dRoute({url, method: 'GET'}, r, {json, env}), true); assert.equal(r.code, 404, url); }
  assert.equal(knight2dRoute({url: '/state', method: 'GET'}, res(), {json, env: {}}), false);
  assert.equal(knight2dRoute({url: '/gameplay-core/knight-core.js', method: 'GET'}, res(), {json, env: {}}), false, 'no 3D knight-core route in the RC');
  const p = res(); knight2dRoute({url: '/knight/2d/body.png', method: 'POST'}, p, {json, env: {}}); assert.equal(p.code, 405);
});
test('default ON but no sprite bytes (live today): status is 404, so clients keep the fallback and load nothing', () => {
  const env = {APPROVED_KNIGHT_2D_DIR: mkdtempSync(join(tmpdir(), 'k2d-empty-'))};
  const r = res(); knight2dRoute({url: '/knight/2d/status.json', method: 'GET'}, r, {json, env}); assert.equal(r.code, 404);
  assert.equal(knight2dReady(env), false);
  assert.ok(KNIGHT2D_DEFAULT_DIR.endsWith('/assets/knight-2d/'), 'repo-relative default dir');
});
test('sha pins: five sheets + manifest; a tampered, missing or traversing file is never served', () => {
  assert.deepEqual(Object.keys(KNIGHT2D_RECORD.files).sort(), ['body-mask.png', 'body.png', 'shield-mask.png', 'shield.png', 'sword.png']);
  for (const r of [KNIGHT2D_RECORD.manifest, ...Object.values(KNIGHT2D_RECORD.files)]) { assert.match(r.sha256, /^[0-9a-f]{64}$/); assert.ok(r.bytes > 0); }
  const env = {APPROVED_KNIGHT_2D_DIR: '/x'};
  assert.equal(knight2dAsset('body.png', env, {read: () => Buffer.from('tampered')}), null);
  assert.equal(knight2dAsset('body.png', {...env, IRON_OATH_APPROVED_KNIGHT_2D: '0'}, {read: () => Buffer.from('x')}), null, 'killed');
  assert.equal(knight2dAsset('../body.png', env, {read: () => Buffer.from('x')}), null);
  assert.equal(knight2dAsset('body.png', {APPROVED_KNIGHT_2D_DIR: 'relative/dir'}, {read: () => Buffer.from('x')}), null);
  const dir = mkdtempSync(join(tmpdir(), 'k2d-bad-')); writeFileSync(join(dir, 'body.png'), 'not the knight');
  assert.equal(knight2dAsset('body.png', {APPROVED_KNIGHT_2D_DIR: dir}), null);
});
test('the real baked sprites (when present on this machine) match their pins and are served', {skip: !existsSync(join(SPRITES, 'body.png'))}, () => {
  for (const [f, r] of Object.entries(KNIGHT2D_RECORD.files)) assert.equal(createHash('sha256').update(readFileSync(join(SPRITES, f))).digest('hex'), r.sha256, f);
  const env = {APPROVED_KNIGHT_2D_DIR: SPRITES}, r = res(); knight2dRoute({url: '/knight/2d/status.json', method: 'GET'}, r, {json, env});
  assert.equal(r.code, 200); assert.deepEqual(JSON.parse(r.body), {enabled: true, ok: true});
  const b = res(); knight2dRoute({url: '/knight/2d/body.png', method: 'GET'}, b, {json, env}); assert.equal(b.code, 200); assert.equal(b.body.length, KNIGHT2D_RECORD.files['body.png'].bytes);
});
test('the sprite bytes are not committed to this public repo', () => {
  for (const f of ['body.png', 'body-mask.png', 'sword.png', 'shield.png', 'shield-mask.png', 'knight-sprites.json']) assert.equal(existsSync(join(KNIGHT2D_DEFAULT_DIR, f)), false, f);
});
test('never a knight on a civilian: only the guard/soldier role takes the knight in town and tile rooms', () => {
  for (const prof of ['guard', 'soldier', 'knight', 'swordsman', 'archer', 'cavalry']) assert.equal(ROLE({professions: [prof]}), 'guard', prof);
  for (const prof of ['merchant', 'farmer', 'scholar', 'priest', 'smith', 'fisher', 'bard']) assert.notEqual(ROLE({professions: [prof]}), 'guard', prof);
  assert.notEqual(ROLE({professions: [], rank: 5}), 'guard', 'a noble civilian is not a knight');
  const town = read('iso-town.js'); assert.match(town, /const kg = !doll && ROLE\(p\) === 'guard' \? env\.knightGuard : null/);
  const sc = read('settlement-client.js');
  assert.match(sc, /const kk = knightPd && ROLE\(p\) === 'guard' && p\.id !== ctx\.state\?\.actor\?\.id \?/, 'tile rooms: guards only, never your own figure (your worn equipment stays authoritative)');
  assert.match(sc, /if \(pd\.K2D\?\.ok\) knightPd = pd;/, 'the hook is armed only when the approved sprites actually loaded');
  assert.match(sc, /if \(knightPd\) env\.knightGuard = knightStrip;/);
});
test('minimal port: no 3D stack, Road View, hyper3d or slice code came with the 2D knight', () => {
  for (const f of ['road-view.js', 'road-view-3d.js', 'road-view-ui.js', 'approved-knight.js', 'gameplay-core/knight-core.js', 'gameplay-core/terrain-look.js', 'gameplay-core/character-rig.js', 'dev/slice/hyper3d.json']) assert.equal(existsSync(new URL('../' + f, import.meta.url)), false, f);
  const code = (read('approved-knight-2d.js') + read('gameplay-core/asset-records.js')).split('\n').filter(l => !l.trim().startsWith('//')).join('\n'); assert.doesNotMatch(code, /three|road-view|hyper3d|ROAD_VIEW_ASSETS|PROP_RECORDS|KNIGHT_RECORD\b/i);
  assert.match(read('server.js'), /if\(knight2dRoute\(req,res,\{json\}\)\)return;/);
});
