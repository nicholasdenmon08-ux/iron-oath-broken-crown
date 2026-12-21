#!/usr/bin/env node
// Lane #12: ONE capture batch, desktop then phone in the same session, of a mid-journey road stop:
// pause -> choice -> refresh -> resume, with the party's actual route position (atlas /atlas/live) at each step.
// An isolated local server on a disposable world (tests/support/isolated-server.mjs: temp dir, RUN_CLOCK=no) with the
// QA clock and ROAD_ENCOUNTERS_V2=on (approved 30% base). Never Railway. Everything happens through the game's routes.
//   node scripts/lane12/road-stop-shots.mjs --out DIR [--build <commit>]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {startServer, freePort, OPERATOR} from '../../tests/support/isolated-server.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', join(tmpdir(), 'lane12-shots'))), BUILD = arg('build', 'local');
const chromePath = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!chromePath) { console.error('No Chrome found'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now(), report = {lane: 12, build: BUILD, startedUtc: new Date().toISOString(), steps: [], shots: [], console: []};
const note = (k, v) => { report.steps.push({k, v, ms: Date.now() - t0}); console.log(k, JSON.stringify(v ?? null).slice(0, 300)); return v; };
let srv, chrome, profile;
try {
  srv = await startServer({OPERATOR_SECRET: OPERATOR, ALPHA_QA_CLOCK: 'yes', ROAD_ENCOUNTERS_V2: 'on'});
  const token = await srv.join('Road Witness', 'region-1');
  const call = (p, body) => srv.call(p, {token, body});
  const advance = async () => { const r = await srv.call('/operator/alpha/advance', {token: OPERATOR, body: {days: 1}}); if (r.status !== 200) throw Error('advance ' + JSON.stringify(r.data)); return r.data.day; };
  const where = async () => { const ex = (await call('/exploration')).data, it = (await call('/atlas/live')).data.items.find(i => i.own && i.kind === 'traveller');
    return {day: ex.journeyView?.today ?? null, due: ex.journey?.due ?? null, paused: ex.journeyView?.paused ?? null, encounter: ex.encounter ? {kind: ex.encounter.kind, name: ex.encounter.name, place: ex.encounter.placeName, held: ex.encounter.held, choices: ex.encounter.choices?.map(c => c.choice)} : null,
      marker: it ? {x: it.x, y: it.y, progress: it.progress, paused: !!it.paused, motion: !!it.motion} : null}; };
  // set out and ride until someone stops the party (seeded: the same day every run)
  for (let i = 0; i < 14; i++) {
    const ex = (await call('/exploration')).data;
    if (ex.encounter?.road) break;
    if (ex.encounter) await call('/road-encounter', {choice: 'continue'});
    if (!ex.journey) for (const p of [...ex.neighborPlaces].sort((a, b) => a.id < b.id ? -1 : 1)) if ((await call('/personal-travel', {destination: p.id})).status === 200) { note('set-out', p.name); break; }
    note('advance', await advance());
  }
  const paused = note('paused', await where());
  if (!paused.encounter) throw Error('never stopped on the road');

  const cport = await freePort(); profile = mkdtempSync(join(tmpdir(), 'iron-lane12-chrome-'));
  chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', 'about:blank'], {stdio: 'ignore'});
  let target; for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
    if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
    if (m.method === 'Runtime.exceptionThrown') report.console.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300)); };
  await send('Runtime.enable'); await send('Page.enable');
  const evaluate = async expr => (await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true})).result?.value;
  const shot = async name => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 82}); const f = join(out, name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); report.shots.push(f); return f; };
  async function setDevice(phone) {
    await send('Emulation.setDeviceMetricsOverride', {width: phone ? 390 : 1440, height: phone ? 844 : 900, deviceScaleFactor: phone ? 2 : 1, mobile: phone});
    await send('Emulation.setTouchEmulationEnabled', phone ? {enabled: true, maxTouchPoints: 5} : {enabled: false});
  }
  const PRELUDE = `const $a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
    function dismiss(){for(const b of $a('button'))if(/^(Acknowledge|I have saved it|Close|Not now)$/.test(b.textContent.trim()))b.click();}
    async function page(n){for(let i=0;i<80&&!window.IronNav;i++)await sleep(250);dismiss();window.IronNav?.go(n);await sleep(2500);dismiss();}
    const stop=()=>$a('.ioRoadStop, h4, p').find(e=>e.offsetParent&&/Stopped on the road/.test(e.textContent));`;
  const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
  const open = async () => { await send('Page.navigate', {url: srv.base + '/manifest.webmanifest'}); await sleep(300);
    await evaluate(`sessionStorage.setItem('token',${JSON.stringify(token)});localStorage.setItem('token',${JSON.stringify(token)});sessionStorage.setItem('io.opened','1');`);
    await send('Page.navigate', {url: srv.base + '/'}); await sleep(3500); };
  const showStop = () => run(`await page('Daily life');const e=stop();if(e){e.scrollIntoView({block:'start'});window.scrollBy(0,-40);}await sleep(600);return {shown:!!e,text:e?.textContent?.slice(0,160)??null,buttons:$a('button').filter(b=>b.offsetParent&&/^(Talk with|Answer the patrol|Give \\d|Resume your journey|Pass by)/.test(b.textContent.trim())).map(b=>b.textContent.trim())};`);
  const showAtlas = m => run(`await page('Map');for(let i=0;i<80&&!globalThis.__ioAtlasMap;i++)await sleep(250);const M=globalThis.__ioAtlasMap;if(M&&${JSON.stringify(!!m)}){M.jumpTo({center:[(${m?.x ?? 0}-150)*.12,(100-${m?.y ?? 0})*.12],zoom:(globalThis.__ioAtlasBaseZoom??2.3)+3});await sleep(4000);}document.querySelector('.ioAtlas')?.scrollIntoView();return {map:!!M};`);
  const click = re => run(`const b=$a('.ioRoadStop button, button').find(b=>b.offsetParent&&!b.disabled&&!/people travelling with you/.test(b.textContent)&&${re}.test(b.textContent.trim()));if(!b)return null;b.click();await sleep(2500);return b.textContent.trim();`);

  // DESKTOP: pause -> choice -> refresh
  await setDevice(false); await open();
  note('desktop-paused', await showStop()); await shot('desktop-01-paused');
  note('desktop-atlas', await showAtlas(paused.marker)); await shot('desktop-02-atlas-paused');
  note('desktop-choice', await run(`await page('Daily life');return null;`));
  const chosen = note('desktop-click', await click('/^(Talk with|Answer the patrol)/') ?? await click('/^Give 1 gold/'));
  note('desktop-after-choice', {view: await showStop(), state: await where()}); await shot('desktop-03-after-choice');
  await send('Page.reload'); await sleep(3500);
  note('desktop-refresh', {view: await showStop(), state: await where()}); await shot('desktop-04-refreshed-still-paused');
  // PHONE, same session and world: the same stop, then resume
  await setDevice(true); await open();
  note('phone-paused', await showStop()); await shot('phone-01-paused');
  note('phone-atlas', await showAtlas(paused.marker)); await shot('phone-02-atlas-paused');
  await run(`await page('Daily life');return null;`);
  note('phone-resume-click', await click('/^Resume your journey/'));
  note('phone-after-resume', {view: await showStop(), state: await where()}); await shot('phone-03-resumed');
  note('advance-after-resume', await advance());
  const moved = note('moved', await where());
  note('phone-atlas-moved', await showAtlas(moved.marker)); await shot('phone-04-atlas-moved-on');
  await setDevice(false); await open(); note('desktop-atlas-moved', await showAtlas(moved.marker)); await shot('desktop-05-atlas-moved-on');
  report.chosen = chosen; report.positions = {paused: paused.marker, moved: moved.marker};
} catch (e) { report.error = String(e?.stack ?? e); console.error(e); process.exitCode = 1; }
finally {
  report.finishedUtc = new Date().toISOString(); report.ms = Date.now() - t0;
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  try { chrome?.kill('SIGKILL'); } catch {}
  await srv?.stop().catch(() => {});
  try { if (profile) rmSync(profile, {recursive: true, force: true}); } catch {}
}
