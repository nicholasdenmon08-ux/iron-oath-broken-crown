#!/usr/bin/env node
// Lane #39-QA venue repro: enter/exit/re-enter across venues, instrumented (canvas, fade, scene status, failed requests, olive share).
//   node scripts/qa39-venues.mjs --out <scratch> --prefix <name> [--root <checkout>] [--phone 1] [--rounds 5]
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
const root = resolve(arg('root', here)), out = resolve(here, arg('out', 'qa39-out')), PREFIX = arg('prefix', 'after'), HOUR = Number(arg('hour', 10));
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
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const shot = async (name, quality = 82) => { await evaluate(`(async()=>{for(const b of [...document.querySelectorAll('button')].filter(b=>b.textContent==='Acknowledge'))b.click();await new Promise(r=>setTimeout(r,500));})()`).catch(() => {}); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality}); const f = join(out, PREFIX + '-' + name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); shots.push(f); return f; };
const report = {prefix: PREFIX, hour: HOUR, startedUtc: new Date().toISOString(), steps: []};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 400)); return v; };

const ROUNDS = Number(arg('rounds', 5)), PHONE = arg('phone', '0') === '1';
await send('Network.enable'); const netBad = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) netBad.push(m.params.response.status + ' ' + new URL(m.params.response.url).pathname.slice(0, 80)); if (m.method === 'Network.loadingFailed' && !m.params.canceled) netBad.push('failed ' + m.params.errorText); });
const stageStats = async () => { await run(`$q('.ioTownStage')?.scrollIntoView({block:'center'});await sleep(450);`); const r = await run(`const s=$q('.ioTownStage');if(!s)return null;const b=s.getBoundingClientRect();return {x:Math.max(0,b.x),y:Math.max(0,b.y),w:Math.min(b.width,innerWidth),h:Math.min(b.height,innerHeight-Math.max(0,b.y))};`); if (!r || r.w < 4 || r.h < 4) return {visible: false};
  const sh = await send('Page.captureScreenshot', {format: 'png', clip: {x: r.x, y: r.y, width: r.w, height: r.h, scale: .25}});
  return {visible: true, ...(await run(`const im=new Image();im.src='data:image/png;base64,${sh.data}';await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let dark=0,olive=0,n=d.length/4;for(let i=0;i<d.length;i+=4){const R=d[i],G=d[i+1],B=d[i+2];if(R+G+B<42)dark++;if(Math.abs(R-60)<10&&Math.abs(G-74)<10&&Math.abs(B-44)<10)olive++;}return {darkPct:Math.round(100*dark/n),olivePct:Math.round(100*olive/n)};`))};
};
const snap = () => run(`const g=globalThis.__ioPhaserGame;if(!g)return null;return await new Promise(r=>{try{g.renderer.snapshot(im=>{const c=document.createElement('canvas');c.width=Math.min(im.width,160);c.height=Math.max(1,Math.round(im.height*c.width/im.width));const x=c.getContext('2d');x.drawImage(im,0,0,c.width,c.height);const d=x.getImageData(0,0,c.width,c.height).data;let sum=0,dark=0,olive=0,n=d.length/4;for(let i=0;i<d.length;i+=4){const R=d[i],G=d[i+1],B=d[i+2];sum+=R+G+B;if(R+G+B<30)dark++;if(Math.abs(R-60)<10&&Math.abs(G-74)<10&&Math.abs(B-44)<10)olive++;}r({mean:Math.round(sum/n/3),darkPct:Math.round(100*dark/n),olivePct:Math.round(100*olive/n)});});}catch(e){r({err:String(e).slice(0,60)})}setTimeout(()=>r({timeout:true}),2500);});`);
const diag = () => run(`const g=globalThis.__ioPhaserGame,c=g?.canvas,st=$q('.ioTownStage');const sc=g?['town','interior','boot'].map(k=>{const x=g.scene.getScene(k);return x?k+':'+x.sys.settings.status:null}).filter(Boolean):null;const cam=g?.scene.getScenes(true)[0]?.cameras?.main;return {canvas:c?[c.width,c.height]:null,stage:st?[st.clientWidth,st.clientHeight]:null,game:g?[Math.round(g.scale.width),Math.round(g.scale.height)]:null,sc,fade:cam?.fadeEffect?[cam.fadeEffect.isRunning,+cam.fadeEffect.alpha.toFixed(2)]:null,loading:!!$q('.ioTownLoading'),err:$q('.ioTownError, .ioTownStage ~ .ioNote')?.textContent?.slice(0,80)??null,sleep:!!g?.loop?.sleeping,loopRunning:g?.loop?.running,ph:!!globalThis.__ioPhaserGame};`);
const classify = (d, s) => { const f = []; if (!d.ph) f.push('no-game'); else { if (!d.canvas || !d.canvas[0] || !d.canvas[1] || !d.game?.[0]) f.push('canvas-0x0'); if (d.fade && d.fade[1] >= .9) f.push('fade-stuck'); if (!d.sc?.some(x => /:5$/.test(x))) f.push('no-running-scene'); if (d.loopRunning === false) f.push('loop-stopped'); } if (s.visible && s.olivePct > 60) f.push('olive'); if (s.visible && (s.mean <= 4 || s.timeout)) f.push('black-or-no-frames'); return f; };
const frames = () => run(`const g=globalThis.__ioPhaserGame,L=g.loop;const f0=L.frame,t0=performance.now();await sleep(1000);const f1=L.frame;const st={adv:f1-f0,running:L.running,sleeping:L.sleeping,rafOn:L.raf?.isRunning,rafType:L.raf?.isSetTimeOut,hidden:document.hidden,focus:document.hasFocus(),visible:g.scale?.parent?.isConnected,dt:Math.round(L.delta),cams:g.scene.getScenes(true).map(s=>s.sys.settings.key+':'+s.sys.settings.status+':'+(s.sys.isVisible?'v':'nv')+(s.sys.isActive()?'a':'na'))};if(st.adv<3){try{L.wake&&L.wake();}catch(e){}await sleep(800);st.afterWake=L.frame-f1;const f2=L.frame;try{L.raf.stop();L.raf.start(L.step.bind(L));}catch(e){st.restartErr=String(e).slice(0,50)}await sleep(800);st.afterRafRestart=L.frame-f2;}return st;`);
const KINDS = ['tavern', 'hall', 'chapel', 'library', 'smithy', 'tavern'];
const results = []; let shotsTaken = 0;
async function enter(kind) { return run(`const b=$a('.ioTownList button[data-kind=${kind}]')[0];if(!b)return {missing:true};b.click();await sleep(400);const go=$a('.ioTownPanel button').find(x=>/^Go into/.test(x.textContent));if(!go)return {noGo:true};go.click();const t=performance.now();for(let i=0;i<60&&!active('interior');i++)await sleep(150);return {interior:active('interior'),ms:Math.round(performance.now()-t)};`); }
async function leave() { return run(`const b=$a('.ioTownPanel button').find(b=>/^Step back out/.test(b.textContent));if(!b)return {noExit:true};b.click();const t=performance.now();for(let i=0;i<60&&!active('town');i++)await sleep(150);return {town:active('town'),ms:Math.round(performance.now()-t)};`); }
async function observe(label) { const n0 = netBad.length; await sleep(1800); let d = await diag(), s = {visible: true, ...(await snap())}, f = classify(d, s), first = f; if (f.length) { await sleep(3500); d = await diag(); s = {visible: true, ...(await snap())}; f = classify(d, s); } /* a state counts only if it persists 3.5 s more: a slow software-GL fade is not a blank viewport */ const rec = {label, f, first, d, s, net: netBad.slice(n0)}; results.push(rec);
  if (/^r1 (enter|exit) tavern/.test(label)) { await run(`$q('.ioTownStage')?.scrollIntoView({block:'center'});await sleep(1500);`); await shot(PREFIX + '-' + label.split(' ').slice(1,3).join('-'), 70); }
  if (f.length) { console.log('FAIL', label, f.join(','), JSON.stringify(d).slice(0, 260), JSON.stringify(s), rec.net.join(';')); if (shotsTaken++ < 2) { await run(`$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-110);await sleep(500);`); await shot(PREFIX + '-fail' + shotsTaken, 70); } } return rec; }
