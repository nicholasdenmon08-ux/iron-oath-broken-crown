// Password sign-in (P0, 2026-12-20). A login identity sits ABOVE game accounts: one person, one username and
// password, any number of linked accounts (each keeps its own id, characters, house, inbox and billing). Nothing
// here creates accounts or characters: /join and its private-alpha invitation rules are unchanged.
//
// World data:
//   w.logins[loginId]   = {id, username, email|null, password:{alg:'scrypt',N,r,p,salt,dk}, accounts:[accountId],
//                          lastAccount, created, updated}
//   w.accounts[id].loginId  back-reference
//   w.loginSetups[sha256(token)] = {accounts, expires, issuedAt}   one-time setup / reset links (operator issued)
//   w.loginAudit        capped list of {at, event, accounts, login, by}: never secrets, tokens or emails
//   w.sessions[sha256(token)] = {id, login?, persistent?, recoveredAt?, expires}  (shared with access.js)
//
// Usernames and emails are private: only the owner (GET /account/login) and the operator roster see usernames,
// and only the owner sees the email. Passwords are scrypt hashed (N=2^15, r=8, p=1, 16-byte salt, 64-byte key).
import {scrypt, randomBytes, randomUUID, createHash, timingSafeEqual} from 'node:crypto';

export const SCRYPT = {N: 32768, r: 8, p: 1, keylen: 64};
export const SETUP_MS = 24 * 3600000;
export const PERSISTENT_MS = 30 * 86400000, BROWSER_MS = 86400000;
export const RECOVERED_GRACE_MS = 3600000; // a fresh recovery-key sign-in may set a new password without the old one
export const GENERIC_LOGIN_ERROR = 'Invalid username or password';
const AUDIT_CAP = 500;

const digest = t => createHash('sha256').update(t).digest('hex');
const fail = m => { throw Error(m); };

