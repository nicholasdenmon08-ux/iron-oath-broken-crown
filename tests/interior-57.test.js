// Lane #57: P0 soft-lock (a DOM way out that never depends on the canvas) and interior framing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const client = read('settlement-client.js');

test('P0: a persistent DOM "Return to the streets" control sits outside the canvas, stage and panel', () => {
  assert.match(client, /<div class="ioTownHead"><\/div><div class="ioTownReturn"><\/div><div class="ioTownStage"/, 'its own container, before the stage');
  assert.match(client, /renderReturn\(\); \/\/ P0/, 'refreshed on every load (mount, reload, refresh), before the unchanged-view early return');
  const fn = client.slice(client.indexOf('function returnToStreets'), client.indexOf('function renderReturn') + 500);
  assert.match(fn, /if \(venue\) \{ returnTo = venue\.id; return api\('\/personal-travel', \{destination: view\.place\.id\}\); \} return leaveBuilding\(\)/, 'venue: the existing /personal-travel exit; building: the local step-out, no server call');
  assert.match(fn, /const key = venue \? 'v:' \+ venue\.id : inside \? 'i:' \+ inside\.id : null/, 'shown in a venue or a building only');
});

test('P0: the "Scene could not be drawn" card carries the same exit next to Retry', () => {
  const card = client.slice(client.indexOf("textContent: 'Retry'"), client.indexOf('function addPerson'));
  assert.match(card, /\(venue \|\| inside\) && !card\.querySelector\('\.ioTownCardReturn'\)\) actionButton\(card, 'Return to the streets of ' \+ view\.place\.name, async \(\) => \{ await returnToStreets\(\)/);
});

test('P0: no new endpoint: the only routes used by the exit are the ones the "Leave" item already used', () => {
  const posts = [...client.matchAll(/api\('(\/personal-travel)'/g)].length;
  assert.ok(posts >= 3, 'the list item, the panel and the persistent control all use /personal-travel');
  assert.ok(!/teleport|\/leave-venue|\/exit-venue/.test(client));
});

test('cache keys: the module that imports settlement-client names its new version', () => {
  assert.match(read('integration-ui.js'), /settlement-client\.js\?v=(6[2-9]|7\d)/);
});

import {refitToStage, syncLoopToStage, drawProblem, cameraRig} from '../game-engine.js';

// A fake Phaser game: scale.resize resizes the canvas and re-frames like the real RESIZE mode.
const fakeGame = (w, h) => { const g = {scale: {width: w, height: h, resize(a, b) { this.width = a; this.height = b; g.canvas.width = a; g.canvas.height = b; g.onResize?.(); }}, canvas: {width: w, height: h}, loop: {running: true, wake() { this.running = true; }, sleep() { this.running = false; }}, events: {once() {}}}; return g; };
const stageEl = (w, h) => ({clientWidth: w, clientHeight: h, isConnected: true, getClientRects: () => [1]});

test('interior entry with a late-growing stage: the game is refitted to the stage (430x255 inside a 734x646 stage was the bug)', () => {
  const g = fakeGame(430, 255), stage = stageEl(734, 646);
  assert.equal(refitToStage(g, stage), true); assert.deepEqual([g.scale.width, g.scale.height], [734, 646]);
  assert.equal(refitToStage(g, stage), false, 'a matching game is never touched');
  assert.equal(refitToStage(g, stageEl(0, 0)), false, 'a hidden stage is left alone');
});

test('visibility wake: a hidden then visible stage is refitted and the sleeping loop wakes (the 500 ms timer path)', () => {
  const g = fakeGame(430, 255), stage = stageEl(734, 646), doc = {hidden: true};
  g.loop.running = false;
  syncLoopToStage(g, stage, doc); assert.equal(g.loop.running, false, 'hidden: stays asleep, nothing resized'); assert.deepEqual([g.scale.width, g.scale.height], [430, 255]);
  doc.hidden = false; syncLoopToStage(g, stage, doc);
  assert.equal(g.loop.running, true); assert.deepEqual([g.scale.width, g.scale.height], [734, 646]);
});

test('the camera fills the canvas after the stage grows: a minZoom function follows the game size', () => {
  const cam = {width: 430, height: 255, zoom: 1, setZoom(z) { this.zoom = z; }, centerOn() {}, removeBounds() {}, setBounds() {}, setRoundPixels() {}};
  const handlers = {}, scene = {cameras: {main: cam}, events: {on() {}, once() {}, off() {}}, input: {on() {}}, scale: {on: (k, f) => { handlers[k] = f; }, off() {}}};
  const W = 320, H = 192, game = {w: 430, h: 255}, fit = () => Math.min(game.w / W, game.h / H);
  const rig = cameraRig(scene, {addEventListener() {}, removeEventListener() {}}, {width: W, height: H, minZoom: fit});
  cam.setZoom(fit()); assert.ok(Math.abs(cam.zoom - 1.328) < .01);
  game.w = 734; game.h = 646; cam.width = 734; cam.height = 646; handlers.resize(); // the rig's own clamp uses the new minimum
  assert.ok(cam.zoom >= fit() - 1e-9, 'never below the new fit: ' + cam.zoom + ' vs ' + fit());
  assert.ok(rig.clampZoom(0.1) >= fit() - 1e-9);
});

test('interior scenes re-frame on resize and wake, and use the game size not a stale stage read', () => {
  assert.equal([...client.matchAll(/frame\(\); refitOnResize\(s, frame\);/g)].length, 2, 'painted and tile interiors');
  assert.match(client, /function refitOnResize\(s, frame\) \{[\s\S]{0,260}s\.scale\.on\('resize', on\)[\s\S]{0,120}shutdown[\s\S]{0,80}'wake', on/);
  assert.ok(!/Math\.min\(stage\.clientWidth \/ W, stage\.clientHeight \/ H\)/.test(client), 'no interior fit reads the stage at build time any more');
});

test('Retry and the watchdog: showNow refits the game, then (re)starts the right scene; Retry calls show(); one standing check, no per-scene timers', () => {
  assert.match(client, /function showNow\(\) \{\s*refitToStage\(game, stage\);/);
  assert.match(client, /if \(n === 0\) \{ refitToStage\(game, stage\);/);
  assert.match(client, /textContent: 'Retry', onclick: \(\) => \{ card\.remove\(\); show\(\); \}/);
  assert.equal([...client.matchAll(/setInterval\(\(\) => \{ if \(destroyed\) return clearInterval\(standing\)/g)].length, 1);
  assert.match(client, /destroy\(\) \{[^}]*clearInterval\(standing\)/);
  assert.equal(drawProblem({canvas: {width: 5, height: 5}, scale: {width: 5}, loop: {running: true}, scene: {isActive: () => false}}, 'interior'), 'scene-not-running:interior', 'a genuine failure is still reported');
});
