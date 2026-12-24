// Detail tiles for the atlas at local zoom (task #7). The whole-continent raster is 1500 px wide, so a town seen
// close up was a blur; these 256 px tiles paint the same terrain (atlas-paint.js) at the resolution of the view,
// so forests show their trees, fields their hedgerows and the coast its water-lines. Seamless with the raster
// and each other: every pixel is a function of canonical coordinates only.
//
// Tiles are Web-Mercator {z}/{x}/{y} over the atlas projection (atlas-terrain.js atlasCoordinate: lng = (x-150)
// * .12, lat = (100-y) * .12). Only zooms TILE_MIN..TILE_MAX and only tiles touching the atlas are served.
// Rendering runs on a worker thread so the game server's event loop never waits for paint; results are kept in
// a small LRU, and browsers cache them for a day.
import {encodePNG} from './atlas-live.js';
import {paintAt} from './atlas-paint.js';
import {elevation} from './atlas-terrain.js';
import {demTilePNG, validDemTile, DEM_CACHE} from './atlas-dem.js';

export const TILE_MIN = 6, TILE_MAX = 8, TILE_SIZE = 256;
export const TILE_VERSION = 2; // 2: anti-aliased coast (lane #31 follow-up)
const LNG = [-18, 18], LAT = [-12, 12];

export function tileBounds(z, x, y) {
  const n = 2 ** z, lng = v => v / n * 360 - 180, lat = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / n))) * 180 / Math.PI;
  return {west: lng(x), east: lng(x + 1), north: lat(y), south: lat(y + 1)};
}
export function validTile(z, x, y) {
  if (![z, x, y].every(Number.isInteger) || z < TILE_MIN || z > TILE_MAX || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return false;
  const b = tileBounds(z, x, y);
  return b.east > LNG[0] && b.west < LNG[1] && b.north > LAT[0] && b.south < LAT[1];
}
// RGB pixels of one tile: columns are linear in longitude, rows linear in Mercator y (converted to latitude
// per row), then to canonical coordinates.
// Coast pixels (land and sea disagree with a neighbour) are anti-aliased with four sub-samples, so the shore is not
// a pixel staircase when a tile is overzoomed or seen far off in a tilted view (lane #31 follow-up, display only).
export function tilePixels(z, x, y, size = TILE_SIZE) {
  const n = 2 ** z, px = new Uint8Array(size * size * 3), b = tileBounds(z, x, y), sea = new Uint8Array(size * size);
  const ps = (b.east - b.west) / size / .12; // canonical units per pixel
  const at = (fi, fj) => { const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + fj / size) / n))) * 180 / Math.PI; return [(b.west + (b.east - b.west) * fi / size) / .12 + 150, 100 - lat / .12]; };
  const put = (k, c) => { px[k] = c[0] < 0 ? 0 : c[0] > 255 ? 255 : c[0]; px[k + 1] = c[1] < 0 ? 0 : c[1] > 255 ? 255 : c[1]; px[k + 2] = c[2] < 0 ? 0 : c[2] > 255 ? 255 : c[2]; };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const [cx, cy] = at(i + .5, j + .5);
    put((j * size + i) * 3, paintAt(cx, cy, ps)); sea[j * size + i] = elevation(cx, cy) === 0 ? 1 : 0;
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const s = sea[j * size + i];
    if ((i > 0 && sea[j * size + i - 1] !== s) || (i < size - 1 && sea[j * size + i + 1] !== s) || (j > 0 && sea[(j - 1) * size + i] !== s) || (j < size - 1 && sea[(j + 1) * size + i] !== s)) {
      const sum = [0, 0, 0];
      for (const [di, dj] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) { const [cx, cy] = at(i + di, j + dj), c = paintAt(cx, cy, ps); for (let q = 0; q < 3; q++) sum[q] += (c[q] < 0 ? 0 : c[q] > 255 ? 255 : c[q]) / 4; }
      put((j * size + i) * 3, sum);
    }
  }
  return px;
}
export function renderTilePNG(z, x, y) { return encodePNG(tilePixels(z, x, y), TILE_SIZE, TILE_SIZE); }

// ---- server side: a worker thread and an LRU ------------------------------------------------------------
const cache = new Map(), CACHE_MAX = 160, waiting = new Map();
let worker = null, workerFailed = false, seq = 0;
const DRAW = {picture: renderTilePNG, height: demTilePNG};
export const drawTile = (kind, z, x, y) => DRAW[kind](z, x, y);
// One worker, however many tiles are asked for at once: started on demand and remembered before anything is awaited.
let starting = null;
const startWorker = async () => {
  try {
    const {Worker} = await import('node:worker_threads'), w = new Worker(new URL('./atlas-tile-worker.js', import.meta.url), {execArgv: []});
    w.on('message', ({id, png, error}) => { const a = waiting.get(id); if (!a) return; waiting.delete(id); if (!waiting.size) w.unref(); error ? a.reject(Error(error)) : a.resolve(Buffer.from(png)); }); // it holds the process open only while a tile is being drawn
    w.on('error', e => { workerFailed = true; worker = null; for (const a of waiting.values()) a.reject(e); waiting.clear(); });
    worker = w; tileWorkers.started++;
  } catch { workerFailed = true; }
};
export const tileWorkers = {started: 0};
async function viaWorker(kind, z, x, y) {
  if (!worker && !workerFailed) await (starting ??= startWorker());
  if (!worker) return drawTile(kind, z, x, y); // no worker threads: render inline
  const id = ++seq;
  return new Promise((resolve, reject) => { waiting.set(id, {resolve, reject}); worker.ref(); worker.postMessage({id, kind, z, x, y}); });
}
// PNG for a tile, or null when the tile is outside the atlas or the zoom range.
export const tilePNG = async (z, x, y) => validTile(z, x, y) ? kept('picture', cache, CACHE_MAX, z, x, y) : null;
// A height tile for the 3D ground, drawn on the same worker: at 50 ms or more each, a screenful drawn here held up every player's requests.
const heights = new Map();
export const heightTilePNG = async (z, x, y) => validDemTile(z, x, y) ? kept('height', heights, DEM_CACHE, z, x, y) : null;
async function kept(kind, cache, max, z, x, y) {
  const key = z + '/' + x + '/' + y;
  let p = cache.get(key);
  if (p) { cache.delete(key); cache.set(key, p); return p; }
  p = viaWorker(kind, z, x, y);
  cache.set(key, p); while (cache.size > max) cache.delete(cache.keys().next().value);
  try { return await p; } catch (e) { cache.delete(key); throw e; }
}
