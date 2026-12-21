#!/usr/bin/env node
// Lane #11 evidence: ONE isolated siege session played through the real client and the authoritative server
// routes, on desktop and then phone (touch), in the same battle: select a formation, march the ram, ram the gate
// (gate health falls), a second order (ladders), the actual outcome, the return to the strategic view.
// Isolated: temporary world file, RUN_CLOCK=no, fixed WORLD_SECRET (so the battle is deterministic), no billing,
// no network beyond 127.0.0.1. Images are written OUTSIDE the repository (never committed).
//   HEAVY_LABEL="lane11: siege capture" zsh scripts/heavy.sh node scripts/siege-slice-shots.mjs --out DIR
//   ... --baseline   (frame-time baseline only: deploy screen and one turn; works on the pre-slice client too)
import {warLedger} from '../warplus.js';
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = arg('root', new URL('..', import.meta.url).pathname), baseline = process.argv.includes('--baseline');
const out = arg('out', join(tmpdir(), 'lane11-shots')); mkdirSync(out, {recursive: true});
const chromePath = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!chromePath) { console.error('No Chrome found'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
const dir = mkdtempSync(join(tmpdir(), 'lane11-world-')), file = join(dir, 'world.json');
let server, base, chrome, ws;
async function startServer() {
  const port = await freePort(); base = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
    env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'lane11-siege-secret-0123456789abcd', OPERATOR_SECRET: 'lane11-operator-0123456789abcdef0123', WORLD_FILE: file, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) return; } catch {} await sleep(100); }
  throw Error('server did not start');
}
const stopServer = async () => { if (!server || server.exitCode !== null) return; const e = once(server, 'exit'); server.kill(); await e; };
const report = {lane: 11, baseline, startedUtc: new Date().toISOString(), node: process.version, root, steps: [], exchanges: [], frames: {}, console: []};
const note = (k, v) => { report.steps.push({utc: new Date().toISOString(), k, v}); console.log(k, JSON.stringify(v ?? null).slice(0, 300)); };
try {
  await startServer();
  const joined = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Aldric Penhallow', homeland: 'region-1'})})).json();
  const token = joined.token; if (!token) throw Error('join failed');
  await stopServer();
  // The fixture, in the temporary world only: our host besieges the enemy kingdom's fortress (engineers bring a
  // ram and ladders); the enemy lord's garrison holds the walls. Same staging as scripts/battle-shots-r2.mjs.
  const w = JSON.parse(readFileSync(file, 'utf8'));
  const id = Object.values(w.accounts).map(x => x.actorId).find(x => x && w.actors[x]?.name === 'Aldric Penhallow'), a = w.actors[id];
  a.age = Math.max(a.age ?? 0, 32); a.leadership = 70; a.food = 60;
  const foe = Object.values(w.actors).filter(x => x.kind === 'npc' && /^npc-\d+-\d+$/.test(x.id) && x.alive && x.realm !== a.realm && x.age >= 18).sort((x, y) => x.id.localeCompare(y.id))[0];
  const home = Object.values(w.regions).find(r => r.realm === a.realm), enemy = Object.values(w.regions).find(r => r.realm === foe.realm);
  (w.treaties ??= {})[[home.id, enemy.id].sort().join(':')] = 'war';
  a.regionId = enemy.id; a.army = {sword: 50, archer: 30, engineer: 16, spear: 34, heavyCavalry: 10}; a.soldiers = 140; foe.regionId = enemy.id; foe.soldiers = 0; foe.army = {};
  const fort = Object.values(w.geography.places).filter(p => p.region === enemy.id && p.type === 'fortress').sort((x, y) => x.id.localeCompare(y.id))[0];
  warLedger(w).garrisons[fort.id] = {owner: foe.id, units: {spear: 24, archer: 18, levy: 14}};
  (w.exploration ??= {}).locations ??= {}; w.exploration.locations[id] = fort.id;
  enemy.fortification = 50; (w.sieges ??= {})[enemy.id] = {id, progress: 22, tactic: 'standard'};
  writeFileSync(file, JSON.stringify(w));
  report.fixture = {actor: id, region: enemy.id, regionName: enemy.name, ownerBefore: enemy.owner, fortress: fort.name, army: a.army, garrison: {spear: 24, archer: 18, levy: 14}, siegeProgress: 22, fortification: 50};
  await startServer();

  const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'lane11-chrome-'));
  chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], {stdio: 'ignore'});
  let target; for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  report.browser = target.webSocketDebuggerUrl ? 'headless Chrome (swiftshader WebGL)' : null;
  let seq = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++seq; pending.set(i, {r, j}); ws.send(JSON.stringify({id: i, method, params})); });
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') report.console.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) report.console.push(m.params.type + ': ' + m.params.args.map(x => x.value ?? x.description).join(' ').slice(0, 300)); };
  await send('Runtime.enable'); await send('Page.enable');
  report.browserVersion = (await send('Browser.getVersion').catch(() => ({}))).product ?? null;
  const viewport = async (width, height, dpr, touch) => { await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: dpr, mobile: !!touch}); await send('Emulation.setTouchEmulationEnabled', {enabled: !!touch, maxTouchPoints: touch ? 5 : 1}); };
  const evaluate = async (expr, ms = 90000) => { const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
    if (r.timeout) throw Error('page did not respond'); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
  // Every call to the authoritative routes is recorded (request and response), in the page, as sent.
  const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!window.__lane11){window.__lane11=[];const f=window.fetch;window.fetch=async(u,o={})=>{const r=await f(u,o);try{const url=String(u);if(/\\/tactical/.test(url)){const t=await r.clone().text();window.__lane11.push({utc:new Date().toISOString(),method:o.method??'GET',url:url.replace(location.origin,''),request:o.body?JSON.parse(o.body):null,status:r.status,response:t.slice(0,1200)});}}catch{}return r;};}
