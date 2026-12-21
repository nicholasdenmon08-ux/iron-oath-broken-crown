// #21 functional UX: every mutation shows pending, then the server's real result where it was pressed, or the
// server's reason with a way to recover. These tests pin the outcome contract (pure), the wiring in the shell and
// the dialog kit (static), and the round trip against a real isolated server (HTTP).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {serverMessage, stateChanges, describeOutcome, describeFailure} from '../action-outcome.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const st = (actor, extra = {}) => ({day: 3, region: {id: 'region-1', name: 'Ashford'}, actor: {id: 'p1', gold: 50, food: 10, soldiers: 0, renown: 0, inventory: {}, ...actor}, actionJournal: [], properties: [], ...extra});

test('the server\'s own words come first: result strings, messages, dialogue', () => {
  assert.equal(serverMessage({ok: true, result: 'You bought bread.'}), 'You bought bread.');
  assert.equal(serverMessage({ok: true, result: {message: 'The guild accepts you.'}}), 'The guild accepts you.');
  assert.equal(serverMessage({ok: true, result: {dialogue: ['Well met.', 'Sit.']}}), 'Well met. Sit.');
  assert.equal(serverMessage({ok: true}), null);
  assert.equal(serverMessage({ok: true, result: {id: 'x'}}), null);
});

test('success shows the meaningful in-world result and the updated state, never a bare "done"', () => {
  const before = st({}), after = st({gold: 47, food: 12}, {actionJournal: [{id: 'j1', label: 'Bought provisions', detail: '2 food at the market'}]});
  const o = describeOutcome({label: 'Buy for stock …', before, after, responses: [{ok: true}]});
  assert.equal(o.tone, 'ok');
  assert.equal(o.title, 'Buy for stock');
  assert.deepEqual(o.lines, ['Bought provisions: 2 food at the market']);
  assert.deepEqual(o.changes, ['Gold -3 (now 47)', 'Provisions +2 (now 12)']);
  assert.equal(o.accepted, false);
  // the server's reply wins over the journal
  assert.deepEqual(describeOutcome({label: 'x', before, after, responses: [{ok: true, result: 'The cook serves you.'}]}).lines, ['The cook serves you.']);
  // a journal entry that is only a route is not shown to players
  const routeOnly = st({}, {actionJournal: [{id: 'j2', label: '/economy', detail: ''}]});
  assert.equal(describeOutcome({label: 'Lease', before, after: routeOnly, responses: [{ok: true}]}).accepted, true);
});

test('accepted with nothing visible changed says exactly that (no fake success)', () => {
  const o = describeOutcome({label: 'Save standing orders', before: st({}), after: st({}), responses: [{ok: true}]});
  assert.equal(o.accepted, true);
  assert.match(o.lines[0], /The server recorded it, but it changed none of your gold, provisions, soldiers, skills, items or holdings/);
  assert.doesNotMatch(o.lines.join(' '), /done/i);
});

test('movement, camp, region and property changes are reported from the refreshed state', () => {
  const before = st({}, {army: {}});
  const after = st({food: 4}, {day: 3, region: {id: 'region-2', name: 'Westmark'}, army: {journey: {destinationName: 'Castle Delmont', arrivalDay: 6}}, properties: [{owner: 'p1'}]});
  const c = stateChanges(before, after);
  assert.ok(c.some(x => x.text === 'On the road to Castle Delmont · arrives on day 6'));
  assert.ok(c.some(x => x.text === 'You are now in Westmark'));
  assert.ok(c.some(x => x.text === 'You now hold 1 property'));
  assert.ok(stateChanges(st({}, {army: {}}), st({}, {army: {camp: {placeName: 'Ashford'}}})).some(x => x.text === 'The army made camp at Ashford'));
});

test('failure carries the server\'s reason and says the action was not done', () => {
  const f = describeFailure({label: 'Recruit troops', message: 'no turns left today. You may act again tomorrow.'});
  assert.equal(f.tone, 'error');
  assert.equal(f.title, 'Recruit troops — not done');
  assert.equal(f.lines[0], 'No turns left today. You may act again tomorrow.');
});