// ---------- validation ----------
export function normalizeUsername(u) { return typeof u === 'string' ? u.normalize('NFKC').trim().toLowerCase() : ''; }
export function normalizeEmail(e) { return typeof e === 'string' ? e.normalize('NFKC').trim().toLowerCase() : ''; }
export function validUsername(u) { return /^[a-z0-9][a-z0-9_.-]{2,31}$/.test(u); }
export function validEmail(e) { return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
export function checkPassword(password, username) {
  if (typeof password !== 'string') fail('Password required');
  const p = password.normalize('NFKC');
  if (p.length < 12 || p.length > 200) fail('Password must be 12 to 200 characters');
  if (username && p.toLowerCase() === String(username).toLowerCase()) fail('Password must not be your username');
  return p;
}

// ---------- hashing ----------
function derive(password, salt, {N, r, p, keylen}) {
  return new Promise((ok, no) => scrypt(password.normalize('NFKC'), salt, keylen, {N, r, p, maxmem: 256 * N * r}, (e, k) => e ? no(e) : ok(k)));
}
export async function hashPassword(password, params = SCRYPT) {
  const salt = randomBytes(16), dk = await derive(password, salt, params);
  return {alg: 'scrypt', N: params.N, r: params.r, p: params.p, salt: salt.toString('base64'), dk: dk.toString('base64')};
}
export async function verifyPassword(password, rec) {
  if (typeof password !== 'string' || rec?.alg !== 'scrypt') return false;
  const want = Buffer.from(rec.dk, 'base64');
  const got = await derive(password, Buffer.from(rec.salt, 'base64'), {N: rec.N, r: rec.r, p: rec.p, keylen: want.length});
  return got.length === want.length && timingSafeEqual(got, want);
}
let dummy;
// Spend the same work for unknown usernames, so timing does not reveal which usernames exist.
export async function dummyVerify(password) { dummy ??= await hashPassword('iron-oath-dummy-password'); await verifyPassword(String(password ?? ''), dummy); return false; }

// ---------- lockout (in memory, keyed by the identifier typed, whether or not it exists) ----------
export function createLockout({max = 5, ms = 15 * 60000, maxKeys = 10000} = {}) {
  const fails = new Map();
  const sweep = now => { for (const [k, v] of fails) if (v.until && v.until <= now) fails.delete(k); };
  return {
    locked(key, now = Date.now()) { const f = fails.get(key); return !!(f?.until && f.until > now); },
    fail(key, now = Date.now()) {
      sweep(now); if (!fails.has(key) && fails.size >= maxKeys) return;
      const f = fails.get(key) ?? {count: 0, until: 0}; f.count++; if (f.count >= max) f.until = now + ms; fails.set(key, f);
    },
    clear(key) { fails.delete(key); },
  };
}

// ---------- lookups ----------
export function findLogin(w, ident) {
  const u = normalizeUsername(ident); if (!u) return null;
  return Object.values(w.logins ?? {}).find(l => l.username === u || (l.email && l.email === u)) ?? null;
}
export const accountCharacters = a => a.characters ?? [a.actorId];
export function sessionOf(w, token) { return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? w.sessions?.[digest(token)] ?? null : null; }
// The login a session may act for: only password / setup sessions whose account is still linked to that login.
export function sessionLogin(w, token) {
  const s = sessionOf(w, token); if (!s?.login) return null;
  const l = w.logins?.[s.login];
  return l && l.accounts.includes(s.id) && w.accounts[s.id]?.loginId === l.id ? l : null;
}
export function createLoginSession(w, accountId, loginId, persistent, now = Date.now()) {
  w.sessions ??= {}; const token = randomBytes(32).toString('hex');
  w.sessions[digest(token)] = {id: accountId, login: loginId, persistent: !!persistent, expires: now + (persistent ? PERSISTENT_MS : BROWSER_MS)};
  return token;
}
export function revokeAccountSessions(w, ids, exceptToken = null) {
  const keep = exceptToken ? digest(exceptToken) : null, set = new Set(ids);
  for (const [k, s] of Object.entries(w.sessions ?? {})) if (set.has(s.id) && k !== keep) delete w.sessions[k];
}
export function markRecovered(w, token, now = Date.now()) { const s = sessionOf(w, token); if (s) s.recoveredAt = now; }
export function audit(w, event, {accounts = [], login = null, by = 'player'} = {}, now = Date.now()) {
  w.loginAudit ??= []; w.loginAudit.push({at: new Date(now).toISOString(), event, accounts: [...accounts], login, by});
  if (w.loginAudit.length > AUDIT_CAP) w.loginAudit.splice(0, w.loginAudit.length - AUDIT_CAP);
}

// Characters reachable through a login (or just the session's own account when it has none).
export function overview(w, accountIds, currentAccount) {
  const out = [];
  for (const aid of accountIds) {
    const a = w.accounts[aid]; if (!a || a.suspended) continue;
    for (const cid of accountCharacters(a)) {
      const c = w.actors[cid]; if (!c) continue;
      out.push({accountId: aid, id: cid, name: c.name, alive: c.alive !== false, current: aid === currentAccount && cid === a.actorId});
    }
  }
  return out;
}
export function maskEmail(e) { if (!e) return null; const [u, d] = e.split('@'); return u.slice(0, 1) + '•••@' + d; }

function checkIdentity(w, {username, email}, accountIds, selfLoginId) {
  const u = normalizeUsername(username); if (!validUsername(u)) fail('Username must be 3-32 letters, digits, ".", "_" or "-", starting with a letter or digit');
  let e = null;
  if (email != null && email !== '') {
    e = normalizeEmail(email); if (!validEmail(e)) fail('Invalid email address');
    if (accountIds.some(id => w.accounts[id]?.ageBand === 'minor')) fail('Email cannot be stored for a minor\'s account');
  }
  for (const l of Object.values(w.logins ?? {})) {
    if (l.id === selfLoginId) continue;
    if (l.username === u || l.email === u || (e && (l.email === e || l.username === e))) fail('That username or email is already in use');
  }
  return {username: u, email: e};
}

// ---------- operator-issued one-time setup / reset links ----------
// Ownership is established by the operator: only the holder of OPERATOR_SECRET can mint a link.
export function resolveSetupAccounts(w, {accounts = [], characters = []} = {}) {
  if (!Array.isArray(accounts) || !Array.isArray(characters) || accounts.length + characters.length === 0 || accounts.length + characters.length > 20) fail('Name 1-20 accounts or characters');
  const ids = new Set();
  for (const id of accounts) { if (typeof id !== 'string' || !Object.hasOwn(w.accounts, id)) fail('Unknown account: ' + id); ids.add(id); }
  for (const cid of characters) {
    if (typeof cid !== 'string') fail('Unknown character');
    const a = Object.values(w.accounts).find(a => accountCharacters(a).includes(cid));
    if (!a) fail('No account holds character: ' + cid); ids.add(a.id);
  }
  for (const id of ids) if (w.accounts[id].suspended) fail('Account suspended: ' + id);
  return [...ids];
}
export function issueSetup(w, request, now = Date.now()) {
  const ids = resolveSetupAccounts(w, request);
  const logins = new Set(ids.map(id => w.accounts[id].loginId).filter(x => x && w.logins?.[x]));
  if (logins.size > 1 && request.relink !== true) fail('These accounts belong to different sign-ins; pass relink:true to move them onto one');
  if (request.relink === true) for (const id of ids) unlinkAccount(w, id);
  w.loginSetups ??= {};
  for (const [k, s] of Object.entries(w.loginSetups)) if (s.expires <= now || s.accounts.some(a => ids.includes(a))) delete w.loginSetups[k];
  const token = randomBytes(32).toString('hex'), expires = now + SETUP_MS;
  w.loginSetups[digest(token)] = {accounts: ids, expires, issuedAt: now};
  audit(w, request.relink === true ? 'setup-issued-relink' : 'setup-issued', {accounts: ids, by: 'operator'}, now);
  return {setupToken: token, expiresAt: new Date(expires).toISOString(), path: '/#setup=' + token,
    accounts: ids.map(id => ({id, characters: accountCharacters(w.accounts[id]).map(c => ({id: c, name: w.actors[c]?.name ?? c}))}))};
}
export function unlinkAccount(w, id) {
  const a = w.accounts[id], l = a?.loginId && w.logins?.[a.loginId];
  if (l) { l.accounts = l.accounts.filter(x => x !== id); if (l.lastAccount === id) l.lastAccount = l.accounts[0] ?? null; if (!l.accounts.length) delete w.logins[l.id]; }
  if (a) delete a.loginId;
  revokeAccountSessions(w, [id]);
}
function pendingSetup(w, token, now) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) fail('This setup link is invalid or has expired');
  const s = w.loginSetups?.[digest(token)];
  if (!s || s.expires <= now) fail('This setup link is invalid or has expired');
  if (s.accounts.some(id => !w.accounts[id] || w.accounts[id].suspended)) fail('This setup link is invalid or has expired');
  const logins = new Set(s.accounts.map(id => w.accounts[id].loginId).filter(x => x && w.logins?.[x]));
  if (logins.size > 1) fail('This setup link is invalid or has expired');
  return {s, loginId: [...logins][0] ?? null};
}
// Validate everything before the (slow) hash, so a bad request costs nothing.
export function checkSetup(w, {token, username, email, password}, now = Date.now()) {
  const {s, loginId} = pendingSetup(w, token, now);
  const linked = loginId ? [...new Set([...w.logins[loginId].accounts, ...s.accounts])] : s.accounts;
  const id = checkIdentity(w, {username, email}, linked, loginId);
  checkPassword(password, id.username);
  return id;
}
// Synchronous: call after the hash with the CURRENT world. Re-validates, consumes the token, links the accounts,
// revokes every earlier session of those accounts and returns a fresh session.
export function applySetup(w, {token, username, email, persistent}, passwordRecord, now = Date.now()) {
  const {s, loginId} = pendingSetup(w, token, now);
  w.logins ??= {};
  const linked = loginId ? [...new Set([...w.logins[loginId].accounts, ...s.accounts])] : s.accounts;
  const id = checkIdentity(w, {username, email}, linked, loginId);
  delete w.loginSetups[digest(token)];
  let l = loginId ? w.logins[loginId] : null;
  if (!l) { const lid = randomUUID(); l = w.logins[lid] = {id: lid, created: now}; }
  Object.assign(l, {username: id.username, email: id.email, password: passwordRecord, accounts: linked, updated: now});
  l.lastAccount = linked.includes(l.lastAccount) ? l.lastAccount : s.accounts[0];
  for (const a of linked) w.accounts[a].loginId = l.id;
  revokeAccountSessions(w, linked);
  audit(w, loginId ? 'password-reset' : 'login-created', {accounts: linked, login: l.id, by: 'setup-link'}, now);
  const sessionToken = createLoginSession(w, l.lastAccount, l.id, persistent, now);
  return {token: sessionToken, characters: overview(w, l.accounts, l.lastAccount)};
}

