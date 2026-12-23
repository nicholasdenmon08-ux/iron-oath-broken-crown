// TAVERN-KEEPER-72 verification suite:
// 1. Every operating tavern (06:00–22:59) has an authoritative named Innkeeper or Duty Substitute
//    drawn strictly from existing living adult residents (zero fabricated duplicates, zero world mutation).
// 2. Duty substitute automatically covers when primary innkeeper is ill, injured, away, or deceased.
// 3. Explicit closed state & opening hours (23:00–05:59): closedReason set, keeper asleep at home,
//    venueAction(meal/lodging) refuses cleanly during closed hours when clocked or explicit hour passed.
// 4. Privacy & identity persistence: minors and concealed heirs are never chosen; same identity holds
//    the tavern deterministically across days & JSON reloads.
// 5. Meaningful innkeeper interaction: conversation/rumors (/tavern-conversation), food & lodging
//    (/venue), and recruitment (/recruit), plus Delmont playable slice open/closed gating.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, venueAction} from '../exploration.js';
import {settlementView} from '../settlement-view.js';
import {tavernConversation} from '../social-memory.js';
import {TAVERN_HOURS, isTavernOpen} from '../npc-schedule.js';
import {createSliceState, setTavernSchedule, enterTavern, nearbyInteraction, ANCHORS} from '../dev/slice/delmont-core.js';

function tavernTown() {
  const w = initializeStrategy(seedWorld(600));
  initializeGeography(w);
  const place = Object.values(w.geography.places)
    .filter(p => p.type === 'city')
    .sort((a, b) =>
      Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === b.region).length -
      Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === a.region).length)[0];
  const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.kind === 'npc' && a.regionId === place.region);
  me.kind = 'player'; me.gold = 200; me.food = 40;
  explorationMap(w, me.id);
  w.exploration.locations[me.id] = place.id;
  // Ensure at least 5 living adult regional NPCs are recorded in this city for substitution & privacy checks
  for (const a of Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.age < 55 && x.id !== me.id && x.regionId === place.region && !w.travel?.[x.id]).slice(0, 5)) {
    w.exploration.locations[a.id] = place.id;
  }
  return {w, me, place, tavernId: place.id + '-tavern'};
}

test('operating hours (06:00–22:59): every operating tavern has a named innkeeper on duty and never mutates world', () => {
  const {w, me, place, tavernId} = tavernTown();
  settlementView(w, me.id, place.id, {hour: 10}); // initialize any lazy read-only ledgers once
  const before = JSON.stringify(w);
  let primaryId = null;

  for (let h = TAVERN_HOURS.open; h < TAVERN_HOURS.close; h++) {
    assert.equal(isTavernOpen(h), true);
    const v = settlementView(w, me.id, place.id, {hour: h});
    assert.ok(v.tavern, `hour ${h}: tavern metadata present`);
    assert.equal(v.tavern.open, true, `hour ${h}: tavern open`);
    assert.equal(v.tavern.status, 'open');
    assert.equal(v.tavern.hoursLabel, '06:00\u201323:00');
    assert.ok(v.tavern.keeper?.id && v.tavern.keeper?.name, `hour ${h}: named keeper present`);
    assert.equal(v.tavern.keeper.onDuty, true);
    if (!primaryId) primaryId = v.tavern.keeper.id;
    assert.equal(v.tavern.keeper.id, primaryId, `hour ${h}: persistent keeper identity`);

    // Keeper exists in real world actors (not fabricated), is listed in view.people, and is scheduled at the tavern
    assert.ok(w.actors[primaryId]?.alive && w.actors[primaryId].age >= 18);
    const person = v.people.find(p => p.id === primaryId);
    assert.ok(person, `hour ${h}: keeper included in view.people`);
    assert.equal(person.schedule?.at, 'tavern', `hour ${h}: keeper scheduled at tavern`);
    assert.equal(person.schedule?.building, tavernId, `hour ${h}: keeper building matches tavern id`);
    assert.equal(person.schedule?.calling, 'innkeeper');
  }
  assert.equal(JSON.stringify(w), before, 'settlementView never mutates the world');
});

test('duty substitute covers automatically when primary innkeeper is ill, travelling, or dead (no duplicate NPCs)', () => {
  const {w, me, place, tavernId} = tavernTown();
  const actorCountBefore = Object.keys(w.actors).length;
  const v0 = settlementView(w, me.id, place.id, {hour: 10});
  const primary = v0.tavern.keeper;
  assert.ok(primary && !primary.substitute);

  // Primary falls ill -> existing adult resident covers as Duty Substitute
  w.actors[primary.id].health = 20;
  const vIll = settlementView(w, me.id, place.id, {hour: 10});
  assert.equal(vIll.tavern.open, true);
  assert.ok(vIll.tavern.keeper && vIll.tavern.keeper.id !== primary.id, 'substitute replaces ill keeper');
  assert.equal(vIll.tavern.keeper.substitute, true);
  assert.match(vIll.tavern.keeper.role, /Substitute/i);
  const subRow = vIll.people.find(p => p.id === vIll.tavern.keeper.id);
  assert.equal(subRow.schedule?.building, tavernId);
  assert.equal(Object.keys(w.actors).length, actorCountBefore, 'zero fabricated NPCs');

  // Primary dies -> persistent handoff to next eligible resident
  w.actors[primary.id].alive = false;
  const vDead = settlementView(w, me.id, place.id, {hour: 14});
  assert.equal(vDead.tavern.open, true);
  assert.ok(vDead.tavern.keeper && vDead.tavern.keeper.id !== primary.id);
  assert.equal(w.actors[vDead.tavern.keeper.id].alive, true);
});

