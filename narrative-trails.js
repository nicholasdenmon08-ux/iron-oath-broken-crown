// NARRATIVE-TRAILS-76: Discoverable atlas trails, dated sightings, rumors, witness interviews,
// and physical evidence extending LIVING-NARRATIVE-75.
// Anti-omniscience invariant: atlas markers and journals reflect ONLY acquired player knowledge
// (observedDay, location/uncertaintyRadius, reliability, provenance), NEVER hidden live coordinates.
import {createHash} from 'node:crypto';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';
import {rememberMeeting} from './social-memory.js';

export const NARRATIVE_TRAILS_VERSION = 1;
export const DEFAULT_STALE_DAYS = 5;
const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const state = w => (w.narrativeTrails ??= {version: NARRATIVE_TRAILS_VERSION, serial: 0, trails: {}, journals: {}});
const journalOf = (w, actorId) => (state(w).journals[actorId] ??= {clues: {}, claimed: {}});

export function clueStatus(clue, currentDay) {
  if (clue.debunked) return 'debunked';
  if (clue.investigated) return 'investigated';
  const age = Math.max(0, (currentDay ?? 0) - (clue.observedDay ?? 0));
  if (age >= (clue.staleAfterDays ?? DEFAULT_STALE_DAYS)) return 'stale';
  if (clue.kind === 'rumor' || clue.kind === 'false_rumor') return 'rumor';
  return 'confirmed_sighting';
}

function safeName(w, id, hidden) {
  const a = w.actors?.[id];
  if (!a || hidden.has(id) || (a.age ?? 0) < 18 || a.provisionalAge) return null;
  return displayName(w, a);
}

// Create an authoritative trail anchored to real geography places in the narrative arc's region (idempotent).
export function startNarrativeTrail(w, arcId) {
  const s = state(w);
  const trailId = `trail:${arcId}`;
  if (s.trails[trailId]) return s.trails[trailId];
  const arc = w.narrative?.arcs?.[arcId];
  if (!arc) throw Error('Unknown narrative arc: ' + arcId);

  const places = Object.values(w.geography?.places ?? {})
    .filter(p => p.region === arc.regionId && ['village', 'city', 'fortress', 'religious'].includes(p.type))
    .sort((a, b) => hash(`${trailId}:p:${a.id}`) - hash(`${trailId}:p:${b.id}`));
  if (places.length < 3) throw Error('Not enough regional places to establish trail');

  const hidden = hiddenHeirs(w, null);
  const npcs = Object.values(w.actors ?? {}).filter(
    a => a?.alive && a.kind === 'npc' && a.regionId === arc.regionId && (a.age ?? 0) >= 18 && !a.provisionalAge && !hidden.has(a.id) && a.id !== arc.issuerId,
  ).sort((a, b) => hash(`${trailId}:n:${a.id}`) - hash(`${trailId}:n:${b.id}`));
  if (npcs.length < 2) throw Error('Not enough adult NPCs to establish trail');

  const [leadPlace, falsePlace, destPlace] = places;
  const witness = npcs[0], subject = npcs[1];
  const trail = {
    id: trailId,
    arcId: arc.id,
    regionId: arc.regionId,
    kind: arc.kind,
    status: 'active',
    createdDay: w.day,
    subjectId: subject.id,
    subjectPlaceId: destPlace.id, // authoritative truth — NEVER exposed directly to player atlas!
    witnessId: witness.id,
    sites: {
      initial: {role: 'initial', placeId: leadPlace.id, evidence: 'broken cart axle and grain sacks by the road'},
      false_lead: {role: 'false_lead', placeId: falsePlace.id, evidence: 'empty storehouse — rumor was mistaken'},
      final: {role: 'final', placeId: destPlace.id, evidence: 'recovered shipment manifest and hidden cache'},
    },
    resolvedDay: null,
    resolvedBy: null,
  };
  s.trails[trailId] = trail;
  return trail;
}

// Move the trail's subject NPC to a new real place WITHOUT updating old player clues (proves anti-omniscience).
export function moveTrailSubject(w, trailId, newPlaceId) {
  const trail = state(w).trails[trailId];
  if (!trail || trail.status !== 'active') throw Error('Active trail required');
  const dest = w.geography?.places?.[newPlaceId];
  if (!dest || dest.region !== trail.regionId) throw Error('Invalid destination place in region');
  trail.subjectPlaceId = dest.id;
  (w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).locations[trail.subjectId] = dest.id;
  return trail;
}

