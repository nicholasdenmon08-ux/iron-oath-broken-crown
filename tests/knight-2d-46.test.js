// Lane #46 approved 2D knight, as minimally ported into rc-58 (server route + sha pins + iso-town/settlement call sites;
// the compositor is Gravity's paperdoll.js). rc-58 flag: IRON_OATH_APPROVED_KNIGHT_2D default ON, =0 kill switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir, homedir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {knight2dRoute, knight2dAsset, knight2dEnabled, noStickFiguresEnabled, knight2dReady, KNIGHT2D_DEFAULT_DIR} from '../approved-knight-2d.js';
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
  assert.equal(noStickFiguresEnabled({}), true, '#54 slot: default ON'); assert.equal(noStickFiguresEnabled({IRON_OATH_NO_STICK_FIGURES: '0'}), false);
});
test('kill switches: knight killed = no sprite bytes and enabled:false; both killed = every route 404 (indistinguishable from no route)', () => {
  const k = {IRON_OATH_APPROVED_KNIGHT_2D: '0', APPROVED_KNIGHT_2D_DIR: SPRITES};
  for (const url of ['/knight/2d/body.png', '/knight/2d/knight-sprites.json']) { const r = res(); knight2dRoute({url, method: 'GET'}, r, {json, env: k}); assert.equal(r.code, 404, url); }
  const st = res(); knight2dRoute({url: '/knight/2d/status.json', method: 'GET'}, st, {json, env: k}); assert.equal(st.code, 200); assert.deepEqual(JSON.parse(st.body), {enabled: false, ok: false, noStickFigures: true});
  const env = {...k, IRON_OATH_NO_STICK_FIGURES: '0'};
  for (const url of ['/knight/2d/status.json', '/knight/2d/body.png', '/knight/2d/knight-sprites.json', '/knight/2d/sword.png']) { const r = res(); assert.equal(knight2dRoute({url, method: 'GET'}, r, {json, env}), true); assert.equal(r.code, 404, url); }
  assert.equal(knight2dRoute({url: '/state', method: 'GET'}, res(), {json, env: {}}), false);
  assert.equal(knight2dRoute({url: '/gameplay-core/knight-core.js', method: 'GET'}, res(), {json, env}), false, 'killed: knight-core is not served');
  const c = res(); assert.equal(knight2dRoute({url: '/gameplay-core/knight-core.js', method: 'GET'}, c, {json, env: {}}), true); assert.equal(c.code, 200);
  const p = res(); knight2dRoute({url: '/knight/2d/body.png', method: 'POST'}, p, {json, env: {}}); assert.equal(p.code, 405);
});
test('default ON but no sprite bytes (live today): enabled:false so paperdoll loads nothing; no-stick-figures still on', () => {
  const env = {APPROVED_KNIGHT_2D_DIR: mkdtempSync(join(tmpdir(), 'k2d-empty-'))};
  const r = res(); knight2dRoute({url: '/knight/2d/status.json', method: 'GET'}, r, {json, env}); assert.equal(r.code, 200); assert.deepEqual(JSON.parse(r.body), {enabled: false, ok: false, noStickFigures: true});
  const b = res(); knight2dRoute({url: '/knight/2d/body.png', method: 'GET'}, b, {json, env}); assert.equal(b.code, 404);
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
  assert.equal(r.code, 200); assert.deepEqual(JSON.parse(r.body), {enabled: true, ok: true, noStickFigures: true});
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
  for (const f of ['road-view.js', 'road-view-3d.js', 'road-view-ui.js', 'approved-knight.js', 'gameplay-core/terrain-look.js', 'gameplay-core/character-rig.js', 'dev/slice/hyper3d.json']) assert.equal(existsSync(new URL('../' + f, import.meta.url)), false, f);
  const code = (read('approved-knight-2d.js') + read('gameplay-core/asset-records.js') + read('gameplay-core/knight-core.js') + read('knight-2d.js')).split('\n').filter(l => !l.trim().startsWith('//')).join('\n'); assert.doesNotMatch(code, /\bTHREE\b|from ['"][^'"]*(three|road-view|slice|hyper3d)|import\(['"][^'"]*(three|road-view|slice)|ROAD_VIEW_ASSETS|PROP_RECORDS|KNIGHT_RECORD\b/);
  assert.match(read('server.js'), /if\(knight2dRoute\(req,res,\{json\}\)\)return;/);
});

// knight-2d.js (ported for lane #54's figure-art.js) against a recording fake canvas
import {DELMONT_ARMS, tabardPlan} from '../gameplay-core/knight-core.js';
import {isKnightLook, paintArms2D, drawKnightSprite, armsKey} from '../knight-2d.js';
const rec = () => { const log = [], h = {get: (_, k) => k === 'log' ? log : (...a) => { log.push([k, ...a.map(x => typeof x === 'object' ? '[o]' : x)]); }, set: (_, k, v) => { log.push(['=' + k, v]); return true; }}; return new Proxy({}, h); };
const knight = {worn: {torso: {part: 'plates', mat: 'steel'}, head: {part: 'greathelm', mat: 'steel'}}, heraldry: DELMONT_ARMS, body: {}, identity: {}};
const fakeKit = () => { const spec = {frame: [160, 280], cols: 6, rows: ['idle-front', 'idle-3q', 'idle-side', 'walk-front', 'walk-3q', 'walk-side'], footY: 266, walkFrames: 6}, sheets = {sword: {s: 1}}, cache = new Map();
  for (const k of ['body', 'shield']) cache.set(k + '|' + armsKey(DELMONT_ARMS), {tinted: k}); return {spec, fw: 160, fh: 280, sheets, cache, boxes: {}}; };
test('knight-2d: which looks are knights; Delmont arms and a refused cross', () => {
  assert.equal(isKnightLook(knight), true); assert.equal(isKnightLook({worn: {torso: {part: 'hauberk', mat: 'mail'}, head: {part: 'kettle'}}}), true);
  assert.equal(isKnightLook({worn: {torso: {part: 'hauberk', mat: 'mail'}}}), false); assert.equal(isKnightLook({worn: {torso: {part: 'tunic', mat: 'linen'}}}), false);
  const p = tabardPlan(DELMONT_ARMS, 100, 200); assert.equal(p.fess.colour, '#23201d'); assert.equal(p.charge.kind, 'crescent');
  const g = rec(); paintArms2D(g, DELMONT_ARMS, 100, 200); assert.ok(g.log.some(l => l[0] === '=fillStyle' && l[1] === '#e8e4d8'));
  assert.equal(tabardPlan({house: 'x', colours: {field: '#fff', other: '#000'}, division: 'cross', charge: 'none'}, 100, 200).neutral, true);
});
test('knight-2d (rc-58): the test-only sword and shield sheets never draw on the player path, even when equipped', () => {
  const kit = fakeKit(), both = {...knight, worn: {...knight.worn, main: {part: 'sword', mat: 'steel'}, off: {part: 'heater', mat: 'wood', heraldic: true}}};
  const draws = (look, o) => { const c = rec(); const r = drawKnightSprite(c, kit, look, {anim: 'idle', x: 50, y: 100, ...o}); return {r, n: c.log.filter(l => l[0] === 'drawImage').length}; };
  assert.deepEqual(draws(both).r, {row: 1, col: 0, shield: false, weapon: false}); assert.equal(draws(both).n, 1, 'body only');
  assert.equal(draws(both, {equip: true}).n, 1, 'equip alone does not unlock test-only art');
  assert.equal(draws(both, {allowTestOnlyProps: true}).n, 3, 'only an explicit test/dev opt-in draws them');
});
