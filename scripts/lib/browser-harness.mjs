// Shared headless-browser harness for Iron Oath functional checks (no dependencies; Node 22+ and a local Chrome).
// Starts an isolated game server (temporary world file, QA clock, no billing, no network services) and a headless
// Chrome driven over the DevTools protocol. Never points at production: the server is always a child process on
// 127.0.0.1 with its own world file, and both children are killed on exit.
import {spawn} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
export const findChrome = p => p ?? process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);

// In-page helpers available to every run() snippet.
export const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!window.__ioRetry){window.__ioRetry=true;const f0=window.fetch;window.fetch=async(u,o)=>{const r=await f0(u,o);if(r.status!==429)return r;await new Promise(z=>setTimeout(z,15000));return f0(u,o);};}
async function page(name){if(!window.IronNav?.go(name))throw Error('page not reachable: '+name);await sleep(250);return $a('main > section').find(s=>!s.hidden);}
const state=()=>api('/state');`;

export async function startHarness({root, width = 390, height = 844, chrome: chromeArg, npcs = 600, gpu = false} = {}) {
  const chromePath = findChrome(chromeArg);
  if (!chromePath) throw Error('No Chrome found; pass --chrome PATH');
  const dir = mkdtempSync(join(tmpdir(), 'iron-audit-world-'));
  const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'audit-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
  const worldFile = join(dir, 'world.json');
  let serverErr = '';
  const startServer = async () => {
    const child = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
      env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'audit-world-secret-0123456789abcd', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: worldFile, WORLD_DB: '', NPC_COUNT: String(npcs), RUN_CLOCK: 'no', WARM_ROADS: 'yes', ALPHA_INVITE_ONLY: 'no'}});
    child.stderr.on('data', c => { serverErr = (serverErr + c).slice(-4000); });
    for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await sleep(100); }
    return child;
  };
  let server = await startServer();
  const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-audit-chrome-'));
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], {stdio: 'ignore'});
  const reap = () => { try { chrome.kill('SIGKILL'); } catch {} try { server.kill(); } catch {} };
  process.on('exit', reap); for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { reap(); process.exit(130); });
  let target;
  for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
  // One signed-in page. more() opens another player's page in the same browser, with its own sign-in and storage.
  const connect = async url => {
  const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0, reel = null; const pending = new Map(), log = [];
  const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
    // native dialogs are dismissed (never confirmed) so a probe cannot commit to anything by accident
    if (m.method === 'Page.javascriptDialogOpening') { log.push('dialog: ' + m.params.message.slice(0, 80)); send('Page.handleJavaScriptDialog', {accept: false}).catch(() => {}); }
    if (m.method === 'Page.screencastFrame') { send('Page.screencastFrameAck', {sessionId: m.params.sessionId}).catch(() => {}); if (reel) { const f = join(reel.dir, String(reel.frames.length).padStart(6, '0') + '.jpg'); writeFileSync(f, Buffer.from(m.params.data, 'base64')); reel.frames.push([f, Date.now()]); } }
    if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: width < 700});
  if (width < 700) await send('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5});
  const evaluate = async (expr, ms = 60000) => {
    const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => { throw Error('evaluate timed out'); })]);
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
  const shot = async file => { const r = await send('Page.captureScreenshot', {format: 'png'}); writeFileSync(file, Buffer.from(r.data, 'base64')); return file; };
  // film(dir) records the page until cut(), which writes an ffmpeg concat list (each frame with how long it was on screen).
  const film = async dir => { mkdirSync(dir, {recursive: true}); reel = {dir, frames: []}; await send('Page.startScreencast', {format: 'jpeg', quality: 60, maxWidth: 960, maxHeight: 960}); };
  const cut = async () => { if (!reel) return null; await send('Page.stopScreencast').catch(() => {}); const {dir, frames} = reel, end = Date.now(), list = join(dir, 'list.txt'); reel = null; writeFileSync(list, frames.map(([f, t], i) => `file '${f}'\nduration ${(((frames[i + 1]?.[1] ?? end) - t) / 1000).toFixed(3)}`).join('\n') + '\n'); return list; };
  return {ws, send, evaluate, run, shot, log, film, cut};
  };
  const {ws, send, evaluate, run, shot, log, film, cut} = await connect(target.webSocketDebuggerUrl), others = [];
  const more = async () => {
    const v = await (await fetch(`http://127.0.0.1:${cport}/json/version`)).json(), b = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r, j) => { b.onopen = r; b.onerror = j; }); others.push(b);
    let n = 0; const ask = (method, params) => new Promise((r, j) => { const id = ++n; b.addEventListener('message', function f(e) { const m = JSON.parse(e.data); if (m.id !== id) return; b.removeEventListener('message', f); m.error ? j(Error(m.error.message)) : r(m.result); }); b.send(JSON.stringify({id, method, params})); });
    const {browserContextId} = await ask('Target.createBrowserContext', {}), {targetId} = await ask('Target.createTarget', {url: 'about:blank', browserContextId, width, height, newWindow: true});
    const page = await connect(`ws://127.0.0.1:${cport}/devtools/page/${targetId}`); others.push(page.ws); for (const x of [send, page.send]) await x('Emulation.setFocusEmulationEnabled', {enabled: true}); return {...page, base, close: () => ask('Target.closeTarget', {targetId})};
  };
  const advance = async days => (await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days})})).json();
  // Event listeners registered on an element (addEventListener and on* properties), via DevTools.
  const listeners = async selector => {
    const r = await send('Runtime.evaluate', {expression: `document.querySelector(${JSON.stringify(selector)})`});
    if (!r.result.objectId) return [];
    const l = await send('DOMDebugger.getEventListeners', {objectId: r.result.objectId, depth: 0});
    send('Runtime.releaseObject', {objectId: r.result.objectId}).catch(() => {});
    return l.listeners.map(x => x.type);
  };
  // Test fixtures only: stop the isolated server, change its temporary world file, and start it again on the same port
  // (sessions live in the world, so the browser stays signed in). Never used against any real world.
  const restart = async mutate => {
    const done = once(server, 'exit'); server.kill('SIGTERM'); await done;
    const {readFileSync} = await import('node:fs');
    const w = JSON.parse(readFileSync(worldFile, 'utf8')); const out = await mutate(w); writeFileSync(worldFile, JSON.stringify(w));
    server = await startServer(); return out;
  };
  const close = async () => {
    for (const x of [ws, ...others]) try { x.close(); } catch {}
    reap(); await sleep(300);
    rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 250});
    return serverErr;
  };
  return {base, send, evaluate, run, shot, film, cut, advance, listeners, close, log, restart, worldFile, more};
}

