#!/usr/bin/env node
// Castle Delmont vertical slice capture (mailbox task #4): an isolated local server (temporary world, QA clock, no
// network services) and headless Chrome. A Westmark character travels to Castle Delmont, then at a working hour:
// the castle from outside, the keep from inside, a conversation with a named person there (a real, persistent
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
const root = resolve(arg('root', here)), out = resolve(here, arg('out', 'docs/screenshots/delmont-4')), PREFIX = arg('prefix', 'after'), HOUR = Number(arg('hour', 10));
const CASTLE = 'region-5-p0-c0-f0-fort';
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-delmont-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'delmont-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'delmont-world-secret-0123456789ab', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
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
const shot = async (name, quality = 82) => { await evaluate(`(async()=>{for(const b of [...document.querySelectorAll('button')].filter(b=>b.textContent==='Acknowledge'))b.click();await new Promise(r=>setTimeout(r,500));})()`).catch(() => {}); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality}); const f = join(out, PREFIX + '-' + name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); return f; };
const report = {build: root === here ? 'worktree' : root, hour: HOUR, steps: []};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 500)); return v; };

try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='Castle Visitor';$q('#dynasty').value='Penhallow';$q('#homeland').value='region-5';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();const s=await api('/state');return {region:s.region.name,day:s.day};`));
  for (let d = 0; d < 14; d += 7) await advance(7); // a fortnight of simulated life: work, contracts, friendships
  note('pick', await run(`return await pick();`));
  note('travel', await run(`const btn=[...document.querySelectorAll('.ioTownHead button')].find(b=>b.textContent.startsWith('Travel to'));if(!btn)return {already:true};btn.click();return await sheetGo();`));
  for (let i = 0; i < 16; i++) { const j = await run(`return (await api('/exploration')).journey??null`); if (!j && i >= 1) break; await advance(1); }
  await run(`if((await api('/exploration')).encounter)await api('/road-encounter',{choice:'continue'}).catch(()=>{});`).catch(() => {});
  note('arrived', await run(`const ex=await api('/exploration');return {location:ex.location};`));
  await run(`await page('Overview');await sleep(400);`);
  note('present', await run(`return await pick();`));
  const census = note('census', await run(`const v=await api('/settlement?place=${CASTLE}');return {present:v.presentCount,residents:v.residents,people:v.people.filter(p=>p.present).map(p=>p.name+' | '+(p.occupation??p.professions.join(','))+' | '+(p.schedule?.buildingName??p.schedule?.at)+' | '+p.schedule?.activity)};`));
  await sleep(3000);
  await run(`await stageView();`); note('shot', await shot('desktop-1-exterior'));
  note('keep', await run(`return await enter('keep');`));
  await run(`await stageView();`); note('shot', await shot('desktop-2-keep')); note('faces:desktop-2-keep', await run(`await sleep(2000);return [...document.querySelectorAll('img.ioTownFace')].map(i=>(i.closest('.ioTownWhoRow,.ioTownPerson')?.innerText??'').split('\\n').filter(Boolean)[0]+' = '+i.currentSrc.split('?')[0].split('/').pop().slice(0,16));`));
  // talk to someone inside (or, if nobody is, to someone present in the castle) and read back what persisted
  // speak with the people in the keep; anyone who declines (the game's trust rule) is recorded, and the next
  // present person is tried, ending with people elsewhere in the castle. Then read back what persisted.
  const tryTalk = async (who, inKeep) => run(`const who=${JSON.stringify(who)};const v0=await api('/settlement?place=${CASTLE}');const p0=v0.people.find(p=>p.id===who);
    if(!${inKeep}){if(active('interior'))await leave();}const b=$a('.ioTownList button').find(b=>b.dataset.id===who);b?.click();await sleep(700);
    const w0=(p0?.name??'').split(' '),short=/^(Ser|Sir|Lord|Lady|Dame)$/.test(w0[0])&&w0[1]?w0[0]+' '+w0[1]:w0[0];
    const sps=$a('.ioTownPanel button').filter(x=>x.textContent==='Speak with '+short),sp=sps.at(-1);
    if(!sp||sp.disabled)return {who:p0?.name,id:who,declined:true,reason:sp?.parentElement?.querySelector('.ioTownWhy')?.textContent??'no speak action'};
    sp.click();await sleep(3000);
    const v1=await api('/settlement?place=${CASTLE}');const p1=v1.people.find(p=>p.id===who);const s=await api('/state');const j=(s.journal??s.actionJournal??[]);
    return {who:p1?.name,id:who,trustBefore:p0?.trust,trustAfter:p1?.trust,met:p1?.acquaintance??null,said:($q('.ioTownTalk')?.textContent??'').slice(0,240),day:s.day,journal:(Array.isArray(j)?j:[]).slice(0,2)};`);
  const keepIds = await run(`return $a('.ioTownList button').filter(b=>b.dataset.kind==='patron').map(b=>b.dataset.id);`);
  const others = await run(`const v=await api('/settlement?place=${CASTLE}');return v.people.filter(p=>p.present&&p.kind==='npc').map(p=>p.id);`);
  let talk = null, declined = [];
  for (const [who, inKeep] of [...(keepIds ?? []).map(x => [x, true]), ...(others ?? []).filter(x => !(keepIds ?? []).includes(x)).map(x => [x, false])]) {
    const r = await tryTalk(who, inKeep);
    if (r?.declined || /wary of you|declines/.test(r?.said ?? '')) { declined.push(r); if (declined.length === 1) { await run(`$q('.ioTownPanel')?.scrollIntoView({block:'center'});await sleep(500);`); note('shot', await shot('desktop-3a-declined')); } continue; }
    talk = r; break;
  }
  note('declined', declined); note('talk', talk);
  // nobody here trusts a newcomer enough to talk yet (the game's rule), so take the valid action a named person
  // offers: ask the castle smith to take you on (mentorship), which persists as a bond and a journal entry
  let act = null;
  if (!talk) {
    await run(`if(active('interior'))await leave();`);
    note('armoury', await run(`return await enter('smithy');`));
    for (const who of (await run(`return $a('.ioTownList button').filter(b=>b.dataset.kind==='patron').map(b=>b.dataset.id);`)) ?? []) {
      const r = await tryTalk(who, true); if (r?.declined || /wary of you|declines/.test(r?.said ?? '')) { declined.push(r); continue; } talk = r; break;
    }
    note('talk-armoury', talk);
  }
  if (!talk) {
    act = note('act', await run(`const b=$a('.ioTownPanel button').find(x=>/^Ask .* to teach you/.test(x.textContent));if(!b)return {none:$q('.ioTownPanel')?.textContent.slice(0,300)};const label=b.textContent;b.click();await sleep(3000);
      const s=await api('/state');const j=(s.journal??s.actionJournal??[]);return {label,panel:($q('.ioTownPanel')?.textContent??'').slice(0,400),day:s.day,journal:(Array.isArray(j)?j:[]).slice(0,2)};`));
    await run(`$q('.ioTownPanel')?.scrollIntoView({block:'center'});await sleep(600);`); note('shot', await shot('desktop-3c-armoury-action'));
  }
  await run(`$q('.ioTownPanel')?.scrollIntoView({block:'center'});await sleep(700);`); note('shot', await shot('desktop-3-interaction'));
  await run(`await stageView();`); note('shot', await shot('desktop-3b-interaction-scene'));
  await run(`if(active('interior'))await leave();`);
  note('stables', await run(`return await enter('stable');`));
  await run(`await stageView();`); note('shot', await shot('desktop-4-stables'));
  await run(`if(active('interior'))await leave();`);
  // navigate away and back: the same castle, the same person, the same remembered conversation
  note('away-and-back', await run(`await page('Overview');await sleep(1500);await page('Daily life');await sceneReady();const v=await api('/settlement?place=${CASTLE}');const p=v.people.find(p=>p.id===${JSON.stringify(talk?.id ?? '')});const st=await api('/state');const jj=(st.journal??st.actionJournal??[]);return {journal:(Array.isArray(jj)?jj:[]).slice(0,2),place:$q('.ioTownHead h3')?.textContent,present:v.viewer.present,who:p?.name,trust:p?.trust,met:p?.acquaintance??null,day:v.day};`));
  await run(`await stageView();`); note('shot', await shot('desktop-5-returned')); note('keep-again', await run(`return await enter('keep');`)); note('faces:desktop-5-returned', await run(`await sleep(2000);return [...document.querySelectorAll('img.ioTownFace')].map(i=>(i.closest('.ioTownWhoRow,.ioTownPerson')?.innerText??'').split('\\n').filter(Boolean)[0]+' = '+i.currentSrc.split('?')[0].split('/').pop().slice(0,16));`));
  // phone
  await viewport(390, 844, 2);
  await send('Page.reload'); await sleep(3500);
  note('phone', await run(`return await pick();`));
  await run(`await stageView(-60);`); note('shot', await shot('phone-1-exterior', 75));
  note('phone-keep', await run(`return await enter('keep');`));
  await run(`await stageView(-60);`); note('shot', await shot('phone-2-keep', 75)); note('faces:phone-2-keep', await run(`await sleep(2000);return [...document.querySelectorAll('img.ioTownFace')].map(i=>(i.closest('.ioTownWhoRow,.ioTownPerson')?.innerText??'').split('\\n').filter(Boolean)[0]+' = '+i.currentSrc.split('?')[0].split('/').pop().slice(0,16));`));
  await run(`const b=$a('.ioTownList button').find(b=>b.dataset.kind==='patron');b?.click();await sleep(700);$q('.ioTownPanel')?.scrollIntoView();await sleep(600);`); note('shot', await shot('phone-3-interaction', 75));
} catch (e) { note('error', String(e.message ?? e)); }
finally {
  report.console = log.slice(0, 40);
  writeFileSync(join(out, PREFIX + '-report.json'), JSON.stringify(report, null, 1));
  try { ws.close(); } catch {}
  chrome.kill(); server.kill(); await sleep(400);
  rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  if (serverErr.trim()) console.log('server stderr:', serverErr.slice(-800));
}
