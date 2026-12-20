import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {createECDH} from 'node:crypto';

// Notifications end to end over HTTP: session-only routes, the SSE ticket flow, preferences, in-game notices and
// acknowledgment, persistence across a restart, and shutdown with a live stream open. No push leaves the machine
// (NOTIFY_PUSH=off): delivery itself is covered with a fake transport in notifications.test.js.
test('notifications, SSE stream tickets and acknowledgment over HTTP', {timeout: 150000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-notify-')); let child;
  const listener = net.createServer(); listener.listen(0, '127.0.0.1'); await once(listener, 'listening'); const port = listener.address().port; await new Promise(r => listener.close(r));
  const base = 'http://127.0.0.1:' + port, operator = 'test-operator-secret-123456789-abcdef', worldFile = join(dir, 'world.json');
  async function call(path, body, token) {
    const res = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    return {status: res.status, data: await res.json().catch(() => null)};
  }
  async function start() {
    child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', OPERATOR_SECRET: operator, WORLD_FILE: worldFile, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'yes', NOTIFY_PUSH: 'off', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: ''}, stdio: ['ignore', 'ignore', 'pipe']});
    let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-8000); });
    for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('Server exited ' + child.exitCode + ': ' + stderr); try { if ((await fetch(base)).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
    throw Error('Server did not start: ' + stderr);
  }
  async function stop() { if (child && child.exitCode === null) { const exit = once(child, 'exit'); child.kill(); await exit; } child = null; }
  // Reads an SSE response until `pattern` appears in the text received so far.
  async function readUntil(reader, state, pattern, ms = 5000) {
    const dec = new TextDecoder(), deadline = Date.now() + ms;
    while (!pattern.test(state.text)) {
      const left = deadline - Date.now(); if (left <= 0) throw Error('timed out waiting for ' + pattern + ' in ' + JSON.stringify(state.text));
      const r = await Promise.race([reader.read(), new Promise(ok => setTimeout(() => ok({timeout: true}), left))]);
      if (r.timeout) continue; if (r.done) throw Error('stream ended before ' + pattern + ': ' + JSON.stringify(state.text));
      state.text += dec.decode(r.value, {stream: true});
    }
    return state.text;
  }
  try {
    await start();
    const invite = async () => (await call('/operator/alpha/invite', {}, operator)).data.invite;
    const a = await call('/join', {name: 'Notified One', alphaInvite: await invite(), homeland: 'region-0'});
    assert.equal(a.status, 200); const token = a.data.token;

    // Without a session: 401 everywhere; the session token itself is not accepted as a stream ticket.
    for (const [path, body] of [['/notify'], ['/events/ticket', {}], ['/notify/prefs', {prefs: {}}], ['/notify/subscribe', {}], ['/notify/test', {}], ['/notify/ack', {id: 'x'}]])
      assert.equal((await call(path, body)).status, 401, path);
    assert.equal((await fetch(base + '/events')).status, 401);
    assert.equal((await fetch(base + '/events?ticket=' + token)).status, 401);

    // Settings view: public VAPID key only.
    const v = await call('/notify', undefined, token);
    assert.equal(v.status, 200); assert.equal(Buffer.from(v.data.vapidPublicKey, 'base64url').length, 65);
    assert.equal(v.data.prefs.push, false); assert.equal(v.data.channels.sms, 'pending approval');
    assert.ok(!JSON.stringify(v.data).includes('privateKey'));
    const world1 = JSON.parse(await readFile(worldFile, 'utf8'));
    assert.equal(world1.notify.vapid.publicKey, v.data.vapidPublicKey, 'generated once and kept in the world store');

    // A live stream: ticket by POST, single use, notices arrive as hints.
    const {data: {ticket}} = await call('/events/ticket', {}, token);
    assert.match(ticket, /^[a-f0-9]{64}$/);
    const stream = await fetch(base + '/events?ticket=' + ticket);
    assert.equal(stream.status, 200); assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    const reader = stream.body.getReader(), sse = {text: ''};
    await readUntil(reader, sse, /event: hello/);
    assert.equal((await fetch(base + '/events?ticket=' + ticket)).status, 401, 'ticket is single-use');

    const sent = await call('/notify/test', {}, token);
    assert.equal(sent.status, 200);
    await readUntil(reader, sse, new RegExp('event: notice\\ndata: \\{"id":"' + sent.data.id + '"'));
    assert.equal((await call('/notify/test', {}, token)).status, 400, 'one test a minute');

    // Preferences: validated, persisted.
    assert.equal((await call('/notify/prefs', {prefs: {timezone: 'Not/AZone'}}, token)).status, 400);
    assert.equal((await call('/notify/prefs', {prefs: {sms: true}}, token)).status, 400);
    const saved = await call('/notify/prefs', {prefs: {timezone: 'Europe/Paris', quiet: {enabled: true, start: '23:00', end: '07:30'}, criticalBreaksQuiet: true, categories: {finance: {routine: true}}}}, token);
    assert.equal(saved.status, 200); assert.equal(saved.data.prefs.timezone, 'Europe/Paris');

    // Subscriptions only for real push services.
    const ua = createECDH('prime256v1'); ua.generateKeys();
    const keys = {p256dh: ua.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url')};
    assert.equal((await call('/notify/subscribe', {subscription: {endpoint: 'https://attacker.example/hook', keys}}, token)).status, 400);
    assert.equal((await call('/notify/subscribe', {subscription: {endpoint: 'https://fcm.googleapis.com/fcm/send/http-test', keys}}, token)).status, 200);
    const v2 = (await call('/notify', undefined, token)).data;
    assert.equal(v2.prefs.push, true); assert.equal(v2.devices.length, 1); assert.ok(!JSON.stringify(v2).includes('http-test'), 'endpoint not echoed');

    // The test notice is an in-game notice until acknowledged; seen, clicked and acknowledged are recorded apart.
    const ns = (await call('/notices', undefined, token)).data;
    assert.ok(ns.some(n => n.id === sent.data.id));
    assert.equal((await call('/notify/seen', {ids: [sent.data.id]}, token)).data.seen, 1);
    assert.deepEqual((await call('/notify/click', {id: sent.data.id, t: '0'.repeat(32)})).data, {ok: false});
    let h = (await call('/notify', undefined, token)).data.history.find(r => r.id === sent.data.id);
    assert.ok(h.seenAt); assert.equal(h.acknowledgedAt, null); assert.equal(h.clickedAt, null);
    assert.equal(h.deliveries.find(d => d.channel === 'push').status, 'suppressed', 'subscribed after the test was sent');
    assert.equal((await call('/notices/read', {id: sent.data.id}, token)).status, 200);
    h = (await call('/notify', undefined, token)).data.history.find(r => r.id === sent.data.id);
    assert.ok(h.acknowledgedAt);
    assert.ok(!(await call('/notices', undefined, token)).data.some(n => n.id === sent.data.id));

    // Shutdown with a live stream open still exits promptly.
    const t0 = Date.now(); await stop();
    assert.ok(Date.now() - t0 < 5000, 'server exited with a stream open');
    await reader.cancel().catch(() => {});

    // Save round-trip: preferences, the subscription, history and the VAPID key survive a restart.
    await start();
    const v3 = (await call('/notify', undefined, token)).data;
    assert.equal(v3.prefs.timezone, 'Europe/Paris'); assert.equal(v3.prefs.criticalBreaksQuiet, true); assert.equal(v3.devices.length, 1);
    assert.equal(v3.vapidPublicKey, v.data.vapidPublicKey);
    assert.ok(v3.history.find(r => r.id === sent.data.id).acknowledgedAt);
    const raw = await readFile(worldFile, 'utf8');
    assert.ok(!raw.includes(ticket), 'stream tickets are never stored');
    assert.equal((await call('/notify/unsubscribe', {id: 'https://fcm.googleapis.com/fcm/send/http-test'}, token)).data.removed, 1);
  } finally { await stop(); await rm(dir, {recursive: true, force: true}); }
});
