#!/usr/bin/env node
// Westmark flagship capture: an isolated local server + headless Chrome (same approach as browser-playtest.mjs),
// a character from Westmark who travels to the kingdom's seat, then desktop (1440x900) and phone (390x844)
// screenshots of the baked-kit settlement with fps and baked-sprite counts. No network services, no billing.
//
//   nice -n 10 node scripts/westmark-shots.mjs [--out docs/screenshots/westmark] [--gpu 1] [--chrome PATH] [--hour 11]
// The QA server answers /settlement?hour= so the main shots are taken at a fixed hour (default 11, midday); an extra
// evening shot (hour 19) shows the lantern light.
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = new URL('..', import.meta.url).pathname;
const out = join(root, arg('out', 'docs/screenshots/westmark'));
const FLAG = arg('place', 'region-5-p0-c0-f0-city'), PREFIX = arg('prefix', 'westmark'), FOCUS = arg('focus', 'tavern'); // round 5: --prefix westmark-harbour --focus harbour for a port
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-westmark-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'shots-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'shots-world-secret-0123456789abcd', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await sleep(100); }
const advance = async days => (await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days})})).json();

const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-westmark-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', ...(arg('gpu', null) ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], {stdio: 'ignore'});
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
const evaluate = async (expr, ms = 90000) => {
  const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
  if (r.timeout) throw Error('page did not respond');
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result.value;
};
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!window.__qaFetch){window.__qaFetch=true;window.__qaHour??=${JSON.stringify(Number(arg('hour', 11)))};const f1=window.fetch;window.fetch=(u,o)=>{if(typeof u==='string'&&window.__qaHour!=null&&u.startsWith('/settlement?'))u+='&hour='+window.__qaHour;return f1(u,o);};}
async function page(name){if(window.IronNav){if(!window.IronNav.go(name))throw Error('page not reachable: '+name);await sleep(250);return $a('main > section').find(s=>!s.hidden);}const b=$a('nav button').find(b=>b.textContent===name);if(!b)throw Error('page not reachable: '+name);b.click();await sleep(200);return $a('main > section').find(s=>!s.hidden);}
async function sheetGo(){for(let i=0;i<60&&!document.querySelector('.ioKitSheet .ioBtn.primary');i++)await sleep(150);const sh=document.querySelector('.ioKitSheet');if(!sh)return {sheet:false};const go=sh.querySelector('.ioBtn.primary');if(!go||go.disabled){sh.querySelector('.ioSheetX')?.click();return {sheet:true,refused:sh.querySelector('.ioWhy')?.textContent??''};}go.click();for(let i=0;i<60&&document.querySelector('.ioKitSheet');i++)await sleep(150);await sleep(600);return {sheet:true,closed:!document.querySelector('.ioKitSheet')};}
async function sceneReady(){for(let i=0;i<160&&(document.querySelector('.ioTownLoading')||!globalThis.__ioIsoScene?.sys?.isActive());i++)await sleep(250);await sleep(2500);}
function bakedReport(){const sc=globalThis.__ioIsoScene,list=sc?sc.children.list.filter(o=>o.texture):[];return {baked:list.filter(o=>/^bk1?:/.test(o.texture.key)).length,bakedTextures:sc?Object.keys(sc.textures.list).filter(k=>/^bk/.test(k)).length:0,coarse:matchMedia('(pointer: coarse)').matches,painted:list.filter(o=>/^iso-b:/.test(o.texture.key)).length,stats:globalThis.__ioBaked,metrics:window.__ioSettlementMetrics,place:document.querySelector('.ioTownHead h3, .ioTownHead')?.textContent.slice(0,120)};}`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const shot = async (name, quality = 82) => { await evaluate(`(async()=>{for(const b of [...document.querySelectorAll('button')].filter(b=>b.textContent==='Acknowledge'))b.click();await new Promise(r=>setTimeout(r,600));})()`).catch(() => {}); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality}); const f = join(out, name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); return f; };
const report = {place: FLAG, steps: []};
// heap: used JS heap before/after two forced collections, live canvas textures (pixels kept by Phaser and the painter),
// and with --heap-snapshot FILE a full V8 snapshot for scripts/heap-summary.mjs
async function heapReport(tag) {
  const before = await evaluate(`Math.round(performance.memory.usedJSHeapSize/1048576)`);
  await send('HeapProfiler.enable'); await send('HeapProfiler.collectGarbage'); await sleep(500); await send('HeapProfiler.collectGarbage'); await sleep(500);
  const after = await evaluate(`Math.round(performance.memory.usedJSHeapSize/1048576)`);
  const canvases = await evaluate(`(()=>{const sc=globalThis.__ioIsoScene,o={canvasTextures:0,canvasMP:0,imageTextures:0,imageMP:0,keys:{}};if(!sc)return o;for(const [k,t] of Object.entries(sc.textures.list)){const src=t.source?.[0]?.image??t.source?.[0]?.source;if(!src)continue;const mp=(src.width*src.height)/1e6,c=src instanceof HTMLCanvasElement;if(c){o.canvasTextures++;o.canvasMP+=mp;}else{o.imageTextures++;o.imageMP+=mp;}const g=k.split(':')[0];o.keys[g]=(o.keys[g]??0)+1;}o.canvasMP=+o.canvasMP.toFixed(1);o.imageMP=+o.imageMP.toFixed(1);o.objects=sc.children.list.length;o.domCanvases=document.querySelectorAll('canvas').length;return o;})()`);
  const file = arg('heap-snapshot', null);
  if (file) {
    const chunks = []; const prev = ws.onmessage;
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'HeapProfiler.addHeapSnapshotChunk') chunks.push(m.params.chunk); else prev(e); };
    await send('HeapProfiler.takeHeapSnapshot', {reportProgress: false}); ws.onmessage = prev;
    writeFileSync(file.replace('%s', tag), chunks.join(''));
  }
  return {tag, usedMB: before, afterGcMB: after, ...canvases};
}
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 400)); };

try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='Westmark Surveyor';$q('#dynasty').value='Penhallow';$q('#homeland').value='region-5';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();const s=await api('/state');return {region:s.region.name,day:s.day};`));
  // choose the flagship in the settlement picker, then travel there (QA clock) so its people are present
  const pick = `const sec=await page('Daily life');for(let i=0;i<80&&!$q('select.ioTownPick');i++)await sleep(250);const k=$q('select.ioTownKingdom'),c=$q('select.ioTownCategory'),p=$q('select.ioTownPick');if(k.value!=='Westmark'){k.value='Westmark';k.dispatchEvent(new Event('change'));await sleep(2500);}c.value='city';c.dispatchEvent(new Event('change'));await sleep(2500);p.value=${JSON.stringify(FLAG)};p.dispatchEvent(new Event('change'));await sceneReady();sec.querySelector('.ioTownHost')?.scrollIntoView();return {picked:p.value,options:p.options.length};`;
  note('pick', await run(pick));
  note('afar', await run(`return bakedReport();`));
  await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-120);await sleep(800);`); await shot(PREFIX + '-afar-desktop');
  note('travel', await run(`const btn=[...document.querySelectorAll('.ioTownHead button')].find(b=>b.textContent.startsWith('Travel to'));if(!btn)return {already:true};btn.click();return await sheetGo();`));
  for (let i = 0; i < 16; i++) { const ex = await run(`return (await api('/exploration')).journey??null`); if (!ex && i >= 1) break; await advance(1); }
  note('arrived', await run(`const ex=await api('/exploration');return {location:ex.location};`));
  await run(`await page('Overview');await sleep(500);`);
  note('present', await run(pick + ``));
  await run(`const enc=document.querySelector('.ioTownEncounter');if(enc){[...enc.querySelectorAll('button')].find(b=>/Listen|Ignore|Leave/.test(b.textContent))?.click();await sleep(1500);}`);
  await sleep(6000); // let fps settle
  note('desktop', await run(`await sleep(1500);return bakedReport();`));
  if (arg('heap', null)) { // round 5: heap after a forced GC (the metric above includes garbage) plus an optional snapshot
    note('heap', await heapReport('desktop'));
    if (arg('stop-after', '') === 'desktop') throw Object.assign(Error('stop'), {stop: true});
  }
  await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-120);await sleep(800);`); await shot(PREFIX + '-desktop');
  // a closer look at the town centre (the camera the player can zoom to)
  await run(`const sc=globalThis.__ioIsoScene,cam=sc.cameras.main,t=[...sc.__objects.values()].find(o=>o.footprint?.kind===${JSON.stringify(FOCUS)})??[...sc.__objects.values()][0];cam.setZoom(Math.min(1.1,cam.zoom*2.4));if(t)cam.centerOn(t.x,t.y-40);await sleep(1800);`); await shot(PREFIX + '-desktop-close');
  // evening light (QA worlds only: ?hour= on /settlement), the hour lanterns are lit
  note('dusk', await run(`window.__qaHour=19;await (await import('/settlement-client.js?v=40')).refreshSettlement();await sleep(1500);await sceneReady();const sc=globalThis.__ioIsoScene,cam=sc.cameras.main,t=[...sc.__objects.values()].find(o=>o.footprint?.kind===${JSON.stringify(FOCUS)});cam.setZoom(Math.min(.9,cam.zoom*1.8));if(t)cam.centerOn(t.x,t.y-40);await sleep(2500);return bakedReport();`));
  await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-120);await sleep(600);`); await shot(PREFIX + '-desktop-dusk');
  if (arg('heap', null)) note('heap-dusk', await heapReport('dusk'));
  // round 5: night (the baked night set, lit windows, lantern pools) at the same spot
  note('night', await run(`window.__qaHour=23;await (await import('/settlement-client.js?v=40')).refreshSettlement();await sleep(1500);await sceneReady();const sc=globalThis.__ioIsoScene,cam=sc.cameras.main,t=[...sc.__objects.values()].find(o=>o.footprint?.kind===${JSON.stringify(FOCUS)});cam.setZoom(Math.min(.9,cam.zoom*1.8));if(t)cam.centerOn(t.x,t.y-40);await sleep(2500);return bakedReport();`));
  await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-120);await sleep(600);`); await shot(PREFIX + '-desktop-night');
  if (arg('heap', null)) note('heap-night', await heapReport('night'));
  await run(`window.__qaHour=${JSON.stringify(Number(arg('hour', 11)))};`);
  // phone
  await viewport(390, 844, 2);
  await send('Page.reload'); await sleep(3000);
  note('phone', await run(pick + ``));
  await sleep(5000);
  note('phone-metrics', await run(`await sleep(1000);return bakedReport();`));
  if (arg('heap', null)) note('heap-phone', await heapReport('phone'));
  await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-60);await sleep(800);`); await shot(PREFIX + '-phone', 75);
} catch (e) { if (!e.stop) note('error', String(e.message ?? e)); }
finally {
  report.console = log.slice(0, 40);
  writeFileSync(join(out, PREFIX === 'westmark' ? 'capture-report.json' : PREFIX + '-report.json'), JSON.stringify(report, null, 1));
  ws.close(); chrome.kill(); server.kill();
}
