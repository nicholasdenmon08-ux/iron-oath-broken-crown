// Lane #31 cinematic atlas: relief-following ground (snow caps shaded by the painted relief) and the weather veil
// (rain hatching, fog, falling snow) from the server's season and weather codes. Display only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {groundPixels, seasonPixels, WEATHER_VEIL} from '../atlas-client.js';

const GROUND = {none: 0, snowcap: 1, snow: 2, mud: 3, parched: 4, fog: 5, frost: 6, wash: 7};
const grid = (cols, rows, f) => { const g = new Uint8Array(cols * rows); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) g[j * cols + i] = f(i, j); return g; };
const alpha = (px, W, X, Y) => px[(Y * W + X) * 4 + 3];

test('ground: no square cells, the sea stays clear, snow is shaded by the painted relief', () => {
  const cols = 40, rows = 20, scale = 3, codes = grid(cols, rows, i => i < 4 ? GROUND.none : i < 20 ? GROUND.wash : GROUND.snowcap);
  const {width, height, ground, veil} = groundPixels(codes, cols, rows, 'spring', {scale});
  assert.equal(width, cols * scale); assert.equal(height, rows * scale);
  assert.equal(alpha(ground, width, 2, 30), 0, 'open sea untouched');
  assert.ok(alpha(ground, width, 30, 30) > 0, 'land washed');
  for (let k = 3; k < veil.length; k += 4) assert.equal(veil[k], 0, 'no weather, no veil');
  // the snow edge is not a straight column: along the boundary the first snowy pixel moves from row to row
  const firstSnow = Y => { for (let X = 0; X < width; X++) { const k = (Y * width + X) * 4; if (ground[k + 3] > 120 && ground[k] > 150) return X; } return -1; };
  const edges = new Set(Array.from({length: height}, (_, Y) => firstSnow(Y)));
  assert.ok(edges.size >= 4, 'organic snow edge, got ' + [...edges]);
  // relief: the same snow is brighter on a sunlit slope than in shadow
  const lit = new Uint8Array(width * height).fill(200), dark = new Uint8Array(width * height).fill(40);
  const a = groundPixels(codes, cols, rows, 'spring', {scale, light: lit}).ground, b = groundPixels(codes, cols, rows, 'spring', {scale, light: dark}).ground;
  const lum = (px, X, Y) => { const k = (Y * width + X) * 4; return px[k] + px[k + 1] + px[k + 2]; };
  assert.ok(lum(a, 110, 30) > lum(b, 110, 30) + 60, 'lit snow brighter than shaded snow');
});

test('weather veil: rain hatching, fog and falling snow where the server reports them, softened at region edges', () => {
  const cols = 60, rows = 20, scale = 3;
  for (const [code, name] of [[GROUND.mud, 'rain'], [GROUND.fog, 'fog'], [GROUND.snow, 'snow']]) {
    const codes = grid(cols, rows, i => i < 30 ? GROUND.wash : code), {width, veil} = groundPixels(codes, cols, rows, 'autumn', {scale});
    let inside = 0, outside = 0; for (let Y = 0; Y < rows * scale; Y++) { for (let X = 0; X < 40; X++) outside += alpha(veil, width, X, Y) > 0; for (let X = 140; X < width; X++) inside += alpha(veil, width, X, Y) > 0; }
    assert.ok(inside > 50, name + ' veil drawn where reported');
    assert.equal(outside, 0, name + ' veil absent far from it');
    // a soft edge: some veil just across the boundary (blurred over a few cells), less than inside
    let near = 0; for (let Y = 0; Y < rows * scale; Y++) for (let X = 84; X < 90; X++) near += alpha(veil, width, X, Y);
    assert.ok(near > 0, name + ' feathered across the region edge');
  }
  assert.deepEqual(Object.keys(WEATHER_VEIL).sort(), ['fog', 'rain', 'snow']);
  // the legacy cell renderer is kept for the fallback tests and old builds
  assert.equal(seasonPixels(Uint8Array.from([0, 1]), 2, 1).length, 8);
});
