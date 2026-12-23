// LIVING-NARRATIVE-75: World-connected causal story and mission generator.
// Extends existing integration.js events, engine.js missions, chronicles.js, npcDecisions autonomy,
// and tavern-midnight.js / location-encounters.js stories without duplicating systems or paid AI.
import {createHash} from 'node:crypto';
import {issue} from './engine.js';
import {catalog} from './catalog.js';
import {transferGold, emit} from './integration.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';
import {rememberMeeting} from './social-memory.js';

export const LIVING_NARRATIVE_VERSION = 1;
const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const state = w => (w.narrative ??= {version: LIVING_NARRATIVE_VERSION, serial: 0, arcs: {}, byCause: {}, chronicle: []});

// Deterministic zero-AI template engine with optional future proseHook(structured, fallbackText).
// Distinguishes verified 'fact' (witnessed/chronicled outcome) from 'rumor' (ongoing/unverified crisis).
export function renderNarrativeTemplate(w, arc, {viewerId = null, patronName = null, proseHook = null} = {}) {
  const hidden = viewerId != null ? hiddenHeirs(w, viewerId) : hiddenHeirs(w, null);
  const safeName = id => {
    const a = w.actors?.[id];
    if (!a || hidden.has(id) || (a.age ?? 0) < 18 || a.provisionalAge) return null;
    return displayName(w, a);
  };
  const regionName = w.regions?.[arc.regionId]?.name ?? arc.regionId;
  const issuer = safeName(arc.issuerId) ?? 'a local factor';
  const resolver = arc.resolverId ? (safeName(arc.resolverId) ?? 'an unnamed traveller') : null;
  const speaker = patronName ? `${patronName} recounts: ` : '';
  const subject = arc.kind === 'missing-shipment' ? `the missing ${arc.commodity ?? 'grain'} shipment` : `the food shortage`;

  let attribution, verified, sourceLabel, title, text;
  if (['resolved', 'failed', 'expired'].includes(arc.status)) {
    attribution = 'fact';
    verified = true;
    sourceLabel = `World Chronicle (Day ${arc.resolvedDay ?? w.day} \u00b7 ${arc.chronicleId ?? arc.id})`;
    title = arc.status === 'resolved'
      ? `${regionName}: ${subject} answered`
      : `${regionName}: ${subject} left unanswered`;
    if (arc.outcome === 'success') {
      text = `${speaker}On Day ${arc.resolvedDay}, ${resolver} answered ${issuer}\u2019s appeal over ${subject} in ${regionName}, easing pressure on the granaries (+${arc.consequences?.foodDelta ?? 0} supply).`;
    } else if (arc.outcome === 'partial') {
      text = `${speaker}On Day ${arc.resolvedDay}, ${resolver} brought partial relief to ${issuer}\u2019s call over ${subject} in ${regionName}, buying time until the next harvest.`;
    } else if (arc.status === 'expired') {
      text = `${speaker}By Day ${arc.resolvedDay}, ${issuer}\u2019s appeal over ${subject} in ${regionName} went unanswered and expired, leaving markets tighter and tempers higher.`;
    } else {
      text = `${speaker}On Day ${arc.resolvedDay}, the attempt by ${resolver ?? 'local agents'} to settle ${subject} in ${regionName} fell short, deepening local strain.`;
    }
  } else {
    attribution = 'rumor';
    verified = false;
    sourceLabel = `Attributed Rumor (${patronName ?? issuer}, ${regionName})`;
    title = `${regionName}: word of ${subject}`;
    text = `${speaker}${issuer} is quietly seeking capable hands in ${regionName} over ${subject} (noted Day ${arc.provenance.causeDay}); the offer holds until Day ${arc.expiresDay}.`;
  }

  const structured = {
    arcId: arc.id,
    causeEventId: arc.provenance.causeEventId,
    missionId: arc.missionId,
    regionId: arc.regionId,
    attribution,
    verified,
    sourceLabel,
    title,
    text,
    entityIds: [arc.issuerId, arc.resolverId].filter(id => id && safeName(id)),
  };
  if (typeof proseHook === 'function') {
    const polished = String(proseHook(structured, text) ?? '').trim();
    // Privacy guard: optional prose layer may never inject any hidden-heir or minor name.
    const leaked = [...hidden].some(hid => {
      const n = w.actors?.[hid]?.name;
      return n && polished.includes(n);
    });
    if (polished && !leaked) structured.text = polished;
  }
  return structured;
}

