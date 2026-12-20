#!/usr/bin/env node
// Side-by-side comparison images (before | after, or any set of panels) composed in headless Chrome, so no
// image library is needed. Each panel is labelled. Usage:
//   node scripts/compare-shots.mjs OUT.jpg "Label A=path/a.jpg" "Label B=path/b.jpg" [--width 1600] [--title "..."]
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const width = Number(opt('width') ?? 1600), title = opt('title') ?? '';
const [out, ...panels] = args;
if (!out || panels.length < 2) { console.error('usage: compare-shots.mjs OUT.jpg "Label=path" "Label=path" ...'); process.exit(2); }
const chromePath = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const items = panels.map(p => { const i = p.indexOf('='); const file = resolve(p.slice(i + 1)); return {label: p.slice(0, i), src: 'data:image/jpeg;base64,' + readFileSync(file).toString('base64')}; });
const esc = s => s.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));
const html = `<!doctype html><body style="margin:0;background:#14110d;font:600 22px Georgia,serif;color:#f1e6cc">${title ? `<div style="padding:14px 18px 0">${esc(title)}</div>` : ''}<div id="g" style="display:flex;gap:12px;padding:14px 18px 18px;align-items:flex-start">${items.map(it => `<figure style="margin:0;flex:1"><figcaption style="padding:0 0 8px">${esc(it.label)}</figcaption><img src="${it.src}" style="width:100%;display:block;border:1px solid #5a4a30"></figure>`).join('')}</div></body>`;
const dir = mkdtempSync(join(tmpdir(), 'iron-compare-')), page = join(dir, 'c.html'); writeFileSync(page, html);
const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const port = l.address().port; await new Promise(r => l.close(r));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + join(dir, 'p'), '--no-first-run', 'about:blank'], {stdio: 'ignore'});
try {
  let t; for (let i = 0; i < 80 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'); } catch {} if (!t) await sleep(250); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let seq = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({id, method, params})); });
  await send('Emulation.setDeviceMetricsOverride', {width, height: 800, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: 'file://' + page}); await sleep(1500);
  const h = (await send('Runtime.evaluate', {expression: 'document.body.scrollHeight', returnByValue: true})).result.value;
  await send('Emulation.setDeviceMetricsOverride', {width, height: h, deviceScaleFactor: 1, mobile: false}); await sleep(400);
  const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 84});
  writeFileSync(out, Buffer.from(r.data, 'base64')); console.log('wrote', out); ws.close();
} finally { chrome.kill(); await sleep(300); rmSync(dir, {recursive: true, force: true}); }
