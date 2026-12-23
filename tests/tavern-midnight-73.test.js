// TAVERN-MIDNIGHT-73 verification suite:
// 1. Authoritative late-night window (21:00–22:59) inside open tavern hours (06:00–23:00),
//    with named innkeeper/substitute guaranteed on duty and occasional (NOT always-crowded) patrons.
// 2. Stories draw from real non-concealed world chronicles OR clearly attributed kingdom rumors,
//    varying by kingdom, reputation & relationships, with ZERO leakage of concealed heirs or minors.
// 3. Actionable unlocks (midnight story, exploration mission, intrigue mission with reputation gate,
//    mercenary recruitment) reuse engine.js missions & transferGold conservation with persistent outcomes.
// 4. Strict anti-farming: no endless repeat rewards (per-offer & daily dedup), closed hours refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel} from '../exploration.js';
import {settlementView, tavernMidnightAction} from '../settlement-view.js';
import {LATE_NIGHT_HOURS, isLateNightTavern} from '../npc-schedule.js';
import {buildMidnightStory, STORY_DRINK_COST, MERCENARY_HIRE_COST, MERCENARY_HIRE_TROOPS} from '../tavern-midnight.js';
import {decide} from '../engine.js';

function setupCity(regionFilter = null) {
  const w = initializeStrategy(seedWorld(600));
  initializeGeography(w);
  const cities = Object.values(w.geography.places).filter(p => p.type === 'city' && (!regionFilter || p.region === regionFilter));
  const place = cities.sort((a, b) =>
    Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === b.region).length -
    Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.regionId === a.region).length)[0];
  const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.kind === 'npc' && a.regionId === place.region);
  me.kind = 'player'; me.gold = 250; me.food = 60; me.rank = 2; me.renown = 15;
  explorationMap(w, me.id);
  w.exploration.locations[me.id] = place.id;
  for (const a of Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.age >= 18 && x.age < 55 && x.id !== me.id && x.regionId === place.region && !w.travel?.[x.id]).slice(0, 8)) {
    w.exploration.locations[a.id] = place.id;
  }
  w.regions[place.region].treasury = Math.max(w.regions[place.region].treasury ?? 0, 500);
  return {w, me, place, tavernId: place.id + '-tavern'};
}

function findActiveNight(w, me, place, archetypeWanted = null, startDay = 1) {
  for (let d = startDay; d <= startDay + 50; d++) {
    w.day = d;
    const v = settlementView(w, me.id, place.id, {hour: 22});
    const patrons = v.tavern?.lateNight?.patrons ?? [];
    if (!archetypeWanted && patrons.length > 0) return {day: d, view: v, patron: patrons[0]};
    const hit = patrons.find(p => p.archetype === archetypeWanted);
    if (hit) return {day: d, view: v, patron: hit};
  }
  return null;
}

test('late-night window (21:00–22:59): occasional patrons without forcing every night crowded; keeper on duty', () => {
  assert.equal(isLateNightTavern(20), false);
  assert.equal(isLateNightTavern(21), true);
  assert.equal(isLateNightTavern(22), true);
  assert.equal(isLateNightTavern(23), false);
  assert.equal(LATE_NIGHT_HOURS.start, 21);

  const {w, me, place} = setupCity();
  // Daytime (hour 12) has lateNight.active === false
  const noon = settlementView(w, me.id, place.id, {hour: 12});
  assert.equal(noon.tavern.open, true);
  assert.equal(noon.tavern.lateNight.active, false);

  // Across 30 days at hour 22: mix of quiet nights and active nights (1-2 patrons), keeper ALWAYS on duty
  let quietNights = 0, activeNights = 0;
  for (let d = 1; d <= 30; d++) {
    w.day = d;
    const v = settlementView(w, me.id, place.id, {hour: 22});
    assert.equal(v.tavern.open, true);
    assert.ok(v.tavern.keeper?.id && v.tavern.keeper.onDuty, `day ${d}: innkeeper on duty at 22:00`);
    assert.equal(v.tavern.lateNight.active, true);
    assert.ok(v.tavern.lateNight.patrons.length <= 2, 'never forced crowded (max 2 special patrons)');
    assert.ok(!v.tavern.lateNight.patrons.some(p => p.id === v.tavern.keeper.id), 'keeper is not duplicated as patron');
    if (v.tavern.lateNight.quiet) quietNights++;
    else activeNights++;
  }
  assert.ok(quietNights > 0, `some quiet nights expected (got ${quietNights})`);
  assert.ok(activeNights > 0, `some active late nights expected (got ${activeNights})`);
});