// Select an existing, living, non-minor, non-concealed adult NPC motivated by the event (never fabricated).
function selectArcIssuer(w, regionId, seedKey) {
  const hidden = hiddenHeirs(w, null);
  const candidates = Object.values(w.actors ?? {}).filter(
    a => a?.alive && a.kind === 'npc' && a.regionId === regionId && (a.age ?? 0) >= 18 && !a.provisionalAge && !hidden.has(a.id) && !w.warLedger?.captives?.[a.id],
  );
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const score = x => (['wealth', 'security'].includes(x.ambition) ? 0 : 1) + (x.professions?.merchant?.active ? -0.5 : 0);
    return score(a) - score(b) || hash(`${seedKey}:${a.id}`) - hash(`${seedKey}:${b.id}`);
  });
  return candidates[0];
}

function pickReliefTemplate(kind) {
  const preferred = kind === 'missing-shipment' ? ['commerce-4', 'commerce-2', 'survival-1'] : ['survival-5', 'survival-1', 'commerce-4'];
  for (const id of preferred) {
    const t = catalog.find(x => x.id === id && !x.institution && !x.authority && !x.faithRequired);
    if (t) return t;
  }
  return catalog.find(x => !x.institution && !x.authority && !x.faithRequired && x.category === 'survival') ?? catalog[0];
}

// Create one causal arc + real escrowed engine.js mission from an authoritative event (idempotent).
function openArc(w, {kind, regionId, causeEventId, causeType, causeDay, commodity = 'food', expiresIn = 6}) {
  const s = state(w);
  const causeKey = `${kind}:${regionId}:${causeEventId}`;
  if (s.byCause[causeKey]) return null;
  // Prevent stacking multiple open arcs of the same kind in the same region simultaneously (no farming).
  const activeSame = Object.values(s.arcs).find(a => a.regionId === regionId && a.kind === kind && ['open', 'active'].includes(a.status));
  if (activeSame) return null;

  const r = w.regions?.[regionId];
  if (!r) return null;
  const issuer = selectArcIssuer(w, regionId, causeKey);
  if (!issuer) return null;

  const tpl = pickReliefTemplate(kind);
  if (!tpl) return null;
  // Conserved reward funding: transfer from region treasury to issuer only if issuer lacks reward gold.
  const need = Math.max(0, tpl.reward.gold - (issuer.gold ?? 0));
  if (need > 0) {
    if ((r.treasury ?? 0) < need) return null;
    transferGold(w, 'region:' + regionId, 'actor:' + issuer.id, need, `narrative escrow (${kind})`);
  }

  const arcId = `nar:${kind}:${regionId}:${causeEventId}`;
  const missionId = `m-${arcId}`;
  const mission = issue(w, {
    id: missionId,
    templateId: tpl.id,
    regionId,
    issuerId: issuer.id,
    obligation: 'optional',
    minimumRank: 0,
    expiresIn,
    targetId: null, // open to player OR competing autonomous NPCs via engine.js npcDecisions!
  });

  const place = Object.values(w.geography?.places ?? {}).find(p => p.region === regionId && ['city', 'fortress', 'village'].includes(p.type));
  const arc = {
    id: arcId,
    kind,
    commodity,
    status: 'open',
    regionId,
    placeId: place?.id ?? regionId,
    provenance: {causeEventId, causeType, causeDay, regionId, source: 'witnessed', verified: true},
    issuerId: issuer.id,
    issuerName: displayName(w, issuer),
    issuerGoal: issuer.ambition ?? 'security',
    missionId: mission.id,
    templateId: tpl.id,
    prerequisites: {regionId, minGold: mission.cost.gold, minFood: mission.cost.food, approaches: mission.approaches},
    fundedRewardGold: mission.escrow,
    createdDay: w.day,
    expiresDay: mission.expires,
    resolverId: null,
    resolverKind: null,
    outcome: null,
    resolvedDay: null,
    consequences: null,
    chronicleId: null,
    branchEscalation: null,
  };
  s.arcs[arcId] = arc;
  s.byCause[causeKey] = arcId;
  return arc;
}

