// Functional transport (v0.40 Phase II, workstream A). One route planner over the atlas road and waterway
// network, used by personal journeys, army marches, merchant caravans and the route preview, so the route
// the player is shown is the route the simulation uses. Canonical settlements and coordinates are only read.
//
// Time model (game days), calibrated in lane #23 to the pacing canon approved by Nicholas on 2026-12-20
// (scripts/travel-pacing.mjs, tests/travel-pacing.test.js). Speeds are map units per day on foot:
//   highway 50 · road 45 · track 34 · trail 18 · sea crossing 80. Ground above 1,500 m slows a leg by a quarter.
//   Riding (a horse or camel of your own) is 1.5x; caravans 0.85x; armies 0.8x. Every journey starts with a
//   quarter day of setting out; after three days on the road, a day of rest for every three more. The region's
//   live weather factor (weather.travel, 100 = normal) divides speed on every leg inside that region.
//   Arrival is at a world-day boundary; a journey due in the first quarter of a day arrives at that dawn.
// Crossings: bridges cost nothing; fords cost a little time and become swollen (+1 day) in spring or in rain
//   and storm; ferries cost time and a toll paid to the region's treasury. Mountain passes over 1,500 m add
//   a day in winter or snow, two for trails over 2,200 m.
// Canon targets (median, foot, clear weather): nearby village hours; neighbouring town half a day; nearby
//   castle half to one day; ordinary journey in one realm 1-2 days; neighbouring kingdom 2-4; across the
//   continent 7-14; a mountain ascent about a full day. Ownership never changes speed.
import {buildNetwork, atlasNetwork, atlasNetworkMain, atlasNetworkLocal, LOCAL_CELL} from './atlas-network.js';
import {visualPosition} from './atlas-cache.js';
import {initializeGeography} from './geography.js';
import {atlasCoordinate} from './atlas-terrain.js';

export const TRAVEL_MODEL_VERSION = 1;
export const SPEED = {highway: 50, road: 45, track: 34, trail: 18, sea: 80};
export const SETTING_OUT = .25; // a quarter day to load, take leave and reach the road, once per journey
export const PACE = {foot: 1, mounted: 1.5, army: .8, caravan: .85};
export const DAY_TOLERANCE = .25; // arriving in the first quarter of a day counts as arriving at that dawn
export const REST = {after: 3, every: 3}; // long journeys: after three days on the road, a day of rest for every three more
export const TOLL = {foot: 2, caravan: 6}; // ferry toll; an army pays one coin per ten soldiers (minimum 2)
const NODE_TYPES = new Set(['village', 'city', 'fortress', 'religious', 'fiefdom']);

let cache = null;
function signature(g) { const ps = Object.values(g.places); return ps.length + ':' + ps.filter(p => NODE_TYPES.has(p.type)).length + ':' + (g.places['region-0']?.x ?? ''); }

// Built once per process (about half a second) from the canonical geography.
const perWorld = new WeakMap();
export function transport(w) {
  const known = perWorld.get(w); if (known && known.places === w.geography?.places) return known.t;
  const g = initializeGeography(w), sig = signature(g);
  if (cache?.sig === sig) { perWorld.set(w, {places: g.places, t: cache}); return cache; }
  const nodes = Object.values(g.places).filter(p => NODE_TYPES.has(p.type)).map(p => { const [x, y] = visualPosition(p); return {id: p.id, type: p.type, x, y, region: p.region, parent: p.parent}; });
  const built = buildNetwork(nodes);
  const byId = new Map(nodes.map(n => [n.id, n])), adj = new Map(nodes.map(n => [n.id, []]));
  built.roads.edges.forEach((e, i) => { e.i = i; adj.get(e.a)?.push({to: e.b, e, forward: true}); adj.get(e.b)?.push({to: e.a, e, forward: false}); });
  cache = {sig, built, nodes, byId, adj, edges: built.roads.edges, payload: null};
  perWorld.set(w, {places: g.places, t: cache});
  return cache;
}
// The server builds the network before it takes connections: built on demand, the first journey after a restart held everyone's requests
// for 2 to 6 seconds. Test servers (RUN_CLOCK=no) skip it, to start quickly, unless WARM_ROADS=yes.
export function warmRoads(w, env = process.env) { if ((env.WARM_ROADS ?? env.RUN_CLOCK) === 'no' || !w?.geography?.places) return false; transport(w); return true; }
// The atlas GeoJSON, made from the same build the planner uses.
export function atlasPayload(w) { const t = transport(w); return t.payload ??= atlasNetwork(null, t.built); }
// The split atlas delivery: main (highways, roads, sea, water) and per-cell local tracks and trails.
export function atlasMainPayload(w) { const t = transport(w); return t.mainPayload ??= atlasNetworkMain(t.built); }
export function atlasLocalPayload(w, cx, cy) { const t = transport(w); t.localPayload ??= new Map(); const key = cx + ',' + cy; if (cx * LOCAL_CELL >= 300 || cy * LOCAL_CELL >= 200) return atlasNetworkLocal(t.built, cx, cy); if (!t.localPayload.has(key)) t.localPayload.set(key, atlasNetworkLocal(t.built, cx, cy)); return t.localPayload.get(key); }