test('stories draw on real world chronicles or clearly attributed kingdom rumors, never leaking concealed heirs or minors', () => {
  const {w, me, place} = setupCity();
  const found = findActiveNight(w, me, place);
  assert.ok(found, 'active late night found');

  // 1. Default attributed rumor varies by kingdom
  const rumorStory = buildMidnightStory(w, me.id, place, found.patron);
  assert.equal(rumorStory.attribution, 'rumor');
  assert.match(rumorStory.sourceLabel, /Attributed Rumor/);

  // Compare two distinct kingdoms for rumor variation
  const otherRegion = Object.values(w.geography.places).find(p => p.type === 'city' && p.region !== place.region);
  const otherStory = buildMidnightStory(w, me.id, otherRegion, found.patron);
  assert.notEqual(otherStory.text, rumorStory.text, 'rumor motif varies across kingdoms');

  // 2. Concealed heir and minor chronicle events are NEVER disclosed
  const adultVictim = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === place.region && a.id !== me.id && a.id !== found.patron.id);
  const concealedId = adultVictim.id;
  const minorActor = Object.values(w.actors).find(a => a.alive && a.age < 18 && a.regionId === place.region) ?? (() => {
    const x = Object.values(w.actors).find(a => a.alive && a.regionId === place.region && a.id !== me.id && a.id !== concealedId && a.id !== found.patron.id);
    x.age = 14; return x;
  })();
  w.protectedHeirs = {h1: {heir: concealedId, status: 'protected', parent: 'nobody'}};
  w.chronicles = {events: [
    {id: 1, day: w.day, type: 'death', actor: concealedId, name: adultVictim.name, related: []},
    {id: 2, day: w.day, type: 'death', actor: minorActor.id, name: minorActor.name, related: []},
  ], known: {}, serial: 2};
  const safeStory = buildMidnightStory(w, me.id, place, found.patron);
  assert.equal(safeStory.attribution, 'rumor', 'concealed heir and minor chronicles must be skipped');
  assert.equal(safeStory.text.includes(adultVictim.name), false, 'concealed heir name never leaked');
  assert.equal(safeStory.text.includes(minorActor.name), false, 'minor name never leaked');

  // 3. Public adult chronicle event IS cited with World Chronicle attribution
  const pubAdult = Object.values(w.actors).find(a => a.alive && a.age >= 30 && a.regionId === place.region && ![me.id, concealedId, minorActor.id, found.patron.id].includes(a.id));
  w.chronicles.events.push({id: 3, day: w.day - 1, type: 'death', actor: pubAdult.id, name: pubAdult.name, related: []});
  const chronStory = buildMidnightStory(w, me.id, place, found.patron);
  assert.equal(chronStory.attribution, 'chronicle');
  assert.match(chronStory.sourceLabel, /World Chronicle/);
});

