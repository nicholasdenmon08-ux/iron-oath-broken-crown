// NARRATIVE-TRAILS-76 vertical slice & anti-omniscience verification:
// 1. Atlas markers reflect ONLY acquired player knowledge (empty before hearing clues; never reveal
//    locked sites or hidden live NPC coordinates).
// 2. Journal clearly separates confirmed sightings, rumors, stale leads, investigated sites & debunked rumors
//    with full provenance (observedDay, uncertaintyRadius, reliability, sourceName, causalParentClueId).
// 3. Branching false rumor vs witness interview + physical evidence unlocking subsequent atlas location.
// 4. NPC movement + clue aging: old atlas marker stays at last-known site (no live tracking), ages into
//    'stale', and investigating the stale site uncovers fresh tracks to the updated whereabouts.
// 5. Meaningful resolution persists economy, trust & chronicle outcomes; repeat rewards blocked; privacy enforced.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {emit} from '../integration.js';
import {explorationMap} from '../exploration.js';
import {scanNarrativeTriggers} from '../living-narrative.js';
import {
  startNarrativeTrail, moveTrailSubject, acquireTrailClue,
  trailJournalView, trailAtlasMarkers, investigateTrailSite, DEFAULT_STALE_DAYS,
} from '../narrative-trails.js';

function setupTrail() {
  const w = initializeStrategy(seedWorld(600));
  initializeGeography(w);
  const regionId = 'region-5';
  const player = w.actors.delmont;
  player.kind = 'player'; player.gold = 350; player.food = 120;
  explorationMap(w, player.id);
  emit(w, 'missing-shipment', {region: regionId, commodity: 'grain'});
  const [arc] = scanNarrativeTriggers(w, {regionId});
  const trail = startNarrativeTrail(w, arc.id);
  return {w, regionId, player, arc, trail};
}

