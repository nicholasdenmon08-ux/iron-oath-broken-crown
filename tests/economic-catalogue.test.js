// The economic catalogue (data/economic-catalogue.json) is generated from the code. These tests fail when a new
// literal price appears in server code without a description in scripts/economic-catalogue.mjs SITE_NOTES, or
// when a price changed and the catalogue was not regenerated (node scripts/economic-catalogue.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scanSites} from '../scripts/economic-sites.mjs';

const catalogue = JSON.parse(readFileSync(new URL('../data/economic-catalogue.json', import.meta.url), 'utf8'));

test('every literal price in server code is described in the catalogue', async () => {
  const {SITE_NOTES} = await import('../scripts/economic-site-notes.mjs');
  const groups = new Set(Object.values(scanSites()).map(s => s.file + '|' + s.context));
  const missing = [...groups].filter(g => !SITE_NOTES[g]);
  assert.deepEqual(missing, [], 'describe these in scripts/economic-site-notes.mjs SITE_NOTES, then regenerate the catalogue');
});

test('the committed catalogue matches the prices in code (regenerate it after changing a price)', () => {
  const now = Object.keys(scanSites()).sort();
  const added = now.filter(k => !catalogue.siteKeys.includes(k)), removed = catalogue.siteKeys.filter(k => !now.includes(k));
  assert.deepEqual({added, removed}, {added: [], removed: []}, 'run: node scripts/economic-catalogue.mjs');
});

test('the catalogue covers every kind of economic entry, with acquisition times for all five archetypes', () => {
  const kinds = new Set(catalogue.entries.map(e => e.category));
  for (const k of ['resource', 'processed good', 'property', 'business', 'wage', 'tax', 'recurring expense', 'item', 'service', 'reward', 'contract', 'military'])
    assert.ok(kinds.has(k), 'missing category ' + k);
  const home = catalogue.entries.find(e => e.id === 'property:home');
  assert.ok(home.acquisition, 'acquisition times need data/economic-sim-summary.json');
  assert.deepEqual(Object.keys(home.acquisition), ['worker', 'professional', 'merchant', 'noble', 'ruler']);
  assert.equal(catalogue.clock.realHoursPerGameDay, 1);
});
