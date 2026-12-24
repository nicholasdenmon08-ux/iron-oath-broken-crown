// ROUND 161: Unit tests for 3D Visual Wardrobe Preview & honest slot mesh coverage
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WARDROBE, SLOTS} from '../apparel.js';
import {WARDROBE_3D_ITEMS, item3dStatus, summarizeWardrobe3dCoverage} from '../dev/slice/wardrobe-3d-catalog.js';

test('WARDROBE_3D_ITEMS accounts for every canonical apparel.js item across all 12 slots', () => {
  const canonicalTypes = Object.keys(WARDROBE);
  assert.ok(canonicalTypes.length >= 28);
  for (const type of canonicalTypes) {
    const entry = WARDROBE_3D_ITEMS[type];
    assert.ok(entry, 'Missing 3D catalog entry for canonical wardrobe type: ' + type);
    assert.equal(entry.slot, WARDROBE[type].slot, 'Slot mismatch for ' + type);
    assert.ok(entry.status === 'modeled' || entry.status === 'no_mesh_yet', 'Honest status required for ' + type);
    if (entry.status === 'modeled') assert.ok(entry.mesh, 'Modeled item must record exact mesh: ' + type);
    else assert.equal(entry.mesh, null, 'Unmodeled item must not pretend to have a mesh: ' + type);
  }
  const coveredSlots = new Set(Object.values(WARDROBE_3D_ITEMS).map(x => x.slot));
  for (const slot of SLOTS) assert.ok(coveredSlots.has(slot), 'Slot missing: ' + slot);
});

test('summarizeWardrobe3dCoverage honestly separates modeled 3D gear from unmodeled items', () => {
  const cov = summarizeWardrobe3dCoverage({
    head: {type: 'kettle_hat', name: 'Kettle hat'},
    torso: {type: 'coat_of_plates', name: 'Coat of plates'},
    cloak: {type: 'heraldic_surcoat', name: 'Heraldic surcoat'},
    main: {type: 'bearded_axe', name: 'Bearded axe'},
    off: {type: 'round_shield', name: 'Round shield'},
    accessory: {type: 'signet_ring', name: 'Signet ring'},
    mount: {type: 'destrier', name: 'Destrier'},
  });
  assert.equal(cov.totalEquipped, 7);
  assert.equal(cov.modeledCount, 5);
  assert.equal(cov.unmodeledCount, 2);
  assert.deepEqual(cov.unmodeled.map(x => x.type).sort(), ['kettle_hat', 'signet_ring']);
  assert.equal(item3dStatus('nonexistent_trinket').status, 'no_mesh_yet');
});

test('wardrobe-3d.js connects to authoritative /wardrobe and never grants items client-side', () => {
  const src = readFileSync(new URL('../dev/slice/wardrobe-3d.js', import.meta.url), 'utf8');
  assert.match(src, /fetch\('\/wardrobe'/);
  assert.match(src, /Preview — Not Equipped/);
  assert.match(src, /No 3D mesh yet/);
  assert.match(src, /globalThis\.__wardrobe3dDebug/);
});
