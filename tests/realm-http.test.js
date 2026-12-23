// A ruler over HTTP: budget, a road, a petition, a war and its peace, kept across a restart of the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {startServer} from './support/isolated-server.mjs';

test('real server: a ruler governs, is petitioned, goes to war and makes peace, and all of it is kept', {timeout: 240000}, async () => {
  const env = {RUN_CLOCK: 'no'}; let srv = await startServer(env);
  try {
    const token = await srv.join('Ruling Tester', 'region-1'), other = await srv.join('Plain Tester', 'region-2'), file = join(srv.dir, 'world.json'); await srv.stop({keep: true});
    const edit = f => { const w = JSON.parse(readFileSync(file, 'utf8')), a = Object.values(w.actors).find(x => x.name === 'Ruling Tester'); f(w, a); writeFileSync(file, JSON.stringify(w)); return a.id; };
    const me = edit((w, a) => { const r = w.regions['region-1']; r.owner = a.id; r.treasury = 3000; const from = Object.values(w.actors).find(x => x.kind === 'npc' && x.regionId === 'region-1' && x.age >= 18);
      w.lordship = {serial: 1, projects: {}, budgets: {}, petitions: {'petition-1': {id: 'petition-1', kind: 'tax', region: r.id, from: from.id, to: a.id, place: null, day: w.day, due: w.day + 21, fact: 'tax stands at 16%', status: 'pending'}}, history: []}; r.tax = 16; });
    srv = await startServer(env, {dir: srv.dir}); const state = async t => (await srv.call('/state', {token: t})).data, act = (route, body, t = token) => srv.call(route, {token: t, body});
    let s = await state(token); const [d] = s.lordship.domains; assert.equal(d.id, 'region-1'); assert.equal(s.lordship.petitions.length, 1); assert.deepEqual((await state(other)).lordship.domains, []); assert.ok(!JSON.stringify(await state(other)).includes('petition-1'));
    assert.equal((await act('/lordship', {action: 'budget', region: 'region-1', repairs: 10})).status, 200); assert.equal((await act('/lordship', {action: 'budget', region: 'region-1', repairs: 10}, other)).status, 400);
    assert.equal((await act('/lordship', {action: 'build', kind: 'road', place: d.sites.road[0].id})).status, 200); assert.equal((await act('/lordship', {action: 'answer', petition: 'petition-1', accept: true})).status, 200);
    assert.equal((await act('/lordship', {action: 'answer', petition: '__proto__', accept: true})).status, 400); assert.equal((await act('/lordship', {action: 'build', kind: 'constructor', place: d.sites.road[0].id})).status, 400);
    const target = s.realmWars.declare.find(x => x.available); assert.ok(target); assert.equal((await act('/realm-war', {action: 'declare', from: target.from, to: target.to, cause: 'conquest'}, other)).status, 400);
    assert.equal((await act('/realm-war', {action: 'declare', from: target.from, to: target.to, cause: 'conquest'})).status, 200); await srv.stop({keep: true});
    edit(w => { const x = Object.values(w.realmWars.records)[0], side = w.regions[x.attacker].owner === me ? 'defender' : 'attacker'; x.offer = {by: side, day: w.day, due: w.day + 14, terms: {reparations: 0, cede: [], restore: [], prisoners: true}}; });
    srv = await startServer(env, {dir: srv.dir}); s = await state(token); assert.equal(s.regions?.['region-1']?.tax ?? 14, 14); assert.equal(s.lordship.works[0].status, 'building'); assert.equal(s.lordship.domains[0].budget.repairs, 10); assert.equal(s.lordship.petitions.length, 0);
    const war = s.realmWars.wars.find(x => x.status === 'active'); assert.ok(war.offer && !war.offer.mine); assert.equal((await act('/realm-war', {action: 'answer', war: war.id, accept: true}, other)).status, 400);
    assert.equal((await act('/realm-war', {action: 'answer', war: war.id, accept: true})).status, 200); assert.ok((await state(token)).realmWars.wars.every(x => x.status !== 'active'));
  } finally { await srv.stop(); }
});