try {
  if (PHONE) await viewport(390, 844, 2); else await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='QA Reader';$q('#dynasty').value='Quillmere';$q('#homeland').value='region-0';$q('#enter').click();for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();return (await api('/state')).day;`));
  await advance(14);
  const seat = await run(`const ex=await api('/exploration');const lib=ex.places.find(p=>p.type==='library');return lib.id;`);
  await run(`await api('/personal-travel',{destination:${JSON.stringify(seat)}});`);
  for (let i = 0; i < 20; i++) { const j = await run(`return (await api('/exploration')).journey??null`); if (!j) break; await advance(1); }
  await run(`await page('Daily life');for(let i=0;i<80&&!(active('town')||active('interior'));i++)await sleep(250);await sleep(2500);`);

  await observe('start'); note('leave-start', await leave());
  const meas = label => run(`const g=globalThis.__ioPhaserGame,st=$q('.ioTownStage'),c=g.canvas;const act=['town','interior'].filter(k=>active(k));const sc=g.scene.getScene('interior'),cam=sc?.cameras?.main;const r=c.getBoundingClientRect();return {label:${JSON.stringify(label)},keys:g.scene.getScenes(false).map(s=>s.sys.settings.key+':'+s.sys.settings.status),active:act,scale:[Math.round(g.scale.width),Math.round(g.scale.height)],canvasAttr:[c.width,c.height],canvasCss:[Math.round(r.width),Math.round(r.height)],stage:[st.clientWidth,st.clientHeight],cam:cam?{vp:[cam.width,cam.height],zoom:+cam.zoom.toFixed(3),scroll:[Math.round(cam.scrollX),Math.round(cam.scrollY)],bounds:cam.useBounds?[cam.getBounds().width,cam.getBounds().height]:null,view:[Math.round(cam.worldView.x),Math.round(cam.worldView.y),Math.round(cam.worldView.width),Math.round(cam.worldView.height)]}:null,loop:g.loop.running,blank:!!$q('.ioTownBlank')?.textContent};`);
  const M = async label => { await sleep(1800); const m = await meas(label); note(label, m); return m; };
  const shrink = (w, h) => run(`const s=$q('.ioTownStage');s.style.width='${w}px';s.style.height='${h}px';await sleep(800);`);
  const grow = () => run(`const s=$q('.ioTownStage');s.style.width='';s.style.height='';await sleep(1200);`);
  const hide = on => run(`Object.defineProperty(document,'hidden',{configurable:true,get:()=>${on}});document.dispatchEvent(new Event('visibilitychange'));await sleep(1200);`);
  const retry = () => run(`const b=$q('.ioTownBlank button');if(!b)return false;b.click();await sleep(300);return true;`);
  if (arg('p0', '0') === '1') { // P0 soft-lock: the way out must not depend on the canvas
    const head = () => run(`return {h:$q('.ioTownHead h3')?.textContent,btn:$a('.ioTownReturn button').map(b=>b.textContent),card:$a('.ioTownBlank button').map(b=>b.textContent),town:active('town'),interior:active('interior'),list:$a('.ioTownList button').filter(b=>/^Leave /.test(b.textContent)).map(b=>b.textContent),panelBack:$a('.ioTownPanel button').filter(b=>/^Step back out/.test(b.textContent)).length}`);
    const clickRet = sel => run(`const b=$q(${JSON.stringify(sel)});if(!b)return false;b.click();for(let i=0;i<60&&!active('town');i++)await sleep(200);await sleep(1500);return true;`);
    // 1. forced render failure (the interior scene cannot be created), then the DOM button on the failure card
    await run(`globalThis.__ioPhaserGame.scene.getScene('interior').create=function(){throw new Error('forced')};`);
    note('P0 enter (forced failure)', await enter('library')); await sleep(7000);
    note('P0 state on failure card', await head()); await run(`$q('.ioTownStage')?.scrollIntoView({block:'center'});await sleep(500);`); await shot('P0-card', 70);
    note('P0 click card button', await clickRet('.ioTownBlank .ioTownCardReturn')); note('P0 after card exit', await head());
    // 2. same failure, but use the persistent control; and Retry first (still failing) keeps it there
    note('P0 enter 2', await enter('library')); await sleep(7000);
    note('P0 retry', await retry()); await sleep(7000); note('P0 after retry (still failing)', await head());
    note('P0 click persistent', await clickRet('.ioTownReturn button')); note('P0 after persistent exit', await head());
    // 3. reload while inside (healthy this time), the control is there and works
    await run(`const b=$a('.ioTownList button[data-kind=library]')[0];b.click();await sleep(400);$a('.ioTownPanel button').find(x=>/^Go into/.test(x.textContent)).click();await sleep(3000);`);
    await send('Page.reload'); await sleep(5000);
    await run(`await page('Daily life');for(let i=0;i<80&&!(active('town')||active('interior'));i++)await sleep(250);await sleep(2500);`);
    note('P0 after reload (inside)', await head()); await shot('P0-reload', 70);
    note('P0 click after reload', await clickRet('.ioTownReturn button')); note('P0 after reload exit', await head());
    throw Error('p0 done');
  }
  // A. plain
  note('A enter', await enter('library')); await M('A in-library'); await run(`$q('.ioTownStage')?.scrollIntoView({block:'center'});await sleep(800);`); await shot('A-library', 70);
  note('A leave', await leave()); await M('A exit');
  // B. stage small at entry, grows later
  await shrink(430, 255); note('B enter small', await enter('library')); await M('B small'); await grow(); await M('B grown');
  await shot('B-grown', 70); note('B leave', await leave()); await M('B exit');
  // C. hidden at entry then wake
  await hide(true); note('C enter hidden', await enter('library')); await sleep(2500); await M('C hidden'); await hide(false); await M('C woke'); await shot('C-woke', 70);
  note('C leave', await leave()); await M('C exit');
  // D. interior scene not running -> Retry (stop the interior scene behind the watchdog's back)
  note('D enter', await enter('library')); await M('D in');
  await run(`globalThis.__ioPhaserGame.scene.stop('interior');`);
  await sleep(6000); const dm = await M('D after-stop (watchdog window passed)'); note('D retry', await retry()); await M('D after-retry'); await shot('D-retry', 70);
  note('D leave', await leave());
  // E. resize while inside
  note('E enter', await enter('library')); await M('E in'); await run(`$q('.ioTownStage').style.width='520px';await sleep(900);`); await M('E narrow'); await grow(); await M('E regrown');
  note('E leave', await leave());

} catch (e) { note('error', String(e.message ?? e)); }
finally {
  const fails = results.filter(x => x.f.length), kinds = {}; for (const x of fails) for (const f of x.f) kinds[f] = (kinds[f] ?? 0) + 1;
  const sum = {prefix: PREFIX, phone: PHONE, observations: results.length, failed: fails.length, kinds, failures: fails.map(x => x.label + ' → ' + x.f.join(',') + ' net:' + x.net.join('|')).slice(0, 12), console: log.slice(0, 10)};
  console.log('SUMMARY', JSON.stringify(sum)); writeFileSync(join(out, PREFIX + '-venues.json'), JSON.stringify({sum, results}, null, 1));
  try { ws.close(); } catch {}
  chrome.kill('SIGKILL'); server.kill('SIGTERM');
  await sleep(800); rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  process.exit(0);
}