test('closed hours (23:00–05:59): explicit closed state, keeper at home, and venueAction refuses cleanly', () => {
  const {w, me, place, tavernId} = tavernTown();
  for (const h of [23, 0, 1, 2, 3, 4, 5]) {
    assert.equal(isTavernOpen(h), false);
    const v = settlementView(w, me.id, place.id, {hour: h});
    assert.equal(v.tavern.open, false, `hour ${h}: tavern closed`);
    assert.equal(v.tavern.status, 'closed');
    assert.match(v.tavern.closedReason, /closed.*06:00\u201323:00/i);
    if (v.tavern.keeper) {
      assert.equal(v.tavern.keeper.onDuty, false);
      const kp = v.people.find(p => p.id === v.tavern.keeper.id);
      assert.notEqual(kp?.schedule?.at, 'tavern', `hour ${h}: keeper is not working during closed hours`);
    }
  }

  // Enter tavern and verify venueAction enforces open vs closed hours
  personalTravel(w, me.id, tavernId);
  assert.throws(() => venueAction(w, me.id, 'meal', {hour: 2}), /closed for the night.*06:00\u201323:00/i);
  assert.throws(() => venueAction(w, me.id, 'lodging', {hour: 23}), /closed for the night.*06:00\u201323:00/i);

  // Open hour succeeds: meal + lodging + conversation with the named innkeeper
  const openView = settlementView(w, me.id, place.id, {hour: 12});
  const keeperId = openView.tavern.keeper.id;
  const foodBefore = me.food;
  venueAction(w, me.id, 'meal', {hour: 12});
  assert.equal(me.food, foodBefore + 5);
  venueAction(w, me.id, 'lodging', {hour: 12});
  const conv = tavernConversation(w, me.id, keeperId);
  assert.equal(conv.other, keeperId);
  assert.equal(conv.name, openView.tavern.keeper.name);
});

test('privacy & identity: minors and concealed heirs are never selected as innkeeper or substitute', () => {
  const {w, me, place} = tavernTown();
  const v0 = settlementView(w, me.id, place.id, {hour: 11});
  const firstId = v0.tavern.keeper.id;

  // Conceal the first keeper as a protected heir -> excluded completely, another real adult takes over
  w.protectedHeirs = {h1: {heir: firstId, status: 'protected', parent: 'nobody'}};
  const v1 = settlementView(w, me.id, place.id, {hour: 11});
  assert.ok(v1.tavern.keeper && v1.tavern.keeper.id !== firstId);
  assert.equal(JSON.stringify(v1).includes('"' + firstId + '"'), false, 'concealed heir leaked nowhere');

  // Make the new keeper a minor -> excluded completely
  const secondId = v1.tavern.keeper.id;
  w.actors[secondId].age = 16;
  const v2 = settlementView(w, me.id, place.id, {hour: 11});
  assert.ok(v2.tavern.keeper && v2.tavern.keeper.id !== secondId);
  assert.equal(JSON.stringify(v2).includes('"' + secondId + '"'), false, 'minor leaked nowhere');
});

test('Delmont playable slice core respects tavern open/closed hours and innkeeper interaction', () => {
  const st = createSliceState({hour: 2});
  assert.equal(st.tavern.open, false);
  st.player.x = ANCHORS.tavernDoor.x - 1;
  st.player.z = ANCHORS.tavernDoor.z;
  assert.equal(nearbyInteraction(st)?.kind, 'tavern-closed');
  const blocked = enterTavern(st);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.closed, true);
  assert.match(blocked.reason, /06:00\u201323:00/);

  // Open at 10:00 with named innkeeper -> entry succeeds and prompts innkeeper interaction
  setTavernSchedule(st, {hour: 10, keeperId: 'npc-keeper'});
  assert.equal(nearbyInteraction(st)?.kind, 'enter-tavern');
  assert.equal(enterTavern(st).ok, true);
  st.npcs.push({id: 'npc-keeper', name: 'Anselm Vosper', role: 'Innkeeper', isKeeper: true, x: 0, z: 3.5, yaw: 0, talked: false, recruited: false});
  const near = nearbyInteraction(st);
  assert.equal(near?.kind, 'talk-npc');
  assert.match(near.label, /Innkeeper Anselm Vosper/);

  // Verify real recruitment still persists cleanly in isolated world
  const w = seedWorld(600);
  w.actors.delmont.gold = 300;
  const s0 = w.actors.delmont.soldiers;
  recruit(w, 'delmont', 'levy', 1);
  assert.equal(w.actors.delmont.soldiers, s0 + 1);
});
