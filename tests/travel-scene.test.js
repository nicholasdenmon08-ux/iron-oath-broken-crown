// Immersive travel view adapter (lane #25): /travel/scene is built from the atlas's own interpolation, describes only
// the caller's own journey, and its `nearby` is a proximity subset of the atlas payload with minors, provisional ages,
// minor/unknown accounts, concealed heirs, Rowan and other players' journeys never included.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, hashString} from '../atlas-live.js';
import {planRoute, seatOf, storedRoute} from '../travel-network.js';
import {DAY_MS} from '../world-clock.js';
import {travelScene, nearbySubset, SCENE_RADIUS, WALK_SPEED, STAGE_MIN, STAGE_MAX, STAGE_DEFAULT} from '../travel-scene.js';
import {startServer} from './support/isolated-server.mjs';

function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const here = viewer.regionId;
  const town = Object.values(w.geography.places).filter(p => p.region === here && p.type === 'village').map(p => ({p, plan: planRoute(w, seatOf(w, here), p.id, {mode: 'foot', party: 1})})).find(x => x.plan?.days >= 2 && x.plan.edges?.length);
  assert.ok(town, 'a village at least two days away inside the kingdom');
  const journey = () => ({destination: town.p.id, origin: here, departed: w.day, due: w.day + town.plan.days, route: storedRoute(town.plan)});
  w.exploration = {journeys: {}, locations: {}, encounters: {}};
  const used = new Set(['mccray', 'rowan']);
  const adult = () => { const a = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === here && !a.accountId && !used.has(a.id) && !/inhabitant \d+$/i.test(a.name)); used.add(a.id); return a; };
  const travel = a => { w.exploration.journeys[a.id] = journey(); return a; };
  return {w, viewer, here, town, journey, adult, travel};
}
const tid = a => 'traveller-' + hashString(a.id).toString(36);
const own = (live, viewer) => live.items.find(i => i.own && i.id === tid(viewer));
// Every key and value of `sub` appears in `sup` (the scene never adds a field the atlas lacks).
// `figure` (lane #27b) is the one scene-only field: a body-shape presentation hint for an entry that stands for one actor.
const subsetOf = (sub, sup, what) => { assert.ok(sup, what + ': absent from the atlas payload'); for (const [k, v] of Object.entries(sub)) { if (k === 'figure') { assert.ok(['feminine', 'masculine'].includes(v), what + '.figure'); continue; } assert.ok(k in sup, `${what}: field ${k} is not in the atlas`); assert.deepEqual(v, sup[k], `${what}.${k}`); } };

test('parity: scene progress equals the atlas progress at the same now (within 0.5%), and both follow the clock', () => {
  const {w, viewer, travel} = world(); travel(viewer);
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  for (const f of [0, .1, .37, .5, .93]) {
    const now = next - DAY_MS + f * DAY_MS;
    const scene = travelScene(w, viewer.id, {now, clockRunning: true}), atlas = own(liveActivity(w, viewer.id, {now, clockRunning: true}), viewer);
    assert.equal(scene.travelling, true);
    assert.ok(Math.abs(scene.journey.progress - atlas.progress) <= .005, `f=${f}: ${scene.journey.progress} vs ${atlas.progress}`);
    const span = w.exploration.journeys[viewer.id].due - w.exploration.journeys[viewer.id].departed;
    assert.ok(Math.abs(scene.journey.progress - f / span) <= .005, 'f=' + f + ': the true interpolated progress');
    assert.deepEqual([scene.journey.x, scene.journey.y, scene.journey.heading], [atlas.x, atlas.y, atlas.heading]);
    assert.deepEqual(scene.journey.motion, atlas.motion);
  }
  const s = travelScene(w, viewer.id, {now: next - DAY_MS / 2, clockRunning: true});
  assert.ok(['night', 'dawn', 'morning', 'midday', 'afternoon', 'evening'].includes(s.light.phase)); assert.equal(s.light.hour, 12);
  assert.equal(s.ground.cols, 2 * SCENE_RADIUS + 1); assert.equal(s.ground.elevation.length, s.ground.cols * s.ground.rows);
  assert.ok(s.ground.elevation.every(Number.isFinite) && s.ground.relief.every(Number.isFinite));
  assert.ok(typeof s.ground.terrain === 'string');
  assert.ok(s.journey.road.length >= 2, 'the road under the party');
  assert.ok(s.journey.road.some(p => Math.hypot(p[0] - s.journey.x, p[1] - s.journey.y) < SCENE_RADIUS), 'the road passes the party');
  assert.ok(typeof s.journey.roadClass === 'string', 'road class from the network edge: ' + s.journey.roadClass);
  assert.ok('condition' in s.weather && 'season' in s.weather);
  const before = JSON.stringify(w); travelScene(w, viewer.id, {now: next, clockRunning: true}); assert.equal(JSON.stringify(w), before, 'read-only');
});

