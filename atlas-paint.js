// Painted terrain for the cinematic atlas (task #7). Original procedural art from our own canonical heights
// (atlas-terrain.js elevation) and the hillshade (atlas-relief.js): deep teal sea with turquoise shallows and
// engraved water-lines along the coast, lush lowland greens, a patchwork of fields with hedgerows, dense
// painterly forests (jittered, staggered canopies with light from the north-west and a shadow to the south-east,
// never a grid), grey sculpted mountains with snow on the high peaks.
//
// Every colour is a function of canonical coordinates only, so the whole-continent raster and the detail tiles
// served at local zoom (atlas-tiles.js) are seamless with each other and between tiles. No geography, names,
// coordinates or world state are read or changed: this is paint over the same terrain.
import {elevation} from './atlas-terrain.js';
import {sampleShade} from './atlas-relief.js';

export const PAINT_VERSION = 1;
// Open-ocean colour; the map background and the raster's feathered edge use the same value.
export const DEEP_SEA = [22, 40, 46]; // dark slate (approved dark master, task #7)

function hash(x, y) { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 19373; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
function hashF(x, y, s = 0) { return hash(Math.floor(x) + s * 7919, Math.floor(y) - s * 104729); }
function noise(x, y) { const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hash(a, b) * (1 - u) + hash(a + 1, b) * u) * (1 - v) + (hash(a, b + 1) * (1 - u) + hash(a + 1, b + 1) * u) * v; }
const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Distance from each sea point to the nearest land, in canonical units (chamfer transform on a 0.5-unit grid,
// computed once). Land is 0.
const GW = 600, GH = 400, CELL = .5;
let DIST = null;
export function seaDistanceGrid() {
  if (DIST) return DIST;
  const d = new Float32Array(GW * GH), INF = 1e9;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) d[j * GW + i] = elevation((i + .5) * CELL, (j + .5) * CELL) > 0 ? 0 : INF;
  const a = 1, b = Math.SQRT2;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const k = j * GW + i; let v = d[k]; if (!v) continue;
    if (i > 0) v = Math.min(v, d[k - 1] + a); if (j > 0) { v = Math.min(v, d[k - GW] + a); if (i > 0) v = Math.min(v, d[k - GW - 1] + b); if (i < GW - 1) v = Math.min(v, d[k - GW + 1] + b); } d[k] = v; }
  for (let j = GH - 1; j >= 0; j--) for (let i = GW - 1; i >= 0; i--) { const k = j * GW + i; let v = d[k]; if (!v) continue;
    if (i < GW - 1) v = Math.min(v, d[k + 1] + a); if (j < GH - 1) { v = Math.min(v, d[k + GW] + a); if (i < GW - 1) v = Math.min(v, d[k + GW + 1] + b); if (i > 0) v = Math.min(v, d[k + GW - 1] + b); } d[k] = v; }
  for (let k = 0; k < d.length; k++) d[k] = Math.min(d[k], 400) * CELL;
  return DIST = d;
}
export function seaDistance(x, y) {
  const g = seaDistanceGrid(), u = Math.max(0, Math.min(GW - 1, x / CELL - .5)), v = Math.max(0, Math.min(GH - 1, y / CELL - .5));
  const i = Math.floor(u), j = Math.floor(v), i1 = Math.min(GW - 1, i + 1), j1 = Math.min(GH - 1, j + 1), fu = u - i, fv = v - j;
  return (g[j * GW + i] * (1 - fu) + g[j * GW + i1] * fu) * (1 - fv) + (g[j1 * GW + i] * (1 - fu) + g[j1 * GW + i1] * fu) * fv;
}

const FIELD = [[170, 146, 84], [150, 128, 70], [104, 122, 60], [128, 106, 70], [134, 140, 82], [160, 150, 100]];
const SHADOW = [36, 48, 62], LIGHT = [255, 238, 204]; // steel-blue slate shade, warm restrained light (Iron Oath grade)

