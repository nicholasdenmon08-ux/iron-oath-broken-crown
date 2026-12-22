#!/usr/bin/env node
// Lane #51 capture (derived from qa39-shots.mjs): ONE isolated run on a TEMPORARY world (RUN_CLOCK=no, never production).
// Atlas place card geometry, library exit/return canvas health, town selection timing; desktop 1440x900 and phone 390x844.
//   node scripts/atlas51-shots.mjs --out <scratch dir> --prefix before|after [--root <checkout>]   (screenshots stay OUT of the repo)
// outcome: their memory of you and your journal), the stables, then away to another page and back to check the
// same state is shown. Desktop 1440x900 and phone 390x844, plus a JSON report.
//
//   node scripts/delmont-shots.mjs [--root DIR] [--out docs/screenshots/delmont-4] [--prefix after] [--hour 10]
// --root runs another checkout's server (the "before" build) with this script, so both are captured identically.
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = new URL('..', import.meta.url).pathname;
const root = resolve(arg('root', here)), out = resolve(here, arg('out', 'atlas51-out')), PREFIX = arg('prefix', 'after'), HOUR = Number(arg('hour', 10));
const CASTLE = 'region-5-p0-c0-f0-fort';
const shots = [];
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-delmont-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'delmont-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'delmont-world-secret-0123456789ab', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', NODE_ENV: 'development'}});
let serverErr = ''; server.stderr.on('data', c => { serverErr = (serverErr + c).slice(-4000); });
for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await sleep(100); }
const advance = async days => (await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days})})).json();

