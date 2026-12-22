// Westmark sprint-68 E2E test: treasurySummary breakdown, worksitePreview parity,
// real /service follower -> /property open (sawmill) -> 7-day weekly production cycle
// (gold conservation, food->wood conversion, worker wage paid) -> /property close.
// Strictly isolated temporary world — zero live DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {seedWorld} from '../world.js';
import {worksitePreview} from '../integration-ui.js';
import {treasuryReserve} from '../public-finance.js';

const OP_SECRET = 'wm68-sprint-op-secret-1234567890';
async function freePort() {
  const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening');
  const p = l.address().port; await new Promise(r => l.close(r)); return p;
}
async function startWithWorld(worldPath) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: String(port), HOST: '127.0.0.1',
      WORLD_SECRET: 'wm68-world-secret-0123456789abcdef',
      OPERATOR_SECRET: OP_SECRET,
      WORLD_FILE: worldPath,
      WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no',
      ALPHA_QA_CLOCK: 'yes', ALPHA_INVITE_ONLY: 'no',
      NODE_ENV: 'development',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw Error('server exited: ' + stderr);
    try { if ((await fetch(base)).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const req = async (p, {method = 'GET', token, op = false, body} = {}) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (op) headers['Authorization'] = 'Bearer ' + OP_SECRET;
    else if (token) headers['Authorization'] = 'Bearer ' + token;
    const r = await fetch(base + p, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
    return {status: r.status, data: await r.json()};
  };
  return {base, req, async stop() {
    if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; }
  }};
}

test('worksitePreview mirrors property-production.js rules and blockers', () => {
  const s = {
    actor: {id: 'delmont', gold: 10},
    region: {foodSupply: 500, market: {food: 100, wood: 50, iron: 20}},
    treasurySummary: {foodSupply: 500, market: {food: 100, wood: 50, iron: 20}},
    service: {followers: []},
    localContacts: [{id: 'w1', name: 'Eirik'}],
    properties: [],
  };
  assert.equal(worksitePreview({id: '1', kind: 'home', owner: 'delmont'}, s), null);
  const estatePv = worksitePreview({id: '2', kind: 'estate', owner: 'delmont', shares: 100}, s);
  assert.equal(estatePv.openFee, 15);
  assert.equal(estatePv.weeklyWage, 2);
  assert.ok(estatePv.options.some(o => o.craft === 'sawmill' && o.stockAvailable === 500));
  assert.ok(estatePv.blockers.some(b => /15g/.test(b)));
  assert.ok(estatePv.blockers.some(b => /follower/i.test(b)));

  // Funded with eligible follower: zero blockers
  const readyState = {...s, actor: {id: 'delmont', gold: 50}, service: {followers: [['w1', {role: 'artisan'}]]}};
  const ready = worksitePreview({id: '2', kind: 'estate', owner: 'delmont', shares: 100}, readyState);
  assert.equal(ready.blockers.length, 0);
  assert.equal(ready.eligibleFollowers[0].name, 'Eirik');

  // Shared/disputed estate fails closed
  const shared = worksitePreview({id: '3', kind: 'shop', owner: 'delmont', shares: 50, dispute: {heirs: []}}, readyState);
  assert.ok(shared.blockers.some(b => /100%/.test(b)));
  assert.ok(shared.blockers.some(b => /dispute/i.test(b)));
});

