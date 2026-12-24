// ROUND 162: Unit tests for worldwide 6-kingdom reusable 3D settlement & interior themes
import test from 'node:test';
import assert from 'node:assert/strict';
import {KINGDOMS} from '../regional-styles.js';
import {KINGDOM_3D_THEMES, resolveKingdomTheme, listKingdomThemes} from '../dev/slice/kingdom-scene-themes.js';

test('KINGDOM_3D_THEMES covers all six canonical kingdoms plus Fernfieldton outside Delmont', () => {
  const themes = listKingdomThemes();
  assert.ok(themes.length >= 7);
  const covered = new Set(themes.map(t => t.kingdom));
  for (const k of KINGDOMS) {
    assert.ok(covered.has(k), 'Missing 3D theme for canonical kingdom: ' + k);
  }
  const fern = resolveKingdomTheme('Fernfieldton');
  assert.equal(fern.id, 'westmark_fernfieldton');
  assert.equal(fern.settlement, 'Fernfieldton');
  assert.equal(fern.kingdom, 'Westmark');
  assert.notEqual(fern.stoneHex, KINGDOM_3D_THEMES.westmark_delmont.stoneHex);
  assert.notEqual(fern.banner.band, KINGDOM_3D_THEMES.westmark_delmont.banner.band);
});

test('resolveKingdomTheme maps houses and realms deterministically and preserves Delmont canon', () => {
  assert.equal(resolveKingdomTheme('mccray').kingdom, 'Dunmere');
  assert.equal(resolveKingdomTheme('halvar').kingdom, 'Northreach');
  assert.equal(resolveKingdomTheme('stevenson').kingdom, 'Valewood');
  assert.equal(resolveKingdomTheme('humphreys').kingdom, 'Ashford');
  assert.equal(resolveKingdomTheme('yamamah').kingdom, 'Yamamah');
  const delmont = resolveKingdomTheme('Castle Delmont');
  assert.equal(delmont.banner.charge, 'crescent');
  assert.equal(delmont.banner.bg, '#e6e0d2');
  assert.equal(delmont.banner.band, '#1b1d21');
});

test('every kingdom theme specifies verified townspeople packs and non-dark stone/floor values', () => {
  for (const t of listKingdomThemes()) {
    assert.ok(Array.isArray(t.townspeoplePack) && t.townspeoplePack.length >= 1, t.id + ' needs townspeople pack');
    assert.ok(t.floorHex > 0x404040, t.id + ' floor must not collapse to dark navy');
    assert.ok(t.stoneHex > 0x505050, t.id + ' stone must stay readable');
  }
});
