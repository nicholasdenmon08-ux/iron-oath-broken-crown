// Map-first quick wardrobe flyout contract tests (#53, Gravity half).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SLOTS} from '../apparel.js';
import {SLOT_ICONS} from '../wardrobe-flyout.js';

test('SLOT_ICONS supplies crisp inline SVG icons for all 12 canonical wardrobe slots', () => {
  for (const s of SLOTS) {
    assert.ok(SLOT_ICONS[s], `missing SVG icon for ${s}`);
    assert.match(SLOT_ICONS[s], /^<svg viewBox="0 0 24 24"/);
  }
});

test('wardrobe-flyout preserves map-first shell contract, never mutates on open/preview, and keeps zero dev labels', () => {
  const src = readFileSync(new URL('../wardrobe-flyout.js', import.meta.url), 'utf8');
  assert.match(src, /saveView\?\.\(\)/);
  assert.match(src, /restoreView\?\.\(/);
  assert.match(src, /mountWardrobe/);
  assert.match(src, /Open Full Wardrobe/);
  assert.match(src, /Return to Map/);
  assert.match(src, /Escape/);
  // Must remain strictly read-only when opening/collapsing the quick panel
  assert.doesNotMatch(src, /action:\s*'(buy|wear|remove)'/);
  assert.doesNotMatch(src, /Sword layer:|Shield layer:|Body\/helm:|DEV_ART|stick-figure/i);
  // Desktop right dock, mobile bottom sheet, and #60 IronShell fixes
  assert.match(src, /box-sizing:border-box/);
  assert.match(src, /ioFlyModalBar/);
  assert.match(src, /max-height:min\(420px,calc\(100vh - 136px\)\)/);
  assert.match(src, /max-height:min\(56vh,calc\(100dvh - 110px\)\)/);
  assert.match(src, /right:14px/);
  // Modal close button must live in the header bar, never absolutely overlapping the wardrobe title row
  assert.doesNotMatch(src, /\.ioFlyModalClose\{[^}]*position:absolute/);
});

test('wardrobe-ui polish keeps icons, 218px columns, House McCray casing, >=11px labels, and >=44px phone tap targets', () => {
  const src = readFileSync(new URL('../wardrobe-ui.js', import.meta.url), 'utf8');
  const fly = readFileSync(new URL('../wardrobe-flyout.js', import.meta.url), 'utf8');
  assert.match(src, /minmax\(186px,218px\)/);
  assert.match(src, /from '\.\/house-name\.js'/); // McCray is spelled in one place (house-name.test.js)
  assert.match(src, /<svg viewBox="0 0 24 24"/);
  assert.doesNotMatch(src, /font-size:\.59rem/);
  assert.match(src, /min-height:44px/);
  assert.match(fly, /min-height:44px/);
  assert.doesNotMatch(src, /Sword layer:|Shield layer:|Body\/helm:|DEV_ART|stick-figure/i);
});