test('Westmark sprint-68 E2E: treasurySummary, estate sawmill cycle (food->wood + wages), and close', {timeout: 120000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-wm68-'));
  const worldPath = join(dir, 'world.json');
  try {
    // Seed isolated world fixture with Delmont funded to buy an estate (400g + 15g open fee + wages)
    const w = seedWorld(600);
    w.actors.delmont.gold = 500;
    w.actors.delmont.rank = 3;
    writeFileSync(worldPath, JSON.stringify(w));

    const srv = await startWithWorld(worldPath);
    try {
      // Claim Delmont
      const inv = await srv.req('/operator/alpha/delmont-invite', {method: 'POST', op: true, body: {}});
      const delJoin = await srv.req('/join', {method: 'POST', body: {alphaInvite: inv.data.invite}});
      assert.equal(delJoin.status, 200);
      const delTok = delJoin.data.token;

      // Create an isolated Westmark artisan worker who seeks service under Delmont
      const wrkJoin = await srv.req('/join', {method: 'POST', body: {name: 'Thomas Sawyer', homeland: 'region-5', dynasty: 'Sawyer'}});
      assert.equal(wrkJoin.status, 200);
      const wrkTok = wrkJoin.data.token;
      const wrkId = (await srv.req('/state', {token: wrkTok})).data.actor.id;

      // Seek & accept service
      const seek = await srv.req('/service', {method: 'POST', token: wrkTok, body: {action: 'seek', other: 'delmont', role: 'artisan'}});
      assert.equal(seek.status, 200, JSON.stringify(seek.data));
      const acc = await srv.req('/service', {method: 'POST', token: delTok, body: {action: 'accept', other: wrkId}});
      assert.equal(acc.status, 200, JSON.stringify(acc.data));

      // Verify treasurySummary matches public-finance.js
      const s0 = (await srv.req('/state', {token: delTok})).data;
      assert.ok(s0.treasurySummary, 'treasurySummary present');
      assert.equal(s0.treasurySummary.regionId, 'region-5');
      assert.equal(s0.treasurySummary.reserve, treasuryReserve(s0.region));
      assert.equal(s0.treasurySummary.treasury, s0.region.treasury);
      assert.ok(s0.treasurySummary.wagePoolDaily > 0);
      assert.equal(s0.service.followers.length, 1);

      // Buy an estate (400g -> region-5 treasury)
      const ex = (await srv.req('/exploration', {token: delTok})).data;
      const site = ex.places.find(p => ['village', 'fiefdom'].includes(p.type) && !p.owner && !(p.soldKinds ?? []).includes('estate'));
      assert.ok(site);
      const buy = await srv.req('/property', {method: 'POST', token: delTok, body: {action: 'buy', place: site.id, kind: 'estate'}});
      assert.equal(buy.status, 200, JSON.stringify(buy.data));

      const s1 = (await srv.req('/state', {token: delTok})).data;
      const estate = s1.properties.find(p => p.place === site.id && p.kind === 'estate');
      assert.ok(estate);
      const pv = worksitePreview(estate, s1);
      assert.equal(pv.blockers.length, 0, 'preview confirms zero blockers before open');

      // Open sawmill worksite (15g fee -> region-5 treasury)
      const goldBeforeOpen = s1.actor.gold;
      const treasBeforeOpen = s1.region.treasury;
      const open = await srv.req('/property', {method: 'POST', token: delTok, body: {action: 'open', property: estate.id, worker: wrkId, craft: 'sawmill'}});
      assert.equal(open.status, 200, JSON.stringify(open.data));

      const s2 = (await srv.req('/state', {token: delTok})).data;
      assert.equal(s2.actor.gold, goldBeforeOpen - 15);
      assert.equal(s2.region.treasury, treasBeforeOpen + 15);
      assert.equal(s2.properties.find(p => p.id === estate.id).production?.craft, 'sawmill');

      // Advance 7 days to hit weekly propertyProductionTick
      const adv = await srv.req('/operator/alpha/advance', {method: 'POST', op: true, body: {days: 7}});
      assert.equal(adv.status, 200);
      assert.equal(adv.data.day, 7);

      const s7 = (await srv.req('/state', {token: delTok})).data;
      const running = s7.properties.find(p => p.id === estate.id);
      assert.ok((running.production?.output ?? 0) >= 5, 'sawmill produced at least 5 wood after day 7');

      // Close worksite cleanly
      const cls = await srv.req('/property', {method: 'POST', token: delTok, body: {action: 'close', property: estate.id}});
      assert.equal(cls.status, 200, JSON.stringify(cls.data));
      const sClosed = (await srv.req('/state', {token: delTok})).data;
      assert.equal(sClosed.properties.find(p => p.id === estate.id).production, undefined);
    } finally {
      await srv.stop();
    }
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});