// ---------- password sign-in ----------
// Async: returns the login to sign in to, or throws the generic error. Never reveals whether a username exists.
export async function authenticate(getW, {login, password}, lockout, now = () => Date.now()) {
  const key = normalizeUsername(login);
  if (!key || typeof password !== 'string' || password.length > 400) fail(GENERIC_LOGIN_ERROR);
  if (lockout?.locked(key, now())) { await dummyVerify(password); fail('Too many failed attempts. Try again in 15 minutes.'); }
  const l = findLogin(getW(), key);
  const ok = l ? await verifyPassword(password, l.password) : await dummyVerify(password);
  // Re-read the world after the await: it may have been replaced (rollback) or the password changed meanwhile.
  const now2 = findLogin(getW(), key);
  if (!ok || !now2 || now2.id !== l.id || now2.password?.salt !== l.password.salt) { lockout?.fail(key, now()); fail(GENERIC_LOGIN_ERROR); }
  lockout?.clear(key);
  return now2.id;
}
// Synchronous: start a session for an authenticated login.
export function startSession(w, loginId, persistent, now = Date.now()) {
  const l = w.logins?.[loginId]; if (!l) fail(GENERIC_LOGIN_ERROR);
  const usable = l.accounts.filter(id => w.accounts[id] && !w.accounts[id].suspended);
  if (!usable.length) fail(GENERIC_LOGIN_ERROR);
  const account = usable.includes(l.lastAccount) ? l.lastAccount : usable[0];
  l.lastAccount = account;
  return {token: createLoginSession(w, account, l.id, persistent, now), characters: overview(w, l.accounts, account)};
}

