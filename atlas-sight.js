// What one viewer may see on the strategic atlas (overnight atlas, v0.40.43). Server-side only: every
// mover the atlas draws passes through these rules before it is serialised, so hidden forces never leave
// the server. Read-only: nothing here changes the world.
//
// Knowledge classes, from most to least certain:
// - own:      the viewer's own army, journey, caravan, fleet or convoy. Everything.
// - allied:   a sworn lord or vassal of the viewer (w.fealty), or a force whose home kingdom holds an
//             alliance treaty with a kingdom the viewer belongs to or rules. Position, orders, size band.
// - observed: anything whose CURRENT position lies in a region the viewer observes (visibility.js: the
//             region the viewer stands in and regions the viewer holds). Position and size band only;
//             the destination only when it is itself an observed region.
// - reported: an army seen by the viewer's court scout (w.court.reports, last SCOUT_DAYS days) or by one
//             of the viewer's agents (w.intelligenceNetwork.reports, until the report expires). Drawn at
//             its last known region and always marked stale with the day it was reported.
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
  return out;
}