test('clock stopped: the party stays where today puts it, whatever the time', () => {
  const {w, viewer, travel} = world(); travel(viewer); w.day += 1; // one day into the journey
  const a = travelScene(w, viewer.id, {now: 5e11, clockRunning: false}), b = travelScene(w, viewer.id, {now: 5e11 + 7 * DAY_MS / 3, clockRunning: false});
  const j = w.exploration.journeys[viewer.id];
  assert.equal(a.journey.progress, Math.round(1 / (j.due - j.departed) * 1e4) / 1e4);
  assert.deepEqual([a.journey.progress, a.journey.x, a.journey.y], [b.journey.progress, b.journey.x, b.journey.y]);
  assert.equal(a.journey.motion, undefined); assert.equal(a.clock.running, false);
  w.clock = {nextTickAt: 1e12};
  assert.equal(travelScene(w, viewer.id, {now: 1e12 - 100, clockRunning: false}).journey.progress, a.journey.progress, 'a stopped clock never interpolates');
});

test('not travelling: a clean empty response that reveals nothing', () => {
  const {w, viewer, adult, travel} = world(); travel(adult());
  const s = travelScene(w, viewer.id, {now: 1e12});
  assert.equal(s.travelling, false); assert.equal(s.journey, null); assert.deepEqual(s.nearby, {items: [], people: []});
  assert.equal(s.ground, undefined); assert.equal(s.weather, undefined);
  assert.throws(() => travelScene(w, 'nobody-here', {now: 1e12}), /unknown viewer/);
});

test('nearby is a proximity subset of the atlas payload: no id or field the atlas lacks', () => {
  const {w, viewer, here, adult, travel} = world(); travel(viewer);
  const companions = [travel(adult()), travel(adult()), travel(adult())];
  const far = adult(), seat = w.geography.places[here] ?? {x: 0, y: 0};
  const other = Object.values(w.geography.places).filter(p => p.region === here && p.type === 'village').sort((a, b) => Math.hypot(b.x - seat.x, b.y - seat.y) - Math.hypot(a.x - seat.x, a.y - seat.y))[0];
  w.exploration.journeys[far.id] = {destination: other.id, origin: here, departed: w.day - 5, due: w.day + 1};
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  for (const now of [next - DAY_MS * .8, next - DAY_MS * .2]) {
    const opts = {now, clockRunning: true}, scene = travelScene(w, viewer.id, opts), atlas = liveActivity(w, viewer.id, opts);
    const byId = new Map(atlas.items.map(i => [i.id, i])), people = new Map(atlas.people.map(p => [p.id, p]));
    for (const c of companions) assert.ok(scene.nearby.items.some(i => i.id === tid(c) && i.traveller === c.name), 'a companion on the same road: ' + c.name);
    const farItem = byId.get(tid(far)); assert.ok(farItem, 'precondition: the far traveller is on the atlas');
    assert.ok(Math.hypot(farItem.x - scene.journey.x, farItem.y - scene.journey.y) > SCENE_RADIUS, 'precondition: and more than R away');
    assert.ok(!scene.nearby.items.some(i => i.id === tid(far)), 'beyond the radius');
    for (const i of scene.nearby.items) { subsetOf(i, byId.get(i.id), i.id); assert.ok(Math.hypot(i.x - scene.journey.x, i.y - scene.journey.y) <= SCENE_RADIUS); }
    for (const p of scene.nearby.people) subsetOf(p, people.get(p.id), p.id);
    assert.ok(!scene.nearby.items.some(i => i.own), 'the viewer is the journey, not a neighbour');
    assert.ok(!JSON.stringify(scene.nearby).includes('actorId'), 'internal actor ids stay on the server');
  }
});

