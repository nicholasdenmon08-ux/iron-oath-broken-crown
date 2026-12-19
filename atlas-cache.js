// Memoized atlas geometry. Visual settlement positions and terrain-following road paths are pure
// functions of canonical coordinates, so caching them changes no output, only CPU cost
// (/map previously recomputed ~5,400 road routes on every request and every 15 s atlas poll).
import {visualSettlement, routeTerrain} from './atlas-terrain.js';
const visualCache = new Map(), roadCache = new Map();
export function visualPosition(place) {
  const key = place.id + '|' + place.x + '|' + place.y;
  let v = visualCache.get(key);
  if (!v) { v = visualSettlement(place.x, place.y, place.id); visualCache.set(key, v); }
  return v;
}
export function roadPath(a, b) {
  const key = a.join(',') + '>' + b.join(',');
  let p = roadCache.get(key);
  if (!p) { p = routeTerrain(a, b); roadCache.set(key, p); }
  return p;
}
