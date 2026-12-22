// Unification of Westmark vertical slice E2E test (isolated temporary world — zero live DB).
// Exercises: login -> steward briefing -> property/workforce decision -> travel preview/start ->
// recruit -> wardrobe equip -> diplomacy/fealty/patronage -> autonomous days advance ->
// chronicle filler suppression & privacy guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {stewardBriefing, propertyPreview} from '../integration-ui.js';

const OP_SECRET = 'westmark-rc-67-operator-secret-123456';
async function freePort() {
  const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening');
  const p = l.address().port; await new Promise(r => l.close(r)); return p;
}
async function startIsolated(extraEnv = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'iron-wm67-'));
  const port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: String(port), HOST: '127.0.0.1',
      WORLD_SECRET: 'wm67-world-secret-0123456789abcdef',
      OPERATOR_SECRET: OP_SECRET,
      WORLD_FILE: join(dir, 'world.json'),
      WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no',
      ALPHA_QA_CLOCK: 'yes', ALPHA_INVITE_ONLY: 'no',
      NODE_ENV: 'development',
      IRON_OATH_MAP_FLYOUT: '', IRON_OATH_CINEMATIC_SHELL: '',
      ...extraEnv,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw Error('server exited: ' + stderr);
    try { if ((await fetch(base)).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const req = async (path, {method = 'GET', token, op = false, body} = {}) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (op) headers['Authorization'] = 'Bearer ' + OP_SECRET;
    else if (token) headers['Authorization'] = 'Bearer ' + token;
    const r = await fetch(base + path, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
    const data = await r.json();
    return {status: r.status, data};
  };
  return {base, dir, req, async stop() {
    if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; }
    await rm(dir, {recursive: true, force: true});
  }};
}

