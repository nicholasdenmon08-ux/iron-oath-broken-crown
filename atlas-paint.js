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
import {sampleShade, sampleCast, sampleOcclusion, SHADOW_DIR} from './atlas-relief.js';
import {initializeGeography} from './geography.js';
import {visualPosition} from './atlas-cache.js';

export const PAINT_VERSION = 5; // 4: strip fields in hedged furlongs, lobed closed canopy (lane #31); 5: broken, partial hedges (no honeycomb)
// Open-ocean colour; the map background and the raster's feathered edge use the same value.
export const DEEP_SEA = [22, 40, 46]; // dark slate (approved dark master, task #7)

function hash(x, y) { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 19373; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
function hashF(x, y, s = 0) { return hash(Math.floor(x) + s * 7919, Math.floor(y) - s * 104729); }
export function noise(x, y) { const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hash(a, b) * (1 - u) + hash(a + 1, b) * u) * (1 - v) + (hash(a, b + 1) * (1 - u) + hash(a + 1, b + 1) * u) * v; }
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

const FIELD = [[164, 140, 82], [146, 124, 70], [100, 118, 60], [124, 104, 70], [128, 134, 80], [152, 142, 96], [112, 110, 66]];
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

// Settlement surroundings: fields are farmed around real places only. The canonical settlement coordinates
// depend only on the six kingdoms (geography.js), so a minimal world reproduces them exactly; their visual
// positions come from atlas-cache.js like every other layer. Weight grid on 2-unit cells, computed once.
const FW = 150, FH = 100;
let FARM = null;
const FARM_RADIUS = {city: 4.2, fiefdom: 2.4, village: 1.3};
export function farmGrid() {
  if (FARM) return FARM;
  const names = ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'];
  const g = initializeGeography({regions: Object.fromEntries(names.map((n, k) => ['region-' + k, {id: 'region-' + k, name: n, realm: n, neighbors: []}])), actors: {}});
  const f = new Float32Array(FW * FH);
  for (const p of Object.values(g.places)) {
    const r = FARM_RADIUS[p.type]; if (!r) continue;
    const [px, py] = visualPosition(p);
    for (let j = Math.max(0, Math.floor((py - r * 1.6) / 2)); j < Math.min(FH, Math.ceil((py + r * 1.6) / 2)); j++)
      for (let i = Math.max(0, Math.floor((px - r * 1.6) / 2)); i < Math.min(FW, Math.ceil((px + r * 1.6) / 2)); i++) {
        const d2 = ((i + .5) * 2 - px) ** 2 + ((j + .5) * 2 - py) ** 2, v = Math.exp(-d2 / (r * r));
        if (v > f[j * FW + i]) f[j * FW + i] = v;
      }
  }
  return FARM = f;
}
export function farmWeight(x, y) {
  const g = farmGrid(), u = Math.max(0, Math.min(FW - 1, x / 2 - .5)), v = Math.max(0, Math.min(FH - 1, y / 2 - .5));
  const i = Math.floor(u), j = Math.floor(v), i1 = Math.min(FW - 1, i + 1), j1 = Math.min(FH - 1, j + 1), fu = u - i, fv = v - j;
  return (g[j * FW + i] * (1 - fu) + g[j * FW + i1] * fu) * (1 - fv) + (g[j1 * FW + i] * (1 - fu) + g[j1 * FW + i1] * fu) * fv;
}
// Fields as a medieval landscape reads from above (lane #31): irregular furlongs (a jittered Voronoi of ~1.5 units,
// hedged at their edges), each ploughed in long parallel strips in its own direction, every strip its own crop.
// Returns {id, edge, strip, stripEdge}: the furlong's seed cell, distance to its hedge, the strip index inside it and
// the distance to the strip's furrow line (units).
const PARCEL = 1.5;
function parcel(x, y) {
  const gx = Math.floor(x / PARCEL), gy = Math.floor(y / PARCEL);
  let d1 = 1e9, d2 = 1e9, id = null;
  for (let j = gy - 1; j <= gy + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
    const sx = (i + .15 + hash(i, j * 3 + 1) * .7) * PARCEL, sy = (j + .15 + hash(i * 5 - 2, j) * .7) * PARCEL;
    const d = Math.hypot((x - sx) * (1 + hash(i, j) * .5), y - sy);
    if (d < d1) { d2 = d1; d1 = d; id = [i, j]; } else if (d < d2) d2 = d;
  }
  const ang = hash(id[0] + 3, id[1]) * Math.PI, sw = .14 + hash(id[1] - 4, id[0]) * .12, fu = (x * Math.cos(ang) + y * Math.sin(ang)) / sw, strip = Math.floor(fu), f = fu - strip;
  return {id, edge: (d2 - d1) / 2, strip, stripEdge: Math.min(f, 1 - f) * sw};
}
// Tree crowns in clumps: crowns on a jittered lattice whose spacing never drops below ~6 pixels, so forests read
// as canopy (darker blobs with a soft shadow to the south-east), not stipple, at every zoom and on a phone.
function canopy(x, y, density, spacing) {
  const TREE = spacing, ROW = spacing * .86;
  let best = null;
  const r0 = Math.floor(y / ROW);
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    const off = (r & 1) * TREE / 2, c0 = Math.floor((x - off) / TREE);
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      if (hash(c * 3 + 11, r * 5 - 7) > density) continue;
      const cx = (c + .5) * TREE + off + (hash(c, r) - .5) * .5 * TREE, cy = (r + .5) * ROW + (hash(r, c) - .5) * .45 * ROW;
      const rad = TREE * (.4 + hash(c + 99, r - 99) * .42);
      // lobed crowns (no two the same outline): the radius wavers with the angle around the crown
      const dx = x - cx, dy = (y - cy) * 1.1, th = Math.atan2(dy, dx), lobe = 1 + .08 * Math.sin(th * 3 + hash(c - 31, r + 17) * 6.3) + .05 * Math.sin(th * 7 + hash(c + 13, r) * 6.3), e = Math.hypot(dx, dy) / (rad * lobe);
      if (e < 1 && (!best || !best.inside || cy > best.cy)) best = {inside: true, e, dx: dx / rad, dy: dy / rad, cy, tone: hash(c - 5, r + 5)};
      else if (!best) { const sx = x - .42 * SHADOW_DIR[0] * rad - cx, sy = (y - .42 * SHADOW_DIR[1] * rad - cy) * 1.1; /* canopy shadows fall away from the one sun (atlas-relief SUN) */ if (Math.hypot(sx, sy) < rad * 1.08) best = {inside: false, shadow: true, cy: -1e9}; }
    }
  }
  return best;
}

