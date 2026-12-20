// Decisiveness bounds over seeded AI battles (scripts/tactical-balance.mjs has the full sweep). A clearly stronger
// or better-led side usually wins, routs end most battles before night, close matches can still go either way or
// draw, and every battle conserves its men.
import test from 'node:test'; import assert from 'node:assert/strict';
import {measure} from '../scripts/tactical-balance.mjs';
test('outcome distribution across force ratios, terrains, compositions and leadership', () => {
  const m = measure(2);
  for (const b of Object.values(m)) assert.ok(b.conserved);
  const even = m['ratio 1'];
  assert.ok(even.weakWin >= 20 && even.strongWin >= 20, 'an even match can go either way: ' + JSON.stringify(even));
  assert.ok(even.draw <= 35, 'few even matches stall into draws: ' + JSON.stringify(even));
  assert.ok(m['ratio 1.3'].strongWin >= 75 && m['ratio 1.3'].weakWin <= 10);
  assert.ok(m['ratio 1.6'].strongWin >= 85 && m['ratio 1.6'].weakWin <= 5);
  assert.ok(m['ratio 2'].strongWin >= 95);
  assert.ok(m['led 80 vs 50 at 1:1'].strongWin > m['led 80 vs 50 at 1:1'].weakWin, 'leadership matters');
  const ratios = ['ratio 1', 'ratio 1.3', 'ratio 1.6', 'ratio 2'].map(k => m[k]);
  assert.ok(ratios.reduce((n, b) => n + b.nightfall, 0) / ratios.length <= 20, 'most battles end before nightfall');
});
