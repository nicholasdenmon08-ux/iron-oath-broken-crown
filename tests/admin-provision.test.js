import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {provision, provisionPlan} from '../admin-provision.js';
import {startServer, OPERATOR} from './support/isolated-server.mjs';

const ask = {character: 'mccray', gold: 100, food: 100, reason: 'private alpha session', approval: 'owner 2026-12-23'}, sure = {...ask, confirm: 'PROVISION mccray'};
const world = () => { const w = seedWorld(600); Object.assign(w.actors.mccray, {gold: 0, food: 1, soldiers: 4, army: {levy: 4}}); w.accounts = {acc: {id: 'acc', actorId: 'mccray'}}; return w; };
const run = (w, body = sure, backup = () => 'copy-1') => provision(w, body, {backup, now: 0});

test('it adds to gold and food, records both, and changes nothing else', () => {
  const w = world(), before = structuredClone(w), r = run(w); assert.equal(r.given, true); assert.equal(w.actors.mccray.gold, 100); assert.equal(w.actors.mccray.food, 101);
  assert.deepEqual(w.adminProvisions, [{at: '1970-01-01T00:00:00.000Z', day: w.day, by: 'operator', character: 'mccray', gold: 100, food: 100, before: {gold: 0, food: 1}, after: {gold: 100, food: 101}, reason: ask.reason, approval: ask.approval, backup: 'copy-1'}]);
  delete w.adminProvisions; Object.assign(w.actors.mccray, {gold: 0, food: 1}); assert.deepEqual(w, before);
});
test('once for each character, whatever the approval says', () => { const w = world(); run(w); assert.throws(() => run(w, {...sure, approval: 'another approval'}), /already had/); assert.equal(w.actors.mccray.gold, 100); });
test('refusals leave the world alone', () => {
  const cases = [[{...sure, gold: 101}, /0 to 100/], [{...sure, food: -1}, /0 to 100/], [{...sure, gold: 1.5}, /0 to 100/], [{...sure, gold: '100'}, /0 to 100/], [{...sure, gold: 0, food: 0}, /not both 0/], [{...sure, item: 'sword'}, /Unknown field/], [{...sure, character: '__proto__'}, /Unknown character/], [{...sure, character: 'delmont'}, /a player holds/], [{...sure, approval: ''}, /approved/], [ask, /Confirm with/]];
  for (const [body, why] of cases) { const w = world(), before = structuredClone(w); assert.throws(() => run(w, body), why); assert.deepEqual(w, before, String(why)); }
  for (const act of [w => run(w, sure, () => { throw Error('disk full'); }), w => { w.actors.mccray.alive = false; run(w); }]) { const w = world(); assert.throws(() => act(w)); assert.equal(w.actors.mccray.gold, 0); assert.equal(w.adminProvisions, undefined); }
  const w = world(), before = structuredClone(w); provisionPlan(w, ask); assert.deepEqual(w, before, 'the plan alone changes nothing');
});
test('on a real server: operator only, given once, kept across a restart', {timeout: 180000}, async () => {
  const env = {OPERATOR_SECRET: OPERATOR, ALPHA_INVITE_ONLY: 'yes'}; let srv = await startServer(env); const post = (path, body, token = OPERATOR) => srv.call(path, {token, body});
  const script = () => new Promise(done => { const c = spawn(process.execPath, ['scripts/operator-provision.mjs', '--base', srv.base, '--character', 'mccray', '--gold', '100', '--food', '100', '--reason', ask.reason, '--approval', ask.approval]); let o = ''; for (const s of [c.stdout, c.stderr]) s.on('data', d => { o += d; }); c.stdin.end(OPERATOR + '\ny\n'); c.on('exit', code => done({code, o})); });
  try {
    const player = (await srv.call('/join', {body: {alphaInvite: (await post('/operator/alpha/canonical-invite', {id: 'mccray'})).data.invite}})).data.token, was = (await srv.call('/state', {token: player})).data.actor;
    for (const token of [undefined, player, 'wrong']) for (const path of ['provision', 'provision-check']) assert.ok([401, 403].includes((await srv.call('/operator/alpha/' + path, {token, body: sure})).status));
    const first = await script(); assert.equal(first.code, 0, first.o); assert.match(first.o, /Done\. Ser Aldric McCray went from/); assert.ok(!first.o.includes(OPERATOR), 'the secret is never printed'); assert.notEqual((await script()).code, 0, 'a second run gives nothing');
    await srv.stop({keep: true}); srv = await startServer(env, {dir: srv.dir}); const now = (await srv.call('/state', {token: player})).data.actor;
    assert.equal(now.gold, was.gold + 100); assert.equal(now.food, was.food + 100); for (const k of ['soldiers', 'items', 'equipment', 'relationships']) assert.deepEqual(now[k], was[k], k);
    const log = (await srv.call('/operator/alpha/provisions', {token: OPERATOR})).data; assert.equal(log.length, 1); const copy = JSON.parse(readFileSync(srv.dir + '/backups/' + readdirSync(srv.dir + '/backups').find(f => f.startsWith(log[0].backup)), 'utf8')); assert.equal(copy.actors.mccray.gold, was.gold, 'the backup is from before');
  } finally { await srv.stop(); }
});
