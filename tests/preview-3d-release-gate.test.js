// The only path to 3D in a release: a server flag plus a named allowlist. Everyone else stays in 2D and loads no 3D code.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {startServer} from './support/isolated-server.mjs';
import {preview3dAllowed} from '../preview-3d-gate.js';
import {resolveSettlementEntry, SUPPORTED_3D_SETTLEMENTS} from '../settlement-3d-entry.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('the gate is shut unless the flag and an allowlist both name the caller', () => {
  const who = {accountId: 'acc', actorId: 'me'};
  for (const env of [{}, {IRON_OATH_PREVIEW_3D: '1'}, {PREVIEW_3D_ACTORS: 'me'}, {IRON_OATH_PREVIEW_3D: '0', PREVIEW_3D_ACTORS: 'me'}, {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'someone-else'}]) assert.equal(preview3dAllowed(env, who), false, JSON.stringify(env));
  assert.equal(preview3dAllowed({IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'me'}, {}), false);
  assert.equal(preview3dAllowed({IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'me'}, who), true);
  const placeId = [...SUPPORTED_3D_SETTLEMENTS][0].id ?? [...SUPPORTED_3D_SETTLEMENTS][0];
  assert.equal(resolveSettlementEntry({state: {}, placeId}).mode, '2d'); assert.equal(resolveSettlementEntry({state: {preview3d: false}, placeId}).mode, '2d');
});

test('the page reaches the 3D module only when the server allows it, and the module asks before loading three', () => {
  const dir = new URL('../', import.meta.url);
  const importers = readdirSync(dir).filter(f => /\.(js|html|mjs)$/.test(f) && f !== 'server.js' && /import\([^)]*settlement-3d-entry|from '\.\/settlement-3d-entry/.test(read(f)));
  assert.deepEqual(importers, ['integration-ui.js']);
  const page = read('integration-ui.js'); assert.equal(page.split("import('./settlement-3d-entry").length, 2, 'one import');
  const guard = page.indexOf('if (!ctx.s?.preview3d) return;'); assert.ok(guard > 0 && guard < page.indexOf("import('./settlement-3d-entry") && page.indexOf("import('./settlement-3d-entry") - guard < 200);
  const entry = read('settlement-3d-entry.js'), config = entry.indexOf("fetch('/preview/delmont-3d/config'"), three = entry.indexOf("import('/vendor/three/");
  assert.ok(config > 0 && three > config && entry.slice(config, three).includes('if (!cfgRes.ok) throw'));
});

test('a real server refuses by default, and allows only the named player when switched on', {timeout: 180000}, async () => {
  const off = await startServer({IRON_OATH_PREVIEW_3D: '', PREVIEW_3D_ACTORS: '', PREVIEW_3D_ACCOUNTS: ''});
  let token, actorId;
  try {
    assert.notEqual((await off.call('/preview/delmont-3d/config')).status, 200);
    token = await off.join('Gate Tester'); const state = (await off.call('/state', {token})).data; actorId = state.actor.id;
    assert.equal(state.preview3d, false);
    for (const path of ['config', 'models', 'delmont.js', '']) assert.equal((await off.call('/preview/delmont-3d/' + path, {token})).status, 404, path);
  } finally { await off.stop({keep: true}); }
  const flags = {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: actorId}, away = await startServer(flags, {dir: off.dir});
  try { // allowed, but still in the kingdom they were born in: the server itself refuses the scene
    const there = (await away.call('/state', {token})).data; assert.equal(there.preview3d, true); assert.notEqual(there.whereabouts.place?.id, 'region-5-p0-c0-f0-fort');
    for (const path of ['config', 'models']) assert.equal((await away.call('/preview/delmont-3d/' + path, {token})).status, 409, path);
  } finally { await away.stop({keep: true}); }
  const file = off.dir + '/world.json', w = JSON.parse(readFileSync(file, 'utf8')); w.actors[actorId].regionId = 'region-5'; (w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).locations[actorId] = 'region-5-p0-c0-f0-fort'; writeFileSync(file, JSON.stringify(w));
  const on = await startServer(flags, {dir: off.dir});
  try {
    assert.equal((await on.call('/state', {token})).data.preview3d, true); assert.equal((await on.call('/preview/delmont-3d/config', {token})).status, 200);
    const other = {token: await on.join('Other Tester')}; assert.equal((await on.call('/state', {token: other.token})).data.preview3d, false); assert.equal((await on.call('/preview/delmont-3d/config', {token: other.token})).status, 404);
    assert.notEqual((await on.call('/preview/delmont-3d/config')).status, 200);
  } finally { await on.stop(); }
});

test('the settlement page follows the last place chosen, however the module downloads finish', () => {
  const page = read('integration-ui.js'), body = page.slice(page.indexOf('const render = async (placeId'), page.indexOf('host.ioRender = render;'));
  assert.match(page, /^let choice = 0;/m, 'one counter for the page, not one per visit'); assert.match(body, /const mine = \+\+choice;/);
  for (const m of body.matchAll(/await import\([^)]*\);(.{0,40})/g)) assert.match(m[1], /if \(mine !== choice\) return;/, 'every module load is followed by the check');
});
