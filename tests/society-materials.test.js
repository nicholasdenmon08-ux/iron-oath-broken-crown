import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {economicTick, marketPrice} from '../economy.js';
import {MATERIALS, COMPONENTS, resolveMaterial, componentInputs, materialsTick, setMaterialsEnabled, regionalStock, materialsView} from '../society-materials.js';

test('stable material and component IDs; rock resolves to stone', () => {
  assert.deepEqual(Object.keys(MATERIALS), ['wood', 'iron', 'straw', 'stone']);
  assert.equal(resolveMaterial('rock'), 'stone');
  assert.equal(resolveMaterial('gold'), null);
  for (const c of Object.values(COMPONENTS)) for (const m of Object.keys(c.inputs)) assert.ok(MATERIALS[m], c.id + ' uses known materials');
  assert.deepEqual(componentInputs('thatch-roof'), {straw: 6, wood: 1});
});

test('zero impact by default: disabled tick changes nothing and markets never gain straw/stone', () => {
  const w = seedWorld(600);
  w.day = 7;
  const markets = JSON.stringify(Object.values(w.regions).map(r => r.market));
  materialsTick(w);
  assert.deepEqual(w.society.materials.stock, {});
  assert.equal(JSON.stringify(Object.values(w.regions).map(r => r.market)), markets);
  setMaterialsEnabled(w, true);
  const prices = Object.values(w.regions).map(r => ['food', 'wood', 'iron'].map(g => marketPrice(r, g)));
  materialsTick(w);
  const r0 = regionalStock(w, 'region-0');
  assert.ok(r0.straw > 0 && r0.stone > 0);
  for (const r of Object.values(w.regions)) { assert.ok(!('straw' in r.market) && !('stone' in r.market)); }
  assert.deepEqual(Object.values(w.regions).map(r => ['food', 'wood', 'iron'].map(g => marketPrice(r, g))), prices);
  materialsTick(w);
  assert.equal(regionalStock(w, 'region-0').straw, r0.straw, 'idempotent within a day');
  w.day++; economicTick(w);
  assert.equal(materialsView(w, 'npc-0-1').local.straw, r0.straw);
});