test('the shell action wrapper shows pending first, reports in place, and keeps the server reason', () => {
  const html = read('mobile.html');
  const i = html.indexOf('async function ioAct('), act = html.slice(i, html.indexOf('window.ioAct=ioAct', i));
  // busy is set synchronously, before anything is awaited: a second press cannot submit twice
  const busy = act.indexOf("b.dataset.ioBusy='1'"), firstAwait = act.indexOf('await');
  assert.ok(busy > 0 && busy < firstAwait, 'pending before the first await');
  assert.match(act, /setAttribute\('aria-busy','true'\)/);
  assert.match(act, /describeOutcome\(\{label,before,after:window\.__ioLastState,responses\}\)/, 'success read from the refreshed state and the server replies');
  assert.match(act, /describeFailure\(\{label,message:why\}\)/, 'failure shows the (explained) server reason');
  assert.match(act, /retry:/, 'a failure offers a way to try again');
  assert.match(html, /navigate\(active\);window\.__ioOutcomeMod\?\.reapply\(document\)/, 'results survive the full re-render');
  assert.match(html, /if\(body\)\{const log=window\.__ioPostLog/, 'server replies to actions are kept for the outcome');
  assert.doesNotMatch(html, /arm\('encamp'\)\.catch\(\(\)=>\{\}\)/, 'a failed encamp is reported, not swallowed');
  assert.match(read('server.js'), /'\/action-outcome\.js'/, 'the module is served');
});

test('dialog actions: one submission at a time, one current reason, and the result reported', () => {
  const kit = read('ui-kit.js');
  const i = kit.indexOf('setActions(list)'), body = kit.slice(i, kit.indexOf('return b;', i));
  assert.match(body, /if \(b\.dataset\.ioBusy\) return;/);
  assert.match(body, /globalThis\.ioTrackStart\?\.\(\)/);
  assert.match(body, /globalThis\.ioTrackEnd\?\.\(track, \{label: a\.label, sheet: api\}\)/);
  assert.match(body, /querySelectorAll\('\.ioSheetErr'\)\.forEach\(x => x\.remove\(\)\)/);
  assert.doesNotMatch(read('inspect-ui.js'), /action: 'encamp'\}\)\.catch\(\(\) => \{\}\)/);
});

