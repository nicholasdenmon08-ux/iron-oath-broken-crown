#!/usr/bin/env node
// Lane #39-QA capture (derived from art37-shots.mjs): ONE isolated run (temporary world, RUN_CLOCK=no, no network services).
// Atlas place card geometry, library exit/return canvas health, town selection timing; desktop 1440x900 and phone 390x844.
//   node scripts/qa39-shots.mjs --out <scratch dir> --prefix before|after [--root <checkout>]   (screenshots stay OUT of the repo)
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

// luminance of the stage: decode a screenshot of the stage rectangle in the page and count near-black pixels
const stageLum = async () => { const r = await run(`const s=$q('.ioTownStage');if(!s)return null;const b=s.getBoundingClientRect();return {x:Math.max(0,b.x),y:Math.max(0,b.y),w:Math.min(b.width,innerWidth),h:Math.min(b.height,innerHeight-Math.max(0,b.y))};`); if (!r || r.w < 4 || r.h < 4) return {visible: false};
  const sh = await send('Page.captureScreenshot', {format: 'png', clip: {x: r.x, y: r.y, width: r.w, height: r.h, scale: .25}});
  return {visible: true, ...(await run(`const im=new Image();im.src='data:image/png;base64,${sh.data}';await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let dark=0,sum=0;for(let i=0;i<d.length;i+=4){const l=(d[i]+d[i+1]+d[i+2])/3;sum+=l;if(l<14)dark++;}return {mean:Math.round(sum/(d.length/4)),darkPct:Math.round(100*dark/(d.length/4))};`))};
};
const canvasInfo = () => run(`const g=globalThis.__ioPhaserGame;const c=g?.canvas;const st=$q('.ioTownStage');return {canvas:c?[c.width,c.height,c.clientWidth,c.clientHeight]:null,stage:st?[st.clientWidth,st.clientHeight]:null,scenes:g?['town','interior'].filter(k=>g.scene.isActive(k)):null,gameSize:g?[g.scale.width,g.scale.height]:null,loading:!!$q('.ioTownLoading'),loopSleeping:!!g?.loop?.sleeping,cam:(()=>{const sc=g?.scene?.getScenes(true)?.[0];const c=sc?.cameras?.main;return c?{scene:sc.scene.key,w:c.width,h:c.height,zoom:+c.zoom.toFixed(2),fade:c.fadeEffect?{run:c.fadeEffect.isRunning,done:c.fadeEffect.isComplete,a:+(c.fadeEffect.alpha??0).toFixed(2)}:null,objs:sc.children?.length,bg:c.backgroundColor?.rgba,loop:{d:+(g.loop.delta||0).toFixed(1),run:g.loop.running,fps:Math.round(g.loop.actualFps)}}:null})(),scrollY:Math.round(scrollY)};`);
const atlasCard = vp => run(`const AF=await import('/inspect-ui.js?v=qa39');const ex=await api('/exploration');const mine=ex.location;let hit=null;
  for(const q of ex.places.filter(p=>['fortress','city','village','fiefdom','religious'].includes(p.type)&&p.id!==mine)){
    const acts=[{label:'Travel to '+q.name,primary:true,run(){}},{label:'View',run(){}}];AF.inspectSheet({kind:'place',id:q.id,api,fallbackTitle:q.name,actions:acts});
    for(let i=0;i<40&&!($q('.ioKitSheet .ioInspect'));i++)await sleep(150);await sleep(1300);
    const art=$q('.ioInspectArt');if(art){const card=$q('.ioSheetCard').getBoundingClientRect(),body=$q('.ioSheetBody'),br=body.getBoundingClientRect(),gt=[...$a('.ioInspectSec h4')].find(h=>h.textContent==='Getting there'),foot=[...$a('.ioSheetFoot button')].map(b=>{const r=b.getBoundingClientRect();return {t:b.textContent.slice(0,24),vis:r.top>=0&&r.bottom<=innerHeight}}),ar=art.getBoundingClientRect(),cap=art.querySelector('small')?.textContent??null;
      hit={place:q.id,viewport:[innerWidth,innerHeight],art:[Math.round(ar.width),Math.round(ar.height)],caption:cap,card:[Math.round(card.top),Math.round(card.bottom)],bodyScroll:[body.clientHeight,body.scrollHeight],gettingThere:gt?{top:Math.round(gt.getBoundingClientRect().top),inView:gt.getBoundingClientRect().bottom<=br.bottom&&gt.getBoundingClientRect().top>=br.top}:null,foot};break;}
    $q('.ioSheetX')?.click();await sleep(300);}
  return hit??{none:true};`);
