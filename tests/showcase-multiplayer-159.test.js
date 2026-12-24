// ROUND 159: Unit tests for remote riders / two visible players multiplayer contract
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  heraldryToClothStyle,
  classifyRemoteGait,
  computeRemoteGearVisibility,
} from '../dev/slice/character-appearance.js';

test('heraldryToClothStyle preserves House Delmont canon and distinguishes Lord McCray', () => {
  const delmont = heraldryToClothStyle({heraldry: {house: 'delmont'}}, 'delmont', 'Lord Delmont');
  assert.equal(delmont.houseKey, 'delmont');
  assert.equal(delmont.field, '#e3dccb');
  assert.equal(delmont.band, '#1b1c20');
  assert.equal(delmont.shape, 'crescent');
  assert.notEqual(delmont.division, 'cross');

  const delmontCrossAttempt = heraldryToClothStyle({heraldry: {house: 'delmont', division: 'cross', charge: 'cross'}}, 'delmont', 'Lord Delmont');
  assert.notEqual(delmontCrossAttempt.division, 'cross');
  assert.equal(delmontCrossAttempt.shape, 'crescent');

  const mccray = heraldryToClothStyle({
    heraldry: {
      house: 'mccray',
      field: 'purpure',
      other: 'or',
      division: 'chevron',
      charge: 'lion',
      colours: {field: '#5e3570', other: '#d4a93a'},
    },
  }, 'mccray', 'Ser Aldric McCray');
  assert.equal(mccray.houseKey, 'mccray');
  assert.equal(mccray.field, '#5e3570');
  assert.equal(mccray.band, '#d4a93a');
  assert.equal(mccray.division, 'chevron');
  assert.equal(mccray.shape, 'lion');
  assert.notEqual(mccray.field, delmont.field);
  assert.notEqual(mccray.coatColor, delmont.coatColor);

  // Explicit heraldry.house in dress() must override the peer's initial id/name hint
  const reDressed = heraldryToClothStyle({heraldry: {house: 'humphreys', colours: {field: '#9c2b2e', other: '#d4a93a'}}}, 'mccray', 'Ser Aldric McCray');
  assert.equal(reDressed.houseKey, 'humphreys');
  assert.equal(reDressed.field, '#9c2b2e');
});

test('heraldryToClothStyle handles sparse remote looks without colliding with Delmont', () => {
  const sparse = heraldryToClothStyle({}, 'peer-unknown', 'Ser Gareth');
  assert.notEqual(sparse.houseKey, 'delmont');
  assert.ok(sparse.field.startsWith('#'));
  assert.ok(sparse.band.startsWith('#'));
});

test('classifyRemoteGait maps authoritative speed to foot and horse gaits without sliding', () => {
  assert.deepEqual(classifyRemoteGait(0, false), {mode: 'idle', walkScale: 0});
  const walkFoot = classifyRemoteGait(3.4, false);
  assert.equal(walkFoot.mode, 'walk');
  assert.equal(walkFoot.walkScale, 1);
  assert.equal(classifyRemoteGait(6.0, false).mode, 'run');

  assert.equal(classifyRemoteGait(0.1, true).mode, 'idle');
  assert.equal(classifyRemoteGait(2.6, true).mode, 'walk');
  assert.equal(classifyRemoteGait(7.2, true).mode, 'trot');
  assert.equal(classifyRemoteGait(10.5, true).mode, 'gallop');
});

test('computeRemoteGearVisibility honors equipped worn slots and defaults safely when omitted', () => {
  const def = computeRemoteGearVisibility(null);
  assert.equal(def.showMain, true);
  assert.equal(def.showOff, true);
  assert.equal(def.hasWornRecord, false);

  const armed = computeRemoteGearVisibility({
    head: {part: 'greathelm', mat: 'steel'},
    main: {part: 'axe', mat: 'steel'},
    off: {part: 'heater', mat: 'wood'},
  });
  assert.equal(armed.showMain, true);
  assert.equal(armed.mainPart, 'axe');
  assert.equal(armed.showOff, true);
  assert.equal(armed.showHelm, true);
  assert.equal(armed.hasWornRecord, true);

  const swordOnly = computeRemoteGearVisibility({main: {part: 'sword', mat: 'steel'}});
  assert.equal(swordOnly.showMain, true);
  assert.equal(swordOnly.showOff, false);
});

test('delmont-showcase.js exposes Clive __showcaseMultiplayer contract (me, place, join, list)', () => {
  const src = readFileSync(new URL('../dev/slice/delmont-showcase.js', import.meta.url), 'utf8');
  assert.match(src, /globalThis\.__showcaseMultiplayer\s*=/);
  assert.match(src, /me:\s*\(\)\s*=>\s*\(\{zone:\s*activeZone/);
  assert.match(src, /place:\s*p\s*=>/);
  assert.match(src, /join:\s*\(id,\s*name,\s*look\s*=\s*\{\}\)\s*=>\s*spawnRemotePeer/);
  assert.match(src, /dress\(nextLook\s*=\s*\{\}\)/);
  assert.match(src, /stepRemotePeers\(dt,\s*t\)/);
  const entrySrc = readFileSync(new URL('../showcase-3d-entry.js', import.meta.url), 'utf8');
  assert.match(entrySrc, /get multiplayer\(\)/);
});
