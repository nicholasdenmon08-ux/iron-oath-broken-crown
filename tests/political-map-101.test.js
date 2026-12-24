// POLITICAL-MAP-101 regression tests: vibrant original palette, accessible non-hue differentiation,
// contested vs occupied sovereignty distinction, subordinate house shades, and ZERO intelligence leaks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {
  REALM_COLORS, POLITICAL_PALETTE, POLITICAL_HOUSE_COLORS,
  politicalAtlas, houseOverlay, shadeHex,
} from '../atlas-live.js';
import {
  VIEW_MODES, initialViewMode, patternShade, tintPixels,
  buildTerritoryOutline, accessibleLegendRows, decodeGrid, hexToRgb,
} from '../atlas-client.js';

test('POLITICAL-MAP-101: original vibrant palette preserves legacy realm.color and uses unique non-hue patterns', () => {
  assert.equal(POLITICAL_PALETTE.length, 6);
  assert.equal(new Set(POLITICAL_PALETTE.map(p => p.color)).size, 6, 'all 6 kingdoms have distinct vibrant hues');
  assert.equal(new Set(POLITICAL_PALETTE.map(p => p.pattern)).size, 6, 'all 6 kingdoms have distinct accessible non-hue patterns');
  assert.ok(POLITICAL_HOUSE_COLORS.length >= 6);

  const w = seedWorld();
  initializeGeography(w);
  const p = politicalAtlas(w);
  assert.equal(p.realms.length, 6);
  assert.deepEqual(p.realms.map(r => r.color), REALM_COLORS, 'legacy REALM_COLORS contract preserved');
  assert.deepEqual(p.realms.map(r => r.politicalColor), POLITICAL_PALETTE.map(e => e.color));
  assert.deepEqual(p.realms.map(r => r.pattern), POLITICAL_PALETTE.map(e => e.pattern));
  assert.ok(p.realms.every(r => r.sovereignty === 'lawful'));
  assert.ok(p.provinceGrid?.data, 'provinceGrid accompanies politicalAtlas');
  const pgrid = decodeGrid(p.provinceGrid.data, p.provinceGrid.cols * p.provinceGrid.rows);
  assert.ok(new Set(pgrid).size > 20, 'provinceGrid resolves subordinate provinces across the continent');
});

test('POLITICAL-MAP-101: distinguishes contested (siege) from occupied sovereignty and guards minor besiegers', () => {
  const w = seedWorld();
  initializeGeography(w);
  const minor = Object.values(w.actors).find(a => a.alive && a.kind === 'npc');
  minor.age = 14;
  const adult = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.id !== minor.id && a.age >= 18);

  w.sieges = {'region-3': {id: minor.id, progress: 15, tactic: 'standard'}};
  // the shape realm-wars.js takeRegion actually writes: the holder becomes owner, the sovereign keeps the right
  const r4region = w.regions['region-4'];
  r4region.occupation = {sovereign: r4region.owner, holder: adult.id, captain: adult.id, since: w.day, war: null, stance: 'garrison', consent: 25};
  r4region.owner = adult.id;

  const p = politicalAtlas(w);
  const r3 = p.realms.find(r => r.regions.includes('region-3'));
  const r4 = p.realms.find(r => r.regions.includes('region-4'));
  assert.equal(r3.sovereignty, 'contested');
  assert.equal(r4.sovereignty, 'occupied');
  assert.equal(p.contested[0].besieger, null, 'minor besieger name is never leaked');
  assert.equal(p.occupied[0].region, 'region-4');
  assert.equal(p.occupied[0].occupier, adult.name);
});

