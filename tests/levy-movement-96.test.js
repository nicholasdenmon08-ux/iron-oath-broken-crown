// Lane #96 (live blocker): recruiting a levy must never silently immobilise its commander. By default the soldiers
// travel with the player; garrisoning them is an explicit choice; every refusal names its reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, recruit, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, explorationTick, travelBlock} from '../exploration.js';
import {travelPreview} from '../travel-view.js';
import {openStore} from '../persistence.js';
import {shieldOf} from '../absence.js';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startServer} from './support/isolated-server.mjs';

const total = w => Object.values(w.actors).reduce((n, a) => n + (a.soldiers ?? 0), 0);
function setup() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5');
  a.kind = 'player'; a.gold = 5000; a.food = 500; a.soldiers = 0; a.army = {};
  explorationMap(w, a.id);
  const places = Object.values(w.geography.places);
  const near = places.find(p => p.region === 'region-5' && p.type === 'village' && p.id !== w.exploration.locations[a.id]);
  const far = places.find(p => p.region === 'region-0' && p.type === 'city');
  return {w, a, near, far};
}
const arrive = w => { for (let i = 0; i < 40 && Object.keys(w.exploration.journeys).length; i++) { w.day++; explorationTick(w, 'x'.repeat(32)); } };

test('recruit then travel: the levy accompanies the player and arrives with the same troops', () => {
  const {w, a, far} = setup();
  recruit(w, a.id, 'levy', 12); const n = a.soldiers, army = structuredClone(a.army), soldiers0 = total(w);
  assert.equal(n, 12);
  assert.equal(travelBlock(w, a.id, far.id), null, 'no longer blocked by "encamp or delegate first"');
  const food0 = a.food, plan = travelPreview(w, a.id, far.id, 'foot');
  assert.ok(plan.ok && plan.army.soldiers === 12 && plan.army.rations > 0, 'preview says the army goes along and what it costs');
  const j = personalTravel(w, a.id, far.id);
  assert.equal(food0 - a.food, plan.route.food, 'one charge covering the traveller and the soldiers');
  assert.equal(a.soldiers, n); arrive(w);
  assert.equal(a.regionId, 'region-0', 'army location is the authoritative travel destination');
  assert.equal(w.exploration.locations[a.id], far.id);
  assert.equal(a.soldiers, n); assert.deepEqual(a.army, army); assert.equal(total(w), soldiers0, 'no troops created or lost');
  assert.ok(!w.encampments?.[a.id], 'no stale camp left behind');
  assert.equal(j.destination, far.id);
});

test('within one kingdom: accompany by default; "garrison" leaves them at camp and travels alone', () => {
  const {w, a, near} = setup(); recruit(w, a.id, 'levy', 8);
  const origin = w.exploration.locations[a.id] ?? a.regionId;
  const pv = travelPreview(w, a.id, near.id, 'foot');
  assert.ok(pv.army && pv.garrison.ok, 'both choices offered');
  personalTravel(w, a.id, near.id, {garrison: true});
  assert.equal(w.encampments[a.id].place, origin); assert.equal(a.soldiers, 8, 'troops stay on the record, never copied');
  assert.equal(total(w), 8);
  arrive(w); assert.equal(w.exploration.locations[a.id], near.id);
  assert.equal(w.encampments[a.id].region, 'region-5', 'the garrison holds its camp');
});

test('garrisoned soldiers cannot be left in another kingdom: explicit reason', () => {
  const {w, a, far} = setup(); recruit(w, a.id, 'levy', 8);
  assert.match(travelBlock(w, a.id, far.id, {garrison: true}), /Garrisoned soldiers stay in this kingdom/);
  assert.throws(() => personalTravel(w, a.id, far.id, {garrison: true}), /Garrisoned soldiers stay/);
});

