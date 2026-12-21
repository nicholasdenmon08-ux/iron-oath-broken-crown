import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
async function startServer(env) {
  const dir = await mkdtemp(join(tmpdir(), 'iron-atlas-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', ...env}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  return {base, async stop() { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }};
}
const operator = 'test-operator-secret-123456789-abcdef';

test('atlas HTTP: PNG raster, lite terrain, authenticated live feed and QA clock', {timeout: 120000}, async () => {
  const srv = await startServer({OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes'});
  try {
    const png = await fetch(srv.base + '/atlas/raster.png?w=750');
    assert.equal(png.status, 200); assert.equal(png.headers.get('content-type'), 'image/png');
    const bytes = new Uint8Array(await png.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 4)], [137, 80, 78, 71]);
    const lite = await (await fetch(srv.base + '/atlas/terrain?lite=1')).json();
    assert.equal(lite.lite, true); assert.ok(lite.rivers.features.length > 0); assert.equal(lite.terrain, undefined);
    for (const f of ['/atlas-client.js', '/integration-ui.js']) { const r = await fetch(srv.base + f); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); }
    assert.equal((await fetch(srv.base + '/atlas/live')).status, 401);
    // split road network (lane #23 increment 4): trunk roads in the main payload, tracks and trails per cell
    const netMain = await fetch(srv.base + '/atlas/network'); assert.equal(netMain.status, 200); assert.match(netMain.headers.get('cache-control'), /public/);
    const nm = await netMain.json(); assert.ok(nm.local.cells.length > 0); assert.ok(nm.roads.features.every(f => f.properties.cls === 'highway' || f.properties.cls === 'road'));
    const [cx, cy] = nm.local.cells[0].cell, cellRes = await fetch(srv.base + nm.local.url.replace('{cx}', cx).replace('{cy}', cy));
    assert.equal(cellRes.status, 200); assert.match(cellRes.headers.get('cache-control'), /public/);
    const local = await cellRes.json(); assert.deepEqual(local.cell, [cx, cy]); assert.ok(local.roads.features.length > 0 && local.roads.features.every(f => f.properties.cls === 'track' || f.properties.cls === 'trail'));
    for (const bad of ['', '?cell=x', '?cell=1', '?cell=-1,2', '?cell=100,1']) assert.equal((await fetch(srv.base + '/atlas/network/local' + bad)).status, 400, bad);
    const joined = await (await fetch(srv.base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Atlas Tester', homeland: 'region-1'})})).json();
    assert.ok(joined.token);
    const auth = {Authorization: 'Bearer ' + joined.token};
    const live = await (await fetch(srv.base + '/atlas/live', {headers: auth})).json();
    assert.equal(live.political.realms.length, 6); assert.ok(Array.isArray(live.items));
    const again = await (await fetch(srv.base + '/atlas/live?signature=' + live.political.signature, {headers: auth})).json();
    assert.equal(again.political, null, 'unchanged borders are not resent');
    const map = await fetch(srv.base + '/map', {headers: {...auth, 'Accept-Encoding': 'gzip'}});
    assert.equal(map.status, 200); assert.ok((await map.json()).settlements.length > 2000);
    // QA clock: operator only.
    const advance = (headers, days) => fetch(srv.base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify({days})});
    assert.equal((await advance(auth, 1)).status, 403);
    assert.equal((await advance({Authorization: 'Bearer ' + operator}, 99)).status, 400);
    const adv = await advance({Authorization: 'Bearer ' + operator}, 2);
    assert.equal(adv.status, 200); assert.equal((await adv.json()).day, 2);
    const state = await (await fetch(srv.base + '/state', {headers: auth})).json();
    assert.equal(state.day, 2); assert.ok(Array.isArray(state.institutions));
  } finally { await srv.stop(); }
});

test('QA clock is disabled unless explicitly enabled', {timeout: 60000}, async () => {
  const srv = await startServer({OPERATOR_SECRET: operator});
  try {
    const r = await fetch(srv.base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days: 1})});
    assert.equal(r.status, 403);
  } finally { await srv.stop(); }
});