// Colour (RGB, 0..255 floats) of the terrain at canonical (x, y); `ps` is the size of one pixel in canonical
// units, which decides how fine the detail is drawn (hedges stay about a pixel wide, crowns at least ~6 px).
// The Ironspine as a ridge system (task #7): the canonical elevation plus summits, spurs and foothills along the
// crest line. Shared by the paint (shading) and the 3D terrain (atlas-dem.js) so they agree.
export function mountainRelief(u, w) {
  const dy = w - (65 + 23 * Math.sin(u / 47) + 7 * Math.sin(u / 11)), ad = Math.abs(dy), fall = Math.max(0, 1 - ad / 20);
  // a chain of separate summits along the crest, at varying heights
  const summits = Math.max(0, noise(u / 4.2 + 3, 7) - .35) * 900 * Math.max(0, 1 - ad / 9);
  // a broad massif of peaks across the whole band: isotropic ridged noise, two octaves
  const peaks = (1 - Math.abs(noise(u / 4.6 + 11, w / 4.6) * 2 - 1)) * 380 + (1 - Math.abs(noise(u / 2 - 7, w / 2 + 4) * 2 - 1)) * 150;
  // spurs on both flanks, varying in length and leaning down-slope in different directions
  const lean = (noise(u / 7, w / 7 + 19) - .5) * 1.6, along = u + dy * lean;
  const spur = (1 - Math.abs(noise(along / 2.8, ad / (6 + 8 * noise(u / 10, 3))) * 2 - 1)) * 260;
  // rounded foothills at the edge of the range
  const foot = noise(u / 1.8 + 40, w / 1.8) * 140 * clamp(1 - Math.abs(ad - 15) / 7);
  return elevation(u, w) + fall * (summits + peaks + spur) + foot + 20 * noise(u * 2.5, w * 2.5);
}

