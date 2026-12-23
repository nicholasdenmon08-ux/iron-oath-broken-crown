// LIVING-LOCATIONS-74 verification suite:
// 1. Data-driven LOCATION_TEMPLATES covers every enterable location type (staffed venues, private homes,
//    and abandoned/wilderness sites) with zero bespoke per-room branching.
// 2. Staffed venues guarantee persistent NPC duty coverage during operating hours, automatic substitute
//    when primary is ill/away/dead, and explicit closed state + refusal outside operating hours.
// 3. Abandoned & wilderness sites may be empty (0 NPCs) and provide meaningful solo exploration/discovery
//    with persistent outcomes and anti-farming (no endless repeat rewards).
// 4. Location-specific missions (engine.js), recruitment, trade (transferGold conservation), intrigue
//    (reputation/trust prerequisites), and stories vary by kingdom/world events with ZERO concealed leaks.
// 5. Delmont playable vertical slice multi-location integration (tavern, stable, abandoned watch-ruin).
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap} from '../exploration.js';
import {settlementView, residenceOf} from '../settlement-view.js';
import {interiorView, locationEncounterAction} from '../settlement-interiors.js';
import {LOCATION_TEMPLATES, isLocationOpen, locationEncounterView} from '../location-encounters.js';
import {townBuildings} from '../npc-schedule.js';
import {decide} from '../engine.js';
import {createSliceState, nearbyInteraction, ANCHORS, SLICE_LOCATIONS} from '../dev/slice/delmont-core.js';

function setupTown() {
  const w = initializeStrategy(seedWorld(600));
  initializeGeography(w);
  const place = Object.values(w.geography.places)
    .filter(p => p.type === 'city')
    .sort((a, b) =>
      Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === b.region).length -
      Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === a.region).length)[0];
  const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.kind === 'npc' && a.regionId === place.region);
  me.kind = 'player'; me.gold = 300; me.food = 60; me.rank = 2; me.renown = 18;
  explorationMap(w, me.id);
  w.exploration.locations[me.id] = place.id;
  for (const a of Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.age < 55 && x.id !== me.id && x.regionId === place.region && !w.travel?.[x.id]).slice(0, 8)) {
    w.exploration.locations[a.id] = place.id;
  }
  w.regions[place.region].treasury = Math.max(w.regions[place.region].treasury ?? 0, 800);
  return {w, me, place};
}

test('data-driven LOCATION_TEMPLATES covers staffed venues, dwellings, and empty wilderness/abandoned sites', () => {
  const required = ['tavern', 'smithy', 'chapel', 'library', 'barracks', 'keep', 'hall', 'stable', 'house', 'abandoned', 'wilderness'];
  for (const k of required) assert.ok(LOCATION_TEMPLATES[k], `template exists for ${k}`);

  // Staffed venues have explicit hours; unstaffed/abandoned/wilderness are always accessible and may be empty
  for (const k of ['tavern', 'smithy', 'chapel', 'library', 'barracks', 'keep', 'hall', 'stable']) {
    assert.equal(LOCATION_TEMPLATES[k].staffed, true);
    assert.ok(LOCATION_TEMPLATES[k].hours?.open < LOCATION_TEMPLATES[k].hours?.close);
    assert.equal(isLocationOpen(k, 12), true);
    assert.equal(isLocationOpen(k, 2), false);
  }
  for (const k of ['abandoned', 'wilderness']) {
    assert.equal(LOCATION_TEMPLATES[k].staffed, false);
    assert.equal(LOCATION_TEMPLATES[k].mayBeEmpty, true);
    assert.equal(isLocationOpen(k, 2), true);
  }
});

test('staffed venues: duty coverage during open hours, automatic substitute when ill, explicit closed state at night', () => {
  const {w, me, place} = setupTown();
  const B = townBuildings(w, place);
  settlementView(w, me.id, place.id, {hour: 10});
  const snap = JSON.stringify(w);

  // Smithy open at 10:00 -> named duty keeper present, zero world mutation
  const openForge = interiorView(w, me.id, place.id, B.smithy.id, {hour: 10});
  assert.equal(openForge.encounter.schedule.open, true);
  assert.equal(openForge.encounter.schedule.hoursLabel, '07:00\u201319:00');
  assert.ok(openForge.encounter.duty.keeper?.id && openForge.encounter.duty.keeper.onDuty);
  assert.equal(JSON.stringify(w), snap, 'interiorView with encounter contract never mutates world');

  // Primary smith falls ill -> automatic duty substitute without fabricating NPCs
  const actorsBefore = Object.keys(w.actors).length;
  const primaryId = openForge.encounter.duty.keeper.id;
  w.actors[primaryId].health = 20;
  const subForge = interiorView(w, me.id, place.id, B.smithy.id, {hour: 10});
  assert.equal(subForge.encounter.schedule.open, true);
  assert.ok(subForge.encounter.duty.keeper.id !== primaryId);
  assert.equal(subForge.encounter.duty.keeper.substitute, true);
  assert.equal(Object.keys(w.actors).length, actorsBefore, 'zero fabricated NPCs');

  // Closed at 22:00 -> explicit closed state and action refused cleanly
  const closedForge = interiorView(w, me.id, place.id, B.smithy.id, {hour: 22});
  assert.equal(closedForge.encounter.schedule.open, false);
  assert.match(closedForge.encounter.schedule.closedReason, /07:00\u201319:00/);
  assert.throws(
    () => locationEncounterAction(w, me.id, {place: place.id, building: B.smithy.id, kind: 'smithy'}, {hour: 22}),
    /07:00\u201319:00/,
  );
});

