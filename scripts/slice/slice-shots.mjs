#!/usr/bin/env node
// Vertical slice (lane #27) capture and walk-through, PROVISIONAL. One batched run (use the heavy gate): an isolated
// local server on a disposable world (#26's fixture: IMMERSIVE_DEV=yes, never Railway) with the slice switch on
// (IRON_OATH_DEV_SLICE=1, NODE_ENV=development, SLICE_ASSET_DIR from the environment), and headless Chrome on this
// Mac's GPU. Everything in the world happens through the game's own routes (/join, /household adopt, /personal-travel,
// /road-encounter, operator advance); the only direct write is #26's fixture clock schedule.
//
//   SLICE_ASSET_DIR=… node scripts/slice/slice-shots.mjs --out DIR [--build <commit>] [--runs foot-golden,mounted-golden,foot-overcast]
//        [--viewport 1600x900] [--phone] [--uncapped]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {createFixture, LIGHTS as BENCH_LIGHTS, CASTLE, TOWN} from '../lib/benchmark-fixture.mjs';
import {planRoute, storedRoute} from '../../travel-network.js';
import {isMinor} from '../../society-common.js';
// #26's golden and overcast lights, plus a clear midday at which a traveller met on the road is close by.
const LIGHTS = {...BENCH_LIGHTS, day: {id: 'day', want: c => c === 'clear' || c === 'drought', hour: 11.75}, night: {id: 'night', want: () => true, hour: 22.3},
  // round 2 (#27b): falling rain or a storm, mid-afternoon
  rain: {id: 'rain', want: c => c === 'rain', hour: 14.5, force: 'rain'},
  // round 3 (#27c): one run per wet look; if the days do not bring it, the disposable world's region weather is set
  // directly (fixture only, recorded as forced in report.json, like #26's clock schedule)
  storm: {id: 'storm', want: c => c === 'storm', hour: 14.5, force: 'storm'}, snow: {id: 'snow', want: c => c === 'snow', hour: 13, force: 'snow'},
  fog: {id: 'fog', want: c => c === 'fog', hour: 10.5, force: 'fog'}};
// Round 3 (#27c): the weather each line of encounter dialogue can carry (dialogue-grammar.js WEATHER, read from its
// source so the classifier stays in step), to tell which condition a captured dialogue actually speaks of.
const WEATHER_WORDS = (() => { const src = readFileSync(new URL('../../dialogue-grammar.js', import.meta.url), 'utf8'), block = src.slice(src.indexOf('const WEATHER = {'), src.indexOf('};', src.indexOf('const WEATHER = {')));
  return Object.fromEntries([...block.matchAll(/^\s*(\w+): \{now: \[(.*?)\], tail: \[(.*?)\]\}/gm)].map(m => [m[1], [...(m[2] + ',' + m[3]).matchAll(/'([^']+)'/g)].map(x => x[1])])); })();
const dialogueWeather = lines => { const t = (lines ?? []).join(' '); return Object.entries(WEATHER_WORDS).filter(([, ps]) => ps.some(p => t.includes(p))).map(([c]) => c); };

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = new URL('../..', import.meta.url).pathname, out = resolve(arg('out', join(tmpdir(), 'slice27'))), BUILD = arg('build', 'local');
const RUNS = arg('runs', 'foot-day,mounted-golden,foot-overcast').split(','), WAIT_DAYS = Number(arg('wait-days', 30)), PRESET = arg('preset', null), PHONE = process.argv.includes('--phone'), UNCAPPED = process.argv.includes('--uncapped');
// round 4 (#27d): --quick shoots only the third-person view and --stations (iteration runs; the full batch is the default)
const SWAP = process.argv.includes('--swap'), ARRIVE = arg('arrive', '').split(',').filter(Boolean), QUICK = process.argv.includes('--quick'), STATIONS = arg('stations', 'S1,S2,S5,S6').split(',');
const [W, H] = arg('viewport', PHONE ? '390x844' : '1600x900').split('x').map(Number), DPR = PHONE ? 3 : 1;
if (!process.env.SLICE_ASSET_DIR) console.warn('SLICE_ASSET_DIR is not set: the page will use proxies and placeholders');
Object.assign(process.env, {IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'development'});
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync));
if (!chromePath) { console.error('No Chrome found'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

// --- Chrome on the GPU (as #26's capture script) ---
const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-slice-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...(UNCAPPED ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), 'about:blank'], {stdio: 'ignore'});
const reap = () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit', reap);
let target; for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), log = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) log.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 400)); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {width: W, height: H, deviceScaleFactor: DPR, mobile: PHONE});
if (PHONE) { await send('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5}); await send('Emulation.setUserAgentOverride', {userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'}); }
// round 2: the phone run leaves the tier to the page's device-class choice (it must pick Mobile); --tier overrides
const TIERQ = arg('tier', PHONE ? '' : 'high'), tierQ = TIERQ ? 'tier=' + TIERQ : 'auto=1';
const evaluate = async (expr, ms = 120000) => { const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]); if (r.timeout) throw Error('page did not respond: ' + expr.slice(0, 80)); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
const shot = async (name, extra = null) => { const file = join(out, name + '.jpg'), r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 88}); writeFileSync(file, Buffer.from(r.data, 'base64')); report.shots.push(file);
  // round 3 (#27c): what the 3D scene drew (day, region, condition) against what the server says now for the player
  try { const page = await evaluate('window.__slice.info?.().scene ?? null'), server = await truth(); const c = {shot: file, page, server, ...(extra ?? {})};
    c.match = !!page && page.condition === server.condition && page.day === server.day && (!page.region || page.region === server.region);
    if (extra?.dialogue) c.match = c.match && extra.dialogue.condition === page?.condition && extra.dialogue.region === (page?.region ?? extra.dialogue.region) && extra.dialogue.day === page?.day && (!extra.dialogue.spokenOf.length || extra.dialogue.spokenOf.includes(page?.condition));
    report.consistency.push(c); if (!c.match) report.mismatches.push(file); } catch (e) { report.consistency.push({shot: file, error: String(e.message)}); }
  return file; };
