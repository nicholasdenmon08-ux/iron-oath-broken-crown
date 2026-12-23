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
import {partyView} from './travel-party.js';
import {awayView} from './retinue.js';
import {stayView} from './lodging.js';
import {castleView} from './castles.js';
import {placeView} from './population.js';
import {liveActivity, travelPath, subPath, hashString} from './atlas-live.js';
import {elevation, terrainAt} from './atlas-terrain.js';
import {reliefHeight} from './atlas-dem.js';
import {transport} from './travel-network.js';
import {hourOf, phaseOf} from './npc-schedule.js';
import {isMinor} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {DAY_MS} from './world-clock.js';
import {figureHint} from './npc-identity.js';

export const SCENE_VERSION = 1;
export const SCENE_RADIUS = 4;       // map units around the party's actual position (provisional, decision 3)
export const GROUND_STEP = 1;        // canonical height samples every map unit over the stage
// Presentation pace (owner approval 2026-12-21, short journeys): the party is staged walking at a natural human pace,
// decoupled from the world clock's rate, by choosing how many stage metres one map unit is drawn as. Only the picture's
// scale changes: progress, position and arrival stay exactly the server's, and nothing ever waits for the animation.
export const WALK_SPEED = Object.freeze({traveller: 1.4, caravan: 1.2, army: 1.3, mounted: 2.1}); // m/s on screen (foot, cart, column, rider)
// mounted: a traveller riding their own horse (journey.mode 'mounted', exploration.js travelMode) is staged at foot pace x
// PACE.mounted (travel-network.js: 1.5), so a rider visibly covers the road faster than a walker (lane #27 slice).
export const STAGE_DEFAULT = 200, STAGE_MIN = 20, STAGE_MAX = 2000;                 // stage metres per map unit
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

// Where the viewer stands when not travelling: the settlement's size and trend, and at a castle its household (names,
// posts, who is really there, visible equipment). The same facts the settlement page shows, without orders or wages.
function hereView(w, id) {
  const place = w.exploration?.locations?.[id], p = w.geography?.places?.[place]; if (!p) return null;
  const c = castleView(w, id, place); return {place, name: p.name, type: p.type, ...(placeView(w, place) ?? {}), household: c?.household.map(({role, title, id: who, name, figure, present, kin}) => ({role, title, id: who, name, figure, present, kin})) ?? null, accountableTo: c?.accountableTo ?? null};
}

// The scene for the viewer's own journey at `now`. Not travelling -> {travelling: false} and nothing else.
export function travelScene(w, viewerId, {now = Date.now(), clockRunning = false, radius = SCENE_RADIUS} = {}) {
  const viewer = w.actors?.[viewerId];
  if (!viewer) throw Error('unknown viewer');
  const live = liveActivity(w, viewerId, {now, clockRunning});
  const mine = ownIds(viewerId);
  const own = live.items.find(i => i.own && mine.has(i.id) && Number.isFinite(i.progress) && (i.kind !== 'army' || i.marching));
  const base = {v: SCENE_VERSION, day: live.day, serverNow: live.serverNow, clock: live.clock};
  if (!own) return {...base, travelling: false, journey: null, detached: awayView(w, viewerId), lodging: stayView(w, viewerId), here: hereView(w, viewerId), nearby: {items: [], people: []}};
  const trip = w.travel?.[viewerId] ?? w.exploration?.journeys?.[viewerId];
  const path = trip && travelPath(w, trip, viewer.regionId);
  const L = path ? pathLength(path) : 0, reach = L > 0 ? radius * 1.5 / L : 0;
  const road = path ? subPath(path, own.progress - reach, own.progress + reach).map(p => [round(p[0]), round(p[1])]) : [];
  const region = own.region ?? viewer.regionId, wx = w.regions?.[region]?.weather ?? {}, hour = hourOf(w, now);
  const journey = {kind: own.kind, progress: own.progress, heading: own.heading, x: own.x, y: own.y, position: own.position, motion: own.motion,
    from: own.from ?? null, to: own.to ?? own.destination ?? null, destinationName: own.destinationName ?? null, eta: own.eta ?? null, region,
    regionName: w.regions?.[region]?.name ?? null, roadClass: roadClassAt(w, trip?.route, own.progress), road,
    mode: own.kind === 'traveller' && ['foot', 'mounted'].includes(trip?.route?.mode) ? trip.route.mode : null};
  // who is physically beside the player on this road: they share the journey's position, heading and progress
  const companions = trip?.route && w.exploration?.journeys?.[viewerId] === trip ? partyView(w, viewerId).present : [];
  return {...base, travelling: true, radius, journey, companions, detached: awayView(w, viewerId), lodging: stayView(w, viewerId), presentation: presentationPace(own, !!base.clock.running, journey.mode),
    light: {hour, phase: phaseOf(hour)},
    weather: {condition: wx.condition ?? 'clear', season: wx.season ?? null, visibility: wx.visibility ?? null},
    ground: groundSamples(own.x, own.y, radius),
    nearby: nearbySubset(w, viewerId, live, own, radius)};
}

