import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sessionActor, createSession, issueRecovery} from '../access.js';
import {hashPassword, verifyPassword, checkPassword, validUsername, validEmail, normalizeUsername, createLockout, issueSetup, checkSetup, applySetup,
  authenticate, startSession, switchAccount, signOutEverywhere, sessionLogin, checkCredentials, applyCredentials, linkByRecoveryKey, removeRecoveryKey,
  loginView, rosterInfo, GENERIC_LOGIN_ERROR} from '../login.js';

const FAST = {N: 1024, r: 8, p: 1, keylen: 64};
const PW = 'a long enough passphrase';
function world() {
  return {
    actors: {delmont: {id: 'delmont', name: 'Lord Delmont', alive: true}, mccray: {id: 'mccray', name: 'McCray', alive: true}, 'zen-mccray': {id: 'zen-mccray', name: 'Zen McCray', alive: true},
      other: {id: 'other', name: 'Someone Else', alive: true}, kid: {id: 'kid', name: 'Young One', alive: true}},
    accounts: {delmont: {id: 'delmont', ageBand: 'unknown', actorId: 'delmont'}, mccray: {id: 'mccray', ageBand: 'adult', actorId: 'mccray', characters: ['mccray', 'zen-mccray']},
      other: {id: 'other', ageBand: 'adult', actorId: 'other'}, kid: {id: 'kid', ageBand: 'minor', actorId: 'kid'}},
  };
}
async function setUp(w, req, form) {
  const issued = issueSetup(w, req);
  const body = {token: issued.setupToken, persistent: true, password: PW, ...form};
  checkSetup(w, body);
  return {issued, out: applySetup(w, body, await hashPassword(body.password, FAST))};
}

test('scrypt hashing verifies, salts and never stores the password', async () => {
  const a = await hashPassword(PW, FAST), b = await hashPassword(PW, FAST);
  assert.equal(a.alg, 'scrypt'); assert.notEqual(a.salt, b.salt); assert.notEqual(a.dk, b.dk);
  assert.ok(!JSON.stringify(a).includes(PW));
  assert.equal(await verifyPassword(PW, a), true);
  assert.equal(await verifyPassword(PW + 'x', a), false);
  assert.equal(await verifyPassword(PW.normalize('NFD'), a), true, 'NFKC normalised');
  const real = await hashPassword(PW); assert.equal(real.N, 32768); assert.equal(Buffer.from(real.dk, 'base64').length, 64); assert.equal(Buffer.from(real.salt, 'base64').length, 16);
});

test('username, email and password validation', () => {
  assert.equal(normalizeUsername('  Nicholas '), 'nicholas');
  for (const ok of ['abc', 'nick.d', 'a_b-c', '9lives']) assert.ok(validUsername(ok), ok);
  for (const bad of ['ab', '_abc', 'has space', 'x'.repeat(33), 'émile']) assert.ok(!validUsername(bad), bad);
  assert.ok(validEmail('a@b.co')); assert.ok(!validEmail('nope')); assert.ok(!validEmail('a@b')); assert.ok(!validEmail('a'.repeat(250) + '@b.co'));
  assert.throws(() => checkPassword('short', 'u'), /12 to 200/);
  assert.throws(() => checkPassword('x'.repeat(201), 'u'), /12 to 200/);
  assert.throws(() => checkPassword('samesameusername', 'samesameusername'), /username/);
  assert.equal(checkPassword(PW, 'nicholas'), PW);
});

test('lockout after five failures, for unknown names too, and expiry', () => {
  const lock = createLockout({max: 5, ms: 1000});
  for (let i = 0; i < 4; i++) lock.fail('x', 0);
  assert.equal(lock.locked('x', 1), false);
  lock.fail('x', 1); assert.equal(lock.locked('x', 2), true);
  assert.equal(lock.locked('x', 1002), false);
  lock.fail('y', 0); lock.clear('y'); assert.equal(lock.locked('y', 0), false);
});

