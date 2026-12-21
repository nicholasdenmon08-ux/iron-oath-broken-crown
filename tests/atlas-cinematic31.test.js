// Lane #31 cinematic atlas: all six kingdom names and regional settlement glyphs that change with scale. Display only: these never touch coordinates, saves or visibility.
import test from 'node:test';
import assert from 'node:assert/strict';
import {GLYPH_STYLE, GLYPH_TIERS, glyphShapes, glyphImage, glyphId, SETTLEMENT_GLYPHS, REALM_LABEL_SIDES, realmShifts, placeLabels} from '../atlas-client.js';
import {STYLES, KINGDOMS} from '../regional-styles.js';

test('regional glyphs: the six kingdoms building traditions from regional-styles.js, never from ancestry', () => {
  assert.deepEqual(Object.keys(GLYPH_STYLE).sort(), [...KINGDOMS].sort());
  for (const k of KINGDOMS) {
    const g = GLYPH_STYLE[k], s = STYLES[k];
    assert.ok([s.tile?.[0], s.slate?.[0], s.shingle?.[0], s.reed?.[0], s.thatch?.[0], s.plaster?.[0]].includes(g.roof), k + ' roof from its palette');
    assert.ok([s.plaster?.[0], s.timber?.[0], s.stone?.[0]].includes(g.wall), k + ' wall from its palette');
    assert.equal(g.stone, s.stone[0], k + ' stone');
  }
  assert.equal(GLYPH_STYLE.Yamamah.form, 'flat'); // canon: flat roofs, never pitched
  assert.ok(STYLES.Yamamah.roofs.flat > .5);
  assert.equal(GLYPH_STYLE.Northreach.form, 'steep');
  for (const k of ['Valewood', 'Dunmere']) assert.equal(GLYPH_STYLE[k].defence, 'palisade');
  assert.match(STYLES.Valewood.defences, /palisade/); assert.match(STYLES.Dunmere.defences, /palisade/); assert.match(STYLES.Yamamah.defences, /mudbrick/);
});

test('settlement models change with scale: far and near drawings for every type, swapped by zoom', () => {
  assert.deepEqual(Object.keys(GLYPH_TIERS).sort(), [...SETTLEMENT_GLYPHS].sort());
  for (const type of SETTLEMENT_GLYPHS) for (const style of Object.keys(GLYPH_STYLE)) {
    const far = glyphShapes(type, 0, style), near = glyphShapes(type, 1, style);
    assert.ok(far.length >= 1 && near.length > far.length, type + '/' + style + ': the near drawing is richer');
    for (const sh of [...far, ...near]) for (const [x, y] of sh.pts ?? [[sh.x, sh.y]]) assert.ok(x >= 0 && x <= 64 && y >= 0 && y <= 64, 'inside the 64 px glyph');
  }
  assert.equal(glyphShapes('village', 0, 'Ashford')[0].k, 'dot', 'a hamlet is a dot');
  assert.notDeepEqual(glyphShapes('city', 1, 'Yamamah'), glyphShapes('city', 1, 'Northreach'), 'regional silhouettes differ');
  assert.equal(glyphId('city', 1, 'Westmark'), 'g-city-1-Westmark');
  // the MapLibre expression: one top-level zoom step, approved landmark sprites first
  const e = glyphImage(3), s = JSON.stringify(e);
  assert.equal(e[0], 'step'); assert.deepEqual(e[1], ['zoom']);
  assert.equal(s.split('"zoom"').length - 1, 1, 'zoom only at the top level');
  assert.deepEqual(e[2].slice(0, 3), ['case', ['has', 'sprite'], ['image', ['get', 'sprite']]], 'the sprite only where a feature has one (image of a missing property is an error)');
  const stops = e.filter((_, i) => i >= 3 && i % 2 === 1); assert.deepEqual(stops, [...new Set(Object.values(GLYPH_TIERS))].sort((a, b) => a - b).map(d => +(3 + d).toFixed(3)));
  assert.match(JSON.stringify(e.at(-1)), /"city","1"/); assert.match(JSON.stringify(e[2]), /"city","0"/);
});

test('kingdom names: a label blocked by a control moves beside its heartland instead of disappearing', () => {
  assert.equal(REALM_LABEL_SIDES[0], 'center');
  const realm = {id: 'realm-0', x: 200, y: 120, w: 160, h: 24, priority: 0, sides: REALM_LABEL_SIDES, gap: 2};
  const hud = {l: 60, t: 90, r: 190, b: 140}; // a HUD panel over part of the heartland
  const pick = placeLabels([realm], {width: 1000, height: 600, obstacles: [hud], pad: 4});
  assert.ok(pick.get('realm-0'), 'still named'); assert.notEqual(pick.get('realm-0').side, 'center');
  // a control over the whole heartland: the name walks clear of it instead of vanishing
  const big = {l: 60, t: 60, r: 330, b: 200}, r2 = {...realm, shifts: realmShifts(160, 24)}, p2 = placeLabels([r2], {width: 1000, height: 600, obstacles: [big], pad: 4}).get('realm-0');
  assert.ok(p2 && p2.shift, 'named beside the control'); assert.ok(Math.hypot(...p2.shift) <= 3 * Math.hypot(160 * .4, 24 * 1.4) + 1, 'and stays near its heartland');
  assert.equal(placeLabels([{...realm, sides: ['center']}], {width: 1000, height: 600, obstacles: [big]}).get('realm-0'), null, 'without shifts it was dropped');
  // six kingdoms on a phone-sized map all fit when the labels are compact
  const six = [[60, 120], [190, 110], [320, 120], [60, 300], [190, 300], [320, 300]].map(([x, y], i) => ({id: 'realm-' + i, x, y, w: 100, h: 16, priority: i, sides: REALM_LABEL_SIDES, gap: 2}));
  const p6 = placeLabels(six, {width: 390, height: 700, obstacles: [], pad: 4});
  assert.equal([...p6.values()].filter(Boolean).length, 6);
});
