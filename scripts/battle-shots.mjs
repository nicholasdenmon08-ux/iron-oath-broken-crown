#!/usr/bin/env node
// Field battle capture: an isolated local server (temporary world, no clock, no billing, no network services)
// and headless Chrome, the same approach as westmark-shots.mjs. A test character is given an army and gear in
// the temporary world, a hostile army is placed in the same kingdom with war declared, and the battle is played
// through the real UI (Military > Field battle…). Desktop 1440x900 and phone 390x844 screenshots.
//
//   scripts/heavy.sh node scripts/battle-shots.mjs [--out docs/screenshots/battle] [--chrome PATH]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = new URL('..', import.meta.url).pathname;
const out = join(root, arg('out', 'docs/screenshots/battle'));
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-battle-world-')), file = join(dir, 'world.json');
let server, base;
async function startServer() {
  const port = await freePort(); base = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
    env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'battle-shots-secret-0123456789ab', OPERATOR_SECRET: 'battle-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef', WORLD_FILE: file, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) return; } catch {} await sleep(100); }
  throw Error('server did not start');
}
const stopServer = async () => { const e = once(server, 'exit'); server.kill(); await e; };
await startServer();
const joined = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Aldric Penhallow', homeland: 'region-1'})})).json();
const token = joined.token; if (!token) throw Error('join failed ' + JSON.stringify(joined));
await stopServer();

// Stage the encounter in the temporary world only: the character's army and kit, an enemy host, a declared war.
const w = JSON.parse(readFileSync(file, 'utf8'));
const id = Object.values(w.accounts).find(a => a.actorId)?.actorId, a = w.actors[id];
a.age = Math.max(a.age ?? 0, 32); a.soldiers = 140; a.army = {sword: 40, archer: 30, heavyCavalry: 20, spear: 30, levy: 20}; a.leadership = 70;
const item = (iid, type, history = [{owner: id, event: 'bought', day: 1}]) => ({id: iid, type, durability: 100, quality: 60, rarity: 'common', history});
a.items = {...(a.items ?? {}), 'shot-sword': item('shot-sword', 'arming_sword', [{owner: 'smith-of-ashford', event: 'crafted', day: 1}, {owner: 'grandsire', event: 'inherited', day: 2}, {owner: id, event: 'inherited', day: 3}]),
  'shot-helm': item('shot-helm', 'great_helm'), 'shot-mail': item('shot-mail', 'mail_hauberk'), 'shot-coat': item('shot-coat', 'heraldic_surcoat'), 'shot-shield': item('shot-shield', 'heater_shield'), 'shot-horse': item('shot-horse', 'destrier')};
a.equipment = {main: 'shot-sword', head: 'shot-helm', torso: 'shot-mail', cloak: 'shot-coat', off: 'shot-shield', mount: 'shot-horse'};
a.military = {experience: 30, victories: 4, defeats: 1, doctrine: 'balanced', heroicDeeds: 5, honors: ['Distinguished in the field', 'Renowned captain'], deeds: []};
const foe = Object.values(w.actors).filter(x => x.kind === 'npc' && /^npc-\d+-\d+$/.test(x.id) && x.alive && x.realm !== a.realm && x.age >= 18).sort((x, y) => x.id.localeCompare(y.id))[0];
foe.regionId = a.regionId; foe.soldiers = 150; foe.army = {spear: 50, sword: 30, archer: 30, lightCavalry: 20, levy: 20};
foe.items = {'foe-axe': item('foe-axe', 'bearded_axe', [{owner: foe.id, event: 'bought', day: 1}]), 'foe-horse': item('foe-horse', 'palfrey', [{owner: foe.id, event: 'bought', day: 1}])}; foe.equipment = {main: 'foe-axe', mount: 'foe-horse'};
const home = Object.values(w.regions).find(r => r.realm === a.realm), enemy = Object.values(w.regions).find(r => r.realm === foe.realm);
(w.treaties ??= {})[[home.id, enemy.id].sort().join(':')] = 'war';
writeFileSync(file, JSON.stringify(w));
await startServer();

const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-battle-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], {stdio: 'ignore'});
let target;
for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), log = [];
const send = (method, params = {}) => new Promise((r, j) => { const i = ++seq; pending.set(i, {r, j}); ws.send(JSON.stringify({id: i, method, params})); });
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
  if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) log.push(m.params.type + ': ' + m.params.args.map(x => x.value ?? x.description).join(' ').slice(0, 300));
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
const click=t=>{const b=$a('button').find(b=>b.textContent.trim().startsWith(t)&&!b.disabled);if(!b)throw Error('no button '+t);b.click();return true;};
async function until(f,n=80){for(let i=0;i<n;i++){const v=f();if(v)return v;await sleep(250);}throw Error('timed out: '+f);}
async function openBattle(){if($q('#openWorld')&&$q('#openWorld').offsetParent){$q('#openWorld').click();await sleep(800);}for(const b of $a('button').filter(b=>/^(Acknowledge|I have saved it)/.test(b.textContent)))b.click();await sleep(300);
 if(window.IronNav)window.IronNav.go('Military');else $a('nav button').find(b=>b.textContent==='Military')?.click();await sleep(800);
 await until(()=>$a('button').find(b=>b.textContent==='Field battle…'));click('Field battle…');
 await until(()=>$q('.tbRoot')||$a('.ioKitSheet .ioBtn.primary').find(b=>b.textContent==='Give battle'));
 if(!$q('.tbRoot')){$a('.ioKitSheet .ioBtn.primary').find(b=>b.textContent==='Give battle').click();(await until(()=>$a('.ioKitSheet .ioBtn').find(b=>b.textContent==='Attack'))).click();}
 await until(()=>globalThis.__ioBattleScene?.sys?.isActive());await sleep(1500);return globalThis.__ioBattle.view.status;}
