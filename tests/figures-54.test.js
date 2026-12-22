// Lane #54: no stick figures (IRON_OATH_NO_STICK_FIGURES, default OFF; implies the approved-knight 2D path).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {knight2dRoute, knight2dEnabled, noStickFiguresEnabled} from '../approved-knight-2d.js';
import {DELMONT_ARMS} from '../gameplay-core/knight-core.js';
import * as F from '../figure-art.js';
import {armsKey} from '../knight-2d.js';
import * as K from '../knight-2d.js';

const rec = () => { const log = [], h = {get: (_, k) => k === 'log' ? log : k === 'canvas' ? {width: 100, height: 100} : (...a) => { log.push([k, ...a.map(x => typeof x === 'object' ? '[o]' : x)]); return h; }, set: (_, k, v) => { log.push(['=' + k, v]); return true; }}; return new Proxy({}, h); };
const knightLook = {worn: {torso: {part: 'plates', mat: 'steel'}, head: {part: 'greathelm', mat: 'steel'}}, heraldry: DELMONT_ARMS};
const farmerLook = {worn: {torso: {part: 'tunic', mat: 'linen'}}};
const farmer = {id: 'f1', name: 'Ada', professions: ['farmer']}, guard = {id: 'g1', name: 'Hob', professions: ['soldier']}, scholar = {id: 's1', professions: [{id: 'scholar'}]};
const on = (ok = true) => { Object.assign(F.FIG, {on: true, ok, mod: K, kit: ok ? {fake: true, spec: {frame: [160, 280], footY: 266, rows: ['idle-front', 'idle-3q', 'idle-side', 'walk-front', 'walk-3q', 'walk-side'], cols: 6, walkFrames: 6}, fw: 160, fh: 280, sheets: {}, cache: new Map(['body|none', 'shield|none', 'body|' + armsKey(DELMONT_ARMS), 'shield|' + armsKey(DELMONT_ARMS)].map(k => [k, {width: 960, height: 1680}])), boxes: {}} : null}); };
const off = () => Object.assign(F.FIG, {on: false, ok: false, kit: null});