// The server's own truth for the player, on the same day: /state (the region they are in and its weather; the
// road-encounter dialogue reads exactly this) and, while travelling, /travel/scene (the region under the party).
let truth = async () => null;
const report = {lane: 27, round: '27c', consistency: [], mismatches: [], roundNote: '27d-r5', status: 'PROVISIONAL \u2014 not accepted (engineering capture; art approval Merlin/Rowan, final acceptance Nicholas)', build: BUILD, viewport: [W, H, DPR], phone: PHONE, uncapped: UNCAPPED, runs: [], shots: [], console: log, fixture: null};

const fixture = await createFixture({root: here, log: (k, v) => console.log('fixture', k, JSON.stringify(v).slice(0, 300))});
const call = (p, b) => fixture.call(p, b ? {body: b} : {});
truth = async () => { const st = (await call('/state')).data, sc = (await call('/travel/scene')).data;
  return {day: st?.day ?? null, region: st?.region?.id ?? null, condition: st?.region?.weather?.condition ?? st?.weather?.condition ?? null, scene: sc?.travelling ? {day: sc.day, region: sc.journey?.region ?? null, condition: sc.weather?.condition ?? null} : null}; };
async function forceWeather(condition) { // fixture only: the disposable world's own region weather (recorded)
  const rid = (await call('/state')).data?.region?.id ?? 'region-5'; await fixture.stop(); const file = join(fixture.dir, 'world.json'), w = JSON.parse(readFileSync(file, 'utf8'));
  // season and condition only: the game's normalizeWeather fills harvest/travel/trade/visibility for that condition on load
  w.regions[rid].weather = {season: w.regions[rid].weather?.season, condition}; writeFileSync(file, JSON.stringify(w)); await fixture.start(false); return rid; }