test('empty abandoned & wilderness sites support meaningful solo exploration with anti-farming persistence', () => {
  const {w, me, place} = setupTown();
  // Explicitly pass 0 people -> abandoned site is still open & explorable at 02:00
  const emptyContract = locationEncounterView(w, me.id, place, {
    kind: 'abandoned', buildingId: 'delmont-watch-ruin', buildingName: 'Abandoned Watch-Ruin',
    people: [], occupants: [], hour: 2, residence: residenceOf,
  });
  assert.equal(emptyContract.schedule.open, true);
  assert.equal(emptyContract.duty.keeper, null);
  assert.equal(emptyContract.encounters.length, 1);
  assert.equal(emptyContract.encounters[0].kind, 'discovery');

  const exp0 = me.experience ?? 0, ren0 = me.renown ?? 0, food0 = me.food;
  const r = locationEncounterAction(w, me.id, {place: place.id, building: 'delmont-watch-ruin', kind: 'abandoned', name: 'Abandoned Watch-Ruin'}, {hour: 2});
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'discovery');
  assert.equal(me.experience, exp0 + 3);
  assert.equal(me.renown, ren0 + 1);
  assert.equal(me.food, food0 + 3);

  // Repeat farming blocked persistently
  assert.throws(
    () => locationEncounterAction(w, me.id, {place: place.id, building: 'delmont-watch-ruin', kind: 'abandoned'}, {hour: 2}),
    /already completed/i,
  );
});

test('location-specific trade, recruitment, mission & gated intrigue reuse existing systems with conservation & privacy', () => {
  const {w, me, place} = setupTown();
  const B = townBuildings(w, place);

  // 1. Smithy trade -> gold conserved to regional treasury, food increased, anti-farming enforced
  const g0 = me.gold, t0 = w.regions[place.region].treasury, f0 = me.food;
  const tr = locationEncounterAction(w, me.id, {place: place.id, building: B.smithy.id, kind: 'smithy'}, {hour: 10});
  assert.equal(tr.ok, true);
  assert.equal(tr.kind, 'trade');
  assert.equal(me.gold, g0 - tr.costGold);
  assert.equal(w.regions[place.region].treasury, t0 + tr.costGold);
  assert.equal(me.food, f0 + tr.foodAdded);
  assert.throws(() => locationEncounterAction(w, me.id, {place: place.id, building: B.smithy.id, kind: 'smithy'}, {hour: 10}), /already completed/i);

  // 2. Barracks recruitment -> real troop increase + gold conserved
  if (B.barracks) {
    const s0 = me.soldiers;
    const rec = locationEncounterAction(w, me.id, {place: place.id, building: B.barracks.id, kind: 'barracks'}, {hour: 12});
    assert.equal(rec.ok, true);
    assert.equal(me.soldiers, s0 + rec.troopsAdded);
  }

  // 3. Chapel mission -> issues real engine.js mission accepted via decide()
  const mis = locationEncounterAction(w, me.id, {place: place.id, building: B.chapel.id, kind: 'chapel'}, {hour: 11});
  assert.equal(mis.ok, true);
  assert.ok(w.missions[mis.missionId]);
  decide(w, {missionId: mis.missionId, actorId: me.id, decision: 'accept', approach: w.missions[mis.missionId].approaches[0], soldiers: 0, secret: 'living74-secret-0123456789abcdef'});
  assert.equal(w.missions[mis.missionId].status, 'active');

  // 4. Keep intrigue -> prerequisite enforced when low rank/renown/trust, succeeds once met
  const keepId = B.keep?.id ?? 'civic:keep';
  me.rank = 0; me.renown = 0;
  for (const a of Object.values(w.actors)) if (a.trust) a.trust[me.id] = 35;
  assert.throws(() => locationEncounterAction(w, me.id, {place: place.id, building: keepId, kind: 'keep'}, {hour: 15}), /Requires rank 1, renown 10, or trust 55/i);
  me.renown = 20;
  const intr = locationEncounterAction(w, me.id, {place: place.id, building: keepId, kind: 'keep'}, {hour: 15});
  assert.equal(intr.ok, true);
  assert.equal(w.missions[intr.missionId].category, 'espionage');

  // 5. Privacy: concealed heirs and minors are never chosen for duty or leaked in contract
  const target = interiorView(w, me.id, place.id, B.chapel.id, {hour: 11}).encounter.duty.keeper.id;
  w.protectedHeirs = {h1: {heir: target, status: 'protected', parent: 'nobody'}};
  const afterHide = interiorView(w, me.id, place.id, B.chapel.id, {hour: 11}).encounter;
  assert.notEqual(afterHide.duty.keeper?.id, target);
  assert.equal(JSON.stringify(afterHide).includes('"' + target + '"'), false);
});

test('Delmont vertical slice integrates data-driven multi-location sites (tavern, great_hall, smithy, stable, abandoned watch-ruin)', () => {
  assert.equal(SLICE_LOCATIONS.length, 5);
  assert.deepEqual(SLICE_LOCATIONS.map(l => l.kind), ['tavern', 'great_hall', 'smithy', 'stable', 'abandoned']);
  // At 22:00: stables closed (06:00–20:00), abandoned watch-ruin open for solo exploration
  const st = createSliceState({hour: 22});
  st.player.x = ANCHORS.stableDoor.x; st.player.z = ANCHORS.stableDoor.z;
  assert.equal(nearbyInteraction(st)?.kind, 'location-closed');
  assert.match(nearbyInteraction(st).label, /06:00\u201320:00/);

  st.player.x = ANCHORS.watchRuin.x; st.player.z = ANCHORS.watchRuin.z;
  const ruinNear = nearbyInteraction(st);
  assert.equal(ruinNear?.kind, 'inspect-location');
  assert.equal(ruinNear.location.kind, 'abandoned');
});
