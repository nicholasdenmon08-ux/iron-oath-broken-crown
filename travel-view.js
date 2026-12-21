// Route previews and the player's own routes for the client (v0.40 Phase II, workstream A). Read-only.
// The preview is computed by exactly the planner the journey or march will use, and the active route is the
// copy stored on the journey or march at departure, so what the atlas draws is what the simulation follows.
// Privacy: bandit and weather warnings are named only for kingdoms the viewer observes (visibility.js);
// seasonal crossings, passes, tolls and declared wars are public knowledge.
import {travelPlan, localMove, localBlock, turnBackPlan, reroutePlan} from './exploration.js';
import {realTimeOfDay} from './world-clock.js';
import {marchPlan} from './strategy.js';
import {routeGeometry, transport, compass} from './travel-network.js';
import {observedRegions} from './visibility.js';

const PUBLIC_RISKS = new Set(['swollen-ford', 'snowbound-pass', 'hostile-border']);
function present(w, viewerId, route) {
  if (!route) return null;
  const seen = observedRegions(w, viewerId);
  const risks = route.risks.filter(r => PUBLIC_RISKS.has(r.kind) || route.regions.some(id => seen.has(id) && r.text.endsWith(w.regions[id]?.name)));
  return {from: route.fromName, to: route.toName, days: route.days, food: route.food, toll: route.toll, length: route.length, mainRoad: route.mainRoad,
    crossings: route.crossings, passes: route.passes, highestPass: route.highestPass, risks: risks.map(r => r.text), kingdoms: route.regions.map(id => w.regions[id]?.name),
    heading: route.heading ?? null, straight: route.straight ?? null, detour: route.detour ?? null, waypoints: waypoints(w, route),
    geometry: routeGeometry(w, route)};
}

// Named towns and cities the road passes through (not villages or the endpoints), at most four, in order.
const WAYPOINT_TYPES = new Set(['city', 'fiefdom', 'fortress', 'religious']);
function waypoints(w, route) {
  const p = w.geography?.places ?? {};
  return (route.via ?? []).slice(1, -1).filter(id => WAYPOINT_TYPES.has(p[id]?.type)).map(id => p[id].name).filter((n, i, a) => a.indexOf(n) === i).slice(0, 4);
}

export function travelPreview(w, viewerId, to, mode = 'foot') {
  const a = w.actors[viewerId]; if (!a?.alive) throw Error('Living traveler required');
  if (mode === 'army') {
    if (!w.regions[to]) throw Error('Armies march to a kingdom');
    const neighbours = w.regions[a.regionId]?.neighbors ?? [];
    const why = !(a.soldiers > 0) ? 'You have no soldiers' : !neighbours.includes(to) ? 'Armies march only to a neighbouring kingdom' : w.travel?.[viewerId] ? 'Your army is already marching' : null;
    const plan = marchPlan(w, viewerId, to);
    const lacks = plan && (a.food < plan.food ? 'Insufficient provisions: ' + plan.food + ' food needed' : (a.gold ?? 0) < plan.toll ? 'Ferry tolls of ' + plan.toll + ' gold needed' : null);
    return {mode, ok: !why && !!plan && !lacks, why: why ?? (plan ? lacks : 'No road reaches that kingdom'), route: present(w, viewerId, plan)};
  }
  if (!w.geography?.places?.[to]) throw Error('Unknown destination');
  const step = localMove(w, viewerId, to);
  if (step) { const why = localBlock(w, viewerId), p = w.geography.places; return {mode: 'foot', ok: !why, why, local: true, route: {from: p[step.from]?.name, to: p[to]?.name, days: 0, food: 0, toll: 0, local: true, length: 0, crossings: {}, passes: 0, risks: [], kingdoms: [], geometry: null}}; }
  const plan = travelPlan(w, viewerId, to);
  return {mode: 'foot', ok: plan.ok, why: plan.why ?? null, route: present(w, viewerId, plan.route)};
}