test('Westmark vertical slice E2E on isolated world: briefing, property, travel, recruit, wardrobe, fealty & autonomy', {timeout: 120000}, async () => {
  const srv = await startIsolated({IRON_OATH_MAP_FLYOUT: '1', IRON_OATH_CINEMATIC_SHELL: '1'});
  try {
    // 1. Both feature flags explicitly on for RC preview
    const flags = await srv.req('/shell-flags');
    assert.equal(flags.status, 200);
    assert.deepEqual(flags.data, {mapFlyout: true, cinematicShell: true});

    // 2. Claim Lord Delmont via operator canonical invite (zero live DB)
    const inv = await srv.req('/operator/alpha/delmont-invite', {method: 'POST', op: true, body: {}});
    assert.equal(inv.status, 200);
    const joined = await srv.req('/join', {method: 'POST', body: {alphaInvite: inv.data.invite}});
    assert.equal(joined.status, 200);
    assert.match(joined.data.story, /Delmont/);
    const token = joined.data.token;

    // 3. Initial state + Steward Briefing + political lords metadata & privacy
    const s0 = (await srv.req('/state', {token})).data;
    assert.equal(s0.region.id, 'region-5');
    assert.equal(s0.region.name, 'Westmark');
    assert.ok(s0.life.populationCapacity.workers > 0);
    assert.ok(s0.life.populationCapacity.recruitable > 0);
    assert.ok(s0.politics.vassals.some(v => v.id === 'mccray'), 'McCray starts sworn to Delmont');
    assert.ok(s0.politics.vassals.some(v => v.id === 'nat-stevenson'), 'Stevenson starts sworn to Delmont');
    const thomas = s0.politics.lords.find(l => l.id === 'npc-5-0');
    assert.ok(thomas, 'Sir Thomas Humphreys appears in Westmark-sorted lords');
    assert.equal(thomas.regionId, 'region-5');
    assert.equal(thomas.fiefdom, 'Bryn y Ddraig');
    assert.equal(thomas.swornTo, null);
    assert.equal(thomas.loyalty, null, 'unsworn lord loyalty is never leaked');
    assert.equal(thomas.allegianceStatus, 'unknown');

    // Pure UI models match authoritative /state
    const brief = stewardBriefing(s0);
    assert.ok(brief.metrics.some(m => m.label === 'Regional Treasury'));
    assert.ok(brief.metrics.some(m => m.label === 'Workforce / Recruitable'));
    assert.ok(brief.localOther.some(l => l.id === 'npc-5-0'));
    assert.ok(brief.objectives.some(o => o.page === 'Fealty'));
    assert.ok(brief.objectives.some(o => o.page === 'Health & gear'));

    const homePrev = propertyPreview('home', s0);
    assert.equal(homePrev.cost, 60);
    assert.equal(homePrev.weeklyBase, 1);
    assert.equal(homePrev.affordable, true);
    assert.equal(homePrev.regionTreasury, s0.region.treasury);

    // 4. Resource / property purchase decision in Westmark
    const ex = (await srv.req('/exploration', {token})).data;
    const village = ex.places.find(p => ['village', 'fiefdom'].includes(p.type) && !p.owner && !(p.soldKinds ?? []).includes('home'));
    assert.ok(village, 'available Westmark village found');
    const buy = await srv.req('/property', {method: 'POST', token, body: {action: 'buy', place: village.id, kind: 'home'}});
    assert.equal(buy.status, 200);
    const s1 = (await srv.req('/state', {token})).data;
    assert.equal(s1.actor.gold, s0.actor.gold - 60);
    assert.equal(s1.region.treasury, s0.region.treasury + 60);
    assert.ok(s1.properties.some(p => p.place === village.id && p.kind === 'home'));

    // 5. Recruit levies (uses 1 turn, gold, regional population capacity)
    const rec = await srv.req('/recruit', {method: 'POST', token, body: {type: 'levy', count: 2}});
    assert.equal(rec.status, 200);
    const s2 = (await srv.req('/state', {token})).data;
    assert.equal(s2.actor.soldiers, s0.actor.soldiers + 2);
    assert.ok(s2.actor.gold < s1.actor.gold);
    assert.equal(s2.life.populationCapacity.recruitable, s0.life.populationCapacity.recruitable - 2);

    // 6. Wardrobe read + item buy/wear + appearance consistency
    const w0 = (await srv.req('/wardrobe', {token})).data;
    assert.ok(Array.isArray(w0.catalogue) && w0.catalogue.length === 30);
    const affordableItem = w0.catalogue.find(it => (it.price ?? 0) <= s2.actor.gold && it.slot === 'cloak');
    assert.ok(affordableItem, 'at least one affordable cloak in wardrobe catalogue');
    const wBuy = await srv.req('/wardrobe', {method: 'POST', token, body: {action: 'buy', type: affordableItem.type}});
    assert.equal(wBuy.status, 200);
    const wAfterBuy = (await srv.req('/wardrobe', {token})).data;
    const ownedId = wAfterBuy.owned.find(o => o.type === affordableItem.type)?.id;
    assert.ok(ownedId, 'buy added unique item to wardrobe owned list');
    const wEq = await srv.req('/wardrobe', {method: 'POST', token, body: {action: 'wear', item: ownedId}});
    assert.equal(wEq.status, 200);
    const w1 = (await srv.req('/wardrobe', {token})).data;
    assert.equal(w1.slots.find(sl => sl.slot === affordableItem.slot)?.item, ownedId);
    const app = (await srv.req('/appearance', {token})).data;
    assert.equal(app.worn?.[affordableItem.slot]?.part, affordableItem.look.part);

    // 7. Diplomacy / Fealty patronage on sworn vassal McCray
    const praise = await srv.req('/politics', {method: 'POST', token, body: {action: 'patronage', other: 'mccray', kind: 'praise', amount: 0}});
    assert.equal(praise.status, 200);

    // 8. Travel preview + army march to neighboring region (real rule: recruited soldiers travel with you)
    const dest = s2.destinations[0];
    assert.ok(dest, 'neighboring destination exists');
    const prev = await srv.req('/travel/preview?to=' + encodeURIComponent(dest.id) + '&mode=army', {token});
    assert.equal(prev.status, 200, JSON.stringify(prev.data));
    const go = await srv.req('/march', {method: 'POST', token, body: {destination: dest.id}});
    assert.equal(go.status, 200, JSON.stringify(go.data));
    const sTrav = (await srv.req('/state', {token})).data;
    assert.ok(sTrav.army?.march || sTrav.travel, 'march active');
    const back = await srv.req('/army', {method: 'POST', token, body: {action: 'turnBack'}});
    assert.ok([200, 400].includes(back.status));

    // 9. Advance 7 days: autonomous rival/court house ticks, fealty tribute, chronicle filler suppression
    const adv = await srv.req('/operator/alpha/advance', {method: 'POST', op: true, body: {days: 7}});
    assert.equal(adv.status, 200);
    assert.equal(adv.data.day, 7);

    const s7 = (await srv.req('/state', {token})).data;
    assert.equal(s7.day, 7);
    assert.ok(!s7.reports.some(r => r.text === 'The chronicles record another day across the six realms.'), 'routine filler suppressed');
    const dec = (await srv.req('/decisions', {token})).data;
    assert.ok(dec && Array.isArray(dec.items), 'decision inbox works after advancing world');

    // Verify persisted isolated world contains real autonomous Westmark house activity
    const saved = JSON.parse(readFileSync(join(srv.dir, 'world.json'), 'utf8'));
    assert.ok((saved.westmarkCourt?.history?.length ?? 0) >= 1, 'Westmark court autonomously fired');
    assert.ok((saved.fiefdoms?.['humphreys-fief']?.history?.length ?? 0) >= 1, 'Humphreys fiefdom autonomously fired');
    assert.ok((saved.mccrayHouse?.history?.length ?? 0) >= 1, 'House McCray autonomously fired');
    assert.equal(saved.fealty?.mccray?.lord, 'delmont');
  } finally {
    await srv.stop();
  }
});
