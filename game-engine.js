// Reusable game-client layer on Phaser 4 (MIT, https://phaser.io), served locally from
// /vendor/phaser.esm.min.js and loaded only when a scene is opened. Iron Oath's simulation stays the
// authority: scenes draw what the server reports and call its existing routes. This module holds what
// every scene shares — boot, camera rig (drag, pinch, wheel, keyboard), characters that walk tile paths,
// environmental effects and performance metrics — so later scenes (markets, courts, estates, battles)
// reuse it instead of starting over.
export const TILE = 16;
let PhaserLib = null;
export async function loadPhaser() { return PhaserLib ??= await import('/vendor/phaser.esm.min.js'); }

// Boot a game into `parent`. Keyboard capture is off so the page's own inputs keep working; scenes
// receive keys through the focused stage element instead (see cameraRig).
// Phaser's RESIZE mode only re-measures on window resize. The stage also changes size when its tab is shown,
// the panel reflows or the phone rotates, so follow the element itself; otherwise the canvas keeps a stale
// width (an empty band at the right, or a stretched picture).
export function trackParentSize(game, parent) {
  const apply = () => { const w = Math.round(parent.clientWidth), h = Math.round(parent.clientHeight); if (w > 0 && h > 0 && (w !== game.scale.width || h !== game.scale.height)) game.scale.resize(w, h); else refitIfCollapsed(game, parent); };
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(apply); ro.observe(parent); game.events.once('destroy', () => ro.disconnect()); }
  apply();
}
// A scene whose stage is hidden (another page shown, e.g. back on the atlas), detached or in a background tab
// must not keep rendering: a second WebGL loop stalled the atlas's 3D terrain to ~1 fps (task #7). The loop
// sleeps while its stage is not visible and wakes when it is shown again; scene state is untouched.
export function stageVisible(parent, doc = globalThis.document) {
  return !!parent?.isConnected && !doc?.hidden && parent.getClientRects().length > 0 && parent.clientWidth > 0 && parent.clientHeight > 0;
}
// Lane 39-QA: a visible stage whose game has collapsed to 0x0 (seen after leaving the Grand Library a second time:
// the canvas stayed empty because the ResizeObserver never fires when the stage itself keeps its size, and apply()
// refuses a 0 measure) is measured again. Only a degenerate game is touched, so a normal layout is never resized here.
export function refitIfCollapsed(game, parent) {
  const sc = game?.scale; if (!sc) return false;
  const w = Math.round(parent?.clientWidth ?? 0), h = Math.round(parent?.clientHeight ?? 0);
  if (!(w > 0 && h > 0) || (sc.width > 0 && sc.height > 0 && game.canvas?.width !== 0)) return false;
  sc.resize(w, h); return true;
}
// Lane 57: the game's size must follow its stage. A ResizeObserver callback can land while the canvas itself still holds
// the stage at its old width, so the game kept 430x255 in a 734-px stage (measured: the room drew in the top-left corner
// with the rest blank). Whenever the stage is visible and measures differently from the game, resize the game.
export function refitToStage(game, parent) {
  const sc = game?.scale; if (!sc) return false;
  const w = Math.round(parent?.clientWidth ?? 0), h = Math.round(parent?.clientHeight ?? 0);
  if (!(w > 0 && h > 0) || (Math.round(sc.width) === w && Math.round(sc.height) === h)) return false;
  sc.resize(w, h); return true;
}
// Why a stage would show nothing, or null when it will draw: no game, a collapsed canvas, or the wanted scene not running.
export function drawProblem(game, wanted) {
  if (!game) return 'no-game';
  const c = game.canvas;
  if (!c || !c.width || !c.height || !(game.scale?.width > 0)) return 'canvas-0x0';
  if (game.loop && game.loop.running === false) return 'loop-stopped';
  if (!game.scene?.isActive(wanted)) return 'scene-not-running:' + wanted;
  return null;
}
export function syncLoopToStage(game, parent, doc = globalThis.document) {
  const loop = game?.loop; if (!loop) return false;
  const show = stageVisible(parent, doc);
  if (show) { refitIfCollapsed(game, parent); refitToStage(game, parent); }
  // Phaser's TimeStep has no `sleeping` property (measured: undefined), only `running`; reading `sleeping` meant a loop
  // put to sleep while the stage was briefly hidden never woke again (frozen last frame: black or olive stage).
  const asleep = loop.sleeping ?? loop.running === false;
  if (!show && !asleep) loop.sleep(); else if (show && asleep) loop.wake();
  return show;
}
export function sleepWhenHidden(game, parent) {
  const sync = () => syncLoopToStage(game, parent);
  const timer = setInterval(sync, 500), onVis = () => sync();
  document.addEventListener('visibilitychange', onVis);
  game.events.once('destroy', () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); });
  sync();
}
export async function createGame(parent, scenes, {background = '#3c4a2c'} = {}) {
  const Phaser = await loadPhaser();
  return new Promise((resolve, reject) => {
    let game;
    try {
      game = new Phaser.Game({
        type: Phaser.AUTO, parent, backgroundColor: background, pixelArt: false, antialias: true, roundPixels: true,
        scale: {mode: Phaser.Scale.RESIZE, width: parent.clientWidth || 360, height: parent.clientHeight || 320},
        input: {keyboard: false, activePointers: 3}, audio: {noAudio: true}, banner: false,
        fps: {target: 60, smoothStep: true}, scene: scenes,
        callbacks: {postBoot: g => { trackParentSize(g, parent); sleepWhenHidden(g, parent); resolve(g); }},
      });
    } catch (e) { reject(e); }
    setTimeout(() => reject(new Error('the game engine did not start')), 15000);
  });
}