const closeSheet = () => run(`$q('.ioSheetX')?.click();await sleep(300);`);
async function selectTiming() { // click each building in the list, time the synchronous select
  return run(`await sleep(500);const btns=$a('.ioTownList button[data-kind]').filter(b=>b.dataset.kind!=='person');const ts=[];const kinds=[];
    for(let r=0;r<4;r++)for(const b of btns.slice(0,12)){const t=performance.now();b.click();ts.push(performance.now()-t);if(r===0)kinds.push(b.dataset.kind);await sleep(40);}
    ts.sort((a,b)=>a-b);const q=p=>+ts[Math.min(ts.length-1,Math.floor(p*ts.length))].toFixed(1);return {n:ts.length,p50:q(.5),p95:q(.95),max:+ts.at(-1).toFixed(1),kinds:[...new Set(kinds)].slice(0,8)};`);
}
const libStep = async vp => {
  note(vp + ':library-in', await run(`for(let i=0;i<60&&!$q('.ioLib');i++)await sleep(250);await sleep(1500);return {lib:!!$q('.ioLib')};`));
  note(vp + ':library-in:canvas', await canvasInfo()); note(vp + ':library-in:lum', await stageLum());
  await run(`$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-110);await sleep(800);`); note('shot', await shot(vp + '-3-library-inside', 78));
  note(vp + ':exit', await run(`const b=$a('.ioTownPanel button').find(b=>/^Step back out/.test(b.textContent));if(!b)return {noExitButton:true};b.click();for(let i=0;i<80&&!active('town');i++)await sleep(250);await sleep(3000);return {town:active('town')};`));
  if (process.env.QA39_EXPERIMENT && vp === 'desktop-2nd') {
    note('exp:state', await run(`const g=globalThis.__ioPhaserGame,sc=g.scene.getScene('town'),c=sc.cameras.main,gl=g.renderer.gl;return {status:sc.sys.settings.status,vis:c.visible,alpha:c.alpha,fx:[c.fadeEffect.isRunning,c.fadeEffect.isComplete,c.fadeEffect.alpha],lost:gl?gl.isContextLost():null,type:g.renderer.type,filters:c.filters?Object.keys(c.filters):null,flash:c.flashEffect?.isRunning,sx:c.scrollX,sy:c.scrollY,mask:!!c.mask};`));
    note('exp:dom', await run(`const st=$q('.ioTownStage'),b=st.getBoundingClientRect(),e=document.elementFromPoint(b.x+b.width/2,Math.min(innerHeight-5,b.y+Math.min(b.height,innerHeight-b.y)/2));const cs=x=>{const c=getComputedStyle(x);return {tag:x.tagName,cls:x.className?.toString().slice(0,40),op:c.opacity,vis:c.visibility,bg:c.backgroundColor,disp:c.display,tf:c.transform.slice(0,30)}};return {top:cs(e),kids:[...st.children].map(cs),rect:[b.x|0,b.y|0,b.width|0,b.height|0],snap:await new Promise(r=>{const g=globalThis.__ioPhaserGame;g.renderer.snapshot(im=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let s=0;for(let i=0;i<d.length;i+=4)s+=d[i]+d[i+1]+d[i+2];r({w:im.width,mean:Math.round(s/(d.length/4)/3)})});setTimeout(()=>r('timeout'),3000)})};`));
  }
  note(vp + ':exit:canvas', await canvasInfo()); await sleep(2500); note(vp + ':exit:canvas+2.5s', await canvasInfo()); note(vp + ':exit:lum', await stageLum());
  await run(`$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-110);await sleep(800);`); note('shot', await shot(vp + '-4-library-exit', 78));
};
try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='QA Reader';$q('#dynasty').value='Quillmere';$q('#homeland').value='region-0';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();const s=await api('/state');return {region:s.region.name,day:s.day};`));
  for (let d = 0; d < 14; d += 7) await advance(7);
  await run(`$q('#qaDismiss')?.remove();`);
  if (!process.env.QA39_LIB_ONLY) { note('desktop:atlas-card', await atlasCard('desktop')); await sleep(400); note('shot', await shot('desktop-1-atlas-card', 82)); await closeSheet(); }
  const seat = note('seat', await run(`const ex=await api('/exploration');const lib=ex.places.find(p=>p.type==='library');if(!lib)return {none:true};const v=await api('/library?place='+lib.id);return {id:v.grand?lib.id:(v.seat??lib.id),grand:!!v.grand};`));
  note('travel', await run(`await api('/personal-travel',{destination:${JSON.stringify(seat.id)}});return (await api('/exploration')).journey??null;`));
  for (let i = 0; i < 20; i++) { const j = await run(`return (await api('/exploration')).journey??null`); if (!j) break; await advance(1); }
  await run(`await page('Daily life');for(let i=0;i<80&&!(active('town')||active('interior'));i++)await sleep(250);await sleep(2500);`);
  await libStep('desktop');
  note('desktop:selection', await selectTiming());
  await run(`$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-110);await sleep(500);`); note('shot', await shot('desktop-2-town-selection', 82));
  // return: go into the library again, and out again
  note('desktop:return', await run(`const b=$a('.ioTownList button[data-kind=library]')[0]??$a('.ioTownList button').find(b=>/library/i.test(b.textContent));if(!b)return {noLibraryButton:true};b.click();await sleep(500);const go=$a('.ioTownPanel button').find(x=>/^Go into/.test(x.textContent));if(!go)return {noGo:true};go.click();for(let i=0;i<80&&!active('interior');i++)await sleep(250);await sleep(2500);return {interior:active('interior')};`));
  await libStep('desktop-2nd');
  if (process.env.QA39_LIB_ONLY) throw Error('lib-only probe done');
  // phone
  await viewport(390, 844, 2); await send('Page.reload'); await sleep(4500);
  await run(`for(let i=0;i<120&&!(window.IronNav||$q('nav button'));i++)await sleep(250);await sleep(1500);await page('Daily life');for(let i=0;i<80&&!(active('town')||active('interior'));i++)await sleep(250);await sleep(2500);`);
  await run(`$q('#qaDismiss')?.remove();`);
  note('phone:atlas-card', await atlasCard('phone')); await sleep(400); note('shot', await shot('phone-1-atlas-card', 78)); await closeSheet();
  await run(`await page('Daily life');await sleep(1500);`);
  note('phone:selection', await selectTiming());
  await run(`$q('.ioTownStage')?.scrollIntoView();await sleep(600);`); note('shot', await shot('phone-2-town-selection', 78));
  note('phone:return', await run(`const b=$a('.ioTownList button[data-kind=library]')[0]??$a('.ioTownList button').find(b=>/library/i.test(b.textContent));if(!b)return {noLibraryButton:true};b.click();await sleep(500);const go=$a('.ioTownPanel button').find(x=>/^Go into/.test(x.textContent));if(!go)return {noGo:true};go.click();for(let i=0;i<80&&!active('interior');i++)await sleep(250);await sleep(2500);return {interior:active('interior')};`));
  await libStep('phone');
} catch (e) { note('error', String(e.message ?? e)); }
finally {
  report.endedUtc = new Date().toISOString(); report.console = log.slice(0, 30);
  writeFileSync(join(out, PREFIX + '-report.json'), JSON.stringify(report, null, 1));
  try { ws.close(); } catch {}
  chrome.kill('SIGKILL'); server.kill('SIGTERM');
  if (serverErr && /Error/.test(serverErr)) console.error(serverErr.slice(-1500));
  await sleep(800); rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  process.exit(0);
}
