// Layered 2D paper-doll & wardrobe UI contract tests (Gravity).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SLOTS, WARDROBE} from '../apparel.js';
import {
  DEV_ART,
  FRAME,
  ANIMS,
  LAYER_ORDER,
  LAYER_SPEC,
  classifyAppearanceLayers,
  pose,
  drawFigure,
  drawFigureProcedural,
} from '../paperdoll.js';

function mockCtx() {
  const ops = [];
  const noop = name => (...args) => ops.push([name, args.length]);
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
    roundRect: noop('roundRect'),
    fill: noop('fill'),
    stroke: noop('stroke'),
    clip: noop('clip'),
    fillRect: noop('fillRect'),
    strokeRect: noop('strokeRect'),
    clearRect: noop('clearRect'),
  };
}

test('LAYER_SPEC covers every canonical apparel slot and every WARDROBE part id', () => {
  assert.equal(DEV_ART, true);
  assert.deepEqual(FRAME, {w: 96, h: 128});
  assert.deepEqual(Object.keys(LAYER_SPEC).sort(), [...SLOTS].sort());
  for (const [type, item] of Object.entries(WARDROBE)) {
    const spec = LAYER_SPEC[item.slot];
    assert.ok(spec, `missing spec for ${type}`);
    assert.ok(spec.parts.includes(item.look.part), `${type}: part ${item.look.part} not in LAYER_SPEC.${item.slot}.parts`);
    assert.equal(spec.interchangeable, true);
    assert.equal(spec.fused, false);
  }
  assert.ok(LAYER_ORDER.length >= 20);
  assert.equal(new Set(LAYER_ORDER).size, LAYER_ORDER.length, 'no duplicate layer ids');
});

test('classifyAppearanceLayers refuses fused sheets claiming interchangeable slots', () => {
  const ap = {
    worn: {
      head: {type: 'nasal_helm', name: 'Nasal helm', part: 'nasal', mat: 'steel'},
      torso: {type: 'coat_of_plates', name: 'Coat of plates', part: 'plates', mat: 'steel'},
      main: {type: 'arming_sword', name: 'Arming sword', part: 'sword', mat: 'steel'},
    },
  };
  const audited = classifyAppearanceLayers(ap, {
    assetLayers: {
      head: {layerMode: 'fused', interchangeable: true},
      torso: {layerMode: 'fused', interchangeable: false},
      main: {layerMode: 'independent', transparent: true},
      off: {layerMode: 'independent', transparent: false},
    },
  });
  assert.equal(audited.head.mode, 'fused-blocked');
  assert.equal(audited.head.interchangeable, false);
  assert.equal(audited.torso.mode, 'fused-read-only');
  assert.equal(audited.main.mode, 'independent-layer');
  assert.equal(audited.main.interchangeable, true);
  assert.equal(audited.off.mode, 'portrait-fallback');
  assert.equal(audited.feet.mode, 'empty');
});

test('drawFigure renders all 30 canonical wardrobe items cleanly without throwing', () => {
  assert.equal(typeof drawFigureProcedural, 'function');
  const full = {
    identity: {skin: [25, 40, 60], hair: [25, 40, 25], eyes: [30, 40, 25], beard: 1, hairStyle: 1, face: 1, jaw: 1},
    body: {age: 68, stage: 'elder', build: 'broad', height: 1.02, stoop: 0.05},
    dress: {cloth: '#2b4f8c', trim: '#d4a93a', fur: true},
    heraldry: {colours: {field: '#2b4f8c', other: '#e8e4d8'}, division: 'chevron', charge: 'star'},
    worn: {},
  };
  for (const [type, item] of Object.entries(WARDROBE)) {
    const ctx = mockCtx();
    full.worn = {[item.slot]: {type, name: item.name, part: item.look.part, mat: item.look.mat, heraldic: !!item.heraldic, storied: type === 'arming_sword'}};
    const anim = item.slot === 'mount' ? 'mounted' : 'idle';
    drawFigure(ctx, full, {anim, t: 0.25, x: 48, y: 116, scale: 1});
    assert.ok(ctx.ops.length > 25, `${type} produced draw ops`);
  }
  for (const anim of Object.keys(ANIMS)) {
    const p = pose(anim, 0.5, 'sword');
    assert.equal(typeof p.bob, 'number');
  }
});

test('wardrobe-ui hides dev animation controls by default and preserves #46 compatibility', () => {
  const src = readFileSync(new URL('../wardrobe-ui.js', import.meta.url), 'utf8');
  assert.match(src, /showDevAnims\s*=\s*false/);
  assert.match(src, /Preview only — not equipped/);
  assert.match(src, /aria-pressed/);
  assert.match(src, /Escape/);
  assert.match(src, /prefers-reduced-motion/);
  assert.match(src, /classifyAppearanceLayers/);
  // Must remain strictly authoritative (POST /wardrobe then reload GET /wardrobe)
  assert.match(src, /await call\('\/wardrobe', body\);\s*await load\(\)/);
});
