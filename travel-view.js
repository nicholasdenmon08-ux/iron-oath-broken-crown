// Route previews and the player's own routes for the client (v0.40 Phase II, workstream A). Read-only.
// The preview is computed by exactly the planner the journey or march will use, and the active route is the
// copy stored on the journey or march at departure, so what the atlas draws is what the simulation follows.
// Privacy: bandit and weather warnings are named only for kingdoms the viewer observes (visibility.js);
// seasonal crossings, passes, tolls and declared wars are public knowledge.
import {partyView, partyOf} from './travel-party.js';
import {travelPlan, localMove, localBlock, turnBackPlan, reroutePlan, stopPlan, journeyOrigin} from './exploration.js';
import {realTimeOfDay} from './world-clock.js';
import {marchPlan} from './strategy.js';
import {routeGeometry, transport, compass, journeyPlace} from './travel-network.js';
import {observedRegions} from './visibility.js';

const PUBLIC_RISKS = new Set(['swollen-ford', 'snowbound-pass', 'hostile-border']);
function present(w, viewerId, route) {
  if (!route) return null;
  const seen = observedRegions(w, viewerId);
  const risks = route.risks.filter(r => PUBLIC_RISKS.has(r.kind) || route.regions.some(id => seen.has(id) && r.text.endsWith(w.regions[id]?.name)));
  return {from: route.fromName, to: route.toName, mode: route.mode, days: route.days, hours: route.hours ?? null, time: route.time ?? null, food: route.food, toll: route.toll, length: route.length, mainRoad: route.mainRoad,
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

export function travelPreview(w, viewerId, to, mode) {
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
  const plan = travelPlan(w, viewerId, to, {mode});
  // both personal paces, so the player can choose: riding needs a horse or camel of your own
  const choices = ['foot', 'mounted'].map(m => { const p = m === plan.route?.mode ? plan : travelPlan(w, viewerId, to, {mode: m}); return {mode: m, ok: p.ok, why: p.why ?? null, days: p.route?.days ?? null, hours: p.route?.hours ?? null, food: p.route?.food ?? null}; });
  return {mode: plan.route?.mode ?? (mode === 'mounted' ? 'mounted' : 'foot'), ok: plan.ok, why: plan.why ?? null, route: present(w, viewerId, plan.route), choices, army: plan.army ?? null, company: plan.company ?? null,
    garrison: a.soldiers > 0 && !w.encampments?.[viewerId] ? (() => { const g = travelPlan(w, viewerId, to, {mode, garrison: true}); return {ok: g.ok, why: g.why ?? null}; })() : null};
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
  const from = j.returning ? (via[0] ?? j.turnedBackFrom) : (journeyOrigin(w, viewerId, j) ?? j.origin);
  // the last named place on the road the party has reached by length travelled
  const near = journeyPlace(w, j) ?? from;
  const t = r?.edges?.length ? transport(w) : null, a0 = t?.byId.get(via[0]), b0 = t?.byId.get(via.at(-1));
  const tb = turnBackPlan(w, viewerId), rr = reroutePlan(w, viewerId), sp = stopPlan(w, viewerId);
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
    stop: sp ? {available: true, at: {id: sp.at, name: name(sp.at)}, days: sp.days, arrivalDay: sp.due, refundFood: sp.refund,
      text: 'Stop at ' + name(sp.at) + ', the next place on the road: arrive on day ' + sp.due + (sp.refund ? ', ' + sp.refund + ' food to spare' : '') + '.'} : {available: false},
    // stopped on the road by someone (exploration.js road encounters, lane #12): where, since when, days held so far
    ...(j.paused ? {paused: {since: j.paused.day, at: {id: j.paused.at ?? null, name: name(j.paused.at)}, held: j.paused.held ?? 0}} : {}),
    companions: partyView(w, viewerId).present,
    activities: roadActivities(w, viewerId),
    turnBack: tb && tb.kind !== 'none' ? {available: true, kind: tb.kind, days: tb.days, to: {id: tb.to, name: name(tb.to)}, refundFood: tb.refund, extraFood: tb.shortfall,
      text: tb.kind === 'stay' ? 'You have not left yet: stay at ' + name(tb.to) + ' and take back ' + tb.refund + ' food.' : 'Walk back to ' + name(tb.to) + ': ' + tb.days + (tb.days === 1 ? ' day' : ' days') + ' on the road the way you came' + (tb.refund ? ', ' + tb.refund + ' food to spare' : tb.shortfall ? ', ' + tb.shortfall + ' more food needed' : '') + '.'}
      : {available: false, kind: 'none', text: j.returning ? 'You are already on your way back.' : null}};
}

// What a traveller can do on the road (lane #23 lockout audit). Remote, non-physical work stays open; anything
// that needs the traveller in a place (markets, taverns, buildings, hosting, training, crafting) waits until
// they arrive. `route` and `body` name the server action; `available: false` comes with the reason.
export function roadActivities(w, id) {
  const a = w.actors[id]; if (!a) return [];
  const carried = Object.values(w.knowledge?.copies ?? {}).filter(c => c.holder === 'actor:' + id && !c.destroyed).length;
  const ruler = Object.values(w.regions ?? {}).some(r => r.owner === id), enc = w.exploration?.encounters?.[id];
  const item = (key, label, available, why, how) => ({key, label, available, ...(available ? {} : {why}), ...(how ?? {})});
  return [
    item('letters', 'Write and read letters (couriers find you on the road; delivery takes the road time from where you are)', true, null, {route: '/society', body: {system: 'correspondence'}}),
    item('household', 'Review your household, estates, accounts and journal', true, null, {route: '/state'}),
    item('governance', 'Govern your realm by dispatch: standing orders, appointments, decrees', ruler, 'You hold no realm to govern', {route: '/governance'}),
    item('reading', 'Read a manuscript you carry', carried > 0, 'You carry no manuscripts', {route: '/knowledge', body: {action: 'study'}}),
    item('equipment', 'Change what you wear and carry (buying needs a market)', true, null, {route: '/wardrobe'}),
    item('encounter', 'Answer the traveller who has stopped you', !!enc, 'Nobody has stopped you on the road', {route: '/road-encounter'}),
    item('route', 'Turn back, stop at the next place, or take a shorter road', true, null, {route: '/army', body: {action: 'turn-back | stop | reroute'}}),
    item('company', 'Talk with the people travelling with you', false, partyOf(w, id).length ? 'Talking on the road with your companions is not part of the game yet' : 'Nobody travels with you: ask sworn officers to come before you set out'),
    item('camp', 'Make camp and rest', false, 'Nights on the road are spent in camp as part of the journey; resting in place is not part of the game yet'),
    item('presence', 'Markets, taverns, buildings, hosting, training and crafting', false, 'These need you in the place: they open when you arrive'),
  ];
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
