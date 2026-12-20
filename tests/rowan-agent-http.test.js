// Acceptance tests for the Rowan Autonomous Player bridge over real HTTP (isolated server, temporary world).
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import net from 'node:net';
import {once} from 'node:events';

test('Rowan agent account, scoped token, limits, pause, journal and memory', {timeout: 240000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'rowan-agent-')); let child;
  const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const port = l.address().port; await new Promise(r => l.close(r));
  const base = 'http://127.0.0.1:' + port, operator = 'test-operator-secret-rowan-0123456789', worldFile = join(dir, 'world.json');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function call(path, body, token, headers = {}) {
    for (let i = 0; ; i++) {
      const res = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
      let data = null; try { data = await res.json(); } catch {}
      if (res.status === 429 && data?.error === 'too many requests' && i < 20) { await sleep(5000); continue; } // address rate limit, not the agent's own limit
      return {status: res.status, data};
    }
  }
  async function start(env = {}) {
    child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-rowan-123456', OPERATOR_SECRET: operator, WORLD_FILE: worldFile, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_QA_CLOCK: 'yes', ALPHA_INVITE_ONLY: 'yes', ROWAN_AGENT_PAUSED: '', ...env}, stdio: ['ignore', 'ignore', 'pipe']});
    let err = ''; child.stderr.on('data', c => { err = (err + c).slice(-4000); });
    for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + err); try { if ((await fetch(base)).ok) return; } catch {} await sleep(100); }
    throw Error('server did not start: ' + err);
  }
  async function stop() { if (child && child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } child = null; }
  const reason = text => ({'X-Agent-Reason': text});
  async function runner(env) {
    const p = spawn(process.execPath, ['scripts/rowan-agent.mjs'], {env: {PATH: process.env.PATH, ...env}, stdio: ['ignore', 'pipe', 'pipe']});
    let out = '', err = ''; p.stdout.on('data', c => { out += c; }); p.stderr.on('data', c => { err += c; });
    const [code] = await once(p, 'exit'); return {code, out, err};
  }
  try {
    await start();
    // --- account and claimability ---
    const founding = await call('/founding-characters');
    assert.equal(founding.data.find(c => c.id === 'rowan')?.status, 'autonomous');
    const inviteR = await call('/operator/alpha/invite', {}, operator);
    const steal = await call('/join', {canonicalChoice: 'rowan', alphaInvite: inviteR.data.invite});
    assert.notEqual(steal.status, 200, 'nobody can claim Rowan through /join');
    const status0 = await call('/operator/alpha/agent', undefined, operator);
    assert.equal(status0.status, 200);
    assert.equal(status0.data.keeper.ok, true);
    assert.deepEqual(status0.data.keeper.titles, ['Keeper of the Grand Library', 'Keeper of History']);
    await call('/operator/alpha/advance', {days: 1}, operator); // the institutions tick founds the Grand Library
    const keeper = (await call('/operator/alpha/agent', undefined, operator)).data.keeper;
    assert.deepEqual(keeper.library, {founded: true, keeper: 'rowan', leader: 'rowan', member: true, politicsKeeper: 'rowan'});

    // --- minting needs the operator ---
    assert.equal((await call('/operator/alpha/agent-token', {})).status, 403);
    const player = await call('/join', {name: 'Test Reader', alphaInvite: (await call('/operator/alpha/invite', {}, operator)).data.invite, homeland: 'region-0'});
    assert.equal(player.status, 200);
    assert.equal((await call('/operator/alpha/agent-token', {}, player.data.token)).status, 403, 'a player session cannot mint');
    const minted = await call('/operator/alpha/agent-token', {days: 7, label: 'test'}, operator);
    assert.equal(minted.status, 200); const T = minted.data.token;
    assert.match(T, /^rwa_[a-f0-9]{64}$/);
    const saved = await readFile(worldFile, 'utf8');
    assert.ok(!saved.includes(T) && !saved.includes(T.slice(4)), 'the token itself is never stored');
    assert.ok(saved.includes(createHash('sha256').update(T).digest('hex')), 'only its sha256 digest is stored');

    // --- the token is Rowan, and only Rowan ---
    const me = await call('/state', undefined, T);
    assert.equal(me.status, 200); assert.equal(me.data.actor.id, 'rowan');
    assert.equal((await call('/agent/context', undefined, player.data.token)).status === 200, false, 'players cannot read Rowan\'s context');
    // --- rejected outside the allowlist ---
    for (const [path, body] of [['/operator/alpha/accounts', undefined], ['/operator/alpha/agent', {paused: false}], ['/operator/alpha/agent-token', {}],
      ['/operator/alpha/invite', {}], ['/operator/reports', undefined], ['/account/password', {}], ['/account/sessions', undefined], ['/login', {}],
      ['/join', {name: 'x'}], ['/recover', {key: 'a'.repeat(64)}], ['/billing/test-webhook', {}], ['/logout', {}],
      ['/character/select', {id: 'someone'}], ['/house/link', {}], ['/house/invite', {}], ['/report', {}], ['/military', {}],
      ['/society', {system: 'unknown'}], ['/society', {system: 'relationships', action: 'preference'}], ['/institution', {action: 'donate'}], ['/library', {action: 'answer'}]]) {
      const r = await call(path, body, T);
      assert.equal(r.status, 403, path + ' must refuse the agent token (got ' + r.status + ')');
    }
    assert.equal((await call('/state', undefined, 'rwa_' + 'f'.repeat(64))).status, 401, 'unknown agent tokens are refused');

    // --- fog of war ---
    const ctx = await call('/agent/context', undefined, T);
    assert.equal(ctx.status, 200);
    const region = ctx.data.self.regionId;
    assert.ok(ctx.data.nearby.places.length > 0);
    assert.ok(ctx.data.nearby.places.every(p => p.id.startsWith(region + '-')), 'only places in Rowan\'s own region');
    assert.equal(ctx.data.actors, undefined);
    const ex = await call('/exploration', undefined, T);
    assert.deepEqual(ctx.data.nearby.people, ex.data.contacts.slice(0, 20), 'the same people a player at that venue would see');
    const text = JSON.stringify(ctx.data);
    assert.ok(!text.includes('"treasury"') && !text.includes('recoveryDigest') && !text.includes('"sessions"'));

    // --- journal: reason, result, gold ---
    const g0 = ctx.data.self.gold;
    const bought = await call('/trade', {good: 'food', count: 1, buy: true}, T, reason('Provisions for the road to the archive'));
    assert.equal(bought.status, 200);
    const j1 = (await call('/agent/journal', undefined, T)).data.entries.filter(e => e.kind === 'action').at(-1);
    assert.equal(j1.path, '/trade'); assert.equal(j1.result, 'ok'); assert.equal(j1.reason, 'Provisions for the road to the archive');
    const g1 = (await call('/agent/context', undefined, T)).data.self.gold;
    assert.ok(j1.goldSpent > 0); assert.equal(j1.goldSpent, g0 - g1);
    const failed = await call('/venue', {action: 'research'}, T, reason('Hoped to study'));
    assert.equal(failed.status, 400);
    assert.equal((await call('/agent/journal', undefined, T)).data.entries.at(-1).kind, 'failed');
    const letter = await call('/society', {system: 'correspondence', action: 'send', to: 'npc-0-5', template: 'greeting', choices: {tone: 'formal'}}, T, reason('Courtesy to a neighbour of the library'));
    assert.equal(letter.status, 200, 'Rowan corresponds through the ordinary templated letters: ' + JSON.stringify(letter.data));
    assert.equal((await call('/society', {system: 'correspondence', action: 'send', to: 'npc-0-5', template: 'greeting', choices: {tone: 'formal'}, text: 'free words'}, T)).status, 400, 'free text stays locked for Rowan too');

    // --- spending caps (server-enforced; the action is undone and the agent pauses) ---
    assert.equal((await call('/operator/alpha/agent', {limits: {actionGold: 1}}, operator)).status, 200);
    const g2 = (await call('/agent/context', undefined, T)).data.self.gold;
    const over = await call('/trade', {good: 'food', count: 1, buy: true}, T, reason('Too dear'));
    assert.equal(over.status, 423);
    assert.equal((await call('/agent/context', undefined, T)).data.self.gold, g2, 'the over-limit purchase was rolled back');
    let st = (await call('/operator/alpha/agent', undefined, operator)).data;
    assert.equal(st.paused.paused, true); assert.equal(st.paused.by, 'limit');
    assert.equal((await call('/agent/pause', {paused: false}, T)).status, 403, 'Rowan cannot lift a limit pause himself');
    await call('/operator/alpha/agent', {paused: false, limits: {actionGold: 20, dailyGold: j1.goldSpent + 1}}, operator);
    const daily = await call('/trade', {good: 'food', count: 1, buy: true}, T);
    assert.equal(daily.status, 423, 'the daily gold cap counts today\'s earlier spending');
    assert.match(daily.data.breach, /daily gold/);

    // --- action limits ---
    await call('/operator/alpha/agent', {paused: false, limits: {dailyGold: 60, actionsPerGameDay: 1}}, operator);
    await call('/operator/alpha/advance', {days: 1}, operator);
    assert.equal((await call('/trade', {good: 'food', count: 1, buy: true}, T)).status, 200);
    const capped = await call('/trade', {good: 'food', count: 1, buy: true}, T);
    assert.equal(capped.status, 429); assert.match(capped.data.error, /per game day/);
    await call('/operator/alpha/agent', {limits: {actionsPerGameDay: 6}}, operator);

    // --- pause: operator, then Rowan himself ---
    await call('/operator/alpha/agent', {paused: true, reason: 'test'}, operator);
    assert.equal((await call('/trade', {good: 'food', count: 1, buy: true}, T)).status, 423);
    assert.equal((await call('/agent/context', undefined, T)).status, 200, 'reads stay allowed while paused');
    assert.equal((await call('/state', undefined, T)).status, 200);
    assert.equal((await call('/agent/memory', {op: 'add', topic: 'plan', text: 'Wait for the operator.'}, T)).status, 200, 'memory stays writable');
    await call('/operator/alpha/agent', {paused: false}, operator);
    assert.equal((await call('/agent/pause', {paused: true}, T, reason('I must think before I spend more'))).status, 200);
    assert.equal((await call('/trade', {good: 'food', count: 1, buy: true}, T)).status, 423);
    assert.equal((await call('/agent/pause', {paused: false}, T)).status, 200, 'Rowan may lift his own pause');
    assert.equal((await call('/trade', {good: 'food', count: 1, buy: true}, T)).status, 200);

    // --- memory ---
    assert.equal((await call('/agent/memory', {op: 'add', topic: 'place', subject: region, text: 'x'.repeat(501)}, T)).status, 400);
    assert.equal((await call('/agent/memory', {op: 'add', topic: 'nonsense', text: 'x'}, T)).status, 400);
    const mem = await call('/agent/memory', undefined, T);
    assert.equal(mem.data.limit, 200); assert.ok(mem.data.notes.some(n => n.text === 'Wait for the operator.'));

    // --- operator journal ---
    assert.equal((await call('/operator/alpha/agent-journal', undefined, T)).status, 403);
    assert.equal((await call('/operator/alpha/agent-journal')).status, 403);
    const oj = await call('/operator/alpha/agent-journal?limit=200', undefined, operator);
    assert.equal(oj.status, 200);
    for (const k of ['migration', 'token', 'action', 'failed', 'limit', 'pause', 'resume', 'denied']) assert.ok(oj.data.entries.some(e => e.kind === k), 'journal has ' + k);
    assert.ok(!JSON.stringify(oj.data).includes(T), 'the journal never contains the token');

    // --- the scheduled runner acts through the same token, with reasons in the journal ---
    await call('/operator/alpha/advance', {days: 1}, operator);
    const seqBefore = (await call('/agent/journal', undefined, T)).data.entries.at(-1).seq;
    const run1 = await runner({ROWAN_AGENT_TOKEN: T, IRON_OATH_BASE: base});
    assert.equal(run1.code, 0, run1.err);
    assert.ok(!run1.out.includes(T) && !run1.err.includes(T), 'the runner never prints the token');
    const ran = (await call('/agent/journal?since=' + seqBefore, undefined, T)).data.entries.filter(e => ['action', 'failed'].includes(e.kind));
    assert.ok(ran.length >= 1, 'the runner took at least one action: ' + run1.out);
    assert.ok(ran.every(e => e.reason.length > 10), 'every runner action carries its reason');
    assert.ok((await call('/agent/memory', undefined, T)).data.notes.some(n => n.topic === 'plan' || n.topic === 'place'), 'the runner keeps memory notes');

    // --- revoke and rotate ---
    const rotated = await call('/operator/alpha/agent-token', {days: 1}, operator);
    assert.equal((await call('/state', undefined, T)).status, 401, 'minting rotates the earlier token out');
    assert.equal((await call('/state', undefined, rotated.data.token)).status, 200);
    await call('/operator/alpha/agent-token', {revoke: true}, operator);
    assert.equal((await call('/state', undefined, rotated.data.token)).status, 401);

    // --- restart: migration is idempotent; env pause ---
    const before = JSON.parse(await readFile(worldFile, 'utf8'));
    await stop(); await start({ROWAN_AGENT_PAUSED: 'yes'});
    const after = (await call('/operator/alpha/agent', {migrate: true}, operator)).data;
    assert.deepEqual(after.migration.changes, [], 'a second migration changes nothing');
    const w2 = JSON.parse(await readFile(worldFile, 'utf8'));
    for (const k of ['gold', 'food', 'regionId', 'kind', 'name', 'relationships', 'inventory', 'canonicalTitles', 'enduringOath']) assert.deepEqual(w2.actors.rowan[k], before.actors.rowan[k], k);
    assert.deepEqual(w2.accounts.rowan, before.accounts.rowan);
    const T2 = (await call('/operator/alpha/agent-token', {days: 1}, operator)).data.token;
    const envCtx = await call('/agent/context', undefined, T2);
    assert.equal(envCtx.data.paused.by, 'environment');
    assert.equal((await call('/trade', {good: 'food', count: 1, buy: true}, T2)).status, 423);
    assert.equal((await call('/operator/alpha/agent', {paused: false}, operator)).data.status.paused.paused, true, 'the environment pause cannot be lifted from the API');
    const run2 = await runner({ROWAN_AGENT_TOKEN: T2, IRON_OATH_BASE: base});
    assert.equal(run2.code, 0, run2.err); assert.match(run2.out, /paused \(environment\)/);
    const run3 = await runner({ROWAN_AGENT_TOKEN: T2, IRON_OATH_BASE: 'http://example.com'});
    assert.equal(run3.code, 2, 'plain http to a remote host is refused'); assert.ok(!run3.err.includes(T2));
  } finally { await stop(); await rm(dir, {recursive: true, force: true}); }
});
