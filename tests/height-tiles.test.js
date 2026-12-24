import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heightTilePNG, tilePNG, tileWorkers} from '../atlas-tiles.js';
import {demTilePNG} from '../atlas-dem.js';
test('height tiles are drawn off the server\'s own thread, and are the same picture', async () => {
  let ticks = 0, longest = 0, last = performance.now(); const timer = setInterval(() => { const t = performance.now(); longest = Math.max(longest, t - last); last = t; ticks++; }, 5);
  const asked = [[6, 32, 32], [6, 31, 32], [7, 64, 64], [7, 63, 64], [8, 128, 128], [8, 127, 128]], got = await Promise.all(asked.map(a => heightTilePNG(...a))).finally(() => clearInterval(timer));
  assert.equal(tileWorkers.started, 1, 'six tiles asked for at once start one worker, not six');
  assert.ok(ticks > 5, 'other work ran meanwhile: ' + ticks + ' turns, longest gap ' + Math.round(longest) + ' ms');
  for (const [i, a] of asked.entries()) assert.ok(Buffer.compare(got[i], demTilePNG(...a)) === 0, a.join('/'));
  assert.equal(await heightTilePNG(6, 32, 32), got[0]); // kept, not drawn again
  assert.equal(await heightTilePNG(2, 0, 0), null); assert.equal(await heightTilePNG(9, 0, 0), null);
  const picture = await tilePNG(6, 32, 32); assert.ok(picture.length > 100 && Buffer.compare(picture, got[0]) !== 0); // the two kinds are not mixed up
  assert.ok(!readFileSync(new URL('../server.js', import.meta.url), 'utf8').includes('demTilePNG('));
});
