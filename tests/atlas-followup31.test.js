// Lane #31 follow-up (Rowan, mailbox 7905164347): smooth realm tint at the painted coast, phone continent names by
// priority and collision with the selected and nearby capitals always named, Yamamah glyph contrast. Display only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tintPixels, namePriority, keyCapitals, nameSpacing, placeLabels, GLYPH_STYLE, glyphShapes} from '../atlas-client.js';
import {STYLES} from '../regional-styles.js';

test('realm tint: soft gradient between realms on the cell edge, no cells; stops at the painted coast', () => {
  const cols = 10, rows = 4, scale = 4, grid = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) grid[j * cols + i] = i < 1 ? 0 : i < 5 ? 1 : 2;
  const colors = new Map([[1, [200, 0, 0]], [2, [0, 0, 200]]]), {width, px} = tintPixels(grid, cols, rows, colors, new Set(), {scale});
  const row = 2 * scale, red = X => px[(row * width + X) * 4];
  // across the realm edge (cell 5 starts at x = 20 px) red falls over several pixels, centred on the edge
  const ramp = [16, 18, 20, 22, 24].map(red);
  assert.ok(ramp[0] === 200 && ramp[4] === 0, 'pure colours away from the edge');
  assert.ok(ramp[1] > ramp[2] && ramp[2] > ramp[3] && ramp[2] > 60 && ramp[2] < 140, 'blended at the edge: ' + ramp);
  // the same tint everywhere inside a realm (one alpha), never a cell pattern
  const alphas = new Set(); for (let X = 6; X < 16; X++) alphas.add(px[(row * width + X) * 4 + 3]); assert.equal(alphas.size, 1);
  // with the painted coast: no tint on painted sea, full tint up to it (no 2-league staircase)
  const sea = new Uint8Array(width * rows * scale); for (let Y = 0; Y < rows * scale; Y++) for (let X = 0; X < 3 + (Y % 3); X++) sea[Y * width + X] = 1;
  const c = tintPixels(grid, cols, rows, colors, new Set(), {scale, sea});
  for (let Y = 0; Y < rows * scale; Y++) { const edge = 3 + (Y % 3); assert.equal(c.px[(Y * width + edge - 1) * 4 + 3], 0); assert.equal(c.px[(Y * width + edge) * 4 + 3], 46, 'full tint right at the painted shore'); }
  // contested realms keep their stripes
  const st = tintPixels(grid, cols, rows, colors, new Set([2]), {scale}); assert.ok(new Set(Array.from({length: 20}, (_, X) => st.px[(row * width + 22 + X) * 4])).size > 1);
});

test('names: the selected place, then the capitals near you and the middle of the view, never dropped for type', () => {
  assert.ok(namePriority('village', 9, {selected: true}) < namePriority('city', 0, {key: true}));
  assert.ok(namePriority('city', 3, {key: true}) < namePriority('city', 0));
  assert.ok(namePriority('city', 0) < namePriority('village', 0));
  const cands = [{id: 'a', rank: 0, x: 50, y: 50}, {id: 'b', rank: 0, x: 300, y: 300}, {id: 'c', rank: 0, x: 190, y: 210}, {id: 'v', rank: 5, x: 190, y: 200}];
  assert.deepEqual([...keyCapitals(cands, {self: [40, 60], centre: [195, 205]})].sort(), ['a', 'c']);
  // a crowded phone continent: the key capital is named even where a lesser capital wanted the same space
  const big = {w: 110, h: 14, sides: ['bottom', 'top'], gap: 12};
  const key = {id: 'k', x: 100, y: 100, priority: namePriority('city', 5, {key: true}), ...big}, other = {id: 'o', x: 110, y: 104, priority: namePriority('city', 0), ...big};
  // as arrangeLabels does: key names first (clear only of the controls), then everyone else around them
  const keyPick = placeLabels([key], {width: 390, height: 600, pad: 3});
  assert.equal(keyPick.get('k').side, 'bottom', 'key capital named on its preferred side');
  const rest = placeLabels([{...other, sides: ['bottom']}], {width: 390, height: 600, pad: 8, obstacles: [keyPick.get('k').box]});
  assert.equal(rest.get('o'), null, 'the colliding lesser name waits for room');
});