test('POLITICAL-MAP-101: subordinate houseOverlay enforces privacy (no concealed heirs, minors, or other players)', () => {
  const w = seedWorld();
  const g = initializeGeography(w);
  const viewerId = 'mccray';
  const provinces = Object.values(g.places).filter(p => p.type === 'province');
  const localProv = provinces.find(p => p.region === w.actors[viewerId].regionId);
  const remoteProv = provinces.find(p => p.region !== w.actors[viewerId].regionId);
  assert.ok(localProv && remoteProv);

  // Local minor holder must remain concealed.
  const minor = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.id !== viewerId);
  minor.age = 13;
  localProv.owner = minor.id;

  // Remote adult NPC holder outside observed regions must remain unconfirmed.
  const remoteNpc = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.id !== minor.id && a.age >= 18);
  remoteProv.owner = remoteNpc.id;

  const houses = houseOverlay(w, viewerId);
  const localEntry = houses.find(h => h.id === localProv.id);
  const remoteEntry = houses.find(h => h.id === remoteProv.id);
  assert.equal(localEntry.holderName, null, 'minor province holder concealed');
  assert.equal(localEntry.holderConfirmed, false);
  assert.equal(remoteEntry.holderName, null, 'unobserved remote province holder unconfirmed');
  assert.equal(remoteEntry.holderLabel, 'Unconfirmed holding');

  // Self-held province IS confirmed.
  localProv.owner = viewerId;
  const selfEntry = houseOverlay(w, viewerId).find(h => h.id === localProv.id);
  assert.equal(selfEntry.holderName, w.actors[viewerId].name);
  assert.equal(selfEntry.holderConfirmed, true);

  // Different shade variations exist within the same kingdom.
  const sameRealmShades = new Set(houses.filter(h => h.region === localProv.region).map(h => h.shadeColor));
  assert.ok(sameRealmShades.size >= 2, 'subordinate provinces produce distinct shades of parent kingdom hue');
  assert.notEqual(shadeHex('#1f8a96', 0.18), shadeHex('#1f8a96', -0.2));
});

test('POLITICAL-MAP-101: view modes, tintPixels patterns, occupied vs contested hatching, outline, and legend', () => {
  assert.deepEqual([...VIEW_MODES], ['terrain', 'political', 'house']);
  assert.equal(initialViewMode('?view=house'), 'house');
  assert.equal(initialViewMode('?view=terrain'), 'terrain');
  assert.equal(initialViewMode('?view=bogus'), 'political');
  assert.equal(initialViewMode(''), 'political');

  // Pattern modulation differs spatially for non-solid patterns.
  assert.ok(new Set(Array.from({length: 12}, (_, x) => patternShade('diagonal', x * 2, 0, 4))).size > 1);
  assert.ok(new Set(Array.from({length: 12}, (_, x) => patternShade('cross', x * 2, 0, 4))).size > 1);
  assert.equal(patternShade('solid', 3, 5, 4), 0);

  // Political vs occupied vs contested pixel stripes are visibly distinct.
  const cols = 8, rows = 4, scale = 4;
  const grid = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) grid[j * cols + i] = i < 4 ? 1 : 2;
  const colors = new Map([[1, hexToRgb('#d99b26')], [2, hexToRgb('#3b6fb6')]]);
  const patterns = new Map([[1, 'diagonal'], [2, 'horizontal']]);
  const pol = tintPixels(grid, cols, rows, colors, new Set(), {scale, mode: 'political', patterns});
  const con = tintPixels(grid, cols, rows, colors, new Set([2]), {scale, mode: 'political', patterns});
  const occ = tintPixels(grid, cols, rows, colors, new Set(), {scale, mode: 'political', patterns, occupied: new Set([2])});
  const sample = (buf, X, Y) => {
    const k = (Y * pol.width + X) * 4;
    return `${buf.px[k]},${buf.px[k + 1]},${buf.px[k + 2]},${buf.px[k + 3]}`;
  };
  assert.notEqual(sample(pol, 22, 8), sample(con, 22, 8), 'contested region differs from lawful political fill');
  assert.notEqual(sample(con, 22, 8), sample(occ, 22, 8), 'occupied region differs from contested siege stripe');

  // Territory outline filters only matching realm/region borders.
  const borders = {type: 'FeatureCollection', features: [
    {type: 'Feature', properties: {kind: 'realm', realms: [1, 2], regions: ['region-0', 'region-1']}, geometry: {type: 'LineString', coordinates: [[0, 0], [1, 1]]}},
    {type: 'Feature', properties: {kind: 'realm', realms: [3, 4], regions: ['region-2', 'region-3']}, geometry: {type: 'LineString', coordinates: [[2, 2], [3, 3]]}},
  ]};
  assert.equal(buildTerritoryOutline(borders, {realmIndex: 1}).features.length, 1);
  assert.equal(buildTerritoryOutline(borders, {regionId: 'region-3'}).features.length, 1);
  assert.equal(buildTerritoryOutline(borders, {}).features.length, 0);

  // Legend rows suppress in terrain mode and list realms in political mode.
  const w = seedWorld();
  const p = politicalAtlas(w);
  assert.equal(accessibleLegendRows(p, 'terrain').length, 0);
  assert.equal(accessibleLegendRows(p, 'political').length, 6);
  assert.equal(accessibleLegendRows(p, 'house', houseOverlay(w, 'mccray')).length, 7);
});
