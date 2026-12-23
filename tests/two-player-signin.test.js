// Two people, two computers: McCray and Korben each claimed by their own one-time invite, with their own password and session.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {message} from '../safety.js';
import {startServer, OPERATOR} from './support/isolated-server.mjs';

test('McCray and Korben sign in separately and cannot reach each other\'s character', {timeout: 180000}, async () => {
  const srv = await startServer({OPERATOR_SECRET: OPERATOR, ALPHA_INVITE_ONLY: 'yes'});
  try {
    const {call} = srv, claim = async (id, username, password) => {
      const invite = (await call('/operator/alpha/canonical-invite', {token: OPERATOR, body: {id}})).data.invite; assert.match(invite, /^[a-f0-9]{64}$/);
      const joined = await call('/join', {body: {alphaInvite: invite}}); assert.equal(joined.status, 200);
      const again = await call('/join', {body: {alphaInvite: invite}}); assert.notEqual(again.status, 200, 'an invite works once');
      const set = await call('/account/credentials', {token: joined.data.token, body: {username, password}}); assert.equal(set.status, 200, JSON.stringify(set.data));
      const signed = await call('/login', {body: {login: username, password, persistent: true}}); assert.equal(signed.status, 200);
      return {token: signed.data.token, username, password};
    };
    const m = await claim('mccray', 'mccray-player', 'a long private phrase one'), k = await claim('korben-mccray', 'korben-player', 'another private phrase two');
    assert.notEqual(m.token, k.token);
    const state = async t => (await call('/state', {token: t})).data;
    assert.equal((await state(m.token)).actor.id, 'mccray'); const young = await state(k.token); assert.equal(young.actor.id, 'korben-mccray'); assert.ok(young.actor.age < 18, 'Korben stays a child character');
    // Neither sign-in lists or can switch to the other.
    for (const [who, other] of [[m, 'korben-mccray'], [k, 'mccray']]) {
      const own = (await call('/account/login', {token: who.token})).data; assert.ok(!JSON.stringify(own.characters.map(c => c.id)).includes('"' + other + '"'));
      assert.notEqual((await call('/account/switch', {token: who.token, body: {accountId: other}})).status, 200);
    }
    assert.notEqual((await call('/login', {body: {login: m.username, password: k.password}})).status, 200);
    // Ending one person's sessions leaves the other signed in.
    assert.equal((await call('/account/signout-all', {token: m.token, body: {}})).status, 200);
    assert.equal((await call('/state', {token: m.token})).status, 401); assert.equal((await call('/state', {token: k.token})).status, 200);
    const w = JSON.parse(readFileSync(join(srv.dir, 'world.json'), 'utf8'));
    for (const id of ['mccray', 'korben-mccray']) { assert.equal(w.accounts[id].ageBand, 'unknown'); assert.ok(!w.accounts[id].ageVerified); }
    // Age is not assumed, so free text (which no route offers today) is refused in both directions.
    for (const [from, to] of [['mccray', 'korben-mccray'], ['korben-mccray', 'mccray']]) assert.throws(() => message(w, from, to, 'hello'), /communication unavailable/);
    assert.notEqual(w.accounts.mccray.loginId, w.accounts['korben-mccray'].loginId); assert.equal(Object.values(w.logins).length, 2);
    for (const p of [m.password, k.password]) assert.ok(!JSON.stringify(w).includes(p), 'no password is stored');
  } finally { await srv.stop(); }
});
