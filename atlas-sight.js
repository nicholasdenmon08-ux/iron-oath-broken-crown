// What one viewer may see on the strategic atlas (overnight atlas, v0.40.43). Server-side only: every
// mover the atlas draws passes through these rules before it is serialised, so hidden forces never leave
// the server. Read-only: nothing here changes the world.
//
// Knowledge classes, from most to least certain:
// - own:      the viewer's own army, journey, caravan, fleet or convoy. Everything.
// - allied:   a sworn lord or vassal of the viewer (w.fealty), or a force whose home kingdom holds an
//             alliance treaty with a kingdom the viewer belongs to or rules. Position, orders, size band.
// - observed: anything whose CURRENT position lies in a region the viewer observes (visibility.js: the
//             region the viewer stands in; held lands elsewhere are NOT watched live, Nicholas 2026-12-20).
//             Position and size band only; the destination only when it is itself an observed region.
// - reported: an army seen by the viewer's court scout (w.court.reports, last SCOUT_DAYS days), by one of
//             the viewer's agents (w.intelligenceNetwork.reports, until the report expires) or in the last
//             report from one of the viewer's distant holdings (w.holdingReports, last SCOUT_DAYS days); and
//             caravans in agent and holding reports. Drawn at the last known region and always marked
//             stale with the day it was reported. Reported caravans carry no identity at all.
// Minors and concealed heirs are never named (heir-privacy.js). Other players' personal journeys are
// never shown to anyone but the traveller.
import {observedRegions} from './visibility.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isMinor} from './society-common.js';

export const SCOUT_DAYS = 14;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const treaty = (w, a, b) => a && b && a !== b ? w.treaties?.[[a, b].sort().join(':')] ?? null : null;

// The kingdom an actor belongs to: the region of their realm (the convention maritime.js and naval.js use).
export function homeRegion(w, actor) {
  if (!actor) return null;
  return Object.values(w.regions).find(r => r.realm === actor.realm)?.id ?? actor.regionId ?? null;
}

export function atlasSight(w, viewerId) {
  const viewer = w.actors[viewerId];
  if (!viewer) throw Error('unknown viewer');
  const seen = observedRegions(w, viewerId);
  const mine = new Set([homeRegion(w, viewer), ...Object.values(w.regions).filter(r => r.owner === viewerId).map(r => r.id)].filter(Boolean));
  const allyRegions = new Set();
  for (const r of Object.values(w.regions)) for (const m of mine) if (!mine.has(r.id) && treaty(w, m, r.id) === 'alliance') allyRegions.add(r.id);
  const allies = new Set();
  const lord = w.fealty?.[viewerId]?.lord;
  if (lord && lord !== viewerId) allies.add(lord);
  for (const [id, f] of Object.entries(w.fealty ?? {})) if (f?.lord === viewerId && id !== viewerId) allies.add(id);
  // minor: the canonical check (age, provisional age, the account's age band: 'minor' or 'unknown'), so the atlas
  // names exactly who the rest of the game treats as an adult. Bound to this world; never sent to clients.
  return {viewerId, viewer, seen, allyRegions, allies, hidden: hiddenHeirs(w, viewerId), minor: a => isMinor(w, a)};
}

// 'own' | 'allied' | null (a relation, before position is considered).
export function relationTo(w, sight, actorId) {
  if (actorId === sight.viewerId) return 'own';
  if (sight.allies.has(actorId)) return 'allied';
  const a = w.actors[actorId];
  if (a && sight.allyRegions.has(homeRegion(w, a))) return 'allied';
  return null;
}

// Whole-day progress of a stored journey or march (the same rule as travel-network routeProgress, with a
// default length for older records that never stored their departure).
export function dayProgress(w, t, defaultDays = 3, day = w.day) {
  if (!t || !Number.isFinite(t.due)) return 0;
  if (t.paused) day = Math.min(day, w.day); // a party stopped on the road (exploration.js, lane #12) stands where it is until it goes on
  const d0 = Number.isFinite(t.departed) ? t.departed : t.due - defaultDays, span = Math.max(1, t.due - d0);
  return clamp((day - d0) / span, 0, 1);
}

