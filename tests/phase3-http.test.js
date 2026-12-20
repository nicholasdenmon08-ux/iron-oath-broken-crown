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

// Phase III wiring: the society and knowledge systems are reachable over HTTP with the player's session, their
// views appear in /state, and refusals come back as explained 400s (never silent).
test('Phase III over HTTP: /society, /knowledge and their views in /state', {timeout: 120000}, async () => {
  const srv = await startServer({});
  try {
    const j = await (await fetch(srv.base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Scholar Tester', homeland: 'region-1'})})).json();
    const auth = {Authorization: 'Bearer ' + j.token, 'Content-Type': 'application/json'};
    const st = await (await fetch(srv.base + '/state', {headers: auth})).json();
    assert.ok(st.society?.correspondence?.templates?.greeting, 'society view in state');
    assert.ok(st.knowledge?.vocabulary?.fields, 'knowledge view in state');
    assert.ok(typeof st.musicHouse === 'string' || st.musicHouse === null);
    const k = await (await fetch(srv.base + '/knowledge', {headers: auth})).json(); assert.ok(k.vocabulary);
    const lib = await fetch(srv.base + '/knowledge?view=library', {headers: auth}); assert.ok([200, 400].includes(lib.status));
    const bad = await fetch(srv.base + '/society', {method: 'POST', headers: auth, body: JSON.stringify({system: 'correspondence', action: 'send', to: 'nobody', template: 'greeting', choices: {tone: 'warm'}})});
    assert.equal(bad.status, 400); assert.ok((await bad.json()).error.length > 3, 'refusal explains itself');
    const free = await fetch(srv.base + '/society', {method: 'POST', headers: auth, body: JSON.stringify({system: 'correspondence', action: 'send', to: 'rowan', template: 'free', text: 'hello'})});
    assert.equal(free.status, 400, 'no free-text letters');
    assert.equal((await fetch(srv.base + '/knowledge', {})).status, 401);
  } finally { await srv.stop(); }
});