// Record a clue acquired from a witness account, tavern story, or physical evidence (idempotent per key).
export function acquireTrailClue(w, actorId, {trailId, siteRole = 'initial', sourceId = null, sourceKind = 'story', reliability = null, observedDay = w.day, causalParentClueId = null, placeIdOverride = null}) {
  const a = w.actors?.[actorId];
  if (!a?.alive || (a.age ?? 0) < 18) throw Error('Living adult traveler required');
  const trail = state(w).trails[trailId];
  if (!trail) throw Error('Unknown trail');
  const site = trail.sites[siteRole];
  const placeId = placeIdOverride ?? site?.placeId;
  const place = w.geography?.places?.[placeId];
  if (!place) throw Error('Unknown clue location');

  const hidden = hiddenHeirs(w, actorId);
  const srcName = sourceId ? (safeName(w, sourceId, hidden) ?? 'a local traveller') : 'a local witness';
  const j = journalOf(w, actorId);
  const clueId = `clue:${trailId}:${siteRole}:${placeId}:${observedDay}`;
  if (j.clues[clueId]) return j.clues[clueId];

  const isRumor = siteRole === 'false_lead' || sourceKind === 'story';
  const rel = reliability ?? (siteRole === 'false_lead' ? 'low' : (sourceKind === 'evidence' ? 'high' : 'medium'));
  const uncertaintyRadius = rel === 'high' ? 0 : (rel === 'medium' ? 2.5 : 6.0);

  const clue = {
    id: clueId,
    trailId,
    arcId: trail.arcId,
    siteRole,
    placeId: place.id,
    placeName: place.name,
    regionId: place.region,
    // Frozen coordinates of the REPORTED/OBSERVED location (never live-linked to moving NPC!)
    x: place.x,
    y: place.y,
    uncertaintyRadius,
    kind: siteRole === 'false_lead' ? 'false_rumor' : (sourceKind === 'evidence' ? 'physical_evidence' : (isRumor ? 'rumor' : 'confirmed_sighting')),
    reliability: rel,
    sourceId: sourceId && !hidden.has(sourceId) && (w.actors?.[sourceId]?.age ?? 0) >= 18 ? sourceId : null,
    sourceName: srcName,
    sourceKind,
    observedDay,
    acquiredDay: w.day,
    causalParentClueId,
    staleAfterDays: DEFAULT_STALE_DAYS,
    investigated: false,
    investigatedDay: null,
    debunked: false,
    summary: siteRole === 'false_lead'
      ? `${srcName} passed an unverified rumor pointing near ${place.name} (Day ${observedDay}).`
      : (sourceKind === 'evidence'
        ? `Physical tracks & witness testimony point to ${place.name} (observed Day ${observedDay}).`
        : `${srcName} reported a sighting near ${place.name} (Day ${observedDay}).`),
  };
  j.clues[clueId] = clue;
  return clue;
}

// Read-only investigation journal view distinguishing confirmed sightings, rumors, stale leads, investigated & debunked sites.
export function trailJournalView(w, actorId) {
  const hidden = hiddenHeirs(w, actorId);
  const j = w.narrativeTrails?.journals?.[actorId];
  const out = {confirmedSightings: [], rumors: [], staleLeads: [], investigatedSites: [], debunkedRumors: []};
  if (!j) return out;
  for (const c of Object.values(j.clues)) {
    const status = clueStatus(c, w.day);
    const ageDays = Math.max(0, w.day - c.observedDay);
    const cleanSource = c.sourceId ? (safeName(w, c.sourceId, hidden) ?? 'a local traveller') : c.sourceName;
    const item = {
      id: c.id, trailId: c.trailId, arcId: c.arcId, placeId: c.placeId, placeName: c.placeName, regionId: c.regionId,
      x: c.x, y: c.y, uncertaintyRadius: c.uncertaintyRadius,
      kind: c.kind, status, reliability: c.reliability,
      sourceName: cleanSource, sourceKind: c.sourceKind,
      observedDay: c.observedDay, acquiredDay: c.acquiredDay, ageDays,
      causalParentClueId: c.causalParentClueId, investigatedDay: c.investigatedDay, summary: c.summary,
    };
    if (status === 'debunked') out.debunkedRumors.push(item);
    else if (status === 'investigated') out.investigatedSites.push(item);
    else if (status === 'stale') out.staleLeads.push(item);
    else if (status === 'rumor') out.rumors.push(item);
    else out.confirmedSightings.push(item);
  }
  return out;
}

// Read-only atlas markers reflecting ONLY acquired clues — NEVER unacquired sites or hidden live NPC positions!
export function trailAtlasMarkers(w, actorId) {
  const jv = trailJournalView(w, actorId);
  const all = [...jv.confirmedSightings, ...jv.rumors, ...jv.staleLeads, ...jv.investigatedSites, ...jv.debunkedRumors];
  return all.map(c => ({
    id: c.id, trailId: c.trailId, placeId: c.placeId, label: c.placeName,
    x: c.x, y: c.y, uncertaintyRadius: c.uncertaintyRadius,
    status: c.status, reliability: c.reliability, observedDay: c.observedDay, ageDays: c.ageDays,
    sourceName: c.sourceName, live: false, // explicitly never live-tracked omniscience
  }));
}