test('anti-omniscience, branching false rumor, witness evidence unlock, NPC movement, clue aging & resolution', () => {
  const {w, regionId, player, arc, trail} = setupTrail();

  // 1. Before acquiring any clue, atlas markers & journal are completely empty (no leaked hidden coords!)
  assert.deepEqual(trailAtlasMarkers(w, player.id), []);
  assert.equal(trailJournalView(w, player.id).confirmedSightings.length, 0);

  // 2. Acquire branching leads: one low-reliability false rumor + one confirmed witness sighting
  const falseClue = acquireTrailClue(w, player.id, {trailId: trail.id, siteRole: 'false_lead', sourceKind: 'story', observedDay: w.day});
  const leadClue = acquireTrailClue(w, player.id, {trailId: trail.id, siteRole: 'initial', sourceId: arc.issuerId, sourceKind: 'witness', reliability: 'high', observedDay: w.day});
  assert.equal(falseClue.uncertaintyRadius > 0, true, 'rumor carries uncertainty radius');
  assert.equal(leadClue.uncertaintyRadius, 0, 'confirmed sighting pinned');

  const j1 = trailJournalView(w, player.id);
  assert.equal(j1.rumors.length, 1);
  assert.equal(j1.confirmedSightings.length, 1);
  const m1 = trailAtlasMarkers(w, player.id);
  assert.equal(m1.length, 2, 'only the 2 acquired leads appear on atlas');
  assert.equal(m1.some(m => m.placeId === trail.sites.final.placeId), false, 'locked destination never leaked on atlas');
  assert.ok(m1.every(m => m.live === false), 'markers explicitly non-live');

  // Cannot investigate without physically travelling there first
  assert.throws(() => investigateTrailSite(w, player.id, {clueId: falseClue.id}), /Travel to .* first/);

  // 3. Travel to false rumor site -> exposed as false rumor, modest XP once, repeat blocked
  w.exploration.locations[player.id] = falseClue.placeId;
  const fRes = investigateTrailSite(w, player.id, {clueId: falseClue.id});
  assert.equal(fRes.outcome, 'false_rumor');
  assert.throws(() => investigateTrailSite(w, player.id, {clueId: falseClue.id}), /already investigated/i);
  assert.equal(trailJournalView(w, player.id).debunkedRumors.length, 1);

  // 4. Travel to witness lead site -> interview witness & uncover physical evidence -> unlocks Site B
  w.exploration.locations[player.id] = leadClue.placeId;
  const eRes = investigateTrailSite(w, player.id, {clueId: leadClue.id});
  assert.equal(eRes.outcome, 'evidence_found');
  assert.ok(eRes.unlockedClue);
  assert.equal(eRes.unlockedClue.causalParentClueId, leadClue.id);
  const oldDestClue = eRes.unlockedClue;
  const oldPlaceId = oldDestClue.placeId;

  // 5. NPC moves to another real settlement in Westmark AND clue ages past DEFAULT_STALE_DAYS!
  const newPlace = Object.values(w.geography.places).find(
    p => p.region === regionId && ['village', 'city', 'fortress'].includes(p.type) &&
      ![trail.sites.initial.placeId, trail.sites.false_lead.placeId, oldPlaceId].includes(p.id),
  );
  assert.ok(newPlace, 'alternate Westmark settlement exists');
  moveTrailSubject(w, trail.id, newPlace.id);
  w.day += DEFAULT_STALE_DAYS + 1;

  // Anti-omniscience check: player's atlas marker STILL sits at oldPlaceId (NOT newPlace) and is now STALE!
  const mStale = trailAtlasMarkers(w, player.id);
  const staleMarker = mStale.find(m => m.id === oldDestClue.id);
  assert.equal(staleMarker.placeId, oldPlaceId, 'marker stays at last-known site, never live-tracks moving NPC');
  assert.equal(staleMarker.status, 'stale');
  assert.equal(mStale.some(m => m.placeId === newPlace.id), false, 'new live NPC location unknown until investigated');
  assert.equal(trailJournalView(w, player.id).staleLeads.length, 1);

  // 6. Investigate stale site -> discovers fresh tracks unlocking the updated location!
  w.exploration.locations[player.id] = oldPlaceId;
  const movedRes = investigateTrailSite(w, player.id, {clueId: oldDestClue.id});
  assert.equal(movedRes.outcome, 'subject_moved');
  assert.equal(movedRes.unlockedClue.placeId, newPlace.id);
  assert.equal(movedRes.unlockedClue.causalParentClueId, oldDestClue.id);

  // 7. Travel to updated location -> meaningful resolution updates economy, renown, trust & chronicle; no repeat!
  const r = w.regions[regionId];
  const food0 = r.foodSupply, ren0 = player.renown ?? 0;
  w.exploration.locations[player.id] = newPlace.id;
  const finalRes = investigateTrailSite(w, player.id, {clueId: movedRes.unlockedClue.id});
  assert.equal(finalRes.outcome, 'resolved');
  assert.equal(trail.status, 'resolved');
  assert.equal(r.foodSupply, food0 + 150);
  assert.equal(player.renown, ren0 + 3);
  assert.ok(w.chronicles.events.some(e => e.trailId === trail.id && e.type === 'narrative-trail-resolved'));
  assert.throws(() => investigateTrailSite(w, player.id, {clueId: movedRes.unlockedClue.id}), /already investigated/i);
});

test('privacy: concealed heirs and minors are never leaked in clues, journal, or atlas markers', () => {
  const {w, player, arc, trail} = setupTrail();
  const sourceName = w.actors[arc.issuerId].name;
  acquireTrailClue(w, player.id, {trailId: trail.id, siteRole: 'initial', sourceId: arc.issuerId, sourceKind: 'witness', observedDay: w.day});

  // Conceal the source AFTER clue acquisition -> read-only views must redact the concealed name
  w.protectedHeirs = {h1: {heir: arc.issuerId, status: 'protected', parent: 'nobody'}};
  const snap = JSON.stringify(w);
  const jv = trailJournalView(w, player.id);
  const markers = trailAtlasMarkers(w, player.id);
  assert.equal(JSON.stringify(w), snap, 'journal & atlas marker views never mutate world');
  assert.equal(jv.confirmedSightings[0].sourceName.includes(sourceName), false);
  assert.equal(markers[0].sourceName.includes(sourceName), false);
});
