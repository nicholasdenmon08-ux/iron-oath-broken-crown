// Rowan's atlas review: contact shadows, one sun, aerial depth, readable settlement silhouettes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SUN, SHADOW_DIR, sampleCast, sampleOcclusion, RELIEF_VERSION} from '../atlas-relief.js';
import {PAINT_VERSION} from '../atlas-paint.js';
import {ATLAS_SUN, SHADOW_VECTOR, depthHaze, landmarkPlan, LANDMARK_KINDS} from '../atlas-client.js';
import {reliefHeight} from '../atlas-dem.js';

test('one sun: the client hillshade and contact shadows use the server paint\'s sun', () => {
  assert.deepEqual({...ATLAS_SUN}, {...SUN});
  assert.ok(Math.abs(SHADOW_VECTOR[0] - SHADOW_DIR[0]) < 1e-9 && Math.abs(SHADOW_VECTOR[1] - SHADOW_DIR[1]) < 1e-9);
  assert.ok(SHADOW_DIR[0] > .8 && SHADOW_DIR[1] > 0, 'west-north-west sun: shadows fall east-south-east, with the kit sprites\' ground shadows');
  assert.ok(RELIEF_VERSION >= 2 && PAINT_VERSION >= 3, 'cached rasters and tiles are re-served');
});

test('the ranges cast shadows away from the sun, and valleys and range feet are occluded', () => {
  // the highest summit, and points either side of it along the sun's line
  let top = [0, 0], hi = 0; for (let y = 40; y < 100; y += .5) for (let x = 100; x < 200; x += .5) { const h = reliefHeight(x, y); if (h > hi) { hi = h; top = [x, y]; } }
  let lee = 0, sunny = 0;
  for (let d = 2; d <= 10; d += 1) { lee = Math.max(lee, sampleCast(top[0] + SHADOW_DIR[0] * d, top[1] + SHADOW_DIR[1] * d)); sunny = Math.max(sunny, sampleCast(top[0] - SHADOW_DIR[0] * d, top[1] - SHADOW_DIR[1] * d)); }
  assert.ok(lee > .3, 'the lee of the highest range lies in its shadow: ' + lee.toFixed(2));
  assert.ok(sunny < lee / 2, 'the sunward side is lit: ' + sunny.toFixed(2));
  let occluded = 0, open = 0;
  for (let y = 2; y < 200; y += 4) for (let x = 2; x < 300; x += 4) { const o = sampleOcclusion(x, y); if (o > .2) occluded++; else open++; }
  assert.ok(occluded > 20 && occluded < open / 4, 'occlusion only where relief closes in: ' + occluded + ' of ' + (occluded + open));
});

test('aerial depth follows the camera pitch', () => {
  const flat = depthHaze(0), tilted = depthHaze(50);
  assert.equal(flat.foreground, 0); assert.equal(flat.far, 0);
  assert.ok(tilted.far > .3 && tilted.foreground > .2, 'far haze and a near lift at the regional tilt');
  assert.ok(tilted.fogGroundBlend < flat.fogGroundBlend, 'fog reaches further into the ground when pitched');
});

test('settlement silhouettes: a city is a cluster, an estate a lone hall, a fortress a keep, an abbey a chapel', () => {
  const city = landmarkPlan({id: 'region-1-p0-c0', type: 'city'}, 'Westmark');
  assert.ok(city.length >= 4 && city[0].key.includes(':hall:') && city.slice(1).every(p => p.key.includes(':house:')));
  assert.deepEqual(landmarkPlan({id: 'f', type: 'fiefdom'}, 'Westmark').map(p => p.key), ['baked:Westmark:hall:0:summer']);
  assert.match(landmarkPlan({id: 'k', type: 'fortress'}, 'Westmark')[0].key, /:keep:/);
  assert.match(landmarkPlan({id: 'r', type: 'religious'}, 'Ashford')[0].key, /:chapel:/);
  assert.equal(landmarkPlan({id: 'k', type: 'fortress'}, 'Ashford'), null, 'no approved keep for Ashford: its fortress keeps the castle glyph');
  assert.equal(landmarkPlan({id: 'x', type: 'city'}, 'Elsewhere'), null);
  for (const p of landmarkPlan({id: 'region-2-x', type: 'city'}, 'Ashford')) if (p.key.includes(':house:')) assert.ok(Number(p.key.split(':')[3]) < LANDMARK_KINDS.Ashford.houses);
});