// Investigate an acquired clue site after physically travelling there (via personalTravel / settlement presence).
export function investigateTrailSite(w, actorId, {clueId}) {
  const a = w.actors?.[actorId];
  if (!a?.alive || (a.age ?? 0) < 18) throw Error('Living adult traveler required');
  const j = journalOf(w, actorId);
  const clue = j.clues[clueId];
  if (!clue) throw Error('You have no recorded lead for that site.');
  if (clue.investigated || j.claimed[clueId]) throw Error('You have already investigated this lead.');

  const loc = w.exploration?.locations?.[actorId];
  const locPlace = w.geography?.places?.[loc];
  const atSite = loc === clue.placeId || locPlace?.parent === clue.placeId;
  if (!atSite) throw Error(`Travel to ${clue.placeName} first to investigate this lead.`);

  const trail = state(w).trails[clue.trailId];
  if (!trail) throw Error('Trail no longer exists');

  clue.investigated = true;
  clue.investigatedDay = w.day;
  j.claimed[clueId] = {day: w.day, placeId: clue.placeId};

  // 1. False rumor branch -> debunked, modest lesson XP once, never dead-ends valid leads
  if (clue.siteRole === 'false_lead') {
    clue.debunked = true;
    a.experience = (a.experience ?? 0) + 1;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: clue.placeId, kind: 'trail-false-rumor', trailId: trail.id});
    return {ok: true, outcome: 'false_rumor', trailId: trail.id, evidence: trail.sites.false_lead.evidence, unlockedClue: null, reward: {experience: 1}};
  }

  // 2. Initial witness/evidence site -> interview witness & unlock subsequent atlas site (as of observedDay = w.day)
  if (clue.siteRole === 'initial') {
    const witness = w.actors?.[trail.witnessId];
    if (witness?.alive) rememberMeeting(w, actorId, witness.id, 'trail witness interview');
    a.experience = (a.experience ?? 0) + 3;
    const unlocked = acquireTrailClue(w, actorId, {
      trailId: trail.id, siteRole: 'final', sourceId: trail.witnessId, sourceKind: 'evidence',
      reliability: 'high', observedDay: w.day, causalParentClueId: clue.id, placeIdOverride: trail.subjectPlaceId,
    });
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: clue.placeId, kind: 'trail-evidence', trailId: trail.id, unlockedPlace: unlocked.placeId});
    return {ok: true, outcome: 'evidence_found', trailId: trail.id, evidence: trail.sites.initial.evidence, unlockedClue: unlocked, reward: {experience: 3}};
  }

  // 3. Destination / follow-up site: check whether subject is STILL here or has moved since observedDay!
  if (trail.status === 'resolved') {
    return {ok: true, outcome: 'already_resolved', trailId: trail.id, unlockedClue: null, reward: {experience: 0}};
  }
  if (trail.subjectPlaceId !== clue.placeId) {
    // Subject moved! Discover fresh tracks pointing to their new whereabouts without omniscient teleportation.
    const nextClue = acquireTrailClue(w, actorId, {
      trailId: trail.id, siteRole: 'final', sourceId: null, sourceKind: 'evidence',
      reliability: 'high', observedDay: w.day, causalParentClueId: clue.id, placeIdOverride: trail.subjectPlaceId,
    });
    a.experience = (a.experience ?? 0) + 1;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: clue.placeId, kind: 'trail-moved', trailId: trail.id, nextPlace: nextClue.placeId});
    return {ok: true, outcome: 'subject_moved', trailId: trail.id, evidence: 'Fresh wheel tracks and cold embers show they moved on.', unlockedClue: nextClue, reward: {experience: 1}};
  }

  // Meaningful resolution at the live site!
  trail.status = 'resolved';
  trail.resolvedDay = w.day;
  trail.resolvedBy = actorId;
  a.experience = (a.experience ?? 0) + 5;
  a.renown = (a.renown ?? 0) + 3;

  const r = w.regions?.[trail.regionId];
  if (r) {
    r.foodSupply = (r.foodSupply ?? 0) + 150;
    if (r.market) r.market.food = Math.min(100000, (r.market.food ?? 0) + 40);
    r.unrest = clamp((r.unrest ?? 0) - 4, 0, 100);
    r.loyalty = 100 - r.unrest;
  }
  const arc = w.narrative?.arcs?.[trail.arcId];
  if (arc && arc.issuerId && w.actors?.[arc.issuerId]) {
    const issuer = w.actors[arc.issuerId];
    rememberMeeting(w, actorId, issuer.id, 'trail resolved');
    issuer.trust ??= {}; issuer.trust[actorId] = clamp((issuer.trust[actorId] ?? 50) + 6, -100, 100);
  }
  const hidden = hiddenHeirs(w, null);
  w.chronicles ??= {known: {}, events: [], serial: 0};
  w.chronicles.events.push({
    id: ++w.chronicles.serial, day: w.day, type: 'narrative-trail-resolved',
    actor: !hidden.has(actorId) && (a.age ?? 0) >= 18 ? actorId : null,
    name: !hidden.has(actorId) && (a.age ?? 0) >= 18 ? displayName(w, a) : 'A local investigator',
    related: arc?.issuerId && !hidden.has(arc.issuerId) ? [arc.issuerId] : [],
    trailId: trail.id, arcId: trail.arcId, placeId: clue.placeId, region: trail.regionId,
  });
  a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: clue.placeId, kind: 'trail-resolved', trailId: trail.id});
  return {ok: true, outcome: 'resolved', trailId: trail.id, evidence: trail.sites.final.evidence, reward: {experience: 5, renown: 3, foodDelta: 150}};
}