// Scan authoritative world events (food-shortage, missing-shipment) and open causal arcs + missions.
export function scanNarrativeTriggers(w, {regionId = null} = {}) {
  const created = [];
  const events = w.integration?.events ?? [];
  const regions = regionId ? [w.regions?.[regionId]].filter(Boolean) : Object.values(w.regions ?? {});

  for (const r of regions) {
    // 1. Authoritative food-shortage event or live supply deficit
    const shortEv = [...events].reverse().find(e => e.type === 'food-shortage' && e.region === r.id);
    if (r.foodSupply < r.foodDemand || shortEv) {
      const evId = shortEv ? `ev-${shortEv.id}` : `deficit-d${w.day}`;
      const arc = openArc(w, {
        kind: 'food-shortage', regionId: r.id,
        causeEventId: evId, causeType: 'food-shortage', causeDay: shortEv?.day ?? w.day, commodity: 'food',
      });
      if (arc && arc.createdDay === w.day) created.push(arc);
    }

    // 2. Authoritative missing-shipment event (explicit integration event OR critically low market food < 120)
    const shipEv = [...events].reverse().find(e => e.type === 'missing-shipment' && e.region === r.id);
    if (shipEv || (r.market && Number.isFinite(r.market.food) && r.market.food < 120)) {
      const evId = shipEv ? `ev-${shipEv.id}` : `market-d${w.day}`;
      const arc = openArc(w, {
        kind: 'missing-shipment', regionId: r.id,
        causeEventId: evId, causeType: 'missing-shipment', causeDay: shipEv?.day ?? w.day,
        commodity: shipEv?.commodity ?? 'food',
      });
      if (arc && arc.createdDay === w.day) created.push(arc);
    }
  }
  return created;
}

// Reconcile missions resolved by player OR competing NPC (via engine.js decide/advance/abandon/expire)
// into branching economy, relationship, and chronicle feedback.
export function syncNarrativeOutcomes(w) {
  const s = state(w);
  const settled = [];
  for (const arc of Object.values(s.arcs)) {
    if (!['open', 'active'].includes(arc.status)) continue;
    const m = w.missions?.[arc.missionId];
    if (!m) continue;
    if (m.status === 'active') {
      arc.status = 'active';
      arc.resolverId = m.assignment?.actorId ?? null;
      arc.resolverKind = w.actors?.[arc.resolverId]?.kind === 'player' ? 'player' : 'npc';
      continue;
    }
    if (!['success', 'partial', 'failure', 'abandoned', 'expired'].includes(m.status)) continue;

    const r = w.regions?.[arc.regionId];
    const resolverId = m.assignment?.actorId ?? null;
    const resolver = resolverId ? w.actors?.[resolverId] : null;
    const issuer = w.actors?.[arc.issuerId];
    arc.resolverId = resolverId;
    arc.resolverKind = resolver ? (resolver.kind === 'player' ? 'player' : 'npc') : null;
    arc.outcome = m.status;
    arc.resolvedDay = w.day;
    arc.status = ['success', 'partial'].includes(m.status) ? 'resolved' : (m.status === 'expired' ? 'expired' : 'failed');

    let foodDelta = 0, marketFoodDelta = 0, unrestDelta = 0, trustDelta = 0;
    if (m.status === 'success') {
      foodDelta = 350; marketFoodDelta = 80; unrestDelta = -8; trustDelta = 8;
    } else if (m.status === 'partial') {
      foodDelta = 150; marketFoodDelta = 35; unrestDelta = -3; trustDelta = 3;
    } else {
      unrestDelta = 5; trustDelta = -6;
      arc.branchEscalation = arc.kind === 'missing-shipment' ? 'supply-strain-persists' : 'shortage-deepened';
    }

    if (r) {
      if (foodDelta) r.foodSupply = Math.max(0, (r.foodSupply ?? 0) + foodDelta);
      if (marketFoodDelta && r.market) r.market.food = Math.min(100000, (r.market.food ?? 0) + marketFoodDelta);
      if (unrestDelta) { r.unrest = clamp((r.unrest ?? 0) + unrestDelta, 0, 100); r.loyalty = 100 - r.unrest; }
      if (foodDelta > 0 && r.foodSupply >= r.foodDemand && r.integrationShortage) {
        r.integrationShortage = false;
        emit(w, 'food-recovery', {region: r.id, arcId: arc.id});
      }
    }
    if (resolver && issuer && resolver.id !== issuer.id) {
      rememberMeeting(w, resolver.id, issuer.id, `narrative:${arc.kind}:${m.status}`);
      issuer.trust ??= {}; issuer.trust[resolver.id] = clamp((issuer.trust[resolver.id] ?? 50) + trustDelta, -100, 100);
      resolver.trust ??= {}; resolver.trust[issuer.id] = clamp((resolver.trust[issuer.id] ?? 50) + trustDelta, -100, 100);
    }

    arc.consequences = {foodDelta, marketFoodDelta, unrestDelta, trustDelta, goldPaid: m.outcome?.gold ?? 0};
    const chronId = `nc-${++s.serial}`;
    arc.chronicleId = chronId;

    // Record authoritative chronicle entry (respecting privacy: never chronicle minors/hidden actors by name).
    const hidden = hiddenHeirs(w, null);
    const subjectActor = resolver && (resolver.age ?? 0) >= 18 && !hidden.has(resolver.id) ? resolver : (issuer && (issuer.age ?? 0) >= 18 && !hidden.has(issuer.id) ? issuer : null);
    const entry = {
      id: chronId, day: w.day, arcId: arc.id, kind: arc.kind, regionId: arc.regionId,
      outcome: m.status, resolverId: subjectActor?.id ?? null, issuerId: arc.issuerId,
      causeEventId: arc.provenance.causeEventId, verified: true, source: 'chronicle',
    };
    s.chronicle.push(entry);
    if (s.chronicle.length > 500) s.chronicle.shift();
    w.chronicles ??= {known: {}, events: [], serial: 0};
    w.chronicles.events.push({
      id: ++w.chronicles.serial, day: w.day, type: `narrative-${arc.kind}`,
      actor: subjectActor?.id ?? null, name: subjectActor ? displayName(w, subjectActor) : 'Local relief',
      related: [arc.issuerId].filter(x => x && x !== subjectActor?.id), arcId: arc.id, outcome: m.status, region: arc.regionId,
    });
    settled.push(arc);
  }
  return settled;
}

