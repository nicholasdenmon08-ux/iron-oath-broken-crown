// Web Push without a dependency (docs/notifications.md): VAPID (RFC 8292, an ES256 JWT) and message encryption
// (RFC 8291, aes128gcm content coding from RFC 8188), using only node:crypto.
//  - The VAPID private key never leaves this module's callers: it is not logged and never sent to a client.
//    Only the public key (raw, uncompressed P-256 point, base64url) is published, for PushManager.subscribe.
//  - Keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (web-push format: base64url raw point and base64url
//    32-byte scalar) when both are set, otherwise they are generated once and kept in the world store.
//  - sendPush() reports what the push service said. A 201 means the push service ACCEPTED the message; it is not
//    evidence that the device received or displayed it.
import {createECDH, createHmac, createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, randomBytes, sign as cryptoSign} from 'node:crypto';

export const b64u = buf => Buffer.from(buf).toString('base64url');
export const fromB64u = s => Buffer.from(String(s), 'base64url');

// ---- VAPID keys ----
function keyObjects(publicRaw, privateD) {
  const pub = fromB64u(publicRaw), d = fromB64u(privateD);
  if (pub.length !== 65 || pub[0] !== 4 || d.length !== 32) throw Error('invalid VAPID key');
  // Make sure the pair matches: the public point derived from d must equal the stored one.
  const ecdh = createECDH('prime256v1'); ecdh.setPrivateKey(d);
  if (!ecdh.getPublicKey().equals(pub)) throw Error('VAPID public and private keys do not match');
  const jwk = {kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65))};
  const privateKey = createPrivateKey({key: {...jwk, d: b64u(d)}, format: 'jwk'});
  return {privateKey, publicKey: createPublicKey({key: jwk, format: 'jwk'})};
}
export function generateVapidKeys() {
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  const d = ecdh.getPrivateKey();
  return {publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(Buffer.concat([Buffer.alloc(Math.max(0, 32 - d.length)), d]))};
}
// Returns {publicKey, source, sign(endpoint)} — never the private key itself.
export function vapidKeys(w, env = process.env) {
  let pair, source, generated = false;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) { pair = {publicKey: env.VAPID_PUBLIC_KEY.trim(), privateKey: env.VAPID_PRIVATE_KEY.trim()}; source = 'env'; }
  else {
    const n = (w.notify ??= {});
    if (!n.vapid?.publicKey || !n.vapid?.privateKey) { n.vapid = {...generateVapidKeys(), created: new Date().toISOString()}; generated = true; }
    pair = n.vapid; source = 'world';
  }
  const objects = keyObjects(pair.publicKey, pair.privateKey), subject = env.VAPID_SUBJECT || 'mailto:alpha-notifications@example.invalid';
  return {publicKey: pair.publicKey, source, generated, subject,
    authorization: (endpoint, now = Date.now()) => vapidAuthorization(endpoint, {...objects, publicRaw: pair.publicKey, subject}, now)};
}

// RFC 8292: JWT {typ, alg: ES256} . {aud: origin of the push endpoint, exp <= 24 h, sub: contact}. The signature is
// the raw 64-byte r||s form (JWS), not DER.
export function vapidJWT(audience, {privateKey, subject}, now = Date.now(), ttlSeconds = 12 * 3600) {
  if (ttlSeconds > 86400) throw Error('VAPID exp must be within 24 hours');
  const header = b64u(JSON.stringify({typ: 'JWT', alg: 'ES256'}));
  const claims = b64u(JSON.stringify({aud: audience, exp: Math.floor(now / 1000) + ttlSeconds, sub: subject}));
  const sig = cryptoSign('sha256', Buffer.from(header + '.' + claims), {key: privateKey, dsaEncoding: 'ieee-p1363'});
  return header + '.' + claims + '.' + b64u(sig);
}
export function vapidAuthorization(endpoint, keys, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  return 'vapid t=' + vapidJWT(aud, keys, now) + ', k=' + keys.publicRaw;
}

// ---- RFC 8291 message encryption ----
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const hkdfExpand = (prk, info, length) => hmac(prk, Buffer.concat([info, Buffer.from([1])])).subarray(0, length);

