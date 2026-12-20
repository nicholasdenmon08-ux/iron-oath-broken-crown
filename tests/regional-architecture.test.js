// Regional architectural standards (regional-architecture.js) stay consistent with regional-styles.js and with the
// baked Westmark kit's variant traits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ARCHITECTURE, validateArchitecture, BAKE_LIGHT} from '../regional-architecture.js';
import {KINGDOMS, PROJECTION} from '../regional-styles.js';

test('architecture standards cover all six kingdoms and match regional-styles materials', () => {
  assert.deepEqual(validateArchitecture(), []);
  assert.deepEqual(Object.keys(ARCHITECTURE).sort(), [...KINGDOMS].sort());
  assert.equal(BAKE_LIGHT.sunAzimuth, PROJECTION.light.azimuthDegrees);
  // the validator really refuses gaps
  assert.ok(validateArchitecture({...ARCHITECTURE, Westmark: {...ARCHITECTURE.Westmark, roofs: {slate: 'x'}}}).some(e => /thatch/.test(e)));
  assert.ok(validateArchitecture({...ARCHITECTURE, Ashford: {...ARCHITECTURE.Ashford, walls: {...ARCHITECTURE.Ashford.walls, adobe: 'x'}}}).some(e => /adobe/.test(e)));
});

test('Westmark is predominantly granite: baked house traits use only the standard materials, and thatch and timber stay a minority', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/baked/westmark/manifest.json', import.meta.url), 'utf8'));
  const houses = m.sprites.filter(s => s.style === 'Westmark' && s.kind === 'house' && s.season === 'summer');
  const W = ARCHITECTURE.Westmark;
  assert.ok(houses.length >= 6);
  for (const s of houses) { assert.ok(s.traits, s.key + ' declares traits'); assert.ok(W.walls[s.traits.material], s.key); assert.ok(W.roofs[s.traits.roof], s.key); }
  const granite = houses.filter(s => ['whitewash', 'stone'].includes(s.traits.material) && s.traits.roof === 'slate').length;
  assert.ok(granite / houses.length >= .6, 'granite-and-slate variants are the majority');
  assert.equal(houses.filter(s => s.traits.material === 'timber').length, 1, 'one merchant timber variant');
});