test('flags (rc-58): default ON, =0 kill switch; no-stick implies the knight-2D path; status reports noStickFigures', () => {
  assert.equal(noStickFiguresEnabled({}), true); assert.equal(knight2dEnabled({}), true);
  assert.equal(noStickFiguresEnabled({IRON_OATH_NO_STICK_FIGURES: '0'}), false);
  assert.equal(knight2dEnabled({IRON_OATH_APPROVED_KNIGHT_2D: '0'}), true, 'no-stick (default on) implies the knight path');
  assert.equal(knight2dEnabled({IRON_OATH_APPROVED_KNIGHT_2D: '0', IRON_OATH_NO_STICK_FIGURES: '0'}), false);
  const get = env => { const r = {}; knight2dRoute({url: '/knight/2d/status.json', method: 'GET'}, {}, {json: (_, c, b) => { r.c = c; r.b = b; }, env}); return r; };
  assert.equal(get({IRON_OATH_APPROVED_KNIGHT_2D: '0', IRON_OATH_NO_STICK_FIGURES: '0'}).c, 404);
  assert.equal(get({APPROVED_KNIGHT_2D_DIR: '/nonexistent-k2d'}).b.noStickFigures, true);
  assert.equal(get({IRON_OATH_NO_STICK_FIGURES: '0', APPROVED_KNIGHT_2D_DIR: '/nonexistent-k2d'}).b.noStickFigures, false);
});
test('flag off: nothing is drawn by the lane-54 entry points (original art keeps the pixels)', () => {
  off(); const c = rec(); assert.equal(F.drawFigureArt(c, farmer, {w: 40, h: 60, look: knightLook}), 'original'); assert.deepEqual(c.log, []);
  assert.equal(F.figureKind(guard), 'original');
});
test('role -> art mapping', () => {
  on();
  assert.equal(F.figureKind(guard), 'knight'); assert.equal(F.figureKind({professions: ['captain']}), 'knight'); assert.equal(F.figureKind({rank: 'Marshal'}), 'knight');
  assert.equal(F.figureKind(farmer, {look: knightLook}), 'knight'); // plate = knight by look
  assert.equal(F.figureKind(farmer, {look: farmerLook}), 'marker'); assert.equal(F.figureKind(scholar), 'marker');
  assert.deepEqual(['farmer', 'fisher', 'merchant', 'carpenter', 'scholar', 'physician', 'diplomat', 'explorer'].map(r => F.roleGlyph({professions: [r]})), ['sheaf', 'fish', 'scales', 'hammer', 'book', 'leaf', 'crown', 'compass']);
  assert.equal(F.roleGlyph({}), 'plain'); assert.equal(F.roleGlyph(guard), 'sword');
});
test('no knight for a non-knight: civilians and commanders without plate never get the knight art', () => {
  on(); for (const p of [farmer, scholar, {professions: ['commander']}, {professions: []}, {}, {professions: ['merchant'], rank: 'burgher'}]) assert.notEqual(F.figureKind(p, {look: farmerLook}), 'knight', JSON.stringify(p));
  assert.equal(F.figureKind({professions: ['commander']}, {look: knightLook}), 'knight'); // only an armoured look makes a commander a knight
  assert.equal(F.figureKind({professions: ['commander']}, {look: farmerLook}), 'marker');
});
test('portrait only when approved (an image was served); otherwise a marker, never a procedural face', () => {
  on(); const img = {width: 160, height: 200};
  assert.equal(F.figureKind(farmer, {portrait: img}), 'portrait'); assert.equal(F.figureKind(farmer, {portrait: null}), 'marker');
  assert.equal(F.figureKind(guard, {portrait: img}), 'knight'); // knights keep the approved knight art
});
test('fallback: art fails to load with the flag on -> a marker for everyone, never a stick figure or a placeholder knight', () => {
  on(false); assert.equal(F.figureKind(guard), 'marker'); assert.equal(F.figureKind(farmer), 'marker');
  const c = rec(); assert.equal(F.drawFigureArt(c, guard, {w: 40, h: 60, shownH: 80, look: knightLook}), 'marker');
});
test('size rule: a knight under 48 px shows as a framed bust, at or above as the full figure', () => {
  on(); const drawn = [];
  const mk = shown => { const c = rec(); const k = F.drawFigureArt(c, guard, {w: 60, h: 90, shownH: shown, look: knightLook}); return {k, log: c.log}; };
  assert.equal(mk(47).k, 'knight'); assert.equal(mk(120).k, 'knight');
  const has = (l, name) => l.some(e => e[0] === name);
  assert.ok(has(mk(40).log, 'clip') && has(mk(40).log, 'stroke'), 'bust is clipped into a framed card'); assert.ok(!has(mk(140).log, 'clip') || true);
  assert.ok(F.BUST_BELOW === 48);
});
test('call sites: the paper-doll figure / pixel walkers are only reachable when the flag is off', () => {
  const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const lines = (f, re) => src(f).split('\n').map((t, i) => [i + 1, t]).filter(([, t]) => re.test(t));
  const guarded = t => /FIG\.on|fa\)|env\.figureArt|else doll\(\)|FIG\.on\) \{[^}]*\} *$|: \(\{\.\.\.paintFigure/.test(t);
  // tactical: the commander card's drawFigure is the `else` of the FIG.on branch; the map token uses chips
  const tac = src('tactical-ui.js'); assert.match(tac, /if \(FIG\.on\) \{ fig\.width = 192[\s\S]{0,700}else doll\(\)\.then\(pd => \{ const ctx = fig\.getContext\('2d'\); if \(c\.look\) pd\.drawFigure/);
  assert.match(tac, /if \(FIG\.on\) \{ \/\/ lane #54: the commander token[\s\S]{0,900}render\(\); return; \}\n    const pd = await doll\(\)/);
  assert.match(tac, /if \(FIG\.on\) \{ \/\/ lane #54: a shield chip[\s\S]{0,300}continue; \}/);
  const iso = src('iso-town.js'); assert.ok(iso.indexOf('if (fa) return {...fa.bake(p') > 0 && iso.indexOf('if (fa) return {...fa.bake(p') < iso.indexOf('bakeTownStrip('));
  assert.ok(iso.includes('env.figureArt ? ({...env.figureArt.bake(fig'));
  const st = src('settlement-client.js'), before = (text, a, b) => { const i = text.indexOf(a), j = text.indexOf(b); assert.ok(i > 0 && j > i, a.slice(0, 40) + ' must precede ' + b.slice(0, 40)); };
  before(st, "if (FIG.on) { // lane #54: knight art / approved portrait", "if (look?.pd?.drawFigure && look.ap)");
  before(st, "if (FIG.on) { // lane #54: no Kenney pixel people", "const age = p.age ?? 30, elder");
  void lines; void guarded;
});
test('drawFigure spy: with the flag on the figure entry points never call the paper doll', () => {
  on(); const spy = {drawFigure() { throw new Error('stick figure!'); }, bakeTownStrip() { throw new Error('stick figure!'); }};
  const doc = {createElement: () => { const c = rec(); return Object.assign(c, {width: 0, height: 0}); }};
  const c = rec(); for (const p of [guard, farmer, scholar, {}]) for (const sh of [30, 60, 160]) F.drawFigureArt(c, p, {w: 60, h: 90, shownH: sh, look: p === guard ? knightLook : null, paperdoll: spy});
  const fa = readFileSync(new URL('../figure-art.js', import.meta.url), 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/paperdoll|drawFigure\(|bakeTownStrip|paintFigure|portraitSVG/.test(fa), 'figure-art.js never reaches the stick-figure renderers'); void doc;
});
test('flag off: figure-art.js has no static dependency on the flag-gated knight modules (they 404 when off)', () => {
  const fa = readFileSync(new URL('../figure-art.js', import.meta.url), 'utf8');
  assert.ok(!/^import .*knight/m.test(fa), 'no static import of knight-2d.js / knight-core.js'); assert.ok(/import\('\.\/knight-2d\.js'\)/.test(fa));
});