// encrypt(plaintext, {p256dh, auth}, {salt, serverKeys}) -> Buffer (the whole aes128gcm body, single record).
// salt and serverKeys are only for the RFC test vector; production uses fresh random ones per message.
export function encryptPayload(plaintext, subscriptionKeys, opts = {}) {
  const uaPublic = fromB64u(subscriptionKeys.p256dh), authSecret = fromB64u(subscriptionKeys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw Error('invalid subscription key');
  if (authSecret.length !== 16) throw Error('invalid subscription auth secret');
  const salt = opts.salt ? fromB64u(opts.salt) : randomBytes(16);
  const ecdh = createECDH('prime256v1');
  if (opts.serverPrivateKey) ecdh.setPrivateKey(fromB64u(opts.serverPrivateKey)); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0x00 || ua_public || as_public, 32)
  const prkKey = hmac(authSecret, ecdhSecret);
  const ikm = hkdfExpand(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32);
  const prk = hmac(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0'), 12);
  const data = Buffer.concat([Buffer.from(plaintext), Buffer.from([2])]); // last record delimiter, no padding
  const rs = 4096;
  if (data.length + 16 > rs) throw Error('push payload too large');
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0); header.writeUInt32BE(rs, 16); header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, body]);
}

// The user agent's side, for tests: decrypt(body, uaPrivateKey, authSecret).
export function decryptPayload(body, uaPrivateKey, authSecret) {
  body = Buffer.from(body);
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ecdh = createECDH('prime256v1'); ecdh.setPrivateKey(fromB64u(uaPrivateKey));
  const uaPublic = ecdh.getPublicKey(), ecdhSecret = ecdh.computeSecret(asPublic);
  const ikm = hkdfExpand(hmac(fromB64u(authSecret), ecdhSecret), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32);
  const prk = hmac(salt, ikm);
  const decipher = createDecipheriv('aes-128-gcm', hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0'), 12));
  decipher.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()]);
  let end = out.length - 1; while (end >= 0 && out[end] === 0) end--;
  if (out[end] !== 2) throw Error('bad padding delimiter');
  return out.subarray(0, end);
}

// Only real push services are contacted (a subscription's endpoint is client-supplied: refusing other hosts stops
// the server being used to POST to arbitrary URLs). NOTIFY_PUSH_HOSTS adds suffixes, comma-separated.
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
export function allowedEndpoint(endpoint, env = process.env) {
  let u; try { u = new URL(endpoint); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const extra = String(env.NOTIFY_PUSH_HOSTS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const host = u.hostname.toLowerCase();
  return [...PUSH_HOSTS, ...extra].some(h => host === h || host.endsWith('.' + h));
}

// One push. Returns {status, retryAfter, gone, ok}. fetchImpl is injectable for tests.
export async function sendPush(sub, payload, {vapid, ttl = 3600, urgency = 'normal', topic, fetchImpl = fetch, timeoutMs = 10000, now = Date.now()} = {}) {
  if (!allowedEndpoint(sub.endpoint)) return {ok: false, status: 0, permanent: true, error: 'endpoint not allowed'};
  const body = encryptPayload(JSON.stringify(payload), sub.keys);
  const headers = {'Content-Type': 'application/octet-stream', 'Content-Encoding': 'aes128gcm', TTL: String(Math.max(0, Math.floor(ttl))), Urgency: urgency,
    Authorization: vapid.authorization(sub.endpoint, now)};
  if (topic) headers.Topic = topic;
  let res;
  try { res = await fetchImpl(sub.endpoint, {method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs)}); }
  catch (e) { return {ok: false, status: 0, error: 'network: ' + (e.name || 'error')}; }
  const status = res.status, ra = Number(res.headers?.get?.('retry-after'));
  return {ok: status >= 200 && status < 300, status, gone: status === 404 || status === 410, permanent: [400, 401, 403, 404, 410, 413].includes(status),
    retryAfter: Number.isFinite(ra) && ra > 0 ? ra : null, error: status >= 300 ? 'push service ' + status : null};
}
