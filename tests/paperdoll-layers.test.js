// Approved-art & zero-stick-figure wardrobe contract tests (Gravity).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SLOTS, WARDROBE} from '../apparel.js';
import {
  DEV_ART,
  NO_STICK_FIGURES,
  FRAME,
  ANIMS,
  LAYER_ORDER,
  LAYER_SPEC,
  KNIGHT46_LAYER_MAP,
  isKnightLook,
  classifyAppearanceLayers,
  pose,
  drawFigure,
  drawCrestFallback,
  drawKnightSprite2D,
} from '../paperdoll.js';

function mockCtx() {
  const ops = [];
  const noop = name => (...args) => ops.push([name, ...args]);
  return {
    ops,
    save: noop('save'),
    restore: noop('restore'),
    translate: noop('translate'),
    scale: noop('scale'),
    rotate: noop('rotate'),
    beginPath: noop('beginPath'),
    closePath: noop('closePath'),
    moveTo: noop('moveTo'),
    lineTo: noop('lineTo'),
    quadraticCurveTo: noop('quadraticCurveTo'),
    ellipse: noop('ellipse'),
    arc: noop('arc'),
    rect: noop('rect'),
    fill: noop('fill'),
    stroke: noop('stroke'),
    clip: noop('clip'),
    fillRect: noop('fillRect'),
    strokeRect: noop('strokeRect'),
    clearRect: noop('clearRect'),
    drawImage: noop('drawImage'),
  };
}

test('NO_STICK_FIGURES is true, DEV_ART is false, and LAYER_SPEC covers all 12 slots / 30 items', () => {
  assert.equal(NO_STICK_FIGURES, true);
  assert.equal(DEV_ART, false);
  assert.deepEqual(FRAME, {w: 96, h: 128});
  assert.deepEqual(Object.keys(LAYER_SPEC).sort(), [...SLOTS].sort());
  for (const [type, item] of Object.entries(WARDROBE)) {
    const spec = LAYER_SPEC[item.slot];
    assert.ok(spec && spec.parts.includes(item.look.part), `${type} missing from LAYER_SPEC`);
  }
  assert.equal(new Set(LAYER_ORDER).size, LAYER_ORDER.length);
  assert.equal(KNIGHT46_LAYER_MAP.torso.layerMode, 'fused');
  assert.equal(KNIGHT46_LAYER_MAP.main.layerMode, 'independent');
  assert.equal(KNIGHT46_LAYER_MAP.off.layerMode, 'independent');
});

test('isKnightLook requires plate, or mail with a helm; civilians stay non-knights', () => {
  assert.equal(isKnightLook({worn: {torso: {part: 'plates', mat: 'steel'}}}), true);
  assert.equal(isKnightLook({worn: {torso: {part: 'hauberk', mat: 'mail'}, head: {part: 'nasal', mat: 'steel'}}}), true);
  assert.equal(isKnightLook({worn: {torso: {part: 'hauberk', mat: 'mail'}}}), false);
  assert.equal(isKnightLook({worn: {torso: {part: 'tunic', mat: 'wool'}}}), false);
  assert.equal(isKnightLook({worn: {}}), false);
});

test('classifyAppearanceLayers honestly labels fused knight body vs independent weapon/shield', () => {
  const ap = {
    worn: {
      head: {type: 'nasal_helm', name: 'Nasal helm', part: 'nasal', mat: 'steel'},
      torso: {type: 'coat_of_plates', name: 'Coat of plates', part: 'plates', mat: 'steel'},
      main: {type: 'arming_sword', name: 'Arming sword', part: 'sword', mat: 'steel'},
      off: {type: 'heater_shield', name: 'Heater shield', part: 'heater', mat: 'wood'},
    },
  };
  const active = classifyAppearanceLayers(ap, {knightActive: true});
  assert.equal(active.head.mode, 'fused-read-only');
  assert.equal(active.torso.mode, 'fused-read-only');
  assert.equal(active.main.mode, 'independent-layer');
  assert.equal(active.off.mode, 'independent-layer');

  const blocked = classifyAppearanceLayers(ap, {assetLayers: {head: {layerMode: 'fused', interchangeable: true}}});
  assert.equal(blocked.head.mode, 'fused-blocked');
  assert.equal(blocked.head.interchangeable, false);
});

test('drawFigure uses approved knight sprites for knights with equipped-only sword/shield, crest/portrait fallback otherwise', () => {
  const fakeSheet = {width: 960, height: 1680};
  const kit = {
    spec: {frame: [160, 280], footY: 266, cols: 6, walkFrames: 6, rows: ['idle-front', 'idle-3q', 'idle-side', 'walk-front', 'walk-3q', 'walk-side']},
    fw: 160,
    fh: 280,
    sheets: {body: fakeSheet, 'body-mask': fakeSheet, sword: fakeSheet, shield: fakeSheet, 'shield-mask': fakeSheet},
    boxes: {body: {}, shield: {}},
    cache: new Map([['body|none', fakeSheet], ['shield|none', fakeSheet]]),
    doc: {createElement: () => ({width: 0, height: 0, getContext: () => mockCtx()})},
  };
  const ctx1 = mockCtx();
  const r1 = drawFigure(ctx1, {worn: {torso: {part: 'plates', mat: 'steel'}, main: {part: 'sword', mat: 'steel'}, off: {part: 'heater', mat: 'wood', heraldic: false}}}, {knightKit: kit});
  assert.equal(r1.kind, 'approved-knight');
  assert.equal(r1.sword, true);
  assert.equal(r1.shield, true);

  const ctx2 = mockCtx();
  const r2 = drawFigure(ctx2, {worn: {torso: {part: 'plates', mat: 'steel'}}}, {knightKit: kit});
  assert.equal(r2.kind, 'approved-knight');
  assert.equal(r2.sword, false);
  assert.equal(r2.shield, false);

  // Non-knight NEVER renders as knight even when kit is available!
  const ctx3 = mockCtx();
  const r3 = drawFigure(ctx3, {worn: {torso: {part: 'tunic', mat: 'wool'}}}, {knightKit: kit});
  assert.equal(r3.kind, 'crest-fallback');

  // Approved portrait fallback when provided for non-knight
  const ctx4 = mockCtx();
  const r4 = drawCrestFallback(ctx4, {worn: {}}, {portrait: {width: 320, height: 320}});
  assert.equal(r4.kind, 'approved-portrait');

  for (const anim of Object.keys(ANIMS)) {
    assert.equal(typeof pose(anim, 0.5, 'sword').bob, 'number');
  }
});

test('wardrobe-ui enforces no stick figures, truthful fused label, mobile slot button wrap, and authority', () => {
  const src = readFileSync(new URL('../wardrobe-ui.js', import.meta.url), 'utf8');
  assert.match(src, /Preview only — not equipped/);
  assert.match(src, /body\/helm are fused/);
  assert.match(src, /no stick-figure placeholder/);
  assert.match(src, /aria-pressed/);
  assert.match(src, /Escape/);
  assert.match(src, /\.ioWSlot button\{display:block/);
  assert.match(src, /await call\('\/wardrobe', body\);\s*await load\(\)/);
  assert.doesNotMatch(src, /drawFigureProcedural/);
});