test('a name never collides with its own glyph (the first capture batch showed 0 names on a phone kingdom view)', () => {
  for (const [compact, phone, band] of [[true, true, 'continent'], [false, true, 'region'], [false, true, 'local'], [false, false, 'region']]) {
    const {half, pad, gap} = nameSpacing(compact, phone, band), x = 200, y = 300;
    const own = {l: x - half, t: y - half, r: x + half, b: y + half};
    for (const side of ['bottom', 'top', 'right', 'left']) {
      const p = placeLabels([{id: 'a', x, y, w: 90, h: 14, gap, priority: 0, sides: [side]}], {width: 400, height: 600, pad, obstacles: [own]});
      assert.ok(p.get('a'), `placed on ${side} (compact ${compact}, phone ${phone})`);
    }
  }
});

test('Yamamah glyphs read on sand: a dark parapet and doorway in its own timber colour', () => {
  assert.equal(GLYPH_STYLE.Yamamah.trim, STYLES.Yamamah.timber[0]);
  for (const t of ['village', 'city']) { const fills = glyphShapes(t, 1, 'Yamamah').map(s => s.fill); assert.ok(fills.includes(STYLES.Yamamah.timber[0]), t + ' has dark trim'); }
  assert.equal(GLYPH_STYLE.Yamamah.form, 'flat');
});

test('detail tiles anti-alias the coast: shore pixels blend land and sea, inland pixels are the plain paint', async () => {
  const {tilePixels, tileBounds} = await import('../atlas-tiles.js');
  const {paintAt} = await import('../atlas-paint.js');
  const {elevation} = await import('../atlas-terrain.js');
  // the Northreach coast near canonical (207, 13), where the capture showed a staircase at local zoom
  const z = 8, n = 2 ** z, lng = (207 - 150) * .12, lat = (100 - 13) * .12, x = Math.floor((lng + 180) / 360 * n);
  const y = Math.floor((1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * n), size = 32;
  const px = tilePixels(z, x, y, size), b = tileBounds(z, x, y), ps = (b.east - b.west) / size / .12;
  let blended = 0, plain = 0, coast = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const la = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + .5) / size) / n))) * 180 / Math.PI, cx = (b.west + (b.east - b.west) * (i + .5) / size) / .12 + 150, cy = 100 - la / .12;
    const c = paintAt(cx, cy, ps).map(v => Math.floor(Math.max(0, Math.min(255, v)))), k = (j * size + i) * 3, same = c.every((v, q) => v === px[k + q]);
    const s = elevation(cx, cy) === 0, nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => { const la2 = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + dj + .5) / size) / n))) * 180 / Math.PI; return (elevation((b.west + (b.east - b.west) * (i + di + .5) / size) / .12 + 150, 100 - la2 / .12) === 0) !== s; });
    if (nb && i > 0 && j > 0 && i < size - 1 && j < size - 1) { coast++; if (!same) blended++; } else if (!nb) { if (same) plain++; else assert.fail('inland pixel changed at ' + i + ',' + j); }
  }
  assert.ok(coast > 5, 'tile crosses the coast: ' + coast);
  assert.ok(blended > coast * .5, `shore pixels blended: ${blended}/${coast}`);
  assert.ok(plain > 100);
});

test('local zoom: a name whose box collides with nothing is always placed (Dunmere 11 -> 7 regression)', async () => {
  const {nameNeedsGlyph} = await import('../atlas-client.js');
  assert.equal(nameNeedsGlyph('local'), false, 'local: named even where glyph collision dropped the glyph');
  assert.equal(nameNeedsGlyph('region'), true); assert.equal(nameNeedsGlyph('continent'), true);
  // the chief place nearest you is always named, also in a close view with no capital
  assert.deepEqual([...keyCapitals([{id: 'town', rank: 1, x: 10, y: 10}, {id: 'v', rank: 5, x: 12, y: 10}, {id: 'far', rank: 1, x: 300, y: 300}], {self: [11, 11]})], ['town']);
  // the phone local spacing is the earlier one (gap 8, keep-out 4, pad 3) and a free name is placed on its preferred side
  assert.deepEqual(Object.values(nameSpacing(false, true, 'region')), [4, 3, 8], 'phone kingdom spacing unchanged');
  const {half, pad, gap} = nameSpacing(false, true, 'local');
  assert.deepEqual([half, pad, gap], [4, 2, 8], 'phone local packs names as a desktop does');
  const places = [[80, 200], [300, 200], [80, 500], [300, 500]], dots = places.map(([x, y]) => ({l: x - half, t: y - half, r: x + half, b: y + half}));
  const p = placeLabels(places.map(([x, y], i) => ({id: 'p' + i, x, y, w: 120, h: 14, gap, priority: i})), {width: 390, height: 844, pad, obstacles: dots});
  for (let i = 0; i < places.length; i++) assert.equal(p.get('p' + i)?.side, 'bottom', 'p' + i + ' placed below its glyph');
});
