import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

// Operator-assisted recovery end to end: two invited players, one owner. The operator mints a one-time setup link
// for both characters; the owner sets a username and password, signs in, and switches between them.
test('password sign-in, operator setup link and character switching over HTTP', {timeout: 150000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-login-')); let child;
  const listener = net.createServer(); listener.listen(0, '127.0.0.1'); await once(listener, 'listening'); const port = listener.address().port; await new Promise(r => listener.close(r));
  const base = 'http://127.0.0.1:' + port, operator = 'test-operator-secret-123456789-abcdef', worldFile = join(dir, 'world.json');
  async function call(path, body, token) {
    const res = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    return {status: res.status, data: await res.json()};
  }
  async function start() {
    child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', OPERATOR_SECRET: operator, WORLD_FILE: worldFile, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'yes'}, stdio: ['ignore', 'ignore', 'pipe']});
    let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-8000); });
    for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('Server exited ' + child.exitCode + ': ' + stderr); try { if ((await fetch(base)).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
    throw Error('Server did not start: ' + stderr);
  }
  async function stop() { if (child && child.exitCode === null) { const exit = once(child, 'exit'); child.kill(); await exit; } child = null; }
  try {
    await start();
    // Invitation rules unchanged: no invite, no character; no secret, no setup link.
    assert.notEqual((await call('/join', {name: 'Uninvited'})).status, 200);
    assert.equal((await call('/operator/alpha/login-setup', {characters: ['x']})).status, 403);
    assert.equal((await call('/operator/alpha/login-setup', {characters: ['x']}, 'wrong-secret')).status, 403);
    const invite = async () => (await call('/operator/alpha/invite', {}, operator)).data.invite;
    const a = await call('/join', {name: 'Owner One', alphaInvite: await invite(), homeland: 'region-0'});
    const b = await call('/join', {name: 'Owner Two', alphaInvite: await invite(), homeland: 'region-1'});
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    const sa = (await call('/state', undefined, a.data.token)).data, sb = (await call('/state', undefined, b.data.token)).data;
    const accountsBefore = (await call('/operator/alpha/accounts', undefined, operator)).data.length;

    // Login and setup routes never create accounts.
    assert.equal((await call('/login', {login: 'nobody', password: 'whatever whatever'})).data.error, 'Invalid username or password');

    // Operator issues a setup link naming both characters.
    const roster = await call('/operator/alpha/accounts', undefined, operator);
    const one = roster.data.find(x => x.characters.some(c => c.id === sa.actor.id));
    assert.equal(one.hasLogin, false); assert.equal(one.username, null); assert.ok(!('email' in one));
    const issued = await call('/operator/alpha/login-setup', {characters: [sa.actor.id, sb.actor.id]}, operator);
    assert.equal(issued.status, 200); assert.match(issued.data.path, /^\/#setup=[a-f0-9]{64}$/);
    assert.equal(issued.data.accounts.length, 2);

    // Weak or bad input is refused without consuming the link.
    assert.equal((await call('/account/setup', {token: issued.data.setupToken, username: 'owner', password: 'short'})).status, 400);
    const setup = await call('/account/setup', {token: issued.data.setupToken, username: 'Owner', email: 'owner@example.com', password: 'a long enough passphrase', persistent: true});
    assert.equal(setup.status, 200); assert.equal(setup.data.characters.length, 2);
    assert.notEqual((await call('/account/setup', {token: issued.data.setupToken, username: 'owner2', password: 'a long enough passphrase'})).status, 200, 'single use');

    // The old recovery-key sessions are revoked; the new one works.
    assert.equal((await call('/state', undefined, a.data.token)).status, 401);
    assert.equal((await call('/state', undefined, b.data.token)).status, 401);
    assert.equal((await call('/state', undefined, setup.data.token)).status, 200);

    // Wrong password: one generic error.
    const wrong = await call('/login', {login: 'owner', password: 'not the right passphrase'});
    assert.equal(wrong.status, 400); assert.equal(wrong.data.error, 'Invalid username or password');

    // Sign in (email works too), list characters, switch between them.
    const login = await call('/login', {login: 'OWNER@example.com', password: 'a long enough passphrase', persistent: false});
    assert.equal(login.status, 200);
    const view = await call('/account/login', undefined, login.data.token);
    assert.equal(view.data.username, 'owner'); assert.equal(view.data.characters.length, 2);
    const target = view.data.characters.find(c => !c.current);
    const sw = await call('/account/switch', {accountId: target.accountId}, login.data.token);
    assert.equal(sw.status, 200);
    assert.equal((await call('/state', undefined, login.data.token)).status, 401, 'switch rotates the token');
    const after = (await call('/state', undefined, sw.data.token)).data;
    assert.equal(after.actor.id, target.id);
    const before = [sa, sb].find(s => s.actor.id === target.id);
    assert.equal(after.actor.gold, before.actor.gold, 'possessions preserved');

    // A third player's account is never reachable.
    const c = await call('/join', {name: 'Stranger', alphaInvite: await invite(), homeland: 'region-2'});
    const strangerAccount = (await call('/operator/alpha/accounts', undefined, operator)).data.find(x => x.name === 'Stranger').id;
    assert.equal((await call('/account/switch', {accountId: strangerAccount}, sw.data.token)).status, 400);
    assert.equal((await call('/account/switch', {accountId: one.id}, c.data.token)).status, 400);

    // Nothing was duplicated; logins persist across a restart; secrets are not stored in clear.
    assert.equal((await call('/operator/alpha/accounts', undefined, operator)).data.length, accountsBefore + 1);
    await stop(); await start();
    assert.equal((await call('/state', undefined, sw.data.token)).status, 200);
    const raw = await readFile(worldFile, 'utf8');
    assert.ok(!raw.includes('a long enough passphrase')); assert.ok(!raw.includes(issued.data.setupToken)); assert.ok(!raw.includes(sw.data.token));

    // Sign out everywhere ends every session of the login.
    const again = await call('/login', {login: 'owner', password: 'a long enough passphrase', persistent: true});
    assert.equal((await call('/account/signout-all', {}, again.data.token)).status, 200);
    assert.equal((await call('/state', undefined, again.data.token)).status, 401);
    assert.equal((await call('/state', undefined, sw.data.token)).status, 401);
    assert.equal((await call('/state', undefined, c.data.token)).status, 200, 'other players unaffected');
  } finally { await stop(); await rm(dir, {recursive: true, force: true}); }
});