const advance = days => fixture.call('/operator/alpha/advance', {as: fixture.operator, body: {days}});
async function open(qs) {
  await send('Page.navigate', {url: fixture.base + '/manifest.webmanifest'}); await sleep(400);
  await evaluate(`localStorage.setItem('token', ${JSON.stringify(fixture.token)})`);
  await send('Page.navigate', {url: `${fixture.base}/dev/slice/?build=${encodeURIComponent(BUILD)}${UNCAPPED ? '&uncapped=1' : ''}&${qs}`});
  return evaluate(`(async()=>{for(let i=0;i<300&&!window.__slice?.ready;i++)await new Promise(r=>setTimeout(r,100));return await window.__slice.ready;})()`, 240000);
}
const info = () => evaluate('window.__slice.info()');
// Fixture only (disposable world, like #26's clock schedule): two real NPCs of the region set out on the same road in
// the other direction, one adult and one minor, written as ordinary exploration journeys. The page is told nothing:
// the server's own filters decide who appears (the adult should; the minor must not).
async function roadCompanions(from, to) {
  await fixture.stop();
  const file = join(fixture.dir, 'world.json'), w = JSON.parse(readFileSync(file, 'utf8')), plan = planRoute(w, from, to, {mode: 'foot'});
  const pool = Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && x.regionId === 'region-5' && !x.accountId && x.id !== 'rowan' && !/inhabitant \d+$/i.test(x.name) && !w.exploration?.journeys?.[x.id] && !w.travel?.[x.id] && !(x.soldiers > 0));
  const adult = pool.find(x => x.age >= 25 && !isMinor(w, x)), minor = pool.find(x => isMinor(w, x)), out = {};
  for (const [k, n] of [['adult', adult], ['minor', minor]]) if (n) { w.exploration.journeys[n.id] = {destination: to, origin: 'region-5', departed: w.day, due: w.day + plan.days, food: 1, route: storedRoute(plan)}; out[k] = {name: n.name, age: n.age}; }
  writeFileSync(file, JSON.stringify(w)); await fixture.start(false); return out;
}
try {
  await fixture.setup();
  const horse = (await call('/household', {action: 'adopt', species: 'horse', name: 'Slice Mare'}));
  report.fixture = {horseAdopt: horse.status, horseError: horse.data?.error ?? null};
  for (const run of RUNS) {
    const [mode, lightId] = run.split('-'), L = LIGHTS[lightId];
    const r = {run, mode, light: lightId, steps: []}; report.runs.push(r);
    try {
      await fixture.stop(); await fixture.start(false);
      // wait at the castle for the weather the light needs, then set out on the corridor, mounted or on foot
      let here0 = (await call('/exploration')).data?.location; if (here0 !== CASTLE && here0 !== TOWN) r.steps.push({warn: 'not at a corridor end: ' + here0});
      let found = false; for (let d = 0; d < WAIT_DAYS; d++) { const c = (await call('/state')).data.region.weather.condition; if (L.want(c)) { r.steps.push({weather: c, waited: d}); found = true; break; } await advance(1); }
      if (!found && L.force) { r.forcedWeather = {condition: L.force, region: await forceWeather(L.force), afterDays: WAIT_DAYS}; r.steps.push({forced: r.forcedWeather}); }
      else if (!found) r.steps.push({warn: 'wanted weather not reached in ' + WAIT_DAYS + ' days; captured with ' + (await call('/state')).data.region.weather.condition});
      here0 = (await call('/exploration')).data?.location;
      const set = await call('/personal-travel', {destination: here0 === TOWN ? CASTLE : TOWN, mode});
      r.steps.push({setOut: set.status, error: set.data?.error ?? null, from: here0});
      if (set.status !== 200) continue;
      if (lightId === 'day') r.companions = await roadCompanions(here0 === TOWN ? CASTLE : TOWN, here0);
      await fixture.clockAt(L.hour);
      r.open = await open(tierQ); await evaluate('window.__slice.frames(90)');
      r.walk = [await info()]; await shot(`${run}-third`);
      // round 4 (#27d, Rowan's request): equipment swap on one G6 figure (same framing), the rank lineup, a swap mid-walk.
      // All PROVISIONAL PRESET PREVIEWs: models beside the road, not people; nothing is sent to the server.
      if (SWAP && run === RUNS[0]) { r.swap = {}; const sx = async (name, js) => { r.swap[name] = await evaluate(js); await evaluate('window.__slice.frames(30)'); r.swap[name + 'Gear'] = await evaluate('window.__slice.gearState()'); r.swap[name + 'Loadout'] = await evaluate('window.__slice.loadout()'); await shot(`${run}-${name}-PROVISIONAL`); };
        if (!PHONE) {
          r.swap.loadout = await evaluate(`window.__slice.previewPreset('loadout', 'male', 'idle')`);
          if (r.swap.loadout) {
            await sx('swap-a-helmet-weaponA', `(window.__slice.gear('head', 'human_male_heavy_helmet'), window.__slice.gear('weapon_r', 'wep_main_hand_sword_old'))`);
            await sx('swap-b-helmet-off', `window.__slice.gear('head', null)`);
            await sx('swap-c-weaponB-two-hand-stance', `(window.__slice.gear('head', 'human_male_heavy_helmet'), window.__slice.gear('weapon_r', 'wep_two_handed_sword'))`);
            await evaluate(`window.__slice.previewPreset('loadout', 'male', 'walk')`); await evaluate(`(window.__slice.gear('head', 'human_male_heavy_helmet'), window.__slice.gear('weapon_r', 'wep_main_hand_sword_old'))`);
            await sx('swapwalk-1', `window.__slice.frames(10)`); await sx('swapwalk-2-helmet-off', `window.__slice.gear('head')`); await sx('swapwalk-3-weaponB-fallback', `window.__slice.gear('weapon_r', 'wep_two_handed_sword')`);
          }
          await evaluate('window.__slice.clearPreview()');
        }
        r.swap.lineup = await evaluate(`window.__slice.previewLineup()`); if (r.swap.lineup) { await evaluate('window.__slice.frames(30)'); await shot(`${run}-lineup-PROVISIONAL`); }
        await evaluate('window.__slice.clearPreview()'); }
      // round 5 (#27d): the same-camera comparison (desktop and phone take the same station; the stamp keeps only PROVISIONAL)
      const compare = async (tag) => { await evaluate('window.__slice.clean(true)'); await evaluate('window.__slice.frames(8)'); await shot(`${run}-cmp-${tag}-clean`); await evaluate('window.__slice.clean(false)'); };
      if (QUICK) { r.stations = {}; for (const s of STATIONS) { r.stations[s] = await evaluate(`window.__slice.setStation('${s}')`); await evaluate('window.__slice.frames(45)'); await shot(`${run}-${s}`); if (s === 'S1') await compare('S1'); } r.quick = await info();
        await evaluate('window.__slice.freeCamera()'); r.perf = await evaluate('window.__slice.measure(150)', 90000); if (!ARRIVE.includes(run)) continue; }
      if (!QUICK) {
      await sleep(6000); r.walk.push(await info());
      await evaluate('window.__slice.toggleCamera()'); await evaluate('window.__slice.frames(60)'); await shot(`${run}-first`); r.walk.push(await info());
      await evaluate('window.__slice.toggleCamera()');
      if (run === RUNS[0]) { await evaluate('window.__slice.catchUpDemo(30)'); await evaluate('window.__slice.frames(20)'); r.catchUp = await info(); await shot(`${run}-catchup-run`); }
      r.stations = {}; for (const s of STATIONS) { r.stations[s] = await evaluate(`window.__slice.setStation('${s}')`); await evaluate('window.__slice.frames(45)'); await shot(`${run}-${s}`); if (s === 'S1') await compare('S1'); }
      if (PRESET && run === RUNS[0]) { r.preset = await evaluate(`window.__slice.previewPreset(${JSON.stringify(PRESET)})`); if (r.preset) { await evaluate('window.__slice.frames(40)'); await shot(`${run}-preset-${PRESET}-PROVISIONAL`); } await evaluate('window.__slice.clearPreview()'); }
      // round 4 (#27d): a walk close-up: a person the server shows walking, or (nobody walking) the preview walk cycle in place
      if (run === RUNS[0]) { r.walker = await evaluate('window.__slice.viewWalker()'); if (r.walker) { await evaluate('window.__slice.frames(40)'); await shot(`${run}-walk-closeup`); }
        else { r.walker = {preview: await evaluate(`window.__slice.previewPreset('villager_a', 'male', 'walk')`)}; if (r.walker.preview) { await evaluate('window.__slice.frames(40)'); await shot(`${run}-walk-closeup-PREVIEW`); } await evaluate('window.__slice.clearPreview()'); }
        await evaluate('window.__slice.freeCamera()'); }
      // round 4: approach someone seen on the road (the game's rule answers; nothing is sent) -> the dialogue two-shot
      if (run === RUNS[0]) { const who = (await info()).people.find(p => p.kind !== 'encounter'); if (who) { await evaluate('window.__slice.freeCamera()'); r.approach = await evaluate(`window.__slice.choose(${JSON.stringify(who.key)}, 'approach')`); await evaluate('window.__slice.frames(120)'); r.approachInfo = await info(); await shot(`${run}-approach-dialogue`); await evaluate('window.__slice.closeDialogue()'); } }
      r.person = await evaluate('window.__slice.viewPerson(0)'); if (r.person) { await evaluate('window.__slice.frames(20)'); await shot(`${run}-person`); }
      await evaluate('window.__slice.freeCamera()');
      r.perf = await evaluate('window.__slice.measure(300)', 90000);
      r.people = (await info()).people;
      if (run === RUNS[0]) { await open('view=2d'); await sleep(1500); await shot(`${run}-fallback-2d`); r.fallback = await info(); }
      } // !QUICK
      // arrival through the server's own day, with the page open: the view ends the walk when the server says so,
      // and the road encounter (if the day brings one) is answered through /road-encounter from the page.
      if ((run === RUNS[0] && !QUICK) || ARRIVE.includes(run)) {
        r.arrival = {}; await open(tierQ); await evaluate('window.__slice.frames(30)');
        r.arrival.advances = []; for (let i = 0; i < 4; i++) { const ex = (await call('/exploration')).data; if (!ex.journey) break; const a = await advance(1); r.arrival.advances.push({status: a.status, error: a.data?.error ?? null, day: a.data?.day ?? null}); }
        r.arrival.exploration = (({location, journey, encounter}) => ({location, journey: !!journey, encounter}))((await call('/exploration')).data);
        // round 4: the page is told to read the server now (instead of waiting for its 15 s poll), so the arrival moment is on screen
        await evaluate('window.__slice.refresh()'); await evaluate('window.__slice.frames(150)');
        r.arrival.info = await info(); r.arrival.moment = await evaluate('window.__slice.moment ?? null'); await shot(`${run}-arrived`);
        const enc = r.arrival.info.people.find(p => p.kind === 'encounter');
        if (enc) {
          // round 3 (#27c): bring the page to today's server truth first (a refresh reads /state after arrival), so the
          // sky and the dialogue come from the same day and region; whatever remains different is recorded and flagged.
          r.arrival.pageBefore = await evaluate('window.__slice.refresh()'); await evaluate('window.__slice.frames(30)');
          const before = await truth(); r.arrival.dialogue = await evaluate(`window.__slice.choose('encounter','approach')`); await evaluate('window.__slice.frames(30)');
          const dlg = {day: before.day, region: before.region, condition: before.condition, spokenOf: dialogueWeather(r.arrival.dialogue?.lines)};
          r.arrival.dialogueTruth = dlg; const page = (await info()).scene;
          const ok = page && page.condition === dlg.condition && page.day === dlg.day && (!page.region || page.region === dlg.region);
          await shot(`${run}-encounter-approach${ok ? '' : '-MISMATCH'}`, {dialogue: dlg}); }
        else r.arrival.note = 'no road encounter today (65% chance per arrival, server roll)';
        // round 5 (#27d): the square and who the game lists as present there (GET /settlement), a real conversation with one
        // of them through /tavern-conversation, a refresh and a page reload (nothing stale), then the return journey set
        // out through the game's own /personal-travel and seen on the road.
        r.arrival.square = await evaluate('window.__slice.viewSquare()'); await evaluate('window.__slice.frames(40)'); await shot(`${run}-square`); await compare('square');
        const res = (await info()).people.find(p => p.kind === 'resident');
        if (res) { r.arrival.resident = await evaluate(`window.__slice.choose(${JSON.stringify(res.key)}, 'approach')`); await evaluate('window.__slice.frames(90)'); r.arrival.residentInfo = await info(); await shot(`${run}-resident-talk`);
          r.arrival.refreshAfterTalk = await evaluate('window.__slice.refresh()'); await evaluate('window.__slice.frames(20)'); r.arrival.afterRefresh = await info(); }
        else r.arrival.residentNote = 'the settlement view listed no adult NPC present in the square';
        await open(tierQ); await evaluate('window.__slice.frames(60)'); r.arrival.reload = await info(); await shot(`${run}-reload-after-arrival`);
        const back = await call('/personal-travel', {destination: here0 === TOWN ? TOWN : CASTLE, mode}); r.arrival.return = {status: back.status, error: back.data?.error ?? null};
        if (back.status === 200) { await open(tierQ); await evaluate('window.__slice.frames(120)'); await sleep(4000); r.arrival.returnInfo = await info(); await shot(`${run}-return-on-road`); r.arrival.returnPerf = await evaluate('window.__slice.measure(150)', 90000); }
      }
    } catch (e) { r.error = String(e?.stack ?? e); console.error(run, e); }
    finally { await fixture.finish().catch(e => r.steps.push({finishError: String(e)})); }
  }
} catch (e) { report.error = String(e?.stack ?? e); console.error(e); }
finally {
  report.consistent = report.mismatches.length === 0; report.preferred = report.consistency.filter(c => c.match).map(c => c.shot);
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  reap(); await fixture.dispose().catch(() => {}); try { rmSync(profile, {recursive: true, force: true}); } catch {}
  console.log('report', join(out, 'report.json'), report.shots.length, 'shots');
  process.exit(report.error ? 1 : 0);
}
