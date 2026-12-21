// Hillshade for the strategic atlas (atlas round 2, v0.40.47): subtle terrain relief computed from the canonical
// elevation field (atlas-terrain.js), so no elevation tiles, tile server or paid service is needed.
// MapLibre's own hillshade layer wants raster-dem tiles; instead the server shades the same heights (shadow on
// slopes facing away from a north-west sun, a faint warm light on the slopes facing it, nothing on the sea) and
// bakes the shade into the painted raster it already serves (atlas-live.js rasterPNG). A separate overlay layer
// was measured first and cost about 10% of the frame rate on an emulated phone; baked in, it costs nothing.
// Static and deterministic: computed once per raster width and cached with the raster.
import {elevation} from './atlas-terrain.js';
import {reliefHeight, DEM_SCALE} from './atlas-dem.js';

export const RELIEF_VERSION = 2;
// One sun for the whole atlas (Rowan's review, item 2): the painted relief, the cast shadows below, the forest
// canopies (atlas-paint.js), MapLibre's hillshade and the settlement contact shadows (atlas-client.js) all take
// their light from here. West-north-west, 40 degrees up: the baked Westmark kit's ground shadows fall to the
// right of each building on the atlas, so the map's shadows fall east-south-east with them.
export const SUN = Object.freeze({azimuth: 300, altitude: 25});
// Unit vector (map space: x east, y south) along which shadows fall, away from the sun.
export const SHADOW_DIR = Object.freeze([-Math.sin(SUN.azimuth * Math.PI / 180), Math.cos(SUN.azimuth * Math.PI / 180)]);
const SHADOW = [38, 30, 22], LIGHT = [255, 246, 222];

// Lambertian shade of one point: 1 = full sun, 0 = none; `flat` is the shade of level ground.
export function shadeAt(x, y, {d = .6, z = .0022, azimuth = SUN.azimuth, altitude = SUN.altitude} = {}) {
  const dzdx = (elevation(x + d, y) - elevation(x - d, y)) / (2 * d) * z, dzdy = (elevation(x, y + d) - elevation(x, y - d)) / (2 * d) * z;
  const az = azimuth * Math.PI / 180, alt = altitude * Math.PI / 180;
  // sun direction in map space (x east, y south): from the north-west, so towards -x, -y
  const lx = Math.sin(az) * Math.cos(alt), ly = -Math.cos(az) * Math.cos(alt), lz = Math.sin(alt);
  const n = Math.hypot(dzdx, dzdy, 1);
  return Math.max(0, (-dzdx * lx - dzdy * ly + lz) / n);
}

