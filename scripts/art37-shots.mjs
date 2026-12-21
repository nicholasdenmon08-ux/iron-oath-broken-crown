#!/usr/bin/env node
// Lane #37 capture (derived from art9d-shots.mjs): ONE isolated local run (temporary world, RUN_CLOCK=no, dev art
// preview switch on, ART_PREVIEW_DIR = Merlin's derivatives folder). Desktop and phone: the Castle Delmont arrival
// panel with the bound pale gate, the same panel with ?artPreview=gate3-dark (UNAPPROVED dark presentation), the
// people list and conversation portrait through ArtFrame, and one fallback kind (an item frame with no approved art,
// injected into the page by this script only). Then a sanitized 1400 px contact sheet (no paths, hosts or tokens).
//   node scripts/art37-shots.mjs [--out docs/screenshots/art-37] [--preview-dir <Merlin Inbox>/derivatives]
// Lane 9d art capture (derived from delmont-shots.mjs). Same isolated local session for any build: arrival at Castle
// Delmont (the town header panel), the people inside the building where the portrait holders are (portraits in the
// list), and a conversation card with the speaker's portrait. Desktop 1440x900 and phone 390x844, plus a JSON report
// of exactly which image each panel/face shows.
// Original header: Castle Delmont vertical slice capture (mailbox task #4): an isolated local server (temporary world, QA clock, no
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
const root = resolve(arg('root', here)), out = resolve(here, arg('out', 'docs/screenshots/art-37')), PREFIX = arg('prefix', 'after'), HOUR = Number(arg('hour', 10));
const CASTLE = 'region-5-p0-c0-f0-fort';
const PREVIEW_DIR = resolve(arg('preview-dir', join(process.env.HOME, 'Movies/Merlin Studios/Inbox/derivatives')));
const shots = [];
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-delmont-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'delmont-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'delmont-world-secret-0123456789ab', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', NODE_ENV: 'development', IRON_OATH_DEV_ART_PREVIEW: '1', ART_PREVIEW_DIR: PREVIEW_DIR}});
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
async function contactSheet() {
  const {readFileSync} = await import('node:fs'), {basename} = await import('node:path');
  const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const get = k => report.steps.find(s => s.k === k)?.v ?? {};
  const desk = shots.filter(f => /desktop-/.test(f)), phone = shots.filter(f => /phone-/.test(f));
  const cell = (f, w) => `<figure style="width:${w}px"><img src="data:image/jpeg;base64,${readFileSync(f).toString('base64')}" style="width:${w}px"><figcaption>${esc(basename(f, '.jpg').replace(PREFIX + '-', ''))}</figcaption></figure>`;
  const hd = v => `${v.kind ?? '-'}/${v.art ?? '-'} ${v.box ? v.box.join('x') : ''} pos ${v.pos ?? '-'} · ${esc(v.caption ?? 'no caption')}`;
  const sum = ['desktop', 'phone'].map(vp => `${vp}: bound ${hd(get(vp + ':header-bound'))} | preview ${hd(get(vp + ':header-preview'))} | fallback ${get(vp + ':fallback').art ?? '?'} (img ${get(vp + ':fallback').img}) · historical none ${get(vp + ':fallback').historicalNone}`);
  const html = `<!doctype html><meta charset=utf-8><body style="margin:0;padding:14px;width:1372px;background:#15120f;color:#efe4cc;font:13px Georgia,serif">
    <h1 style="font-size:19px;margin:0 0 4px">Iron Oath · lane #37 ArtFrame + dark gatehouse PREVIEW · engineering capture (UNAPPROVED preview, dev only; not art acceptance)</h1>
    <p style="margin:0 0 8px;font:12px Menlo,monospace">${esc(report.startedUtc)} UTC · local disposable world, RUN_CLOCK=no, headless Chrome · desktop 1440×900, phone 390×844@2 · pale gate = current binding (rejected for shipping)</p>
    <p style="margin:0 0 10px;font:11px Menlo,monospace;color:#d9c79f">${sum.join('<br>')}</p>
    <style>figure{display:inline-block;margin:0 6px 8px 0;vertical-align:top}figcaption{font:11px Menlo,monospace;color:#cbb994}img{display:block}</style>
    <div>${desk.map(f => cell(f, 449)).join('')}</div><div>${phone.map(f => cell(f, 129)).join('')}</div></body>`;
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 900, deviceScaleFactor: 1, mobile: false}); await send('Page.navigate', {url: 'about:blank'}); await sleep(300);
  const {frameTree} = await send('Page.getFrameTree'); await send('Page.setDocumentContent', {frameId: frameTree.frame.id, html}); await sleep(1500);
  const h = await evaluate('document.body.scrollHeight'); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 82, captureBeyondViewport: true, clip: {x: 0, y: 0, width: 1400, height: h, scale: 1}});
  const f = join(out, 'contact-sheet-art37.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); return {file: basename(f), width: 1400, height: h, shots: shots.length};
}
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const shot = async (name, quality = 82) => { await evaluate(`(async()=>{for(const b of [...document.querySelectorAll('button')].filter(b=>b.textContent==='Acknowledge'))b.click();await new Promise(r=>setTimeout(r,500));})()`).catch(() => {}); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality}); const f = join(out, PREFIX + '-' + name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); shots.push(f); return f; };
const report = {prefix: PREFIX, hour: HOUR, startedUtc: new Date().toISOString(), steps: []};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 400)); return v; };
const HOLDERS = ['delmont', 'mccray', 'npc-5-2', 'npc-5-3', 'npc-5-4', 'npc-5-73'];
const header = () => run(`await sleep(2500);const f=$q('.ioTownHead figure.ioCinematic');const i=f?.querySelector('img');return {title:$q('.ioTownHead h3')?.textContent,figure:!!f,kind:f?.dataset.kind??null,art:f?.dataset.art??null,pos:i?.style.objectPosition??null,img:i?(i.currentSrc||i.src).split('?')[0].split('/').pop():null,complete:i?.complete&&i.naturalWidth>0,caption:f?.querySelector('figcaption')?.textContent??null,box:i?[Math.round(i.getBoundingClientRect().width),Math.round(i.getBoundingClientRect().height)]:null};`);
const faces = () => run(`await sleep(2500);return $a('.ioTownWhoRow,.ioTownPerson,.ioTownConversation').map(r=>({who:(r.querySelector('strong,h4')?.textContent??''),face:r.querySelector('.ioTownWhoPic,.ioTownPortrait')?.dataset.face??null,img:(r.querySelector('img')?.currentSrc??'').split('?')[0].split('/').pop().slice(0,24)||null,loaded:!!r.querySelector('img')?.naturalWidth}));`);
// the building where most portrait holders are right now
const pickBuilding = () => run(`const v=await api('/settlement?place=${CASTLE}');const hs=${JSON.stringify(HOLDERS)};const at={};const who=[];for(const p of v.people)if(hs.includes(p.id)){who.push({id:p.id,name:p.name,present:p.present,at:p.schedule?.at,building:p.schedule?.buildingName,minor:p.talk?.minor??null,trust:p.trust,talk:p.talk??null});if(p.present&&p.schedule?.indoors&&p.schedule?.at)at[p.schedule.at]=(at[p.schedule.at]??0)+1;}const kind=Object.entries(at).sort((a,b)=>b[1]-a[1])[0]?.[0]??'keep';return {kind,who};`);
async function speak() {
  return run(`const hs=${JSON.stringify(HOLDERS)};const rows=$a('.ioTownPanel .ioTownWhoRow');const out=[];
    for(const r of rows){const name=r.querySelector('strong')?.textContent;const b=[...r.querySelectorAll('button')].find(x=>x.textContent.startsWith('Speak with'));out.push({name,enabled:!!b&&!b.disabled});}
    const v=await api('/settlement?place=${CASTLE}');const ids=Object.fromEntries(v.people.map(p=>[p.name,p.id]));
    const order=[...rows].sort((a,b)=>(hs.includes(ids[b.querySelector('strong')?.textContent])?1:0)-(hs.includes(ids[a.querySelector('strong')?.textContent])?1:0));
    for(const r of order){const name=r.querySelector('strong')?.textContent;const b=[...r.querySelectorAll('button')].find(x=>x.textContent.startsWith('Speak with')&&!x.disabled);if(!b)continue;
      b.click();await sleep(900);const s=[...document.querySelectorAll('.ioTownPanel button')].find(x=>x.textContent.startsWith('Speak with')&&!x.disabled);if(!s)continue;s.click();await sleep(3500);
      return {rows:out,spoke:name,id:ids[name],holder:hs.includes(ids[name]),said:($q('.ioTownPanel .ioTownTalk')?.textContent??'').slice(0,300)};}
    const r=order[0];if(r){r.querySelector('.ioTownWhoText')?.click();await sleep(900);}return {rows:out,spoke:null,why:$q('.ioTownPanel .ioTownWhy')?.textContent??null};`);
}
// dismiss the opening-story notice (it overlays the header), then put the element just below the sticky bars
const dismiss = `for(const el of $a('body *'))if(el.children.length===0&&/^Once the six realms were bound/.test(el.textContent??'')){let b=el;for(let i=0;i<4&&b.parentElement&&b.parentElement!==document.body;i++){if(getComputedStyle(b).position==='fixed'||getComputedStyle(b).position==='sticky')break;b=b.parentElement;}if(['fixed','sticky','absolute'].includes(getComputedStyle(b).position))b.style.display='none';}`;
const scrollTo = sel => run(`${dismiss}const t=$q('${sel}');t?.scrollIntoView({block:'start'});window.scrollBy(0,-118);for(const s of $a('*'))if(s.scrollHeight>s.clientHeight+20&&s.contains(t)&&s!==document.documentElement&&s!==document.body&&getComputedStyle(s).overflowY.match(/auto|scroll/)){s.scrollTop=Math.max(0,s.scrollTop-118);}await sleep(900);`);
try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='Castle Visitor';$q('#dynasty').value='Penhallow';$q('#homeland').value='region-5';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();const s=await api('/state');return {region:s.region.name,day:s.day};`));
  for (let d = 0; d < 14; d += 7) await advance(7);
  note('pick', await run(`return await pick();`));
  note('travel', await run(`const btn=[...document.querySelectorAll('.ioTownHead button')].find(b=>b.textContent.startsWith('Travel to'));if(!btn)return {already:true};btn.click();return await sheetGo();`));
  for (let i = 0; i < 16; i++) { const j = await run(`return (await api('/exploration')).journey??null`); if (!j && i >= 1) break; await advance(1); }
  await run(`if((await api('/exploration')).encounter)await api('/road-encounter',{choice:'continue'}).catch(()=>{});`).catch(() => {});
  note('arrived', await run(`const ex=await api('/exploration');return {location:ex.location};`));
  await run(`await page('Overview');await sleep(400);`);
  note('present', await run(`return await pick();`));
  await sleep(2500);
  for (const [vp, w, h, dpr, q] of [['desktop', 1440, 900, 1, 82], ['phone', 390, 844, 2, 78]]) {
    if (vp === 'phone') { await viewport(w, h, dpr); await send('Page.reload'); await sleep(3500); note('phone-pick', await run(`for(let i=0;i<120&&!(window.IronNav||$q('nav button'));i++)await sleep(250);await sleep(1500);return await pick();`)); await sleep(2500); }
    if (vp === 'desktop') { await send('Page.reload'); await sleep(3500); note('desktop-pick', await run(`for(let i=0;i<120&&!(window.IronNav||$q('nav button'));i++)await sleep(250);await sleep(1500);return await pick();`)); await sleep(2500); }
    await scrollTo('.ioTownHead'); note(vp + ':header-bound', await header()); note('shot', await shot(vp + '-1-arrival-bound-pale', q));
    note(vp + ':preview-on', await run(`history.replaceState(null,'','/?artPreview=gate3-dark');await refresh();return location.search;`));
    await scrollTo('.ioTownHead'); note(vp + ':header-preview', await header()); note('shot', await shot(vp + '-2-arrival-preview-dark', q));
    note(vp + ':fallback', await run(`const AF=await import('/art-frame.js?v=1');const host=document.createElement('div');host.id='qaFallback';host.style.cssText='display:flex;gap:10px;align-items:flex-start;padding:8px;margin:6px 0;border:1px dashed #a88a4c;border-radius:8px';
      const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#2a241c"/><path d="M50 12 L56 62 L50 70 L44 62 Z" fill="#b9b2a2"/><rect x="34" y="62" width="32" height="6" fill="#8a6a3a"/><rect x="47" y="68" width="6" height="18" fill="#5a3f22"/></svg>';
      const fig=AF.artFrame(null,{kind:'weapon',alt:'Heirloom sword (no approved art yet)',fallback:svg,size:120});const none=AF.artFrame(null,{kind:'historical'});
      host.append(fig,Object.assign(document.createElement('p'),{textContent:'QA injection: ArtFrame kind item (weapon) with no approved art renders its procedural fallback; kind historical with no fallback renders '+(none===null?'nothing':'SOMETHING'),style:'margin:0;font-size:13px;max-width:28em'}));
      $q('.ioTownHead figure.ioCinematic')?.after(host);await sleep(600);return {kind:fig?.dataset.kind,art:fig?.dataset.art,img:!!fig?.querySelector('img'),historicalNone:none===null};`));
    await scrollTo('.ioTownHead'); note('shot', await shot(vp + '-3-fallback-item', q));
    await run(`$q('#qaFallback')?.remove();history.replaceState(null,'','/');`);
    const b = note(vp + ':building', await pickBuilding());
    note(vp + ':enter', await run(`return await enter(${JSON.stringify(b.kind)});`));
    await scrollTo('.ioTownPanel'); note(vp + ':faces-list', await faces()); note('shot', await shot(vp + '-4-people', q));
    note(vp + ':speak', await speak());
    await scrollTo('.ioTownPanel .ioTownPerson'); note(vp + ':faces-card', await faces()); note('shot', await shot(vp + '-5-conversation', q));
    await run(`if(active('interior'))await leave();`);
  }
  report.contactSheet = await contactSheet();
} catch (e) { note('error', String(e.message ?? e)); }
finally {
  report.endedUtc = new Date().toISOString();
  report.console = log.slice(0, 40);
  writeFileSync(join(out, PREFIX + '-report.json'), JSON.stringify(report, null, 1));
  try { ws.close(); } catch {}
  chrome.kill('SIGKILL'); server.kill('SIGTERM');
  if (serverErr && /Error/.test(serverErr)) console.error(serverErr.slice(-1500));
  await sleep(800); rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  process.exit(0);
}
