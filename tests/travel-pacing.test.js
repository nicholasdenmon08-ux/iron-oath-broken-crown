// Pacing canon approved by Nicholas (2026-12-20): nearby village hours; neighbouring town half a day; nearby
// castle half to one day; ordinary journey within one's realm 1-2 days; neighbouring kingdom 2-4 days; across
// the continent 7-14 days; a mountain ascent about a full day. Riding is genuinely faster than walking; caravans
// and armies are slower. Medians in clear summer weather, on the fixture world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {pacingTable} from '../scripts/travel-pacing.mjs';
import {explorationMap, personalTravel, travelPlan, mountOf} from '../exploration.js';
import {planRoute, PACE} from '../travel-network.js';
import {travelPreview} from '../travel-view.js';

let table, shared;
const world = () => shared ??= (() => { const w = initializeStrategy(seedWorld(600)); initializeGeography(w); return w; })();
const median = (k, m = 'foot') => (table ??= pacingTable(world()))[k][m][1];

test('pacing canon: medians on foot fall in the approved bands', () => {
  const band = (k, lo, hi) => { const v = median(k); assert.ok(v >= lo && v <= hi, k + ': ' + v + ' days, want ' + lo + '-' + hi); };
  band('nearby village', 0.1, 0.5);              // hours
  band('neighbouring town', 0.25, 0.6);          // half a day
  band('nearby castle', 0.4, 1.0);               // half to one day
  band('ordinary journey in one realm', 1, 2);
  band('neighbouring kingdom (capitals)', 2, 4);
  band('across the continent', 7, 14);
  band('mountain ascent (to a place above 1,500 m)', 0.6, 1.25); // about a full day
});

test('riding is genuinely faster than walking; caravans and armies are slower', () => {
  for (const k of Object.keys(table ??= pacingTable(world()))) {
    if (median(k) < 0.4) continue; // short trips are mostly the setting-out quarter day
    assert.ok(median(k, 'mounted') < median(k) * 0.85, k + ': mounted ' + median(k, 'mounted') + ' vs foot ' + median(k));
    assert.ok(median(k, 'caravan') > median(k) && median(k, 'army') > median(k), k);
  }
  assert.equal(PACE.mounted, 1.5);
});

test('ownership grants no speed: the same road takes the same time for the ruler and a stranger', () => {
  const w = world(), [a, b] = ['region-5-p0-c0-f0-fort', 'region-5-p1-c0-f0-city'];
  const before = planRoute(w, a, b).time, owner = w.regions['region-5'].owner;
  w.regions['region-5'].owner = 'nobody';
  assert.equal(planRoute(w, a, b).time, before);
  w.regions['region-5'].owner = owner;
});

test('riding needs a horse or camel of your own; the preview offers both paces', () => {
  const w = world(), a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5');
  a.kind = 'player'; a.soldiers = 0; a.army = {}; a.food = 200; a.gold = 200; explorationMap(w, a.id);
  w.exploration.locations[a.id] = 'region-5-p0-c0-f0-fort';
  const dest = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'city' && planRoute(w, 'region-5-p0-c0-f0-fort', p.id).time > 1.2);
  assert.equal(mountOf(w, a.id), null);
  assert.equal(travelPlan(w, a.id, dest.id, {mode: 'mounted'}).ok, false);
  const walk = travelPreview(w, a.id, dest.id);
  assert.equal(walk.mode, 'foot'); assert.equal(walk.choices.find(c => c.mode === 'mounted').ok, false);
  (w.companions ??= {pets: {}}).pets ??= {};
  w.companions.pets['test-horse'] = {id: 'test-horse', owner: a.id, species: 'horse', alive: true, name: 'Bay'};
  const ride = travelPreview(w, a.id, dest.id);
  assert.equal(ride.mode, 'mounted', 'riding is the default when you have a mount');
  assert.ok(ride.route.time < walk.route.time * 0.85);
  const j = personalTravel(w, a.id, dest.id, {mode: 'foot'});
  assert.equal(j.route.mode, 'foot', 'you may still choose to walk');
  delete w.exploration.journeys[a.id]; delete w.companions.pets['test-horse'];
});

test('journeys already under way keep their arrival day after recalibration', () => {
  const w = world(), a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !w.exploration?.journeys?.[x.id]);
  a.kind = 'player'; a.food = 200; explorationMap(w, a.id);
  w.exploration.journeys[a.id] = {destination: 'region-5-p1-c0-f0-city', origin: 'region-5', departed: w.day, due: w.day + 7, food: 7, route: {model: 1, mode: 'foot', from: 'region-5-p0-c0-f0-fort', to: 'region-5-p1-c0-f0-city', days: 7, edges: [], via: []}};
  const before = JSON.stringify(w.exploration.journeys[a.id]);
  planRoute(w, 'region-5-p0-c0-f0-fort', 'region-5-p1-c0-f0-city');
  assert.equal(JSON.stringify(w.exploration.journeys[a.id]), before, 'planning never rewrites a stored journey');
  delete w.exploration.journeys[a.id];
});

test('accepted known deviations (Nicholas, 2026-12-20) stay within their recorded bounds', () => {
  const t = table ??= pacingTable(world());
  // realm corners on foot: 3-5 days; 90th percentile about 3 days
  assert.ok(t['ordinary journey in one realm'].foot[2] <= 3.5, 'realm p90 ' + t['ordinary journey in one realm'].foot[2]);
  assert.ok(t['ordinary journey in one realm'].footDays[1] <= 5, 'realm corner days ' + t['ordinary journey in one realm'].footDays[1]);
  // one continent pair at about 6 days on foot; never fewer
  assert.ok(t['across the continent'].foot[0] >= 6, 'shortest continent crossing ' + t['across the continent'].foot[0]);
});
