// Live alpha blockers (2026-12-20): a frozen world clock, a commander stuck marching, and taverns that could
// only be entered by waiting for a world day. Covers clock recovery, halting, camp, local exploration,
// rejoining and resuming the campaign, in the simulation and over HTTP across a restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile, readFile} from 'node:fs/promises';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedWorld} from '../world.js';
import {initializeStrategy, march} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, venueAction, cancelJourney} from '../exploration.js';
import {armyAction, armyMovementView, releaseFrozenMovement} from '../army-movement.js';
import {travelPreview} from '../travel-view.js';
import {clockAuthority, clockCheck, clockStatus, fileLease, DAY_MS} from '../world-clock.js';
import {startServer} from './support/isolated-server.mjs';

function commander() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-1');
  a.kind = 'player'; a.soldiers = 40; a.army = {levy: 40}; a.food = 500; a.gold = 300;
  explorationMap(w, a.id);
  const town = Object.values(w.geography.places).find(p => p.region === a.regionId && p.type === 'city');
  w.exploration.locations[a.id] = town.id;
  return {w, a, town, tavern: town.id + '-tavern'};
}
const snapshot = a => ({soldiers: a.soldiers, army: JSON.stringify(a.army), gold: a.gold});
const act = (w, id, action, extra = {}) => armyAction(w, id, {action, ...extra}, {travel: personalTravel, turnBack: cancelJourney});

test('clock authority: explicit, service id, claimed world, alpha domain or the world volume; never a bare secondary service', () => {
  const prod = {RAILWAY_ENVIRONMENT_NAME: 'production', RAILWAY_SERVICE_ID: 'svc-a'};
  assert.equal(clockAuthority({...prod, RAILWAY_PUBLIC_DOMAIN: 'other.up.railway.app'}).enabled, false, 'secondary service without the volume');
  const vol = clockAuthority({...prod, RAILWAY_VOLUME_MOUNT_PATH: '/data/'}, {worldPath: '/data/world.db'});
  assert.equal(vol.enabled, true); assert.match(vol.reason, /volume/);
  assert.equal(clockAuthority({...prod, RAILWAY_VOLUME_MOUNT_PATH: '/data'}, {worldPath: '/app/world-state.json'}).enabled, false, 'an ephemeral world never ticks');
  assert.equal(clockAuthority(prod, {claimed: 'svc-a'}).enabled, true, 'the world keeps the service that ticked it');
  assert.equal(clockAuthority({...prod, RAILWAY_VOLUME_MOUNT_PATH: '/data'}, {worldPath: '/data/w.db', claimed: 'svc-b'}).enabled, false, 'never a second clock for a claimed world');
  assert.equal(clockAuthority({...prod, WORLD_CLOCK_SERVICE_ID: 'svc-a'}).enabled, true);
  assert.equal(clockAuthority({...prod, WORLD_CLOCK_SERVICE_ID: 'svc-z', RUN_CLOCK: 'no'}).enabled, false);
  assert.equal(clockAuthority({RAILWAY_ENVIRONMENT: 'production', RAILWAY_STATIC_URL: 'https://iron-oath-broken-crown-production-3ae5b9d1.up.railway.app'}).enabled, true, 'legacy variables');
  assert.equal(clockAuthority({RAILWAY_ENVIRONMENT_NAME: 'staging', RAILWAY_VOLUME_MOUNT_PATH: '/data'}, {worldPath: '/data/w.db'}).enabled, false);
  assert.match(clockAuthority({}).reason, /not hosted/);
});