const btn=t=>$a('button').find(b=>b.textContent.trim().startsWith(t)&&!b.disabled);
const click=t=>{const b=btn(t);if(!b)throw Error('no button '+t);b.click();return true;};
async function until(f,n=80){for(let i=0;i<n;i++){const v=f();if(v)return v;await sleep(250);}throw Error('timed out: '+f);}
async function openBattle(){if($q('#openWorld')&&$q('#openWorld').offsetParent){$q('#openWorld').click();await sleep(800);}for(const b of $a('button').filter(b=>/^(Acknowledge|I have saved it)/.test(b.textContent)))b.click();await sleep(300);
 if(window.IronNav)window.IronNav.go('Military');else $a('nav button').find(b=>b.textContent==='Military')?.click();await sleep(800);
 await until(()=>$a('button').find(b=>b.textContent==='Field battle…'));click('Field battle…');
 await until(()=>$q('.tbRoot')||$a('.ioKitSheet .ioBtn.primary').find(b=>b.textContent==='Storm the walls'));
 if(!$q('.tbRoot')){$a('.ioKitSheet .ioBtn.primary').find(b=>b.textContent==='Storm the walls').click();(await until(()=>$a('.ioKitSheet .ioBtn').find(b=>b.textContent==='Storm'))).click();}
 await until(()=>globalThis.__ioBattleScene?.sys?.isActive());await sleep(1800);return globalThis.__ioBattle.view.status;}
const B=()=>globalThis.__ioBattle,V=()=>B().view,mine=()=>V().units.filter(u=>u.side===V().side&&!u.offField&&!u.withdrawn&&u.count>0);
const ram=()=>mine().filter(u=>u.type==='engineer').sort((a,b)=>b.count-a.count)[0];
// The climbers: the first foot formation (swordsmen, else spearmen) that can move this turn; kept once chosen.
const swords=()=>{const foot=mine().filter(u=>['infantry','spearmen','guard'].includes(u.type)&&!u.routed);const kept=foot.find(u=>u.id===sessionStorage.__climber);if(kept&&(kept.reach?.length||wallReach(kept).length))return kept;const pick=foot.sort((a,b)=>(a.type==='infantry'?0:1)-(b.type==='infantry'?0:1)).find(u=>u.reach?.length);if(pick)sessionStorage.__climber=pick.id;return pick??kept;};
// Only a step that brings the formation closer (the acceptance batch of 4bbeee8 showed tired swordsmen shuttling
// between two cells: fatigue >= 70 leaves foot a budget of 1, and rough ground costs 2).
function stepTo(u,goal,taken=[]){const d=c=>Math.abs(c[0]-goal[0])+Math.abs(c[1]-goal[1]);const free=(u.reach??[]).filter(([x,y])=>!taken.some(t=>t[0]===x&&t[1]===y));const best=free.sort((p,q)=>d(p)-d(q)||p[1]-q[1])[0]??null;return best&&d(best)<d([u.x,u.y])?best:null;}
// Where the climbers make for: open plain ground at the foot of a plain stretch of wall, nearest to them. Tired
// climbers rest first (fatigue >= 62 would leave them a move budget of 1, which rough ground cannot be entered with).
function climbGoal(s){const g=V().siege.gate,W=V().width,t=(x,y)=>V().terrain[y*W+x],taken=(x,y)=>V().units.some(u=>!u.offField&&!u.withdrawn&&u.count>0&&u.x===x&&u.y===y&&u.id!==s.id);
 const c=[5,4,7,3,8].map(y=>[g.x-1,y]).filter(([x,y])=>t(g.x,y)==='wall'&&t(x,y)==='plain'&&!taken(x,y)).sort((p,q)=>(Math.abs(p[0]-s.x)+Math.abs(p[1]-s.y))-(Math.abs(q[0]-s.x)+Math.abs(q[1]-s.y)));return c[0]??[g.x-1,g.y-2];}