// Any place (tavern, library, province, county, kingdom, site) resolves to the road-network settlement it
// belongs to, or the nearest one in its kingdom by atlas position.
export function nodeFor(w, placeId) {
  const t = transport(w), places = w.geography.places;
  for (let p = places[placeId], hops = 0; p && hops < 8; p = places[p.parent], hops++) if (t.byId.has(p.id)) return p.id;
  const p = places[placeId]; if (!p) return null;
  const [x, y] = visualPosition(p);
  let best = null, d = Infinity;
  for (const n of t.nodes) if (n.region === p.region) { const e = (n.x - x) ** 2 + (n.y - y) ** 2; if (e < d) { d = e; best = n; } }
  return best?.id ?? null;
}

function hostile(w, a, b) { return a !== b && w.treaties?.[[a, b].sort().join(':')] === 'war'; }
// Lords' works that shorten travel (approved by Nicholas, 2026-12-23): a finished road makes the trails at its village as fast as a
// cart track, and a finished bridge ends the ford delays there. Both lapse while the kingdom's roads are in disrepair. The network and
// the map are never altered: only the time a leg takes, for journeys planned from then on.
export const WORKS_TRAVEL = Object.freeze({upkeep: 45});
export function improvedNodes(w) {
  const road = new Set(), bridge = new Set();
  for (const x of Object.values(w.lordship?.projects ?? {})) {
    if (x.status !== 'done' || (x.kind !== 'road' && x.kind !== 'bridge') || (w.regions[x.region]?.infrastructure ?? 0) < WORKS_TRAVEL.upkeep) continue;
    const node = nodeFor(w, x.place); if (node) (x.kind === 'road' ? road : bridge).add(node);
  }
  return {road, bridge};
}
function legTime(w, e, mode, notes, works) {
  const t = transport(w), region = w.regions[t.byId.get(e.a)?.region] ?? {}, weather = region.weather ?? {};
  const season = weather.season, condition = weather.condition ?? weather;
  const cls = e.cls === 'trail' && (works.road.has(e.a) || works.road.has(e.b)) ? 'track' : e.cls, bridged = works.bridge.has(e.a) || works.bridge.has(e.b);
  let days = e.length / (SPEED[cls] * PACE[mode]);
  if (e.maxElevation > 1500) days *= 1.25;
  days *= 100 / Math.max(25, weather.travel ?? 100);
  let delay = 0;
  for (const c of e.cross ?? []) {
    if (c.kind === 'ford' && !bridged) { delay += .1; if ((season === 'spring' || condition === 'rain' || condition === 'storm') && c.w >= 1.2) { delay += 1; notes.swollen.push({...c, region: region.name}); } }
    if (c.kind === 'ferry') { delay += .25; notes.ferries++; }
  }
  if (e.maxElevation > 1500 && (e.cls === 'highway' || e.cls === 'road' || e.cls === 'trail')) {
    const snowbound = season === 'winter' || condition === 'snow';
    if (snowbound) { delay += e.cls === 'trail' && e.maxElevation > 2200 ? 2 : 1; notes.snowbound.push({h: e.maxElevation, region: region.name}); }
    notes.passes.push(e.maxElevation);
  }
  return days + delay;
}

// Least-time route between two places. Returns null when no route exists.
export function planRoute(w, fromPlace, toPlace, {mode = 'foot', party = 1} = {}) {
  if (!w.geography?.places) return null; // planning never creates geography as a side effect
  const t = transport(w), start = nodeFor(w, fromPlace), goal = nodeFor(w, toPlace);
  if (!start || !goal) return null;
  const dist = new Map([[start, 0]]), prev = new Map(), done = new Set(), heap = [[0, start]];
  const scratch = () => ({swollen: [], snowbound: [], passes: [], ferries: 0}), works = improvedNodes(w);
  while (heap.length) {
    let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
    const [d, n] = heap[bi]; heap[bi] = heap[heap.length - 1]; heap.pop();
    if (done.has(n)) continue; done.add(n); if (n === goal) break;
    for (const s of t.adj.get(n) ?? []) {
      if (done.has(s.to)) continue;
      const nd = d + legTime(w, s.e, mode, scratch(), works);
      if (nd < (dist.get(s.to) ?? Infinity)) { dist.set(s.to, nd); prev.set(s.to, s); heap.push([nd, s.to]); }
    }
  }
  if (!dist.has(goal)) return null;
  const steps = []; for (let n = goal; n !== start; n = prev.get(n).forward ? prev.get(n).e.a : prev.get(n).e.b) steps.unshift(prev.get(n));
  return summarise(w, start, goal, steps, mode, party);
}

