import {routePoints, routeProgress} from './travel-network.js';
// Live atlas services (v0.40): political territory, dynamic borders, live military and trade
// activity, and a compact PNG encoding of the illustrated terrain raster.
//
// Everything here is read-only with respect to the world: it never mutates simulation state
// (beyond the pre-existing lazy initializeGeography used by /map), so saved worlds, canonical
// coordinates and NPC autonomy are unaffected. Canonical coordinates stay on the 300 x 200 grid;
// visual positions come from atlas-terrain.visualSettlement exactly as the existing atlas does.
import {deflateSync} from 'node:zlib';
import * as zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import {elevation, atlasCoordinate, terrainRaster} from './atlas-terrain.js';
import {visualPosition, roadPath} from './atlas-cache.js';
export {visualPosition, roadPath};
import {initializeGeography} from './geography.js';
import {observedRegions} from './visibility.js';

export const ATLAS_LIVE_VERSION = 1;
export const TERRITORY_STEP = 2;
const COLS = 300 / TERRITORY_STEP, ROWS = 200 / TERRITORY_STEP;
// The original six realm colours, kept so the default world looks as before.
export const REALM_COLORS = ['#b88b48', '#718e76', '#8d9eae', '#657e51', '#a18475', '#779e99'];
const HOUSE_COLORS = ['#9b5d4f', '#6f6a9a', '#a3894a', '#4f7f8a', '#8a5f86', '#7f8f4b', '#b0704a', '#5d7a9e'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function hash2(x, y) { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 7919; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
function noise(x, y) { const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hash2(a, b) * (1 - u) + hash2(a + 1, b) * u) * (1 - v) + (hash2(a, b + 1) * (1 - u) + hash2(a + 1, b + 1) * u) * v; }
export function hashString(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const round = v => Math.round(v * 10000) / 10000;
const toMap = ([x, y]) => atlasCoordinate(x, y).map(round);

// ---------------------------------------------------------------------------------------------
// Static, cached geometry (depends only on canonical geography, never on mutable state).
const territoryCache = new WeakMap();
// Assigns every land cell of a 150 x 100 grid to the nearest fiefdom seat (visual position),
// with gentle domain warping so borders read as hand-drawn rather than straight lines.
// Seats are biased toward their canonical region square so realms keep their canonical shape.
export function territory(g) {
  let t = territoryCache.get(g);
  if (t) return t;
  const kingdoms = Object.values(g.places).filter(p => p.type === 'kingdom');
  const provinceOf = p => { const county = g.places[p.parent]; return county?.parent ?? p.parent; };
  const seats = Object.values(g.places).filter(p => p.type === 'fiefdom').sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map(p => { const [x, y] = visualPosition(p); return {id: p.id, region: p.region, province: provinceOf(p), x, y}; });
  const cells = new Int16Array(COLS * ROWS).fill(-1);
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const cx = (i + .5) * TERRITORY_STEP, cy = (j + .5) * TERRITORY_STEP;
    if (elevation(cx, cy) === 0) continue;
    const wx = cx + (noise(cx / 23, cy / 23) - .5) * 26 + (noise(cx / 7, cy / 7) - .5) * 7, wy = cy + (noise(cx / 23 + 31, cy / 23 + 17) - .5) * 26 + (noise(cx / 7 + 13, cy / 7 + 5) - .5) * 7;
    let home = null, homeD = Infinity;
    for (const k of kingdoms) { const d = Math.max(Math.abs(k.x - wx), Math.abs(k.y - wy)); if (d < homeD) { homeD = d; home = k.region; } }
    let best = -1, bestD = Infinity;
    for (let s = 0; s < seats.length; s++) {
      const q = seats[s], near = Math.hypot(q.x - cx, q.y - cy), d = near < 4 ? near - 100 : Math.hypot(q.x - wx, q.y - wy) + (q.region === home ? 0 : 14);
      if (d < bestD) { bestD = d; best = s; }
    }
    cells[j * COLS + i] = best;
  }
  t = {cols: COLS, rows: ROWS, step: TERRITORY_STEP, cells, seats};
  territoryCache.set(g, t);
  return t;
}

// Joins unit grid edges into polylines, then smooths them (Chaikin) for an illustrated look.
function chain(segments) {
  const adj = new Map(), used = new Uint8Array(segments.length), lines = [];
  const add = (p, e) => { let l = adj.get(p); if (!l) adj.set(p, l = []); l.push(e); };
  segments.forEach(([a, b], e) => { add(a, e); add(b, e); });
  const walk = start => {
    const line = [start]; let p = start;
    for (;;) {
      const next = (adj.get(p) ?? []).find(e => !used[e]);
      if (next === undefined) break;
      used[next] = 1; const [a, b] = segments[next]; p = a === p ? b : a; line.push(p);
    }
    return line;
  };
  for (const [p, l] of adj) if (l.length !== 2) while (l.some(e => !used[e])) lines.push(walk(p));
  for (let e = 0; e < segments.length; e++) if (!used[e]) lines.push(walk(segments[e][0]));
  return lines.filter(l => l.length > 1);
}
function chaikin(points, rounds = 3) {
  let p = points;
  // Midpoints turn grid staircases into diagonals; endpoints are kept so borders still meet.
  if (p.length > 3) { const closedLoop = p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]; const mids = []; for (let i = 0; i < p.length - 1; i++) mids.push([(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2]); p = closedLoop ? [...mids, mids[0]] : [p[0], ...mids, p.at(-1)]; }
  const closed = p.length > 3 && p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1];
  for (let r = 0; r < rounds; r++) {
    const out = closed ? [] : [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[i + 1];
      out.push([x0 * .75 + x1 * .25, y0 * .75 + y1 * .25], [x0 * .25 + x1 * .75, y0 * .25 + y1 * .75]);
    }
    if (closed) out.push(out[0]); else out.push(p.at(-1));
    p = out;
  }
  return p;
}

