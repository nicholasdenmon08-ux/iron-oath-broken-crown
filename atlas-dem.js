// Elevation tiles for MapLibre 3D terrain (task #7). The canonical elevation (atlas-terrain.js) is encoded as
// Terrarium RGB (height = R*256 + G + B/256 - 32768) in Web-Mercator {z}/{x}/{y} tiles over the atlas projection
// (lng = (x-150)*.12, lat = (100-y)*.12). The atlas spans ~4,000 km of Mercator ground while its mountains stand
// ~3 km, so heights are stored multiplied by DEM_SCALE (the client exaggerates further): the relief reads at the map's scale and the client can
// still tune it with setTerrain({exaggeration}). The sea is flat at 0. Pure, cheap (~35 ms a tile), cached.
import {encodePNG} from './atlas-live.js';
import {elevation} from './atlas-terrain.js';
import {mountainRelief} from './atlas-paint.js';

export const DEM_MIN = 3, DEM_MAX = 8, DEM_SIZE = 256, DEM_SCALE = 7, DEM_VERSION = 3;
const tileBounds = (z, x, y) => { const n = 2 ** z; return {west: x / n * 360 - 180, east: (x + 1) / n * 360 - 180}; };

export function validDemTile(z, x, y) {
  return [z, x, y].every(Number.isInteger) && z >= DEM_MIN && z <= DEM_MAX && x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z;
}
export function encodeTerrarium(h) {
  const v = Math.max(0, Math.min(65535.99, h + 32768));
  const r = Math.floor(v / 256), g = Math.floor(v - r * 256), b = Math.floor((v - Math.floor(v)) * 256);
  return [r, g, b];
}
export const decodeTerrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
// Height (stored units) at canonical (x, y): land only, the sea flat.
// Relief for the 3D view, from the canonical elevation: lowlands are compressed (their small undulations would
// otherwise become exaggerated bumps that bury markers), and the Ironspine gets its ridge system (summits, spurs,
// valleys, foothills: atlas-paint.js mountainRelief) instead of a flat-topped plateau.
export function reliefHeight(cx, cy) {
  if (cx < 0 || cx > 300 || cy < 0 || cy > 200) return 0;
  const h = elevation(cx, cy); if (h <= 0) return 0;
  if (h <= 600) return h * .35;
  const t = Math.min(1, (h - 600) / 900), m = t * t * (3 - 2 * t), r = mountainRelief(cx, cy);
  return 210 + (h + (r - h) * m - 600);
}
export function demHeight(cx, cy) { return reliefHeight(cx, cy) * DEM_SCALE; }
export function demTilePixels(z, x, y, size = DEM_SIZE) {
  const n = 2 ** z, px = new Uint8Array(size * size * 3), b = tileBounds(z, x, y);
  for (let j = 0; j < size; j++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + .5) / size) / n))) * 180 / Math.PI, cy = 100 - lat / .12;
    for (let i = 0; i < size; i++) {
      const cx = (b.west + (b.east - b.west) * (i + .5) / size) / .12 + 150, [r, g, bl] = encodeTerrarium(demHeight(cx, cy)), k = (j * size + i) * 3;
      px[k] = r; px[k + 1] = g; px[k + 2] = bl;
    }
  }
  return px;
}
export const DEM_CACHE = 240;
const cache = new Map();
export function demTilePNG(z, x, y) {
  if (!validDemTile(z, x, y)) return null;
  const key = z + '/' + x + '/' + y;
  let png = cache.get(key);
  if (png) { cache.delete(key); cache.set(key, png); return png; }
  png = encodePNG(demTilePixels(z, x, y), DEM_SIZE, DEM_SIZE);
  cache.set(key, png); if (cache.size > DEM_CACHE) cache.delete(cache.keys().next().value);
  return png;
}
