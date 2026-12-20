// Hillshade for the strategic atlas (atlas round 2, v0.40.47): subtle terrain relief computed from the canonical
// elevation field (atlas-terrain.js), so no elevation tiles, tile server or paid service is needed.
// MapLibre's own hillshade layer wants raster-dem tiles; instead the server shades the same heights (shadow on
// slopes facing away from a north-west sun, a faint warm light on the slopes facing it, nothing on the sea) and
// bakes the shade into the painted raster it already serves (atlas-live.js rasterPNG). A separate overlay layer
// was measured first and cost about 10% of the frame rate on an emulated phone; baked in, it costs nothing.
// Static and deterministic: computed once per raster width and cached with the raster.
import {elevation} from './atlas-terrain.js';

export const RELIEF_VERSION = 1;
const SHADOW = [38, 30, 22], LIGHT = [255, 246, 222];

// Lambertian shade of one point: 1 = full sun, 0 = none; `flat` is the shade of level ground.
export function shadeAt(x, y, {d = .6, z = .0022, azimuth = 315, altitude = 40} = {}) {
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
  const g = new Float32Array(GW * GH), flat = Math.sin(40 * Math.PI / 180);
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
