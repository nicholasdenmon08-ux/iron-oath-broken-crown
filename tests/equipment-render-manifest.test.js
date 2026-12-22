// Exact equipment item-render manifest validation tests (Gravity, re 7935933510).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WARDROBE} from '../apparel.js';
import {validateEquipmentRenderManifest} from '../scripts/validate-equipment-renders.mjs';

test('committed equipment-render-manifest covers all 30 WARDROBE items cleanly', () => {
  const m = JSON.parse(readFileSync(new URL('../coordination/equipment-render-manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateEquipmentRenderManifest(m), []);
  assert.equal(m.items.length, Object.keys(WARDROBE).length);
  assert.equal(m.counts.total, 30);
  // Test-only props MUST stay OFF release
  for (const t of ['arming_sword', 'heater_shield']) {
    const it = m.items.find(x => x.type === t);
    assert.equal(it.releaseStatus, 'test-only-off');
    assert.equal(it.releaseApproved, false);
    assert.ok(it.sprite56?.sha256, `${t} pins #56 sprite sha256`);
  }
  // Temporary SVG placeholders are honestly labeled and never releaseApproved
  const svgs = m.items.filter(x => x.iconStatus === 'svg-temporary');
  assert.ok(svgs.length > 0 && svgs.every(x => !x.releaseApproved && x.asset === null));
});

test('validator refuses test-only release promotion, temporary SVG promotion, and missing items', () => {
  const m = JSON.parse(readFileSync(new URL('../coordination/equipment-render-manifest.json', import.meta.url), 'utf8'));
  const bad = structuredClone(m);
  bad.items.find(x => x.type === 'arming_sword').releaseApproved = true;
  bad.items.find(x => x.iconStatus === 'svg-temporary').releaseApproved = true;
  bad.items.pop();
  const errs = validateEquipmentRenderManifest(bad);
  assert.ok(errs.some(e => /test-only item cannot be releaseApproved/.test(e)));
  assert.ok(errs.some(e => /temporary SVG cannot be releaseApproved/.test(e)));
  assert.ok(errs.some(e => /missing canonical wardrobe item/.test(e)));
});