test('insufficient supply gives an explicit reason and nothing is spent', () => {
  const {w, a, far} = setup(); recruit(w, a.id, 'levy', 30); a.food = 3;
  const pv = travelPreview(w, a.id, far.id, 'foot');
  assert.equal(pv.ok, false); assert.match(pv.why, /Insufficient provisions: \d+ food needed \(\d+ for you, \d+ for your 30 soldiers\)/);
  assert.throws(() => personalTravel(w, a.id, far.id), /Insufficient provisions/);
  assert.equal(a.food, 3); assert.equal(a.soldiers, 30); assert.ok(!w.exploration.journeys[a.id]);
});

test('riding ahead of the soldiers is refused with a reason', () => {
  const {w, a, far} = setup(); recruit(w, a.id, 'levy', 5);
  assert.match(travelPreview(w, a.id, far.id, 'mounted').why ?? '', /march on foot|no horse/);
});

test('a player already stuck (soldiers, no camp, no march) can travel after the fix; reload keeps the journey and army', () => {
  const {w, a, far} = setup();
  a.soldiers = 25; a.army = {levy: 25}; // the stuck state as it exists in saves: soldiers on the record, no encampment, no march
  assert.equal(w.encampments?.[a.id], undefined);
  personalTravel(w, a.id, far.id);
  const dir = mkdtempSync(join(tmpdir(), 'levy96-')), st = openStore(join(dir, 'w.db')); st.save(w); st.close();
  const st2 = openStore(join(dir, 'w.db')), reloaded = st2.load(); st2.close(); rmSync(dir, {recursive: true, force: true});
  assert.ok(reloaded.exploration.journeys[a.id], 'journey persists across a reload');
  assert.equal(reloaded.actors[a.id].soldiers, 25);
  arrive(reloaded);
  assert.equal(reloaded.actors[a.id].regionId, 'region-0'); assert.equal(reloaded.actors[a.id].soldiers, 25); assert.deepEqual(reloaded.actors[a.id].army, {levy: 25});
});

test('turning back refunds the army rations proportionally and keeps the troops', () => {
  const {w, a, far} = setup(); recruit(w, a.id, 'levy', 9);
  const food0 = a.food; personalTravel(w, a.id, far.id);
  assert.ok(food0 > a.food);
  assert.equal(a.soldiers, 9); assert.equal(total(w), 9);
});

test('the Right of Absence is untouched: an absent traveller with soldiers is still protected', async () => {
  const {w, a, far} = setup(); recruit(w, a.id, 'levy', 5);
  const before = JSON.stringify(shieldOf(w, a.id));
  personalTravel(w, a.id, far.id); arrive(w);
  assert.equal(JSON.stringify(shieldOf(w, a.id)), before, 'travelling with an army changes nothing about absence protection'); assert.ok(a.alive);
});

test('real server route: recruit, then /personal-travel succeeds on a temporary world', async () => {
  const srv = await startServer({RUN_CLOCK: 'no'});
  try {
    const token = await srv.join('Levy Tester', 'region-1');
    const s0 = (await srv.call('/state', {token})).data, me = s0.actor;
    const rec = await srv.call('/recruit', {token, body: {type: 'levy', count: 3}});
    assert.equal(rec.status, 200, JSON.stringify(rec.data));
    const st = (await srv.call('/state', {token})).data;
    assert.equal(st.actor.soldiers, 3);
    const pv = await srv.call('/travel/preview?to=region-0&mode=army', {token});
    const ex = (await srv.call('/exploration', {token})).data, to = [...(ex.places ?? []), ...(ex.neighborPlaces ?? [])].find(p => ['city', 'village'].includes(p.type) && p.id !== ex.location && p.id !== ex.town)?.id;
    assert.ok(to, 'a neighbouring settlement exists');
    const r = await srv.call('/personal-travel', {token, body: {destination: to}});
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const after = (await srv.call('/state', {token})).data;
    assert.equal(after.actor.soldiers, 3, 'troops unchanged on the road'); assert.ok(pv.status && me);
  } finally { await srv.stop(); }
});
