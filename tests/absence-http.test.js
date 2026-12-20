// The Right of Absence over HTTP: presence is recorded server-side from authenticated requests, every absence
// route needs a session, and a player can only ever set their own orders.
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
  const dir = await mkdtemp(join(tmpdir(), 'iron-absence-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', ...env}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  return {base, async stop() { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }};
}

test('absence routes: 401 without a session, presence recorded, own orders only, vacation rules enforced', {timeout: 120000}, async () => {
  const srv = await startServer({});
  try {
    const post = (path, body, headers = {'Content-Type': 'application/json'}) => fetch(srv.base + path, {method: 'POST', headers, body: JSON.stringify(body)});
    for (const path of ['/absence/orders', '/absence/vacation', '/absence/delegate', '/absence/council', '/absence/exile']) assert.equal((await post(path, {})).status, 401, path);
    assert.equal((await fetch(srv.base + '/absence')).status, 401);
    assert.equal((await fetch(srv.base + '/absence', {headers: {Authorization: 'Bearer ' + 'f'.repeat(64)}})).status, 401);

    const join1 = await (await post('/join', {name: 'Absent Tester', homeland: 'region-1'})).json();
    const join2 = await (await post('/join', {name: 'Other Tester', homeland: 'region-1'})).json();
    const auth = t => ({Authorization: 'Bearer ' + t, 'Content-Type': 'application/json'});
    const v = await (await fetch(srv.base + '/absence', {headers: auth(join1.token)})).json();
    assert.equal(v.presence.state, 'active', 'the request itself is recorded as activity');
    assert.equal(v.protected, false); assert.match(v.rightOfAbsence, /cannot be killed/);
    assert.equal(v.rules.competitiveRemoval, false, 'off by default');
    assert.deepEqual(v.orders, {military: 'hold', economic: 'trade', household: 'maintain'});

    const ok = await post('/absence/orders', {military: 'retreat', economic: 'pause', household: 'provide', actor: 'someone-else'}, auth(join1.token));
    assert.equal(ok.status, 200);
    const mine = await (await fetch(srv.base + '/absence', {headers: auth(join1.token)})).json();
    const theirs = await (await fetch(srv.base + '/absence', {headers: auth(join2.token)})).json();
    assert.equal(mine.orders.military, 'retreat');
    assert.equal(theirs.orders.military, 'hold', 'one player cannot set another\'s orders');
    assert.equal((await post('/absence/orders', {military: 'invade'}, auth(join1.token))).status, 400);

    assert.equal((await post('/absence/vacation', {days: 99}, auth(join1.token))).status, 400);
    assert.equal((await post('/absence/vacation', {days: 3}, auth(join1.token))).status, 200);
    const after = await (await fetch(srv.base + '/absence', {headers: auth(join1.token)})).json();
    assert.equal(after.vacation.status, 'scheduled');
    assert.equal((await post('/absence/vacation', {action: 'end'}, auth(join1.token))).status, 200);
    const council = await post('/absence/council', {action: 'openReview', sovereign: 'crown-0'}, auth(join1.token));
    assert.equal(council.status, 400); assert.ok((await council.json()).error);
  } finally { await srv.stop(); }
});