// Tile sheets stay crisp (nearest-neighbour); everything else, text included, renders smoothly.
export function loadSheets(scene, sheets) {
  for (const [key, url] of Object.entries(sheets)) if (!scene.textures.exists(key)) scene.load.spritesheet(key, url, {frameWidth: TILE, frameHeight: TILE});
  scene.load.once('complete', () => { for (const key of Object.keys(sheets)) scene.textures.get(key)?.setFilter(PhaserLib.Textures.FilterMode.NEAREST); });
}

// One-pixel textures for particles, generated once per game.
export function ensureDots(scene) {
  if (scene.textures.exists('io-dot')) return;
  const g = scene.make.graphics({x: 0, y: 0}, false);
  g.fillStyle(0xffffff, 1).fillCircle(3, 3, 3).generateTexture('io-dot', 6, 6);
  g.clear().fillStyle(0xffffff, 1).fillRect(0, 0, 1, 6).generateTexture('io-drop', 1, 6);
  g.destroy();
}

// Camera: drag to pan, pinch or wheel to zoom, keys when the stage has focus. `onTap(worldX, worldY)` fires
// for taps that were not drags (game objects get their own pointer events first).
export function cameraRig(scene, stage, {width, height, minZoom, maxZoom = 6, onKey} = {}) {
  const cam = scene.cameras.main;
  const fits = () => width * cam.zoom <= cam.width && height * cam.zoom <= cam.height;
  let bounded = null; // a world smaller than the view floats in its centre; a larger one is clamped
  const bound = () => { const f = fits(); if (f) cam.centerOn(width / 2, height / 2); if (f === bounded) return; bounded = f; f ? cam.removeBounds() : cam.setBounds(0, 0, width, height); };
  bound(); cam.setRoundPixels(true); scene.events.on('update', bound); scene.events.once('shutdown', () => scene.events.off('update', bound));
  const fitZoom = () => Math.max(Math.min(cam.width / width, cam.height / height), 0.5);
  const lo = () => (typeof minZoom === 'function' ? minZoom() : minZoom) ?? fitZoom();
  const clampZoom = z => Math.max(lo(), Math.min(maxZoom, z));
  let dragging = false, start = null, pinch = null;
  scene.input.on('pointerdown', p => { start = {x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY}; dragging = false; });
  scene.input.on('pointermove', p => {
    const [a, b] = [scene.input.pointer1, scene.input.pointer2];
    if (a?.isDown && b?.isDown) {
      const d = Phaser2.dist(a, b); if (!pinch) pinch = {d, z: cam.zoom};
      cam.setZoom(clampZoom(pinch.z * d / pinch.d)); dragging = true; return;
    }
    pinch = null;
    if (!p.isDown || !start) return;
    if (Math.abs(p.x - start.x) + Math.abs(p.y - start.y) > 6) dragging = true;
    if (dragging) cam.setScroll(start.sx - (p.x - start.x) / cam.zoom, start.sy - (p.y - start.y) / cam.zoom);
  });
  scene.input.on('pointerup', () => { pinch = null; setTimeout(() => { dragging = false; }, 0); });
  scene.input.on('wheel', (p, objs, dx, dy) => { const before = cam.getWorldPoint(p.x, p.y); cam.setZoom(clampZoom(cam.zoom * (dy > 0 ? 1 / 1.15 : 1.15))); const after = cam.getWorldPoint(p.x, p.y); cam.scrollX += before.x - after.x; cam.scrollY += before.y - after.y; });
  const key = e => {
    if (onKey?.(e)) { e.preventDefault(); return; }
    const step = 48 / cam.zoom, pan = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[e.key];
    if (pan) { cam.scrollX += pan[0]; cam.scrollY += pan[1]; e.preventDefault(); }
    if (e.key === '+' || e.key === '=') { cam.setZoom(clampZoom(cam.zoom * 1.2)); e.preventDefault(); }
    if (e.key === '-') { cam.setZoom(clampZoom(cam.zoom / 1.2)); e.preventDefault(); }
  };
  stage.addEventListener('keydown', key);
  scene.events.once('shutdown', () => stage.removeEventListener('keydown', key));
  const rig = {cam, get dragging() { return dragging; }, fit(z) { const tiles = Math.min(48, Math.max(24, cam.width / 22)); cam.setZoom(clampZoom(z ?? cam.width / (TILE * tiles))); }, clampZoom}; // fit: ~24 tiles across a phone, up to 48 on a desktop
  const onResize = () => cam.setZoom(clampZoom(cam.zoom)); scene.scale.on('resize', onResize); scene.events.once('shutdown', () => scene.scale.off('resize', onResize));
  return rig;
}
const Phaser2 = {dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y)};