// Each kingdom keeps its own climate and palette (regional-styles.js: Yamamah arid, Northreach cold, Valewood
// oak woods, Dunmere fens, Westmark sea-blown coast, Ashford the farmed heartland). The canonical seats of the
// six kingdoms sit on a 3 x 2 grid of the 300 x 200 world; their influence is blended softly (with a noisy
// warp) so climates shade into each other instead of ending at a line. Paint only: borders and ownership are
// drawn by the political layers from live state.
export const CLIMATES = Object.freeze([
  {kingdom: 'Yamamah', at: [50, 50], low: [150, 132, 78], high: [182, 160, 104], forest: .55, field: .7, dry: .9, tree: [[58, 74, 38], [104, 116, 58]]},
  {kingdom: 'Ashford', at: [150, 50], low: [78, 108, 44], high: [124, 136, 60], forest: .9, field: 1.35, dry: 0, tree: [[30, 58, 30], [62, 98, 42]]},
  {kingdom: 'Northreach', at: [250, 50], low: [70, 92, 64], high: [104, 118, 92], forest: 1.15, field: .55, dry: 0, tree: [[22, 46, 38], [48, 78, 62]]},
  {kingdom: 'Valewood', at: [50, 150], low: [62, 98, 40], high: [98, 126, 52], forest: 1.35, field: .8, dry: 0, tree: [[26, 54, 26], [60, 96, 38]]},
  {kingdom: 'Dunmere', at: [150, 150], low: [86, 104, 60], high: [116, 124, 74], forest: .9, field: .9, dry: 0, tree: [[34, 58, 36], [66, 92, 52]]},
  {kingdom: 'Westmark', at: [250, 150], low: [80, 106, 62], high: [118, 134, 84], forest: .95, field: 1.05, dry: 0, tree: [[30, 56, 36], [62, 94, 50]]},
]);
export function climateAt(x, y) {
  const wx = x + (noise(x / 23, y / 23) - .5) * 40, wy = y + (noise(x / 23 + 31, y / 23 - 17) - .5) * 40;
  const ws = CLIMATES.map(k => Math.exp(-((wx - k.at[0]) ** 2 + (wy - k.at[1]) ** 2) / (2 * 30 * 30)));
  const sum = ws.reduce((a, b) => a + b, 0) || 1, out = {low: [0, 0, 0], high: [0, 0, 0], forest: 0, field: 0, dry: 0, treeDark: [0, 0, 0], treeLight: [0, 0, 0]};
  CLIMATES.forEach((k, i) => { const f = ws[i] / sum; for (let c = 0; c < 3; c++) { out.low[c] += k.low[c] * f; out.high[c] += k.high[c] * f; out.treeDark[c] += k.tree[0][c] * f; out.treeLight[c] += k.tree[1][c] * f; } out.forest += k.forest * f; out.field += k.field * f; out.dry += k.dry * f; });
  return out;
}

// Tree canopy at (x, y): on a staggered lattice, each tree's centre and size jittered, kept only where the forest
// is dense enough here. Returns {inside, edge (0 centre .. 1 rim), lx, ly (offset from centre)} or the shadow test.
const TREE = .5, ROW = .43;
function canopy(x, y, density) {
  let best = null;
  const r0 = Math.floor(y / ROW);
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    const off = (r & 1) * TREE / 2, c0 = Math.floor((x - off) / TREE);
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      if (hash(c * 3 + 11, r * 5 - 7) > density) continue;
      const cx = (c + .5) * TREE + off + (hash(c, r) - .5) * .26, cy = (r + .5) * ROW + (hash(r, c) - .5) * .22;
      const rad = .2 + hash(c + 99, r - 99) * .13;
      const dx = x - cx, dy = (y - cy) * 1.12, e = Math.hypot(dx, dy) / rad;
      if (e < 1 && (!best || cy > best.cy)) best = {inside: true, e, dx: dx / rad, dy: dy / rad, cy, tone: hash(c - 5, r + 5)};
      else if (!best) { const sx = x - .07 - cx, sy = (y - .09 - cy) * 1.12; if (Math.hypot(sx, sy) < rad * 1.05) best = {inside: false, shadow: true, cy: -1e9}; }
    }
  }
  return best;
}