test('minors, provisional ages, minor or unknown accounts, concealed heirs, Rowan and other players never appear', () => {
  const {w, viewer, adult, travel} = world(); travel(viewer);
  const ok = travel(adult()), child = travel(adult()), provisional = travel(adult()), minorAcct = travel(adult()), unknownAcct = travel(adult()), heir = travel(adult()), player = travel(adult());
  child.age = 12; provisional.provisionalAge = true;
  w.accounts ??= {};
  minorAcct.accountId = 'acct-m'; w.accounts['acct-m'] = {ageBand: 'minor'};
  unknownAcct.accountId = 'acct-u'; w.accounts['acct-u'] = {ageBand: 'unknown'};
  w.protectedHeirs = {h: {heir: heir.id, parent: 'someone-else', status: 'protected'}};
  player.kind = 'player'; player.accountId = 'acct-p'; w.accounts['acct-p'] = {ageBand: 'adult'};
  if (w.actors.rowan) w.exploration.journeys.rowan = w.exploration.journeys[ok.id];
  const scene = travelScene(w, viewer.id, {now: 1e12});
  const text = JSON.stringify(scene.nearby);
  assert.ok(scene.nearby.items.some(i => i.id === tid(ok)), 'baseline: an adult NPC on the road is seen');
  for (const [what, a] of Object.entries({child, provisional, minorAcct, unknownAcct, heir, player, ...(w.actors.rowan ? {rowan: w.actors.rowan} : {})})) {
    assert.ok(!text.includes(tid(a)) && !text.includes(JSON.stringify(a.name)) && !text.includes(a.id), what + ' never appears');
  }
  // Fails closed even if the atlas regressed: a payload naming a minor, or an entry that resolves to nobody, is dropped.
  const at = scene.journey, fake = {items: [
    {id: tid(child), kind: 'traveller', own: false, relation: 'observed', traveller: child.name, x: at.x, y: at.y, position: at.position, progress: 0, heading: 0},
    {id: tid(heir), kind: 'traveller', own: false, relation: 'observed', traveller: heir.name, x: at.x, y: at.y, position: at.position, progress: 0, heading: 0},
    {id: 'traveller-zzzzzz', kind: 'traveller', own: false, relation: 'observed', traveller: 'Ghost', x: at.x, y: at.y, position: at.position, progress: 0, heading: 0},
    {id: 'army-' + hashString(provisional.id).toString(36), kind: 'army', own: false, relation: 'observed', commander: provisional.name, x: at.x, y: at.y, position: at.position}],
    people: [{id: 'person-' + hashString(minorAcct.id).toString(36), own: false, name: minorAcct.name, x: at.x, y: at.y, position: at.position}]};
  assert.deepEqual(nearbySubset(w, viewer.id, fake, at), {items: [], people: []});
});

test('HTTP /travel/scene: signed-in only, your own journey only', {timeout: 180000}, async () => {
  const srv = await startServer({RUN_CLOCK: 'no'});
  try {
    assert.notEqual((await srv.call('/travel/scene')).status, 200, 'refused without a session');
    const t = await srv.join('Scene Tester', 'region-1'), u = await srv.join('Other Tester', 'region-1');
    const me = (await srv.call('/state', {token: t})).data.actor.id, them = (await srv.call('/state', {token: u})).data.actor.id;
    const idle = await srv.call('/travel/scene', {token: t});
    assert.equal(idle.status, 200); assert.equal(idle.data.travelling, false); assert.equal(idle.data.journey, null);
    const ex = (await srv.call('/exploration', {token: u})).data;
    const dest = ex.places.find(p => p.type === 'village' && p.id !== ex.town) ?? ex.places.find(p => p.id !== ex.town && p.type !== 'tavern');
    const go = await srv.call('/personal-travel', {token: u, body: {destination: dest.id}});
    assert.equal(go.status, 200, JSON.stringify(go.data));
    for (const k of ['actor', 'actorId', 'id', 'viewer', 'journey', 'account']) {
      const r = await srv.call('/travel/scene?' + k + '=' + encodeURIComponent(them), {token: t});
      assert.equal(r.status, 403, k); assert.ok(!JSON.stringify(r.data).includes(them));
    }
    assert.equal((await srv.call('/travel/scene?actor=' + encodeURIComponent(me), {token: t})).status, 200, 'naming yourself is fine');
    const mine = await srv.call('/travel/scene', {token: u});
    assert.equal(mine.status, 200);
    assert.equal(mine.data.travelling, true, 'the traveller sees their own scene'); assert.ok(Number.isFinite(mine.data.journey.progress));
    const other = (await srv.call('/travel/scene', {token: t})).data;
    assert.equal(other.travelling, false, 'another player\u2019s journey is never your scene');
    assert.ok(!JSON.stringify(other).includes(them) && !JSON.stringify(other).includes('Other Tester'));
  } finally { await srv.stop(); }
});

