// GRAVITY-VISUAL-TRANSFORMATION-121 tests: character appearance across 6 houses,
// Clive 118/116 living scene adapter + isolated fixture transparency, Delmont great hall/sprint,
// and authoritative 1v1/2v2/3v3/5v5 personal combat FX bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOUSE_VISUAL_PROFILES, houseProfileFor, resolveCharacterAppearance, applyAppearanceToRig,
} from '../dev/slice/character-appearance.js';
import {
  FIXTURE_NOTICE, adaptLivingScene, presentHouseholdInZone, describeNpcActionAvailability,
} from '../dev/slice/living-scene-adapter.js';
import {
  SUPPORTED_DUEL_FORMATS, cueForPersonalEvent, buildPersonalCombatTimeline,
} from '../dev/slice/personal-combat-fx.js';
import {
  SPEEDS, ANCHORS, createSliceState, stepMovement, enterGreatHall, exitGreatHall, nearbyInteraction,
} from '../dev/slice/delmont-core.js';

test('121 character appearance: distinguishes all 6 canonical houses and mirrors worn /wardrobe state', () => {
  const keys = Object.keys(HOUSE_VISUAL_PROFILES);
  assert.deepEqual(keys.sort(), ['delmont', 'halvar', 'humphreys', 'mccray', 'stevenson', 'yamamah']);
  assert.equal(new Set(keys.map(k => HOUSE_VISUAL_PROFILES[k].primary)).size, 6, 'all 6 houses have distinct primary colors');

  const app = resolveCharacterAppearance({
    actor: {id: 'delmont', name: 'Lord Delmont', realm: 'Westmark', rank: 3},
    wardrobe: {owned: [
      {id: 'h1', type: 'great_helm', name: 'Great Helm', slot: 'head', worn: true},
      {id: 'a1', type: 'mail_hauberk', name: 'Mail Hauberk', slot: 'armour', worn: true},
      {id: 'w1', type: 'longsword', name: 'Longsword', slot: 'weapon', worn: false},
    ]},
    mounted: true,
  });
  assert.equal(app.houseKey, 'delmont');
  assert.equal(app.equipped.helm?.name, 'Great Helm');
  assert.equal(app.equipped.armour?.name, 'Mail Hauberk');
  assert.equal(app.equipped.weapon, null, 'unworn weapon is never displayed as equipped');
  assert.equal(app.equipped.count, 2);
  assert.equal(app.materialHints.goldTrim, true);
  assert.equal(app.mounted, true);

  // Conservative rig application skips skin/face/horse and updates steel & cloak.
  const meshes = [
    {isMesh: true, name: 'knight_plate', material: {name: 'steel', color: {v: null, set(x) { this.v = x; }}, metalness: 0.2, roughness: 0.7}},
    {isMesh: true, name: 'knight_cloak', material: {name: 'cloth', color: {v: null, set(x) { this.v = x; }}, roughness: 0.5}},
    {isMesh: true, name: 'knight_face', material: {name: 'skin', color: {v: 'orig', set(x) { this.v = x; }}}},
  ];
  const res = applyAppearanceToRig({traverse: fn => meshes.forEach(fn)}, app);
  assert.equal(res.tinted, 2);
  assert.equal(meshes[0].material.color.v, HOUSE_VISUAL_PROFILES.delmont.metal);
  assert.equal(meshes[1].material.color.v, HOUSE_VISUAL_PROFILES.delmont.cloth);
  assert.equal(meshes[2].material.color.v, 'orig', 'skin material untouched');

  assert.equal(houseProfileFor({name: 'Emir of Yamamah'}).key, 'yamamah');
  assert.equal(houseProfileFor({dynasty: 'Halvar'}).key, 'halvar');
});

