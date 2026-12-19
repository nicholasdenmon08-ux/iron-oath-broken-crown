// Route previews and the player's own routes for the client (v0.40 Phase II, workstream A). Read-only.
// The preview is computed by exactly the planner the journey or march will use, and the active route is the
// copy stored on the journey or march at departure, so what the atlas draws is what the simulation follows.
// Privacy: bandit and weather warnings are named only for kingdoms the viewer observes (visibility.js);
// seasonal crossings, passes, tolls and declared wars are public knowledge.
import {travelPlan, localMove, localBlock} from './exploration.js';
import {marchPlan} from './strategy.js';
import {routeGeometry} from './travel-network.js';
import {observedRegions} from './visibility.js';

const PUBLIC_RISKS = new Set(['swollen-ford', 'snowbound-pass', 'hostile-border']);
function present(w, viewerId, route) {
  if (!route) return null;
  const seen = observedRegions(w, viewerId);
  const risks = route.risks.filter(r => PUBLIC_RISKS.has(r.kind) || route.regions.some(id => seen.has(id) && r.text.endsWith(w.regions[id]?.name)));
  return {from: route.fromName, to: route.toName, days: route.days, food: route.food, toll: route.toll, length: route.length, mainRoad: route.mainRoad,
    crossings: route.crossings, passes: route.passes, highestPass: route.highestPass, risks: risks.map(r => r.text), kingdoms: route.regions.map(id => w.regions[id]?.name),
    geometry: routeGeometry(w, route)};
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

// The viewer's own journey and march, with progress for interpolation on the atlas. Old saves that predate
// stored routes return the endpoints without a road line.
export function activeRoutes(w, viewerId) {
  const out = [];
  const j = w.exploration?.journeys?.[viewerId], m = w.travel?.[viewerId];
  for (const [kind, t, to] of [['journey', j, j && w.geography?.places?.[j.destination]?.name], ['march', m, m && w.regions[m.destination]?.name]]) {
    if (!t) continue;
    out.push({kind, to, departed: t.departed ?? null, due: t.due, day: w.day, commercial: !!t.commercial,
      geometry: t.route?.edges?.length ? routeGeometry(w, t.route) : null});
  }
  return {day: w.day, routes: out};
}