// Return privacy-safe stories from real narrative arcs in a region (fact for resolved, rumor for open/active).
export function narrativeStoriesFor(w, viewerId, regionId, {patronName = null, limit = 3, proseHook = null} = {}) {
  const arcs = Object.values(w.narrative?.arcs ?? {})
    .filter(a => a.regionId === regionId)
    .sort((a, b) => (b.resolvedDay ?? b.createdDay) - (a.resolvedDay ?? a.createdDay) || a.id.localeCompare(b.id))
    .slice(0, limit);
  return arcs.map(arc => renderNarrativeTemplate(w, arc, {viewerId, patronName, proseHook}));
}

// Read-only view of narrative arcs & local stories for a viewer (never mutates world).
export function narrativeView(w, viewerId, {regionId = null} = {}) {
  const viewer = w.actors?.[viewerId];
  if (!viewer?.alive) throw Error('Living traveler required');
  const reg = regionId ?? viewer.regionId;
  const hidden = hiddenHeirs(w, viewerId);
  const arcs = Object.values(w.narrative?.arcs ?? {})
    .filter(a => a.regionId === reg)
    .map(a => ({
      id: a.id, kind: a.kind, status: a.status, regionId: a.regionId, missionId: a.missionId,
      provenance: a.provenance,
      issuer: hidden.has(a.issuerId) ? null : {id: a.issuerId, name: displayName(w, w.actors[a.issuerId]), goal: a.issuerGoal},
      prerequisites: a.prerequisites, fundedRewardGold: a.fundedRewardGold, expiresDay: a.expiresDay,
      outcome: a.outcome, resolverKind: a.resolverKind, consequences: a.consequences, branchEscalation: a.branchEscalation,
      story: renderNarrativeTemplate(w, a, {viewerId}),
    }));
  return {v: LIVING_NARRATIVE_VERSION, day: w.day, regionId: reg, arcs};
}
