// Seasonal ground conditions and the inked coastline for the strategic atlas (overnight atlas, v0.40.43).
// Read-only views of server state: the season and each region's live weather (weather.js) decide where
// the atlas paints snow, mud, frost, parched ground and fog. Nothing is invented and nothing is stored.
//
// Knowledge: the season and the snowline on high ground are common knowledge, so snow caps and winter
// frost are drawn everywhere. Live weather (snowfall, mud after rain and storms, drought, fog) is drawn only
// over regions the viewer observes, the same rule as the weather markers (visibility.js).
import {createHash} from 'node:crypto';
import {elevation, atlasCoordinate} from './atlas-terrain.js';
import {territory, chain, chaikin} from './atlas-live.js';
import {initializeGeography} from './geography.js';
import {weatherCondition} from './weather.js';

export const SEASON_VERSION = 2; // 2: every other land cell carries the seasonal wash (atlas round 2)
export const SEASON_COLS = 300, SEASON_ROWS = 200;
export const GROUND = Object.freeze({none: 0, snowcap: 1, snow: 2, mud: 3, parched: 4, fog: 5, frost: 6, wash: 7});
// Snowline in metres by season (the highest peaks reach about 2,750 m).
export const SNOWLINE = Object.freeze({winter: 1000, spring: 1950, summer: 2450, autumn: 2050});
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

export function seasonOf(w) {
  const s = Object.values(w.regions ?? {}).map(r => r.weather?.season).find(x => SEASONS.includes(x));
  return s ?? SEASONS[Math.floor(Math.max(0, w.day ?? 0) / 90) % 4];
}

let elevationGrid = null;
function elevations() {
  if (elevationGrid) return elevationGrid;
  elevationGrid = new Float32Array(SEASON_COLS * SEASON_ROWS);
  for (let j = 0; j < SEASON_ROWS; j++) for (let i = 0; i < SEASON_COLS; i++) elevationGrid[j * SEASON_COLS + i] = elevation(i + .5, j + .5);
  return elevationGrid;
}

const cache = new Map();
// seen: Set of region ids the viewer observes.
export function seasonalAtlas(w, seen) {
  const g = w.geography ?? initializeGeography(w), season = seasonOf(w);
  const weather = Object.values(w.regions).filter(r => seen.has(r.id)).map(r => [r.id, weatherCondition(r.weather)]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const signature = createHash('sha1').update(JSON.stringify([SEASON_VERSION, season, weather])).digest('hex').slice(0, 16);
  const hit = cache.get(signature);
  if (hit && hit.places === g.places) return hit.value;
  const t = territory(g), h = elevations(), line = SNOWLINE[season];
  const live = new Map(weather);
  const grid = new Uint8Array(SEASON_COLS * SEASON_ROWS);
  const counts = {};
  for (let j = 0; j < SEASON_ROWS; j++) for (let i = 0; i < SEASON_COLS; i++) {
    const k = j * SEASON_COLS + i, e = h[k];
    if (e === 0) continue;
    const seat = t.cells[Math.floor(j / t.step) * t.cols + Math.floor(i / t.step)];
    const region = seat >= 0 ? t.seats[seat].region : null, c = region ? live.get(region) : undefined;
    let v = e > line ? GROUND.snowcap : 0;
    if (!v && c === 'snow' && e > 60) v = GROUND.snow;
    else if (!v && (c === 'rain' || c === 'storm') && e < 900) v = GROUND.mud;
    else if (!v && c === 'drought' && e < 1200) v = GROUND.parched;
    else if (!v && c === 'fog' && e < 700) v = GROUND.fog;
    else if (!v && season === 'winter' && e < line) v = GROUND.frost;
    if (!v) v = GROUND.wash; // the season's colour over the rest of the land (spring green, summer gold, autumn russet)
    grid[k] = v;
    if (v) counts[v] = (counts[v] ?? 0) + 1;
  }
  const value = {version: SEASON_VERSION, signature, season, snowline: line,
    conditions: Object.fromEntries(weather), grid: {cols: SEASON_COLS, rows: SEASON_ROWS, data: Buffer.from(grid).toString('base64')}, counts};
  cache.set(signature, {places: g.places, value});
  if (cache.size > 16) cache.delete(cache.keys().next().value);
  return value;
}

// Coastline as smoothed lines in atlas coordinates, from the canonical elevation (static, cached).
let coastCache = null;
export function coastline() {
  if (coastCache) return coastCache;
  const h = elevations(), W = SEASON_COLS, H = SEASON_ROWS, land = k => h[k] > 0, P = (i, j) => j * (W + 1) + i, segments = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (i + 1 < W && land(k) !== land(k + 1)) segments.push([P(i + 1, j), P(i + 1, j + 1)]);
    if (j + 1 < H && land(k) !== land(k + W)) segments.push([P(i, j + 1), P(i + 1, j + 1)]);
  }
  const features = [];
  for (const l of chain(segments)) {
    if (l.length < 6) continue; // single-cell specks
    const pts = chaikin(l.map(p => [p % (W + 1), Math.floor(p / (W + 1))]), 2);
    const simple = pts.filter((_, n) => n % 2 === 0 || n === pts.length - 1);
    features.push({type: 'Feature', properties: {kind: 'coast', length: l.length}, geometry: {type: 'LineString', coordinates: simple.map(([x, y]) => atlasCoordinate(x, y).map(v => Math.round(v * 1000) / 1000))}});
  }
  coastCache = {type: 'FeatureCollection', features};
  return coastCache;
}