// ---------- signed-in account management ----------
export function loginView(w, token, accountId) {
  const l = sessionLogin(w, token), a = w.accounts[accountId];
  return {hasLogin: !!a.loginId, signedInWithPassword: !!l, username: l?.username ?? null, email: l?.email ?? null,
    hasRecoveryKey: !!a.recoveryDigest, minor: a.ageBand === 'minor',
    characters: overview(w, l ? l.accounts : [accountId], accountId)};
}
// Before hashing: who may set or change the password, and is the new identity acceptable?
export function checkCredentials(w, token, accountId, body, now = Date.now()) {
  const a = w.accounts[accountId], s = sessionOf(w, token);
  const l = a.loginId ? w.logins?.[a.loginId] : null;
  const fresh = !!s?.recoveredAt && now - s.recoveredAt < RECOVERED_GRACE_MS;
  const needCurrent = !!l && !fresh;
  if (needCurrent && typeof body.currentPassword !== 'string') fail('Enter your current password');
  const linked = l ? l.accounts : [accountId];
  const id = checkIdentity(w, {username: body.username ?? l?.username, email: body.email === undefined ? l?.email : body.email}, linked, l?.id ?? null);
  checkPassword(body.password, id.username);
  return {login: l, needCurrent, identity: id};
}
// After hashing (and verifying the current password, when needed): apply synchronously.
export function applyCredentials(w, token, accountId, {identity, loginId}, passwordRecord, now = Date.now()) {
  const a = w.accounts[accountId]; w.logins ??= {};
  if ((a.loginId ?? null) !== (loginId ?? null)) fail('Your sign-in changed meanwhile; try again');
  let l = loginId ? w.logins[loginId] : null;
  const linked = l ? l.accounts : [accountId];
  const id = checkIdentity(w, identity, linked, l?.id ?? null);
  if (!l) { const lid = randomUUID(); l = w.logins[lid] = {id: lid, created: now, accounts: [accountId], lastAccount: accountId}; a.loginId = lid; }
  Object.assign(l, {username: id.username, email: id.email, password: passwordRecord, updated: now});
  revokeAccountSessions(w, l.accounts, token);
  const s = sessionOf(w, token); if (s) { s.login = l.id; delete s.recoveredAt; }
  audit(w, loginId ? 'password-changed' : 'login-created', {accounts: l.accounts, login: l.id}, now);
  return loginView(w, token, accountId);
}
// Switch to another account on the same login: the old token is revoked, a new one issued.
export function switchAccount(w, token, {accountId, characterId}, now = Date.now()) {
  const s = sessionOf(w, token), l = sessionLogin(w, token);
  if (!s || !l) fail('Sign in with your password to switch between accounts');
  if (typeof accountId !== 'string' || !l.accounts.includes(accountId) || w.accounts[accountId]?.loginId !== l.id) fail('character unavailable');
  const a = w.accounts[accountId]; if (a.suspended) fail('character unavailable');
  if (characterId !== undefined) {
    if (typeof characterId !== 'string' || !accountCharacters(a).includes(characterId) || !w.actors[characterId]?.alive) fail('character unavailable');
    a.actorId = characterId;
  }
  const persistent = !!s.persistent;
  delete w.sessions[digest(token)];
  l.lastAccount = accountId;
  return {token: createLoginSession(w, accountId, l.id, persistent, now), persistent, characters: overview(w, l.accounts, accountId)};
}
export function signOutEverywhere(w, token, accountId) {
  const l = sessionLogin(w, token);
  revokeAccountSessions(w, l ? l.accounts : [accountId]);
  audit(w, 'signout-all', {accounts: l ? l.accounts : [accountId], login: l?.id ?? null});
}
// Prove ownership of another account with its recovery key and link it; the key is rotated.
export function linkByRecoveryKey(w, token, key, now = Date.now()) {
  const l = sessionLogin(w, token); if (!l) fail('Sign in with your password first');
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) fail('Invalid recovery key');
  const a = Object.values(w.accounts).find(a => a.recoveryDigest === digest(key));
  if (!a || a.suspended) fail('Invalid recovery key');
  if (l.accounts.includes(a.id)) fail('That account is already linked');
  if (a.loginId && w.logins?.[a.loginId]) fail('That account already has its own sign-in; ask the operator to relink it');
  if (l.email && a.ageBand === 'minor') fail('Email cannot be stored for a minor\'s account');
  l.accounts.push(a.id); a.loginId = l.id;
  revokeAccountSessions(w, [a.id]);
  const next = randomBytes(32).toString('hex'); a.recoveryDigest = digest(next);
  audit(w, 'account-linked', {accounts: [a.id], login: l.id}, now);
  return {recoveryKey: next, characters: overview(w, l.accounts, sessionOf(w, token).id)};
}
export function removeRecoveryKey(w, accountId) {
  const a = w.accounts[accountId];
  if (!a.loginId || !w.logins?.[a.loginId]?.password) fail('Set a password before removing your recovery key');
  delete a.recoveryDigest;
  audit(w, 'recovery-key-removed', {accounts: [accountId], login: a.loginId});
}
// Operator roster extras: never email or hashes.
export function rosterInfo(w, a) {
  const l = a.loginId ? w.logins?.[a.loginId] : null;
  return {characters: accountCharacters(a).map(c => ({id: c, name: w.actors[c]?.name ?? c})), hasLogin: !!l, username: l?.username ?? null};
}
