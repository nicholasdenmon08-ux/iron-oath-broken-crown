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

export const TILE_MIN = 6, TILE_MAX = 8, TILE_SIZE = 256;
export const TILE_VERSION = 1;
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
export function tilePixels(z, x, y, size = TILE_SIZE) {
  const n = 2 ** z, px = new Uint8Array(size * size * 3), b = tileBounds(z, x, y);
  const ps = (b.east - b.west) / size / .12; // canonical units per pixel
  for (let j = 0; j < size; j++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + .5) / size) / n))) * 180 / Math.PI, cy = 100 - lat / .12;
    for (let i = 0; i < size; i++) {
      const lng = b.west + (b.east - b.west) * (i + .5) / size, cx = lng / .12 + 150;
      const c = paintAt(cx, cy, ps), k = (j * size + i) * 3;
      px[k] = c[0] < 0 ? 0 : c[0] > 255 ? 255 : c[0]; px[k + 1] = c[1] < 0 ? 0 : c[1] > 255 ? 255 : c[1]; px[k + 2] = c[2] < 0 ? 0 : c[2] > 255 ? 255 : c[2];
    }
  }
  return px;
}
export function renderTilePNG(z, x, y) { return encodePNG(tilePixels(z, x, y), TILE_SIZE, TILE_SIZE); }

// ---- server side: a worker thread and an LRU ------------------------------------------------------------
const cache = new Map(), CACHE_MAX = 160, waiting = new Map();
let worker = null, workerFailed = false, seq = 0;
async function viaWorker(z, x, y) {
  if (!worker && !workerFailed) {
    try {
      const {Worker} = await import('node:worker_threads');
      worker = new Worker(new URL('./atlas-tile-worker.js', import.meta.url), {execArgv: []});
      worker.unref();
      worker.on('message', ({id, png, error}) => { const w = waiting.get(id); if (!w) return; waiting.delete(id); error ? w.reject(Error(error)) : w.resolve(Buffer.from(png)); });
      worker.on('error', e => { workerFailed = true; worker = null; for (const w of waiting.values()) w.reject(e); waiting.clear(); });
    } catch { workerFailed = true; }
  }
  if (!worker) return renderTilePNG(z, x, y); // no worker threads: render inline
  const id = ++seq;
  return new Promise((resolve, reject) => { waiting.set(id, {resolve, reject}); worker.postMessage({id, z, x, y}); });
}
// PNG for a tile, or null when the tile is outside the atlas or the zoom range.
export async function tilePNG(z, x, y) {
  if (!validTile(z, x, y)) return null;
  const key = z + '/' + x + '/' + y;
  let p = cache.get(key);
  if (p) { cache.delete(key); cache.set(key, p); return p; }
  p = viaWorker(z, x, y);
  cache.set(key, p); while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  try { return await p; } catch (e) { cache.delete(key); throw e; }
}
