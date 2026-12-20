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

// Section 12 (2026-12-20): a signed-in player has a personal request budget (300/min) instead of sharing a 60/min
// per-address bucket; forged tokens get no budget of their own; a 429 says when to retry. Behind Railway's proxy
// the right-most X-Forwarded-For entry (the one the proxy appends) identifies the client.
test('rate limits: per-account budget, forged tokens refused, Retry-After, proxy-aware address', {timeout: 120000}, async () => {
  const srv = await startServer({RAILWAY_ENVIRONMENT: 'test'});
  try {
    const join = await (await fetch(srv.base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.9'}, body: JSON.stringify({name: 'Rate Tester', homeland: 'region-1'})})).json();
    const auth = {Authorization: 'Bearer ' + join.token, 'X-Forwarded-For': '10.0.0.1'};
    const statuses = await Promise.all(Array.from({length: 120}, () => fetch(srv.base + '/state', {headers: auth}).then(r => r.status)));
    assert.equal(statuses.filter(s => s === 429).length, 0, 'a playing account is not throttled at 120 requests a minute');
    const forged = []; for (let i = 0; i < 70; i++) forged.push(await fetch(srv.base + '/state', {headers: {Authorization: 'Bearer forged-' + i, 'X-Forwarded-For': 'spoofed-' + i + ', 10.0.0.2'}}));
    const limited = forged.filter(r => r.status === 429);
    assert.ok(limited.length >= 9, 'forged tokens and a spoofed left-most address share one address budget');
    assert.equal(limited[0].headers.get('retry-after'), '5');
    assert.equal((await limited[0].json()).retryAfter, 5);
    assert.notEqual((await fetch(srv.base + '/state', {headers: {'X-Forwarded-For': '10.0.0.3'}})).status, 429, 'another client keeps its own budget');
  } finally { await srv.stop(); }
});

test('cinematic routes are wired: public manifest, client modules, portraits need a signed-in viewer', {timeout: 120000}, async () => {
  const srv = await startServer({});
  try {
    const m = await fetch(srv.base + '/cinematic/manifest.json'); assert.equal(m.status, 200);
    assert.ok(typeof (await m.json()) === 'object');
    for (const f of ['/cinematic-ui.js', '/cinematic-assign.js']) assert.equal((await fetch(srv.base + f)).status, 200);
    assert.notEqual((await fetch(srv.base + '/cinematic/portrait/mccray')).status, 200, 'no portrait without a session');
    assert.equal((await fetch(srv.base + '/cinematic/f/../../server.js')).status >= 400, true, 'no path traversal');
  } finally { await srv.stop(); }
});

// The HD flagship town loads ~110 baked sprites (2x or 1x colour + shadow layers) in one burst: they are static art
// under the static budget, so a phone reload right after a desktop visit is never refused with 429.
test('baked kit sprites count as static assets for rate limiting', async () => {
  const srv = await startServer({});
  try {
    const m = await (await fetch(srv.base + '/assets/baked/westmark/manifest.json')).json();
    const files = m.sprites.flatMap(s => [s.file, s.mobile?.file, s.shadow?.file].filter(Boolean)).slice(0, 180);
    assert.ok(files.length >= 150);
    const codes = [];
    for (const f of files) { const r = await fetch(srv.base + '/assets/baked/westmark/' + f + '?v=t'); codes.push(r.status); await r.arrayBuffer(); }
    assert.deepEqual([...new Set(codes)], [200]);
  } finally { await srv.stop(); }
});
