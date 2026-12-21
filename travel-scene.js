// Immersive travel view adapter (lane #25; owner decisions 2026-12-20/21). The ONE place that turns the
// authoritative travel state into what the 3D travel view draws. Read-only: it never changes the world.
//
// - Position: taken verbatim from the atlas (atlas-live.js liveActivity for this viewer at the same `now`), which
//   computes it with timeline()/placed() over routeProgress-style whole-day progress. The scene never computes a
//   party's position a second way, so scene progress equals atlas progress by construction.
// - Presentation scale (decision 1): the client may draw a human-speed local stage, but everything it is told is
//   the true state at the true interpolated position: canonical heights (atlas-terrain elevation, atlas-dem relief),
//   the road under the party, the region's weather and the server's hour and day phase.
// - Nearby (decision 3, R = 4 map units, provisional): a proximity SUBSET of exactly what the atlas payload already
//   shows this viewer (movers and named people), copied field for field, never adding a field. Every person behind
//   an entry is checked again here (isMinor: recorded age, provisional age, account age band; concealed heirs;
//   Rowan); anything that cannot be resolved to a safe adult, or that the atlas would not show, is dropped (fails closed).
// - Only the caller's own journey or march is ever described.
import {liveActivity, travelPath, subPath, hashString} from './atlas-live.js';
import {elevation, terrainAt} from './atlas-terrain.js';
import {reliefHeight} from './atlas-dem.js';
import {transport} from './travel-network.js';
import {hourOf, phaseOf} from './npc-schedule.js';
import {isMinor} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';

export const SCENE_VERSION = 1;
export const SCENE_RADIUS = 4;       // map units around the party's actual position (provisional, decision 3)
export const GROUND_STEP = 1;        // canonical height samples every map unit over the stage
const MOVERS = new Set(['traveller', 'caravan', 'army', 'column', 'fleet', 'ship']);
const ITEM_FIELDS = ['id', 'kind', 'own', 'relation', 'traveller', 'merchant', 'shipper', 'commander', 'sender', 'admiral', 'owner', 'arms', 'strength', 'marching', 'sailing',
  'progress', 'heading', 'x', 'y', 'position', 'motion'];
const PERSON_FIELDS = ['id', 'own', 'name', 'role', 'relation', 'placeName', 'approximate', 'x', 'y', 'position'];
const PERSONAL = /^(traveller|merchant|army|person)-/; // entries that stand for one actor: re-checked here
const round = v => Math.round(v * 100) / 100;
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

// The atlas id of the viewer's own journey, merchant march or marching army.
const ownIds = viewerId => { const h = hashString(viewerId).toString(36); return new Set(['traveller-' + h, 'merchant-' + h, 'army-' + h]); };
function pathLength(p) { let s = 0; for (let k = 1; k < p.length; k++) s += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); return s; }

// The road class under the party (the travel-network edge it is on), or null when the record has no stored route.
function roadClassAt(w, route, progress) {
  const edges = route?.edges; if (!Array.isArray(edges) || !edges.length) return null;
  const all = transport(w).edges, lens = edges.map(i => pathLength(all[i]?.pts ?? []));
  let target = progress * lens.reduce((a, b) => a + b, 0);
  for (let k = 0; k < edges.length; k++) { if (target <= lens[k] || k === edges.length - 1) return all[edges[k]]?.cls ?? null; target -= lens[k]; }
  return null;
}

// Canonical heights on a square grid centred on the party: elevation in metres (atlas-terrain) and the 3D relief the
// atlas DEM is built from (atlas-dem reliefHeight, before DEM_SCALE). Row-major, north (small y) first.
export function groundSamples(x, y, radius = SCENE_RADIUS, step = GROUND_STEP) {
  const n = Math.round(2 * radius / step) + 1, x0 = x - radius, y0 = y - radius, elev = [], relief = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const cx = x0 + i * step, cy = y0 + j * step; elev.push(elevation(cx, cy)); relief.push(round(reliefHeight(cx, cy))); }
  return {origin: [round(x0), round(y0)], step, cols: n, rows: n, elevation: elev, relief, terrain: terrainAt(x, y)};
}

// The scene for the viewer's own journey at `now`. Not travelling -> {travelling: false} and nothing else.
export function travelScene(w, viewerId, {now = Date.now(), clockRunning = false, radius = SCENE_RADIUS} = {}) {
  const viewer = w.actors?.[viewerId];
  if (!viewer) throw Error('unknown viewer');
  const live = liveActivity(w, viewerId, {now, clockRunning});
  const mine = ownIds(viewerId);
  const own = live.items.find(i => i.own && mine.has(i.id) && Number.isFinite(i.progress) && (i.kind !== 'army' || i.marching));
  const base = {v: SCENE_VERSION, day: live.day, serverNow: live.serverNow, clock: live.clock};
  if (!own) return {...base, travelling: false, journey: null, nearby: {items: [], people: []}};
  const trip = w.travel?.[viewerId] ?? w.exploration?.journeys?.[viewerId];
  const path = trip && travelPath(w, trip, viewer.regionId);
  const L = path ? pathLength(path) : 0, reach = L > 0 ? radius * 1.5 / L : 0;
  const road = path ? subPath(path, own.progress - reach, own.progress + reach).map(p => [round(p[0]), round(p[1])]) : [];
  const region = own.region ?? viewer.regionId, wx = w.regions?.[region]?.weather ?? {}, hour = hourOf(w, now);
  const journey = {kind: own.kind, progress: own.progress, heading: own.heading, x: own.x, y: own.y, position: own.position, motion: own.motion,
    from: own.from ?? null, to: own.to ?? own.destination ?? null, destinationName: own.destinationName ?? null, eta: own.eta ?? null, region,
    regionName: w.regions?.[region]?.name ?? null, roadClass: roadClassAt(w, trip?.route, own.progress), road};
  return {...base, travelling: true, radius, journey,
    light: {hour, phase: phaseOf(hour)},
    weather: {condition: wx.condition ?? 'clear', season: wx.season ?? null, visibility: wx.visibility ?? null},
    ground: groundSamples(own.x, own.y, radius),
    nearby: nearbySubset(w, viewerId, live, own, radius)};
}

// A proximity subset of the atlas payload for this viewer, with every person re-checked (fails closed).
export function nearbySubset(w, viewerId, live, at, radius = SCENE_RADIUS) {
  const hidden = hiddenHeirs(w, viewerId), byHash = new Map();
  for (const a of Object.values(w.actors)) if (a?.id) byHash.set(hashString(a.id).toString(36), a);
  const near = i => Number.isFinite(i.x) && Number.isFinite(i.y) && Math.hypot(i.x - at.x, i.y - at.y) <= radius;
  const safe = i => {
    if (!PERSONAL.test(i.id)) return true; // trade shipments, columns and fleets stand for no single person
    const a = byHash.get(i.id.slice(i.id.indexOf('-') + 1));
    return !!a && a.alive !== false && a.id !== viewerId && a.id !== 'rowan' && !isMinor(w, a) && !hidden.has(a.id);
  };
  const items = live.items.filter(i => !i.own && !i.stale && MOVERS.has(i.kind) && i.id !== at.id && near(i) && safe(i)).map(i => pick(i, ITEM_FIELDS));
  const people = (live.people ?? []).filter(p => !p.own && near(p) && safe(p)).map(p => pick(p, PERSON_FIELDS));
  return {items, people};
}