test('frozen-clock recovery: a stale running flag cannot freeze the world, failures are recorded, the lease is released', async () => {
  let world = {day: 0, clock: {nextTickAt: 0, running: true}}, now = 10 * DAY_MS;
  const status = {...clockStatus, checks: 0, failures: 0, consecutiveFailures: 0};
  const dir = await mkdtemp(join(tmpdir(), 'iron-lease-'));
  try {
    const lease = fileLease(join(dir, 'lease'), {fs, holder: 'A', now: () => now}), other = fileLease(join(dir, 'lease'), {fs, holder: 'B', now: () => now});
    const opts = {getWorld: () => world, setWorld: x => { world = x; }, tick: x => { x.day++; }, save: () => {}, now: () => now, lease, status, authority: 'svc-a'};
    assert.equal(clockCheck(opts), true, 'a running flag left by an interrupted tick no longer blocks the day');
    assert.equal(world.day, 1); assert.equal(world.clock.authority, 'svc-a', 'the world records its clock');
    assert.equal(other.acquire(), true, 'lease released after the tick, so a restarted process is not held off');
    now += DAY_MS;
    const failing = {...opts, lease: other, tick: () => { throw Error('boom'); }};
    assert.equal(clockCheck(failing), false); assert.equal(world.day, 1);
    assert.equal(status.consecutiveFailures, 1); assert.match(status.lastError, /boom/); assert.equal(status.lastResult, 'tick failed');
    assert.equal(clockCheck({...opts, lease: other}), true, 'recovers on the next check'); assert.equal(world.day, 2); assert.equal(status.consecutiveFailures, 0);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('halting a march keeps everything, makes camp where the column stands, and the campaign resumes', () => {
  const {w, a, town} = commander(), before = snapshot(a), food = a.food, dest = w.regions[a.regionId].neighbors[0];
  march(w, a.id, dest);
  assert.ok(w.travel[a.id]); assert.ok(food - a.food > 0, 'provisions taken on departure');
  assert.equal(armyMovementView(w, a.id).canCancel, true);
  const halted = act(w, a.id, 'cancel');
  assert.equal(w.travel[a.id], undefined); assert.equal(a.food, food, 'no day passed: all provisions return');
  assert.equal(halted.at, town.id, 'stopped where the column stood (it had not left town): no teleport');
  act(w, a.id, 'encamp');
  assert.equal(w.encampments[a.id].place, town.id);
  assert.deepEqual(snapshot(a), before, 'no soldier, equipment or gold lost');
  const v = armyMovementView(w, a.id);
  assert.equal(v.canResume, true); assert.equal(v.resumeTo.id, dest);
  act(w, a.id, 'resume');
  assert.ok(w.travel[a.id], 'campaign resumed'); assert.equal(w.encampments[a.id], undefined);
});

test('local exploration: a commander enters the tavern, eats and returns to the army in the same world day', () => {
  const {w, a, town, tavern} = commander(), day = w.day;
  // a stationary army: stepping into town makes camp, it does not abandon the soldiers
  const p = travelPreview(w, a.id, tavern);
  assert.equal(p.ok, true); assert.equal(p.route.local, true); assert.equal(p.route.days, 0);
  const food = a.food, step = personalTravel(w, a.id, tavern);
  assert.equal(step.local, true); assert.equal(w.exploration.locations[a.id], tavern); assert.equal(w.exploration.journeys[a.id], undefined);
  assert.equal(a.food, food, 'walking into a tavern costs nothing'); assert.equal(w.day, day);
  assert.ok(w.encampments[a.id], 'the army holds camp in town'); assert.equal(w.encampments[a.id].place, town.id);
  for (let i = 0; i < 2; i++) venueAction(w, a.id, 'meal');
  assert.throws(() => venueAction(w, a.id, 'meal'), /eaten twice/, 'meals are limited per day: no food farming');
  venueAction(w, a.id, 'lodging'); assert.throws(() => venueAction(w, a.id, 'lodging'), /already have a room/);
  for (let i = 0; i < 5; i++) { personalTravel(w, a.id, town.id); personalTravel(w, a.id, tavern); } // walking about freely
  assert.equal(w.day, day);
  const back = act(w, a.id, 'rejoin');
  assert.equal(back.rejoined, true, 'the camp is in the same town: rejoining is immediate'); assert.equal(w.exploration.locations[a.id], town.id);
  assert.equal(a.soldiers, 40);
});

test('a marching commander is told how to stop; a journey can be turned back without moving the traveller', () => {
  const {w, a, town, tavern} = commander();
  march(w, a.id, w.regions[a.regionId].neighbors[0]);
  assert.throws(() => personalTravel(w, a.id, tavern), /halt the march/);
  assert.equal(travelPreview(w, a.id, tavern).ok, false);
  act(w, a.id, 'cancel'); act(w, a.id, 'encamp');
  personalTravel(w, a.id, tavern); assert.equal(w.exploration.locations[a.id], tavern);
  personalTravel(w, a.id, town.id);
  // a journey to another town of the kingdom, turned back: the traveller stays put and gets unspent food back
  const other = Object.values(w.geography.places).find(p => p.region === a.regionId && p.type === 'village' && p.id !== town.id);
  const food = a.food; personalTravel(w, a.id, other.id);
  assert.ok(w.exploration.journeys[a.id]);
  assert.equal(armyMovementView(w, a.id).canTurnBack, true);
  act(w, a.id, 'turn-back');
  assert.equal(w.exploration.journeys[a.id], undefined); assert.equal(w.exploration.locations[a.id], town.id); assert.equal(a.food, food);
});

test('the frozen-movement repair touches only a march that never moved, keeps the army whole, and is idempotent', () => {
  const {w, a} = commander(), before = snapshot(a);
  march(w, a.id, w.regions[a.regionId].neighbors[0]);
  const r = releaseFrozenMovement(w, a.id, 'test');
  assert.equal(r.changed, true); assert.equal(w.travel[a.id], undefined); assert.ok(w.encampments[a.id]); assert.deepEqual(snapshot(a), before);
  assert.equal(releaseFrozenMovement(w, a.id, 'test').changed, false, 'running it again changes nothing');
  const {w: w2, a: b} = commander();
  march(w2, b.id, w2.regions[b.regionId].neighbors[0]); w2.day += 1; // a march that has made a day of progress
  assert.equal(releaseFrozenMovement(w2, b.id, 'test').changed, false, 'legitimate progress is never undone');
});

test('HTTP: /world-clock is public and truthful; halt, camp, tavern and possessions survive sign-out and restart', async () => {
  let srv = await startServer({RUN_CLOCK: 'no'});
  try {
    const pub = await srv.call('/world-clock');
    assert.equal(pub.status, 200); assert.equal(pub.data.clock.enabled, false); assert.equal(pub.data.clock.reason, 'RUN_CLOCK=no');
    assert.equal(typeof pub.data.day, 'number'); assert.equal(JSON.stringify(pub.data).includes('actors'), false, 'no player data');
    const t = await srv.join('Halting Commander', 'region-1');
    const s = (await srv.call('/state', {token: t})).data, id = s.actor.id;
    // give the new commander a small army the normal way is slow; use recruitment
    await srv.call('/recruit', {token: t, body: {type: 'levy', count: 5}});
    const st = (await srv.call('/state', {token: t})).data;
    assert.ok(st.actor.soldiers > 0, 'recruited');
    const dest = st.destinations[0].id;
    assert.equal((await srv.call('/march', {token: t, body: {destination: dest}})).status, 200);
    const ex = (await srv.call('/exploration', {token: t})).data, near = ex.places.find(p => p.type === 'tavern' && p.parent === ex.town);
    const tavern = (await srv.call('/personal-travel', {token: t, body: {destination: near.id}}));
    assert.equal(tavern.status, 400); assert.match(tavern.data.error, /halt the march/);
    assert.equal((await srv.call('/army', {token: t, body: {action: 'cancel'}})).status, 200);
    assert.equal((await srv.call('/army', {token: t, body: {action: 'encamp'}})).status, 200);
    const preview = (await srv.call('/travel/preview?to=' + encodeURIComponent(near.id), {token: t})).data;
    const inn = preview.local ? near : null;
    assert.ok(inn, 'the tavern of the town where the army stands is a short walk: ' + JSON.stringify(preview));
    { assert.equal((await srv.call('/personal-travel', {token: t, body: {destination: inn.id}})).status, 200); assert.equal((await srv.call('/exploration', {token: t})).data.location, inn.id); }
    const kept = (await srv.call('/state', {token: t})).data.actor;
    await srv.stop({keep: true});
    srv = await startServer({RUN_CLOCK: 'no'}, {dir: srv.dir});
    const again = (await srv.call('/state', {token: t})).data;
    assert.equal(again.actor.id, id); assert.equal(again.actor.soldiers, kept.soldiers); assert.equal(again.actor.gold, kept.gold);
    assert.ok(again.army.camp, 'camp persisted'); assert.equal(again.travel, null);
    assert.equal((await srv.call('/exploration', {token: t})).data.location, inn.id, 'still inside after a restart');
  } finally { await srv.stop(); }
});