test('presentation pace: a natural walk on screen, decoupled from the clock rate; progress and arrival stay the server\u2019s', () => {
  const {w, viewer, travel} = world(); travel(viewer);
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  const j = w.exploration.journeys[viewer.id], span = j.due - j.departed;
  const a = travelScene(w, viewer.id, {now: next - DAY_MS * .7, clockRunning: true}), b = travelScene(w, viewer.id, {now: next - DAY_MS * .2, clockRunning: true});
  const p = a.presentation, atlas = own(liveActivity(w, viewer.id, {now: next - DAY_MS * .7, clockRunning: true}), viewer);
  assert.equal(p.moving, true); assert.equal(p.gait, 'walk'); assert.equal(p.walkSpeed, WALK_SPEED.traveller);
  assert.ok(p.stageMetresPerUnit >= STAGE_MIN && p.stageMetresPerUnit <= STAGE_MAX);
  const onScreen = p.trueUnitsPerHour / 3600 * p.stageMetresPerUnit;
  if (p.stageMetresPerUnit > STAGE_MIN && p.stageMetresPerUnit < STAGE_MAX) { assert.ok(Math.abs(onScreen - p.walkSpeed) < .01, 'on-screen pace is a natural walk: ' + onScreen); assert.ok(Math.abs(p.animationRate - 1) < .01); }
  else assert.ok(Math.abs(p.animationRate - onScreen / p.walkSpeed) < .01, 'clamped: the gait cycle scales with ground speed');
  assert.equal(a.journey.progress, atlas.progress, 'the presentation never changes progress');
  assert.ok(b.journey.progress > a.journey.progress, 'the true position still advances with the clock');
  assert.equal(p.arrivesAt, next + (j.due - w.day - 1) * DAY_MS, 'arrival is the world day the journey is due: no artificial waiting');
  assert.equal(b.presentation.arrivesAt, p.arrivesAt, 'and does not move while you watch');
  assert.ok(Math.abs(a.journey.progress - .3 / span) < .005);
  const stopped = travelScene(w, viewer.id, {now: next - DAY_MS * .7, clockRunning: false}).presentation;
  assert.deepEqual([stopped.moving, stopped.gait, stopped.stageMetresPerUnit, stopped.arrivesAt, stopped.animationRate], [false, 'idle', STAGE_DEFAULT, null, 0], 'a stopped clock: the party rests, no invented motion');
});

test('mounted (lane #27 slice): journey.mode is the stored route mode, and a rider is staged faster than a walker on the same road; progress is the server\u2019s', () => {
  const {w, viewer, travel, town} = world(); travel(viewer);
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next}; const now = next - DAY_MS * .7;
  const foot = travelScene(w, viewer.id, {now, clockRunning: true});
  assert.equal(foot.journey.mode, 'foot'); assert.equal(foot.presentation.gait, 'walk'); assert.equal(foot.presentation.walkSpeed, WALK_SPEED.traveller);
  const j = w.exploration.journeys[viewer.id]; j.route = {...j.route, mode: 'mounted'};
  const ride = travelScene(w, viewer.id, {now, clockRunning: true});
  assert.equal(ride.journey.mode, 'mounted'); assert.equal(ride.presentation.gait, 'ride'); assert.equal(ride.presentation.walkSpeed, WALK_SPEED.mounted);
  assert.ok(WALK_SPEED.mounted > WALK_SPEED.traveller, 'mounted is faster on screen');
  assert.equal(ride.journey.progress, foot.journey.progress, 'the stage pace never changes progress');
  const pace = s => s.presentation.trueUnitsPerHour / 3600 * s.presentation.stageMetresPerUnit;
  assert.ok(pace(ride) > pace(foot), `rider ${pace(ride)} m/s vs walker ${pace(foot)} m/s`);
  j.route = {...j.route, mode: 'army'}; assert.equal(travelScene(w, viewer.id, {now, clockRunning: true}).journey.mode, null, 'only foot or mounted are named');
  void town;
});
