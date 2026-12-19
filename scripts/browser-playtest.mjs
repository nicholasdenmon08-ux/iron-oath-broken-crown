#!/usr/bin/env node
// Browser playtest for Iron Oath (no dependencies; Node 22+ and a local Chrome/Chromium).
// Starts an isolated server (temporary world file, QA clock enabled, no billing, no network
// services), creates a character through the real UI in headless Chrome, then plays representative
// military, economic, political, family and mission loops by clicking the same controls a player
// uses. Writes report.json, report.md and screenshots to the output directory.
//
//   node scripts/browser-playtest.mjs [--out DIR] [--chrome PATH] [--width 390 --height 844] [--only settlement]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', join(tmpdir(), 'iron-oath-playtest-' + Date.now()));
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync));
const only = arg('only', null)?.split(',');
const width = Number(arg('width', 390)), height = Number(arg('height', 844));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

// ---- isolated game server -------------------------------------------------------------------
const dir = mkdtempSync(join(tmpdir(), 'iron-playtest-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'playtest-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'playtest-world-secret-0123456789', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
let serverErr = ''; server.stderr.on('data', c => { serverErr = (serverErr + c).slice(-4000); });
for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await sleep(100); }
const advance = async days => (await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days})})).json();

// ---- Chrome via DevTools protocol ------------------------------------------------------------
const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-playtest-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', ...(arg('gpu', null) ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], {stdio: 'ignore'});
let target;
for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0, recoveryKey = null; const pending = new Map(), consoleLog = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') { consoleLog.push('dialog: ' + m.params.message.slice(0, 80)); if (/recovery key/i.test(m.params.message) && m.params.defaultPrompt) recoveryKey = m.params.defaultPrompt; /* kept in memory only */ send('Page.handleJavaScriptDialog', {accept: true, promptText: m.params.type === 'prompt' && /name/i.test(m.params.message) ? 'Aldwin' : ''}).catch(() => {}); }
  if (m.method === 'Runtime.exceptionThrown') consoleLog.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) consoleLog.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300));
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 2, mobile: width < 700});
const evaluate = async (expr, ms = Number(arg("eval-timeout", 45000))) => {
  const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
  if (r.timeout) throw Error('page did not respond');
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result.value;
};
const shot = async name => { const r = await send('Page.captureScreenshot', {format: 'png'}); writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64')); return name + '.png'; };
const PRELUDE = `${arg('flush', null) ? 'globalThis.__ioFlushProfile=true;' : ''}const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function page(name){const pick=$q('nav select');for(const o of [...(pick?.options??[])]){if($a('nav button').some(b=>b.textContent===name))break;pick.value=o.value;pick.dispatchEvent(new Event('change'));await sleep(80);}const b=$a('nav button').find(b=>b.textContent===name);if(!b)throw Error('page not reachable: '+name);b.click();await sleep(200);return $a('main > section').find(s=>!s.hidden);}
async function press(sec,text,{exact=false}={}){const btn=[...sec.querySelectorAll('button')].find(b=>exact?b.textContent.trim()===text:b.textContent.includes(text));if(!btn)throw Error('control missing: '+text);$q('#status').textContent='';btn.click();for(let i=0;i<40;i++){await sleep(150);if($q('#status').textContent)break;}await sleep(600);return $q('#status').textContent;}
const state=()=>api('/state');`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`).catch(e => { if (!arg('only', null)) throw e; return null; }); // with --only, helpers for skipped loops may find nothing

// ---- scenario -------------------------------------------------------------------------------
const results = [];
// Human pacing: the server allows 60 API requests per minute per address.
const PACE = Number(arg('pace', 2500));
async function step(loop, name, code, {expect} = {}) {
  if (only && !['onboarding', ...only].includes(loop)) return null; // --only settlement,ui runs just those loops (after creating a character)
  await sleep(PACE);
  const t = Date.now();
  try {
    const value = await run(code);
    const ok = expect ? !!expect(value) : true;
    // Without an assertion, a server message means the control was reachable but the game refused it.
    const outcome = !ok ? 'fail' : (!expect && value?.msg) ? 'refused' : 'pass';
    results.push({loop, step: name, ok, outcome, ms: Date.now() - t, detail: value});
  } catch (e) { results.push({loop, step: name, ok: false, outcome: 'fail', ms: Date.now() - t, detail: e.message}); }
  const r = results.at(-1);
  console.log(r.outcome.toUpperCase().padEnd(8) + loop + ' / ' + name + ' — ' + JSON.stringify(r.detail).slice(0, 200));
}
try {
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  await step('onboarding', 'create a character through the join form', `
    $q('#openWorld')?.click();await sleep(400);$q('#name').value='Playtest Rider';$q('#dynasty').value='Thornvale';$q('#homeland').value='region-1';$q('#enter').click();
    for(let i=0;i<60&&!$q('nav button');i++)await sleep(250);await sleep(1500);const s=await state();return {name:s.actor.name,day:s.day,region:s.region.name,gold:s.actor.gold};`, {expect: v => v.name === 'Playtest Rider'});
  await run(`$a('button').filter(b=>b.textContent==='Acknowledge').forEach(b=>b.click());`);
  await shot('01-overview');
  await step('performance', 'atlas is not downloaded until the Map page is opened', `await sleep(1500);return {maplibre:!!window.maplibregl,atlasHost:!!$q('.ioAtlas')};`, {expect: v => !v.maplibre && !v.atlasHost});
  await step('onboarding', 'guide offers next steps', `return $a('.ioGuide .ioStep').map(b=>b.textContent);`, {expect: v => v.length >= 3});
  await step('world', 'advance the world 2 days (QA clock)', `return 'ok'`);
  results.at(-1).detail = await advance(2);
  await run(`await refresh();`);
  await step('atlas', 'terrain atlas is the default map', `const sec=await page('Map');for(let i=0;i<60&&!$q('.ioRealmLabel');i++)await sleep(250);const day=(await state()).day;return {day,canvas:!!$q('.ioAtlas canvas'),realms:$a('.ioRealmLabel').length,legend:$q('.ioAtlasLegend')?.textContent,classicHidden:$q('.atlasControls')?.offsetParent===null};`, {expect: v => v.canvas && v.realms >= 5 && v.classicHidden && v.legend?.startsWith('Day ' + v.day + ' ')});
  await run(`$q('.ioAtlas').scrollIntoView();window.scrollBy(0,-130);`); await shot('02-atlas');
  // Fixed views for before/after comparisons: continental, regional (a kingdom) and local (one city)
  for (const [name, view] of [['continent', {center: [0, 0], zoom: 2.2}], ['region', {center: 'kingdom', zoom: 4.2}], ['local', {center: 'city', zoom: 7.2}]]) {
    await step('atlas', 'atlas view: ' + name, `const m=globalThis.__ioAtlasMap;if(!m)return {missing:true};const v=${JSON.stringify(view)};const s=(await state());const all=(globalThis.__ioAtlasData?.settlements??[]).filter(q=>q.id.startsWith(s.region.id+'-'));const pt=q=>[((q.mapX??q.x)-150)*.12,(100-(q.mapY??q.y))*.12];
      const city=all.find(q=>q.type==='city');let c=v.center;if(c==='city'&&city)c=pt(city);if(c==='kingdom'&&all.length){const ps=all.map(pt);c=[ps.reduce((a,p)=>a+p[0],0)/ps.length,ps.reduce((a,p)=>a+p[1],0)/ps.length];}if(!Array.isArray(c))c=[0,0];
      m.jumpTo({center:c,zoom:v.zoom});await new Promise(r=>m.once('idle',r));await sleep(1200);return {zoom:m.getZoom(),center:c};`);
    await run(`$q('.ioAtlas').scrollIntoView();window.scrollBy(0,-130);`); await shot('atlas-' + name);
  }
  await step('atlas', 'search a settlement and open its contextual actions', `const s=$q('.ioAtlasSearch');s.value='a';s.dispatchEvent(new Event('input'));await sleep(200);const li=$a('.ioAtlasResults li')[1];if(!li)throw Error('no search results');li.click();for(let i=0;i<30&&!$q('.ioAtlasPopup');i++)await sleep(200);return $q('.ioAtlasPopup')?.innerText;`, {expect: v => !!v});
  await shot('03-atlas-popup');

  // Economy
  // graphics-011: the graphical settlement (Phaser), connected to the live simulation.
  await step('settlement', 'graphical settlement renders with real buildings and people', `const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);for(let i=0;i<30&&!(window.__ioSettlementMetrics?.objects>0);i++)await sleep(250);const m=window.__ioSettlementMetrics??{};const list=[...sec.querySelectorAll('.ioTownList button')].map(b=>b.textContent);sec.querySelector('.ioTownHost').scrollIntoView();window.scrollBy(0,-100);return {canvas:!!sec.querySelector('.ioTownStage canvas'),engine:m.engine,renderer:m.renderer,loadMs:m.loadMs,objects:m.objects,head:sec.querySelector('.ioTownHead')?.textContent.slice(0,160),buildings:list.filter(t=>!t.includes('\u2014')).length,people:list.filter(t=>t.includes('\u2014')).length};`, {expect: v => v.canvas && /phaser/.test(v.engine) && v.buildings >= 2 && v.objects > 20});
  await shot('05-settlement');
  await step('settlement', 'view a settlement in another kingdom from afar (public view, no live people)', `const sec=await page('Daily life');const k=sec.querySelector('select.ioTownKingdom');const mine=(await state()).region.name;window.__prevTown=sec.querySelector('select.ioTownPick').value;k.value=[...k.options].map(o=>o.value).find(v=>v!==mine&&v==='Yamamah')??[...k.options].find(o=>o.value!==mine).value;k.dispatchEvent(new Event('change'));for(let i=0;i<60&&!(document.querySelector('.ioTownStatus')?.textContent||'').includes('afar');i++)await sleep(250);for(let i=0;i<120&&(document.querySelector('.ioTownLoading')||!globalThis.__ioIsoScene?.children.list.some(x=>x.texture&&/^iso-b/.test(x.texture.key)));i++)await sleep(250);await sleep(1500);globalThis.__ioCull?.();const sc=globalThis.__ioIsoScene,im=sc?sc.children.list.filter(o=>o.texture&&/^(iso-b|ov:building|iso-tree|iso-wall)/.test(o.texture.key)):[];return {kingdom:k.value,place:sec.querySelector('select.ioTownPick').selectedOptions[0]?.textContent,status:document.querySelector('.ioTownStatus')?.textContent,sprites:im.length,visible:im.filter(o=>o.visible).length,panel:sec.querySelector('.ioTownPanel').textContent.slice(0,160),livePeople:[...sec.querySelectorAll('.ioTownList button')].filter(b=>/here now|away$/.test(b.textContent)).length,kingdoms:k.options.length};`, {expect: v => /afar/.test(v.status) && v.visible > 20 && v.livePeople === 0 && v.kingdoms === 6});
  await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-160);`); await shot('05b-settlement-remote');
  await run(`const sec=await page('Daily life');const t=window.__prevTown;const k=sec.querySelector('select.ioTownKingdom');const all=[...k.options].map(o=>o.value);k.value=(await state()).region.name;k.dispatchEvent(new Event('change'));await sleep(2500);const p=sec.querySelector('select.ioTownPick');if(t&&[...p.options].some(o=>o.value===t)){p.value=t;p.dispatchEvent(new Event('change'));}await sleep(4500);`);
  await step('settlement', 'travel into the settlement (takes simulated time)', `const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const btn=[...document.querySelectorAll('.ioTownHead button')].find(b=>b.textContent.startsWith('Travel to'));if(!btn)return {already:true};btn.click();await sleep(2500);return {onTheWay:document.querySelector('.ioTownHead').textContent.includes('on the way'),status:$q('#status').textContent};`, {expect: v => v.already || v.onTheWay});
  await advance(2);
  await step('settlement', 'arrive: present, and answer anyone who stops you', `await page('Overview');await sleep(400);const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const had=!!document.querySelector('.ioTownEncounter');const enc=document.querySelector('.ioTownEncounter');if(enc){[...enc.querySelectorAll('button')].find(b=>b.textContent.startsWith('Listen')).click();for(let i=0;i<30&&document.querySelector('.ioTownEncounter');i++)await sleep(200);await sleep(600);}const ex=await api('/exploration');const sv=await api('/settlement?place='+encodeURIComponent(ex.location));return {present:sv.viewer.present,shownAway:/from afar|outside your region/.test(document.querySelector('.ioTownHead').textContent),encounter:had,encounterLeft:!!ex.encounter,location:ex.location};`, {expect: v => v.present && !v.encounterLeft});
  await step('settlement', 'select a resident: unique portrait and public description', `const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const b=[...sec.querySelectorAll('.ioTownList button')].find(b=>b.textContent.includes('\u2014 here now'))??[...sec.querySelectorAll('.ioTownList button')].find(b=>b.textContent.includes('\u2014'));if(!b)return {none:true};b.click();await sleep(600);const p=sec.querySelector('.ioTownPanel');return {name:b.textContent,portrait:!!p.querySelector('svg[role=img]'),text:p.textContent.slice(0,200),actions:[...p.querySelectorAll('button')].map(x=>x.textContent)};`, {expect: v => v.none || (v.portrait && /trust in you/.test(v.text))});
  await shot('06-settlement-person');
  await step('settlement', 'walk into the tavern (a day or two pass, by weather)', `const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const enc=document.querySelector('.ioTownEncounter');if(enc){[...enc.querySelectorAll('button')].find(b=>b.textContent.startsWith('Listen')).click();for(let i=0;i<30&&document.querySelector('.ioTownEncounter');i++)await sleep(200);await sleep(600);}const t=sec.querySelector('.ioTownList button[data-kind=tavern]');if(!t)return {noTavern:true};t.click();await sleep(500);const go=[...sec.querySelectorAll('.ioTownPanel button')].find(b=>b.textContent.startsWith('Go into'));if(!go)return {noEnter:true,panel:sec.querySelector('.ioTownPanel').textContent};go.click();await sleep(2500);return {journey:(await api('/exploration')).journey,status:$q('#status').textContent};`, {expect: v => v.noTavern || !!v.journey});
  await advance(2); // a walk within the region takes ceil(100 / weather travel) days: 1 in fair weather, 2 in rain, storm or snow
  await step('settlement', 'inside the tavern: interior scene, patrons and venue actions', `await page('Overview');await sleep(400);const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const enc=document.querySelector('.ioTownEncounter');if(enc){[...enc.querySelectorAll('button')].find(b=>b.textContent.startsWith('Listen')).click();for(let i=0;i<30&&document.querySelector('.ioTownEncounter');i++)await sleep(200);await sleep(600);}await sleep(800);return {title:document.querySelector('.ioTownHead h3')?.textContent,venue:(await api('/exploration')).venue,patrons:document.querySelectorAll('.ioTownList button[data-kind=patron]').length,actions:[...document.querySelectorAll('.ioTownPanel button')].map(b=>b.textContent)};`, {expect: v => v.venue === 'tavern' && v.actions.some(a => a.startsWith('Buy a meal'))});
  await shot('07-tavern-interior');
  await step('settlement', 'buy a meal inside, then step back out', `await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const g0=(await state()).actor.gold;[...document.querySelectorAll('.ioTownPanel button')].find(b=>b.textContent.startsWith('Buy a meal')).click();await sleep(2200);const g1=(await state()).actor.gold;[...document.querySelectorAll('.ioTownPanel button')].find(b=>b.textContent.startsWith('Step back out'))?.click();await sleep(2200);return {goldBefore:g0,goldAfter:g1,journey:(await api('/exploration')).journey?.destination,deeds:(await state()).actionJournal.slice(0,3).map(e=>e.label+': '+e.detail)};`, {expect: v => v.goldAfter < v.goldBefore && !!v.journey});
  await advance(1);
  await step('settlement', 'equipment interface lists real possessions', `await page('Overview');await sleep(400);await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const btn=document.querySelector('.ioTownGearBtn');btn.click();await sleep(1500);const box=document.querySelector('.ioGear');return {shown:!!box,text:box?.textContent.slice(0,240),items:box?.querySelectorAll('.ioGearItem').length};`, {expect: v => v.shown && /equip/i.test(v.text)});
  await step('settlement', 'renderer performance on this device', `await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);await sleep(4500);return window.__ioSettlementMetrics??{};`, {expect: v => v.fps === null || v.fps >= 20});
  // ---- worldwide settlements: every kingdom x every category, plus ports, through the real picker ----
  const KINGDOMS = ['Ashford', 'Yamamah', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'], CATS = ['city', 'fortress', 'fiefdom', 'village', 'religious'];
  await run(`window.__heap0=performance.memory?.usedJSHeapSize??0;`);
  const TOUR = Number(arg('tour', 99)); let toured = 0; // --tour N: visit only the first N settlements
  for (const [ki, kingdom] of KINGDOMS.entries()) for (const [ci, cat] of [...CATS, ...(ki % 2 ? [] : ['port'])].entries()) {
    if (toured++ >= TOUR) break;
    await step('world', `${kingdom} ${cat}`, `const sec=await page('Daily life');const k=sec.querySelector('select.ioTownKingdom'),c=sec.querySelector('select.ioTownCategory'),p=sec.querySelector('select.ioTownPick');
      if(k.value!=='${kingdom}'){k.value='${kingdom}';k.dispatchEvent(new Event('change'));await sleep(600);}
      const cat='${cat}'==='port'?'village':'${cat}';if(c.value!==cat){c.value=cat;c.dispatchEvent(new Event('change'));await sleep(600);}
      const opts=[...p.options].filter(o=>!/you are here/.test(o.textContent)&&('${cat}'!=='port'||/\(port\)/.test(o.textContent)));const o=opts[(${ki * 7 + ci * 3}) % opts.length];
      window.__prevPick=p.value;const t0=performance.now();p.value=o.value;p.dispatchEvent(new Event('change'));
      const done=()=>(sec.querySelector('.ioTownHead h3')?.textContent||'').startsWith(o.textContent.replace(' (port)',''))&&!sec.querySelector('.ioTownLoading')&&globalThis.__ioIsoScene?.sys.isActive()&&globalThis.__ioIsoScene.children.list.some(x=>x.texture&&/^iso-b/.test(x.texture.key));
      while(!done()&&performance.now()-t0<25000)await sleep(50);const loadMs=Math.round(performance.now()-t0);const why={head:sec.querySelector('.ioTownHead h3')?.textContent,want:o.textContent,card:!!sec.querySelector('.ioTownLoading'),active:globalThis.__ioIsoScene?.sys.isActive(),b:globalThis.__ioIsoScene?.children.list.filter(x=>x.texture&&/^iso-b/.test(x.texture.key)).length,towns:sec.querySelectorAll('.ioTown').length,canv:sec.querySelectorAll('canvas').length,kinds:(()=>{const h={};for(const x of globalThis.__ioIsoScene?.children.list??[]){const k=(x.texture?.key??x.type).split(':')[0];h[k]=(h[k]||0)+1;}return h;})(),tweens:globalThis.__ioIsoScene?.tweens.getTweens?.().length};
      await sleep(2500);globalThis.__ioCull?.();await sleep(300);
      const sc=globalThis.__ioIsoScene,im=sc?sc.children.list.filter(x=>x.texture&&/^(iso-b|ov:building)/.test(x.texture.key)):[],vis=im.filter(x=>x.visible).length;
      return {place:o.textContent,head:sec.querySelector('.ioTownHead h3')?.textContent,status:document.querySelector('.ioTownStatus')?.textContent,buildings:im.length,visible:vis,textures:sc?.textures.getTextureKeys().length,heapMB:Math.round((performance.memory?.usedJSHeapSize??0)/1048576),loadMs,why,trace:globalThis.__ioLoadTrace,prepaintMs:globalThis.__ioSettlementPrepaintMs,paintMs:globalThis.__ioSettlementPaintMs,breakdown:globalThis.__ioPaintBreakdown,ground:globalThis.__ioGroundBreakdown,fps:Math.round(sc?.game.loop.actualFps??0),livePeople:[...sec.querySelectorAll('.ioTownList button')].filter(b=>/here now|away$/.test(b.textContent)).length,harbour:im.some(x=>/harbour/.test(x.texture.key)),errors:(window.__ioErrors||[]).length};`,
      {expect: v => v.visible >= 3 && v.head?.startsWith(v.place.replace(/ \(port\)$/, '')) && (v.status?.includes('afar') ? v.livePeople === 0 : true)});
    await run(`document.querySelector('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-120);`); await shot(`w-${kingdom}-${cat}`);
  }
  await step('world', 'cached transition back to the previous settlement', `const sec=await page('Daily life');const p=sec.querySelector('select.ioTownPick'),back=window.__prevPick,name=[...p.options].find(o=>o.value===back)?.textContent||'';const t0=performance.now();p.value=back;p.dispatchEvent(new Event('change'));
    const done=()=>!sec.querySelector('.ioTownLoading')&&globalThis.__ioIsoScene?.sys.isActive()&&globalThis.__ioIsoScene.children.list.some(x=>x.texture&&/^iso-b/.test(x.texture.key))&&(sec.querySelector('.ioTownHead h3')?.textContent||'').startsWith(name.replace(' (port)',''));
    for(let i=0;i<300&&!done();i++)await sleep(50);return {place:name,cachedMs:Math.round(performance.now()-t0),prepaintMs:globalThis.__ioSettlementPrepaintMs,paintMs:globalThis.__ioSettlementPaintMs};`, {expect: v => v.cachedMs < 15000});
  await step('world', 'rapid switching: six picks in two seconds settle on the last one, one scene, no leak', `const sec=await page('Daily life');const p=sec.querySelector('select.ioTownPick'),opts=[...p.options].filter(o=>!/you are here/.test(o.textContent)).slice(0,6);
    for(const o of opts){p.value=o.value;p.dispatchEvent(new Event('change'));await sleep(330);}const last=opts.at(-1).textContent.replace(' (port)','').replace(/ \u2014.*/,''),t0=performance.now();
    const done=()=>!sec.querySelector('.ioTownLoading')&&globalThis.__ioIsoScene?.sys.isActive()&&(sec.querySelector('.ioTownHead h3')?.textContent||'').startsWith(last);
    while(!done()&&performance.now()-t0<30000)await sleep(100);await sleep(1500);
    return {last,head:sec.querySelector('.ioTownHead h3')?.textContent,towns:sec.querySelectorAll('.ioTown').length,canvases:sec.querySelectorAll('.ioTownStage canvas').length,settleMs:Math.round(performance.now()-t0),heapMB:Math.round((performance.memory?.usedJSHeapSize??0)/1048576)};`, {expect: v => v.head?.startsWith(v.last) && v.towns === 1 && v.canvases === 1});
  await step('world', 'memory stays bounded after 33 settlement transitions', `const sc=globalThis.__ioIsoScene;return {heapMB:Math.round((performance.memory?.usedJSHeapSize??0)/1048576),startMB:Math.round(window.__heap0/1048576),textures:sc?.textures.getTextureKeys().length};`, {expect: v => v.heapMB - v.startMB < 250 && v.textures < 400});
  await step('economy', 'buy food at the regional market', `const sec=await page('Market');const g0=(await state()).actor.gold;sec.querySelector('select').value='food';const n=sec.querySelector('input[type=number]');n.value='10';const msg=await press(sec,'Buy',{exact:true});const s=await state();return {msg,goldBefore:g0,goldAfter:s.actor.gold,food:s.actor.food};`, {expect: v => v.goldAfter < v.goldBefore});
  await step('economy', 'sell food at the regional market', `const sec=await page('Market');const g0=(await state()).actor.gold;sec.querySelector('select').value='food';sec.querySelector('input[type=number]').value='5';const msg=await press(sec,'Sell',{exact:true});const s=await state();return {msg,goldBefore:g0,goldAfter:s.actor.gold};`, {expect: v => v.goldAfter > v.goldBefore});
  await step('economy', 'dispatch a caravan to a neighbouring realm', `const sec=await page('Market');sec.querySelector('input[type=number]').value='10';const msg=await press(sec,'Dispatch caravan');const s=await state();return {msg,routes:s.routes.map(r=>r.good+' '+r.quantity+' '+r.status)};`, {expect: v => v.routes.length > 0});
  await step('economy', 'buy wood into trade stock (production chain)', `const sec=await page('Market');const card=[...sec.querySelectorAll('.ioCard')].find(c=>c.textContent.includes('Workshop'));card.querySelector('select').value='wood';card.querySelector('input[type=number]').value='3';const msg=await press(card,'Buy for stock');return {msg,stock:(await state()).production.stock};`, {expect: v => (v.stock.wood ?? 0) >= 3});
  await step('economy', 'join the merchant profession', `const sec=await page('Professions');const msg=await press(sec,'join merchant');const s=await state();return {msg,merchant:s.actor.professions?.merchant??null};`, {expect: v => v.merchant?.active});

  // Military
  await step('institutions', 'found a guild', `const sec=await page('Guilds & contracts');const name=[...sec.querySelectorAll('input')].find(i=>/name/i.test(i.placeholder??'')||/name/i.test(i.getAttribute('aria-label')??''));if(!name)throw Error('no name field');name.value='Playtest Guild';const type=[...sec.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='guild'));if(type)type.value='guild';const msg=await press(sec,'Found',{exact:true});const s=await state();return {msg,guild:s.institutions.find(i=>i.name==='Playtest Guild')?.leader===s.actor.id};`, {expect: v => v.guild});
  await step('institutions', 'call a leadership election and vote (journey controls)', `let sec=await page('Guilds & contracts');let card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.querySelector('h3')?.textContent==='Playtest Guild');const a=await press(card,'Call a leadership election');sec=await page('Guilds & contracts');card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.querySelector('h3')?.textContent==='Playtest Guild');const b=await press(card,'Vote in the');const g=(await state()).institutions.find(i=>i.name==='Playtest Guild');return {a,b,votes:Object.keys(g.politics?.election?.votes??{}).length};`, {expect: v => v.votes === 1});
  // graphics-011: the graphical settlement, connected to the live simulation.
  await step('military', 'recruit a levy', `const sec=await page('Military');const msg=await press(sec,'Recruit levy');return {msg,soldiers:(await state()).actor.soldiers};`, {expect: v => v.soldiers > 0});
  await step('military', 'march the army to a neighbouring realm', `const sec=await page('Military');const msg=await press(sec,'March to');const s=await state();return {msg,travel:s.travel};`, {expect: v => !!v.travel});
  await step('military', 'own marching army appears on the live atlas', `const live=await api('/atlas/live');return live.items.filter(i=>i.kind==='army'&&i.own).map(i=>({marching:i.marching,destination:i.destination,soldiers:i.soldiers}));`, {expect: v => v.length === 1 && v[0].marching});
  await step('military', 'march shows destination, departure, arrival day and real-time estimate', `const sec=await page('Military');const t=[...sec.querySelectorAll('p')].map(p=>p.textContent).find(x=>/^Marching from/.test(x));return {text:t};`, {expect: v => v.text && /arrives on day \d+/.test(v.text) && /left on day/.test(v.text)});
  await step('military', 'cancel the march: the army stays where it was, troops intact', `const s0=await state();const sec=await page('Military');const msg=await press(sec,'Cancel march');const s=await state();return {msg,travel:s.travel,region:s.actor.regionId,before:s0.actor.regionId,soldiers:s.actor.soldiers,soldiersBefore:s0.actor.soldiers};`, {expect: v => !v.travel && v.region === v.before && v.soldiers === v.soldiersBefore});
  await step('military', 'explore independently: the army encamps and the commander may travel locally', `const sec=await page('Military');const msg=await press(sec,'Explore independently');const s=await state();const ex=await api('/exploration');const dest=(ex.places||[]).find(p=>p.type==='village'&&p.id!==ex.location);let travel=null;if(dest){const r=await fetch('/personal-travel',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('token')},body:JSON.stringify({destination:dest.id})});travel=r.status;}return {msg,camp:s.army?.camp?.placeName,soldiers:s.actor.soldiers,travel};`, {expect: v => v.camp && v.soldiers > 0 && v.travel === 200});
  await step('military', 'while the commander is away the army holds camp and cannot be marched off', `await refresh();const s=await state();const sec=await page('Military');const labels=[...sec.querySelectorAll('button')].map(b=>b.textContent);return {away:s.army?.camp?.commanderAway,camp:s.army?.camp?.placeName,soldiers:s.actor.soldiers,marchHidden:!labels.some(l=>l.startsWith('March to')),rejoinWhenArrived:s.army?.canRejoin===false&&!!s.exploration?.journey||s.army?.canRejoin};`, {expect: v => v.away && v.camp && v.soldiers > 0 && v.marchHidden});
  await step('military', 'battle controls explain availability', `const sec=await page('Military');const card=[...sec.querySelectorAll('.ioCard')].find(c=>c.textContent.includes('Battle'));return card?.innerText;`, {expect: v => !!v});

  // Missions
  await step('missions', 'accept a royal dispatch', `const sec=await page('Missions');const before=(await state()).missions.filter(m=>m.status==='available').length;const pick=sec.querySelector('article select');const free=pick&&[...pick.options].find(o=>!/assault|defen/i.test(o.value+o.textContent));if(free){pick.value=free.value;pick.dispatchEvent(new Event('change',{bubbles:true}));}const approach=pick?.value;const msg=await press(sec,'Accept',{exact:true});const s=await state();return {msg,approach,available:before,mine:s.missions.filter(m=>m.assignment?.actorId===s.actor.id).map(m=>m.title+' — '+m.status)};`, {expect: v => v.mine.length > 0});

  // Politics
  await step('politics', 'offer allegiance to a lord', `const sec=await page('Fealty');const msg=await press(sec,'Offer allegiance');return {msg};`, {expect: v => !/error|invalid|unavailable/i.test(v.msg ?? '')});
  await step('politics', 'claims page explains eligibility instead of offering refused claims', `const sec=await page('Succession and councils');const card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.textContent.includes('Your claims'));return {note:card?.textContent??null,options:(await state()).options.claims};`, {expect: v => /no bloodline claim/.test(v.note ?? '') && v.options.length === 0});
  await step('politics', 'appoint a court officer (person picker)', `const sec=await page('Court');const pick=[...sec.querySelectorAll('select')].find(x=>/character/i.test(x.getAttribute('aria-label')??''));if(!pick)throw Error('no person picker');pick.value=pick.options[1].value;pick.dispatchEvent(new Event('change'));const msg=await press(sec,'Appoint officer');return {msg,offices:(await state()).court?.offices?.length};`);

  // Family
  await step('family', 'allow courtship; eligible partners appear with their trust', `let sec=await page('Dynastic marriage');const allow=await press(sec,'Allow courtship');sec=await page('Dynastic marriage');const card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.textContent.includes('Marriage and regency'));const pick=card?.querySelector('select');return {allow,partners:pick?[...pick.options].slice(0,3).map(o=>o.textContent):[]};`, {expect: v => v.partners.length > 0 && /trust 0\/60/.test(v.partners[0])});
  // ---- account: persistent menu, character switching, sign out and returning with the recovery key ----
  await step('account', 'account menu is always visible with characters and sign out', `const m=$q('#accountMenu');return {visible:!!m&&!m.hidden&&m.getBoundingClientRect().height>0,name:$q('#accountMenu summary')?.textContent,signOut:!!$q('#accountMenu .ioSignOut'),fixed:getComputedStyle(m).position};`, {expect: v => v.visible && v.signOut && v.fixed === 'fixed'});
  await step('account', 'switch character from the account menu', `const s0=await state();if(s0.actor.age<18)return {skipped:'minor characters cannot create heirs',ok:true};const tok=sessionStorage.getItem('token');const r=await fetch('/character/create',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok},body:JSON.stringify({name:'Brannoc',parentId:s0.actor.id})});if(!r.ok)return {createRefused:(await r.json()).error,ok:true};
    await (window.refresh?.()??0);await sleep(800);const d=$q('#accountMenu details');d.open=true;const b=[...d.querySelectorAll('button')].find(x=>/Brannoc/.test(x.textContent));if(!b)return {menu:[...d.querySelectorAll('button')].map(x=>x.textContent)};b.click();for(let i=0;i<40&&(await state()).actor.id===s0.actor.id;i++)await sleep(200);const s1=await state();
    const back=[...$q('#accountMenu details').querySelectorAll('button')].find(x=>x.textContent.includes(s0.actor.name));$q('#accountMenu details').open=true;back?.click();for(let i=0;i<40&&(await state()).actor.id!==s0.actor.id;i++)await sleep(200);return {from:s0.actor.name,to:s1.actor.name,switched:s1.actor.id!==s0.actor.id,back:(await state()).actor.id===s0.actor.id,ok:true};`, {expect: v => v.ok && (v.skipped || v.createRefused || (v.switched && v.back))});
  if (recoveryKey) {
    const oldTok = await run(`const t=sessionStorage.getItem('token');$q('#accountMenu details').open=true;setTimeout(()=>$q('#accountMenu .ioSignOut').click(),50);return t;`);
    await sleep(4000);
    await step('account', 'sign out returns to the sign-in screen and ends the session', `return {join:!$q('#join')?.hidden,menuHidden:!!$q('#accountMenu')?.hidden,token:sessionStorage.getItem('token'),oldRejected:(await fetch('/state',{headers:{Authorization:'Bearer '+${JSON.stringify('__TOK__')}.replace('__TOK__',window.__t||'')}})).status};`.replace('window.__t', JSON.stringify(oldTok)), {expect: v => v.join && v.menuHidden && !v.token && v.oldRejected === 401});
    await step('account', 'existing account signs back in with the recovery key', `$q('#recovery').value=${JSON.stringify(recoveryKey)};$q('#recover').click();for(let i=0;i<50&&!sessionStorage.getItem('token');i++)await sleep(200);await sleep(1500);return {signedIn:!!sessionStorage.getItem('token'),menu:$q('#accountMenu summary')?.textContent,join:!$q('#join')?.hidden};`, {expect: v => v.signedIn && v.menu && !v.join});
  }
  await step('family', 'create a descendant', `const sec=await page('Family');const before=(await state()).characters.length;const msg=await press(sec,'Create descendant');return {msg,before,after:(await state()).characters.length};`);

  // Time passes: consequences become visible.
  await step('world', 'advance the world 3 days (QA clock)', `return 'ok'`);
  results.at(-1).detail = await advance(3);
  await run(`await refresh();`);
  await step('consequences', 'army arrived and caravan resolved', `const s=await state();return {day:s.day,region:s.region.name,travel:s.travel,routes:s.routes.map(r=>r.status),gold:s.actor.gold};`, {expect: v => !v.travel || (v.travel.weatherDelay > 0 && v.travel.due > v.day)}); // a weather delay is a real consequence, reported
  await step('consequences', 'mission progressed', `const s=await state();return s.missions.filter(m=>m.assignment?.actorId===s.actor.id).map(m=>m.title+' — '+m.status);`);
  await step('consequences', 'consequences feed shows what changed', `return $q('.ioConsequences')?.innerText??null;`, {expect: v => !!v && /day/i.test(v)});
  await step('consequences', 'your deeds are journaled on the server and shown', `const sec=await page('Chronicle');const card=sec.querySelector('.ioJournal');return {shown:card?[...card.querySelectorAll('p')].slice(0,4).map(p=>p.textContent):[],server:(await state()).actionJournal.length};`, {expect: v => v.server >= 8 && v.shown.length > 0});
  await step('consequences', 'chronicle records events', `const s=await state();return s.chronicle.events.slice(-6).map(e=>'Day '+e.day+': '+e.event);`, {expect: v => v.length > 0});
  // Breadth: other systems a new adult can reach. A fresh day restores activity turns.
  await step('economy', 'buy a home from a real local place (no internal ids)', `const sec=await page('Campaigns');const card=[...sec.querySelectorAll('.ioCard')].find(c=>c.textContent.includes('Buy property'));const [place,kind]=card.querySelectorAll('select');place.dispatchEvent(new Event('focus'));for(let i=0;i<40&&place.options.length<2;i++)await sleep(150);place.value=place.options[1].value;kind.value='home';const msg=await press(card,'Buy selected property');return {msg,choices:place.options.length-1,properties:(await state()).properties.map(p=>p.kind+' at '+p.place)};`, {expect: v => v.properties.length > 0});
  await step('family', 'host a banquet honouring a partner (guest picker)', `const sec=await page('Dynastic marriage');const card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.textContent.includes('Win their trust'));const [kind,guests]=card.querySelectorAll('select');kind.value='banquet';guests.options[0].selected=true;const partner=guests.options[0].value;const g0=(await state()).actor.gold;const msg=await press(card,'Host a gathering');const s=await state();window.__partner=partner;return {msg,goldBefore:g0,goldAfter:s.actor.gold,events:s.hospitality.filter(e=>e.host===s.actor.id).map(e=>e.kind+' '+e.status+' honoured='+(e.honored===partner))};`, {expect: v => v.goldAfter < v.goldBefore && v.events.some(e => e.startsWith('banquet pending honoured=true'))});
  await step('family', 'propose marriage to an eligible partner', `const sec=await page('Dynastic marriage');const card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.textContent.includes('Marriage and regency'));const pick=card.querySelector('select');pick.value=window.__partner;const msg=await press(card,'Propose marriage');return {msg,offers:(await state()).dynastic.map(o=>o.status)};`, {expect: v => v.offers.includes('pending')});
  await step('world', 'advance the world 3 days (QA clock)', `return 'ok'`);
  results.at(-1).detail = await advance(3);
  await step('consequences', 'banquet held; the honoured partner trusts you more', `const s=await state();const e=s.hospitality.find(e=>e.host===s.actor.id&&e.honored);const p=s.localContacts.find(x=>x.id===e?.honored);return {held:s.hospitality.filter(e=>e.host===s.actor.id).map(e=>e.status),honored:e?.honored??null,attended:e?.guests?.[e?.honored]??null,stillLocal:!!p,trust:p?.trust??null,offer:s.dynastic.map(o=>o.status)};`, {expect: v => v.held.includes('held') && (v.attended === 'attended' ? v.trust >= 8 || !v.stillLocal : true)});
  await run(`await refresh();`);
  await step('breadth', 'train a skill', `const sec=await page('Training');const g0=(await state()).actor.gold;const msg=await press(sec,'leadership');return {msg,goldBefore:g0,goldAfter:(await state()).actor.gold};`, {expect: v => v.goldAfter < v.goldBefore || !!v.msg});
  await step('breadth', 'choose a faith', `const sec=await page('Beliefs');const msg=await press(sec,'catholic',{exact:true});return {msg,faith:(await state()).actor.faith};`, {expect: v => v.faith === 'catholic' || !!v.msg});
  await step('breadth', 'hospitality page shows when you may host again', `const sec=await page('Feasts and hospitality');const card=[...sec.querySelectorAll('.ioJourney')].find(c=>c.textContent.includes('Host a gathering'));return card?.textContent??null;`, {expect: v => /host again on day/.test(v ?? '')});
  await step('breadth', 'adopt a companion animal', `const sec=await page('Household companions and letters');const msg=await press(sec,'Adopt dog');return {msg,companions:JSON.stringify((await state()).companions).match(/"dog"/g)?.length??0};`);
  await step('breadth', 'patronize the Grand Library', `const sec=await page('Guilds & contracts');const msg=await press(sec,'Patronize');return {msg};`);
  await step('breadth', 'join artisan and craft an item', `let sec=await page('Professions');const join=await press(sec,'join artisan');sec=await page('Market');const card=[...sec.querySelectorAll('.ioCard')].find(c=>c.textContent.includes('Crafting'));const msg=card?await press(card,'Craft item'):'no crafting card';return {join,msg,items:Object.keys((await state()).actor.items??{}).length};`);
  await step('ui', 'no raw JSON or "undefined" visible on any page', `const bad=[];const pick=$q('nav select');for(const o of [...pick.options]){pick.value=o.value;pick.dispatchEvent(new Event('change'));await sleep(80);for(const b of $a('nav button').filter(b=>!['Character','Lordship'].includes(b.textContent))){b.click();await sleep(60);const sec=$a('main > section').find(s=>!s.hidden);const t=sec?.innerText??'';if(/\\bundefined\\b|^\\s*[{[]/m.test(t))bad.push(b.textContent);}$q('nav select').value=o.value;}return bad;`, {expect: v => v.length === 0});
  await run(`await page('Overview');`); await shot('04-after-days');
} finally {
  const pass = results.filter(r => r.outcome === 'pass').length, refused = results.filter(r => r.outcome === 'refused').length;
  writeFileSync(join(out, 'report.json'), JSON.stringify({base: 'isolated local server', viewport: [width, height], pass, refused, total: results.length, results, console: consoleLog}, null, 2));
  writeFileSync(join(out, 'report.md'), '# Browser playtest\n\n' + `${pass}/${results.length} steps passed; ${refused} reachable but refused by game rules (viewport ${width}x${height}).\n\n| Loop | Step | Result | Detail |\n|---|---|---|---|\n` +
    results.map(r => `| ${r.loop} | ${r.step} | ${r.outcome === 'fail' ? '**fail**' : r.outcome} | ${JSON.stringify(r.detail).replaceAll('|', '/').slice(0, 220)} |`).join('\n') + '\n\nConsole:\n' + consoleLog.map(l => '- ' + l).join('\n') + '\n');
  console.log(`\n${pass}/${results.length} passed, ${refused} refused by game rules. Report: ${join(out, 'report.md')}`);
  try { ws.close(); } catch {}
  chrome.kill(); server.kill();
  await sleep(300);
  rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  if (serverErr.trim()) console.log('server stderr:', serverErr.slice(-1000));
}
