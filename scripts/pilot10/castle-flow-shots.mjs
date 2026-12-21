#!/usr/bin/env node
// Pilot #10 (Castle Delmont map-to-ground): ONE capture batch, desktop and phone, PROVISIONAL. An isolated local
// server on a disposable world (#26's fixture, never Railway) with the dev slice switch on (IRON_OATH_DEV_SLICE=1,
// NODE_ENV=development, SLICE_ASSET_DIR and PILOT10_ASSET_DIR from the environment) and headless Chrome on this Mac's
// GPU. Everything in the world happens through the game's own routes (/join, /personal-travel, /road-encounter,
// /tavern-conversation, operator advance); the only direct write is #26's fixture clock schedule.
//   SLICE_ASSET_DIR=… PILOT10_ASSET_DIR=… node scripts/pilot10/castle-flow-shots.mjs --out DIR [--build <commit>] [--hour 10.5]
// The flow: atlas at Castle Delmont -> the game's settlement view -> the pilot castle page: approach -> gate (banner) ->
// courtyard -> great hall (the game's interior view) -> a real conversation -> exit -> outside -> back to the atlas;
// the same on the phone; then the round-5 gaps: set out to Juniperwatercross and RETURN to the castle on the road
// (travel slice, desktop and phone: cobble and sky), arrive at the gate (Delmont banners), and walk in again.
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {createFixture, CASTLE, TOWN} from '../lib/benchmark-fixture.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = new URL('../..', import.meta.url).pathname, out = resolve(arg('out', join(tmpdir(), 'pilot10'))), BUILD = arg('build', 'local'), HOUR = Number(arg('hour', 10.5));
const SKIP_RETURN = process.argv.includes('--no-return');
for (const k of ['SLICE_ASSET_DIR', 'PILOT10_ASSET_DIR']) if (!process.env[k]) console.warn(k + ' is not set');
Object.assign(process.env, {IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'development'});
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync));
if (!chromePath) { console.error('No Chrome found'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-pilot10-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], {stdio: 'ignore'});
const reap = () => { try { chrome.kill('SIGKILL'); } catch {} }; process.on('exit', reap);
let target; for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), log = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
  if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) log.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 400)); };
