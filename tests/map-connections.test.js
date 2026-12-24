import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('the map leaves connections free for orders on HTTP/1.1, and keeps its full number on HTTP/2 and 3', () => {
  const s = readFileSync(new URL('../atlas-client.js', import.meta.url), 'utf8'), f = Function('return ' + /export const tileRequests = (.+);/.exec(s)[1])();
  for (const p of ['h2', 'h3', 'h3-29']) assert.equal(f(p), 16); for (const p of ['http/1.1', '', undefined]) assert.ok(f(p) < 6 && f(p) > 0);
  assert.match(s, /setMaxParallelImageRequests\?\.\(tileRequests\(/);
});
