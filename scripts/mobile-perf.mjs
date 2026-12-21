#!/usr/bin/env node
// Mobile performance check of the main game UI (mobile.html) at phone emulation (lane qa32).
// Isolated server + headless Chrome (scripts/lib/browser-harness.mjs: temp world, QA clock, never production).
// Emulates a 390x844 phone with 4x CPU throttling and measures: navigation timing, first/largest contentful
// paint, long tasks, JS heap, DOM size and transfer per page, plus a screenshot of each page visited.
//   HEAVY_LABEL="mobile perf" zsh scripts/heavy.sh node scripts/mobile-perf.mjs [--out DIR] [--cpu 4]
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = arg('root', new URL('..', import.meta.url).pathname), cpu = Number(arg('cpu', 4));
const out = arg('out', join(tmpdir(), 'iron-mobile-perf-' + Date.now()));
mkdirSync(out, {recursive: true});
const PAGES = ['Overview', 'Daily life', 'Map', 'Market', 'Military', 'Family'];
// Installed before any page script: paint, LCP and long-task observers that survive until read.
const OBSERVE = `window.__perf={lcp:0,long:[],cls:0};try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__perf.lcp=Math.max(window.__perf.lcp,e.startTime)}).observe({type:'largest-contentful-paint',buffered:true});}catch{}
try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__perf.long.push({t:Math.round(e.startTime),d:Math.round(e.duration)})}).observe({type:'longtask',buffered:true});}catch{}
try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__perf.cls+=e.value}).observe({type:'layout-shift',buffered:true});}catch{}`;
const READ = `const n=performance.getEntriesByType('navigation')[0]??{},p=Object.fromEntries(performance.getEntriesByType('paint').map(e=>[e.name,Math.round(e.startTime)]));
const res=performance.getEntriesByType('resource');const kb=x=>Math.round(x/1024);
return {dcl:Math.round(n.domContentLoadedEventEnd??0),load:Math.round(n.loadEventEnd??0),fcp:p['first-contentful-paint']??null,lcp:Math.round(window.__perf?.lcp??0),
cls:Math.round((window.__perf?.cls??0)*1000)/1000,longTasks:(window.__perf?.long??[]).length,longTaskMs:(window.__perf?.long??[]).reduce((s,x)=>s+x.d,0),maxLongTask:Math.max(0,...(window.__perf?.long??[]).map(x=>x.d)),
heapMb:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576*10)/10:null,dom:document.getElementsByTagName('*').length,requests:res.length,transferKb:kb(res.reduce((s,r)=>s+(r.transferSize||0),0)),
decodedKb:kb(res.reduce((s,r)=>s+(r.decodedBodySize||0),0)),biggest:res.sort((a,b)=>(b.decodedBodySize||0)-(a.decodedBodySize||0)).slice(0,5).map(r=>({url:r.name.replace(location.origin,''),kb:kb(r.decodedBodySize||0)})),
overflowX:document.documentElement.scrollWidth>innerWidth+1};`;

const h = await startHarness({root, width: 390, height: 844, chrome: arg('chrome', undefined)});
const report = {device: '390x844 phone, touch, DPR1', cpuThrottle: cpu, startedAt: new Date().toISOString(), steps: [], shots: []};
try {
  await h.send('Emulation.setCPUThrottlingRate', {rate: cpu});
  await h.send('Page.addScriptToEvaluateOnNewDocument', {source: OBSERVE});
  // cold load of the sign-in screen
  const t0 = Date.now(); await h.send('Page.navigate', {url: h.base + '/'}); await sleep(4000);
  report.coldLoad = {wallMs: Date.now() - t0, ...(await h.run(READ))};
  report.shots.push(await h.shot(join(out, 'mobile-00-signin.png')));
  report.player = await joinAsNewPlayer(h, 'Perf Rider');
  await sleep(1500);
  report.afterJoin = await h.run(READ);
  report.shots.push(await h.shot(join(out, 'mobile-01-after-join.png')));
  for (const [i, name] of PAGES.entries()) {
    const before = await h.run(`return {long:(window.__perf?.long??[]).length,heap:performance.memory?.usedJSHeapSize??0}`);
    const t = Date.now();
    let ok = true, err = null;
    try { await h.run(`await page(${JSON.stringify(name)});await sleep(2500);window.scrollTo(0,0);`); } catch (e) { ok = false; err = e.message; }
    const r = await h.run(READ);
    const step = {page: name, ok, err, wallMs: Date.now() - t, newLongTasks: r.longTasks - before.long, heapMb: r.heapMb, dom: r.dom, requests: r.requests, transferKb: r.transferKb, overflowX: r.overflowX};
    report.steps.push(step); console.error(JSON.stringify(step));
    report.shots.push(await h.shot(join(out, `mobile-${String(i + 2).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z]+/g, '-')}.png`)));
  }
  // soak the UI a little: advance 5 world days with the page open and watch the heap
  for (let d = 0; d < 5; d++) { await h.advance(1); await h.run(`await refresh?.();await sleep(1200);`).catch(() => {}); }
  report.afterFiveDays = await h.run(READ);
  report.consoleLog = h.log.slice(0, 40);
} catch (e) { report.fatal = String(e.stack ?? e); }
finally {
  report.serverErr = (await h.close()).slice(-1500);
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify({out, cold: report.coldLoad, afterJoin: report.afterJoin && {...report.afterJoin, biggest: undefined}, steps: report.steps, afterFiveDays: report.afterFiveDays && {heapMb: report.afterFiveDays.heapMb, dom: report.afterFiveDays.dom, longTasks: report.afterFiveDays.longTasks}, exceptions: report.consoleLog, fatal: report.fatal}));
}
