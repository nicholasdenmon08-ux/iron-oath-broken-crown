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
import {atlasSight, relationTo, armySight, dayProgress, travelRegion, destinationKnown, nameable, reportedArmies, homeRegion, caravanVisible, reportedCaravans} from './atlas-sight.js';
import {heraldryOf} from './appearance.js';
import {displayName} from './npc-identity.js';
import {seaLane, distanceToSea, anchorage} from './atlas-sea.js';
import {withRelief} from './atlas-relief.js';
import {paintExtent, DEEP_SEA} from './atlas-paint.js';
export {seaLane};
import {DAY_MS} from './world-clock.js';
import {hourOf, phaseOf, PHASE_LABEL} from './npc-schedule.js';

export const ATLAS_LIVE_VERSION = 1;
export const TERRITORY_STEP = 2;
const COLS = 300 / TERRITORY_STEP, ROWS = 200 / TERRITORY_STEP;
// The original six realm colours, kept so the default world looks as before.
export const REALM_COLORS = ['#b88b48', '#718e76', '#8d9eae', '#657e51', '#a18475', '#779e99'];
const HOUSE_COLORS = ['#9b5d4f', '#6f6a9a', '#a3894a', '#4f7f8a', '#8a5f86', '#7f8f4b', '#b0704a', '#5d7a9e'];
// Original CK-style political map palette (POLITICAL-MAP-101): high-distinction hues paired with
// varied lightness and non-hue hatch/dot patterns for colorblind accessibility.
export const POLITICAL_PALETTE = Object.freeze([
  {color: '#d99b26', pattern: 'diagonal', label: 'Yamamah'},     // burnished saffron amber
  {color: '#b83a3a', pattern: 'cross', label: 'Ashford'},        // imperial crimson-oxblood
  {color: '#3b6fb6', pattern: 'horizontal', label: 'Northreach'}, // glacial cobalt-steel
  {color: '#2f8f5b', pattern: 'dot', label: 'Valewood'},         // deep emerald
  {color: '#86529c', pattern: 'vertical', label: 'Dunmere'},     // heather plum-violet
  {color: '#1f8a96', pattern: 'solid', label: 'Westmark'},       // royal coastal teal
]);
export const POLITICAL_HOUSE_COLORS = Object.freeze([
  '#c44b4b', '#3f76c2', '#349464', '#cf9328', '#8d5aa8', '#1e8c96', '#b86239', '#5a6cb5',
]);
const PATTERNS = ['diagonal', 'cross', 'horizontal', 'dot', 'vertical', 'solid'];
export function shadeHex(hex, factor = 0) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const clampByte = v => Math.max(0, Math.min(255, Math.round(v)));
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const shift = ch => factor >= 0 ? clampByte(ch + (255 - ch) * factor) : clampByte(ch * (1 + factor));
  return '#' + [shift(r), shift(g), shift(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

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
export function chain(segments) {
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
export function chaikin(points, rounds = 3) {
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
  const regions = Object.values(w.regions).map(r => [r.id, r.owner ?? null, occupierOf(r), w.actors[r.owner]?.name ?? null, w.actors[r.owner]?.age >= 18]);
  const campaigns = Object.entries(w.campaigns?.records ?? {}).filter(([, c]) => c && !['secured', 'defeated', 'independent'].includes(c.status)).map(([k, c]) => [k, c.region, c.status]).sort();
  return createHash('sha1').update(JSON.stringify([regions, Object.keys(w.sieges ?? {}).sort(), campaigns])).digest('hex').slice(0, 16);
}
function realmColor(owner, firstRegionIndex, actor) {
  const crown = /^crown-(\d+)$/.exec(owner ?? '');
  if (crown) return REALM_COLORS[Number(crown[1]) % REALM_COLORS.length];
  if (owner && actor) return HOUSE_COLORS[hashString(owner) % HOUSE_COLORS.length];
  return REALM_COLORS[firstRegionIndex % REALM_COLORS.length];
}
function politicalRealmStyle(owner, firstRegionIndex, actor) {
  const crown = /^crown-(\d+)$/.exec(owner ?? '');
  if (crown) {
    const entry = POLITICAL_PALETTE[Number(crown[1]) % POLITICAL_PALETTE.length];
    return {politicalColor: entry.color, pattern: entry.pattern};
  }
  if (owner && actor) {
    const h = hashString(owner);
    return {politicalColor: POLITICAL_HOUSE_COLORS[h % POLITICAL_HOUSE_COLORS.length], pattern: PATTERNS[h % PATTERNS.length]};
  }
  const entry = POLITICAL_PALETTE[firstRegionIndex % POLITICAL_PALETTE.length];
  return {politicalColor: entry.color, pattern: entry.pattern};
}
// realm-wars.js takeRegion records a conquest as r.occupation = {sovereign, holder, ...} (and makes the holder r.owner);
// the older r.occupiedBy shape is still honoured. The lawful sovereign keeps the right until a peace gives it up.
const occupierOf = r => (r?.occupation ? (r.occupation.holder !== r.occupation.sovereign ? r.occupation.holder : null)
  : (r?.occupiedBy && r.occupiedBy !== r.owner ? r.occupiedBy : null)) ?? null;
function regionSovereignty(w, regionId) {
  const r = w.regions[regionId];
  if (occupierOf(r)) return 'occupied';
  if (w.sieges?.[regionId]) return 'contested';
  if (Object.values(w.campaigns?.records ?? {}).some(c => c?.region === regionId && !['secured', 'defeated', 'independent'].includes(c.status))) return 'contested';
  return 'lawful';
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
    // A child ruler is never named on the map; the realm keeps its kingdom name (a regency).
    const minor = sovereign && !(actor.age >= 18);
    const {politicalColor, pattern} = politicalRealmStyle(owner, regionIndex.get(own[0].id), actor);
    const statuses = own.map(r => regionSovereignty(w, r.id));
    const sovereignty = statuses.includes('occupied') ? 'occupied' : statuses.includes('contested') ? 'contested' : 'lawful';
    return {index: index + 1, key, owner, ownerName: minor ? null : actor?.name ?? null, arms: sovereign && !minor ? armsOf(w, actor) : null,
      name: sovereign && !minor ? actor.name : own.map(r => r.realm ?? r.name).filter((v, i, a) => a.indexOf(v) === i).join(' & '),
      color: realmColor(owner, regionIndex.get(own[0].id), actor), politicalColor, pattern, sovereignty,
      regions: own.map(r => r.id), cells: 0, anchor: null};
  });
  const realmOfRegion = new Map();
  for (const realm of realms) for (const r of realm.regions) realmOfRegion.set(r, realm);
  const provinces = [...new Set(t.seats.map(s => s.province))].sort();
  const provinceIndex = new Map(provinces.map((p, i) => [p, i]));
  const grid = new Uint8Array(COLS * ROWS);
  const provinceGrid = new Uint8Array(COLS * ROWS);
  const sums = realms.map(() => [0, 0, 0]);
  for (let c = 0; c < t.cells.length; c++) {
    const s = t.cells[c]; if (s < 0) continue;
    const seat = t.seats[s];
    const realm = realmOfRegion.get(seat.region); if (!realm) continue;
    grid[c] = realm.index; realm.cells++;
    provinceGrid[c] = (provinceIndex.get(seat.province) ?? 0) + 1;
    const acc = sums[realm.index - 1]; acc[0] += c % COLS; acc[1] += Math.floor(c / COLS); acc[2]++;
  }
  realms.forEach((realm, k) => {
    const [sx, sy, n] = sums[k]; if (!n) return;
    const mx = sx / n, my = sy / n; let best = -1, bd = Infinity;
    // the name sits on the realm's lowland heart, never on a mountain range
    for (let c = 0; c < grid.length; c++) if (grid[c] === realm.index) { const d = (c % COLS - mx) ** 2 + (Math.floor(c / COLS) - my) ** 2 + (elevation((c % COLS + .5) * TERRITORY_STEP, (Math.floor(c / COLS) + .5) * TERRITORY_STEP) > 1100 ? 1e6 : 0); if (d < bd) { bd = d; best = c; } }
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
    let gr = groups.get(key); if (!gr) groups.set(key, gr = {kind, realms: kind === 'realm' ? [r1.index, r2.index] : [r1.index], regions: [s1.region, s2.region], segments: []});
    gr.segments.push([a, b]);
  };
  const P = (i, j) => j * (COLS + 1) + i;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const c = j * COLS + i; if (t.cells[c] < 0) continue;
    if (i + 1 < COLS && t.cells[c + 1] >= 0 && t.cells[c + 1] !== t.cells[c]) edge(c, c + 1, P(i + 1, j), P(i + 1, j + 1));
    if (j + 1 < ROWS && t.cells[c + COLS] >= 0 && t.cells[c + COLS] !== t.cells[c]) edge(c, c + COLS, P(i, j + 1), P(i + 1, j + 1));
  }
  const features = [];
  for (const [key, {kind, realms: edgeRealms, regions: edgeRegions, segments}] of groups) for (const line of chain(segments)) {
    // A closed loop of under ~24 map units is a holding's halo, not a frontier worth drawing.
    if (line.length < 14 && line[0] === line.at(-1)) continue;
    const pts = chaikin(line.map(p => [(p % (COLS + 1)) * TERRITORY_STEP, Math.floor(p / (COLS + 1)) * TERRITORY_STEP]));
    features.push({type: 'Feature', properties: {kind, key, realms: [...new Set(edgeRealms)], regions: [...new Set(edgeRegions)]}, geometry: {type: 'LineString', coordinates: pts.map(toMap)}});
  }
  const contested = Object.entries(w.sieges ?? {}).filter(([r]) => w.regions[r]).map(([region, s]) => {
    const b = w.actors[s.id];
    const besieger = b && b.age >= 18 && b.kind !== 'authority' && b.kind !== 'ancestor' ? b.name : null;
    return {region, kind: 'siege', besieger, progress: s.progress ?? 0, fortification: w.regions[region].fortification ?? 50};
  });
  const occupied = regions.filter(r => occupierOf(r)).map(r => {
    const occ = w.actors[occupierOf(r)];
    const occupier = occ && occ.age >= 18 && occ.kind !== 'authority' && occ.kind !== 'ancestor' ? occ.name : null;
    return {region: r.id, kind: 'occupied', occupier};
  });
  const value = {version: ATLAS_LIVE_VERSION, signature,
    grid: {cols: COLS, rows: ROWS, step: TERRITORY_STEP, data: Buffer.from(grid).toString('base64')},
    provinceGrid: {cols: COLS, rows: ROWS, step: TERRITORY_STEP, data: Buffer.from(provinceGrid).toString('base64')},
    realms, borders: {type: 'FeatureCollection', features}, contested, occupied};
  politicalCache.set(signature, {geography: g, value});
  if (politicalCache.size > 16) politicalCache.delete(politicalCache.keys().next().value);
  return value;
}

// Viewer-knowledge-scoped subordinate house/province shade overlay (POLITICAL-MAP-101).
// Never leaks concealed heirs, minors, or other players' private holdings or fealty oaths.
export function houseOverlay(w, viewerId, sight = atlasSight(w, viewerId), political = politicalAtlas(w)) {
  const g = w.geography ?? initializeGeography(w);
  const t = territory(g);
  const provinces = [...new Set(t.seats.map(s => s.province))].sort();
  const realmOfRegion = new Map();
  for (const realm of political.realms) for (const r of realm.regions) realmOfRegion.set(r, realm);
  const shades = [-0.20, 0.08, -0.10, 0.18, -0.26, 0.0, 0.14, -0.14];
  const houses = provinces.map((provId, idx) => {
    const place = g.places[provId];
    const region = place?.region ?? provId.split('-').slice(0, 2).join('-');
    const realm = realmOfRegion.get(region);
    const parentColor = realm?.politicalColor ?? '#7f8c96';
    const shift = shades[hashString(provId) % shades.length];
    const shadeColor = shadeHex(parentColor, shift);
    // Authoritative holder: province governor/owner if public & permitted for this viewer.
    const rawHolderId = place?.owner ?? place?.governor ?? null;
    const holder = rawHolderId ? w.actors[rawHolderId] : null;
    const isSelf = rawHolderId && rawHolderId === viewerId;
    const isPublicNpc = holder && holder.kind === 'npc' && !holder.accountId && holder.id !== 'rowan';
    const permitted = Boolean(isSelf || (isPublicNpc && sight.seen.has(region) && nameable(sight, holder)));
    const status = regionSovereignty(w, region);
    return {
      index: idx + 1,
      id: provId,
      name: place?.name ?? provId,
      region,
      realmKey: realm?.key ?? null,
      parentColor,
      shadeColor,
      pattern: realm?.pattern ?? 'solid',
      status,
      holderName: permitted ? (isSelf ? holder.name : displayName(w, holder)) : null,
      holderLabel: permitted ? (isSelf ? holder.name : displayName(w, holder)) : (rawHolderId ? 'Unconfirmed holding' : 'Crown lands'),
      holderConfirmed: permitted || !rawHolderId,
    };
  });
  return houses;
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
// At most n points of a path, evenly spaced, ends kept (sea-lane flows stay small on the wire).
export function thin(path, n) { if (path.length <= n) return path; const step = (path.length - 1) / (n - 1); return Array.from({length: n}, (_, k) => path[Math.round(k * step)]); }
export function regionSeat(w, regionId) {
  const p = w.geography?.places?.[regionId];
  return p ? visualPosition(p) : null;
}
// The part of a path between two length fractions (a < b), for today's leg of a journey.
export function subPath(path, a, b) {
  if (path.length < 2) return path.slice();
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = lengths.at(-1) || 1, from = clamp(a, 0, 1) * total, to = clamp(b, 0, 1) * total;
  const out = [along(path, a).point];
  for (let i = 1; i < path.length - 1; i++) if (lengths[i] > from && lengths[i] < to) out.push(path[i]);
  out.push(along(path, b).point);
  if (out.length <= 24) return out;
  const step = (out.length - 1) / 23; // keep the payload small: at most 24 points per leg
  return Array.from({length: 24}, (_, k) => out[Math.round(k * step)]);
}
// Positions between whole days: the world advances one day per real hour, so a party's position is
// interpolated along its real route between today's and tomorrow's progress, by the real time left until
// the next world day. With the clock stopped, parties stay at today's position.
function timeline(w, t, defaultDays, clock) {
  const p0 = dayProgress(w, t, defaultDays), p1 = dayProgress(w, t, defaultDays, w.day + 1);
  if (!clock || !(p1 > p0)) return {p0, p1, p: p0, t0: null, t1: null};
  const t1 = clock.nextTickAt, t0 = t1 - DAY_MS, f = clamp((clock.now - t0) / DAY_MS, 0, 1);
  return {p0, p1, p: p0 + (p1 - p0) * f, t0, t1};
}
function placed(path, tl) {
  const {point, heading} = along(path, tl.p);
  const out = {progress: round(tl.p), heading, x: round(point[0]), y: round(point[1]), position: toMap(point)};
  if (tl.t0 != null) out.motion = {t0: tl.t0, t1: tl.t1, segment: subPath(path, tl.p0, tl.p1).map(toMap)};
  return out;
}
function staticAt(point) { return {x: round(point[0]), y: round(point[1]), position: toMap(point)}; }
function jitter(origin, key, min = 3, spread = 5) {
  const h = hashString(key), angle = (h % 360) * Math.PI / 180, radius = min + (h % spread);
  return [clamp(origin[0] + Math.cos(angle) * radius, 0, 300), clamp(origin[1] + Math.sin(angle) * radius, 0, 200)];
}
export function armsOf(w, actor) {
  if (!actor) return null;
  const h = heraldryOf(w, actor);
  return {field: h.colours?.field ?? '#6b5a44', other: h.colours?.other ?? '#e8e4d8', division: h.division ?? 'plain', charge: h.charge ?? 'none'};
}
export function fleetLabel(n) { return n >= 30 ? 'armada' : n >= 10 ? 'fleet' : n >= 3 ? 'squadron' : 'a few ships'; }
// The port of a region for ships and fleets: its most coastal place (atlas round 2; before, any place tagged
// 'coast' nearest the seat, which could stand far inland). Sea routes between ports follow seaLane.
const portCache = new WeakMap();
export function portOf(w, regionId) {
  const g = w.geography; if (!g) return null;
  let ports = portCache.get(g.places);
  if (!ports) portCache.set(g.places, ports = new Map());
  if (ports.has(regionId)) return ports.get(regionId);
  // The region's place standing closest to open water (as drawn), then nearest its seat; ids break ties.
  const seat = regionSeat(w, regionId); let best = null, bd = Infinity;
  if (seat) for (const p of Object.values(g.places).filter(p => p.region === regionId).sort((x, y) => x.id < y.id ? -1 : x.id > y.id ? 1 : 0)) { const q = visualPosition(p), d = distanceToSea(q[0], q[1]) * 1000 + Math.hypot(q[0] - seat[0], q[1] - seat[1]); if (d < bd) { bd = d; best = q; } }
  const value = best ?? seat; ports.set(regionId, value);
  return value;
}
function placePoint(w, id) { const p = w.geography?.places?.[id]; return p ? visualPosition(p) : null; }
// The path a stored journey or march follows: its stored road route, a sea crossing between ports, or
// for older records the terrain road between the two seats.
export function travelPath(w, t, originRegion) {
  if (t.route?.edges?.length) { const pts = routePoints(w, t.route); if (pts?.length > 1) return pts; }
  const destRegion = w.regions[t.destination] ? t.destination : w.geography?.places?.[t.destination]?.region;
  if (t.mode === 'sea') { const a = portOf(w, originRegion), b = portOf(w, destRegion); return a && b ? seaLane(a, b) : null; }
  const a = regionSeat(w, originRegion), b = w.regions[t.destination] ? regionSeat(w, t.destination) : placePoint(w, t.destination);
  return a && b ? roadPath(a, b) : null;
}

// People on the atlas (task #7): named people the viewer may see at local zoom. Only real actors, and only:
// - the viewer (always, where they stand, unless their journey or march is already drawn as a mover);
// - adult, nameable (heir-privacy) non-player characters with a proper name, standing in a region the viewer
//   observes, not travelling, not captive and not leading an army (armies are drawn as armies).
// Other players, Rowan and any account-backed character are never placed here: their whereabouts are private.
// Generic inhabitants ("<realm> inhabitant 12") are counted per observed region instead of named.
// A person stands at the place the world records for them (w.exploration.locations); without one, near
// their region's seat (marked `approximate`, so the client never claims a precise place).
export const GENERIC_NAME = /\binhabitant \d+$/i;
export function peopleInSight(w, viewerId, sight = atlasSight(w, viewerId), {limit = 48, perPlace = 5} = {}) {
  if (!w.geography) initializeGeography(w);
  const places = w.geography.places, locations = w.exploration?.locations ?? {}, journeys = w.exploration?.journeys ?? {};
  const people = [], crowd = new Map(), perAt = new Map();
  const where = a => {
    const at = places[locations[a.id]];
    if (at && at.region === a.regionId) return {place: at.id, placeName: at.name, approximate: false, ...staticAt(visualPosition(at))};
    const seat = regionSeat(w, a.regionId); if (!seat) return null;
    return {place: null, placeName: null, approximate: true, ...staticAt(jitter(seat, 'person-' + a.id, 1.2, 3))};
  };
  const me = w.actors[viewerId];
  if (me?.alive && !w.travel?.[viewerId] && !journeys[viewerId] && !w.warLedger?.captives?.[viewerId]) {
    const at = where(me); if (at) people.push({id: 'person-' + hashString(viewerId).toString(36), own: true, tier: 0, relation: 'own', name: me.name, region: me.regionId, regionName: w.regions[me.regionId]?.name ?? null, ...at});
  }
  const rulers = new Map(Object.values(w.regions).map(r => [r.owner, r]));
  const cands = [], office = new Map();
  for (const p of Object.values(places)) {
    if (p.governor && !office.has(p.governor)) office.set(p.governor, 'Governor of ' + p.name);
    if (p.commander && !office.has(p.commander)) office.set(p.commander, 'Commander of ' + p.name);
  }
  for (const a of Object.values(w.actors)) {
    if (!a?.alive || a.id === viewerId || a.kind !== 'npc' || a.accountId || a.id === 'rowan') continue;
    if (!sight.seen.has(a.regionId) || w.travel?.[a.id] || journeys[a.id] || w.warLedger?.captives?.[a.id] || a.soldiers > 0) continue;
    if (!nameable(sight, a)) continue;
    if (GENERIC_NAME.test(a.name ?? '')) { crowd.set(a.regionId, (crowd.get(a.regionId) ?? 0) + 1); continue; }
    // Notability from real state only: rulers; lords who hold a fief, governors and garrison commanders; then by renown.
    const ruled = rulers.get(a.id), holds = office.get(a.id) ?? (a.fiefdom && places[a.fiefdom] ? 'Lord of ' + places[a.fiefdom].name : null);
    const tier = ruled ? 0 : holds ? 1 : 2;
    cands.push({a, tier, rank: tier * 1e6 - (a.renown ?? 0) * 100 - (a.influence ?? 0), role: ruled ? 'Ruler of ' + ruled.name : holds});
  }
  cands.sort((x, y) => x.rank - y.rank || (x.a.id < y.a.id ? -1 : 1));
  for (const {a, role, tier} of cands) {
    if (people.length >= limit) break;
    const at = where(a); if (!at) continue;
    const key = at.place ?? a.regionId, n = perAt.get(key) ?? 0; if (n >= perPlace) continue; perAt.set(key, n + 1);
    const rel = relationTo(w, sight, a.id) ?? (a.regionId === me?.regionId ? 'realm' : 'foreign');
    people.push({id: 'person-' + hashString(a.id).toString(36), actorId: a.id, own: false, name: displayName(w, a), role, tier, relation: rel, region: a.regionId, regionName: w.regions[a.regionId]?.name ?? null, ...at});
  }
  const townsfolk = [...crowd].map(([region, count]) => { const seat = regionSeat(w, region); return seat && {region, regionName: w.regions[region]?.name ?? null, count, ...staticAt(seat)}; }).filter(Boolean);
  return {people, townsfolk};
}

export function liveActivity(w, viewerId, {limit = 120, now = null, clockRunning = false} = {}) {
  if (!w.geography) initializeGeography(w);
  const sight = atlasSight(w, viewerId), seen = sight.seen;
  const clock = clockRunning && Number.isFinite(w.clock?.nextTickAt) ? {now: now ?? Date.now(), nextTickAt: w.clock.nextTickAt} : null;
  const political = politicalAtlas(w);
  const colorOfRegion = new Map();
  for (const realm of political.realms) for (const r of realm.regions) colorOfRegion.set(r, realm.color);
  const colorOf = a => colorOfRegion.get(homeRegion(w, a)) ?? '#6b5a44';
  const named = a => nameable(sight, a) ? displayName(w, a) : null;
  const items = [], flows = new Map(), shownArmies = new Set();
  // Trade shipments (layers.js openRoute): a fixed three-day passage.
  for (const [key, t] of Object.entries(w.routes ?? {})) {
    const own = t.id === viewerId;
    if (t.status !== 'traveling' || !(own || (seen.has(t.from) && seen.has(t.to)))) continue;
    const a = regionSeat(w, t.from), b = regionSeat(w, t.to); if (!a || !b) continue;
    const sea = t.mode === 'sea', path = sea ? seaLane(portOf(w, t.from), portOf(w, t.to)) ?? [a, b] : roadPath(a, b);
    const tl = timeline(w, {due: t.due, departed: t.due - 3}, 3, clock);
    items.push({id: 'trade-' + hashString(key).toString(36), kind: sea ? 'ship' : 'caravan', own, relation: own ? 'own' : 'observed', from: t.from, to: t.to, good: t.good,
      quantity: own ? t.quantity : undefined, eta: Math.max(0, t.due - w.day), ...placed(path, tl)});
    if (!seen.has(t.from) || !seen.has(t.to)) continue;
    const pair = [t.from, t.to].sort().join('|');
    const flow = flows.get(pair) ?? {from: t.from, to: t.to, count: 0, goods: [], sea};
    flow.count++; if (!flow.goods.includes(t.good)) flow.goods.push(t.good);
    flows.set(pair, flow);
  }
  const journeys = w.exploration?.journeys ?? {};
  for (const a of Object.values(w.actors)) {
    if (!a?.alive || w.warLedger?.captives?.[a.id]) continue;
    const march = w.travel?.[a.id];
    if (a.soldiers > 0) { // armies, stationed, encamped or marching
      const s = armySight(w, sight, a); if (!s) continue;
      const origin = regionSeat(w, a.regionId); if (!origin) continue;
      const camp = w.encampments?.[a.id], campAt = camp && w.geography.places[camp.place];
      const own = s.relation === 'own', known = march && destinationKnown(sight, s.relation, march.destination);
      let where = null;
      const path = march && travelPath(w, march, a.regionId);
      if (path) where = placed(path, timeline(w, march, march.route ? 3 : 2 + (march.weatherDelay ?? 0), clock));
      else if (campAt) where = {...staticAt(visualPosition(campAt)), progress: null, heading: 0};
      else where = {...staticAt(jitter(origin, a.id)), progress: null, heading: 0};
      const commander = named(a);
      shownArmies.add(a.id);
      items.push({id: 'army-' + hashString(a.id).toString(36), kind: 'army', own, relation: s.relation, actorId: a.id, commander, arms: commander ? armsOf(w, a) : null,
        realm: a.realm ?? null, color: colorOf(a), region: s.region, soldiers: own ? a.soldiers : undefined, strength: strengthLabel(a.soldiers),
        marching: !!march, sea: march?.mode === 'sea' || undefined, destination: known ? march.destination : null, eta: known ? Math.max(0, march.due - w.day) : null,
        encamped: !march && !!camp, camp: !march && camp ? {place: campAt?.name ?? null, since: camp.since} : undefined, ...where});
      continue;
    }
    const trip = march ?? journeys[a.id];
    if (!trip) continue;
    if (trip.with || trip.detached) continue; // a companion is where their lord is: shown with the lord's own party (travel-party.js), never giving away another player's journey
    const own = a.id === viewerId, relation = own ? 'own' : relationTo(w, sight, a.id);
    // Other players' personal journeys are private; adult non-player travellers and merchants are not.
    if (!own && (a.kind !== 'npc' || !nameable(sight, a))) continue;
    const merchant = !!march?.commercial, dayLen = merchant ? 2 : 3;
    const progress = dayProgress(w, trip, dayLen), region = travelRegion(w, trip, a.regionId, progress);
    if (merchant ? !caravanVisible(sight, own, region) : !relation && !seen.has(region)) continue; // caravan fog of war
    const path = travelPath(w, trip, a.regionId); if (!path) continue;
    const destRegion = w.regions[trip.destination] ? trip.destination : w.geography.places[trip.destination]?.region ?? null;
    const known = destinationKnown(sight, relation ?? 'observed', destRegion);
    const destName = !known ? null : w.regions[trip.destination]?.name ?? w.geography.places[trip.destination]?.name ?? null;
    items.push({id: (merchant ? 'merchant-' : 'traveller-') + hashString(a.id).toString(36), kind: merchant ? 'caravan' : 'traveller', merchant: merchant || undefined, own, relation: relation ?? 'observed',
      traveller: merchant && !own ? null : named(a), from: a.regionId, region, to: known ? destRegion : null, destinationName: destName,
      shipper: merchant ? (own ? 'Your caravan' : 'Merchants of ' + (w.regions[homeRegion(w, a)]?.name ?? 'the realm')) : undefined,
      eta: known ? Math.max(0, trip.due - w.day) : null, paused: own && !march && trip.paused ? true : undefined, ...placed(path, timeline(w, trip, dayLen, clock))});
  }
  // Reinforcement columns sent between houses (great-houses.js): a fixed three-day march.
  for (const [key, c] of Object.entries(w.greatHouses?.convoys ?? {})) {
    if (!(c?.due > w.day)) continue;
    const t = {due: c.due, departed: c.due - 3, destination: c.to};
    const own = c.sender === viewerId || c.receiver === viewerId, relation = own ? 'own' : relationTo(w, sight, c.sender) ?? relationTo(w, sight, c.receiver);
    const region = travelRegion(w, t, c.from, dayProgress(w, t, 3));
    if (!caravanVisible(sight, own, region)) continue; // caravan fog of war: columns are caravans (world-depth.js)
    const a = regionSeat(w, c.from), b = regionSeat(w, c.to); if (!a || !b) continue;
    const n = Object.values(c.units ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    const known = destinationKnown(sight, relation ?? 'observed', c.to);
    items.push({id: 'column-' + hashString(key).toString(36), kind: 'column', own, relation: relation ?? 'observed', from: c.from, region, to: known ? c.to : null,
      strength: strengthLabel(n), soldiers: own ? n : undefined, sender: named(w.actors[c.sender]), arms: named(w.actors[c.sender]) ? armsOf(w, w.actors[c.sender]) : null,
      color: colorOf(w.actors[c.sender]), eta: known ? Math.max(0, c.due - w.day) : null, ...placed(roadPath(a, b), timeline(w, t, 3, clock))});
  }
  // War fleets (maritime.js): in port, or on a three-day voyage between two coasts.
  for (const f of Object.values(w.maritime?.fleets ?? {})) {
    if (!(f?.ships > 0)) continue;
    const own = [f.owner, f.admiral, f.nominee].includes(viewerId), relation = own ? 'own' : relationTo(w, sight, f.owner);
    const v = f.voyage, t = v ? {due: v.due, departed: v.due - 3, destination: v.to} : null;
    const region = v ? travelRegion(w, t, v.from, dayProgress(w, t, 3)) : f.region;
    if (!relation && !seen.has(region)) continue;
    let where;
    if (v) { const a = portOf(w, v.from), b = portOf(w, v.to); if (!a || !b) continue; where = placed(seaLane(a, b), timeline(w, t, 3, clock)); }
    else { const p = portOf(w, f.region); if (!p) continue; where = {...staticAt(anchorage(p, f.id)), progress: null, heading: 0}; }
    const owner = w.actors[f.owner], known = v && destinationKnown(sight, relation ?? 'observed', v.to);
    items.push({id: 'fleet-' + hashString(f.id).toString(36), kind: 'fleet', own, relation: relation ?? 'observed', region, ships: own ? f.ships : undefined, strength: fleetLabel(f.ships),
      admiral: named(w.actors[f.admiral]), owner: named(owner), arms: named(owner) ? armsOf(w, owner) : null, color: colorOf(owner), sailing: !!v,
      to: known ? v.to : null, eta: known ? Math.max(0, v.due - w.day) : null, ...where});
  }
  // Stale sightings from scouts and agents, for armies not in view now.
  for (const [actorId, r] of reportedArmies(w, sight)) {
    if (shownArmies.has(actorId)) continue;
    const a = w.actors[actorId], seat = regionSeat(w, r.region); if (!a || !seat) continue;
    const commander = named(a);
    items.push({id: 'army-' + hashString(actorId).toString(36), kind: 'army', own: false, relation: 'reported', stale: true, source: r.source, reportedDay: r.day, confidence: r.confidence ?? undefined,
      actorId, commander, arms: commander ? armsOf(w, a) : null, color: colorOf(a), region: r.region,
      soldiers: r.source === 'scout' ? r.soldiers : undefined, strength: r.band ?? strengthLabel(r.soldiers ?? 0), marching: false, destination: null, eta: null,
      progress: null, heading: 0, ...staticAt(jitter(seat, actorId + ':' + r.day))});
  }
  // Stale caravan sightings from agents and distant holdings (atlas-sight.js): anonymous, dated, at the region seat.
  for (const rep of reportedCaravans(w, sight)) {
    const seat = regionSeat(w, rep.region); if (!seat) continue;
    rep.caravans.forEach((c, i) => { const key = rep.source + ':' + rep.region + ':' + rep.day + ':' + i;
      items.push({id: 'reported-' + hashString(key).toString(36), kind: c.kind, own: false, relation: 'reported', stale: true, source: rep.source, reportedDay: rep.day,
        confidence: rep.confidence ?? undefined, region: rep.region, good: c.good ?? undefined, shipper: c.shipper ?? undefined, strength: c.strength ?? undefined,
        to: null, eta: null, progress: null, heading: 0, ...staticAt(jitter(seat, key))}); });
  }
  for (const [region, s] of Object.entries(w.sieges ?? {})) {
    const p = regionSeat(w, region); if (!p || !seen.has(region)) continue;
    const fort = w.regions[region]?.fortification ?? 50;
    items.push({id: 'siege-' + region, kind: 'siege', own: s.id === viewerId, region, besieger: w.actors[s.id]?.age >= 18 ? w.actors[s.id].name : null, tactic: s.tactic ?? 'standard',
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
  const rank = i => (i.own ? 0 : i.relation === 'allied' ? 5 : i.stale ? 20 : 10) + ({siege: 1, campaign: 2, army: 3, column: 3, fleet: 3, caravan: 4, ship: 4, traveller: 4, weather: 5}[i.kind] ?? 6);
  items.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  const shown = items.slice(0, limit), counts = {};
  for (const i of shown) { const k = i.stale ? 'reported' : i.kind; counts[k] = (counts[k] ?? 0) + 1; }
  const quiet = !Object.values(w.actors).some(a => a?.alive && (a.soldiers > 0 || w.travel?.[a.id]?.commercial)) && !Object.values(w.routes ?? {}).some(t => t.status === 'traveling') && !Object.values(w.maritime?.fleets ?? {}).some(f => f?.ships > 0);
  const {people, townsfolk} = peopleInSight(w, viewerId, sight);
  const houses = houseOverlay(w, viewerId, sight, political);
  // The viewer's own heraldry (for their atlas medallion when no approved portrait is assigned) and the hour of
  // the game day by the same rule the walkable towns use (npc-schedule hourOf), so the atlas HUD and the street agree.
  const hour = hourOf(w, clock?.now ?? now ?? Date.now()), phase = phaseOf(hour);
  const self = {arms: armsOf(w, w.actors[viewerId]), time: {hour, phase, label: PHASE_LABEL[phase]}};
  return {version: ATLAS_LIVE_VERSION, day: w.day, people, townsfolk, houses, self, serverNow: clock?.now ?? now ?? Date.now(), clock: {running: !!clock, nextDayAt: clock ? clock.nextTickAt : null},
    signature: political.signature, quiet, items: shown, truncated: items.length > limit, counts,
    flows: [...flows.values()].map(f => {
      const a = regionSeat(w, f.from), b = regionSeat(w, f.to);
      return {...f, coordinates: (f.sea ? thin(seaLane(portOf(w, f.from), portOf(w, f.to)) ?? [a, b], 64) : roadPath(a, b)).map(toMap)};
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
export function encodePNG(rgb, width, height, channels = 3) {
  if (![3, 4].includes(channels) || !Number.isInteger(width) || !Number.isInteger(height) || rgb.length !== width * height * channels) throw Error('invalid raster');
  const stride = width * channels, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // Filter type 1 (Sub) compresses smooth terrain gradients well and is cheap to compute.
    const o = y * (stride + 1), s = y * stride; raw[o] = 1;
    for (let x = 0; x < stride; x++) raw[o + 1 + x] = (rgb[s + x] - (x >= channels ? rgb[s + x - channels] : 0)) & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = channels === 4 ? 6 : 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}
const pngCache = new Map();
// Open-ocean colour the map background uses (atlas-client SEA). Blending the outer margin into it
// hides the raster's rectangle. Only sea pixels (canonical elevation 0) are blended; land is untouched.
export const SEA_RGB = [...DEEP_SEA]; // deep teal (task #7 cinematic paint)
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
  // Cinematic paint (atlas-paint.js, task #7) with the hillshade (atlas-relief.js) baked in: relief at no cost per frame.
  if (!png) { png = encodePNG(featherEdges(paintExtent(w, h), w, h), w, h); pngCache.set(w, png); }
  return {png, width: w, height: h};
}
