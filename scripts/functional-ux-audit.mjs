#!/usr/bin/env node
// #21 functional UX audit: presses every safe visible control on every page of the core areas (travel, settlement,
// household, market, social, military, plus the rest with --all) in an isolated local world, watches the network
// and the screen, and classifies each control:
//   works          visible result (an in-place outcome, a dialog, a route change, a scene/panel update) after a
//                  server answer, or a view change that needs none
//   dead           nothing was sent and nothing changed
//   silent         the server accepted a change and the player was shown nothing
//   fake           success was claimed although nothing was sent to the server
//   swallowed      the server refused (or the page threw) and the player was shown nothing
//   unavailable    enabled, pressed, then refused with a reason (should have been disabled with the rule)
//   deadend        it opened a dialog/page with no Back or Close
// Each row also records the layer (backend route exists / accessible in the UI) and the area.
//
//   node scripts/functional-ux-audit.mjs [--root DIR] [--out DIR] [--width 1440 --height 900] [--max 30] [--all] [--gpu yes] [--shots PREFIX]
// Isolated world only: the harness runs server.js on 127.0.0.1 with a temporary world file and the QA clock.
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : (i > 0 ? 'yes' : d); };
const root = arg('root', new URL('..', import.meta.url).pathname);
const width = Number(arg('width', 1440)), height = Number(arg('height', 900));
const out = arg('out', join(tmpdir(), 'iron-ux21-' + width + 'x' + height + '-' + Date.now()));
const maxPer = Number(arg('max', 30)), all = arg('all', 'no') !== 'no', gpu = arg('gpu', 'no') !== 'no';
const shotsDir = arg('shots', null);
mkdirSync(out, {recursive: true}); if (shotsDir) mkdirSync(shotsDir, {recursive: true});

export const AREA = {
  'Map': 'travel', 'Conservation': 'travel',
  'Daily life': 'settlement', 'People of the realm': 'social',
  'Market': 'market', 'Estates and commerce': 'market', 'Guilds & contracts': 'market', 'Professions': 'market', 'Family settlements and workshops': 'market',
  'Family': 'household', 'Estates': 'household', 'Health & gear': 'household', 'Life': 'household', 'Overview': 'household', 'Service': 'household',
  'Dynastic marriage': 'social', 'Feasts and hospitality': 'social', 'Fealty': 'social', 'Pending decisions': 'social',
  'Military': 'military', 'Campaigns': 'military', 'Fleet and ports': 'military', 'Independent fleets': 'military',
};
// Never press what ends the session or is irreversible for the test household; never answer account security.
const UNSAFE = /sign out|log out|delete|abdicate|renounce|disinherit|break|declare war|rebellion|exile|confiscate|end (?:this )?life|surrender|leave the world|transfer the crown|retire|recovery|security|sign-in|vote for removal|disband|dismiss|divorce|abandon/i;

const h = await startHarness({root, width, height, chrome: arg('chrome', undefined), gpu});
const report = {root, viewport: [width, height], rows: [], pages: [], shots: []};
const shot = async name => { if (!shotsDir) return; const f = join(shotsDir, name + '.png'); await h.shot(f); report.shots.push(f); };

// network watcher (POSTs and their status) installed once per page load
const NET = `if(!window.__uxNetOn){window.__uxNetOn=1;window.__uxNet=[];const f0=window.fetch;window.fetch=async(u,o)=>{const m=(o?.method??'GET').toUpperCase();const rec={url:String(u).replace(location.origin,''),method:m,status:0};if(m==='POST')window.__uxNet.push(rec);try{const r=await f0(u,o);rec.status=r.status;return r}catch(e){rec.status=-1;throw e}};addEventListener('unhandledrejection',e=>{(window.__uxErr??=[]).push(String(e.reason?.message??e.reason).slice(0,160))});addEventListener('error',e=>{(window.__uxErr??=[]).push(String(e.message).slice(0,160))});}`;

async function pageControls(pageName) {
  return h.run(`${NET}const sec=await page(${JSON.stringify(pageName)});window.scrollTo(0,0);await sleep(${['Map', 'Daily life'].includes(pageName) ? 3000 : 500});
    const vis=b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&!b.closest('[hidden]')};
    const back=[...$a('.ioCrumb button,.ioTop button,.ioBottom button')].some(b=>/back/i.test(b.getAttribute('aria-label')??b.textContent)&&vis(b));
    const rows=[...sec.querySelectorAll('button')].filter(vis).map(b=>({label:(b.getAttribute('aria-label')||b.textContent||'').replace(/\\s+/g,' ').trim().slice(0,100),disabled:b.disabled,reason:b.title||'',bare:b.parentElement===sec||b.parentElement?.tagName==='DETAILS'}));
    return {back,rows};`);
}

