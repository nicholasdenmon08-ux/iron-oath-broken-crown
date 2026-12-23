import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {houseName, houseTitle} from '../house-name.js';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {houseOf} from '../appearance.js';

test('McCray is spelled McCray wherever a house is named, from the folded id or the full one', () => {
  for (const id of ['mcray', 'mccray', 'Mccray', 'House mccray']) assert.equal(houseTitle(id), 'House McCray');
  assert.equal(houseTitle('delmont'), 'House Delmont'); assert.equal(houseName(''), null); assert.equal(houseTitle(null), null); assert.equal(houseName('constructor'), 'Constructor');
  const w = seedWorld(600); initializeGeography(w); assert.equal(houseTitle(houseOf(w.actors.mccray, w)), 'House McCray');
  for (const f of ['inspect-view.js', 'settlement-view.js', 'wardrobe-ui.js', 'wardrobe-flyout.js', 'inspect-ui.js']) assert.ok(!/formatHouse|'House ' \+ h/.test(readFileSync(new URL('../' + f, import.meta.url), 'utf8')), f + ' must not spell houses itself');
});
test('a double click cannot buy twice: one order at a time, and a second copy is named as one', () => {
  const src = readFileSync(new URL('../wardrobe-ui.js', import.meta.url), 'utf8'), act = src.slice(src.indexOf('async function act('), src.indexOf('function cmp('));
  assert.match(act, /if \(busy\) return; busy = true;/); assert.match(act, /finally \{ busy = false; \}/); assert.match(src, /Buy another/); assert.match(act, /io:purse/);
});