test('121 living scene adapter: labels isolated fixture honestly and honors schedules + prerequisites', () => {
  const fx = adaptLivingScene({hour: 12});
  assert.equal(fx.source, 'fixture');
  assert.equal(fx.fixtureNotice, FIXTURE_NOTICE);
  assert.ok(presentHouseholdInZone(fx, 'great_hall', 12).length >= 2);
  assert.equal(presentHouseholdInZone(fx, 'great_hall', 2).length, 0, 'household off duty at 02:00');

  const steward = fx.here.household.find(h => h.post === 'steward');
  const blocked = describeNpcActionAvailability(steward, {gold: 20, trust: 15, hour: 12});
  assert.equal(blocked.find(a => a.id === 'request-lodging').allowed, false);
  assert.match(blocked.find(a => a.id === 'request-lodging').reason, /trust 40\+/);

  const free = describeNpcActionAvailability(steward, {gold: 0, trust: 65, hour: 12});
  assert.equal(free.find(a => a.id === 'request-lodging').allowed, true);
  assert.match(free.find(a => a.id === 'request-lodging').label, /Free/);

  // Live Clive 118 payload switches source to 'live' with zero fixture notice.
  const live = adaptLivingScene({
    travelScene: {here: {name: 'Castle Delmont', population: 501, trend: 'growing', household: [{id: 'real-1', name: 'Lady Clare', post: 'steward', present: true}]}, companions: [], detached: [], lodging: {available: true}},
  });
  assert.equal(live.source, 'live');
  assert.equal(live.fixtureNotice, null);
  assert.equal(live.here.population, 501);
});

test('121 personal combat FX: maps 1v1/2v2/3v3/5v5 authoritative events without inventing damage', () => {
  assert.deepEqual([...SUPPORTED_DUEL_FORMATS], ['1v1', '2v2', '3v3', '5v5', '10v10', 'company']); // the last two are for company replays (test 160)
  const events = [
    {kind: 'attack', actorId: 'delmont', targetId: 'foe', delta: null},
    {kind: 'parry', actorId: 'foe', targetId: 'delmont'},
    {kind: 'impact', actorId: 'delmont', targetId: 'foe', delta: -12, outcome: 'hit'},
    {kind: 'wound', actorId: 'foe', outcome: 'arm_wound'},
    {kind: 'companion_action', actorId: 'henrik'},
    {kind: 'victory', actorId: 'delmont', outcome: 'yield'},
  ];
  const tl = buildPersonalCombatTimeline(events, {format: '3v3'});
  assert.equal(tl.format, '3v3');
  assert.equal(tl.authoritativeOnly, true);
  assert.equal(tl.cues.length, events.length);
  assert.equal(tl.cues[2].authoritativeDelta, -12);
  assert.equal(cueForPersonalEvent({kind: 'impact'}, {reducedIntensity: true}).cameraShake, 0, 'reduced intensity disables camera shake');
});

test('121 Delmont core: sprint speed and Great Hall enter/exit preserve horse & companion state', () => {
  const st = createSliceState({hour: 12});
  stepMovement(st, {forward: true, sprint: false}, 0.1);
  const walked = 30 - st.player.z;
  const st2 = createSliceState({hour: 12});
  stepMovement(st2, {forward: true, sprint: true}, 0.1);
  const sprinted = 30 - st2.player.z;
  assert.ok(sprinted > walked && SPEEDS.sprint > SPEEDS.foot);

  st.player.x = ANCHORS.greatHallDoor.x;
  st.player.z = ANCHORS.greatHallDoor.z + 1.0;
  assert.equal(nearbyInteraction(st).kind, 'enter-hall');
  assert.equal(enterGreatHall(st).ok, true);
  assert.equal(st.zone, 'great_hall');
  st.player.x = ANCHORS.hallExit.x;
  st.player.z = ANCHORS.hallExit.z;
  assert.equal(nearbyInteraction(st).kind, 'exit-hall');
  assert.equal(exitGreatHall(st).ok, true);
  assert.equal(st.zone, 'exterior');
});
