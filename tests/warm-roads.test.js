import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {planRoute, warmRoads} from '../travel-network.js';
test('the road network is built before the server takes connections, so the first journey does not stall it', () => {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w); const before = JSON.stringify(w);
  assert.equal(warmRoads(w, {RUN_CLOCK: 'no'}), false); assert.equal(warmRoads({}, {}), false);
  assert.equal(warmRoads(w, {}), true); assert.equal(warmRoads(w, {RUN_CLOCK: 'no', WARM_ROADS: 'yes'}), true); assert.equal(JSON.stringify(w), before);
  const t = performance.now(); assert.ok(planRoute(w, 'region-5-p0-c0-f1', 'region-5-p0-c0-f0-fort')); assert.ok(performance.now() - t < 1000);
  const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8'); assert.ok(s.indexOf('warmRoads(w);') > 0 && s.indexOf('warmRoads(w);') < s.indexOf('server.listen('));
});