// Creates a fresh adult character through the real join form and dismisses the recovery-key sheet.
export async function joinAsNewPlayer(h, name = 'Audit Rider') {
  await h.send('Page.navigate', {url: h.base + '/'}); await sleep(2500);
  const joined = await h.run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value=${JSON.stringify(name)};$q('#dynasty').value='Thornvale';$q('#homeland').value='region-1';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);
    [...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();await sleep(300);$a('button').filter(b=>b.textContent==='Acknowledge').forEach(b=>b.click());
    const s=await state();return {name:s.actor.name,day:s.day,region:s.region.name,gold:s.actor.gold};`);
  // IO_TOKEN_STORAGE=local: as a returning player who ticked "Keep me signed in" and opened a new tab (sign-in in localStorage only).
  if (process.env.IO_TOKEN_STORAGE === 'local') {
    const moved = await h.run(`const t=sessionStorage.getItem('token')??localStorage.getItem('token');localStorage.setItem('token',t);sessionStorage.removeItem('token');return !!t;`); if (!moved) throw Error('no sign-in to keep');
    await h.send('Page.navigate', {url: h.base + '/'}); await sleep(3500);
    const kept = await h.run(`for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);return {name:(await state()).actor.name,only:!sessionStorage.getItem('token')&&!!localStorage.getItem('token')};`);
    if (kept.name !== joined.name || !kept.only) throw Error('keep-signed-in mode did not hold: ' + JSON.stringify(kept)); console.log('  signed in through localStorage only:', kept.name);
  }
  return joined;
}