// A character that walks a list of tile cells, bobbing as it steps and facing where it goes.
export function walker(scene, sprite, cells, {speed = 28, loop = true, onArrive} = {}) {
  let i = 0, dir = 1, tween = null, stopped = false;
  const step = () => {
    if (stopped || !sprite.active) return;
    if (cells.length < 2) { onArrive?.(); return; }
    const n = i + dir;
    if (n >= cells.length || n < 0) { if (!loop) { bob.stop(); sprite.setScale(1); onArrive?.(); return; } dir = -dir; tween = null; scene.time.delayedCall(600 + Math.random() * 1600, step); return; }
    const [x, y] = cells[n];
    sprite.setFlipX(x * TILE + TILE / 2 < sprite.x);
    tween = scene.tweens.add({targets: sprite, x: x * TILE + TILE / 2, y: y * TILE + TILE - 2, duration: 1000 * TILE / speed, onComplete: () => { i = n; sprite.setDepth(sprite.y); step(); }});
  };
  const bob = scene.tweens.add({targets: sprite, scaleY: {from: 1, to: 0.9}, duration: 180, yoyo: true, repeat: -1});
  step();
  return {stop() { stopped = true; tween?.stop(); bob.stop(); sprite.setScale(1); }, retarget(newCells, opts = {}) { stopped = true; tween?.stop(); bob.stop(); return walker(scene, sprite, newCells, {...opts, loop: false}); }};
}

// Weather and fire that follow what the simulation reports.
export function weather(scene, kind) {
  if (!kind) return null;
  ensureDots(scene);
  const em = kind === 'rain'
    ? scene.add.particles(0, -10, 'io-drop', {x: {min: -300, max: 2400}, speedY: {min: 380, max: 520}, speedX: -60, lifespan: 1400, quantity: 3, frequency: 30, alpha: {start: .55, end: .2}, tint: 0xbcd0e0})
    : scene.add.particles(0, -10, 'io-dot', {x: {min: -300, max: 2400}, speedY: {min: 25, max: 60}, speedX: {min: -20, max: 20}, lifespan: 9000, quantity: 1, frequency: 60, scale: {min: .25, max: .6}, alpha: .85});
  em.setScrollFactor(0).setDepth(1e6);
  return em;
}
export function chimneySmoke(scene, x, y) {
  ensureDots(scene);
  return scene.add.particles(x, y, 'io-dot', {speedY: {min: -14, max: -22}, speedX: {min: -4, max: 6}, lifespan: 2600, frequency: 260, scale: {start: .7, end: 2.2}, alpha: {start: .45, end: 0}, tint: 0xdedad2}).setDepth(1e5);
}
export function hearthFire(scene, x, y) {
  ensureDots(scene);
  return scene.add.particles(x, y, 'io-dot', {speedY: {min: -18, max: -40}, speedX: {min: -8, max: 8}, lifespan: 700, frequency: 40, scale: {start: 1.1, end: .2}, alpha: {start: .9, end: 0}, tint: [0xffd060, 0xf08a2a, 0xd8461e]}).setDepth(1e5);
}

// Load time from mount to first frame, frames per second, JS heap where exposed, object count.
export function metrics(game, started) {
  const m = {engine: 'phaser ' + (PhaserLib?.VERSION ?? ''), renderer: null, loadMs: null, fps: null, heapMB: null, objects: 0};
  m.renderer = game.config.renderType === PhaserLib.WEBGL ? 'webgl' : 'canvas';
  game.events.once('poststep', () => { m.loadMs = Math.round(performance.now() - started); });
  const timer = setInterval(() => {
    if (!game.isRunning && game.isBooted === false) return clearInterval(timer);
    m.fps = Math.round(game.loop.actualFps);
    m.heapMB = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    m.objects = game.scene.getScenes(true).reduce((n, s) => n + s.children.length, 0);
    globalThis.__ioSettlementMetrics = {...m};
  }, 2000);
  game.events.once('destroy', () => clearInterval(timer));
  globalThis.__ioSettlementMetrics = m;
  return m;
}
