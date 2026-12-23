// Robbers on the road over HTTP: the switch, what the page and the phone receive, a fight to its end, and the way on.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {startServer} from './support/isolated-server.mjs';

test('real server: robbers bar the road, are fought to the end, and the journey goes on', {timeout: 240000}, async () => {
  const env = {RUN_CLOCK: 'no', ROAD_ENCOUNTERS_V2: 'on', ROAD_HOSTILE: 'on'}; let srv = await startServer(env);
  try {
    const token = await srv.join('Robbed Tester', 'region-1'), file = join(srv.dir, 'world.json');
    const ex = (await srv.call('/exploration', {token})).data; let went = null;
    for (const p of [...ex.neighborPlaces, ...ex.places]) if ((await srv.call('/personal-travel', {token, body: {destination: p.id}})).status === 200) { went = (await srv.call('/exploration', {token})).data; if (went.journey) break; }
    assert.ok(went?.journey, 'on the road'); await srv.stop({keep: true});
    const w = JSON.parse(readFileSync(file, 'utf8')), a = Object.values(w.actors).find(x => x.name === 'Robbed Tester'), place = went.location ?? went.town;
    const foe = Object.values(w.actors).find(x => x.alive && x.kind === 'npc' && !x.accountId && x.id !== 'rowan' && x.age >= 25 && !x.provisionalAge && x.regionId === a.regionId && !(x.soldiers > 0) && !Object.values(w.castles ?? {}).some(c => Object.values(c.posts).some(q => q.id === x.id)));
    foe.health = 100; a.gold = 200; w.exploration.encounters = {[a.id]: {day: w.day, place, region: a.regionId, contact: foe.id, name: foe.name, kind: 'robber', road: true, hostile: true, band: [foe.id], demand: 20}};
    w.exploration.journeys[a.id].paused = {day: w.day, at: place, held: 0}; writeFileSync(file, JSON.stringify(w));
    srv = await startServer(env, {dir: srv.dir}); const seen = async () => (await srv.call('/exploration', {token})).data, answer = choice => srv.call('/road-encounter', {token, body: {choice}});
    let v = await seen(); assert.equal(v.encounter.hostile, true); assert.deepEqual(v.encounter.choices.map(c => c.choice), ['pay', 'flee']); assert.equal(v.bout.status, 'offer'); assert.equal(v.bout.available, true);
    assert.equal((await answer('continue')).status, 400); assert.equal((await srv.call('/personal-combat', {token, body: {action: 'start'}})).status, 200);
    v = await seen(); assert.equal(v.bout.status, 'active'); assert.ok(v.bout.actions.includes('retreat')); assert.ok(!JSON.stringify(v.bout).includes('seed')); assert.equal((await answer('pay')).status, 400, 'too late to pay');
    let bout = v.bout; for (let i = 0; i < 25 && bout.status === 'active'; i++) bout = (await srv.call('/personal-combat', {token, body: {action: 'attack'}})).data.result;
    assert.equal(bout.status, 'resolved'); assert.ok(bout.outcome); v = await seen(); assert.equal(v.encounter.outcome.result, bout.outcome.result);
    assert.equal((await srv.call('/state', {token})).data.actor.gold, 200 - bout.outcome.taken); assert.equal((await answer('continue')).status, 200);
    v = await seen(); assert.equal(v.encounter, null); assert.ok(v.journey && !v.journey.paused);
    const phone = await (await fetch(srv.base + '/')).text(); assert.match(phone, /Robbers on the road/); assert.match(phone, /Break away/);
  } finally { await srv.stop(); }
});
