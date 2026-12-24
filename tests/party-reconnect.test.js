import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('when the live connection comes back, the page looks for what other players asked meanwhile, not only for notices', () => {
  const s = readFileSync(new URL('../notify-ui.js', import.meta.url), 'utf8'), hello = /addEventListener\('hello', (\(\) => \{.+?\})\);/.exec(s)[1];
  const did = [], live = {connected: false, failures: 3}, user = {pollNotices: () => did.push('notices')};
  Function('live', 'auth', 'party', 'return ' + hello)(live, () => user, f => f({checkParty: a => { assert.equal(a, user); did.push('party'); }}))();
  assert.deepEqual(did, ['notices', 'party']); assert.deepEqual(live, {connected: true, failures: 0});
});
test('the live connection is tried again soon after a restart, and less and less if the server stays away', () => {
  const s = readFileSync(new URL('../notify-ui.js', import.meta.url), 'utf8'), wait = Function('return ' + /export const retryWait = (.+);/.exec(s)[1])();
  const waits = Array.from({length: 40}, (_, i) => wait(i + 1)); let total = 0; const at = waits.map(x => total += x);
  for (let down = 0; down < 60; down++) assert.ok(at.find(t => t >= down) - down <= 15, 'server away ' + down + ' s'); // never more than 15 s after it is back
  assert.ok(waits.every((x, i) => x > 0 && x <= 300 && (!i || x >= waits[i - 1]))); assert.equal(waits.at(-1), 300); assert.ok(at.filter(t => t <= 60).length <= 15); // well under the 30 a minute the server allows
});
