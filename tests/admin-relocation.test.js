import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {relocate, relocationPlan} from '../admin-relocation.js';
import {whereabouts} from '../settlement-view.js';
import {startServer, OPERATOR} from './support/isolated-server.mjs';

const CASTLE = 'region-5-p0-c0-f0-fort', ABBEY = 'region-5-p6-c0-f0-temple';
const ask = {character: 'mccray', place: CASTLE, reason: 'private alpha session', approval: 'owner 2026-12-23'}, sure = {...ask, confirm: 'RELOCATE mccray'};
function world() { // McCray as on the live game: poor, four levies camped at an abbey
  const w = seedWorld(600); initializeGeography(w); const a = w.actors.mccray;
  Object.assign(a, {regionId: 'region-5', soldiers: 4, army: {levy: 4}, gold: 7, food: 1, items: {s1: {id: 's1', type: 'sword', durability: 80}}, equipment: {main: 's1'}, relationships: {delmont: {type: 'friend', trust: 61}}});
  w.accounts = {acc: {id: 'acc', actorId: 'mccray'}}; w.exploration = {journeys: {}, locations: {mccray: ABBEY}, encounters: {}}; w.encampments = {mccray: {region: 'region-5', place: ABBEY, since: 0, soldiers: 4}}; return w;
}
const run = (w, body = sure, backup = () => 'copy-1') => relocate(w, body, {backup, now: 0});

test('only the place and the camp change; possessions, soldiers and ties are exactly as they were', () => {
  const w = world(), before = structuredClone(w), r = run(w);
  assert.equal(r.moved, true); assert.equal(whereabouts(w, 'mccray').place.id, CASTLE); assert.equal(w.encampments.mccray.place, CASTLE);
  assert.deepEqual(w.actors, before.actors);
  assert.deepEqual(w.adminRelocations, [{at: '1970-01-01T00:00:00.000Z', day: w.day, by: 'operator', character: 'mccray', from: ABBEY, to: CASTLE, campMoved: true, soldiers: 4, reason: ask.reason, approval: ask.approval, backup: 'copy-1'}]);
  delete w.adminRelocations; w.exploration.locations.mccray = ABBEY; w.encampments.mccray.place = ABBEY; assert.deepEqual(w, before, 'nothing else in the world moved');
});
test('asking again does nothing, and one approval is good for one move', () => {
  const w = world(); run(w); assert.equal(run(w).moved, false); assert.equal(w.adminRelocations.length, 1);
  w.exploration.locations.mccray = ABBEY; w.encampments.mccray.place = ABBEY; assert.throws(() => run(w), /already been used/);
});
test('it refuses, and leaves the world alone, whenever the move is not simple', () => {
  const cases = [
    [w => { w.actors.mccray.alive = false; }, /dead/], [w => { w.travel = {mccray: {destination: 'region-4'}}; }, /march/], [w => { w.exploration.journeys.mccray = {destination: CASTLE, due: 9}; }, /On the road/],
    [w => { w.warLedger = {captives: {mccray: {}}}; }, /captive/], [w => { w.exploration.encounters.mccray = {}; }, /encounter/], [w => { w.tactical = {active: {mccray: 'b'}}; }, /battle/], [w => { w.encampments.mccray.delegate = {officer: 'x'}; }, /another commander/],
    [w => { w.exploration.locations.mccray = 'region-5-p0-c0-f1'; }, /camped somewhere else/], [w => { w.accounts = {}; }, /a player holds/], [w => { w.actors.mccray.regionId = 'region-4'; }, /in the kingdom/]];
  for (const [change, why] of cases) { const w = world(); change(w); const before = structuredClone(w); assert.throws(() => run(w), why); assert.deepEqual(w, before, String(why)); }
  for (const [body, why] of [[{...sure, gold: 5}, /Unknown field/], [{...sure, character: 'nobody'}, /Unknown character/], [{...sure, place: '__proto__'}, /Unknown place/], [{...sure, reason: ''}, /reason/], [ask, /Confirm with/]]) { const w = world(), before = structuredClone(w); assert.throws(() => run(w, body), why); assert.deepEqual(w, before); }
});
test('no backup, no move', () => { const w = world(), before = structuredClone(w); assert.throws(() => run(w, sure, () => { throw Error('disk full'); }), /backup could not be written/); assert.deepEqual(w, before); });
test('the plan alone changes nothing', () => { const w = world(), before = structuredClone(w); assert.equal(relocationPlan(w, ask).campMoves, true); assert.deepEqual(w, before); });

test('on a real server: operator only, saved across a restart, and the player finds themselves there', {timeout: 180000}, async () => {
  const env = {OPERATOR_SECRET: OPERATOR, ALPHA_INVITE_ONLY: 'yes'}; let srv = await startServer(env); const post = (path, body, token = OPERATOR) => srv.call(path, {token, body});
  try {
    const invite = (await post('/operator/alpha/canonical-invite', {id: 'mccray'})).data.invite, player = (await srv.call('/join', {body: {alphaInvite: invite}})).data.token;
    await srv.stop({keep: true}); const file = srv.dir + '/world.json', w = JSON.parse(readFileSync(file, 'utf8')), like = world();
    for (const k of ['soldiers', 'army', 'gold', 'food', 'items', 'equipment']) w.actors.mccray[k] = like.actors.mccray[k];
    w.exploration = {...(w.exploration ?? {journeys: {}, encounters: {}}), locations: {...w.exploration?.locations, mccray: ABBEY}}; w.encampments = {mccray: {...like.encampments.mccray}}; writeFileSync(file, JSON.stringify(w));
    srv = await startServer(env, {dir: srv.dir});
    for (const token of [undefined, player, 'wrong']) for (const path of ['relocate', 'relocate-check']) assert.ok([401, 403].includes((await srv.call('/operator/alpha/' + path, {token, body: sure})).status));
    assert.equal((await post('/operator/alpha/relocate', {...sure, character: 'nobody'})).status, 404); assert.equal((await post('/operator/alpha/relocate', ask)).status, 400);
    const before = (await srv.call('/state', {token: player})).data; assert.equal(before.whereabouts.place.id, ABBEY);
    const out = await new Promise(done => { const c = spawn(process.execPath, ['scripts/operator-relocate.mjs', '--base', srv.base, '--character', 'mccray', '--place', CASTLE, '--reason', ask.reason, '--approval', ask.approval]); let o = ''; c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { o += d; }); c.stdin.end(OPERATOR + '\ny\n'); c.on('close', code => done({code, o})); });
    assert.equal(out.code, 0, out.o); assert.match(out.o, /reads Ser Aldric McCray back at Castle Delmont/); assert.ok(!out.o.includes(OPERATOR), 'the secret is never printed');
    await srv.stop({keep: true}); srv = await startServer(env, {dir: srv.dir});
    const after = (await srv.call('/state', {token: player})).data; assert.equal(after.whereabouts.place.id, CASTLE);
    for (const k of ['gold', 'food', 'soldiers', 'items', 'equipment', 'relationships']) assert.deepEqual(after.actor[k], before.actor[k], k);
    assert.equal((await srv.call('/settlement?place=' + CASTLE, {token: player})).data.status, 'Currently present');
    const log = (await srv.call('/operator/alpha/relocations', {token: OPERATOR})).data; assert.equal(log.length, 1);
    const copy = JSON.parse(readFileSync(srv.dir + '/backups/' + readdirSync(srv.dir + '/backups').find(f => f.startsWith(log[0].backup)), 'utf8')); assert.equal(copy.exploration.locations.mccray, ABBEY, 'the backup is from before the move');
  } finally { await srv.stop(); }
});
