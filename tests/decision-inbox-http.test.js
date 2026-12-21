// GET /decisions over HTTP: a session is required, the viewer always gets their own inbox, and any attempt to name
// another character is refused. The client module is served as JavaScript.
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
  const dir = await mkdtemp(join(tmpdir(), 'iron-inbox-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', ...env}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  return {base, async stop() { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }};
}

test('GET /decisions: session required, own inbox only, other viewers refused', {timeout: 120000}, async () => {
  const srv = await startServer({});
  try {
    const post = (path, body) => fetch(srv.base + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    assert.equal((await fetch(srv.base + '/decisions')).status, 401);
    assert.equal((await fetch(srv.base + '/decisions', {headers: {Authorization: 'Bearer ' + 'f'.repeat(64)}})).status, 401);
    const one = await (await post('/join', {name: 'Inbox Tester', homeland: 'region-1'})).json();
    const two = await (await post('/join', {name: 'Other Tester', homeland: 'region-1'})).json();
    const auth = t => ({headers: {Authorization: 'Bearer ' + t}});
    const r = await fetch(srv.base + '/decisions', auth(one.token));
    assert.equal(r.status, 200);
    const v = await r.json();
    assert.ok(Array.isArray(v.items)); assert.equal(v.count, v.items.length); assert.equal(typeof v.day, 'number');
    const me = (await (await fetch(srv.base + '/state', auth(one.token))).json()).actor.id;
    const other = (await (await fetch(srv.base + '/state', auth(two.token))).json()).actor.id;
    assert.notEqual(me, other);
    for (const q of ['actor', 'viewer', 'id', 'character'])
      assert.equal((await fetch(srv.base + '/decisions?' + q + '=' + encodeURIComponent(other), auth(one.token))).status, 403, q);
    assert.equal((await fetch(srv.base + '/decisions?actor=' + encodeURIComponent(me), auth(one.token))).status, 200, 'naming yourself is allowed');
    const js = await fetch(srv.base + '/decision-inbox-client.js');
    assert.equal(js.status, 200); assert.match(js.headers.get('content-type'), /javascript/);
    assert.match(await js.text(), /export async function mountDecisionInbox/);
  } finally { await srv.stop(); }
});