async function press(pageName, label, nth) {
  return h.run(`${NET}const sec=await page(${JSON.stringify(pageName)});await sleep(${pageName === 'Daily life' ? 1500 : 350});
    const vis=b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&!b.closest('[hidden]')};
    const same=[...sec.querySelectorAll('button')].filter(vis).filter(x=>(x.getAttribute('aria-label')||x.textContent||'').replace(/\\s+/g,' ').trim().slice(0,100)===${JSON.stringify(label)});
    const b=same[${nth}]??same[0];if(!b)return {outcome:'gone'};if(b.disabled)return {outcome:'disabled'};
    b.scrollIntoView({block:'center'});await sleep(120);
    window.__uxNet.length=0;window.__uxErr=[];const st=$q('#status');st.textContent='';
    const hash=location.hash,sheets=$a('.ioKitSheet').length,toasts=new Set($a('.ioToast')),outcomes=new Set($a('.ioOutcome')),scene=new Set($a('.ioTownDone,.ioTownError'));
    const s0=JSON.stringify([window.__ioLastState?.actor,window.__ioLastState?.actionJournal?.[0]]);let muts=0;const mo=new MutationObserver(l=>{muts+=l.length});mo.observe(sec,{subtree:true,childList:true,characterData:true});
    const t0=performance.now();b.click();let seen=null,text='',pendingSeen=false;
    for(let i=0;i<60;i++){await sleep(150);if(b.getAttribute('aria-busy')==='true'||b.classList.contains('ioPending'))pendingSeen=true;
      const busy=b.isConnected&&b.getAttribute('aria-busy')==='true';
      if($a('.ioKitSheet').length>sheets){seen='dialog';break;}
      const o=$a('.ioOutcome').find(x=>!outcomes.has(x)&&!x.closest('[hidden]'));if(o&&!busy){seen=o.classList.contains('err')?'outcome-err':'outcome-ok';text=o.textContent;break;}
      const t=$a('.ioToast').find(x=>!toasts.has(x));if(t&&!busy){seen=t.classList.contains('ioToastErr')?'toast-err':'toast-ok';text=t.textContent;break;}
      if(st.textContent.trim()&&!busy){seen='status';text=st.textContent;break;}
      if(location.hash!==hash){seen='route';text=location.hash;break;}
      const sc=$a('.ioTownDone,.ioTownError').find(x=>!scene.has(x));if(sc){seen=sc.classList.contains('ioTownError')?'scene-err':'scene-ok';text=sc.textContent;break;}
      if(i>12&&!busy&&!window.__uxNet.some(r=>!r.status))break;}
    await sleep(500);mo.disconnect();
    let closer=null;if(seen==='dialog'){const sh=$a('.ioKitSheet').at(-1);text=sh.querySelector('h3')?.textContent??'';closer=!!sh.querySelector('.ioSheetX')||[...sh.querySelectorAll('button')].some(x=>/^(close|cancel|back)$/i.test(x.textContent.trim()));}
    const s1=JSON.stringify([window.__ioLastState?.actor,window.__ioLastState?.actionJournal?.[0]]);
    const net=[...window.__uxNet];const errs=[...(window.__uxErr??[])];
    // the result must still be on screen after the re-render (or in a dialog)
    const persisted=seen?.startsWith('outcome')?!!$a('.ioOutcome').find(x=>!x.closest('[hidden]')):null;
    $a('.ioKitSheet .ioSheetX').forEach(x=>x.click());$a('.ioToast').forEach(t=>t.remove());
    return {seen,text:text.replace(/\\s+/g,' ').slice(0,220),closer,posts:net.length,failed:net.filter(r=>r.status>=400||r.status<0).length,net:net.map(r=>r.url+' '+r.status).slice(0,4),errs,changed:s0!==s1,muts,pendingSeen,persisted,ms:Math.round(performance.now()-t0)};`).catch(e => ({seen: null, exception: e.message.slice(0, 160)}));
}