// How to stage the journey at a natural pace. moving: the clock is running and the party has a leg today.
// stageMetresPerUnit makes the true rate along the road appear as walkSpeed on screen (clamped); animationRate is the
// on-screen ground speed over walkSpeed (1 unless clamped), so the client scales the gait cycle and feet never slide.
// arrivesAt: the server time of the world day the journey is due (null when the clock is stopped): the client ends
// the walk when the server says the journey is over, never later and never by its own timer.
export function presentationPace(own, running = true, mode = null) {
  const walkSpeed = mode === 'mounted' && own.kind === 'traveller' ? WALK_SPEED.mounted : WALK_SPEED[own.kind] ?? WALK_SPEED.traveller, m = own.motion;
  const toCanon = ([lng, lat]) => [lng / .12 + 150, 100 - lat / .12];
  const seg = m?.segment?.map(toCanon) ?? [], legUnits = seg.length > 1 ? pathLength(seg) : 0;
  const unitsPerSecond = running && m && m.t1 > m.t0 && legUnits > 0 ? legUnits / ((m.t1 - m.t0) / 1000) : 0;
  const moving = unitsPerSecond > 0;
  const stage = moving ? Math.min(STAGE_MAX, Math.max(STAGE_MIN, walkSpeed / unitsPerSecond)) : STAGE_DEFAULT;
  return {moving, gait: moving ? (mode === 'mounted' && own.kind === 'traveller' ? 'ride' : 'walk') : 'idle', walkSpeed, stageMetresPerUnit: Math.round(stage * 100) / 100,
    animationRate: moving ? Math.round(unitsPerSecond * stage / walkSpeed * 1000) / 1000 : 0,
    trueUnitsPerHour: Math.round(unitsPerSecond * 3600 * 1000) / 1000,
    arrivesAt: moving && Number.isFinite(own.eta) ? m.t1 + Math.max(0, own.eta - 1) * DAY_MS : null};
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
  // figure: a presentation hint for the body drawn (the same reading as the person's portrait and shown name,
  // npc-identity.js figureHint; omitted when unknown); only for an entry that stands for one actor who already passed the checks above.
  const figure = o => { if (!PERSONAL.test(o.id)) return o; const a = byHash.get(o.id.slice(o.id.indexOf('-') + 1)); const f = a && figureHint(a); return f ? {...o, figure: f} : o; };
  const items = live.items.filter(i => !i.own && !i.stale && MOVERS.has(i.kind) && i.id !== at.id && near(i) && safe(i)).map(i => figure(pick(i, ITEM_FIELDS)));
  const people = (live.people ?? []).filter(p => !p.own && near(p) && safe(p)).map(p => figure(pick(p, PERSON_FIELDS)));
  return {items, people};
}