function advanceOrders(){const B=globalThis.__ioBattle,v=B.view,mine=v.units.filter(u=>u.side===v.side&&!u.offField&&!u.withdrawn&&u.count>0&&!u.routed);let n=0;
 for(const u of mine){B.select(u.id);if(u.targets?.length){B.tap(...xy(u.targets[0]));n++;continue;}const reach=(u.reach??[]).slice().sort((a,b)=>(v.side?a[0]-b[0]:b[0]-a[0])||Math.abs(a[1]-6)-Math.abs(b[1]-6));if(reach[0]){B.setMode('move');B.tap(reach[0][0],reach[0][1]);n++;}}
 B.select(null);return n;function xy(id){const t=v.units.find(x=>x.id===id);return [t.x,t.y];}}`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const shot = async (name, quality = 82) => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality}); writeFileSync(join(out, name + '.jpg'), Buffer.from(r.data, 'base64')); note('shot', name); };
const report = {steps: []};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 400)); };

try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(1500);
  await evaluate(`sessionStorage.setItem('token',${JSON.stringify(token)})`);
  await send('Page.reload'); await sleep(4000);
  note('open', await run(`return await openBattle();`));
  await shot('battle-deploy-desktop');
  // place the knights on the right wing and hold the levies in reserve, through the same taps a player uses
  note('deploy', await run(`const B=globalThis.__ioBattle,v=B.view,mine=v.units.filter(u=>u.side===v.side&&!u.arrives);const horse=mine.find(u=>u.type==='cavalry'),levy=mine.find(u=>u.type==='levy');
    if(horse){B.select(horse.id);B.tap(v.side?v.width-2:1,10);}if(levy){B.select(levy.id);await sleep(100);click('Hold in reserve');}await sleep(400);click('Begin the battle');await until(()=>globalThis.__ioBattle.view.status==='active');return globalThis.__ioBattle.view.units.filter(u=>u.side===v.side).map(u=>[u.name,u.x,u.y,u.reserve]);`));
  for (let t = 0; t < 4; t++) note('turn', await run(`const n=advanceOrders();await sleep(200);click('End turn');await until(()=>globalThis.__ioBattle.view.turn>${t + 1}||globalThis.__ioBattle.view.status!=='active');await sleep(600);return {orders:n,turn:globalThis.__ioBattle.view.turn,status:globalThis.__ioBattle.view.status};`));
  await run(`const v=globalThis.__ioBattle.view,c=v.units.find(u=>u.side===v.side&&u.commander);if(c)globalThis.__ioBattle.select(c.id);await sleep(800);`);
  await shot('battle-desktop');
  await run(`const sc=globalThis.__ioBattleScene,cam=sc.cameras.main,v=globalThis.__ioBattle.view,c=v.units.find(u=>u.side===v.side&&u.commander);cam.setZoom(2);cam.centerOn(c.x*48+24,c.y*48+24);await sleep(1200);`);
  await shot('battle-commander-closeup-desktop');
  await viewport(390, 844, 2);
  await send('Page.reload'); await sleep(4000);
  note('phone-open', await run(`return await openBattle();`));
  await run(`const v=globalThis.__ioBattle.view,c=v.units.find(u=>u.side===v.side&&u.commander);if(c)globalThis.__ioBattle.select(c.id);await sleep(800);`);
  await shot('battle-phone', 75);
  for (let t = 0; t < 30; t++) { const r = await run(`const v=globalThis.__ioBattle.view;if(v.status!=='active')return v.status;advanceOrders();await sleep(150);const turn=v.turn;click('End turn');await until(()=>globalThis.__ioBattle.view.turn>turn||globalThis.__ioBattle.view.status!=='active');await sleep(300);return globalThis.__ioBattle.view.status;`); if (r !== 'active') { note('ended', r); break; } }
  await run(`await sleep(800);document.querySelector('.tbPanel')?.scrollTo(0,0);`);
  note('result', await run(`const v=globalThis.__ioBattle.view;return {status:v.status,winner:v.winner,report:v.report,summary:v.result?.summary,fates:v.result?.fates};`));
  await shot('battle-result-phone', 75);
  await viewport(1440, 900, 1); await sleep(1200);
  await shot('battle-result-desktop');
} catch (e) { note('error', String(e.message ?? e)); }
finally {
  report.console = log.slice(0, 40);
  writeFileSync(join(out, 'capture-report.json'), JSON.stringify(report, null, 1));
  ws.close(); chrome.kill(); server.kill();
}