function summarise(w, start, goal, steps, mode, party) {
  const t = transport(w), notes = {swollen: [], snowbound: [], passes: [], ferries: 0}, works = improvedNodes(w);
  let time = SETTING_OUT, length = 0; const classes = {}, crossings = {bridge: 0, ford: 0, ferry: 0}, regions = [];
  for (const s of steps) {
    time += legTime(w, s.e, mode, notes, works); length += s.e.length; classes[s.e.cls] = (classes[s.e.cls] ?? 0) + s.e.length;
    for (const c of s.e.cross ?? []) crossings[c.kind]++;
    for (const id of [s.e.a, s.e.b]) { const r = t.byId.get(id)?.region; if (r && !regions.includes(r)) regions.push(r); }
  }
  if (time > REST.after) time += (time - REST.after) / REST.every;
  // Arrival is at a world-day boundary (one world day per real hour): `time` is the modelled time on the road,
  // `hours` says it plainly, and `days` rounds up with a small tolerance so a 1.05-day road is still one day.
  const days = Math.max(1, Math.ceil(time - DAY_TOLERANCE));
  const soldiers = mode === 'army' ? Math.max(1, party) : 0;
  const food = mode === 'army' ? Math.ceil(soldiers * days / 3) : mode === 'caravan' ? Math.max(2, Math.ceil(party / 10)) * days : days;
  const toll = notes.ferries * (mode === 'army' ? Math.max(2, Math.ceil(soldiers / 10)) : TOLL[mode] ?? 2);
  const from = t.byId.get(start), to = t.byId.get(goal), risks = [];
  for (const f of notes.swollen) risks.push({kind: 'swollen-ford', text: 'Swollen ford in ' + f.region + ': the crossing costs a day'});
  for (const s of notes.snowbound) risks.push({kind: 'snowbound-pass', text: 'Snow on a ' + s.h + ' m pass in ' + s.region + ': slower going'});
  for (const r of regions) { const q = w.regions[r]; if ((q?.banditStrength ?? 0) > 40) risks.push({kind: 'bandits', text: 'Bandits reported on the roads of ' + q.name}); if (q?.weather?.travel < 100) risks.push({kind: 'weather', text: (q.weather.condition ?? 'Weather') + ' slows travel in ' + q.name}); }
  for (let i = 1; i < regions.length; i++) if (hostile(w, regions[i - 1], regions[i])) risks.push({kind: 'hostile-border', text: 'The border into ' + w.regions[regions[i]].name + ' is at war'});
  const main = Object.entries(classes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'road';
  // Straight-line distance and compass heading, so a winding road can be shown and explained, not hidden.
  const straight = Math.hypot(to.x - from.x, to.y - from.y), detour = straight > 0 ? length / straight : 1;
  return {
    model: TRAVEL_MODEL_VERSION, mode, from: start, to: goal, fromName: w.geography.places[start]?.name, toName: w.geography.places[goal]?.name,
    days, time: Math.round(time * 100) / 100, hours: Math.max(1, Math.round(time * 24)), food, toll, length: Math.round(length * 10) / 10, mainRoad: main, via: [start, ...steps.map(s => s.forward ? s.e.b : s.e.a)],
    crossings, passes: notes.passes.length, highestPass: notes.passes.length ? Math.max(...notes.passes) : 0, regions, risks,
    edges: steps.map(s => s.e.i), endpoints: [[from.x, from.y], [to.x, to.y]],
    straight: Math.round(straight * 10) / 10, detour: Math.round(detour * 100) / 100, heading: compass(to.x - from.x, to.y - from.y),
  };
}

// Compass point of a displacement in world coordinates (x grows east, y grows south on the atlas).
const POINTS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
export function compass(dx, dy) { return dx || dy ? POINTS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8] : null; }

// Kingdom seat used when an army marches "to a kingdom": the place its ruler holds court, else its first city.
export function seatOf(w, regionId) {
  const g = w.geography ?? initializeGeography(w);
  const cities = Object.values(g.places).filter(p => p.type === 'city' && p.region === regionId).sort((a, b) => a.id.localeCompare(b.id));
  return (cities.find(c => /-p0-c0-f0-city$/.test(c.id)) ?? cities[0])?.id ?? regionId;
}