// Signed shade on a fixed 600 x 400 grid (negative in shadow, positive facing the sun, 0 at sea and fading
// out over the shore ramp), computed once; every raster width samples it bilinearly (relief is smooth).
const GW = 600, GH = 400;
let GRID = null;
function shadeGrid() {
  if (GRID) return GRID;
  const g = new Float32Array(GW * GH), flat = Math.sin(SUN.altitude * Math.PI / 180);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = (i + .5) * 300 / GW, y = (j + .5) * 200 / GH, h = elevation(x, y);
    if (h > 0) g[j * GW + i] = (shadeAt(x, y) - flat) * Math.min(1, h / 160);
  }
  return GRID = g;
}
export function sampleShade(x, y) { // x, y in canonical units
  const g = shadeGrid(), u = Math.max(0, Math.min(GW - 1, x * GW / 300 - .5)), v = Math.max(0, Math.min(GH - 1, y * GH / 200 - .5));
  const i = Math.floor(u), j = Math.floor(v), i1 = Math.min(GW - 1, i + 1), j1 = Math.min(GH - 1, j + 1), fu = u - i, fv = v - j;
  return (g[j * GW + i] * (1 - fu) + g[j * GW + i1] * fu) * (1 - fv) + (g[j1 * GW + i] * (1 - fu) + g[j1 * GW + i1] * fu) * fv;
}
// Cast shadows and ambient occlusion (Rowan's review, item 1: terrain-dependent contact shadows). Heights are the
// 3D view's own relief (atlas-dem.js reliefHeight, as the client exaggerates it), in canonical units, so a range
// throws the shadow its 3D silhouette would: ray-marched towards the sun on a 600 x 400 grid, soft-edged with
// distance. Occlusion darkens valleys and the foot of every range where it meets the plain. Computed once.
export const VISUAL_EXAGGERATION = 7; // atlas-client TERRAIN_EXAGGERATION
const UNIT_METRES = .12 * 111320; // one canonical unit of longitude on the atlas projection
const visualHeight = (x, y) => reliefHeight(x, y) * DEM_SCALE * VISUAL_EXAGGERATION / UNIT_METRES;
let CAST = null;
function castGrid() {
  if (CAST) return CAST;
  const H = new Float32Array(GW * GH), cs = 300 / GW;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) H[j * GW + i] = visualHeight((i + .5) * cs, (j + .5) * cs);
  const at = (u, v) => { const i = Math.max(0, Math.min(GW - 1, Math.round(u))), jj = Math.max(0, Math.min(GH - 1, Math.round(v))); return H[jj * GW + i]; };
  const tanAlt = Math.tan(SUN.altitude * Math.PI / 180), [sx, sy] = SHADOW_DIR, shadow = new Float32Array(GW * GH), ao = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const h0 = H[j * GW + i]; if (h0 <= 0 && elevation((i + .5) * cs, (j + .5) * cs) === 0) continue;
    let s = 0;
    for (let d = 1; d <= 60; d++) { // towards the sun, up to 30 canonical units
      const dist = d * cs, above = at(i - sx * d, j - sy * d) - (h0 + dist * tanAlt);
      if (above > 0) { s = Math.max(s, Math.min(1, above / (.15 + dist * .12))); if (s >= 1) break; }
    }
    shadow[j * GW + i] = s;
    let sum = 0, n = 0; // occlusion: how far the surroundings rise above this point (rings at 1.5 and 4 units)
    for (const r of [3, 8]) for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; sum += Math.max(0, at(i + Math.cos(t) * r, j + Math.sin(t) * r) - h0) / (r * cs); n++; }
    ao[j * GW + i] = Math.min(1, sum / n * 1.4);
  }
  return CAST = {shadow, ao};
}
function sampleGrid(g, x, y) {
  const u = Math.max(0, Math.min(GW - 1, x * GW / 300 - .5)), v = Math.max(0, Math.min(GH - 1, y * GH / 200 - .5));
  const i = Math.floor(u), j = Math.floor(v), i1 = Math.min(GW - 1, i + 1), j1 = Math.min(GH - 1, j + 1), fu = u - i, fv = v - j;
  return (g[j * GW + i] * (1 - fu) + g[j * GW + i1] * fu) * (1 - fv) + (g[j1 * GW + i] * (1 - fu) + g[j1 * GW + i1] * fu) * fv;
}
export const sampleCast = (x, y) => sampleGrid(castGrid().shadow, x, y); // 0 sunlit .. 1 in a range's shadow
export const sampleOcclusion = (x, y) => sampleGrid(castGrid().ao, x, y); // 0 open .. 1 deep in a valley

// RGBA pixels of the relief overlay, width x height (the raster's 3:2 by default). Sea pixels stay clear.
export function reliefPixels(width = 600, height = Math.round(width * 2 / 3)) {
  const px = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = (i + .5) * 300 / width, y = (j + .5) * 200 / height, k = (j * width + i) * 4;
    if (elevation(x, y) === 0) continue;
    const s = sampleShade(x, y), c = s < 0 ? SHADOW : LIGHT, a = s < 0 ? Math.min(150, -s * 300) : Math.min(70, s * 160);
    px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = Math.round(a);
  }
  return {px, width, height};
}

// The painted raster (RGB, width x height) with the relief blended in.
export function withRelief(rgb, width, height) {
  const {px} = reliefPixels(width, height), out = Uint8Array.from(rgb);
  for (let k = 0; k < width * height; k++) {
    const a = px[k * 4 + 3] / 255 * .85; if (!a) continue;
    for (let c = 0; c < 3; c++) out[k * 3 + c] = Math.round(rgb[k * 3 + c] * (1 - a) + px[k * 4 + c] * a);
  }
  return out;
}