test('no client calls a route the server does not have', () => {
  const server = read('server.js');
  const files = ['mobile.html', 'integration-ui.js', 'nav-shell.js', 'travel-ui.js', 'military-ui.js', 'settlement-client.js', 'atlas-client.js', 'inspect-ui.js', 'library-ui.js', 'wardrobe-ui.js', 'cinematic-ui.js', 'notify-ui.js', 'tactical-ui.js', 'account-ui.js'];
  const missing = [];
  for (const f of files) for (const m of read(f).matchAll(/api\('(\/[a-zA-Z0-9_/-]+)'/g)) if (!server.includes("'" + m[1] + "'")) missing.push(f + ' ' + m[1]);
  assert.deepEqual(missing, []);
});

async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
test('round trip: an accepted market action yields a real result; a refused one keeps state and gives the reason', {timeout: 120000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-ux21-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  try {
    for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const j = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Outcome Tester', homeland: 'region-1'})})).json();
    const H = {Authorization: 'Bearer ' + j.token, 'Content-Type': 'application/json'};
    const state = async () => (await fetch(base + '/state', {headers: H})).json();
    const post = (path, body) => fetch(base + path, {method: 'POST', headers: H, body: JSON.stringify(body)});
    // unauthenticated mutations are refused before anything happens
    assert.equal((await fetch(base + '/production-chain', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'})).status, 401);

    const before = await state();
    const ok = await post('/production-chain', {action: 'buy', good: 'food', quantity: 1});
    assert.equal(ok.status, 200);
    const reply = await ok.json(), after = await state();
    const o = describeOutcome({label: 'Buy for stock', before, after, responses: [reply]});
    assert.equal(o.accepted, false, 'a real change is described: ' + JSON.stringify(o));
    assert.ok(o.changes.some(c => /^Gold -\d+ \(now \d+\)$/.test(c)), JSON.stringify(o.changes));

    const refused = await post('/production-chain', {action: 'buy', good: 'food', quantity: 1e7});
    assert.equal(refused.status, 400);
    const why = (await refused.json()).error;
    assert.ok(typeof why === 'string' && why.length > 3, 'a reason the player can read');
    const unchanged = await state();
    assert.equal(unchanged.actor.gold, after.actor.gold, 'a refusal changes nothing');
    const f = describeFailure({label: 'Buy for stock', message: why});
    assert.equal(f.tone, 'error'); assert.equal(f.lines[0].toLowerCase(), why.toLowerCase());
  } finally { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }
});

test('market cards: the Buy/Sell rule mirrors the server trade exactly (price list, stock, pack, purse, treasury)', async () => {
  const {tradeCheck} = await import('../market-ui.js');
  const {marketQuote} = await import('../market-price.js');
  const {trade} = await import('../world.js');
  const region = {id: 'r', name: 'Ashford', market: {food: 40, iron: 0}, treasury: 30};
  const actor = {id: 'a', gold: 20, inventory: {food: 2}};
  assert.deepEqual(tradeCheck(region, actor, 'food', 1, true), {ok: true, cost: marketQuote(region, 'food', 1, true), why: null});
  assert.match(tradeCheck(region, actor, 'iron', 1, true).why, /holds only 0 iron/);
  assert.match(tradeCheck(region, actor, 'food', 3, false).why, /carry only 2 food/);
  assert.match(tradeCheck(region, actor, 'wood', 1, true).why, /does not trade wood/);
  assert.match(tradeCheck(region, {...actor, gold: 1}, 'food', 1, true).why, /You have 1 gold; 1 food cost \d+/);
  assert.match(tradeCheck({...region, treasury: 0}, actor, 'food', 1, false).why, /treasury holds only 0 gold/);
  // agreement with world.js trade() over a sweep of lots: allowed here ⇔ the server accepts
  for (const [good, count, buy, gold] of [['food', 1, true, 20], ['food', 5, true, 20], ['food', 40, true, 9999], ['food', 41, true, 9999], ['food', 2, false, 0], ['food', 3, false, 0]]) {
    const w = {actors: {a: {id: 'a', alive: true, regionId: 'r', gold, inventory: {food: 2}}}, regions: {r: {...structuredClone(region)}}, ledger: []};
    const mirror = tradeCheck(w.regions.r, w.actors.a, good, count, buy).ok;
    let server = true; try { trade(w, 'a', good, count, buy); } catch { server = false; }
    assert.equal(mirror, server, `${buy ? 'buy' : 'sell'} ${count} ${good} with ${gold} gold`);
  }
});

test('daily activity turns: the pages count what is left and the turn-spending actions are recognised', async () => {
  const {turnsLeft, TURN_ACTIONS} = await import('../integration-ui.js');
  assert.equal(turnsLeft({day: 4, actor: {}}), 3);
  assert.equal(turnsLeft({day: 4, actor: {turnBudget: {day: 3, used: 3}}}), 3, 'yesterday\'s turns do not count');
  assert.equal(turnsLeft({day: 4, actor: {turnBudget: {day: 4, used: 2}}}), 1);
  assert.equal(turnsLeft({day: 4, actor: {turnBudget: {day: 4, used: 3}}}), 0);
  for (const l of ['leadership 50 — train for 5 gold', 'Recruit troops', 'Recruit levy', 'Craft item (10 gold, 3 materials)', 'Repair Sword (40%)', 'Perform ritual', 'Attack Lord Varn', 'Field battle…']) assert.match(l, TURN_ACTIONS, l);
  for (const l of ['Buy 1 for 3 gold', 'Begin a siege…', 'Demobilize soldiers', 'Recruit']) assert.doesNotMatch(l, TURN_ACTIONS, l);
  // the rule mirrored is the server's: 3 a day
  assert.match(read('integration.js'), /if\(t\.used>=3\)throw Error\('No activity turns remaining today'\)/);
});

test('war chest: the build and garrison rules mirror warplus.js, and the raw ledger is no longer printed', async () => {
  const {warRules} = await import('../integration-ui.js');
  const r = warRules({actor: {gold: 50, soldiers: 4}, region: {name: 'Ashford'}, naval: {coastal: false}});
  assert.equal(r.build(2), null); assert.match(r.build(3), /You have 50 gold; 3 cost 60/); assert.match(r.build(0), /Choose how many/);
  assert.match(r.ships(1), /Ships are built on a coast; Ashford has none/);
  assert.equal(warRules({actor: {gold: 50}, naval: {coastal: true}}).ships(1), null);
  assert.match(r.garrison(5), /only 4 soldiers/); assert.equal(r.garrison(4), null);
  assert.match(warRules({actor: {soldiers: 0}}).garrison(1), /no soldiers to station/);
  const src = read('warplus.js');
  assert.match(src, /a\.gold<b\.count\*20/, 'equipment and ships cost 20 gold each');
  assert.match(src, /b\.count>a\.soldiers/, 'a garrison cannot exceed your soldiers');
  assert.match(read('integration-ui.js'), /json\?\.remove\(\)/);
});

test('mirrored rules stay in step with the server: courtship off by default for players, proposals need it, fleets need ships', () => {
  assert.match(read('courtship.js'), /courtshipEnabled:a\.kind==='npc'/);
  assert.match(read('dynastic.js'), /!romanceProfile\(a\)\.courtshipEnabled\|\|!romanceProfile\(t\)\.courtshipEnabled\)throw Error\('marriage unavailable'\)/);
  assert.match(read('dynastic.js'), /o\.from===id&&o\.status==='pending'\)\)throw Error\('proposal pending'\)/);
  assert.match(read('naval.js'), /need\(coast\(w,r\)&&\(ships\[id\]\?\?0\)>0,'fleet unavailable'\)/);
  // the directory's travel goes through the route preview like every other journey
  assert.doesNotMatch(read('mobile.html'), /button\(directory,'Travel to selected place',\(\)=>api\('\/personal-travel'/);
});

test('raw JSON records are said in words', async () => {
  const {readableRecord} = await import('../integration-ui.js');
  assert.equal(readableRecord('{"day":4,"type":"scout","target":"actor-9","result":"success"}'), 'Day 4 · Type: scout · Target: actor-9 · Result: success');
  assert.equal(readableRecord('{"honors":{"battles":2,"victories":1},"ships":0,"actorId":"x"}'), 'Honors: battles 2, victories 1 · Ships: 0');
  assert.equal(readableRecord('{}'), 'None.');
  assert.equal(readableRecord('not json'), null);
  assert.equal(readableRecord('42'), null);
});

test('a person already beside you is never offered "travel here"; proposals show the courtship precondition', () => {
  const src = read('settlement-client.js');
  assert.match(src, /\} else if \(kind !== 'patron'\) panel\.append\(el\('p', \{className: 'ioNote', textContent: !p\.present \? p\.name \+ ' is away from home right now\.' : 'You are not in '/);
  assert.match(src, /romance\?\.courtshipEnabled !== true\) \{ pb\.disabled = true;/);
});

test('travelling is one explicit state in the settlement view; counts distinguish notable people from population', () => {
  const src = read('settlement-client.js'), ui = read('integration-ui.js');
  assert.match(src, /if \(!travelling\) head\.append\(el\('p', \{className: 'ioTownStatus/, 'no "Visited today" while on the road');
  assert.match(src, /'Day ' \+ dayN \+ ' of ' \+ total \+ ' \\u00b7 arrives on day ' \+ due/);
  assert.match(src, /\(jv\?\.returning \? 'Returning to ' : 'Travelling to '\) \+ to/);
  assert.match(src, /travelCard\(j, ex\?\.journeyView \?\? view\.journeyView \?\? null\)/);
  assert.doesNotMatch(src, /j\.route\?\.(to|from|via)/, 'route node ids are never shown');
  assert.match(src, /named\?\.destinationName/);
  assert.doesNotMatch(src, /'Turn back and stay here'/);
  assert.match(src, /'notable person', 'notable people'\) \+ ' here now'/);
  assert.match(src, /'about ' \+ Number\(r\.population\)\.toLocaleString\(\) \+ ' people in ' \+ r\.name/);
  assert.doesNotMatch(src, /' named ' \+ \(view\.presentCount === 1/);
  assert.match(ui, /ex\.journey \? ' \\u2014 nearest on your road' : ' \\u2014 you are here'/);
  assert.match(ui, /const nearId = ex\.journey \? ex\.journeyView\?\.near\?\.id : null;/);
  assert.match(ui, /\.ioTownTravelling \.ioTownStage/);
  // the fields used exist on the server's journey record and settlement view
  assert.match(read('exploration.js'), /journeys\[id\]=\{destination,origin:a\.regionId,due:w\.day\+route\.days,departed:w\.day,food:route\.food,route:storedRoute\(route\)\}/);
  assert.match(read('travel-network.js'), /storedRoute = r => r && \(\{model: r\.model, mode: r\.mode, from: r\.from, to: r\.to, days: r\.days/);
  assert.match(read('settlement-view.js'), /population: region\.population \?\? null/);
});

test('professions and service gates mirror their engines', () => {
  assert.match(read('professions.js'), /Object\.values\(cs\)\.filter\(x=>x\.active\)\.length>=3\)throw Error\('career limit'\)/);
  assert.match(read('service.js'), /case 'leave':\{const q=s\.ties\[id\];if\(!q\)throw Error\('no patron'\)/);
  assert.match(read('service.js'), /const q=s\.requests\[b\.other\];if\(q\?\.lord!==id\)throw Error\('request unavailable'\)/);
  assert.match(read('mobile.html'), /const building=await uiPrompt\('Building ID'\);if\(!building\)return;/, 'cancelling the workshop prompt sends nothing');
});

test('the location line names a personal journey instead of the town left behind', async () => {
  const {statusLine} = await import('../nav-shell.js');
  assert.equal(statusLine({actor: {}, army: {journey: {destinationName: 'Fernfieldgate', arrivalDay: 3}}}).duty, 'Travelling to Fernfieldgate · arrives day 3');
});

test('the travelling card reads the server journey view: names, heading, day N of M, reroute and turn back with the server words', () => {
  const src = read('settlement-client.js');
  for (const f of ['jv?.to?.name', 'jv?.from?.name', 'jv?.heading', 'jv?.via?.length', 'jv?.near?.name', 'jv?.totalDays', 'jv?.dayOfJourney', 'jv?.arrivalDay', 'jv?.progress', 'jv.reroute', 'jv.turnBack'])
    assert.ok(src.includes(f), f);
  assert.match(src, /api\('\/army', \{action\}\)/, 'reroute and turn back post the server actions');
  assert.match(src, /if \(o && !o\.available\) \{ b\.disabled = true;/, 'an unavailable offer is disabled');
  assert.match(src, /row\.append\(el\('p', \{className: 'ioWhy', textContent: o\.text \?\? fallbackWhy\}\)\)/, 'with its reason');
  assert.match(src, /if \(b\.dataset\.ioLocked \|\| b\.getAttribute\('aria-busy'\) === 'true'\) return;/, 'no double submit');
  assert.match(src, /showTrip\(\{error: true, title: label \+ ' \\u2014 not done'/, 'a refusal is shown on the card with the server reason');
});

test('every journeyView field the travelling card reads is produced by the server view model', () => {
  const tv = read('travel-view.js'), srv = read('server.js');
  for (const f of ['from: {id', 'to: {id', 'near: {id', 'via:', 'heading:', 'dayOfJourney:', 'totalDays:', 'daysRemaining:', 'arrivalDay:', 'arrivesAt:', 'progress', 'returning:', 'reroute:', 'turnBack:', 'kingdom:'])
    assert.ok(tv.includes(f), 'journeyView has ' + f);
  assert.match(srv, /exploration:\{[^}]*journeyView:journeyView\(w,id\)/, '/settlement carries exploration.journeyView');
  assert.match(srv, /reroute:rerouteJourney/, '/army reroute is wired');
});

test('the conspiracy search sits under Sovereign decisions, not animal formations, and mirrors succession.js', async () => {
  const html = read('mobile.html');
  assert.doesNotMatch(html, /button\(formationPanel,"Investigate local conspiracies/);
  assert.match(html, /const sovereignPanel=panel\(main,"Sovereign decisions"\);button\(sovereignPanel,"Investigate local conspiracies \(15 gold\)",\(\)=>api\("\/succession",\{action:"investigate"\}\)\)/);
  assert.match(read('succession.js'), /case 'investigate':\{const r=w\.regions\[a\.regionId\];if\(r\?\.owner!==id\|\|a\.gold<15\|\|a\.lastPlotSearch===w\.day\)throw Error\('investigation unavailable'\)/);
  const {plotSearchWhy} = await import('../integration-ui.js');
  const base = {day: 5, actor: {id: 'p', gold: 40}, region: {name: 'Ashford', owner: 'p'}};
  assert.equal(plotSearchWhy(base), null);
  assert.match(plotSearchWhy({...base, region: {name: 'Ashford', owner: 'k'}}), /Only the ruler of Ashford/);
  assert.match(plotSearchWhy({...base, actor: {id: 'p', gold: 40, lastPlotSearch: 5}}), /already searched/);
  assert.match(plotSearchWhy({...base, actor: {id: 'p', gold: 3}}), /15 gold; you have 3/);
});

test('outcomes name skills trained, items repaired and requests now awaiting an answer (no generic "accepted")', async () => {
  const {describeOutcome} = await import('../action-outcome.js');
  const base = {day: 3, actor: {id: 'p', gold: 20, skills: {leadership: 1}, items: {s1: {id: 's1', name: 'iron_sword', durability: 40}}}, society: {mentorship: {bonds: []}}};
  const trained = describeOutcome({label: 'Drill', before: base, after: {...base, actor: {...base.actor, gold: 15, skills: {leadership: 2}}}});
  assert.ok(trained.changes.includes('Leadership +1 (now 2)'), trained.changes.join('|'));
  const fixed = describeOutcome({label: 'Repair', before: base, after: {...base, actor: {...base.actor, items: {s1: {id: 's1', name: 'iron_sword', durability: 100}}}}});
  assert.ok(fixed.changes.includes('Iron sword: condition 40 → 100'));
  const asked = describeOutcome({label: 'Ask the smith', before: base, after: {...base, society: {mentorship: {bonds: [{id: '1', role: 'apprentice', mentorName: 'Hal Smith', status: 'proposed', profession: 'artisan'}]}}}});
  assert.equal(asked.accepted, false);
  assert.match(asked.changes[0], /Request sent to Hal Smith: to teach you Artisan\. It waits for their answer/);
});

test('realm cards: live where seen, last report for distant holdings, honest fog otherwise (never "unknown")', async () => {
  const {realmLine} = await import('../integration-ui.js');
  const s = {day: 12, actor: {id: 'p', regionId: 'a'}, region: {id: 'a'}};
  assert.match(realmLine({id: 'a', name: 'Ashford', unrest: 5, loyalty: 60, fortification: 2}, s).text, /^Unrest 5 · Loyalty 60 · Fortification 2 — seen with your own eyes/);
  assert.match(realmLine({id: 'b', name: 'Dunmere', owner: 'p', unrest: 10, loyalty: 50, fortification: 1, reportedDay: 10}, s).text, /last report from your stewards, day 10 \(2 days old\)/);
  assert.match(realmLine({id: 'b', name: 'Dunmere', owner: 'p', reportedDay: null}, s).text, /No report yet from your stewards in Dunmere/);
  const fog = realmLine({id: 'c', name: 'Westmark', owner: 'k'}, s).text;
  assert.match(fog, /^No recent report\. You neither hold Westmark nor stand in it/); assert.doesNotMatch(fog, /unknown|undefined/);
  assert.match(read('visibility.js'), /seen\.has\(id\)\?\{id,name,realm,owner,terrain,unrest:r\.unrest,loyalty:r\.loyalty/);
});

test('household: each family control names its feature and mirrors the server rule; the chronicle is said in words', async () => {
  const {HOUSE_RULES, chronicleLine} = await import('../integration-ui.js');
  const dyn = read('dynasty.js'), life = read('life.js');
  assert.match(dyn, new RegExp('account\\.characters\\.length>=' + HOUSE_RULES.maxCharacters + '\\)throw Error\\(\'character limit\'\\)'));
  assert.match(dyn, new RegExp('parent\\.age<' + HOUSE_RULES.adultAge + '\\)throw Error\\(\'adult parent required\'\\)'));
  assert.match(life, new RegExp('expires:Date\\.now\\(\\)\\+' + HOUSE_RULES.inviteHours * 3600000));
  assert.match(life, /check\(w\.houses\[old\]\.members\.length===1&&old!==invite\.house,'house already established'\)/);
  const ui = read('integration-ui.js');
  for (const label of ['Add a child to your line…', 'Invite a family member', 'Join a family member’s house…', 'Your characters', 'Your house']) assert.ok(ui.includes(label), label);
  assert.deepEqual(chronicleLine({day: 4, type: 'birth', name: 'Alys Thornvale'}), {day: 4, kind: 'Birth', text: 'Alys Thornvale was born'});
  assert.equal(chronicleLine({day: 9, type: 'death', name: 'Old Tom'}).text, 'Old Tom died');
  assert.match(read('chronicles.js'), /record\('birth'.*record\('death'.*record\('coming-of-age'.*record\('marriage'/s);
});

test('the travelling card offers stop next to reroute and turn back, and lists what can be done on the road with reasons', () => {
  const src = read('settlement-client.js'), tv = read('travel-view.js');
  assert.match(src, /if \(jv\.stop\) offer\(jv\.stop,/);
  assert.match(src, /'On the road you can…'/);
  assert.match(src, /textContent: x\.why \?\? 'Not available on the road\.'/);
  for (const k of ['letters', 'household', 'governance', 'reading', 'equipment']) assert.match(src, new RegExp(k + ": '"), k);
  for (const k of ['letters', 'household', 'governance', 'reading', 'equipment', 'encounter', 'route', 'company', 'camp', 'presence']) assert.match(tv, new RegExp("item\\('" + k + "'"), k);
  assert.match(tv, /stop: sp \? \{available: true, at: \{id: sp\.at, name: name\(sp\.at\)\}/);
  assert.match(read('server.js'), /stop:stopAtNext|stop:[a-zA-Z]+/);
});

test('shorter-road notice: only when the server offers a reroute saving a day or more, once per journey, server words only', async () => {
  const {rerouteBanner, dismissKey} = await import('../reroute-banner.js');
  const jv = {departedDay: 4, to: {id: 'town-9', name: 'Fernfieldton'}, reroute: {available: true, savesDays: 5, food: -3, text: 'A shorter road runs from Castle Delmont: arrive on day 6 instead of day 11, 3 food to spare.'}};
  const b = rerouteBanner(jv);
  assert.equal(b.title, 'A shorter road now exists'); assert.equal(b.button, 'Reroute (saves 5 days)'); assert.equal(b.text, jv.reroute.text);
  assert.equal(dismissKey(jv), 'io-reroute-dismissed:4:town-9');
  assert.equal(rerouteBanner(jv, true), null, 'dismissed for this journey');
  assert.equal(rerouteBanner({...jv, reroute: {available: true, savesDays: 0}}), null);
  assert.equal(rerouteBanner({...jv, reroute: {available: false}}), null);
  assert.equal(rerouteBanner(null), null);
  assert.match(read('travel-view.js'), /savesDays: rr\.saves/);
  assert.match(read('settlement-client.js'), /mountRerouteBanner\(card, jv, \{run: \(\) => rr\.click\(\)\}\)/);
  assert.match(read('integration-ui.js'), /mountRerouteBanner\(holder, ex\.journeyView, \{run: \(\) => ctx\.api\('\/army', \{action: 'reroute'\}\), act: window\.ioAct\}\)/);
});

test('a reroute says the new arrival day, not the engine words', async () => {
  const {describeOutcome} = await import('../action-outcome.js');
  const before = {day: 1, actor: {id: 'p', food: 98}, army: {journey: {destinationName: 'Redwoodham', arrivalDay: 5}}, actionJournal: []};
  const after = {...before, actor: {id: 'p', food: 100}, army: {journey: {destinationName: 'Redwoodham', arrivalDay: 3}}, actionJournal: [{id: 9, label: 'army', detail: 'reroute', day: 1}]};
  const o = describeOutcome({label: 'Take the shorter road', before, after});
  assert.ok(o.changes.includes('Now arrives at Redwoodham on day 3 (was day 5)'), o.changes.join('|'));
  assert.ok(o.changes.includes('Provisions +2 (now 100)'));
  assert.ok(!o.lines.some(l => /army: reroute/.test(l)), o.lines.join('|'));
});