export function classify(r) {
  if (r.outcome === 'gone' || r.outcome === 'disabled') return null;
  if (r.exception) return 'swallowed';
  const visibleErr = ['outcome-err', 'toast-err', 'status', 'scene-err'].includes(r.seen);
  const visibleOk = ['outcome-ok', 'toast-ok', 'scene-ok'].includes(r.seen);
  if (r.seen === 'dialog') return r.closer ? 'works' : 'deadend';
  if (r.seen === 'route') return 'works';
  if (visibleErr) return 'unavailable';
  if (visibleOk) return r.posts > 0 && !r.failed ? 'works' : r.posts === 0 && /done|success|accepted|on the way|completed/i.test(r.text) ? 'fake' : r.failed ? 'swallowed' : 'works';
  if (r.failed || r.errs?.length) return 'swallowed';
  if (r.posts > 0) return 'silent';
  return r.muts > 0 ? 'works' : 'dead';
}

try {
  const who = await joinAsNewPlayer(h);
  console.log('joined', JSON.stringify(who));
  await h.advance(2); await h.run(`await refresh();`);
  const pages = await h.run(`return window.IronNav.routes.map(r=>r.page).filter(p=>$a('main > section').some(s=>s.dataset.page===p));`);
  const todo = pages.filter(p => all || AREA[p]);
  for (const pageName of todo) {
    const area = AREA[pageName] ?? 'other';
    const {back, rows} = await pageControls(pageName);
    report.pages.push({page: pageName, area, back, controls: rows.length});
    await shot(width + '-' + pageName.replace(/\W+/g, '-').toLowerCase());
    const counts = new Map();
    let pressed = 0; const shapes = new Map();
    // repeated controls of one shape ("<place> · Travel", "Speak with <name>", "Map marker") are sampled twice, not all
    const shape = l => { const t = l.replace(/^.*?( · | — )/, '$1'), i = t.indexOf(' '); return i < 0 ? t : t.slice(0, i) + t.slice(i).replace(/\b[A-Z][a-z]+(?: [A-Z][a-z]+)*\b/g, 'N').replace(/\d+/g, '#'); };
    for (const c of rows) {
      const nth = counts.get(c.label) ?? 0; counts.set(c.label, nth + 1);
      if (c.disabled) { report.rows.push({page: pageName, area, label: c.label, cls: c.reason ? 'disabled-reason' : 'disabled-silent', reason: c.reason, bare: c.bare}); continue; }
      const sh = shape(c.label); shapes.set(sh, (shapes.get(sh) ?? 0) + 1);
      if (!c.label || UNSAFE.test(c.label) || /→$/.test(c.label) || pressed >= maxPer || shapes.get(sh) > 2) { report.rows.push({page: pageName, area, label: c.label, cls: 'not-pressed', bare: c.bare}); continue; }
      pressed++;
      await sleep(900); // human pacing (the server allows 60 requests a minute)
      const r = await press(pageName, c.label, nth);
      const cls = classify(r);
      if (!cls) { report.rows.push({page: pageName, area, label: c.label, cls: 'not-pressed', note: r.outcome}); continue; }
      report.rows.push({page: pageName, area, label: c.label, cls, bare: c.bare, ...r});
      console.log(cls.padEnd(11), pageName.slice(0, 22).padEnd(22), c.label.slice(0, 50).padEnd(50), (r.seen ?? '-'), r.posts ? r.net.join(',') : '', (r.text ?? '').slice(0, 70));
      if (shotsDir && ['outcome-ok', 'outcome-err'].includes(r.seen) && report.shots.length < 40) await shot(width + '-result-' + pageName.replace(/\W+/g, '-').toLowerCase() + '-' + pressed);
    }
  }
} catch (e) { console.error('audit aborted:', e); report.error = String(e.stack ?? e); }
finally {
  const sum = {};
  for (const r of report.rows) { (sum[r.area] ??= {})[r.cls] = (sum[r.area][r.cls] ?? 0) + 1; (sum.all ??= {})[r.cls] = (sum.all[r.cls] ?? 0) + 1; }
  report.summary = sum;
  report.console = h.log.slice(-40);
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  const err = await h.close();
  if (err.trim()) console.log('server stderr:', err.slice(-600));
  console.log('summary', JSON.stringify(sum));
  console.log('pages without Back:', report.pages.filter(p => !p.back).map(p => p.page).join(', ') || 'none');
  console.log('report', join(out, 'report.json'));
}