// ---------------------------------------------------------------------------------------------
// Political layer: recomputed from current region ownership, so conquests, defections and
// successions redraw the map without touching canonical geography.
const politicalCache = new Map();
function realmKey(r) { return r.owner ? 'owner:' + r.owner : 'region:' + r.id; }
export function politicalSignature(w) {
  const regions = Object.values(w.regions).map(r => [r.id, r.owner ?? null, w.actors[r.owner]?.name ?? null]);
  return createHash('sha1').update(JSON.stringify([regions, Object.keys(w.sieges ?? {}).sort()])).digest('hex').slice(0, 16);
}
function realmColor(owner, firstRegionIndex, actor) {
  const crown = /^crown-(\d+)$/.exec(owner ?? '');
  if (crown) return REALM_COLORS[Number(crown[1]) % REALM_COLORS.length];
  if (owner && actor) return HOUSE_COLORS[hashString(owner) % HOUSE_COLORS.length];
  return REALM_COLORS[firstRegionIndex % REALM_COLORS.length];
}
export function politicalAtlas(w) {
  const g = w.geography ?? initializeGeography(w);
  const signature = politicalSignature(w);
  const cached = politicalCache.get(signature);
  if (cached && cached.geography === g) return cached.value;
  const t = territory(g);
  const regions = Object.values(w.regions);
  const regionIndex = new Map(regions.map((r, i) => [r.id, i]));
  const keys = [...new Set(regions.map(realmKey))];
  const realms = keys.map((key, index) => {
    const own = regions.filter(r => realmKey(r) === key);
    const owner = own[0].owner ?? null, actor = owner ? w.actors[owner] : null;
    const sovereign = actor && actor.kind !== 'authority' && actor.kind !== 'ancestor';
    return {index: index + 1, key, owner, ownerName: actor?.name ?? null,
      name: sovereign ? actor.name : own.map(r => r.realm ?? r.name).filter((v, i, a) => a.indexOf(v) === i).join(' & '),
      color: realmColor(owner, regionIndex.get(own[0].id), actor), regions: own.map(r => r.id), cells: 0, anchor: null};
  });
  const realmOfRegion = new Map();
  for (const realm of realms) for (const r of realm.regions) realmOfRegion.set(r, realm);
  const provinces = [...new Set(t.seats.map(s => s.province))];
  const provinceIndex = new Map(provinces.map((p, i) => [p, i]));
  const grid = new Uint8Array(COLS * ROWS);
  const sums = realms.map(() => [0, 0, 0]);
  for (let c = 0; c < t.cells.length; c++) {
    const s = t.cells[c]; if (s < 0) continue;
    const realm = realmOfRegion.get(t.seats[s].region); if (!realm) continue;
    grid[c] = realm.index; realm.cells++;
    const acc = sums[realm.index - 1]; acc[0] += c % COLS; acc[1] += Math.floor(c / COLS); acc[2]++;
  }
  realms.forEach((realm, k) => {
    const [sx, sy, n] = sums[k]; if (!n) return;
    const mx = sx / n, my = sy / n; let best = -1, bd = Infinity;
    for (let c = 0; c < grid.length; c++) if (grid[c] === realm.index) { const d = (c % COLS - mx) ** 2 + (Math.floor(c / COLS) - my) ** 2; if (d < bd) { bd = d; best = c; } }
    realm.anchor = toMap([(best % COLS + .5) * TERRITORY_STEP, (Math.floor(best / COLS) + .5) * TERRITORY_STEP]);
  });
  // Border edges between neighbouring land cells.
  const groups = new Map();
  const edge = (c1, c2, a, b) => {
    const s1 = t.seats[t.cells[c1]], s2 = t.seats[t.cells[c2]];
    const r1 = realmOfRegion.get(s1.region), r2 = realmOfRegion.get(s2.region);
    let kind, k1, k2;
    if (r1 !== r2) { kind = 'realm'; k1 = r1.index; k2 = r2.index; }
    else if (s1.region !== s2.region) { kind = 'region'; k1 = regionIndex.get(s1.region); k2 = regionIndex.get(s2.region); }
    else if (s1.province !== s2.province) { kind = 'province'; k1 = provinceIndex.get(s1.province); k2 = provinceIndex.get(s2.province); }
    else return;
    const key = kind + ':' + Math.min(k1, k2) + ':' + Math.max(k1, k2);
    let gr = groups.get(key); if (!gr) groups.set(key, gr = {kind, segments: []});
    gr.segments.push([a, b]);
  };
  const P = (i, j) => j * (COLS + 1) + i;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const c = j * COLS + i; if (t.cells[c] < 0) continue;
    if (i + 1 < COLS && t.cells[c + 1] >= 0 && t.cells[c + 1] !== t.cells[c]) edge(c, c + 1, P(i + 1, j), P(i + 1, j + 1));
    if (j + 1 < ROWS && t.cells[c + COLS] >= 0 && t.cells[c + COLS] !== t.cells[c]) edge(c, c + COLS, P(i, j + 1), P(i + 1, j + 1));
  }
  const features = [];
  for (const [key, {kind, segments}] of groups) for (const line of chain(segments)) {
    // A closed loop of under ~24 map units is a holding's halo, not a frontier worth drawing.
    if (line.length < 14 && line[0] === line.at(-1)) continue;
    const pts = chaikin(line.map(p => [(p % (COLS + 1)) * TERRITORY_STEP, Math.floor(p / (COLS + 1)) * TERRITORY_STEP]));
    features.push({type: 'Feature', properties: {kind, key}, geometry: {type: 'LineString', coordinates: pts.map(toMap)}});
  }
  const contested = Object.entries(w.sieges ?? {}).filter(([r]) => w.regions[r]).map(([region, s]) => ({region, besieger: w.actors[s.id]?.name ?? null, progress: s.progress ?? 0, fortification: w.regions[region].fortification ?? 50}));
  const value = {version: ATLAS_LIVE_VERSION, signature, grid: {cols: COLS, rows: ROWS, step: TERRITORY_STEP, data: Buffer.from(grid).toString('base64')},
    realms, borders: {type: 'FeatureCollection', features}, contested};
  politicalCache.set(signature, {geography: g, value});
  if (politicalCache.size > 16) politicalCache.delete(politicalCache.keys().next().value);
  return value;
}

