// Lane #57: P0 soft-lock (a DOM way out that never depends on the canvas) and interior framing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const client = read('settlement-client.js');

test('P0: a persistent DOM "Return to the streets" control sits outside the canvas, stage and panel', () => {
  assert.match(client, /<div class="ioTownHead"><\/div><div class="ioTownReturn"><\/div><div class="ioTownStage"/, 'its own container, before the stage');
  assert.match(client, /renderReturn\(\); \/\/ P0/, 'refreshed on every load (mount, reload, refresh), before the unchanged-view early return');
  const fn = client.slice(client.indexOf('function returnToStreets'), client.indexOf('function renderReturn') + 500);
  assert.match(fn, /if \(venue\) \{ returnTo = venue\.id; return api\('\/personal-travel', \{destination: view\.place\.id\}\); \} return leaveBuilding\(\)/, 'venue: the existing /personal-travel exit; building: the local step-out, no server call');
  assert.match(fn, /const key = venue \? 'v:' \+ venue\.id : inside \? 'i:' \+ inside\.id : null/, 'shown in a venue or a building only');
});

test('P0: the "Scene could not be drawn" card carries the same exit next to Retry', () => {
  const card = client.slice(client.indexOf("textContent: 'Retry'"), client.indexOf('function addPerson'));
  assert.match(card, /\(venue \|\| inside\) && !card\.querySelector\('\.ioTownCardReturn'\)\) actionButton\(card, 'Return to the streets of '[^)]*returnToStreets\(\)/);
});

test('P0: no new endpoint: the only routes used by the exit are the ones the "Leave" item already used', () => {
  const posts = [...client.matchAll(/api\('(\/personal-travel)'/g)].length;
  assert.ok(posts >= 3, 'the list item, the panel and the persistent control all use /personal-travel');
  assert.ok(!/teleport|\/leave-venue|\/exit-venue/.test(client));
});

test('cache keys: the module that imports settlement-client names its new version', () => {
  assert.match(read('integration-ui.js'), /settlement-client\.js\?v=61/);
});