// The region a moving party is in today: the region of the route place it has reached, or for older
// records without a stored route, its origin until half way and its destination after.
export function travelRegion(w, t, originRegion, progress) {
  const places = w.geography?.places ?? {}, via = t?.route?.via;
  if (Array.isArray(via) && via.length) {
    const k = clamp(Math.round(progress * (via.length - 1)), 0, via.length - 1);
    return places[via[k]]?.region ?? originRegion;
  }
  const dest = w.regions[t?.destination] ? t.destination : w.regions[t?.to] ? t.to : places[t?.destination]?.region ?? null;
  return progress < .5 ? originRegion : dest ?? originRegion;
}

// Visibility of an actor's army (marching or not): {relation: 'own'|'allied'|'observed', region} or null.
export function armySight(w, sight, actor) {
  if (!actor?.alive || !(actor.soldiers > 0) || w.warLedger?.captives?.[actor.id]) return null;
  const march = w.travel?.[actor.id];
  const region = march ? travelRegion(w, march, actor.regionId, dayProgress(w, march, march.route ? 3 : 2 + (march.weatherDelay ?? 0))) : actor.regionId;
  const relation = relationTo(w, sight, actor.id);
  if (relation) return {relation, region};
  return sight.seen.has(region) ? {relation: 'observed', region} : null;
}

// Caravan fog of war (Nicholas, 2026-12-20): another player's or house's caravan (trade shipment, merchant
// caravan or reinforcement column) is seen only while its CURRENT position lies in a region the viewer observes,
// i.e. close by. Alliance or fealty does not share caravan positions, and being at war never reveals them, so no
// army can seek out a caravan by atlas coordinates. The viewer's own caravans stay visible everywhere (Rowan's
// proposed exception, adopted pending owner confirmation).
export function caravanVisible(sight, own, region) {
  return !!own || (!!region && sight.seen.has(region));
}

// May this viewer learn the destination of a party it can see?
export function destinationKnown(sight, relation, destinationRegion) {
  return relation === 'own' || relation === 'allied' || (!!destinationRegion && sight.seen.has(destinationRegion));
}

// May this viewer see a commander's or traveller's name? Adults only (the canonical isMinor: recorded age,
// provisional age and account age band), never concealed heirs. A sight built without the check fails closed.
export function nameable(sight, actor) {
  return !!actor && actor.alive !== false && actor.age >= 18 && typeof sight.minor === 'function' && !sight.minor(actor) && !sight.hidden.has(actor.id);
}

// Stale sightings: armies the viewer's scouts or agents reported, newest report per army.
export function reportedArmies(w, sight) {
  const out = new Map(), id = sight.viewerId;
  const add = (actor, entry) => { const prev = out.get(actor); if (!prev || prev.day < entry.day) out.set(actor, entry); };
  for (const [key, r] of Object.entries(w.court?.reports ?? {})) {
    if (!key.startsWith(id + ':') || r?.actor !== id || !r.success || !r.region || !Number.isFinite(r.day) || w.day - r.day > SCOUT_DAYS) continue;
    if (!(r.soldiers > 0)) continue;
    add(r.target, {day: r.day, region: r.region, soldiers: r.soldiers, source: 'scout'});
  }
  for (const r of w.intelligenceNetwork?.reports ?? []) {
    if (r?.owner !== id || !r.success || !(r.expires >= w.day) || !Array.isArray(r.armies)) continue;
    for (const s of r.armies) if (s?.actor) add(s.actor, {day: r.day, region: r.region, band: s.band ?? null, source: 'agent', confidence: r.confidence ?? null});
  }
  for (const [region, rep] of holdingReports(w, sight)) for (const s of rep.armies ?? []) if (s?.actor) add(s.actor, {day: rep.day, region, band: s.band ?? null, source: 'holding'});
  return out;
}