// ---------------------------------------------------------------------------------------------
// Live activity: caravans, ships, armies (stationed and marching), sieges, campaigns, weather.
// Respects the existing fog of war (observedRegions) and hides exact enemy strength.
export function strengthLabel(n) { return n >= 500 ? 'great host' : n >= 100 ? 'host' : n >= 20 ? 'company' : 'band'; }
function along(path, f) {
  if (path.length < 2) return {point: path[0], heading: 0};
  const lengths = []; let total = 0;
  for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); lengths.push(d); total += d; }
  let target = clamp(f, 0, 1) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (target <= lengths[i] || i === lengths.length - 1) {
      const u = lengths[i] ? clamp(target / lengths[i], 0, 1) : 0, a = path[i], b = path[i + 1];
      return {point: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], heading: Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI)};
    }
    target -= lengths[i];
  }
  return {point: path.at(-1), heading: 0};
}
export function regionSeat(w, regionId) {
  const p = w.geography?.places?.[regionId];
  return p ? visualPosition(p) : null;
}
export function liveActivity(w, viewerId, {limit = 120} = {}) {
  if (!w.geography) initializeGeography(w);
  const viewer = w.actors[viewerId];
  if (!viewer) throw Error('unknown viewer');
  const seen = observedRegions(w, viewerId);
  const political = politicalAtlas(w);
  const colorOfRegion = new Map();
  for (const realm of political.realms) for (const r of realm.regions) colorOfRegion.set(r, realm.color);
  const realmHome = new Map(Object.values(w.regions).map(r => [r.realm, r.id]));
  const items = [], flows = new Map();
  for (const [key, t] of Object.entries(w.routes ?? {})) {
    if (t.status !== 'traveling' || !seen.has(t.from) || !seen.has(t.to)) continue;
    const a = regionSeat(w, t.from), b = regionSeat(w, t.to); if (!a || !b) continue;
    const f = clamp(1 - (t.due - w.day) / 3, 0, 1), sea = t.mode === 'sea';
    const path = sea ? [a, b] : roadPath(a, b), {point, heading} = along(path, f), own = t.id === viewerId;
    items.push({id: 'trade-' + hashString(key).toString(36), kind: sea ? 'ship' : 'caravan', own, from: t.from, to: t.to, good: t.good,
      quantity: own ? t.quantity : undefined, eta: Math.max(0, t.due - w.day), progress: round(f), heading, x: round(point[0]), y: round(point[1]), position: toMap(point)});
    const pair = [t.from, t.to].sort().join('|');
    const flow = flows.get(pair) ?? {from: t.from, to: t.to, count: 0, goods: [], sea};
    flow.count++; if (!flow.goods.includes(t.good)) flow.goods.push(t.good);
    flows.set(pair, flow);
  }
  for (const a of Object.values(w.actors)) {
    if (!a?.alive || !(a.soldiers > 0) || w.warLedger?.captives?.[a.id]) continue;
    const march = w.travel?.[a.id], own = a.id === viewerId;
    if (!own && !(march ? seen.has(a.regionId) || seen.has(march.destination) : seen.has(a.regionId))) continue;
    const origin = regionSeat(w, a.regionId); if (!origin) continue;
    let point = origin, heading = 0, progress = null;
    const camp = w.encampments?.[a.id], campAt = camp && w.geography.places[camp.place];
    if (march?.route?.edges?.length) { // the stored road the march actually follows (travel-network.js)
      progress = routeProgress(w, march) ?? 0;
      ({point, heading} = along(routePoints(w, march.route), progress));
    } else if (march && regionSeat(w, march.destination)) { // marches from older saves
      progress = clamp(1 - (march.due - w.day) / (2 + (march.weatherDelay ?? 0)), 0, 1);
      ({point, heading} = along(roadPath(origin, regionSeat(w, march.destination)), progress));
    } else if (campAt) { // an encamped army is where its camp is, whoever is away exploring
      point = visualPosition(campAt);
    } else {
      const h = hashString(a.id), angle = (h % 360) * Math.PI / 180, radius = 3 + (h % 5);
      point = [clamp(origin[0] + Math.cos(angle) * radius, 0, 300), clamp(origin[1] + Math.sin(angle) * radius, 0, 200)];
    }
    items.push({id: 'army-' + hashString(a.id).toString(36), kind: 'army', own, actorId: a.id, commander: a.age >= 18 ? a.name : null,
      realm: a.realm ?? null, color: colorOfRegion.get(realmHome.get(a.realm)) ?? '#6b5a44', region: a.regionId,
      soldiers: own ? a.soldiers : undefined, strength: strengthLabel(a.soldiers), marching: !!march, destination: march?.destination ?? null,
      eta: march ? Math.max(0, march.due - w.day) : null, progress: progress === null ? null : round(progress), heading, x: round(point[0]), y: round(point[1]), position: toMap(point)});
  }
  for (const [region, s] of Object.entries(w.sieges ?? {})) {
    const p = regionSeat(w, region); if (!p || !seen.has(region)) continue;
    const fort = w.regions[region]?.fortification ?? 50;
    items.push({id: 'siege-' + region, kind: 'siege', own: s.id === viewerId, region, besieger: w.actors[s.id]?.name ?? null, tactic: s.tactic ?? 'standard',
      progress: round(clamp((s.progress ?? 0) / Math.max(1, fort), 0, 1)), x: round(p[0]), y: round(p[1]), position: toMap(p)});
  }
  for (const [key, c] of Object.entries(w.campaigns?.records ?? {})) {
    if (['secured', 'defeated', 'independent'].includes(c.status) || !seen.has(c.region)) continue;
    const p = regionSeat(w, c.region); if (!p) continue;
    const q = [clamp(p[0] - 5, 0, 300), clamp(p[1] + 4, 0, 200)];
    items.push({id: 'campaign-' + hashString(key).toString(36), kind: 'campaign', type: c.type, status: c.status, region: c.region,
      leader: w.actors[c.leader]?.age >= 18 ? w.actors[c.leader].name : null, x: round(q[0]), y: round(q[1]), position: toMap(q)});
  }
  for (const r of Object.values(w.regions)) {
    const p = regionSeat(w, r.id), condition = r.weather?.condition ?? (typeof r.weather === 'string' ? r.weather : null);
    if (!p || !seen.has(r.id) || !condition || condition === 'clear') continue;
    const q = [clamp(p[0] + 6, 0, 300), clamp(p[1] - 7, 0, 200)];
    items.push({id: 'weather-' + r.id, kind: 'weather', condition, region: r.id, x: round(q[0]), y: round(q[1]), position: toMap(q)});
  }
  const rank = i => (i.own ? 0 : 10) + ({siege: 1, campaign: 2, army: 3, caravan: 4, ship: 4, weather: 5}[i.kind] ?? 6);
  items.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  const counts = {};
  for (const i of items) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
  const quiet = !Object.values(w.actors).some(a => a?.alive && a.soldiers > 0) && !Object.values(w.routes ?? {}).some(t => t.status === 'traveling');
  return {version: ATLAS_LIVE_VERSION, day: w.day, signature: political.signature, quiet, items: items.slice(0, limit), truncated: items.length > limit, counts,
    flows: [...flows.values()].map(f => {
      const a = regionSeat(w, f.from), b = regionSeat(w, f.to);
      return {...f, coordinates: (f.sea ? [a, b] : roadPath(a, b)).map(toMap)};
    })};
}

