#!/usr/bin/env node
// Cinematic benchmark capture set (lane #26), PROVISIONAL. One batched run: an isolated local server (temporary
// world, IMMERSIVE_DEV=yes, never Railway) and headless Chrome on this Mac's GPU (ANGLE/Metal).
//
// Fixture (all through the game's own routes; nothing is written into the world except the clock schedule):
//  1. an adult benchmark character joins in Westmark and travels to Castle Delmont (/personal-travel, operator advance);
//  2. it waits at the castle (advancing days) until Westmark's own weather gives the wanted condition;
//  3. it sets out on the corridor (castle <-> Juniperwatercross, edge 159);
//  4. the server is restarted with the world clock running and its next day scheduled so the server's own hour is
//     the wanted one (the fixture clock: w.clock.nextTickAt in the disposable world file). Position, hour and light
//     are then whatever the server computes for that moment.
// Captures: stations S1-S6 x lights x tiers (High, Standard), each a JPEG with the PROVISIONAL stamp burned in,
// plus a 10 s corridor fly-through per tier and light with measured frame times. Output: --out (default: scratchpad).
//
//   node scripts/benchmark-shots.mjs --out DIR [--corridor delmont-gate-road] [--build <commit>] [--chrome PATH]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = new URL('..', import.meta.url).pathname;
const out = resolve(arg('out', join(tmpdir(), 'benchmark26'))), CORRIDOR = arg('corridor', 'delmont-gate-road'), BUILD = arg('build', 'local');
const TIERS = (arg('tiers', 'high,standard')).split(','), W = Number(arg('width', 1920)), H = Number(arg('height', 1080));
import {createFixture, LIGHTS as ALL_LIGHTS} from './lib/benchmark-fixture.mjs';
const LIGHTS = arg('lights', 'golden,overcast').split(',').map(k => ALL_LIGHTS[k]).filter(Boolean);
const STATIONS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync));
if (!chromePath) { console.error('No Chrome found'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
const fixture = await createFixture({root: here, log: (k, v) => console.log(k, JSON.stringify(v).slice(0, 300))});

// --- Chrome on the GPU ---
const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-bench-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.argv.includes('--uncapped') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), 'about:blank'], {stdio: 'ignore'});
const reap = () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit', reap);
let target; for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), log = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) log.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300)); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {width: W, height: H, deviceScaleFactor: 1, mobile: false});
const evaluate = async (expr, ms = 120000) => { const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]); if (r.timeout) throw Error('page did not respond'); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
const shot = async file => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 90}); writeFileSync(file, Buffer.from(r.data, 'base64')); return file; };

const report = {lane: 26, uncapped: process.argv.includes('--uncapped'), fixture: fixture.steps, status: 'PROVISIONAL \u2014 not accepted (engineering capture; artistic acceptance is Nicholas\u2019s)', build: BUILD, corridor: CORRIDOR, viewport: [W, H], machine: null, runs: [], console: log};
try {
  await fixture.setup();
  for (const L of LIGHTS) {
    await fixture.prepare(L);
    for (const tier of TIERS) {
      try {
      await fixture.clockAt(L.hour);
      const base = fixture.base;
      await send('Page.navigate', {url: base + '/manifest.webmanifest'}); await sleep(500); // any same-origin page without the benchmark, just to store the token
      await evaluate(`localStorage.setItem('token', ${JSON.stringify(fixture.token)})`);
      await send('Page.navigate', {url: `${base}/dev/benchmark/?tier=${tier}&corridor=${CORRIDOR}&freeze=1&station=S1&build=${encodeURIComponent(BUILD)}${report.uncapped ? '&uncapped=1' : ''}`});
      const info = await evaluate(`(async()=>{for(let i=0;i<200&&!window.__bench?.ready;i++)await new Promise(r=>setTimeout(r,100));return await window.__bench.ready;})()`, 180000);
      report.machine ??= info.gpu;
      const run = {light: L.id, tier, info: {...info, stations: undefined}, shots: {}, perf: null};
      // Measure first, so every station's stamp carries the measured fly-through (never an instantaneous fps).
      await evaluate(`window.__bench.frames(60)`);
      run.perf = await evaluate(`window.__bench.measure(10000)`, 60000);
      run.overlay = {};
      for (const st of STATIONS) { await evaluate(`window.__bench.setStation('${st}')`); await evaluate(`window.__bench.frames(45)`); run.overlay[st] = await evaluate(`window.__bench.overlay()`); run.shots[st] = await shot(join(out, `${L.id}-${tier}-${st}.jpg`)); }
      run.startup = await evaluate(`window.__bench.startup`);
      console.log('startup', L.id, tier, JSON.stringify({...run.startup, frames: run.startup.frames.slice(0, 12)}));
      console.log(L.id, tier, JSON.stringify(run.perf));
      report.runs.push(run);
      } catch (e) { report.runs.push({light: L.id, tier, error: String(e?.message ?? e), console: log.slice(-10)}); console.error(L.id, tier, e); }
    }
    await fixture.finish(); // arrival stays authoritative: the journey ends through the server's own day
  }
} catch (e) { report.error = String(e?.stack ?? e); console.error(e); }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  // a local review sheet: every station side by side per light, High beside Standard, with the board text
  const board = {golden: 'Board A: low warm sun 4-10\u00b0, cool sky fill, long raking shadows, warm haze lifting the far town 15-25%.', overcast: 'Board B: soft overcast dome, no hard shadows, compressed values, desaturated greens, 40-60% contrast loss at 300 m.'};
  const rows = report.runs.length ? LIGHTS.map(L => `<h2>${L.id}</h2><p>${board[L.id]}</p>` + STATIONS.map(s => `<div class=row><b>${s}</b>${TIERS.map(t => `<figure><img src="${L.id}-${t}-${s}.jpg"><figcaption>${t}</figcaption></figure>`).join('')}</div>`).join('')).join('') : '<p>No captures (see report.json).</p>';
  writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset=utf-8><title>Benchmark #26 captures (PROVISIONAL)</title><style>body{font:14px Georgia;background:#222;color:#eee}.row{display:flex;gap:8px;align-items:flex-start}figure{margin:4px;width:48%}img{width:100%}</style><h1>Lane #26 cinematic benchmark \u2014 PROVISIONAL, not accepted</h1><p>Build ${BUILD}. Engineering capture only; Nicholas gives artistic acceptance.</p>${rows}<pre>${JSON.stringify(report.runs.map(r => ({light: r.light, tier: r.tier, perf: r.perf})), null, 1)}</pre>`);
  reap(); await fixture.dispose().catch(() => {}); try { rmSync(profile, {recursive: true, force: true}); } catch {}
  console.log('report', join(out, 'report.json'));
  process.exit(report.error ? 1 : 0);
}