// Dated reports from the viewer's distant holdings (visibility.js holdingReportTick), not older than SCOUT_DAYS,
// for regions the viewer does not observe live today.
function holdingReports(w, sight) {
  const out = [];
  for (const [region, e] of Object.entries(w.holdingReports?.[sight.viewerId] ?? {})) {
    const rep = e?.report;
    if (!rep || !Number.isFinite(rep.day) || w.day - rep.day > SCOUT_DAYS || sight.seen.has(region) || w.regions[region]?.owner !== sight.viewerId) continue;
    out.push([region, rep]);
  }
  return out;
}

// The region a trade shipment (layers.js openRoute, a three-day passage) is in today.
export function shipmentRegion(w, t) {
  const trip = {due: t.due, departed: t.due - 3, destination: t.to};
  return travelRegion(w, trip, t.from, dayProgress(w, trip, 3));
}

// Caravans an observer on the spot sees in one region today (agent and holding reports). Anonymous by design:
// the kind, the public shipper label ("Merchants of ...") and for trade shipments the good, which the atlas
// already shows; never an actor id, a name, a cargo size or a destination. Merchants who are minors or concealed
// heirs from any of the given report owners are left out, as the atlas leaves them out. At most 8.
export function regionCaravans(w, region, owners = []) {
  const out = [], label = r => 'Merchants of ' + (w.regions[r]?.name ?? 'the realm');
  const hidden = new Set(owners.flatMap(o => [...hiddenHeirs(w, o)]));
  for (const t of Object.values(w.routes ?? {})) {
    if (t?.status !== 'traveling' || owners.includes(t.id)) continue;
    if (shipmentRegion(w, t) === region) out.push({kind: t.mode === 'sea' ? 'ship' : 'caravan', good: t.good ?? null, shipper: label(t.from)});
  }
  for (const a of Object.values(w.actors)) {
    const trip = w.travel?.[a?.id];
    if (!trip?.commercial || !a.alive || a.kind !== 'npc' || owners.includes(a.id) || !(a.age >= 18) || isMinor(w, a) || hidden.has(a.id) || w.warLedger?.captives?.[a.id]) continue;
    if (travelRegion(w, trip, a.regionId, dayProgress(w, trip, 2)) === region) out.push({kind: 'caravan', good: null, shipper: label(homeRegion(w, a))});
  }
  for (const c of Object.values(w.greatHouses?.convoys ?? {})) {
    if (!(c?.due > w.day) || owners.includes(c.sender) || owners.includes(c.receiver)) continue;
    const t = {due: c.due, departed: c.due - 3, destination: c.to};
    if (travelRegion(w, t, c.from, dayProgress(w, t, 3)) !== region) continue;
    const n = Object.values(c.units ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    out.push({kind: 'column', good: null, shipper: null, strength: n >= 500 ? 'great host' : n >= 100 ? 'host' : n >= 20 ? 'company' : 'band'});
  }
  return out.slice(0, 8);
}

// Stale caravan sightings for this viewer: the newest agent or holding report per region not observed live now.
export function reportedCaravans(w, sight) {
  const best = new Map(), id = sight.viewerId;
  const offer = (region, day, source, list, confidence) => {
    if (!Array.isArray(list) || sight.seen.has(region)) return;
    const prev = best.get(region); if (!prev || prev.day < day) best.set(region, {region, day, source, confidence, caravans: list});
  };
  for (const r of w.intelligenceNetwork?.reports ?? []) if (r?.owner === id && r.success && r.expires >= w.day) offer(r.region, r.day, 'agent', r.caravans, r.confidence ?? null);
  for (const [region, rep] of holdingReports(w, sight)) offer(region, rep.day, 'holding', rep.caravans, null);
  return [...best.values()];
}