// The viewer's own personal journey as one view model (lane #23), so every page says the same thing:
// travelling from X to Y, by way of the route's towns, day N of M, arriving on day D (and roughly when in real
// time), and what turning back would do. The traveller's recorded place stays the place they set out from
// until they arrive; `near` is where the party is along the road today. Read-only.
export function journeyView(w, viewerId) {
  const j = w.exploration?.journeys?.[viewerId], a = w.actors[viewerId];
  if (!j || !a) return null;
  const p = w.geography?.places ?? {}, name = id => p[id]?.name ?? w.regions[id]?.name ?? null;
  const departed = Number.isFinite(j.departed) ? j.departed : j.due - 1, total = Math.max(1, j.due - departed);
  const elapsed = Math.max(0, Math.min(total, w.day - departed)), progress = Math.round(elapsed / total * 1000) / 1000;
  const r = j.route, via = Array.isArray(r?.via) ? r.via : [], setOut = Number.isFinite(j.setOut) ? j.setOut : departed;
  const from = j.returning ? (via[0] ?? j.turnedBackFrom) : (via[0] ?? w.exploration?.locations?.[viewerId] ?? j.origin);
  // the last named place on the road the party has reached by length travelled
  let near = from;
  if (r?.edges?.length && via.length === r.edges.length + 1) {
    const t = transport(w), lens = r.edges.map(i => t.edges[i]?.length ?? 0), sum = lens.reduce((x, y) => x + y, 0) || 1;
    let run = 0; for (let k = 0; k < lens.length; k++) { run += lens[k]; if (run / sum <= progress + 1e-9) near = via[k + 1]; else break; }
  }
  const t = r?.edges?.length ? transport(w) : null, a0 = t?.byId.get(via[0]), b0 = t?.byId.get(via.at(-1));
  const tb = turnBackPlan(w, viewerId), rr = reroutePlan(w, viewerId);
  return {travelling: true, kind: 'journey', mode: r?.mode ?? 'foot', returning: !!j.returning,
    from: {id: from ?? null, name: name(from)}, to: {id: j.destination, name: name(j.destination), kingdom: w.regions[p[j.destination]?.region]?.name ?? null},
    near: {id: near ?? null, name: name(near)},
    via: via.slice(1, -1).filter(id => ['city', 'fiefdom', 'fortress', 'religious'].includes(p[id]?.type)).map(name).filter((n, i, l) => n && l.indexOf(n) === i).slice(0, 6),
    heading: a0 && b0 ? compass(b0.x - a0.x, b0.y - a0.y) : null, length: r?.length ?? null,
    // day N of M counts from the real day of setting out; `departed` may be earlier after a reroute or turn-back (it
    // only places the party on its stored road)
    departedDay: setOut, today: w.day, dayOfJourney: Math.max(1, Math.min(j.due - setOut, w.day - setOut + 1)), totalDays: Math.max(1, j.due - setOut), daysRemaining: Math.max(0, j.due - w.day),
    arrivalDay: j.due, arrivesAt: realTimeOfDay(w, j.due), progress,
    reroute: rr ? {available: true, from: {id: rr.from, name: name(rr.from)}, days: rr.days, arrivalDay: rr.due, savesDays: rr.saves, food: rr.food,
      text: 'A shorter road runs from ' + name(rr.from) + ': arrive on day ' + rr.due + ' instead of day ' + j.due + (rr.food < 0 ? ', ' + (-rr.food) + ' food to spare' : rr.food > 0 ? ', ' + rr.food + ' more food' : '') + '.'} : {available: false},
    turnBack: tb && tb.kind !== 'none' ? {available: true, kind: tb.kind, days: tb.days, to: {id: tb.to, name: name(tb.to)}, refundFood: tb.refund, extraFood: tb.shortfall,
      text: tb.kind === 'stay' ? 'You have not left yet: stay at ' + name(tb.to) + ' and take back ' + tb.refund + ' food.' : 'Walk back to ' + name(tb.to) + ': ' + tb.days + (tb.days === 1 ? ' day' : ' days') + ' on the road the way you came' + (tb.refund ? ', ' + tb.refund + ' food to spare' : tb.shortfall ? ', ' + tb.shortfall + ' more food needed' : '') + '.'}
      : {available: false, kind: 'none', text: j.returning ? 'You are already on your way back.' : null}};
}

// The viewer's own journey and march, with progress for interpolation on the atlas. Old saves that predate
// stored routes return the endpoints without a road line.
export function activeRoutes(w, viewerId) {
  const out = [];
  const j = w.exploration?.journeys?.[viewerId], m = w.travel?.[viewerId];
  for (const [kind, t, to] of [['journey', j, j && w.geography?.places?.[j.destination]?.name], ['march', m, m && w.regions[m.destination]?.name]]) {
    if (!t) continue;
    out.push({kind, to, departed: t.departed ?? null, due: t.due, day: w.day, commercial: !!t.commercial, ...(kind === 'journey' ? {view: journeyView(w, viewerId)} : {}),
      geometry: t.route?.edges?.length ? routeGeometry(w, t.route) : null});
  }
  return {day: w.day, routes: out};
}