test('one-time setup links: single use, expiry, unknown or suspended accounts refused', async () => {
  const w = world();
  assert.throws(() => issueSetup(w, {characters: ['nobody']}), /No account/);
  assert.throws(() => issueSetup(w, {accounts: ['ghost']}), /Unknown account/);
  assert.throws(() => issueSetup(w, {}), /Name 1-20/);
  w.accounts.other.suspended = true; assert.throws(() => issueSetup(w, {accounts: ['other']}), /suspended/); delete w.accounts.other.suspended;
  const old = createSession(w, 'delmont');
  const {issued, out} = await setUp(w, {characters: ['delmont', 'zen-mccray']}, {username: 'Nicholas'});
  assert.deepEqual(issued.accounts.map(a => a.id).sort(), ['delmont', 'mccray']);
  assert.ok(issued.path.startsWith('/#setup=') && issued.setupToken.length === 64);
  assert.ok(!JSON.stringify(w).includes(issued.setupToken), 'only a digest is stored');
  assert.equal(sessionActor(w, old), null, 'earlier sessions revoked');
  assert.ok(sessionActor(w, out.token));
  assert.deepEqual(out.characters.map(c => c.id).sort(), ['delmont', 'mccray', 'zen-mccray']);
  assert.throws(() => checkSetup(w, {token: issued.setupToken, username: 'nicholas', password: PW}), /invalid or has expired/);
  const t0 = Date.now(), again = issueSetup(w, {accounts: ['other']}, t0);
  assert.throws(() => checkSetup(w, {token: again.setupToken, username: 'someone', password: PW}, t0 + 25 * 3600000), /expired/);
  // a newer link replaces an older pending one for the same account
  const first = issueSetup(w, {accounts: ['other']}), second = issueSetup(w, {accounts: ['other']});
  assert.throws(() => checkSetup(w, {token: first.setupToken, username: 'someone', password: PW}), /invalid/);
  checkSetup(w, {token: second.setupToken, username: 'someone', password: PW});
  assert.throws(() => checkSetup(w, {token: second.setupToken, username: 'NICHOLAS', password: PW}), /already in use/);
  // audit holds no secrets
  assert.ok(w.loginAudit.length >= 2); assert.ok(!JSON.stringify(w.loginAudit).match(/[a-f0-9]{64}/));
});

test('relink rules: different sign-ins need relink, which revokes the old sign-in', async () => {
  const w = world();
  const a = await setUp(w, {accounts: ['delmont']}, {username: 'first'});
  const b = await setUp(w, {accounts: ['mccray']}, {username: 'second'});
  assert.throws(() => issueSetup(w, {accounts: ['delmont', 'mccray']}), /relink/);
  // same sign-in: a reset, keeps the login id and links the extra account
  const lid = w.accounts.delmont.loginId;
  const reset = await setUp(w, {accounts: ['delmont']}, {username: 'first', password: 'another long passphrase'});
  assert.equal(w.accounts.delmont.loginId, lid); assert.equal(sessionActor(w, a.out.token), null); assert.ok(sessionActor(w, reset.out.token));
  issueSetup(w, {accounts: ['delmont', 'mccray'], relink: true});
  assert.equal(sessionActor(w, reset.out.token), null); assert.equal(sessionActor(w, b.out.token), null);
  assert.equal(w.accounts.mccray.loginId, undefined); assert.equal(Object.keys(w.logins).length, 0);
});

test('password sign-in: generic errors, lockout and suspended accounts', async () => {
  const w = world(); await setUp(w, {accounts: ['delmont', 'mccray']}, {username: 'nicholas', email: 'Nick@Example.com'});
  const lock = createLockout();
  const id = await authenticate(() => w, {login: 'NICHOLAS', password: PW}, lock);
  const s = startSession(w, id, false);
  const rec = w.sessions[createHash('sha256').update(s.token).digest('hex')];
  assert.ok(rec.expires - Date.now() <= 86400000 && rec.persistent === false);
  assert.equal(await authenticate(() => w, {login: 'nick@example.com', password: PW}, lock), id, 'email works too');
  await assert.rejects(authenticate(() => w, {login: 'nicholas', password: 'wrong password!!'}, lock), {message: GENERIC_LOGIN_ERROR});
  await assert.rejects(authenticate(() => w, {login: 'nobody-here', password: PW}, lock), {message: GENERIC_LOGIN_ERROR});
  for (let i = 0; i < 4; i++) await assert.rejects(authenticate(() => w, {login: 'nicholas', password: 'wrong password!!'}, lock));
  await assert.rejects(authenticate(() => w, {login: 'nicholas', password: PW}, lock), /Too many/);
  for (const a of ['delmont', 'mccray']) w.accounts[a].suspended = true;
  assert.throws(() => startSession(w, id, true), {message: GENERIC_LOGIN_ERROR});
});

test('switching is confined to the session\'s own sign-in and rotates the token', async () => {
  const w = world();
  const {out} = await setUp(w, {accounts: ['delmont', 'mccray']}, {username: 'nicholas'});
  const stranger = createSession(w, 'other');
  assert.throws(() => switchAccount(w, stranger, {accountId: 'delmont'}), /Sign in with your password/);
  assert.throws(() => switchAccount(w, out.token, {accountId: 'other'}), /unavailable/);
  assert.throws(() => switchAccount(w, out.token, {accountId: 'mccray', characterId: 'other'}), /unavailable/);
  const sw = switchAccount(w, out.token, {accountId: 'mccray', characterId: 'zen-mccray'});
  assert.equal(sessionActor(w, out.token), null); assert.equal(sessionActor(w, sw.token), 'mccray'); assert.equal(sw.persistent, true);
  assert.equal(w.accounts.mccray.actorId, 'zen-mccray');
  assert.equal(sw.characters.find(c => c.current).id, 'zen-mccray');
  // a recovery-key session on a linked account cannot hop to the other account
  const keyed = createSession(w, 'delmont');
  assert.equal(sessionLogin(w, keyed), null);
  assert.throws(() => switchAccount(w, keyed, {accountId: 'mccray'}));
  w.accounts.delmont.suspended = true; assert.throws(() => switchAccount(w, sw.token, {accountId: 'delmont'}), /unavailable/);
});

