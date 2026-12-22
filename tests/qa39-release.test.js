// Lane #39-QA: atlas card geometry, collapsed-canvas recovery, public-only arms, and one cache key per module.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {shieldSvg} from '../town-selection.js';
import {refitIfCollapsed, trackParentSize} from '../game-engine.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('atlas place card: short picture on desktop, short strip on phone, same caption, nothing else moved', () => {
  const css = read('inspect-ui.js');
  assert.match(css, /\.ioInspectArt\{[^}]*aspect-ratio:21\/9;max-height:150px/);
  assert.match(css, /max-width:899px\)\{\.ioInspectArt\{aspect-ratio:auto;height:88px\}/);
  assert.ok(css.includes('Illustration \\u00b7 approved art, not a live view'), 'caption kept');
});

test('a visible stage whose game collapsed to 0x0 is measured again; a healthy game is never touched', () => {
  const stage = {clientWidth: 734, clientHeight: 646}, calls = [];
  const game = {scale: {width: 0, height: 0, resize: (w, h) => calls.push([w, h])}, canvas: {width: 0}};
  assert.equal(refitIfCollapsed(game, stage), true); assert.deepEqual(calls, [[734, 646]]);
  const ok = {scale: {width: 736, height: 648, resize: () => assert.fail('resized a healthy game')}, canvas: {width: 736}};
  assert.equal(refitIfCollapsed(ok, stage), false);
  assert.equal(refitIfCollapsed(game, {clientWidth: 0, clientHeight: 0}), false, 'a hidden stage is left alone');
  const stuck = {scale: {width: 734, height: 646, resize: (w, h) => calls.push(['c', w, h])}, canvas: {width: 0}};
  assert.equal(refitIfCollapsed(stuck, stage), true, 'canvas collapsed while scale looks fine');
  // the stage keeps its size, so the observer never fires: apply() itself and the visibility timer both recover it
  const g2 = {scale: {width: 0, height: 0, resize(w, h) { this.width = w; this.height = h; }}, canvas: {width: 0}, events: {once() {}}};
  trackParentSize(g2, stage); assert.deepEqual([g2.scale.width, g2.scale.height], [734, 646]);
  assert.match(read('game-engine.js'), /if \(show\) \{ refitIfCollapsed\(game, parent\); refitToStage/, 'the 500 ms visibility timer recovers it');
});

test('town arms are public-only and identical for every viewer; a concealed heir never bears them', () => {
  const w = seedWorld(600), PLACE = 'region-5-p0-c0-f0-city', P = w.geography.places[PLACE];
  const viewers = Object.values(w.actors).filter(a => a.alive && a.age >= 18);
  const pick = [viewers.find(a => a.id === P.owner), viewers.find(a => a.regionId === P.region), viewers.find(a => a.regionId !== P.region), viewers.at(-1)].filter(Boolean);
  const arms = pick.map(v => settlementView(w, v.id, PLACE).place.arms);
  assert.ok(arms[0], 'a seat with a lord');
  for (const a of arms) assert.deepEqual(a, arms[0], 'same arms whatever the viewer');
  assert.deepEqual(Object.keys(arms[0]).sort(), ['charge', 'colours', 'division', 'field', 'house', 'of', 'other']);
  assert.deepEqual(Object.keys(arms[0].colours), ['field', 'other']);
  // hostile data: extra fields on the stored heraldry and a concealed heir holding the place
  const lord = w.actors[P.owner] ?? w.actors[w.regions[P.region].owner];
  lord.heraldry = {...JSON.parse(JSON.stringify(arms[0])), secretOwnerId: 'x1', hiddenGuardian: 'x2', intent: 'plot'};
  const leaked = JSON.stringify(settlementView(w, pick.at(-1).id, PLACE).place.arms);
  assert.ok(!/secretOwnerId|hiddenGuardian|plot|x1|x2/.test(leaked), 'unlisted heraldry fields are dropped');
  delete lord.heraldry;
  const heir = Object.values(w.actors).find(a => a.alive && a.id !== lord.id); P.owner = heir.id;
  w.protectedHeirs = {h: {status: 'protected', heir: heir.id, parent: lord.id, guardian: lord.id}};
  for (const v of pick) { const a = settlementView(w, v.id, PLACE).place.arms; assert.ok(!a || a.of !== heir.name, 'a concealed heir is not named in the arms'); }
});

test('a scene fade that never ends is cleared by a timer outside Phaser (the black stage after leaving the library)', () => {
  const c = read('settlement-client.js');
  assert.match(c, /create\(\) \{ buildTown\(this\); guardFade\(this\); \}/); assert.match(c, /create\(\) \{ buildInterior\(this\); guardFade\(this\); \}/);
  assert.match(c, /function guardFade\(s\)[\s\S]{0,260}c\.resetFX\(\); f\.alpha = 0/);
});

test('the shield is built once per tincture set', () => {
  const a = {colours: {field: '#112233', other: '#ddeeff'}, division: 'fess'};
  assert.equal(shieldSvg(a, 22), shieldSvg({...a}, 22)); assert.notEqual(shieldSvg(a, 22), shieldSvg(a, 20));
  assert.ok(shieldSvg(a).includes('#112233') && shieldSvg({colours: {field: 'url(x)', other: '<b>'}}).includes('#6b5a44'), 'unsafe colours are refused');
});

test('every module has one ?v= cache key across all importers (no two versions of one file)', () => {
  const m = new Map();
  for (const f of readdirSync(new URL('..', import.meta.url)).filter(f => /\.(js|html)$/.test(f))) {
    for (const x of read(f).matchAll(/([A-Za-z0-9_-]+\.js)\?v=([0-9][0-9.]*)/g)) { if (!m.has(x[1])) m.set(x[1], new Map()); (m.get(x[1]).get(x[2]) ?? m.get(x[1]).set(x[2], []).get(x[2])).push(f); }
  }
  const bad = [...m].filter(([, v]) => v.size > 1).map(([k, v]) => k + ' ' + JSON.stringify([...v]));
  assert.deepEqual(bad, []);
});

// Enter / exit / re-enter across venues against a fake Phaser game that can collapse or freeze like the failures
// measured in headless Chrome (canvas 0x0, scene not running); the browser sequence itself is scripts/qa39-venues.mjs.
import {drawProblem} from '../game-engine.js';
test('a stage that would show nothing is named, repaired and never left blank across venue sequences', () => {
  const mk = () => { const g = {canvas: {width: 736, height: 648}, scale: {width: 736, height: 648, resize(w, h) { this.width = w; this.height = h; g.canvas.width = w; g.canvas.height = h; }}, on: 'town',
    scene: {isActive: k => k === g.on}}; return g; };
  const stage = {clientWidth: 734, clientHeight: 646};
  assert.equal(drawProblem(null, 'town'), 'no-game');
  assert.equal(drawProblem({canvas: {width: 5, height: 5}, scale: {width: 5}, loop: {running: false}, scene: {isActive: () => true}}, 'town'), 'loop-stopped');
  const g = mk(); assert.equal(drawProblem(g, 'town'), null); assert.equal(drawProblem(g, 'interior'), 'scene-not-running:interior');
  let repaired = 0, blank = 0;
  for (const round of [1, 2, 3, 4, 5]) for (const venue of ['tavern', 'hall', 'chapel', 'library', 'smithy']) for (const to of ['interior', 'town']) {
    const g2 = mk(); g2.on = to;
    if ((round + venue.length + to.length) % 3 === 0) { g2.scale.width = g2.scale.height = 0; g2.canvas.width = g2.canvas.height = 0; } // collapse
    if ((round + venue.length) % 4 === 0) g2.on = null; // scene never started
    if (!drawProblem(g2, to)) continue; repaired++;
    for (let pass = 0; pass < 2 && drawProblem(g2, to); pass++) { if (drawProblem(g2, to) === 'canvas-0x0') refitIfCollapsed(g2, stage); else g2.on = to; } // checkDraw: first pass repairs, second pass re-checks
    if (drawProblem(g2, to)) blank++;
  }
  assert.ok(repaired > 10); assert.equal(blank, 0);
  const c = read('settlement-client.js');
  assert.match(c, /function show\(\) \{ showNow\(\); watchDraw\(\); \}/);
  assert.match(c, /Scene could not be drawn \(/); assert.match(c, /textContent: 'Retry'/); assert.match(c, /console\.warn\('settlement stage not drawn/);
});
