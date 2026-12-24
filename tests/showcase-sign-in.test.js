import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('the detailed castle finds the sign-in of a player who did not choose to stay signed in, and prefers this tab\'s', () => {
  const s = readFileSync(new URL('../dev/slice/delmont-showcase.js', import.meta.url), 'utf8'), expr = /^const token = (.+);$/m.exec(s)[1];
  const store = o => ({getItem: k => o[k] ?? null}), read = (tab, kept) => Function('sessionStorage', 'localStorage', 'return ' + expr)(store(tab), store(kept));
  assert.equal(read({token: 'tab'}, {}), 'tab'); assert.equal(read({}, {token: 'kept'}), 'kept');
  assert.equal(read({token: 'tab'}, {token: 'another account'}), 'tab'); assert.equal(read({}, {}), '');
});