function climbOrder(s,taken=[]){if(!s||wallReach(s).length)return null;if((s.fatigue??0)>=62)return 'rest';return stepTo(s,climbGoal(s),taken)??'rest';}
const wallReach=u=>(u?.reach??[]).filter(([x,y])=>['wall','tower'].includes(V().terrain[y*V().width+x]));
async function endTurn(){const t=V().turn;click('End turn');await until(()=>!B()||V().turn>t||V().status!=='active',160);await sleep(1600);return {turn:V().turn,status:V().status,gate:V().siege?.gate?.hp,note:B().note,live:B().live};}`;
  const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
  const shot = async (name, q = 82) => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: q}); const f = join(out, name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); note('shot', {file: f}); return f; };
  // Real input: a mouse click (desktop) or a touch tap (phone) at a page point.
  const mouse = async ([x, y]) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1}); await sleep(250); };
  const touch = async ([x, y]) => { await send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y, id: 1}]}); await sleep(60); await send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await sleep(350); };
  const cellPoint = (x, y) => run(`return B().cellToScreen(${x},${y});`);
  const elPoint = sel => run(`const e=${sel};if(!e)return null;e.scrollIntoView({block:'center'});await sleep(150);const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];`);
  // Frame time: requestAnimationFrame intervals over a fixed window (same page, same moment, before/after builds).
  const frames = async (label, ms = 4000) => { const r = await run(`const t=[];let last=performance.now();const end=last+${ms};await new Promise(res=>{const f=now=>{t.push(now-last);last=now;if(now<end)requestAnimationFrame(f);else res();};requestAnimationFrame(f);});t.shift();t.sort((a,b)=>a-b);const q=p=>Math.round(t[Math.min(t.length-1,Math.floor(p*t.length))]*10)/10;
    return {frames:t.length,meanMs:Math.round(t.reduce((a,b)=>a+b,0)/t.length*10)/10,p50:q(.5),p95:q(.95),p99:q(.99),objects:globalThis.__ioBattleScene?.children?.list?.length??null};`); report.frames[label] = r; note('frames', {label, ...r}); return r; };

  await viewport(1440, 900, 1, false);
  await send('Page.navigate', {url: base + '/'}); await sleep(1500);
  await evaluate(`sessionStorage.setItem('token',${JSON.stringify(token)})`); await send('Page.reload'); await sleep(4000);
  note('open', await run(`return await openBattle();`));
  await frames('desktop-deploy');
  if (baseline) {
    await run(`click('Begin the battle');await until(()=>V().status==='active');await sleep(1500);`);
    await run(`await endTurn();`); await frames('desktop-turn2'); await shot('baseline-turn2-desktop');
  } else {
    await shot('01-desktop-deploy');
    await run(`click('Begin the battle');await until(()=>V().status==='active');await sleep(1500);`);
    // 1. Select a formation: the engineers (the ram) by a real mouse click on the field.
    const r0 = await run(`const r=ram();return [r.x,r.y,r.id];`);
    await mouse(await cellPoint(r0[0], r0[1]));
    note('select', await run(`await sleep(400);return {selected:$q('.tbRow.tbOn')?.getAttribute('aria-label'),panel:$q('.tbUnit b')?.textContent};`));
    await shot('02-desktop-select-ram');
    // March: each turn the ram (mouse: Move, then the lit cell nearest the gate) and the swordsmen beside it.
    for (let i = 0; i < 12; i++) {
      const st = await run(`return {assault:!!ram()?.assault,turn:V().turn,status:V().status};`); if (st.assault || st.status !== 'active') break;
      const plan = await run(`const r=ram(),g=V().siege.gate,s=swords();const a=stepTo(r,[g.x-1,g.y]);const b=climbOrder(s,[a]);return {r:r.id,a,s:s?.id,b};`);
      await run(`B().select(${JSON.stringify(plan.r)});await sleep(200);click('Move');`); await mouse(await cellPoint(...plan.a));
      if (plan.b === 'rest') await run(`B().select(${JSON.stringify(plan.s)});await sleep(200);click('Rest');`);
      else if (plan.b) { await run(`B().select(${JSON.stringify(plan.s)});await sleep(200);click('Move');`); await mouse(await cellPoint(...plan.b)); }
      note('march', {plan, orders: await run(`return [...B().orders.values()];`), result: await run(`return await endTurn();`)});
    }
    await run(`B().select(ram().id);await sleep(1200);`);
    await frames('desktop-active');
    await shot('03-desktop-ram-at-gate-before');
    // 2-3. A valid ram order: the "Ram the gate" button, then End turn; the gate's health falls on screen.
    note('ram-before', await run(`return {gate:V().siege.gate,ram:ram()};`));
    await run(`click('Ram the gate');await sleep(300);const s=swords(),b=climbOrder(s);if(b==='rest'){B().select(s.id);await sleep(150);click('Rest');}else if(b){B().select(s.id);await sleep(150);click('Move');B().tap(b[0],b[1]);}B().select(ram().id);`);
    note('ram-staged', await run(`await sleep(300);return {orders:[...B().orders.values()],live:B().live};`));
    await shot('04-desktop-ram-order-staged');
    const t0 = await run(`const t=V().turn;click('End turn');return t;`);
    await sleep(900); await shot('05-desktop-ram-striking');
    note('ram-result', await run(`await until(()=>V().turn>${t0}||V().status!=='active',160);await sleep(1800);return {turn:V().turn,gate:V().siege.gate,feedback:B().feedback,note:B().note,live:B().live,events:V().log.at(-1)?.events};`));
    await shot('06-desktop-ram-after-gate-updated');
    await frames('desktop-after-ram');
    // A refused command through the same client path: the archers ordered to ram (only foot beside the gate may).
    // The battle as the server reports it is hashed before and after: a refusal must change nothing.
    note('refused', await run(`const h=async()=>{const t=await (await fetch('/tactical',{headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}})).json();const b=new TextEncoder().encode(JSON.stringify(t.battle));return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');};
      const before=await h(),turn=V().turn,a=mine().find(u=>u.type==='archers');B().orders.clear();B().orders.set(a.id,{unit:a.id,kind:'assault'});B().select(a.id);await sleep(200);click('End turn');
      await until(()=>/^Refused/.test(B().live),80);await sleep(600);const after=await h();return {order:{unit:a.id,kind:'assault'},live:B().live,turnBefore:turn,turnAfter:V().turn,hashBefore:before,hashAfter:after,unchanged:before===after};`));
    await shot('06b-desktop-refused-order-unchanged');
    await run(`B().orders.clear();B().select(ram().id);await sleep(300);`);
    // Same session on the phone: reload at 390x844 with touch, reopen the same battle.
    report.exchanges.push(...(await run(`return window.__lane11;`).catch(() => []) ?? []));
    await viewport(390, 844, 2, true); await send('Page.reload'); await sleep(4000);
    note('phone-open', await run(`return await openBattle();`));
    await shot('07-phone-resumed-same-battle', 78);
    // If the climbers are not yet beside the wall, they close up by touch (the ram keeps ramming meanwhile).
    for (let i = 0; i < 9; i++) {
      const st = await run(`const s=swords();return {status:V().status,ready:!!wallReach(s).length,id:s?.id,fatigue:s?.fatigue,at:s?[s.x,s.y]:null,step:climbOrder(s)};`);
      note('climber', st);
      if (st.status !== 'active' || st.ready || !st.step) break;
      await touch(await elPoint(`[...document.querySelectorAll('.tbRow')].find(b=>b.getAttribute('aria-label').startsWith(V().units.find(u=>u.id===sessionStorage.__climber)?.name))`));
      if (st.step === 'rest') await touch(await elPoint(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Rest'&&!b.disabled)`));
      else { await touch(await elPoint(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Move'&&!b.disabled)`));
        await run(`document.querySelector('.tbStage').scrollIntoView();await sleep(300);`); await touch(await cellPoint(...st.step)); }
      await run(`const r=ram();if(r?.assault)B().orders.set(r.id,{unit:r.id,kind:'assault'});`);
      const t1 = await run(`return V().turn;`);
      await touch(await elPoint(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('End turn'))`));
      note('phone-close-up', await run(`await until(()=>V().turn>${t1}||V().status!=='active',160);await sleep(1800);return {turn:V().turn,gate:V().siege?.gate?.hp,note:B().note};`));
    }
    // 4. Second valid order by touch: the climbers go up the ladders (roster row, Move, then the wall cell).
    await touch(await elPoint(`[...document.querySelectorAll('.tbRow')].find(b=>b.getAttribute('aria-label').startsWith(V().units.find(u=>u.id===sessionStorage.__climber)?.name))`));
    await touch(await elPoint(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Move'&&!b.disabled)`));
    const wall = await run(`return wallReach(swords())[0]??null;`); note('ladder-target', wall);
    await run(`document.querySelector('.tbStage').scrollIntoView();await sleep(300);`);
    await shot('08-phone-ladder-cells-lit', 78);
    if (wall) await touch(await cellPoint(...wall));
    note('ladder-staged', await run(`return {orders:[...B().orders.values()],live:B().live};`));
    // The ram keeps at it (touch on the roster row and its button).
    await touch(await elPoint(`[...document.querySelectorAll('.tbRow')].find(b=>/engineers/.test(b.getAttribute('aria-label')))`));
    const rb = await elPoint(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Ram the gate'&&!b.disabled)`); if (rb) await touch(rb);
    note('second-staged', await run(`return {orders:[...B().orders.values()]};`));
    await touch(await elPoint(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('End turn'))`));
    note('second-result', await run(`await until(()=>V().status!=='active'||(B().note&&!/being fought/.test(B().live)),160);await sleep(1800);return {turn:V().turn,gate:V().siege?.gate,feedback:B().feedback,note:B().note,onWall:V().units.filter(u=>u.side===V().side&&['wall','tower'].includes(V().terrain[u.y*V().width+u.x])).map(u=>u.name)};`));
    await run(`document.querySelector('.tbStage').scrollIntoView();await sleep(400);`);
    await shot('09-phone-ladders-result', 78);
    await run(`document.querySelector('.tbPanel').scrollTo(0,0);await sleep(200);`);
    await shot('10-phone-feedback-panel', 78);
    // 5. To the actual result: the ram keeps ramming while it can; the rest follow the server's standing orders.
    for (let i = 0; i < 30; i++) { const r = await run(`if(V().status!=='active')return V().status;const r=ram();B().orders.clear();if(r?.assault)B().orders.set(r.id,{unit:r.id,kind:'assault'});return (await endTurn()).status;`); if (r !== 'active') { note('ended', r); break; } }
    note('outcome', await run(`await sleep(1500);const v=V();return {status:v.status,winner:v.winner,outcome:v.outcome,report:v.report,summary:v.result?.summary,siege:v.result?.siege,gate:v.siege?.gate,breached:v.siege?.breached,fates:v.result?.fates};`));
    await run(`document.querySelector('.tbPanel').scrollTo(0,0);await sleep(300);`);
    await shot('11-phone-outcome', 78);
    await viewport(1440, 900, 1, false); await sleep(1500);
    await shot('12-desktop-outcome');
    // 6. Return to the strategic context: the button closes the field and refreshes the real game screen.
    await run(`click('Return to the siege lines');await until(()=>!document.querySelector('.tbRoot'));await sleep(1500);`);
    note('strategic', await run(`const s=await (await fetch('/state',{headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}})).json();const t=await (await fetch('/tactical',{headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}})).json();return {day:s.day,inBattle:t.inBattle,soldiers:t.soldiers,siege:t.siege,recent:t.recent?.[0]?{title:t.recent[0].title,outcome:t.recent[0].outcome,summary:t.recent[0].summary}:null};`));
    await shot('13-desktop-strategic-return');
    await run(`click('Field battle…');await sleep(1500);`);
    await shot('14-desktop-strategic-military-sheet');
    await viewport(390, 844, 2, true); await sleep(1200);
    await shot('15-phone-strategic-military-sheet', 78);
  }
  report.exchanges.push(...(await run(`return window.__lane11;`).catch(() => []) ?? []));
} catch (e) { note('error', String(e.stack ?? e)); }
finally {
  report.endedUtc = new Date().toISOString();
  writeFileSync(join(out, baseline ? 'baseline-report.json' : 'report.json'), JSON.stringify(report, null, 1));
  try { ws?.close(); } catch {} chrome?.kill(); await stopServer().catch(() => {}); server?.kill();
  rmSync(dir, {recursive: true, force: true});
}
