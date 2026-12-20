#!/usr/bin/env node
// Grand Library capture: an isolated server (temporary world, QA clock, no network services), a character made
// through the real join form in headless Chrome, a few simulated weeks so the library has scholars and works, then
// the player walks into the Grand Library of Nicholi De'mon and uses it through the same controls a player uses.
// Captures desktop (1280x800) and phone (390x844) screenshots and a report.
//   node scripts/library-shots.mjs [--out docs/screenshots/library] [--days 70]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'docs/screenshots/library'), DAYS = Number(arg('days', 70));
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-library-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'library-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'library-world-secret-0123456789', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
let serverErr = ''; server.stderr.on('data', c => { serverErr = (serverErr + c).slice(-4000); });
for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await sleep(100); }
const advance = async days => (await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days})})).json();

const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-library-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], {stdio: 'ignore'});
let target;
for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), consoleLog = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
  if (m.method === 'Runtime.exceptionThrown') consoleLog.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) consoleLog.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300));
};
await send('Runtime.enable'); await send('Page.enable');
const viewport = async (width, height) => send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 2, mobile: width < 700});
const evaluate = async (expr, ms = 60000) => {
  const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
  if (r.timeout) throw Error('page did not respond');
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result.value;
};
const shot = async name => { const r = await send('Page.captureScreenshot', {format: 'png'}); writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64')); return name + '.png'; };
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!window.__ioRetry){window.__ioRetry=true;const f0=window.fetch;window.fetch=async(u,o)=>{const r=await f0(u,o);if(r.status!==429)return r;await new Promise(z=>setTimeout(z,15000));return f0(u,o);};}
async function page(name){if(window.IronNav){if(!window.IronNav.go(name))throw Error('page not reachable: '+name);await sleep(250);return $a('main > section').find(s=>!s.hidden);}const b=$a('nav button').find(b=>b.textContent===name);if(!b)throw Error('page not reachable: '+name);b.click();await sleep(200);return $a('main > section').find(s=>!s.hidden);}
const state=()=>api('/state');
async function inside(){const sec=await page('Daily life');for(let i=0;i<80&&!globalThis.__ioPhaserGame?.scene?.isActive('interior');i++)await sleep(250);for(let i=0;i<60&&!$q('.ioLib');i++)await sleep(250);await sleep(1200);return sec;}`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const results = [];
async function step(name, code, expect) {
  await sleep(1500); const t = Date.now();
  try { const value = await run(code); const ok = expect ? !!expect(value) : true; results.push({step: name, ok, ms: Date.now() - t, detail: value}); }
  catch (e) { results.push({step: name, ok: false, ms: Date.now() - t, detail: e.message}); }
  const r = results.at(-1); console.log((r.ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(r.detail).slice(0, 240));
  return r.detail;
}

try {
  await viewport(1280, 800);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  await step('create a character in the Grand Library\'s kingdom', `$q('#openWorld')?.click();await sleep(400);$q('#name').value='Library Reader';$q('#dynasty').value='Quillmere';$q('#homeland').value='region-0';$q('#enter').click();for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();$a('button').filter(b=>b.textContent==='Acknowledge').forEach(b=>b.click());const s=await state();return {name:s.actor.name,region:s.region.name,day:s.day};`, v => v.name === 'Library Reader');
  console.log('advancing', DAYS, 'days so scholars gather and works are written…');
  for (let d = 0; d < DAYS; d += 10) await advance(Math.min(10, DAYS - d));
  const seat = await step('find the Grand Library\'s seat', `const ex=await api('/exploration');const lib=ex.places.find(p=>p.type==='library');if(!lib)return {none:true};const v=await api('/library?place='+lib.id);return {seat:v.grand?lib.id:v.seat,first:lib.id};`, v => v.seat);
  await step('walk to the Grand Library (personal travel through the real route)', `const r=await api('/personal-travel',{destination:${JSON.stringify(seat?.seat)}});return {ok:true,journey:(await api('/exploration')).journey??null};`);
  for (let i = 0; i < 20; i++) { const j = await run(`return (await api('/exploration')).journey`); if (!j) break; await advance(1); }
  await run(`await refresh?.();`).catch(() => {});
  await step('inside: three rooms, scholars and the keeper, catalogue by reliability class', `const sec=await inside();const sc=globalThis.__ioPhaserGame?.scene?.getScene('interior');const v=await api('/library?place=${seat?.seat}');return {scene:globalThis.__ioPhaserGame?.scene?.isActive('interior'),grand:v.grand,present:v.present,rooms:[...document.querySelectorAll('.ioLib details')].map(d=>d.dataset.room),scholars:v.rooms.scholars.scholars.length,works:Object.fromEntries(Object.entries(v.rooms.reading.works).map(([k,x])=>[k,x.length])),keeper:v.keeper,title:$q('.ioTownHead h3')?.textContent};`, v => v.grand && v.present && v.rooms.length === 4);
  await run(`$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-90);`); await sleep(800); await shot('desktop-01-interior');
  await run(`$q('.ioLib')?.scrollIntoView();window.scrollBy(0,-60);`); await sleep(500); await shot('desktop-02-reading-room');
  await step('read a work in the reading room (no turn, no time)', `const d0=(await state()).day,t0=(await state()).actor?.turnBudget;const b=$a('.ioLib details[data-room=reading] button').find(b=>b.textContent==='Read');if(!b)return {none:true};b.click();for(let i=0;i<30&&!$q('.ioLibRead:not([hidden]) h5');i++)await sleep(200);$q('.ioLibRead')?.scrollIntoView();window.scrollBy(0,-60);return {title:$q('.ioLibRead h5')?.textContent,day:(await state()).day,dayBefore:d0};`, v => v.none || v.day === v.dayBefore);
  await sleep(500); await shot('desktop-03-reading-a-work');
  await step('study under a resident scholar (fee to the scholar, one turn)', `const sec=await inside();const d=$q('.ioLib details[data-room=scholars]');d.open=true;const b=[...d.querySelectorAll('button')].find(b=>b.textContent.startsWith('Study '));if(!b)return {noScholar:true};const g0=(await state()).actor.gold;b.click();await sleep(3000);d.scrollIntoView();return {gold:(await state()).actor.gold,goldBefore:g0,flash:$q('.ioTownDone, .ioTownError')?.textContent};`);
  await sleep(500); await shot('desktop-04-scholars');
  await step('commission a copy in the scriptorium (materials and a wage)', `const sec=await inside();const d=$q('.ioLib details[data-room=scriptorium]');d.open=true;const b=[...d.querySelectorAll('button')].find(b=>b.textContent.startsWith('Copy for me'));if(!b)return {noScribe:true,text:d.textContent.slice(0,200)};const g0=(await state()).actor.gold;b.click();await sleep(3000);const d2=$q('.ioLib details[data-room=scriptorium]');if(d2){d2.open=true;d2.scrollIntoView();}return {gold:(await state()).actor.gold,goldBefore:g0,flash:$q('.ioTownDone, .ioTownError')?.textContent};`);
  await sleep(500); await shot('desktop-05-scriptorium');
  await step('archive: records, memoirs and disputed accounts side by side', `const sec=await inside();const d=$q('.ioLib details[data-room=archive]');d.open=true;const q=[...d.querySelectorAll('button')].find(b=>/\\(\\d+ works\\)$/.test(b.textContent));if(q){q.click();for(let i=0;i<30&&!d.querySelector('.ioLibSide + h6, div > .ioLibSide');i++)await sleep(200);}d.scrollIntoView();return {columns:d.querySelectorAll('.ioLibCol').length,dispute:q?.textContent??null,memoirs:d.textContent.includes('No memoir')?0:1};`, v => v.columns >= 3);
  await sleep(700); await shot('desktop-06-archive');

  await viewport(390, 844);
  await send('Page.reload'); await sleep(4000);
  await step('phone: the library interior and panel', `const sec=await inside();return {scene:globalThis.__ioPhaserGame?.scene?.isActive('interior'),rooms:$a('.ioLib details').length,width:innerWidth};`, v => v.rooms === 4 && v.width < 700);
  await run(`$q('.ioTownStage')?.scrollIntoView();`); await sleep(800); await shot('phone-01-interior');
  await run(`$q('.ioLib')?.scrollIntoView();`); await sleep(500); await shot('phone-02-catalogue');
  await run(`const d=$q('.ioLib details[data-room=archive]');d.open=true;const q=[...d.querySelectorAll('button')].find(b=>/\\(\\d+ works\\)$/.test(b.textContent));if(q){q.click();await sleep(2500);}d.scrollIntoView();`); await sleep(700); await shot('phone-03-archive');
} finally {
  const pass = results.filter(r => r.ok).length;
  writeFileSync(join(out, 'report.json'), JSON.stringify({base: 'isolated local server', days: DAYS, pass, total: results.length, results, console: consoleLog}, null, 2));
  console.log(`\n${pass}/${results.length} steps passed. Screenshots and report in ${out}`);
  try { ws.close(); } catch {}
  chrome.kill(); server.kill(); await sleep(300);
  rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  if (serverErr.trim()) console.log('server stderr:', serverErr.slice(-1000));
}