const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-delmont-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], {stdio: 'ignore'});
let target;
for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), log = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
  if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) log.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300));
};
await send('Runtime.enable'); await send('Page.enable');
const viewport = (width, height, dpr) => send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: dpr, mobile: width < 700});
const evaluate = async (expr, ms = 120000) => {
  const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
  if (r.timeout) throw Error('page did not respond');
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result.value;
};
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!window.__qaFetch){window.__qaFetch=true;window.__qaHour??=${HOUR};const f1=window.fetch;window.fetch=(u,o)=>{if(typeof u==='string'&&window.__qaHour!=null&&(u.startsWith('/settlement?')||u.startsWith('/settlement-interior?')))u+='&hour='+window.__qaHour;return f1(u,o);};}
async function page(name){if(window.IronNav){if(!window.IronNav.go(name))throw Error('page not reachable: '+name);await sleep(250);return $a('main > section').find(s=>!s.hidden);}const b=$a('nav button').find(b=>b.textContent===name);if(!b)throw Error('page not reachable: '+name);b.click();await sleep(200);return $a('main > section').find(s=>!s.hidden);}
async function sheetGo(){for(let i=0;i<60&&!document.querySelector('.ioKitSheet .ioBtn.primary');i++)await sleep(150);const sh=document.querySelector('.ioKitSheet');if(!sh)return {sheet:false};const go=sh.querySelector('.ioBtn.primary');if(!go||go.disabled){sh.querySelector('.ioSheetX')?.click();return {sheet:true,refused:sh.querySelector('.ioWhy')?.textContent??''};}go.click();for(let i=0;i<60&&document.querySelector('.ioKitSheet');i++)await sleep(150);await sleep(600);return {sheet:true,closed:!document.querySelector('.ioKitSheet')};}
const game=()=>globalThis.__ioPhaserGame,active=k=>!!game()?.scene?.isActive(k);
async function sceneReady(){for(let i=0;i<160&&(document.querySelector('.ioTownLoading')||!(active('town')||active('interior')));i++)await sleep(250);await sleep(2500);}
async function interior(){for(let i=0;i<100&&!active('interior');i++)await sleep(250);await sleep(2200);return active('interior');}
async function townAgain(){for(let i=0;i<100&&!active('town');i++)await sleep(250);await sleep(2000);return active('town');}
const clientUrl=()=>performance.getEntriesByType('resource').map(r=>r.name).find(n=>/settlement-client\\.js/.test(n));
async function refresh(){await (await import(clientUrl())).refreshSettlement();await sleep(1200);}
const pick=async()=>{const sec=await page('Daily life');for(let i=0;i<80&&!$q('select.ioTownPick');i++)await sleep(250);const k=$q('select.ioTownKingdom'),c=$q('select.ioTownCategory'),p=$q('select.ioTownPick');if(k.value!=='Westmark'){k.value='Westmark';k.dispatchEvent(new Event('change'));await sleep(2500);}if(c.value!=='fortress'){c.value='fortress';c.dispatchEvent(new Event('change'));await sleep(2500);}if(p.value!=='${CASTLE}'){p.value='${CASTLE}';p.dispatchEvent(new Event('change'));}await sceneReady();return {picked:p.value};};
async function enter(kind){const b=$a('.ioTownList button').find(b=>b.dataset.kind===kind);if(!b)return {missing:kind};b.click();await sleep(500);const go=$a('.ioTownPanel button').find(x=>/^(Go into|Enter)/.test(x.textContent));if(!go)return {noDoor:kind,panel:$q('.ioTownPanel')?.textContent.slice(0,200)};go.click();const ok=await interior();return {inside:ok,title:$q('.ioTownHead h3')?.textContent,panel:$q('.ioTownPanel')?.textContent.slice(0,400),list:$a('.ioTownList button').map(b=>b.textContent).slice(0,12)};}
async function leave(){const b=$a('.ioTownPanel button, .ioTownList button').find(b=>/^(Step back out|Leave|Return to)/.test(b.textContent));b?.click();await townAgain();}
const stageView=async(dy=-120)=>{$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,dy);await sleep(900);};`;
const ATLASU = `const au=()=>performance.getEntriesByType('resource').map(r=>r.name).find(n=>/atlas-client\\.js/.test(n));const A=async()=>(await import(au())).atlasInstance();`;
const run = code => evaluate(`(async()=>{${PRELUDE}${ATLASU}${code}})()`);
const shot = async (name, quality = 82) => { await evaluate(`(async()=>{for(const b of [...document.querySelectorAll('button')].filter(b=>b.textContent==='Acknowledge'))b.click();await new Promise(r=>setTimeout(r,500));})()`).catch(() => {}); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality}); const f = join(out, PREFIX + '-' + name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); shots.push(f); return f; };
const report = {prefix: PREFIX, hour: HOUR, startedUtc: new Date().toISOString(), steps: []};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 400)); return v; };

// failed/4xx raster requests (lane #49 saw repeated /atlas/raster-* tile errors on the temporary 2D page)
const rnet = {failed: [], bad: [], ok: 0}; const urls = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data);
  if (m.method === 'Network.requestWillBeSent') urls.set(m.params.requestId, m.params.request.url);
  if (m.method === 'Network.responseReceived' && /\/atlas\/raster/.test(m.params.response.url)) { if (m.params.response.status >= 400) rnet.bad.push(m.params.response.status + ' ' + m.params.response.url.replace(/^https?:\/\/[^/]+/, '')); else rnet.ok++; }
  if (m.method === 'Network.loadingFailed' && /\/atlas\/raster/.test(urls.get(m.params.requestId) ?? '')) rnet.failed.push((m.params.errorText ?? '') + ' ' + (urls.get(m.params.requestId) ?? '').replace(/^https?:\/\/[^/]+/, '') + (m.params.canceled ? ' (canceled)' : '')); });
await send('Network.enable');
const atlasUrl = `const au=()=>performance.getEntriesByType('resource').map(r=>r.name).find(n=>/atlas-client\\.js/.test(n));const A=async()=>(await import(au())).atlasInstance();`;
const metrics = (tag) => run(`const inst=await A();const vw=innerWidth,vh=innerHeight,h=inst.host.getBoundingClientRect(),sh=$q('.ioSheetCard'),sr=sh?.getBoundingClientRect(),st=$q('.ioRouteStatus')?.getBoundingClientRect(),gt=[...$a('.ioInspectSec h4')].find(x=>x.textContent==='Getting there')?.getBoundingClientRect(),art=$q('.ioInspectArt')?.getBoundingClientRect();
  const vis=Math.max(0,Math.min(h.bottom,vh)-Math.max(h.top,0))*Math.max(0,Math.min(h.right,vw)-Math.max(h.left,0));
  const cover=sr?Math.max(0,Math.min(sr.bottom,vh)-Math.max(sr.top,0))*Math.max(0,Math.min(sr.right,vw)-Math.max(sr.left,0)):0;
  return {tag:${JSON.stringify('TAG')},viewport:[vw,vh],mapShareOfViewport:+(vis/(vw*vh)).toFixed(3),mapVisibleAfterSheet:+((vis-Math.min(vis,cover))/(vw*vh)).toFixed(3),sheet:sr?[Math.round(sr.top),Math.round(sr.bottom)]:null,
   routeStatus:st?{top:Math.round(st.top),bottom:Math.round(st.bottom),aboveFold:st.bottom<=vh,text:$q('.ioRouteStatus').innerText,destId:$q('.ioRouteStatus').dataset.destination}:null,
   gettingThereTop:gt?Math.round(gt.top):null,gettingThereAboveFold:gt?gt.bottom<=Math.min(vh,sr.bottom-70):null,art:art?[Math.round(art.width),Math.round(art.height)]:null,title:$q('.ioSheetCard h3')?.textContent,foot:$q('.ioSheetFoot')?.getBoundingClientRect().top|0};`.replace('"TAG"', JSON.stringify(tag)));
const focus = id => run(`const inst=await A();inst.focusPlace(${JSON.stringify(id)});for(let i=0;i<80&&!($q('.ioKitSheet .ioInspect'));i++)await sleep(200);await sleep(1800);return !!$q('.ioKitSheet .ioInspect');`);
const closeSheet = () => run(`$q('.ioSheetX')?.click();await sleep(400);`);
const goMap = () => run(`await page('Map');for(let i=0;i<120&&!(globalThis.__ioAtlasMap);i++)await sleep(250);await sleep(4000);return !!globalThis.__ioAtlasMap;`);
const exploration = () => run(`const e=await api('/exploration');return {location:e.location,town:e.town,journey:e.journey??null,places:e.places.filter(p=>['city','village','fortress'].includes(p.type)).slice(0,40).map(p=>p.id)};`);
const presentAt = id => run(`try{const v=await api('/settlement?place='+encodeURIComponent(${JSON.stringify(id)}));return {present:v.viewer?.present,place:v.place?.id};}catch(e){return {error:String(e.message)};}`);
const ownMarker = () => run(`const live=await api('/atlas/live');const me=live.people.find(p=>p.own);return {place:me?.place??null,name:me?.placeName??null};`);

async function pass(vp) {
  note(vp + ':map', await goMap()); await sleep(800);
  const ex = await exploration(); note(vp + ':explore', {location: ex.location, journey: ex.journey});
  const far = ex.places.filter(id => id !== ex.location);
  const dest = far[Math.min(far.length - 1, 6)], other = far[2];
  await run(`$q('#qaDismiss')?.remove();`);
  note(vp + ':map-only', await metrics(vp + ' map only')); note('shot', await shot(vp + '-1-map', 80));
  note(vp + ':select', await focus(dest)); note(vp + ':card', await metrics(vp + ' card')); note('shot', await shot(vp + '-2-card', 82));
  await closeSheet();
  // travel through the existing path, then a REAL arrival: the clock advances (explorationTick), the journey file is never edited
  note(vp + ':travel', await run(`const r=await api('/personal-travel',{destination:${JSON.stringify(dest)}});window.dispatchEvent(new CustomEvent('io:travel-changed'));await sleep(1500);return (await api('/exploration')).journey??r;`));
  note('shot', await shot(vp + '-3-travelling', 80));
  let steps = 0; for (; steps < 25; steps++) { const j = await run(`return (await api('/exploration')).journey??null`); if (!j) break; await advance(1); }
  await run(`await (await A()).refreshState?.(await api('/state'));await sleep(500);`).catch(() => {}); await sleep(2500);
  const after = await exploration(), pres = await presentAt(dest), mk = await ownMarker();
  note(vp + ':arrival', {advanceCalls: steps, explorationLocation: after.location, journey: after.journey, dest, settlementPresent: pres, atlasLiveOwnPlace: mk.place, agree: after.location === dest && pres.present === true && pres.place === dest && mk.place === dest});
  note('shot', await shot(vp + '-4-arrived', 80));
  // no stale route after arrival; re-selection shows the new place
  note(vp + ':after-arrival-card', (await focus(dest), await metrics(vp + ' card after arrival (here)'))); await closeSheet();
  note(vp + ':routePreviewData', await run(`const inst=await A();return {preview:inst.map.getSource('io-route-preview')?._data?.features?.length??0,active:globalThis.__ioActiveRoutes??null};`));
  await focus(other); const re = await metrics(vp + ' reselect other'); note(vp + ':reselect', {...re, expectId: other, agree: re.routeStatus?.destId === other}); note('shot', await shot(vp + '-5-reselect', 80)); await closeSheet();
  // regressions: resize, visibility
  const before = await run(`const inst=await A();const m=inst.map.getCanvas(),h=inst.host.getBoundingClientRect();return [m.clientWidth,m.clientHeight,Math.round(h.width),Math.round(h.height)];`);
  await viewport(vp === 'desktop' ? 1100 : 360, vp === 'desktop' ? 700 : 740, vp === 'desktop' ? 1 : 2); await sleep(1500);
  const rs = await run(`const inst=await A();const m=inst.map.getCanvas(),h=inst.host.getBoundingClientRect();return {canvas:[m.clientWidth,m.clientHeight],host:[Math.round(h.width),Math.round(h.height)],fits:Math.abs(m.clientWidth-h.width)<3};`);
  note(vp + ':resize', {before, after: rs}); await viewport(vp === 'desktop' ? 1440 : 390, vp === 'desktop' ? 900 : 844, vp === 'desktop' ? 1 : 2); await sleep(1200);
  note(vp + ':visibility', await run(`let polls=0;const f=window.fetch;window.fetch=(u,o)=>{if(String(u).startsWith('/atlas/live'))polls++;return f.call(window,u,o)};
    const hid=Object.getOwnPropertyDescriptor(Document.prototype,'hidden');Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));await sleep(600);
    const whileHidden=polls;Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));await sleep(1500);delete document.hidden;window.fetch=f;
    return {pollsWhileHidden:whileHidden,pollsAfterShown:polls,wakes:polls>whileHidden,canvas:[globalThis.__ioAtlasMap.getCanvas().clientWidth,globalThis.__ioAtlasMap.getCanvas().clientHeight]};`));
  note(vp + ':raster-net', {ok: rnet.ok, bad: rnet.bad.slice(0, 5), failed: rnet.failed.slice(0, 5), badCount: rnet.bad.length, failedCount: rnet.failed.length});
}
try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='QA Reader';$q('#dynasty').value='Quillmere';$q('#homeland').value='region-0';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();const s=await api('/state');return {region:s.region.name,day:s.day};`));
  await advance(3);
  await pass('desktop');
  // deep link: a hash route, fresh load (still the temporary world)
  await send('Page.navigate', {url: base + '/#/world/current-settlement'}); await sleep(1500); await send('Page.reload'); await sleep(4500);
  note('deeplink:daily-life', await run(`for(let i=0;i<120&&!(window.IronNav||$q('nav button'));i++)await sleep(250);await sleep(1500);return {hash:location.hash,page:[...$a('main > section')].find(s=>!s.hidden)?.id??null,atlasMounted:!!globalThis.__ioAtlasMap};`));
  await send('Page.navigate', {url: base + '/#/world/strategic-atlas'}); await send('Page.reload'); await sleep(5000);
  note('deeplink:world', await run(`for(let i=0;i<120&&!globalThis.__ioAtlasMap;i++)await sleep(250);return {hash:location.hash,atlasMounted:!!globalThis.__ioAtlasMap};`));
  await viewport(390, 844, 2); await send('Page.reload'); await sleep(4500);
  await run(`for(let i=0;i<120&&!(window.IronNav||$q('nav button'));i++)await sleep(250);await sleep(1500);`);
  await pass('phone');
} catch (e) { note('error', String(e.message ?? e)); }
finally {
  report.endedUtc = new Date().toISOString(); report.console = log.slice(0, 30); report.rasterNetwork = {ok: rnet.ok, badCount: rnet.bad.length, failedCount: rnet.failed.length, bad: rnet.bad.slice(0, 10), failed: rnet.failed.slice(0, 10)};
  writeFileSync(join(out, PREFIX + '-report.json'), JSON.stringify(report, null, 1));
  try { ws.close(); } catch {}
  chrome.kill('SIGKILL'); server.kill('SIGTERM');
  if (serverErr && /Error/.test(serverErr)) console.error(serverErr.slice(-1500));
  await sleep(800); rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  process.exit(0);
}