// GeoJSON line (atlas coordinates) of a planned or stored route, from the exact road geometry it uses.
export function routeGeometry(w, route) {
  const coords = routePoints(w, route);
  return {type: 'Feature', properties: {mode: route?.mode, days: route?.days}, geometry: {type: 'LineString', coordinates: coords.map(([x, y]) => atlasCoordinate(x, y).map(v => Math.round(v * 1e4) / 1e4))}};
}
// The same route in world (visual) coordinates, for positions along it.
export function routePoints(w, route) {
  const coords = [];
  for (const {pts} of routeLegs(w, route)) for (const p of pts) if (!coords.length || coords.at(-1)[0] !== p[0] || coords.at(-1)[1] !== p[1]) coords.push(p);
  return coords;
}
// A stored route's legs on the current network, each {pts, length} oriented along the journey. A stored edge
// index is used while it still joins via[k] and via[k+1]. If the network has been rebuilt since departure
// (indices shift when settlements are drawn elsewhere), the leg follows today's road between the same two
// places: the direct edge, else the shortest road between them. The places, the order and the arrival day of
// a journey under way never change; only the drawn line follows the map.
export function routeLegs(w, route) {
  const t = transport(w), via = Array.isArray(route?.via) && route.via.length === (route?.edges?.length ?? 0) + 1 ? route.via : null, out = [];
  (route?.edges ?? []).forEach((i, k) => {
    const e = t.edges[i];
    if (e && (!via || (e.a === via[k] && e.b === via[k + 1]) || (e.b === via[k] && e.a === via[k + 1]))) { out.push({pts: e.a === route.via?.[k] ? e.pts : [...e.pts].reverse(), length: e.length}); return; }
    if (!via || !t.byId.has(via[k]) || !t.byId.has(via[k + 1])) return;
    const path = shortestRoad(t, via[k], via[k + 1]);
    if (path) { const pts = []; for (const {e: x, forward} of path) for (const p of forward ? x.pts : [...x.pts].reverse()) if (!pts.length || pts.at(-1)[0] !== p[0] || pts.at(-1)[1] !== p[1]) pts.push(p); out.push({pts, length: path.reduce((s, q) => s + q.e.length, 0)}); return; }
    const a = t.byId.get(via[k]), b = t.byId.get(via[k + 1]); out.push({pts: [[a.x, a.y], [b.x, b.y]], length: Math.hypot(a.x - b.x, a.y - b.y)});
  });
  return out;
}
// Shortest road (by length) between two nodes: a list of {e, forward} steps, or null.
function shortestRoad(t, from, to) {
  const dist = new Map([[from, 0]]), back = new Map(), done = new Set(), open = [[0, from]];
  while (open.length) {
    let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i;
    const [d, n] = open.splice(m, 1)[0]; if (done.has(n)) continue; done.add(n);
    if (n === to) { const steps = []; for (let c = to; c !== from; c = back.get(c).prev) steps.unshift(back.get(c).step); return steps; }
    for (const step of t.adj.get(n) ?? []) { if (step.e.cls === 'sea' && !(n === from || step.to === to)) continue; const nd = d + step.e.length; if (nd < (dist.get(step.to) ?? Infinity)) { dist.set(step.to, nd); back.set(step.to, {prev: n, step}); open.push([nd, step.to]); } }
  }
  return null;
}
// Share of a stored journey or march completed today (0 at departure, 1 on arrival).
export const routeProgress = (w, t) => t?.departed == null ? null : Math.max(0, Math.min(1, (w.day - t.departed) / Math.max(1, t.due - t.departed)));
// The last place on a stored journey's road the party has reached today (by length travelled), or null for
// journeys without a stored road. Used for "near X" and to post letters from where the traveller is.
export function journeyPlace(w, j) {
  const r = j?.route, via = r?.via; if (!r?.edges?.length || !Array.isArray(via) || via.length !== r.edges.length + 1) return null;
  const lens = routeLegs(w, r).map(l => l.length), sum = lens.reduce((x, y) => x + y, 0) || 1, f = routeProgress(w, j) ?? 0;
  let run = 0, near = via[0];
  for (let k = 0; k < lens.length; k++) { run += lens[k]; if (run / sum <= f + 1e-9) near = via[k + 1]; else break; }
  return near;
}
// A compact stored copy of a route for a journey, march or caravan (old saves simply lack it).
export const storedRoute = r => r && ({model: r.model, mode: r.mode, from: r.from, to: r.to, days: r.days, edges: r.edges, via: r.via, length: r.length});

// Kingdoms joined to this one by at least one road leg of the travel network (the same built roads the route
// planner uses: no separate adjacency graph). Null when the world has no geography yet.
export function connectedRegions(w, regionId) {
  if (!w.geography?.places || !w.regions?.[regionId]) return null;
  const t = transport(w), out = new Set();
  for (const e of t.edges) {
    const a = t.byId.get(e.a)?.region, b = t.byId.get(e.b)?.region;
    if (a && b && a !== b && w.regions[a] && w.regions[b]) { if (a === regionId) out.add(b); else if (b === regionId) out.add(a); }
  }
  return [...out].sort();
}
