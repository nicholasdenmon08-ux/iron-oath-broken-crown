#!/usr/bin/env node
// Settlement daily life capture: an isolated server (temporary world, QA clock, no network services), a character
// made through the real join form in headless Chrome, a few simulated weeks, then the player walks into a city and
// a fortress and watches the day go round (the QA server answers ?hour= so each phase can be captured), stepping into
// the smithy, the chapel, a home at night, the tavern in the evening and the barracks. Checks that none of the
// walking, entering, leaving or talking advances the day. Desktop (1280x800) and phone (390x844), plus a report.
//   node scripts/settlement-shots.mjs [--out docs/screenshots/settlements] [--days 21]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'docs/screenshots/settlements'), DAYS = Number(arg('days', 21));
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-settle-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'settle-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'settle-world-secret-0123456789', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
let serverErr = ''; server.stderr.on('data', c => { serverErr = (serverErr + c).slice(-4000); });
for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await sleep(100); }
const advance = async days => (await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days})})).json();

const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-settle-chrome-'));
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
if(!window.__qaFetch){window.__qaFetch=true;const f1=window.fetch;window.fetch=(u,o)=>{if(typeof u==='string'&&window.__qaHour!=null&&(u.startsWith('/settlement?')||u.startsWith('/settlement-interior?')))u+='&hour='+window.__qaHour;return f1(u,o);};}
const sc=()=>globalThis.__ioPhaserGame?.scene;
async function town(label){await page('Daily life');for(let i=0;i<120&&!(sc()?.isActive('town')&&(!label||$q('.ioTownLife')?.textContent.startsWith(label)));i++)await sleep(250);await sleep(2500);return $q('.ioTownLife')?.textContent;}
async function at(hour,label){window.__qaHour=hour;await sleep(4200);await (await import('/settlement-client.js?v=35')).refreshSettlement();return town(label);}
async function interior(){for(let i=0;i<80&&!sc()?.isActive('interior');i++)await sleep(250);await sleep(1800);return sc()?.isActive('interior');}
async function enter(kind){const b=$a('.ioTownList button').find(b=>b.dataset.kind===kind);if(!b)return null;b.click();await sleep(400);const go=$a('.ioTownPanel button').find(x=>x.textContent.startsWith('Go into'));if(!go)return null;go.click();await interior();return {title:$q('.ioTownHead h3')?.textContent,inside:$q('.ioTownPanel .ioTownLife')?.textContent,actions:$a('.ioTownPanel button').map(b=>b.textContent)};}
async function leave(){const b=$a('.ioTownPanel button').find(b=>b.textContent.startsWith('Step back out'));b?.click();for(let i=0;i<60&&!sc()?.isActive('town');i++)await sleep(250);await sleep(1500);}
const stageView=async()=>{$q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-90);await sleep(900);};
const crop=()=>{const s=$q('.ioTownStage')?.getBoundingClientRect(),r=$q('.ioRail')?.getBoundingClientRect();return {stageLeft:Math.round(s?.left??-1),railRight:Math.round(r&&r.width&&getComputedStyle($q('.ioRail')).display!=='none'?r.right:0)};};`;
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
  await step('create a character', `$q('#openWorld')?.click();await sleep(400);$q('#name').value='Street Walker';$q('#dynasty').value='Cobbleford';$q('#homeland').value='region-0';$q('#enter').click();for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();$a('button').filter(b=>b.textContent==='Acknowledge').forEach(b=>b.click());const s=await state();return {name:s.actor.name,region:s.region.name,day:s.day};`, v => v.name === 'Street Walker');
  console.log('advancing', DAYS, 'days so work, friendships and apprenticeships form…');
  for (let d = 0; d < DAYS; d += 7) await advance(Math.min(7, DAYS - d));
  const dest = await step('choose the city and fortress of the home kingdom', `const ex=await api('/exploration');const s=await state();const mine=ex.places.filter(p=>p.region===s.actor.regionId);const pick=t=>mine.filter(p=>p.type===t).sort((a,b)=>a.id.localeCompare(b.id))[0]?.id??null;let city=null,best=-1;for(const c of mine.filter(p=>p.type==='city')){const v=await api('/settlement?place='+c.id);if(v.residents>best){best=v.residents;city=c.id;}}return {city,residents:best,fortress:pick('fortress'),here:ex.location};`, v => v.city);
  const travel = async to => { await run(`await api('/personal-travel',{destination:${JSON.stringify(to)}}).catch(e=>e.message);`); for (let i = 0; i < 30; i++) { const j = await run(`return (await api('/exploration')).journey`); if (!j) break; await advance(1); } await run(`if((await api('/exploration')).encounter)await api('/road-encounter',{choice:'continue'});`).catch(() => {}); };
  await travel(dest.city);
  const day0 = await run(`return (await state()).day`);
  await step('morning in the city: people at their work (the town shows who is about and who is indoors)', `const l=await at(10,'Morning');const v=await api('/settlement?place=${dest.city}');const p=v.people.filter(p=>p.present&&p.schedule);return {life:l,present:p.length,where:p.reduce((m,x)=>(m[x.schedule.at]=(m[x.schedule.at]??0)+1,m),{}),sample:p.slice(0,4).map(x=>x.name+': '+x.schedule.activity),...crop()};`, v => /Morning/.test(v.life) && v.present > 0);
  await run(`await stageView();`); await shot('desktop-01-city-morning');
  await run(`$q('.ioTownList')?.scrollIntoView();`); await sleep(500); await shot('desktop-02-who-is-doing-what');
  await step('into the smithy: the smith at the anvil, repairs and lessons offered', `return await enter('smithy');`, v => v && /Smithy|Armoury/.test(v.title));
  await step('desktop interior is not cropped behind the side rail', `return crop();`, v => v.stageLeft >= v.railRight);
  await run(`await stageView();`); await shot('desktop-03-smithy');
  await run(`await leave();`);
  await step('the chapel at dawn: the priest at the altar', `await at(6,'Dawn');return await enter('chapel');`, v => v && /Chapel/.test(v.title));
  await run(`await stageView();`); await shot('desktop-04-chapel-dawn');
  await run(`await leave();`);
  await step('night: knock at a home where its household sleeps', `await at(1,'Night');const v=await api('/settlement?place=${dest.city}');const p=v.people.find(p=>p.present&&p.schedule?.at==='house'&&p.kind==='npc');if(!p)return null;const b=$a('.ioTownList button').find(b=>b.dataset.id===p.id);b?.click();await sleep(400);const k=$a('.ioTownPanel button').find(b=>b.textContent.startsWith('Knock'));k?.click();await interior();return {who:p.name,activity:p.schedule.activity,title:$q('.ioTownHead h3')?.textContent,inside:$q('.ioTownPanel .ioTownLife')?.textContent};`, v => v && /home|dwelling/i.test(v.title));
  await run(`await stageView();`); await shot('desktop-05-home-at-night');
  await run(`await leave();`);
  await step('evening at the inn: patrons whose day brings them there', `await at(19,'Evening');const v=await api('/settlement?place=${dest.city}');const inn=v.hospitality?.tavern;await api('/personal-travel',{destination:inn.id});await (await import('/settlement-client.js?v=35')).refreshSettlement();await interior();return {inn:inn.name,expected:v.people.filter(p=>p.present&&p.schedule?.at==='tavern').map(p=>p.name),listed:$a('.ioTownList button').map(b=>b.textContent).slice(0,8)};`, v => v && v.inn);
  await run(`await stageView();`); await shot('desktop-06-tavern-evening');
  await step('talk to someone: conversation takes no time', `const d0=(await state()).day;const b=$a('.ioTownList button').find(b=>b.dataset.kind==='patron');if(!b)return {nobody:true,day:d0,before:d0};b.click();await sleep(400);const sp=$a('.ioTownPanel button').find(x=>x.textContent.startsWith('Approach and speak'));sp?.click();await sleep(2500);return {said:$q('.ioTownTalk')?.textContent.slice(0,160),day:(await state()).day,before:d0};`, v => v.day === v.before);
  await run(`await api('/personal-travel',{destination:${JSON.stringify(dest.city)}});`);
  await step('walking, entering, leaving and talking advanced no time', `return {day:(await state()).day,before:${day0}};`, v => v.day === v.before);
  if (dest.fortress) {
    await travel(dest.fortress);
    await step('the fortress barracks by day: soldiers at drill', `await at(10,'Morning');const r=await enter('barracks');return r;`, v => v && /Barracks/.test(v.title));
    await run(`await stageView();`); await shot('desktop-07-barracks');
    await run(`await leave();`);
  }
  await viewport(390, 844);
  await travel(dest.city);
  await send('Page.reload'); await sleep(4000);
  await step('phone: the city at midday', `return {life:await at(12,'Midday'),width:innerWidth};`, v => v.width < 700 && /Midday/.test(v.life));
  await run(`$q('.ioTownStage')?.scrollIntoView();`); await sleep(800); await shot('phone-01-city-midday');
  await step('phone: inside the smithy', `await at(15,'Afternoon');return await enter('smithy');`, v => v && /Smithy|Armoury/.test(v.title));
  await run(`$q('.ioTownStage')?.scrollIntoView();`); await sleep(800); await shot('phone-02-smithy');
  await run(`$q('.ioTownPanel')?.scrollIntoView();`); await sleep(500); await shot('phone-03-smithy-panel');
} finally {
  const pass = results.filter(r => r.ok).length;
  writeFileSync(join(out, 'report.json'), JSON.stringify({base: 'isolated local server', days: DAYS, pass, total: results.length, results, console: consoleLog}, null, 2));
  console.log(`\n${pass}/${results.length} steps passed. Screenshots and report in ${out}`);
  try { ws.close(); } catch {}
  chrome.kill(); server.kill(); await sleep(300);
  rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  if (serverErr.trim()) console.log('server stderr:', serverErr.slice(-1000));
}
