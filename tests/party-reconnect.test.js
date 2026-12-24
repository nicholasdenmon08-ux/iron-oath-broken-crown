import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('when the live connection comes back, the page looks for what other players asked meanwhile, not only for notices', () => {
  const s = readFileSync(new URL('../notify-ui.js', import.meta.url), 'utf8'), hello = /addEventListener\('hello', (\(\) => \{.+?\})\);/.exec(s)[1];
  const did = [], live = {connected: false, failures: 3}, user = {pollNotices: () => did.push('notices')};
  Function('live', 'auth', 'party', 'return ' + hello)(live, () => user, f => f({checkParty: a => { assert.equal(a, user); did.push('party'); }}))();
  assert.deepEqual(did, ['notices', 'party']); assert.deepEqual(live, {connected: true, failures: 0});
});
