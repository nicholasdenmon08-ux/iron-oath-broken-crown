// ROUND 166: Walkable Streets, Roads, Taverns, Libraries, Castles & Interiors Interaction Graph (Dev Only, PROVISIONAL)
// Bridges authoritative /settlement & /settlement-interior contracts into reusable 3D street doors,
// schedule-aware occupancy notices, and real backend action payloads across all six kingdoms
// (including settlements outside Delmont such as Fernfieldton). Zero decorative dead buttons!
import {resolveKingdomTheme} from './kingdom-scene-themes.js';

export const WALK_INTERACTIONS_VERSION = 1;

export const BUILDING_ARCHETYPES = Object.freeze({
  keep:     {label: 'Keep & Great Hall',  streetOffset: [0, -20],   interiorZone: 'hall',    defaultRoute: '/settlement-interior'},
  hall:     {label: 'Guildhall / Hall',   streetOffset: [0, -18],   interiorZone: 'hall',    defaultRoute: '/settlement-interior'},
  smithy:   {label: 'Armory & Smithy',    streetOffset: [-14, -12], interiorZone: 'armory',  defaultRoute: '/settlement-interior'},
  stable:   {label: 'Stables & Tack',     streetOffset: [12, -10],  interiorZone: 'stables', defaultRoute: '/settlement-interior'},
  tavern:   {label: 'Inn & Tavern',       streetOffset: [10, 6],    interiorZone: 'stables', defaultRoute: '/tavern-conversation'},
  library:  {label: 'Library & Archives', streetOffset: [-10, 6],   interiorZone: 'hall',    defaultRoute: '/library'},
  chapel:   {label: 'Parish Chapel',      streetOffset: [-12, -4],  interiorZone: 'hall',    defaultRoute: '/settlement-interior'},
  barracks: {label: 'Garrison Barracks',  streetOffset: [14, -2],   interiorZone: 'armory',  defaultRoute: '/settlement-interior'},
  house:    {label: 'Town Dwelling',      streetOffset: [8, 12],    interiorZone: 'hall',    defaultRoute: '/settlement-interior'},
});

// Build a walkable street plan from authoritative settlementView data (works for Castle Delmont,
// Fernfieldton, and every settlement across all six kingdoms).
export function buildWalkableSettlementStreet(settlementView, {realm = null} = {}) {
  const place = settlementView?.place ?? {id: 'unknown', name: 'Settlement', type: 'town'};
  const theme = resolveKingdomTheme(place.name || realm || settlementView?.region?.name || 'Westmark');
  const people = Array.isArray(settlementView?.people) ? settlementView.people : [];
  const rawBuildings = Array.isArray(settlementView?.buildings)
    ? settlementView.buildings
    : Object.entries(settlementView?.buildings ?? {})
        .filter(([, v]) => v && typeof v === 'object' && v.id)
        .map(([, v]) => v);

  // Include canonical tavern & library venues when present on the settlement view
  const venues = [...rawBuildings];
  if (settlementView?.tavern && !venues.some(v => v.kind === 'tavern')) {
    venues.push({id: settlementView.tavern.id ?? 'tavern', kind: 'tavern', name: settlementView.tavern.name ?? 'Tavern'});
  }
  if (settlementView?.library && !venues.some(v => v.kind === 'library')) {
    venues.push({id: settlementView.library.id ?? 'library', kind: 'library', name: settlementView.library.name ?? 'Library'});
  }

  const doors = venues.map((b, idx) => {
    const arch = BUILDING_ARCHETYPES[b.kind] ?? BUILDING_ARCHETYPES.house;
    const inside = people.filter(p => p.present && p.schedule?.building === b.id);
    const [bx, bz] = arch.streetOffset;
    return {
      buildingId: b.id,
      kind: b.kind,
      name: b.name ?? arch.label,
      x: Number((bx + (idx % 3 - 1) * 1.4).toFixed(2)),
      z: Number((bz + Math.floor(idx / 3) * 2.2).toFixed(2)),
      interiorZone: arch.interiorZone,
      occupantCount: inside.length,
      occupants: inside.map(p => ({id: p.id, name: p.name, role: p.schedule?.role ?? p.occupation ?? null, activity: p.schedule?.activity ?? null})),
      occupancyLabel: inside.length ? `${inside.length} inside now` : 'Quiet now (check schedule inside)',
      entryRoute: b.kind === 'tavern'
        ? `/tavern-conversation?place=${encodeURIComponent(b.id)}`
        : b.kind === 'library'
          ? `/library?place=${encodeURIComponent(b.id)}`
          : `/settlement-interior?place=${encodeURIComponent(place.id)}&building=${encodeURIComponent(b.id)}`,
    };
  });

  return {
    v: WALK_INTERACTIONS_VERSION,
    place: {id: place.id, name: place.name, type: place.type},
    theme,
    doorCount: doors.length,
    doors,
    presentTotal: people.filter(p => p.present).length,
    note: 'Entering and leaving settlement buildings is local movement (zero turns spent).',
  };
}