// ---------------------------------------------------------------------------------------------
// PNG encoding of the illustrated raster, so browsers decode it natively (no main-thread loop
// and no multi-megabyte octet-stream on phones). Widths are restricted to a small set.
export const RASTER_WIDTHS = Object.freeze([750, 1125, 1500]);
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0; let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}
export function encodePNG(rgb, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || rgb.length !== width * height * 3) throw Error('invalid raster');
  const stride = width * 3, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // Filter type 1 (Sub) compresses smooth terrain gradients well and is cheap to compute.
    const o = y * (stride + 1), s = y * stride; raw[o] = 1;
    for (let x = 0; x < stride; x++) raw[o + 1 + x] = (rgb[s + x] - (x >= 3 ? rgb[s + x - 3] : 0)) & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}
const pngCache = new Map();
// Open-ocean colour the map background uses (atlas-client SEA). Blending the outer margin into it
// hides the raster's rectangle. Only sea pixels (canonical elevation 0) are blended; land is untouched.
export const SEA_RGB = [66, 95, 101];
export function featherEdges(px, w, h, margin = Math.round(w * .06)) {
  const out = Uint8Array.from(px);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.min(x, y, w - 1 - x, h - 1 - y);
    if (d >= margin || elevation(x * 300 / w, y * 200 / h) > 0) continue;
    const t = (1 - d / margin) ** 1.6, k = (y * w + x) * 3;
    for (let c = 0; c < 3; c++) out[k + c] = Math.round(px[k + c] * (1 - t) + SEA_RGB[c] * t);
  }
  return out;
}
export function rasterPNG(width = 1500) {
  const w = RASTER_WIDTHS.includes(width) ? width : 1500, h = Math.round(w * 2 / 3);
  let png = pngCache.get(w);
  if (!png) { png = encodePNG(featherEdges(terrainRaster(w, h), w, h), w, h); pngCache.set(w, png); }
  return {png, width: w, height: h};
}