test('actionable midnight story, mission unlock (engine.js), mercenary recruit, conservation & anti-farming', () => {
  const {w, me, place, tavernId} = setupCity();
  personalTravel(w, me.id, tavernId);

  // Assign distinct callings so we can deterministically exercise mercenary, traveler, and contact
  const locals = Object.values(w.actors).filter(a => a.alive && a.kind === 'npc' && a.age >= 18 && a.id !== me.id && w.exploration.locations[a.id] === place.id);
  locals[0].professions = {soldier: {active: true, xp: 40}};
  locals[1].professions = {explorer: {active: true, xp: 40}};
  locals[2].professions = {diplomat: {active: true, xp: 40}};

  // 1. Midnight story reward + anti-farming (no repeat claim on same story/night)
  const anyNight = findActiveNight(w, me, place);
  assert.ok(anyNight);
  const gold0 = me.gold, treas0 = w.regions[place.region].treasury, exp0 = me.experience ?? 0;
  const stRes = tavernMidnightAction(w, me.id, {patronId: anyNight.patron.id, action: 'story'}, {hour: 22});
  assert.equal(stRes.ok, true);
  assert.equal(me.gold, gold0 - STORY_DRINK_COST);
  assert.equal(w.regions[place.region].treasury, treas0 + STORY_DRINK_COST, 'drink gold conserved into treasury');
  assert.equal(me.experience, exp0 + 2);
  assert.throws(() => tavernMidnightAction(w, me.id, {patronId: anyNight.patron.id, action: 'story'}, {hour: 22}), /already settled/i, 'no endless repeat story rewards');

  // Refused outside late-night hours (noon & closed 02:00)
  assert.throws(() => tavernMidnightAction(w, me.id, {patronId: anyNight.patron.id, action: 'story'}, {hour: 12}), /21:00 and 23:00/i);
  assert.throws(() => tavernMidnightAction(w, me.id, {patronId: anyNight.patron.id, action: 'story'}, {hour: 2}), /closed/i);

  // 2. Traveler exploration mission unlock -> real w.missions entry accepted via engine.js decide()
  const travNight = findActiveNight(w, me, place, 'traveler', anyNight.day + 1);
  assert.ok(travNight, 'found traveler late-night patron');
  const mRes = tavernMidnightAction(w, me.id, {patronId: travNight.patron.id, action: 'accept-mission'}, {hour: 21});
  assert.equal(mRes.ok, true);
  assert.ok(w.missions[mRes.missionId], 'real mission created in w.missions');
  assert.equal(w.missions[mRes.missionId].category, 'exploration');
  // Player can accept the unlocked mission through the standard engine.js decide() pipeline
  decide(w, {missionId: mRes.missionId, actorId: me.id, decision: 'accept', approach: w.missions[mRes.missionId].approaches[0], soldiers: 0, secret: 'midnight73-secret-0123456789abcdef'});
  assert.equal(w.missions[mRes.missionId].status, 'active');
  assert.throws(() => tavernMidnightAction(w, me.id, {patronId: travNight.patron.id, action: 'accept-mission'}, {hour: 21}), /already settled/i);

  // 3. Mercenary recruitment on a subsequent night -> real gold transfer & persistent troop increase
  const mercNight = findActiveNight(w, me, place, 'mercenary', travNight.day + 1);
  assert.ok(mercNight, 'found mercenary late-night patron');
  const troops0 = me.soldiers, meGold0 = me.gold, mercGold0 = w.actors[mercNight.patron.id].gold;
  const rRes = tavernMidnightAction(w, me.id, {patronId: mercNight.patron.id, action: 'recruit'}, {hour: 22});
  assert.equal(rRes.ok, true);
  assert.equal(me.soldiers, troops0 + MERCENARY_HIRE_TROOPS);
  assert.equal(me.gold, meGold0 - MERCENARY_HIRE_COST);
  assert.equal(w.actors[mercNight.patron.id].gold, mercGold0 + MERCENARY_HIRE_COST, 'hire gold conserved');

  // 4. Discreet contact intrigue gate on a subsequent night: low-rank/low-renown/low-trust actor is blocked until meeting prerequisite
  const conNight = findActiveNight(w, me, place, 'contact', mercNight.day + 1);
  assert.ok(conNight, 'found discreet contact patron');
  me.rank = 0; me.renown = 0; w.actors[conNight.patron.id].trust = {[me.id]: 40};
  assert.throws(() => tavernMidnightAction(w, me.id, {patronId: conNight.patron.id, action: 'accept-mission'}, {hour: 22}), /Requires rank 2, renown 10, or trust 55/i);
  me.renown = 20;
  const iRes = tavernMidnightAction(w, me.id, {patronId: conNight.patron.id, action: 'accept-mission'}, {hour: 22});
  assert.equal(iRes.ok, true);
  assert.equal(w.missions[iRes.missionId].category, 'espionage');

  // 5. Persistence roundtrip
  const reloaded = JSON.parse(JSON.stringify(w));
  assert.ok(reloaded.missions[mRes.missionId]);
  assert.ok(reloaded.missions[iRes.missionId]);
  assert.equal(reloaded.actors[me.id].soldiers, troops0 + MERCENARY_HIRE_TROOPS);
  assert.ok(Object.keys(reloaded.tavernMidnight.claimed).length >= 4);
});
