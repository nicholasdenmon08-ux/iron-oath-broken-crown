import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  auditManifest,
  validateLayerEntry,
  inspectKnightSpritesKit,
  wardrobeCatalogIndex,
  CANONICAL_KINGDOMS,
} from '../scripts/validate-asset-compatibility.mjs';

test('wardrobe catalog covers all 12 slots and 30 canonical items', () => {
  const idx = wardrobeCatalogIndex();
  assert.equal(idx.slots.length, 12);
  assert.equal(idx.totalItems, 30);
  for (const s of idx.slots) assert.ok(idx.bySlot[s].length >= 2, `slot ${s} has items`);
});

test('committed repo manifest validates cleanly and tracks all 6 kingdoms', () => {
  const committed = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
  const report = auditManifest(committed, {label: 'repo'});
  assert.equal(report.schemaValid, true);
  assert.deepEqual(report.schemaErrors, []);
  assert.equal(report.totalEntries, 50);
  for (const k of CANONICAL_KINGDOMS) assert.equal(report.byKingdom[k].total, 8);
  assert.equal(report.releaseEligibleCount, 0);
});

test('fused assets are refused if they claim interchangeable equipment slots', () => {
  const bad = validateLayerEntry({
    id: 'figure:test:fused-body',
    layerMode: 'fused',
    format: 'png',
    transparent: true,
    frame: [160, 280],
    anchor: [80, 266],
    coversSlots: ['head', 'torso', 'legs'],
    interchangeableSlots: ['head', 'torso'],
    approval: {status: 'approved', by: 'Rowan'},
  });
  assert.ok(bad.errors.some(e => /fused asset cannot masquerade/.test(e)));
});

test('independent layers enforce single slot, transparency, frame bounds, and test-only separation', () => {
  const ok = validateLayerEntry({
    id: 'equipment:Westmark:head:nasal:steel',
    layerMode: 'independent',
    format: 'png',
    transparent: true,
    frame: [96, 128],
    anchor: [48, 116],
    coversSlots: ['head'],
    interchangeableSlots: ['head'],
    part: 'nasal',
    mat: 'steel',
    approval: {status: 'approved', by: 'Rowan'},
    playerFacing: true,
  });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.warnings, []);

  const badTestOnly = validateLayerEntry({
    id: 'equipment:all:main:sword:steel',
    layerMode: 'independent',
    format: 'png',
    transparent: true,
    frame: [96, 128],
    anchor: [48, 116],
    coversSlots: ['main'],
    interchangeableSlots: ['main'],
    approval: {status: 'approved', by: 'Rowan', notRelease: true, decision: 'approved for isolated, flag-off integration testing only'},
    playerFacing: true,
  });
  assert.ok(badTestOnly.errors.some(e => /test-only approval/.test(e)));

  const badAnchor = validateLayerEntry({
    id: 'equipment:all:head:kettle:iron',
    layerMode: 'independent',
    format: 'png',
    transparent: false,
    frame: [96, 128],
    anchor: [120, 140],
    interchangeableSlots: ['head', 'torso'],
  });
  assert.ok(badAnchor.errors.some(e => /transparent/.test(e)));
  assert.ok(badAnchor.errors.some(e => /outside frame/.test(e)));
  assert.ok(badAnchor.errors.some(e => /exactly one slot/.test(e)));
});

test('knight-sprites46 kit is honestly classified as fused body + weapon/shield overlays', () => {
  const kit = {
    spec: {frame: [160, 280], footY: 266, rows: ['idle-front', 'walk-front']},
    files: {'body.png': {bytes: 10, sha256: 'a'.repeat(64)}},
  };
  const audit = inspectKnightSpritesKit(kit);
  assert.equal(audit.layerBreakdown.interchangeableBodyEquipment, false);
  assert.ok(audit.layerBreakdown.fused.includes('head'));
  assert.ok(audit.layerBreakdown.fused.includes('torso'));
  assert.deepEqual(audit.validation.errors, []);
});