test('sign out everywhere and password change revoke the right sessions', async () => {
  const w = world();
  const {out} = await setUp(w, {accounts: ['delmont', 'mccray']}, {username: 'nicholas'});
  const other = createSession(w, 'mccray'), bystander = createSession(w, 'other');
  const plan = checkCredentials(w, out.token, 'delmont', {currentPassword: PW, password: 'a brand new passphrase'});
  assert.equal(plan.needCurrent, true);
  assert.equal(await verifyPassword(PW, plan.login.password), true);
  applyCredentials(w, out.token, 'delmont', {identity: plan.identity, loginId: plan.login.id}, await hashPassword('a brand new passphrase', FAST));
  assert.ok(sessionActor(w, out.token), 'current session kept'); assert.equal(sessionActor(w, other), null); assert.ok(sessionActor(w, bystander));
  signOutEverywhere(w, out.token, 'delmont');
  assert.equal(sessionActor(w, out.token), null); assert.ok(sessionActor(w, bystander));
});

test('players without a login can create one; minors refuse email; recovery keys become optional', async () => {
  const w = world();
  const t = createSession(w, 'other');
  assert.throws(() => removeRecoveryKey(w, 'other'), /Set a password/);
  const plan = checkCredentials(w, t, 'other', {username: 'someone', password: PW});
  assert.equal(plan.needCurrent, false);
  issueRecovery(w, 'other');
  applyCredentials(w, t, 'other', {identity: plan.identity, loginId: null}, await hashPassword(PW, FAST));
  assert.ok(sessionLogin(w, t)); assert.equal(loginView(w, t, 'other').username, 'someone');
  removeRecoveryKey(w, 'other'); assert.equal(w.accounts.other.recoveryDigest, undefined);
  const kid = createSession(w, 'kid');
  assert.throws(() => checkCredentials(w, kid, 'kid', {username: 'younger', email: 'kid@example.com', password: PW}), /minor/);
  assert.doesNotThrow(() => checkCredentials(w, kid, 'kid', {username: 'younger', password: PW}));
  const kidSetup = issueSetup(w, {accounts: ['kid']});
  assert.throws(() => checkSetup(w, {token: kidSetup.setupToken, username: 'younger', email: 'k@example.com', password: PW}), /minor/);
});

test('linking by recovery key proves ownership and rotates the key', async () => {
  const w = world();
  const {out} = await setUp(w, {accounts: ['delmont']}, {username: 'nicholas'});
  const key = issueRecovery(w, 'mccray'), old = createSession(w, 'mccray');
  assert.throws(() => linkByRecoveryKey(w, out.token, '0'.repeat(64)), /Invalid recovery key/);
  const r = linkByRecoveryKey(w, out.token, key);
  assert.notEqual(r.recoveryKey, key); assert.equal(sessionActor(w, old), null);
  assert.ok(r.characters.some(c => c.id === 'zen-mccray'));
  assert.throws(() => linkByRecoveryKey(w, out.token, r.recoveryKey), /already linked/);
  assert.ok(switchAccount(w, out.token, {accountId: 'mccray'}).token);
});

test('logins, setups and sessions survive serialisation; roster hides email and hashes', async () => {
  let w = world();
  const {issued, out} = await setUp(w, {characters: ['delmont', 'mccray']}, {username: 'nicholas', email: 'n@example.com'});
  const pending = issueSetup(w, {accounts: ['other']});
  w = JSON.parse(JSON.stringify(w));
  assert.equal(sessionActor(w, out.token), 'delmont'); assert.ok(sessionLogin(w, out.token));
  assert.equal(await authenticate(() => w, {login: 'nicholas', password: PW}), w.accounts.delmont.loginId);
  assert.doesNotThrow(() => checkSetup(w, {token: pending.setupToken, username: 'someone', password: PW}));
  assert.throws(() => checkSetup(w, {token: issued.setupToken, username: 'nicholas', password: PW}));
  const info = rosterInfo(w, w.accounts.delmont);
  assert.deepEqual(info, {characters: [{id: 'delmont', name: 'Lord Delmont'}], hasLogin: true, username: 'nicholas'});
  assert.ok(!JSON.stringify(info).includes('n@example.com'));
  // nothing about game data changed
  assert.equal(w.accounts.delmont.actorId, 'delmont'); assert.deepEqual(w.accounts.mccray.characters, ['mccray', 'zen-mccray']);
});
