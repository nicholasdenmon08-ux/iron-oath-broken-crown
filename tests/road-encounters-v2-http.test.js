// Mid-journey road encounters over HTTP (lane #12): an isolated seeded server (RUN_CLOCK=no, the QA clock, the switch
// ON), the same API the desktop page and the phone page read. Pause -> choose -> refresh -> restart -> resume, and a
// restart with the switch OFF releases a held party (save compatibility). Never touches a real world file.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startServer, OPERATOR} from './support/isolated-server.mjs';

const ON = {OPERATOR_SECRET: OPERATOR, ALPHA_QA_CLOCK: 'yes', ROAD_ENCOUNTERS_V2: 'on'};

// Economical with requests (the server allows 60 a minute): one read a day, a long trip across a border, one advance.
async function stoppedOnTheRoad(srv, t) {
  for (let tries = 0; tries < 36; tries++) {
    if (tries >= 12) await new Promise(r => setTimeout(r, 1100)); // stay under 60 requests a minute on long searches
    const r = await srv.call('/exploration', {token: t}), v = r.data;
    if (!v?.places) throw Error('exploration ' + r.status + ': ' + JSON.stringify(v).slice(0, 200));
    if (v.encounter?.road) return v;
    if (v.encounter) await srv.call('/road-encounter', {token: t, body: {choice: 'continue'}});
    if (!v.journey) for (const p of [...v.neighborPlaces].sort((x, y) => x.id < y.id ? -1 : 1)) if ((await srv.call('/personal-travel', {token: t, body: {destination: p.id}})).status === 200) break;
    const adv = await srv.call('/operator/alpha/advance', {token: OPERATOR, body: {days: 1}});
    assert.equal(adv.status, 200, JSON.stringify(adv.data));
  }
  throw Error('never stopped on the road');
}

test('HTTP: pause, choices, refresh and restart, resume; the atlas marks the party where it stands', {timeout: 240000}, async () => {
  let srv = await startServer(ON);
  try {
    const t = await srv.join('Road Tester', 'region-1');
    const v = await stoppedOnTheRoad(srv, t), enc = v.encounter;
    // desktop and phone read this one shape
    for (const k of ['day', 'place', 'placeName', 'kind', 'road', 'paused', 'held', 'contact', 'name', 'figure', 'access', 'choices']) assert.ok(k in enc, k);
    assert.equal(enc.paused, true); assert.ok(v.journeyView.paused); assert.equal(v.journeyView.paused.at.id, enc.place);
    const choices = enc.choices.map(c => c.choice);
    assert.ok(choices.includes('continue') && choices.includes('ignore') && choices.includes('help'));
    assert.ok(!choices.some(c => /toll|search/.test(c)));
    const atlas = async () => (await srv.call('/atlas/live', {token: t})).data.items.find(i => i.own && i.kind === 'traveller');
    const at = await atlas();
    assert.equal(at.paused, true); assert.equal(at.motion, undefined);
    // refresh: the same stop
    assert.deepEqual((await srv.call('/exploration', {token: t})).data.encounter, enc);
    // restart (same world file): the same stop, still held after a day passes while the player is here
    await srv.stop({keep: true}); srv = await startServer(ON, {dir: srv.dir});
    const after = (await srv.call('/exploration', {token: t})).data;
    assert.deepEqual(after.encounter, enc); assert.equal(after.journey.due, v.journey.due);
    assert.equal((await srv.call('/operator/alpha/advance', {token: OPERATOR, body: {days: 1}})).status, 200);
    const held = (await srv.call('/exploration', {token: t})).data;
    assert.equal(held.journey.due, v.journey.due + 1, 'held one day: arrival moves with it'); assert.equal(held.encounter.held, 1);
    assert.deepEqual([(await atlas()).x, (await atlas()).y], [at.x, at.y], 'the marker stays at the real stopping place');
    // choose: talk (or the access refusal, with its reason), help with gold through the gift, then resume
    const talk = await srv.call('/road-encounter', {token: t, body: {choice: 'talk'}});
    if (enc.access.allowed) { assert.equal(talk.status, 200, JSON.stringify(talk.data)); assert.ok(talk.data.result.dialogue.length >= 1); }
    else { assert.equal(talk.status, 400); assert.equal(talk.data.error, enc.access.reason); }
    const gold0 = (await srv.call('/state', {token: t})).data.actor.gold;
    const offer = enc.choices.find(c => c.choice === 'help');
    const help = await srv.call('/road-encounter', {token: t, body: {choice: 'help', gold: 1}});
    if (offer.available) { assert.equal(help.status, 200, JSON.stringify(help.data)); assert.equal(help.data.result.spent, 1); assert.equal((await srv.call('/state', {token: t})).data.actor.gold, gold0 - 1); }
    else { assert.equal(help.status, 400, 'the gift rule refuses, as the offer said'); assert.equal((await srv.call('/state', {token: t})).data.actor.gold, gold0, 'nothing charged'); }
    assert.equal((await srv.call('/road-encounter', {token: t, body: {choice: 'toll'}})).status, 400);
    const go = await srv.call('/road-encounter', {token: t, body: {choice: 'continue'}});
    assert.equal(go.status, 200); assert.equal(go.data.result.resumed, true);
    const moving = (await srv.call('/exploration', {token: t})).data;
    assert.equal(moving.encounter, null); assert.equal(moving.journeyView.paused, undefined);
    assert.equal((await srv.call('/operator/alpha/advance', {token: OPERATOR, body: {days: 1}})).status, 200);
    const on = await atlas(); if (on) assert.ok(on.progress > at.progress, 'moving on from where it stood');
    // the pages that render it
    assert.match(await (await fetch(srv.base + '/road-encounter-card.js')).text(), /export function roadStopModel/);
    assert.match(await (await fetch(srv.base + '/')).text(), /v\.encounter\?\.road/);
  } finally { await srv.stop(); }
});

test('HTTP: a world saved with a held party, restarted with the switch OFF, releases it uncharged and serves the old shape', {timeout: 240000}, async () => {
  let srv = await startServer(ON);
  try {
    const t = await srv.join('Switch Tester', 'region-2');
    const v = await stoppedOnTheRoad(srv, t);
    await srv.stop({keep: true}); srv = await startServer({OPERATOR_SECRET: OPERATOR, ALPHA_QA_CLOCK: 'yes'}, {dir: srv.dir});
    const off = (await srv.call('/exploration', {token: t})).data;
    assert.equal(off.encounter, null); assert.equal(off.journey.paused, undefined); assert.equal(off.journey.due, v.journey.due);
    assert.equal((await srv.call('/road-encounter', {token: t, body: {choice: 'help', gold: 1}})).status, 400, 'no v2 choices with the switch off');
  } finally { await srv.stop(); }
});
