import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH, createPublicKey, verify} from 'node:crypto';
import {encryptPayload, decryptPayload, vapidJWT, vapidKeys, generateVapidKeys, allowedEndpoint, sendPush, b64u} from '../webpush.js';
import {notify, notifyActor, setPrefs, prefsOf, inQuietHours, quietEndsAt, localMinutes, nextDigestAt, subscribe, unsubscribe, dispatch, acknowledge, acknowledgment,
  markSeen, recordClick, notifyView, inGameNotices, pushPayload, scanCritical, sendTest, backoff, MAX_ATTEMPTS, registerKind, KINDS, PUSH_TEXT, state} from '../notifications.js';
import {notices, acknowledge as acknowledgeNotice} from '../release-notices.js';

// RFC 8291 Appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};

test('aes128gcm encryption matches the RFC 8291 test vector and decrypts', () => {
  const out = encryptPayload(RFC.plaintext, {p256dh: RFC.uaPublic, auth: RFC.auth}, {salt: RFC.salt, serverPrivateKey: RFC.asPrivate});
  assert.equal(b64u(out), RFC.body);
  assert.equal(decryptPayload(Buffer.from(RFC.body, 'base64url'), RFC.uaPrivate, RFC.auth).toString(), RFC.plaintext);
  // Fresh salt and key per message: two encryptions differ but both decrypt.
  const a = encryptPayload('hi', {p256dh: RFC.uaPublic, auth: RFC.auth}), b = encryptPayload('hi', {p256dh: RFC.uaPublic, auth: RFC.auth});
  assert.notEqual(b64u(a), b64u(b));
  assert.equal(decryptPayload(a, RFC.uaPrivate, RFC.auth).toString(), 'hi');
  assert.throws(() => encryptPayload('x'.repeat(5000), {p256dh: RFC.uaPublic, auth: RFC.auth}), /too large/);
  assert.throws(() => encryptPayload('x', {p256dh: 'AAAA', auth: RFC.auth}), /subscription key/);
});

test('VAPID: ES256 JWT with the endpoint origin as audience, verifiable with the public key', () => {
  const w = {}, now = Date.UTC(2026, 11, 20, 12);
  const v = vapidKeys(w, {});
  assert.equal(v.source, 'world'); assert.equal(v.generated, true);
  assert.equal(vapidKeys(w, {}).generated, false, 'kept in the world store, generated only once');
  assert.equal(Buffer.from(v.publicKey, 'base64url').length, 65);
  const header = v.authorization('https://fcm.googleapis.com/fcm/send/abc', now);
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(header);
  assert.ok(m); assert.equal(m[2], v.publicKey);
  const [h, c, s] = m[1].split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), {typ: 'JWT', alg: 'ES256'});
  const claims = JSON.parse(Buffer.from(c, 'base64url'));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.ok(claims.exp > now / 1000 && claims.exp <= now / 1000 + 86400);
  assert.match(claims.sub, /^(mailto:|https:)/);
  const pub = Buffer.from(v.publicKey, 'base64url');
  const key = createPublicKey({key: {kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33))}, format: 'jwk'});
  assert.equal(Buffer.from(s, 'base64url').length, 64, 'raw r||s signature');
  assert.ok(verify('sha256', Buffer.from(h + '.' + c), {key, dsaEncoding: 'ieee-p1363'}, Buffer.from(s, 'base64url')));
  assert.throws(() => vapidJWT('https://x', {privateKey: null, subject: 'mailto:a@b'}, now, 90000), /24 hours/);
  // Environment keys take precedence and are never written to the world; mismatched pairs are refused.
  const env = generateVapidKeys(), w2 = {};
  assert.equal(vapidKeys(w2, {VAPID_PUBLIC_KEY: env.publicKey, VAPID_PRIVATE_KEY: env.privateKey}).source, 'env');
  assert.equal(w2.notify, undefined);
  assert.throws(() => vapidKeys({}, {VAPID_PUBLIC_KEY: env.publicKey, VAPID_PRIVATE_KEY: generateVapidKeys().privateKey}), /do not match/);
  // The private key never appears in what a client sees.
  const world = mkWorld(); const pk = vapidKeys(world, {});
  const view = JSON.stringify(notifyView(world, 'acc-a', {vapidPublicKey: pk.publicKey}));
  assert.ok(!view.includes(world.notify.vapid.privateKey));
  assert.ok(!JSON.stringify(pk).includes(world.notify.vapid.privateKey));
});

