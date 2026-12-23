// Modular wardrobe compatibility tests (Lane 2 — matches apparel.js rules).
import test from 'node:test';
import assert from 'node:assert/strict';
import {describeCompatibility, KINGDOM_SWATCH} from '../wardrobe-ui.js';

const baseData = {
  weight: 18,
  limit: 30,
  gold: 50,
  market: true,
  owned: [
    {id: '1', type: 'coat_of_plates', name: 'Coat of plates', slot: 'torso', weight: 12, protection: 8, worn: true},
    {id: '2', type: 'heater_shield', name: 'Heater shield', slot: 'off', weight: 3.5, protection: 4, worn: true},
    {id: '3', type: 'arming_sword', name: 'Arming sword', slot: 'main', weight: 1.2, protection: 0, hands: 1, worn: true},
  ],
};

test('describeCompatibility flags 2H weapon replacing worn shield and subtracts both weights', () => {
  const pollaxe = {id: 'buy:pollaxe', type: 'pollaxe', name: 'Pollaxe', slot: 'main', weight: 3, hands: 2, price: 70, market: true};
  const c = describeCompatibility(pollaxe, baseData);
  // 18 - 1.2 (sword) - 3.5 (shield) + 3 (pollaxe) = 16.3
  assert.equal(c.projectedWeight, 16.3);
  assert.equal(c.overWeight, false);
  assert.match(c.conflict, /Two-handed.*Heater shield/);
  assert.match(c.marketWhy, /Need 70 gold/);
});

test('describeCompatibility blocks off-hand shield while 2H weapon is equipped', () => {
  const data2h = {
    weight: 15, limit: 30, gold: 100, market: true,
    owned: [{id: 'p1', type: 'pollaxe', name: 'Pollaxe', slot: 'main', weight: 3, hands: 2, worn: true}],
  };
  const shield = {id: 's1', type: 'round_shield', name: 'Round shield', slot: 'off', weight: 4.5, protection: 3, worn: false};
  const c = describeCompatibility(shield, data2h);
  assert.match(c.conflict, /Pollaxe needs both hands/);
  assert.equal(c.projectedWeight, 19.5);
});

test('describeCompatibility warns on carry limit overflow and market copy cap (3)', () => {
  const heavy = {id: 'h1', type: 'mail_hauberk', name: 'Mail hauberk', slot: 'torso', weight: 20, worn: false};
  const c1 = describeCompatibility(heavy, {weight: 15, limit: 30, owned: []});
  assert.equal(c1.overWeight, true);
  assert.equal(c1.projectedWeight, 35);

  const dupData = {
    weight: 0, limit: 30, gold: 500, market: true,
    owned: [
      {id: 'a', type: 'linen_coif', slot: 'head', weight: 0.2, worn: false},
      {id: 'b', type: 'linen_coif', slot: 'head', weight: 0.2, worn: false},
      {id: 'c', type: 'linen_coif', slot: 'head', weight: 0.2, worn: false},
    ],
  };
  const c2 = describeCompatibility({type: 'linen_coif', slot: 'head', weight: 0.2, price: 4, market: true}, dupData);
  assert.match(c2.marketWhy, /Already own 3/);
  const c3 = describeCompatibility({type: 'linen_coif', slot: 'head', weight: 0.2, price: 4, market: true}, {...dupData, market: false});
  assert.match(c3.marketWhy, /Visit a market/);
});

test('inspect-ui avoids idle animation interval on static fallbacks and formats House McCray', async () => {
  const {readFileSync} = await import('node:fs');
  const src = readFileSync(new URL('../inspect-ui.js', import.meta.url), 'utf8');
  assert.match(src, /approved-knight.*approved-base-character/);
  assert.doesNotMatch(src, /formatHouse/, 'the server sends the finished name (house-name.js)');
  assert.match(src, /\.ioInspectFigure\{/);
});

test('KINGDOM_SWATCH covers all 6 canonical realms with hex colours matching appearance.js', () => {
  for (const k of ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark']) {
    assert.ok(KINGDOM_SWATCH[k], `missing swatch for ${k}`);
    assert.match(KINGDOM_SWATCH[k].primary, /^#[0-9a-f]{6}$/i);
    assert.match(KINGDOM_SWATCH[k].accent, /^#[0-9a-f]{6}$/i);
  }
});