// Colour (RGB, 0..255 floats) of the terrain at canonical (x, y); `ps` is the size of one pixel in canonical
// units, which decides how fine the detail is drawn (lines and hedges stay about one pixel wide).
export function paintAt(x, y, ps = .2) {
  const h = elevation(x, y);
  if (h === 0) {
    const d = seaDistance(x, y), n = noise(x / 5, y / 5);
    let c = mix(DEEP_SEA, [30, 60, 66], clamp(1 - d / 18));
    c = mix(c, [52, 92, 94], Math.pow(clamp(1 - d / 6), 1.5));
    c = mix(c, [84, 122, 120], Math.pow(clamp(1 - d / 1.6), 2) * .8);
    // engraved water-lines following the coast, fading offshore
    if (d < 6) { const ph = d / 1.3 + (n - .5) * .35, f = Math.abs(ph - Math.round(ph)) * 1.3, w = Math.max(.05, ps * .9) / 1.3; if (f < w) c = mix(c, [150, 176, 172], .38 * (1 - d / 6)); }
    if (d < 3) c = mix(c, [128, 142, 144], .22 * (1 - d / 3) * (.6 + n * .8)); // coastal mist
    if (d < .35 + ps) c = mix(c, [196, 204, 198], .45 * clamp(1 - d / (.35 + ps)));
    const swell = (noise(x * 1.7, y * 1.7) - .5) * 10 + (hashF(x / ps, y / ps) - .5) * 4;
    return [c[0] + swell * .6, c[1] + swell, c[2] + swell];
  }
  const m = noise(x / 31 + 40, y / 31 + 70), v = noise(x / 7 + 3, y / 7 + 9), K = climateAt(x, y);
  // deep natural ground in this kingdom's palette, drier where the moisture field is low
  let c = mix(K.low, K.high, clamp(v * .9 + (.5 - m) * .6));
  if (m < .27 + K.dry * .15) c = mix(c, [168, 148, 94], clamp((.27 + K.dry * .15 - m) * 5));
  c = mix(c, [212, 194, 138], 1 - clamp(h / 120)); // coastal sand
  // fields: irregular parcels with hedgerows on cultivated lowland
  let field = false;
  if (h > 130 && h < 820 && m > .28 && m < .56) {
    const patch = noise(x / 4.2 + 17, y / 4.2 - 3) * (.75 + K.field * .25);
    if (patch > .5) {
      const wx = x + 1.2 * noise(x / 3, y / 3), wy = y + 1.2 * noise(x / 3 + 5, y / 3);
      const cw = 2.1 + hashF(wy / 1.6, 3) * 1.2, fx = wx / cw, fy = wy / 1.6;
      const col = FIELD[Math.floor(hashF(fx, fy, 1) * FIELD.length)];
      c = mix(c, col, .7 * clamp((patch - .5) * 6));
      const edge = Math.min(fx - Math.floor(fx), Math.ceil(fx) - fx) * cw, edgeY = Math.min(fy - Math.floor(fy), Math.ceil(fy) - fy) * 1.6, hw = Math.max(.035, ps * .8);
      if (edge < hw || edgeY < hw) c = mix(c, [64, 88, 40], .55);
      else if (hashF(fx, fy, 2) > .55) { const furrow = Math.sin((wx * 9 + wy * 3) * (hashF(fx, fy, 3) > .5 ? 1 : -1)); if (furrow > .6) c = mix(c, [120, 98, 56], .22); }
      field = true;
    }
  }
  // forests: dense where it is wet, in clumps, thinning on the high ground
  if (!field && h > 120 && h < 1500 && m > .47 - (K.forest - 1) * .12) {
    const density = clamp((m - .47 + (K.forest - 1) * .12) * 5.5) * clamp(.35 + noise(x / 5.5 + 50, y / 5.5) * 1.1) * (h > 1150 ? .5 : 1) * Math.min(1, K.forest);
    if (density > .04) {
      if (ps > .3) c = mix(c, K.treeDark, density * .85); // too small to draw trees: a painted canopy tone
      else {
        const t = canopy(x, y, density);
        if (t?.inside) { const lit = clamp(.55 - t.dx * .45 - t.dy * .5); c = mix(mix(K.treeDark, K.treeLight, t.tone), [118, 146, 74], lit * .6); if (t.e > .82) c = mix(c, [22, 40, 22], .5); }
        else if (t?.shadow) c = mix(c, [26, 40, 24], .55);
        else c = mix(c, [52, 82, 40], density * .5);
      }
    }
  }
  // highlands and mountains: rock by height, ridges and crags, snow on the peaks
  if (h > 900) c = mix(c, [120, 116, 96], clamp((h - 900) / 700));
  if (h > 1300) {
    // sculpted ridges: ridged multi-octave noise lit from the north-west, so each spur has a sunlit and a shaded face
    const R = (u, w) => { let r = 0, a = .55, f = .9; for (let o = 0; o < 3; o++) { r += a * (1 - Math.abs(noise(u * f + o * 13, w * f - o * 7) * 2 - 1)); a *= .5; f *= 2.3; } return r; };
    const e = .12, r = R(x, y), lit = (R(x - e, y - e) - R(x + e, y + e)) * 3.2, t = clamp((h - 1300) / 600);
    c = mix(c, [146, 140, 126], t);
    c = lit < 0 ? mix(c, [52, 48, 46], Math.min(.75, -lit) * t) : mix(c, [214, 206, 188], Math.min(.6, lit) * t);
    if (h > 2150) c = mix(c, [242, 244, 244], clamp((h - 2150) / 420 + (r - .72) * 2.2) * (lit < -.15 ? .55 : 1));
  }
  // sculpted relief: the shared hillshade, stronger than on the old raster so mountains read in 3D
  const s = sampleShade(x, y), k = Math.min(1, h / 160);
  if (s < 0) c = mix(c, SHADOW, Math.min(.72, -s * 2.4) * k); else c = mix(c, LIGHT, Math.min(.38, s * 1.4) * k);
  // grade: a touch of desaturation towards slate so greens stay deep and natural rather than storybook-bright
  const lum = c[0] * .3 + c[1] * .59 + c[2] * .11; c = mix(c, [lum * .92, lum * .97, lum * 1.06], .3); c = [c[0] * .8, c[1] * .82, c[2] * .86];
  const grain = (hashF(x / ps, y / ps, 4) - .5) * 6 + (noise(x * 3, y * 3) - .5) * 8;
  return [c[0] + grain, c[1] + grain, c[2] + grain * .8];
}

// RGB pixels for a canonical extent [x0, y0, x1, y1] at width x height.
export function paintExtent(width, height, [x0, y0, x1, y1] = [0, 0, 300, 200]) {
  const px = new Uint8Array(width * height * 3), sx = (x1 - x0) / width, sy = (y1 - y0) / height, ps = Math.max(sx, sy);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const c = paintAt(x0 + (i + .5) * sx, y0 + (j + .5) * sy, ps), k = (j * width + i) * 3;
    px[k] = c[0] < 0 ? 0 : c[0] > 255 ? 255 : c[0]; px[k + 1] = c[1] < 0 ? 0 : c[1] > 255 ? 255 : c[1]; px[k + 2] = c[2] < 0 ? 0 : c[2] > 255 ? 255 : c[2];
  }
  return px;
}
