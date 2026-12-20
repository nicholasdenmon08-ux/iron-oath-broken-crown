// Field battle over HTTP on an isolated server: authenticated, triggered by a real hostile army, costs one of the
// day's activities, locks the army's other orders while it is fought, and never moves the world clock.
import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {startServer} from './support/isolated-server.mjs';

test('field battle routes: auth, real trigger, turn cost, lock, resolution without clock movement', {timeout: 120000}, async () => {
  let srv = await startServer();
  try {
    const token = await srv.join('Field Tester', 'region-1');
    const s0 = await srv.call('/state', {token});
    const me = s0.data.actor?.id ?? s0.data.life?.id;
    await srv.stop({keep: true});
    const file = join(srv.dir, 'world.json'), w = JSON.parse(readFileSync(file, 'utf8'));
    const id = me ?? Object.values(w.accounts).find(a => a.actorId)?.actorId, a = w.actors[id];
    a.age = Math.max(a.age ?? 0, 25); a.soldiers = 60; a.army = {sword: 30, archer: 15, heavyCavalry: 5, levy: 10};
    const foe = Object.values(w.actors).find(x => x.kind === 'npc' && x.alive && x.realm !== a.realm && x.age >= 18);
    foe.regionId = a.regionId; foe.soldiers = 50; foe.army = {spear: 30, levy: 20};
    const home = Object.values(w.regions).find(r => r.realm === a.realm), enemy = Object.values(w.regions).find(r => r.realm === foe.realm);
    (w.treaties ??= {})[[home.id, enemy.id].sort().join(':')] = 'war';
    writeFileSync(file, JSON.stringify(w));
    srv = await startServer({}, {dir: srv.dir});
    assert.equal((await srv.call('/tactical')).status, 401);
    const o = await srv.call('/tactical', {token}); assert.equal(o.status, 200);
    assert.equal(o.data.enemies.find(e => e.id === foe.id)?.why, null);
    assert.ok(!JSON.stringify(o.data).includes('"soldiers":50'), 'enemy strength is approximate');
    const day = (await srv.call('/state', {token})).data.day;
    assert.equal((await srv.call('/tactical', {token, body: {action: 'engage', defender: foe.id}})).status, 400);
    const e = await srv.call('/tactical/engage', {token, body: {defender: foe.id}}); assert.equal(e.status, 200, JSON.stringify(e.data));
    assert.equal((await srv.call('/march', {token, body: {destination: home.id}})).status, 400);
    const v = (await srv.call('/tactical', {token})).data; assert.ok(v.inBattle); assert.equal(v.battle.status, 'deployment'); assert.ok(!('seed' in v.battle));
    assert.equal((await srv.call('/tactical', {token, body: {action: 'deploy', placements: []}})).status, 200);
    let status = 'active';
    for (let i = 0; i < 30 && status === 'active'; i++) { const r = await srv.call('/tactical', {token, body: {action: 'orders', orders: []}}); assert.equal(r.status, 200, JSON.stringify(r.data)); status = r.data.result; }
    assert.equal(status, 'resolved');
    const after = (await srv.call('/tactical', {token})).data;
    assert.ok(!after.inBattle); assert.equal(after.last.view.status, 'resolved'); assert.ok(after.last.result.summary);
    assert.equal((await srv.call('/state', {token})).data.day, day, 'the clock did not move');
  } finally { await srv.stop(); }
});
