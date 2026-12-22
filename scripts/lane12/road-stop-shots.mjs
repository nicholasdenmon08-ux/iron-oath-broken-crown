#!/usr/bin/env node
// Lane #12: ONE capture batch, desktop then phone in the same session, of a mid-journey road stop:
// pause -> a valid gift (and its effect) -> a refused second gift -> refresh -> Pass by (nothing charged) -> resume, with
// the party's actual route position (atlas /atlas/live) at each step, and an absent player who is never stopped.
// An isolated local server on a disposable world (tests/support/isolated-server.mjs: temp dir, RUN_CLOCK=no) with the
// QA clock and ROAD_ENCOUNTERS_V2=on (approved 30% base). Never Railway. Everything happens through the game's routes.
//   node scripts/lane12/road-stop-shots.mjs --out DIR [--build <commit>]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {startServer, freePort, OPERATOR} from '../../tests/support/isolated-server.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', join(tmpdir(), 'lane12-shots'))), BUILD = arg('build', 'local');
const chromePath = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!chromePath) { console.error('No Chrome found'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now(), report = {lane: 12, build: BUILD, startedUtc: new Date().toISOString(), steps: [], shots: [], console: []};
const note = (k, v) => { report.steps.push({k, v, ms: Date.now() - t0}); console.log(k, JSON.stringify(v ?? null).slice(0, 300)); return v; };
let srv, chrome, profile;
try {
  // ABSENCE_AFK_MINUTES=0.5 (this disposable server only): a player idle 30 s counts as away, so the absent-player
  // check below runs in seconds instead of ten minutes. Every other absence rule is the default.
  srv = await startServer({OPERATOR_SECRET: OPERATOR, ALPHA_QA_CLOCK: 'yes', ROAD_ENCOUNTERS_V2: 'on', ABSENCE_AFK_MINUTES: '0.5'});
  report.env = {server: 'isolated local (tests/support/isolated-server.mjs), temp world, NPC_COUNT 600', RUN_CLOCK: 'no', ALPHA_QA_CLOCK: 'yes', ROAD_ENCOUNTERS_V2: 'on (base 30%, lane weights)', ABSENCE_AFK_MINUTES: '0.5', node: process.version};
  const advance = async () => { const r = await srv.call('/operator/alpha/advance', {token: OPERATOR, body: {days: 1}}); if (r.status !== 200) throw Error('advance ' + JSON.stringify(r.data)); return r.data.day; };
  // 1. NO STOP FOR AN ABSENT PLAYER (state check through the API, same batch): set out, go idle, let days pass
  const absentToken = await srv.join('Away Traveller', 'region-2');
  const acall = (p, body) => srv.call(p, {token: absentToken, body});
  const aex = (await acall('/exploration')).data;
  let best = null; // the longest trip across the border (most whole days on the road), found by planning and staying put
  for (const p of [...aex.neighborPlaces, ...aex.places.filter(q => ['city', 'village'].includes(q.type) && q.id !== aex.location)].sort((x, y) => x.id < y.id ? -1 : 1).slice(0, 12)) {
    if ((await acall('/personal-travel', {destination: p.id})).status !== 200) continue;
    const j = (await acall('/exploration')).data.journey; if (j && (!best || j.due - j.departed > best.days)) best = {id: p.id, name: p.name, days: j.due - j.departed};
    await acall('/army', {action: 'turn-back'}); if (best?.days >= 3) break; }
  if (!best || (await acall('/personal-travel', {destination: best.id})).status !== 200) throw Error('absent player could not set out');
  note('absent-set-out', best);
  const setOut = (await acall('/exploration')).data.journey;
  note('absent-idle', 'waiting 35 s with no request from this player'); await sleep(35000);
  const days = []; for (let i = 0; i < Math.max(1, setOut.due - setOut.departed - 1); i++) days.push(await advance());
  const after = (await acall('/exploration')).data; // this read comes after the ticks
  report.absent = note('absent-check', {departed: setOut.departed, due: setOut.due, daysAdvanced: days, encounter: after.encounter, roadChecks: after.journey?.roadChecks ?? null, lastPause: after.journey?.lastPause ?? null,
    journeyNow: after.journey ? {due: after.journey.due, paused: after.journey.paused ?? null} : 'arrived', verdict: !after.encounter?.road && !after.journey?.roadChecks && !after.journey?.lastPause ? 'not stopped, no roll spent' : 'STOPPED'});

  // 2. The witness: ride until stopped by someone a gift can reach (inside the home kingdom), passing by others
  const token = await srv.join('Road Witness', 'region-1');
  const call = (p, body) => srv.call(p, {token, body});
  const where = async () => { const ex = (await call('/exploration')).data, it = (await call('/atlas/live')).data.items.find(i => i.own && i.kind === 'traveller'), st = (await call('/state')).data;
    return {day: ex.journeyView?.today ?? null, gold: st.actor.gold, due: ex.journey?.due ?? null, paused: ex.journeyView?.paused ?? null,
      encounter: ex.encounter ? {kind: ex.encounter.kind, name: ex.encounter.name, place: ex.encounter.placeName, held: ex.encounter.held, trust: ex.encounter.access?.trust ?? null, help: ex.encounter.choices?.find(c => c.choice === 'help') ?? null, choices: ex.encounter.choices?.map(c => c.choice)} : null,
      marker: it ? {x: it.x, y: it.y, progress: it.progress, paused: !!it.paused, motion: !!it.motion} : null}; };
  let found = null;
  for (let i = 0; i < 40 && !found; i++) {
    if (i >= 10) await sleep(1100); // under 60 requests a minute
    const ex = (await call('/exploration')).data;
    if (ex.encounter?.road && ex.encounter.choices.find(c => c.choice === 'help')?.available) { found = ex; break; }
    if (ex.encounter) { await call('/road-encounter', {choice: ex.encounter.road ? 'ignore' : 'continue'}); note('passed-by', ex.encounter.road ? ex.encounter.kind + ' (no gift possible here)' : 'arrival'); }
    if (!ex.journey) {
      const home = ex.places.filter(p => ['city', 'village'].includes(p.type) && p.id !== ex.location).map(p => p.id).sort(), out = ex.neighborPlaces.map(p => p.id).sort();
      for (const to of [...home, ...out]) { const r = await call('/personal-travel', {destination: to}); if (r.status !== 200) continue;
        const j = (await call('/exploration')).data; if (j.journey && j.journey.due - j.journeyView.today >= 2) { note('set-out', j.journeyView.to.name); break; }
        await call('/army', {action: 'turn-back'}); }
    }
    note('advance', await advance());
  }
  if (!found) throw Error('never stopped where a gift is possible');
  const paused = note('paused', await where());
  if (process.argv.includes('--api-only')) throw Object.assign(Error('api-only dry run: stopping before the browser'), {dry: true});

  const cport = await freePort(); profile = mkdtempSync(join(tmpdir(), 'iron-lane12-chrome-'));
  chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', 'about:blank'], {stdio: 'ignore'});
  let target; for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
    if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
    if (m.method === 'Runtime.exceptionThrown') report.console.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300)); };
  await send('Runtime.enable'); await send('Page.enable');
  const evaluate = async expr => (await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true})).result?.value;
  const shot = async name => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 82}); const f = join(out, name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); report.shots.push(f); return f; };
  async function setDevice(phone) {
    await send('Emulation.setDeviceMetricsOverride', {width: phone ? 390 : 1440, height: phone ? 844 : 900, deviceScaleFactor: phone ? 2 : 1, mobile: phone});
    await send('Emulation.setTouchEmulationEnabled', phone ? {enabled: true, maxTouchPoints: 5} : {enabled: false});
  }
  const PRELUDE = `const $a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
    function dismiss(){for(const b of $a('button'))if(/^(Acknowledge|I have saved it|Close|Not now)$/.test(b.textContent.trim()))b.click();}
    async function page(n){for(let i=0;i<80&&!window.IronNav;i++)await sleep(250);dismiss();window.IronNav?.go(n);await sleep(2500);dismiss();}`;
  const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
  const open = async () => { await send('Page.navigate', {url: srv.base + '/manifest.webmanifest'}); await sleep(300);
    await evaluate(`sessionStorage.setItem('token',${JSON.stringify(token)});localStorage.setItem('token',${JSON.stringify(token)});sessionStorage.setItem('io.opened','1');`);
    await send('Page.navigate', {url: srv.base + '/'}); await sleep(3500); };
  // scrollIntoView honours the card's scroll-margin-top, so its heading lands below the sticky top bar
  const show = sel => run(`await page('Daily life');const e=$a('${sel}').find(e=>e.offsetParent);if(e)e.scrollIntoView({block:'start'});await sleep(700);
    const bar=Math.max(0,...$a('header, .ioTopBar, .ioNavBar, nav').filter(x=>getComputedStyle(x).position.match(/fixed|sticky/)).map(x=>x.getBoundingClientRect().bottom));
    const h=e?.querySelector('h4')??e;return {shown:!!e,text:e?.textContent?.slice(0,200)??null,headingTop:h?Math.round(h.getBoundingClientRect().top):null,barBottom:Math.round(bar),clear:h?h.getBoundingClientRect().top>=bar:null,
      buttons:$a('.ioRoadStop button').filter(b=>b.offsetParent).map(b=>b.textContent.trim()),notes:$a('.ioRoadStop .ioWhy').map(x=>x.textContent.trim())};`);
  const showAtlas = m => run(`await page('Map');for(let i=0;i<80&&!globalThis.__ioAtlasMap;i++)await sleep(250);const M=globalThis.__ioAtlasMap;if(M&&${JSON.stringify(!!m)}){M.jumpTo({center:[(${m?.x ?? 0}-150)*.12,(100-${m?.y ?? 0})*.12],zoom:(globalThis.__ioAtlasBaseZoom??2.3)+3});await sleep(4000);}document.querySelector('.ioAtlas')?.scrollIntoView();
    const own=$a('.ioActivity.ioOwn');return {map:!!M,ownMarkers:own.length,pausedBadge:own.some(n=>n.classList.contains('ioPaused')&&getComputedStyle(n,'::after').content.includes('Stopped'))};`);
  const click = re => run(`const b=$a('.ioRoadStop button').find(b=>b.offsetParent&&!b.disabled&&${re}.test(b.textContent.trim()));if(!b)return null;b.click();await sleep(2500);return b.textContent.trim();`);

  // DESKTOP: paused (journey card + stop card + marker) -> a valid gift -> its effect -> a refused second gift -> refresh
  await setDevice(false); await open();
  note('desktop-journey-card', await show('.ioTripPaused')); await shot('desktop-01-journey-card-paused');
  note('desktop-stop-card', await show('.ioRoadStop')); await shot('desktop-02-stop-card');
  note('desktop-atlas', await showAtlas(paused.marker)); await shot('desktop-03-atlas-marker-stopped');
  const offer = found.encounter.choices.find(c => c.choice === 'help'), give = offer.options.at(-1);
  note('gift-offer', {disclosed: offer.terms, amount: give.gold, cost: give.cost, trustGainShown: give.trustGain});
  await show('.ioRoadStop');
  note('desktop-gift-click', await click(`/^Give ${give.gold} gold/`));
  const gifted = note('after-gift', await where());
  report.gift = {goldBefore: paused.gold, goldAfter: gifted.gold, moved: paused.gold - gifted.gold, trustBefore: paused.encounter.trust, trustAfter: gifted.encounter?.trust, helpNow: gifted.encounter?.help};
  note('desktop-after-gift', await show('.ioRoadStop')); await shot('desktop-04-after-gift-trust-and-gold');
  const again = await call('/road-encounter', {choice: 'help', gold: 1});
  report.refusal = note('second-gift-refused', {status: again.status, error: again.data?.error ?? null, goldAfter: (await where()).gold});
  await send('Page.reload'); await sleep(3500);
  note('desktop-refresh', {view: await show('.ioRoadStop'), state: await where()}); await shot('desktop-05-refreshed-still-stopped');
  // PHONE, same session and world: the same stop, Pass by (nothing charged), journey resumes, then the marker moves on
  await setDevice(true); await open();
  note('phone-journey-card', await show('.ioTripPaused')); await shot('phone-01-journey-card-paused');
  note('phone-stop-card', await show('.ioRoadStop')); await shot('phone-02-stop-card-after-gift');
  note('phone-atlas', await showAtlas(paused.marker)); await shot('phone-03-atlas-marker-stopped');
  await show('.ioRoadStop'); const goldBeforePass = (await where()).gold;
  note('phone-pass-by', await click('/^Pass by without stopping/'));
  const resumed = note('phone-after-pass', await where());
  report.passBy = {goldBefore: goldBeforePass, goldAfter: resumed.gold, charged: goldBeforePass - resumed.gold, paused: resumed.paused, encounter: resumed.encounter};
  note('phone-journey-resumed', await show('.ioTownTravel')); await shot('phone-04-journey-resumed');
  note('advance-after-resume', await advance());
  const moved = note('moved', await where());
  note('phone-atlas-moved', await showAtlas(moved.marker)); await shot('phone-05-atlas-moved-on');
  await setDevice(false); await open(); note('desktop-atlas-moved', await showAtlas(moved.marker)); await shot('desktop-06-atlas-moved-on');
  report.positions = {paused: paused.marker, moved: moved.marker};
} catch (e) { report.error = String(e?.stack ?? e); if (!e?.dry) { console.error(e); process.exitCode = 1; } else console.log(e.message); }
finally {
  report.finishedUtc = new Date().toISOString(); report.ms = Date.now() - t0;
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  try { chrome?.kill('SIGKILL'); } catch {}
  await srv?.stop().catch(() => {});
  try { if (profile) rmSync(profile, {recursive: true, force: true}); } catch {}
}