await send('Runtime.enable'); await send('Page.enable');
const evaluate = async (expr, ms = 120000) => { const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]); if (r.timeout) throw Error('page did not respond: ' + expr.slice(0, 80)); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
const report = {pilot: 10, status: 'PROVISIONAL \u2014 engineering capture of a PROCEDURAL pilot model; not art acceptance', build: BUILD, hour: HOUR, startedUtc: new Date().toISOString(), steps: [], shots: [], perf: {}, console: log};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v ?? null).slice(0, 400)); return v; };
const shot = async (name, q = 85) => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: q}); const f = join(out, name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); report.shots.push(f); return f; };
let device = 'desktop';
async function setDevice(d) { device = d; const phone = d === 'phone';
  await send('Emulation.setDeviceMetricsOverride', {width: phone ? 390 : 1600, height: phone ? 844 : 900, deviceScaleFactor: phone ? 3 : 1, mobile: phone});
  await send('Emulation.setTouchEmulationEnabled', phone ? {enabled: true, maxTouchPoints: 5} : {enabled: false});
  await send('Emulation.setUserAgentOverride', {userAgent: phone ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'}); }
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const api=async p=>{const r=await fetch(p,{headers:{Authorization:'Bearer '+(sessionStorage.getItem('token')??localStorage.getItem('token'))}});return r.json();};
function dismiss(){for(const b of $a('button'))if(/^(Acknowledge|I have saved it)$/.test(b.textContent.trim()))b.click();}
async function page(name){for(let i=0;i<80&&!window.IronNav;i++)await sleep(250);dismiss();if(!window.IronNav?.go(name))throw Error('page not reachable: '+name);await sleep(400);return $a('main > section').find(s=>!s.hidden);}
const M=()=>globalThis.__ioAtlasMap;async function settle(){dismiss();const m=M();await Promise.race([new Promise(r=>m.once('idle',r)),sleep(6000)]);await sleep(1200);}
const game=()=>globalThis.__ioPhaserGame,active=k=>!!game()?.scene?.isActive(k);
async function sceneReady(){for(let i=0;i<160&&(document.querySelector('.ioTownLoading')||!(active('town')||active('interior')));i++)await sleep(250);await sleep(2500);}
const pick=async()=>{await page('Daily life');for(let i=0;i<80&&!$q('select.ioTownPick');i++)await sleep(250);const k=$q('select.ioTownKingdom'),c=$q('select.ioTownCategory'),p=$q('select.ioTownPick');if(k.value!=='Westmark'){k.value='Westmark';k.dispatchEvent(new Event('change'));await sleep(2500);}if(c.value!=='fortress'){c.value='fortress';c.dispatchEvent(new Event('change'));await sleep(2500);}if(p.value!=='${CASTLE}'){p.value='${CASTLE}';p.dispatchEvent(new Event('change'));}await sceneReady();return {picked:p.value,head:$q('.ioTownHead h3')?.textContent??null};};`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
let fixture;
async function openMain() { await send('Page.navigate', {url: fixture.base + '/manifest.webmanifest'}); await sleep(300);
  await evaluate(`sessionStorage.setItem('token',${JSON.stringify(fixture.token)});localStorage.setItem('token',${JSON.stringify(fixture.token)});sessionStorage.setItem('io.opened','1');`);
  await send('Page.navigate', {url: fixture.base + '/'}); await sleep(3000); }
async function atlasAtCastle(name) { // the game's own atlas, centred on Castle Delmont's canonical position
  const v = await run(`await page('Map');for(let i=0;i<120&&!(M()&&$q('.ioRealmLabel'));i++)await sleep(250);await sleep(2000);$q('.ioAtlas')?.scrollIntoView();window.scrollBy(0,-60);
    const d=globalThis.__ioAtlasData,s=(d?.settlements??[]).find(x=>x.id==='${CASTLE}'),b0=globalThis.__ioAtlasBaseZoom??2.3;if(!s)return {found:false};
    const c=[((s.mapX??s.x)-150)*.12,(100-(s.mapY??s.y))*.12];M().jumpTo({center:c,zoom:b0+3.2});await settle();
    const lab=$a('.ioPlaceLabel').find(e=>/Castle Delmont/.test(e.textContent));return {found:true,id:s.id,name:s.name,x:s.x,y:s.y,center:c,zoom:M().getZoom(),label:!!lab};`);
  note(name, v); await shot(name); return v; }
async function settlementView(name) { const v = await run(`const r=await pick();$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-80);await sleep(900);return r;`); note(name, v); await shot(name); return v; }
async function openCastle(qs = '') { await send('Page.navigate', {url: `${fixture.base}/dev/slice/castle.html?build=${encodeURIComponent(BUILD)}${qs}`});
  return evaluate(`(async()=>{for(let i=0;i<300&&!window.__pilot?.ready;i++)await new Promise(r=>setTimeout(r,100));return await window.__pilot.ready;})()`, 240000); }
const P = js => evaluate(`(async()=>{const p=window.__pilot;return await (${js});})()`);
async function castleFlow(prefix) {
  const r = {open: await openCastle()}; await P('p.frames(40)'); r.approach = await P('p.status()'); await shot(prefix + '-03-castle-approach');
  for (const [step, n] of [['gate', '04-gate-banner'], ['courtyard', '05-courtyard'], ['hall', '06-great-hall']]) { r[step] = await P(`p.advance('${step}')`); await P('p.frames(110)'); await shot(prefix + '-' + n); }
  r.hallPerf = await P('p.measure(240)');
  // label/readability test (Rowan 7907834048): the smallest rendered text and touch targets in the panel and stamp,
  // and anything that falls outside the viewport or is clipped, measured on this device's real layout
  r.readability = await evaluate(`(()=>{const vw=innerWidth,vh=innerHeight,els=[...document.querySelectorAll('#people *, #stamp *, #credits')].filter(e=>e.offsetParent&&e.textContent.trim()&&e.children.length===0);
    const fonts=els.map(e=>({t:e.textContent.trim().slice(0,40),px:parseFloat(getComputedStyle(e).fontSize)})),btn=[...document.querySelectorAll('#people button, #people a')].filter(e=>e.offsetParent).map(e=>{const b=e.getBoundingClientRect();return {t:e.textContent.trim(),w:Math.round(b.width),h:Math.round(b.height)};});
    const out=[...document.querySelectorAll('#people, #stamp, #people button, #people a')].filter(e=>e.offsetParent).filter(e=>{const b=e.getBoundingClientRect();return b.left<0||b.top<0||b.right>vw+1||b.bottom>vh+1;}).map(e=>e.id||e.textContent.trim().slice(0,30));
    const clipped=els.filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflow!=='visible').map(e=>e.textContent.trim().slice(0,40));
    return {viewport:[vw,vh],minFontPx:Math.min(...fonts.map(f=>f.px)),smallest:fonts.sort((a,b)=>a.px-b.px).slice(0,3),buttons:btn,minTarget:btn.length?Math.min(...btn.map(b=>Math.min(b.w,b.h))):null,outsideViewport:out,clipped,panelHeight:Math.round(document.getElementById('people').getBoundingClientRect().height)};})()`);
  const ppl = await P('p.people()'); r.people = ppl;
  if (ppl.length) { r.talk = await P(`p.talk(${JSON.stringify(ppl[0].key)})`); await P('p.frames(110)'); await shot(prefix + '-07-conversation'); }
  else r.talk = {none: 'the interior view listed nobody in the keep at this hour'};
  for (const [step, n] of [['exit', '08-exit-courtyard'], ['leave', '09-outside-gate']]) { r[step] = await P(`p.advance('${step}')`); await P('p.frames(110)'); await shot(prefix + '-' + n); }
  r.outsidePerf = await P('p.measure(240)'); r.timings = await P('p.timings'); r.figures = await P('p.figures ?? []'); r.anchors = await P('p.anchors'); r.materials = await P('p.materials'); r.model = await P('p.model');
  // exit and return: the page's own link back to the game, then the atlas at the castle again
  r.back = await evaluate(`(()=>{const a=document.getElementById('back');if(!a)return null;a.click();return a.getAttribute('href');})()`); await sleep(3500);
  await atlasAtCastle(prefix + '-10-returned-atlas');
  return r;
}
async function openSlice(qs) { await send('Page.navigate', {url: `${fixture.base}/dev/slice/?build=${encodeURIComponent(BUILD)}&${qs}`});
  return evaluate(`(async()=>{for(let i=0;i<300&&!window.__slice?.ready;i++)await new Promise(r=>setTimeout(r,100));return await window.__slice.ready;})()`, 240000); }
const S_ = js => evaluate(`(async()=>{const s=window.__slice;return await (${js});})()`);
const call = (p, b) => fixture.call(p, b ? {body: b} : {});
const advanceDays = days => fixture.call('/operator/alpha/advance', {as: fixture.operator, body: {days}});
try {
  fixture = await createFixture({root: here, log: (k, v) => console.log('fixture', k, JSON.stringify(v).slice(0, 200))});
  await fixture.setup(); note('at', (await call('/exploration')).data?.location);
  await fixture.clockAt(HOUR); note('clock', {hour: HOUR});
  // ---------- A/B: desktop then phone, the whole castle flow ----------
  for (const d of ['desktop', 'phone']) { await setDevice(d); const k = d === 'desktop' ? 'd' : 'p';
    try { await openMain(); report.atlas ??= {}; report.atlas[d] = await atlasAtCastle(k + '-01-atlas-castle-delmont'); report.settlement ??= {}; report.settlement[d] = await settlementView(k + '-02-settlement-view');
      report[d] = await castleFlow(k); } catch (e) { report[d + 'Error'] = String(e?.stack ?? e); console.error(d, e); } }
  // ---------- C: the return journey (round-5 gap), cobble and sky on Mobile, arrival at the gate, walk in again ----------
  if (!SKIP_RETURN) { const R = report.returnJourney = {};
    try {
      await fixture.stop(); await fixture.start(false);
      R.out = (await call('/personal-travel', {destination: TOWN, mode: 'foot'})).status;
      for (let i = 0; i < 6; i++) { const ex = (await call('/exploration')).data; if (ex.encounter) await call('/road-encounter', {body: {choice: 'continue'}}); if (!ex.journey) break; await advanceDays(1); }
      R.inTown = (await call('/exploration')).data?.location;
      R.back = (await call('/personal-travel', {destination: CASTLE, mode: 'foot'})); R.back = {status: R.back.status, error: R.back.data?.error ?? null};
      await fixture.clockAt(HOUR + 1.5);
      await setDevice('desktop'); await openMain(); R.openD = await openSlice('tier=high'); await S_('s.frames(120)'); await sleep(3000); R.roadD = await S_('s.info()'); await shot('r-01-return-on-road-desktop');
      R.perfSliceD = await S_('s.measure(240)');
      await S_(`s.setStation('S1')`); await S_('s.frames(60)'); await shot('r-02-return-gate-mouth-S1-desktop');
      await setDevice('phone'); await openMain(); R.openP = await openSlice('auto=1'); await S_('s.frames(120)'); await sleep(3000); R.roadP = await S_('s.info()'); await shot('r-03-return-on-road-phone');
      R.perfSliceP = await S_('s.measure(240)');
      await S_(`s.setStation('S1')`); await S_('s.frames(60)'); await shot('r-04-return-cobble-sky-S1-phone'); await S_('s.freeCamera()');
      // arrival through the server's own day with the page open (phone), then the gate moment
      R.advances = []; for (let i = 0; i < 6; i++) { const ex = (await call('/exploration')).data; if (ex.encounter) { R.encounter = ex.encounter?.kind ?? true; await call('/road-encounter', {body: {choice: 'continue'}}); } if (!ex.journey) break; const a = await advanceDays(1); R.advances.push(a.status); }
      R.arrivedAt = (await call('/exploration')).data?.location;
      await S_('s.refresh()'); await S_('s.frames(150)'); R.arrivalP = await S_('s.moment ?? null'); await shot('r-05-arrived-gate-banners-phone');
      await setDevice('desktop'); await openMain(); await fixture.clockAt(HOUR + 2);
      // the slice opens only during a journey; after arrival the castle page is the way in
      R.castleAgain = await openCastle(); await P('p.frames(40)'); R.gateAgain = await P(`p.advance('gate')`); await P('p.frames(110)'); await shot('r-06-after-return-gate-desktop');
      R.courtAgain = await P(`p.advance('courtyard')`); R.hallAgain = await P(`p.advance('hall')`); await P('p.frames(110)'); await shot('r-07-after-return-hall-desktop');
      await setDevice('phone'); R.castlePhone = await openCastle(); await P(`p.advance('gate')`); await P('p.frames(110)'); await shot('r-08-after-return-gate-banner-phone');
    } catch (e) { R.error = String(e?.stack ?? e); console.error('return', e); }
  }
} catch (e) { report.error = String(e?.stack ?? e); console.error(e); }
finally {
  report.endedUtc = new Date().toISOString();
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  reap(); await fixture?.dispose().catch(() => {}); try { rmSync(profile, {recursive: true, force: true}); } catch {}
  console.log('report', join(out, 'report.json'), report.shots.length, 'shots');
  process.exit(report.error ? 1 : 0);
}
