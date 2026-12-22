// Character-centric wardrobe & approved-art contract tests (Gravity).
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
  paintTabardArms,
} from '../paperdoll.js';

function mockCtx() {
  const ops = [];
  const noop = name => (...args) => ops.push([name, ...args]);
  return {
    ops,
    save: noop('save'), restore: noop('restore'), translate: noop('translate'), scale: noop('scale'), rotate: noop('rotate'),
    beginPath: noop('beginPath'), closePath: noop('closePath'), moveTo: noop('moveTo'), lineTo: noop('lineTo'),
    quadraticCurveTo: noop('quadraticCurveTo'), ellipse: noop('ellipse'), arc: noop('arc'), rect: noop('rect'),
    fill: noop('fill'), stroke: noop('stroke'), clip: noop('clip'), fillRect: noop('fillRect'),
    strokeRect: noop('strokeRect'), clearRect: noop('clearRect'), drawImage: noop('drawImage'),
  };
}

test('NO_STICK_FIGURES is true, DEV_ART is false, and LAYER_SPEC covers all 12 slots / 30 items', () => {
  assert.equal(NO_STICK_FIGURES, true);
  assert.equal(DEV_ART, false);
  assert.deepEqual(FRAME, {w: 96, h: 128});
  assert.deepEqual(Object.keys(LAYER_SPEC).sort(), [...SLOTS].sort());
  for (const [type, item] of Object.entries(WARDROBE)) {
    assert.ok(LAYER_SPEC[item.slot]?.parts.includes(item.look.part), `${type} missing from LAYER_SPEC`);
  }
  assert.equal(new Set(LAYER_ORDER).size, LAYER_ORDER.length);
  assert.equal(KNIGHT46_LAYER_MAP.main.testOnly, true);
  assert.equal(KNIGHT46_LAYER_MAP.off.testOnly, true);
});

test('test-only sword/shield props default to OFF in classifyAppearanceLayers and drawFigure', () => {
  const ap = {
    worn: {
      head: {type: 'nasal_helm', name: 'Nasal helm', part: 'nasal', mat: 'steel'},
      torso: {type: 'coat_of_plates', name: 'Coat of plates', part: 'plates', mat: 'steel'},
      main: {type: 'arming_sword', name: 'Arming sword', part: 'sword', mat: 'steel'},
      off: {type: 'heater_shield', name: 'Heater shield', part: 'heater', mat: 'wood', heraldic: false},
    },
  };
  const offAudit = classifyAppearanceLayers(ap, {knightActive: true});
  assert.equal(offAudit.main.mode, 'test-only-gated-off');
  assert.equal(offAudit.off.mode, 'test-only-gated-off');
  assert.equal(offAudit.torso.mode, 'fused-read-only');

  const onAudit = classifyAppearanceLayers(ap, {knightActive: true, allowTestOnlyProps: true});
  assert.equal(onAudit.main.mode, 'independent-layer');
  assert.equal(onAudit.off.mode, 'independent-layer');

  const fakeSheet = {width: 960, height: 1680};
  const kit = {
    spec: {frame: [160, 280], footY: 266, cols: 6, walkFrames: 6, rows: ['idle-front', 'idle-3q', 'idle-side', 'walk-front', 'walk-3q', 'walk-side']},
    fw: 160, fh: 280,
    sheets: {body: fakeSheet, 'body-mask': fakeSheet, sword: fakeSheet, shield: fakeSheet, 'shield-mask': fakeSheet},
    boxes: {body: {}, shield: {}},
    cache: new Map([['body|none|tex2', fakeSheet], ['shield|none|tex2', fakeSheet]]),
    doc: {createElement: () => ({width: 0, height: 0, getContext: () => mockCtx()})},
  };
  const rOff = drawFigure(mockCtx(), ap, {knightKit: kit});
  assert.equal(rOff.kind, 'approved-knight');
  assert.equal(rOff.sword, false);
  assert.equal(rOff.shield, false);

  const rOn = drawFigure(mockCtx(), ap, {knightKit: kit, allowTestOnlyProps: true});
  assert.equal(rOn.sword, true);
  assert.equal(rOn.shield, true);

  assert.equal(drawFigure(mockCtx(), {worn: {torso: {part: 'tunic', mat: 'wool'}}}, {knightKit: kit}).kind, 'crest-fallback');
  assert.equal(drawCrestFallback(mockCtx(), {worn: {}}, {portrait: {width: 320, height: 320}}).kind, 'approved-portrait');

  // Clothed base character path (re Rowan 7939002181): unequipped or tunic-clad renders base attire + layered transparent slots, never plate knight
  const fakeLayerSheet = {width: 160, height: 280};
  const baseKit = {
    spec: {frame: [160, 280], footY: 266, cols: 1, rows: ['idle-3q']},
    fw: 160, fh: 280,
    base: fakeLayerSheet,
    layers: {
      'cloak:cloak': {sheet: fakeLayerSheet, slot: 'cloak', part: 'cloak', z: 2, transparent: true},
      'torso:gambeson': {sheet: fakeLayerSheet, slot: 'torso', part: 'gambeson', z: 13, transparent: true},
      'main:sword': {sheet: fakeLayerSheet, slot: 'main', part: 'sword', z: 26, transparent: true, testOnly: true},
    },
  };
  const rEmpty = drawFigure(mockCtx(), {worn: {}}, {knightKit: kit, baseKit});
  assert.equal(rEmpty.kind, 'approved-base-character');
  assert.deepEqual(rEmpty.drawnLayers, []);

  const rLayered = drawFigure(mockCtx(), {worn: {cloak: {part: 'cloak'}, torso: {part: 'gambeson'}, main: {part: 'sword'}}}, {knightKit: kit, baseKit});
  assert.equal(rLayered.kind, 'approved-base-character');
  assert.deepEqual(rLayered.drawnLayers, ['cloak', 'torso']);
  assert.deepEqual(rLayered.unlayeredEquipped, ['main']);
});

test('paintTabardArms refuses cross division and softens flat yellow gold to antique textile dye', () => {
  const ctxCross = mockCtx();
  assert.equal(paintTabardArms(ctxCross, {division: 'cross', colours: {field: '#d4a93a', other: '#2b4f8c'}}, 40, 60).neutral, true);
  const ctxOr = mockCtx();
  const res = paintTabardArms(ctxOr, {division: 'plain', charge: 'none', colours: {field: '#d4a93a', other: '#2b4f8c'}}, 40, 60);
  assert.equal(res.neutral, false);
  assert.ok(ctxOr.ops.length > 5, 'woven textile shading ops applied');
  for (const anim of Object.keys(ANIMS)) assert.equal(typeof pose(anim, 0.5, 'sword').bob, 'number');
  assert.equal(isKnightLook({worn: {torso: {part: 'tunic', mat: 'wool'}}}), false);
});

test('wardrobe-ui removes developer labels, uses character-centric layout, collapsible mobile drawer, and authority', () => {
  const src = readFileSync(new URL('../wardrobe-ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Sword layer:|Shield layer:|Body\/helm:|fused on knight|stick-figure|DEV_ART|drawFigureProcedural/i);
  assert.match(src, /ioWArena/);
  assert.match(src, /ioWDrawerToggle/);
  assert.match(src, /ioWFilters/);
  assert.match(src, /Preview — Not Equipped/);
  assert.match(src, /Escape/);
  assert.match(src, /await call\('\/wardrobe', body\);\s*await load\(\)/);
});