export function paintAt(x, y, ps = .2) {
  const h = elevation(x, y);
  if (h === 0) {
    // a smooth gradient from shallow teal to deep slate, a little broken foam at the shoreline
    const d = seaDistance(x, y), n = noise(x / 5, y / 5), n2 = noise(x * 1.3, y * 1.3);
    let c = mix(DEEP_SEA, [30, 58, 64], Math.pow(clamp(1 - d / 20), 1.4));
    c = mix(c, [48, 88, 90], Math.pow(clamp(1 - d / 7 + (n - .5) * .25), 2));
    c = mix(c, [74, 112, 110], Math.pow(clamp(1 - d / 2.2), 2.2) * .8);
    if (d < 3.5) c = mix(c, [112, 126, 128], .16 * (1 - d / 3.5) * (.5 + n)); // coastal mist
    const foam = clamp(1 - d / (.3 + ps * 1.5)) * clamp((n2 - .3) * 2.2);
    if (foam > 0) c = mix(c, [188, 196, 190], foam * .6);
    const swell = (n2 - .5) * 6 + (hashF(x / ps, y / ps) - .5) * 3;
    return [c[0] + swell * .6, c[1] + swell, c[2] + swell];
  }
  const m = noise(x / 31 + 40, y / 31 + 70), v = noise(x / 7 + 3, y / 7 + 9), K = climateAt(x, y);
  // deep natural ground in this kingdom's palette, drier where the moisture field is low
  let c = mix(K.low, K.high, clamp(v * .9 + (.5 - m) * .6));
  if (m < .27 + K.dry * .15) c = mix(c, [168, 148, 94], clamp((.27 + K.dry * .15 - m) * 5));
  c = mix(c, [196, 182, 136], 1 - clamp(h / 110)); // shore
  // fields: an irregular patchwork with hedgerows, only on lowland around real settlements
  let field = false;
  const farm = h > 110 && h < 1000 ? farmWeight(x, y) * (.75 + K.field * .25) : 0;
  // at the continent zoom the patchwork is only a soft tone; hedged parcels appear as you close in
  const near = clamp((.16 - ps) / .08);
  if (farm > .42) {
    const P = parcel(x + (noise(x / 3, y / 3) - .5) * .8, y + (noise(x / 3 + 5, y / 3) - .5) * .8);
    const keep = hash(P.id[0] * 7 + 3, P.id[1] * 11 - 5) < (farm - .42) * 3;
    if (keep) {
      // each furlong has a main crop and its strips vary around it (fallow, stubble, young green), never a mosaic
      const main = FIELD[Math.floor(hash(P.id[0], P.id[1] + 77) * FIELD.length)], alt = FIELD[Math.floor(hash(P.strip, P.id[0] * 13 + P.id[1]) * FIELD.length)];
      const col = mix(main, alt, hash(P.strip * 7 + 1, P.id[1] - P.id[0]) < .35 ? .7 : .15);
      c = mix(c, col, .5 * near); // gone below local zoom (no tiling patchwork at the kingdom scale)
      if (ps < .06 && P.stripEdge < Math.max(.012, ps * .6)) c = mix(c, [98, 84, 52], .28 * near); // furrow lines between strips when close
      // hedgerows (lane #31 follow-up): not a closed dark net. Only some furlongs are hedged (the rest meet at a
      // grass balk), hedges are broken and uneven along their length and lighter, so the patchwork no longer reads
      // as a honeycomb at kingdom and local zoom
      const hw = Math.max(.04, ps * .7), along = noise(x * 2.3 + 11, y * 2.3 - 7), hedged = hash(P.id[0] * 3 - 1, P.id[1] * 5 + 2) < .55;
      const k = hedged ? clamp((along - .3) * 2.5) : 0;
      if (P.edge < hw && k > 0) c = mix(c, [44, 60, 32], .36 * k * near);
      else if (P.edge < hw * 2) c = mix(c, hedged ? [58, 70, 40] : [118, 122, 70], (hedged ? .14 * k : .12) * near); // shade, or a pale balk
      field = true;
    }
  }
  // forests: clumped canopy where it is wet, following the terrain, thinning on high ground
  if (!field && h > 110 && h < 1700 && m > .47 - (K.forest - 1) * .12) {
    // a few large coherent masses: low-frequency moisture and a broad clump field, crisp-edged but not blotchy
    const clump = noise(x / 13 + 50, y / 13) * .8 + noise(x / 4 - 20, y / 4) * .2;
    const d0 = clamp((m - .5 + (K.forest - 1) * .1) * 7) * clamp((clump - .42) * 4) * (h > 1200 ? .6 : 1) * Math.min(1, K.forest);
    // closed canopy in the heart of a wood (crowns touching), scattered trees only at its edges
    const density = d0 < .5 ? d0 : Math.min(1, .5 + (d0 - .5) * 1.8);
    if (density > .03) {
      const spacing = Math.max(.36, ps * 6), t = canopy(x, y, density, spacing);
      if (t?.inside) { const lit = clamp(.5 - (t.dx * SHADOW_DIR[0] + t.dy * SHADOW_DIR[1]) * .8); c = mix(mix(K.treeDark, K.treeLight, t.tone * .85), [112, 134, 72], lit * lit * .6); if (t.e > .78) c = mix(c, [14, 26, 18], .5 * (t.e - .78) / .22 + .15); }
      else if (t?.shadow) c = mix(c, [16, 28, 22], .62);
      else c = mix(c, mix(K.treeDark, [20, 32, 24], .45), clamp(density * 1.15) * .8); // dark understorey between crowns
    }
  }
  // mountains: grey-brown rock shaded from the real elevation (north-west light, strong exaggeration), spurs and
  // valleys from the elevation's own fine detail, snow only on the highest crests
  if (h > 650) {
    // A ridge system, not noise: the range follows the canonical crest line (the axis of elevation's ridge term);
    // spurs branch off perpendicular to it with valleys between, lower away from the crest; fine noise is faint.
    const mtn = clamp((h - 650) / 1300), sm = mtn * mtn * (3 - 2 * mtn), dd = Math.max(.25, ps * 1.2);
    const relief = mountainRelief;
    const gx = (relief(x + dd, y) - relief(x - dd, y)) / (2 * dd), gy = (relief(x, y + dd) - relief(x, y - dd)) / (2 * dd);
    const lit = clamp(.5 + (gx * SHADOW_DIR[0] + gy * SHADOW_DIR[1]) * .0031), t = clamp((h - 1250) / 800); // slopes facing the sun (atlas-relief SUN) are lit
    c = mix(c, mix([92, 86, 76], [122, 116, 104], noise(x * .5, y * .5)), t);
    c = mix(c, lit < .5 ? [34, 40, 50] : [168, 160, 144], (lit < .5 ? Math.min(.8, (.5 - lit) * 1.8) : Math.min(.5, (lit - .5) * 1.3)) * sm);
    const dy = Math.abs(y - (65 + 23 * Math.sin(x / 47) + 7 * Math.sin(x / 11)));
    // (snow comes from the 3D terrain's height tint on the client, not from this material layer)
  }
  // broad relief everywhere (shared hillshade), steel-blue in the shade, restrained warm light
  const s = sampleShade(x, y), k = Math.min(1, h / 160);
  if (s < 0) c = mix(c, SHADOW, Math.min(.5, -s * 1.6) * k); else c = mix(c, LIGHT, Math.min(.32, s * 1.3) * k);
  // cast shadows of the ranges and occlusion in valleys and at the foot of the relief (atlas-relief.js)
  const cast = sampleCast(x, y), occ = sampleOcclusion(x, y);
  if (cast > 0) c = mix(c, SHADOW, cast * .58 * k);
  if (occ > 0) c = mix(c, [26, 30, 34], Math.min(.45, occ * .65) * k);
  // grade: desaturate a little towards slate so greens stay deep and natural rather than storybook-bright
  const lum = c[0] * .3 + c[1] * .59 + c[2] * .11; c = mix(c, [lum * .92, lum * .97, lum * 1.06], .3); c = [c[0] * .8, c[1] * .82, c[2] * .86];
  const grain = (hashF(x / ps, y / ps, 4) - .5) * 4 + (noise(x * 3, y * 3) - .5) * 6;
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