test('only real push services are contacted', () => {
  assert.ok(allowedEndpoint('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(allowedEndpoint('https://web.push.apple.com/abc'));
  assert.ok(allowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'));
  assert.ok(!allowedEndpoint('http://fcm.googleapis.com/x'));
  assert.ok(!allowedEndpoint('https://evil.example/fcm.googleapis.com'));
  assert.ok(!allowedEndpoint('https://fcm.googleapis.com.evil.example/x'));
  assert.ok(!allowedEndpoint('https://127.0.0.1/x'));
  assert.ok(!allowedEndpoint('https://user:pw@fcm.googleapis.com/x'));
  assert.ok(allowedEndpoint('https://push.test.example/x', {NOTIFY_PUSH_HOSTS: 'push.test.example'}));
});

test('sendPush sets the Web Push headers and maps push-service answers', async () => {
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const sub = {endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: {p256dh: b64u(ua.getPublicKey()), auth: b64u(Buffer.alloc(16, 7))}};
  const vapid = vapidKeys({}, {}); let seen;
  const fake = status => async (url, init) => { seen = {url, init}; return {status, headers: {get: k => k === 'retry-after' ? '120' : null}}; };
  const ok = await sendPush(sub, {title: 't'}, {vapid, ttl: 60, urgency: 'high', fetchImpl: fake(201)});
  assert.equal(ok.ok, true);
  assert.equal(seen.init.headers['Content-Encoding'], 'aes128gcm'); assert.equal(seen.init.headers.TTL, '60'); assert.equal(seen.init.headers.Urgency, 'high');
  assert.match(seen.init.headers.Authorization, /^vapid t=/);
  assert.equal(JSON.parse(decryptPayload(seen.init.body, b64u(ua.getPrivateKey()), sub.keys.auth)).title, 't');
  assert.equal((await sendPush(sub, {}, {vapid, fetchImpl: fake(410)})).gone, true);
  const busy = await sendPush(sub, {}, {vapid, fetchImpl: fake(429)});
  assert.equal(busy.ok, false); assert.equal(busy.permanent, false); assert.equal(busy.retryAfter, 120);
  assert.equal((await sendPush({...sub, endpoint: 'https://evil.example/x'}, {}, {vapid, fetchImpl: fake(201)})).permanent, true);
});

function mkWorld() {
  return {day: 10, accounts: {
    'acc-a': {id: 'acc-a', actorId: 'p1', ageBand: 'adult', ageVerified: true, blocked: []},
    'acc-m': {id: 'acc-m', actorId: 'p2', ageBand: 'minor', ageVerified: true, blocked: []},
    'acc-u': {id: 'acc-u', actorId: 'p3', ageBand: 'unknown', blocked: []}},
  actors: {p1: {id: 'p1', name: 'Lady Ysolde Varn', alive: true, regionId: 'r1', gold: 50, soldiers: 20}, p2: {id: 'p2', name: 'Young Tam', alive: true, regionId: 'r2', gold: 5}, p3: {id: 'p3', name: 'Ser Odo', alive: true, regionId: 'r3', gold: 5},
    e1: {id: 'e1', name: 'Enemy', alive: true, regionId: 'r9', soldiers: 100}},
  regions: {r1: {id: 'r1', name: 'Ashford Vale', owner: 'p1'}, r2: {id: 'r2', owner: 'p2'}, r3: {id: 'r3', owner: null}, r9: {id: 'r9', owner: 'e1'}}};
}
const ua = createECDH('prime256v1'); ua.generateKeys();
const SUB = (n = 1) => ({endpoint: 'https://fcm.googleapis.com/fcm/send/device-' + n, keys: {p256dh: b64u(ua.getPublicKey()), auth: b64u(Buffer.alloc(16, n))}});

test('preferences are validated strictly and default safely', () => {
  const w = mkWorld();
  const p = prefsOf(w, 'acc-a');
  assert.equal(p.push, false); assert.equal(p.categories.military.critical, true); assert.equal(p.categories.social.critical, false); assert.equal(p.criticalBreaksQuiet, false);
  setPrefs(w, 'acc-a', {timezone: 'America/New_York', quiet: {enabled: true, start: '22:30', end: '06:00'}, categories: {finance: {routine: true}}, modes: {important: 'digest'}, digest: 'hourly'});
  const q = prefsOf(w, 'acc-a');
  assert.equal(q.timezone, 'America/New_York'); assert.equal(q.quiet.start, '22:30'); assert.equal(q.categories.finance.routine, true); assert.equal(q.categories.finance.critical, true); assert.equal(q.modes.important, 'digest');
  for (const bad of [{timezone: 'Mars/Olympus'}, {quiet: {start: '25:00'}}, {quiet: {note: 'hi'}}, {categories: {gossip: {routine: true}}}, {categories: {finance: {urgent: true}}},
    {categories: {finance: {routine: 'yes'}}}, {modes: {critical: 'digest'}}, {digest: 'weekly'}, {digestHour: 24}, {freeText: 'hello'}, {sms: true}])
    assert.throws(() => setPrefs(w, 'acc-a', bad), undefined, JSON.stringify(bad));
  assert.throws(() => setPrefs(w, 'acc-a', {email: true}), /not available|verified adult/);
  assert.throws(() => setPrefs(w, 'acc-u', {email: true}), /verified adult/);
});

test('quiet hours use the player\'s own timezone; critical breaks through only when opted in', () => {
  const w = mkWorld();
  setPrefs(w, 'acc-a', {timezone: 'America/New_York', quiet: {enabled: true, start: '22:00', end: '07:00'}});
  const p = prefsOf(w, 'acc-a');
  const t = Date.UTC(2026, 11, 20, 4, 0); // 23:00 in New York (EST, UTC-5), 04:00 UTC
  assert.equal(localMinutes(t, 'America/New_York'), 23 * 60);
  assert.equal(inQuietHours(p, t), true);
  assert.equal(inQuietHours(p, Date.UTC(2026, 11, 20, 17, 0)), false); // noon in New York
  assert.equal(inQuietHours({...p, timezone: 'UTC'}, t), true, '04:00 UTC is quiet in UTC too');
  assert.equal(inQuietHours({...p, timezone: 'Asia/Tokyo'}, t), false, '13:00 in Tokyo');
  assert.equal(quietEndsAt(p, t), Date.UTC(2026, 11, 20, 12, 0), 'ends at 07:00 New York = 12:00 UTC');
  // Daily digest at 08:00 local.
  assert.equal(nextDigestAt({...p, digest: 'daily', digestHour: 8}, t), Date.UTC(2026, 11, 20, 13, 0));

  subscribe(w, 'acc-a', SUB(1));
  const crit = notify(w, 'acc-a', {kind: 'siege.incoming', dedupeKey: 's1'}, t);
  const d = state(w).records['acc-a'].find(r => r.id === crit.id).deliveries.find(x => x.channel === 'push');
  assert.equal(d.status, 'queued'); assert.equal(d.nextAttemptAt, Date.UTC(2026, 11, 20, 12, 0)); assert.equal(d.heldForQuietHours, true);
  setPrefs(w, 'acc-a', {criticalBreaksQuiet: true});
  const crit2 = notify(w, 'acc-a', {kind: 'captivity', dedupeKey: 'c1'}, t);
  assert.equal(state(w).records['acc-a'].find(r => r.id === crit2.id).deliveries.find(x => x.channel === 'push').nextAttemptAt, t);
  // Important events still wait even with the opt-in.
  const imp = notify(w, 'acc-a', {kind: 'politics.update', dedupeKey: 'i1'}, t);
  assert.equal(state(w).records['acc-a'].find(r => r.id === imp.id).deliveries.find(x => x.channel === 'push').nextAttemptAt, Date.UTC(2026, 11, 20, 12, 0));
});

test('deduplication: the same event notifies once within its window', () => {
  const w = mkWorld(), t = 1e12;
  const a = notify(w, 'acc-a', {kind: 'siege.incoming', dedupeKey: 'siege:r1:e1'}, t);
  const b = notify(w, 'acc-a', {kind: 'siege.incoming', dedupeKey: 'siege:r1:e1'}, t + 1000);
  assert.equal(b.duplicate, true); assert.equal(b.id, a.id);
  assert.equal(notify(w, 'acc-a', {kind: 'siege.incoming', dedupeKey: 'siege:r1:e2'}, t).duplicate, false);
  assert.equal(notify(w, 'acc-a', {kind: 'siege.incoming', dedupeKey: 'siege:r1:e1'}, t + 25 * 3600e3).duplicate, false, 'window over');
  assert.throws(() => notify(w, 'acc-a', {kind: 'made.up'}), /unknown notification kind/);
  assert.throws(() => notify(w, 'nobody', {kind: 'captivity'}), /unknown account/);
});

test('queue: retries with backoff, honours Retry-After, removes gone devices, gives up after the limit', async () => {
  const w = mkWorld(); let t = 2e12; const now = () => t;
  subscribe(w, 'acc-a', SUB(1)); subscribe(w, 'acc-a', SUB(2));
  const answers = {'device-1': [{ok: false, status: 503, error: 'push service 503'}], 'device-2': [{ok: false, status: 410, gone: true, permanent: true}]};
  const calls = [];
  const push = async (sub, payload) => { calls.push({sub: sub.endpoint, payload}); const k = sub.endpoint.split('/').pop(); return answers[k]?.shift() ?? {ok: true, status: 201}; };
  const {id} = notify(w, 'acc-a', {kind: 'captivity', dedupeKey: 'cap'}, t);
  const rec = () => state(w).records['acc-a'].find(r => r.id === id);
  await dispatch(() => w, {transports: {push}, now});
  assert.equal(calls.length, 2);
  const [d1, d2] = rec().deliveries.filter(d => d.channel === 'push');
  assert.equal(d1.status, 'queued'); assert.equal(d1.attempts, 1); assert.equal(d1.nextAttemptAt, t + backoff(1));
  assert.equal(d2.status, 'failed'); assert.equal(state(w).subs['acc-a'].length, 1, 'the 410 device was removed');
  await dispatch(() => w, {transports: {push}, now});
  assert.equal(calls.length, 2, 'not before its backoff');
  t += backoff(1);
  await dispatch(() => w, {transports: {push}, now});
  assert.equal(d1.status, 'sent'); assert.equal(d1.attempts, 2);
  // Sent is not acknowledged.
  const ack = acknowledgment(w, id, t);
  assert.equal(ack.deliveredExternally, true); assert.equal(ack.acknowledged, false); assert.equal(ack.seen, false);
  // Retry-After and exhaustion
  assert.equal(backoff(1, 300), 300000); assert.ok(backoff(10) <= 30 * 60e3);
  const {id: id2} = notify(w, 'acc-a', {kind: 'finance.distress', dedupeKey: 'f'}, t);
  const fail = async () => ({ok: false, status: 500, error: 'push service 500'});
  for (let i = 0; i < MAX_ATTEMPTS + 2; i++) { await dispatch(() => w, {transports: {push: fail}, now}); t += 31 * 60e3; }
  const d3 = state(w).records['acc-a'].find(r => r.id === id2).deliveries.find(d => d.channel === 'push');
  assert.equal(d3.status, 'failed'); assert.equal(d3.attempts, MAX_ATTEMPTS); assert.match(d3.error, /retries exhausted/);
});

test('queue: undelivered pushes expire at the real-world deadline; rollback during a send is respected', async () => {
  let w = mkWorld(); let t = 3e12; const now = () => t;
  subscribe(w, 'acc-a', SUB(1));
  const {id} = notify(w, 'acc-a', {kind: 'politics.removal', dedupeKey: 'rm', respondBy: t + 3600e3}, t);
  t += 2 * 3600e3;
  await dispatch(() => w, {transports: {push: async () => ({ok: true, status: 201})}, now});
  const d = state(w).records['acc-a'].find(r => r.id === id).deliveries.find(x => x.channel === 'push');
  assert.equal(d.status, 'expired');
  const ack = acknowledgment(w, id, t);
  assert.equal(ack.overdue, true); assert.equal(ack.acknowledged, false); assert.equal(ack.deliveredExternally, false);
  // A world replaced while the push is in flight: the result is applied to the CURRENT world's copy.
  const {id: id2} = notify(w, 'acc-a', {kind: 'captivity', dedupeKey: 'cap2'}, t);
  const snapshot = structuredClone(w);
  await dispatch(() => w, {transports: {push: async () => { w = snapshot; return {ok: true, status: 201}; }}, now});
  assert.equal(state(w).records['acc-a'].find(r => r.id === id2).deliveries.find(x => x.channel === 'push').status, 'sent');
});

test('delivery records keep sent, seen, clicked and acknowledged distinct', async () => {
  const w = mkWorld(), t = 4e12;
  subscribe(w, 'acc-a', SUB(1));
  const {id} = notify(w, 'acc-a', {kind: 'succession.crisis', dedupeKey: 'sc'}, t);
  await dispatch(() => w, {transports: {push: async () => ({ok: true, status: 201})}, now: () => t});
  let a = acknowledgment(w, id, t);
  assert.deepEqual([a.deliveredExternally, a.seen, a.clicked, a.acknowledged], [true, false, false, false]);
  markSeen(w, 'acc-a', [id], t + 1);
  const r = state(w).records['acc-a'].find(x => x.id === id);
  assert.equal(recordClick(w, id, 'f'.repeat(32), t + 2), false, 'wrong click token');
  assert.equal(recordClick(w, id, r.clickToken, t + 2), true);
  a = acknowledgment(w, id, t);
  assert.deepEqual([a.seen, a.clicked, a.acknowledged], [true, true, false], 'clicking is not acknowledging');
  // In-game notices include it until acknowledged through the existing /notices/read path.
  assert.ok(notices(w, 'acc-a').some(n => n.id === id));
  acknowledgeNotice(w, 'acc-a', id);
  assert.ok(!notices(w, 'acc-a').some(n => n.id === id));
  a = acknowledgment(w, id);
  assert.equal(a.acknowledged, true); assert.ok(a.acknowledgedAt);
  assert.throws(() => acknowledge(w, 'acc-u', id), /unavailable/, 'only the owner can acknowledge');
  const hist = notifyView(w, 'acc-a').history.find(x => x.id === id);
  assert.equal(hist.deliveries.find(d => d.channel === 'push').status, 'sent'); assert.ok(hist.acknowledgedAt && hist.clickedAt && hist.seenAt);
  assert.ok(!JSON.stringify(notifyView(w, 'acc-a')).includes(r.clickToken), 'click tokens are not shown');
  assert.ok(!JSON.stringify(notifyView(w, 'acc-a')).includes('fcm.googleapis.com/fcm/send'), 'endpoints are not shown');
});

test('minors: in-game notices only, never adult-only categories, no push, no email', () => {
  const w = mkWorld();
  assert.throws(() => subscribe(w, 'acc-m', SUB(3)), /not available/);
  assert.throws(() => setPrefs(w, 'acc-m', {push: true}), /not available/);
  assert.throws(() => setPrefs(w, 'acc-m', {email: true}));
  registerKind('social.invite', {category: 'social', severity: 'important', title: 'An invitation', text: 'Someone has invited you.'});
  assert.deepEqual(notify(w, 'acc-m', {kind: 'social.invite'}), {suppressed: 'minor'});
  // Even with a subscription forced into the store, nothing external is planned.
  state(w).subs['acc-m'] = [{id: 'x', ...SUB(4)}]; state(w).prefs['acc-m'] = {push: true};
  const {id} = notify(w, 'acc-m', {kind: 'captivity', dedupeKey: 'mc'});
  const r = state(w).records['acc-m'].find(x => x.id === id);
  assert.deepEqual(r.deliveries.filter(d => d.status !== 'suppressed').map(d => d.channel), ['ingame']);
  assert.equal(notifyView(w, 'acc-m').vapidPublicKey, null);
  assert.ok(inGameNotices(w, 'acc-m').some(n => n.id === id));
  delete KINDS['social.invite'];
});

test('push payloads carry no sensitive character information', () => {
  const w = mkWorld();
  for (const kind of Object.keys(KINDS)) {
    const {id} = notify(w, 'acc-a', {kind, dedupeKey: 'p:' + kind, serverDetail: 'Lady Ysolde Varn of Ashford Vale owes 300 gold'});
    const r = state(w).records['acc-a'].find(x => x.id === id);
    const payload = pushPayload(r);
    // nid and ct are random opaque tokens (they may contain any digits, e.g. "300"); check them for shape, and every
    // human-readable field for leaks.
    for (const k of ['nid', 'ct']) if (k in payload) assert.match(String(payload[k]), /^[A-Za-z0-9_-]{1,64}$/, kind + ' ' + k + ' is not an opaque token');
    const {nid, ct, ...readable} = payload, text = JSON.stringify(readable);
    assert.deepEqual(Object.keys(payload).filter(k => !['title', 'body', 'url', 'tag', 'nid', 'ct', 'requireInteraction'].includes(k)), []);
    for (const secret of ['Ysolde', 'Ashford', '300', 'gold', 'captive', 'siege', 'removal', 'succession', 'letter', r.title, r.text]) assert.ok(!text.includes(secret), kind + ' leaks ' + secret);
    assert.ok(Object.values(PUSH_TEXT).some(t => t.title === payload.title && t.body === payload.body));
    assert.match(payload.url, /^\/#/);
    // The in-game notice does carry the detail (signed in, in game).
    assert.match(inGameNotices(w, 'acc-a').find(n => n.id === id).text, /Ysolde/);
  }
  // Detail is sanitised and bounded.
  const {id} = notify(w, 'acc-a', {kind: 'estate.update', dedupeKey: 'html', serverDetail: '<script>x</script>' + 'y'.repeat(400)});
  const det = state(w).records['acc-a'].find(x => x.id === id).detail;
  assert.ok(!/[<>]/.test(det)); assert.ok(det.length <= 280);
});

test('digests batch routine events into one generic push at the digest time', async () => {
  const w = mkWorld(); let t = Date.UTC(2026, 11, 20, 10, 5); const now = () => t;
  subscribe(w, 'acc-a', SUB(1));
  setPrefs(w, 'acc-a', {categories: {estate: {routine: true}}, digest: 'hourly'});
  const ids = [1, 2, 3].map(i => notify(w, 'acc-a', {kind: 'estate.update', dedupeKey: 'e' + i}, t).id);
  const pushes = [];
  const push = async (sub, payload) => { pushes.push(payload); return {ok: true, status: 201}; };
  await dispatch(() => w, {transports: {push}, now});
  assert.equal(pushes.length, 0, 'held until the digest hour');
  t = Date.UTC(2026, 11, 20, 11, 0, 30);
  await dispatch(() => w, {transports: {push}, now});
  await dispatch(() => w, {transports: {push}, now});
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].body, PUSH_TEXT.digest.body);
  for (const id of ids) {
    const d = state(w).records['acc-a'].find(r => r.id === id).deliveries.find(x => x.channel === 'digest');
    assert.equal(d.status, 'sent'); assert.ok(d.digest);
    assert.equal(acknowledgment(w, id).acknowledged, false);
  }
  assert.ok(!inGameNotices(w, 'acc-a').some(n => n.title === 'Digest'), 'the digest carrier is not an in-game notice');
});

test('critical-event scanner: sieges, threats, captivity, succession, finance; once per occurrence', () => {
  const w = mkWorld(), t = 5e12;
  w.sieges = {r1: {id: 'e1', progress: 0}};
  w.warLedger = {captives: {p1: {captor: 'e1', day: 9}}};
  w.treaties = {'r1:r9': 'war'};
  w.travel = {e1: {destination: 'r1', departed: 9}};
  w.succession = {claims: {c1: {claimant: 'e1', region: 'r1', incumbent: 'p1', status: 'active'}}};
  w.rebellions = {coalitions: {k1: {id: 'k1', lord: 'p1', status: 'active'}}};
  w.actors.p3.gold = -40;
  const fired = scanCritical(w, t).map(x => x.accountId + ':' + x.kind).sort();
  assert.deepEqual(fired, ['acc-a:captivity', 'acc-a:holding.threat', 'acc-a:holding.threat', 'acc-a:siege.incoming', 'acc-a:succession.crisis', 'acc-u:finance.distress']);
  assert.deepEqual(scanCritical(w, t + 60e3), [], 'deduplicated on the next scan');
  for (const r of state(w).records['acc-a']) assert.equal(r.severity, 'critical');
  // Removal proceedings come from the absence worker through notify()/notifyActor().
  const res = notifyActor(w, 'p1', {kind: 'politics.removal', dedupeKey: 'removal:case-1', respondBy: t + 72 * 3600e3}, t);
  assert.equal(acknowledgment(w, res.id, t).respondBy, t + 72 * 3600e3);
  assert.deepEqual(notifyActor(w, 'e1', {kind: 'captivity'}), {suppressed: 'no account'});
});

test('test notification is rate limited; save round-trip keeps the queue and records', () => {
  const w = mkWorld(), t = 6e12;
  subscribe(w, 'acc-a', SUB(1));
  sendTest(w, 'acc-a', t);
  assert.throws(() => sendTest(w, 'acc-a', t + 1000), /less than a minute/);
  sendTest(w, 'acc-a', t + 61e3);
  setPrefs(w, 'acc-a', {timezone: 'Europe/London', quiet: {enabled: true}});
  vapidKeys(w, {});
  const back = JSON.parse(JSON.stringify(w));
  assert.deepEqual(back.notify, JSON.parse(JSON.stringify(w.notify)));
  assert.equal(back.notify.records['acc-a'].length, w.notify.records['acc-a'].length);
  assert.equal(prefsOf(back, 'acc-a').timezone, 'Europe/London');
  assert.equal(back.notify.records['acc-a'].filter(r => r.kind === 'notify.test').length, 2);
  assert.ok(back.notify.records['acc-a'][0].deliveries.some(d => d.channel === 'push' && d.status === 'queued'));
  assert.equal(vapidKeys(back, {}).publicKey, vapidKeys(w, {}).publicKey);
  assert.equal(unsubscribe(back, 'acc-a', SUB(1).endpoint).removed, 1);
  assert.equal(prefsOf(back, 'acc-a').push, false);
});