// Convert an authoritative interiorView payload into interactive controls where EVERY button maps to
// a real server route + body or states its exact unmet prerequisite (zero dead decorative buttons!).
export function presentInteriorInteractions(interiorView, {actorGold = 0} = {}) {
  const b = interiorView?.building ?? {id: 'unknown', kind: 'hall', name: 'Interior'};
  const occupants = Array.isArray(interiorView?.occupants) ? interiorView.occupants : [];
  const rawActions = Array.isArray(interiorView?.actions) ? interiorView.actions : [];

  const controls = rawActions.map(a => {
    const costMatch = String(a.label ?? '').match(/\(.*?(\d+)\s*gold/i);
    const goldCost = costMatch ? Number(costMatch[1]) : 0;
    const blockedByAlms = a.id === 'alms' && Boolean(interiorView?.almsGiven);
    const blockedByGold = goldCost > 0 && Number(actorGold) < goldCost;
    const allowed = !blockedByAlms && !blockedByGold && Boolean(a.route);
    const reason = blockedByAlms
      ? 'Alms have already been given today.'
      : blockedByGold
        ? `Requires ${goldCost} gold (you have ${actorGold}).`
        : null;
    return {
      id: a.id,
      label: a.label,
      route: a.route,
      method: 'POST',
      body: a.body ?? {},
      goldCost,
      allowed,
      reason,
    };
  });

  // Always wire authoritative location encounter if present
  if (interiorView?.encounter?.options?.length) {
    for (const opt of interiorView.encounter.options) {
      controls.push({
        id: 'enc:' + opt.id,
        label: opt.label,
        route: '/location-encounter',
        method: 'POST',
        body: {
          kind: b.kind,
          place: interiorView.place?.id ?? null,
          building: b.id,
          option: opt.id,
        },
        goldCost: Number(opt.cost ?? 0),
        allowed: opt.allowed !== false,
        reason: opt.reason ?? null,
      });
    }
  }

  const expected = Array.isArray(interiorView?.expected) ? interiorView.expected : [];
  const elsewhere = Array.isArray(interiorView?.elsewhere) ? interiorView.elsewhere : [];
  const emptyGuidance = occupants.length === 0
    ? (expected.length
        ? `Expected next: ${expected[0].name} (${expected[0].phase}, in ~${expected[0].inHours}h)`
        : elsewhere.length
          ? `Residents are elsewhere now: ${elsewhere[0].name} at ${elsewhere[0].buildingName}`
          : 'No scheduled residents are assigned to this room right now.')
    : null;

  return {
    v: WALK_INTERACTIONS_VERSION,
    building: b,
    place: interiorView?.place ?? null,
    occupants,
    controls,
    emptyGuidance,
    hasFunctionalControls: controls.length > 0 || occupants.length > 0 || Boolean(emptyGuidance),
  };
}
