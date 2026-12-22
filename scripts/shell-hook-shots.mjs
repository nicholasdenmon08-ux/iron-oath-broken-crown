#!/usr/bin/env node
// Lane #60 evidence: the map-shell hook for Gravity's wardrobe flyout, on ONE temporary world (RUN_CLOCK=no, never production).
// Proves: the atlas map is never remounted while the flyout/overlay opens and closes; camera, selection and route come back
// identical; /atlas/live polling continues; with IRON_OATH_MAP_FLYOUT off nothing is mounted.
//   node scripts/shell-hook-shots.mjs --out <scratch dir> [--flag on|off] [--root <checkout>]   (captures stay OUT of the repo)
// --root runs another checkout's server (the "before" build) with this script, so both are captured identically.
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = new URL('..', import.meta.url).pathname;
const root = resolve(arg('root', here)), out = resolve(here, arg('out', 'shell60-out')), PREFIX = arg('flag', 'on'), FLAG = PREFIX === 'on', HOUR = Number(arg('hour', 10));
const CASTLE = 'region-5-p0-c0-f0-fort';
const shots = [];
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-delmont-world-'));
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'delmont-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
  env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'delmont-world-secret-0123456789ab', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', NODE_ENV: 'development', IRON_OATH_MAP_FLYOUT: FLAG ? '1' : ''}});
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
const ATLASU = `const au=()=>performance.getEntriesByType('resource').map(r=>r.name).find(n=>/atlas-client\\.js/.test(n));const A=async()=>(await import(au())).atlasInstance();`;
const run = code => evaluate(`(async()=>{${PRELUDE}${ATLASU}${code}})()`);

const sleepN = sleep;
const shot = async name => { await sleep(500); const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 80}); const f = join(out, PREFIX + '-' + name + '.jpg'); writeFileSync(f, Buffer.from(r.data, 'base64')); return f; };
const report = {flag: PREFIX, startedUtc: new Date().toISOString(), steps: []};
const note = (k, v) => { report.steps.push({k, v}); console.log(k, JSON.stringify(v).slice(0, 700)); return v; };
// one comparable snapshot of the map: identity, camera, selection, route lines, polling counter
const SNAP = `const m=globalThis.__ioAtlasMap,AT=window.IronAtlas;
 const snap=()=>({mapTag:m.__tag??null,container:m.getContainer().__tag??null,center:m.getCenter().toArray().map(x=>+x.toFixed(6)),zoom:+m.getZoom().toFixed(4),bearing:+m.getBearing().toFixed(3),pitch:+m.getPitch().toFixed(3),
  selectedId:AT.saveView().selectedId,card:!!document.querySelector('.ioSheetCard'),cardTitle:document.querySelector('.ioSheetCard h3')?.textContent??null,
  routeActive:(AT.saveView().routeActive?.features??[]).filter(f=>f.geometry.type==='LineString').map(f=>({n:f.geometry.coordinates.length,first:f.geometry.coordinates[0].map(x=>+x.toFixed(4)),last:f.geometry.coordinates.at(-1).map(x=>+x.toFixed(4))})),
  routePreview:(AT.saveView().routePreview?.features??[]).length,selection:(AT.saveView().selection?.features??[]).length,polls:window.__polls??0,removed:!!window.__mapRemoved,hostConnected:AT.host.isConnected,canvasCount:document.querySelectorAll('.maplibregl-canvas').length});`;
const snap = tag => run(SNAP + `return snap();`).then(v => note(tag, v));
const click = sel => run(`const b=$q(${JSON.stringify(sel)});if(!b)return false;b.click();await sleep(700);return true;`);

async function pass(vp, w, h, dpr) {
  await viewport(w, h, dpr); await send('Page.reload'); await sleep(4500);
  await run(`for(let i=0;i<160&&!(window.IronNav&&globalThis.__ioAtlasMap);i++)await sleep(250);await page('Map');for(let i=0;i<120&&!globalThis.__ioAtlasMap;i++)await sleep(250);await sleep(4000);$q('#qaDismiss')?.remove();return !!globalThis.__ioAtlasMap;`);
  const ex = await run(`const e=await api('/exploration');return {location:e.location,journey:e.journey??null,places:e.places.filter(p=>['city','village','fortress'].includes(p.type)).slice(0,40).map(p=>p.id)};`);
  if (!ex.journey) { const dest = ex.places.filter(id => id !== ex.location)[6]; note(vp + ':travel', await run(`await api('/personal-travel',{destination:${JSON.stringify(dest)}});window.dispatchEvent(new CustomEvent('io:travel-changed'));await sleep(2500);return (await api('/exploration')).journey?.destination??null;`)); await advance(1); await run(`window.dispatchEvent(new CustomEvent('io:travel-changed'));await sleep(2500);`); }
  note(vp + ':journeyState', await run(`const e=await api('/exploration');const r=await api('/travel/routes');const l=await api('/atlas/live');return {journey:e.journey??null,routes:(r.routes??[]).map(x=>({kind:x.kind,to:x.to,hasGeometry:!!x.geometry,departed:x.departed,due:x.due,day:x.day})),own:l.items?.filter(i=>i.own).map(i=>({kind:i.kind,motion:!!i.motion}))??null};`));
  note(vp + ':hostPresent', await run(`return {host:!!$q('#ioFlyoutHost'),flyoutRoot:!!$q('[data-wardrobe-flyout]'),anchor:$q('#ioFlyoutHost')?.dataset.anchor??null,flag:await (await fetch('/shell-flags')).json(),flyoutModuleRequested:performance.getEntriesByType('resource').some(r=>/wardrobe-flyout/.test(r.name))};`));
  // instrument: identity tags, poll counter, any map removal
  await run(`const m=globalThis.__ioAtlasMap;m.__tag='map-'+Math.random().toString(36).slice(2);m.getContainer().__tag='ctr-'+m.__tag;window.__polls=0;const f=window.fetch;window.fetch=(u,o)=>{if(String(u).startsWith('/atlas/live'))window.__polls++;return f.call(window,u,o)};const rm=m.remove.bind(m);m.remove=()=>{window.__mapRemoved=true;return rm()};return m.__tag;`);
  note(vp + ':shot', await shot(vp + '-1-map-journey-collapsed'));
  note(vp + ':noticeAck', await run(`const n=$q('#ioNotices');const had=!!n&&!n.hidden;[...(n?.querySelectorAll('button')??[])].forEach(b=>b.click());await sleep(1200);return {had,now:!!n&&!n.hidden};`)); await sleep(1500);
  await snap(vp + ':before');
  const moving = await run(SNAP + `const a=AT.self.position();await sleep(3500);const b=AT.self.position();return {self0:a,self1:b,moved:!!a&&!!b&&(a[0]!==b[0]||a[1]!==b[1])};`);
  note(vp + ':journeyMoving', moving);
  // a selected place + its open card (desktop: reachable beside the card; the hook still restores it)
  const dest = ex.places.filter(id => id !== ex.location)[2];
  if (FLAG) {
    // ---- natural cycle with no card: open collapsed -> panel -> full overlay, wait past one poll interval, close
    await snap(vp + ':beforeCycle');
    note(vp + ':openPanel', await click('.ioFlyBtn')); await sleep(1200); note('shot', await shot(vp + '-2-flyout-open'));
    note(vp + ':openFull', await click('.ioFlyExpand')); await sleep(2500); note('shot', await shot(vp + '-3-full-overlay'));
    await sleep(17000);
    await snap(vp + ':duringOverlay');
    note(vp + ':closeFull', await click('.ioFlyModalClose'));
    await snap(vp + ':afterOverlayClose'); note(vp + ':closePanel', await click('.ioFlyClose')); await sleep(800);
    note('shot', await shot(vp + '-4-closed-map-back'));
    await snap(vp + ':afterCycle');
    note(vp + ':reopen', await click('.ioFlyBtn')); await sleep(1200); note('shot', await shot(vp + '-5-reopened'));
    await click('.ioFlyClose'); await sleep(600);
    // ---- restore proof: place card open + a route preview + a moved camera, then disturb the map while the overlay is up
    note(vp + ':select', await run(`window.IronAtlas.focusPlace(${JSON.stringify(dest)});for(let i=0;i<80&&!$q('.ioKitSheet .ioInspect');i++)await sleep(200);await sleep(1800);return !!$q('.ioKitSheet .ioInspect');`));
    await snap(vp + ':cardBefore');
    note('shot', await shot(vp + '-6-card-with-flyout'));
    note(vp + ':cardGeometry', await run(`const r=e=>{const b=e?.getBoundingClientRect();return b?[Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]:null};const o=(a,b)=>!!a&&!!b&&a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];const c=r($q('.ioSheetCard')),f=r($q('.ioFlyRoot>*')),nav=r($q('.ioBottom'));return {card:c,flyout:f,nav,overlapCardFlyout:o(c,f),flyoutOverNav:o(f,nav),flyoutBtnVisibility:$q('.ioFlyBtn')?getComputedStyle($q('.ioFlyBtn')).visibility:null,hostZ:getComputedStyle($q('#ioFlyoutHost')).zIndex};`));
    const reach = await run(`const b=$q('.ioFlyBtn');if(!b)return {};const r=b.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {btnReachable:b.contains(t)||t===b};`);
    note(vp + ':flyoutReachableWithCard', reach);
    // drive the overlay through the hook directly (the card scrim covers the phone button), disturb, restore
    note(vp + ':hookRoundTrip', await run(SNAP + `const before=snap();const v=window.IronShell.saveView();$q('.ioSheetX')?.click();await sleep(500);
      m.jumpTo({center:[m.getCenter().lng+1.5,m.getCenter().lat-1],zoom:m.getZoom()-1,bearing:30,pitch:20});m.getSource('io-route-preview')?.setData({type:'FeatureCollection',features:[]});m.getSource('io-selected')?.setData({type:'FeatureCollection',features:[]});await sleep(600);
      const disturbed=snap();window.IronShell.restoreView(v);await sleep(900);const after=snap();
      return {before,disturbed,after,sameCamera:JSON.stringify([before.center,before.zoom,before.bearing,before.pitch])===JSON.stringify([after.center,after.zoom,after.bearing,after.pitch]),sameSelection:before.selectedId===after.selectedId&&before.card===after.card&&before.cardTitle===after.cardTitle,sameMap:before.mapTag===after.mapTag&&before.container===after.container};`));
    note('shot', await shot(vp + '-7-restored-after-disturb'));
    await run(`$q('.ioSheetX')?.click();await sleep(400)`);
  } else {
    note(vp + ':flagOff', await run(`return {host:!!$q('#ioFlyoutHost'),root:!!$q('[data-wardrobe-flyout]'),moduleRequested:performance.getEntriesByType('resource').some(r=>/wardrobe-flyout/.test(r.name)),shellApi:Object.keys(window.IronShell??{}),flag:await (await fetch('/shell-flags')).json()};`));
    note('shot', await shot(vp + '-1-flag-off-map'));
  }
  await snap(vp + ':final');
}
try {
  await viewport(1440, 900, 1);
  await send('Page.navigate', {url: base + '/'}); await sleep(2500);
  note('join', await run(`$q('#openWorld')?.click();await sleep(400);$q('#name').value='QA Reader';$q('#dynasty').value='Quillmere';$q('#homeland').value='region-0';$q('#enter').click();
    for(let i=0;i<60&&!$q('.ioRail .ioDest, nav button');i++)await sleep(250);await sleep(1500);for(let i=0;i<20&&!$q('.ioRecoveryKey');i++)await sleep(200);[...$a('.ioKitSheet button')].find(b=>b.textContent==='I have saved it')?.click();const s=await api('/state');return {region:s.region.name,day:s.day};`));
  await advance(3);
  await pass('desktop', 1440, 900, 1);
  await pass('phone', 390, 844, 2);
} catch (e) { note('error', String(e.message ?? e)); }
finally {
  const failures = [];
  if (process.argv.includes('--assert')) {
    const S = k => report.steps.find(s => s.k === k)?.v;
    const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) failures.push(what + ': ' + JSON.stringify(a).slice(0, 200) + ' != ' + JSON.stringify(b).slice(0, 200)); };
    const cam = s => [s.center, s.zoom, s.bearing, s.pitch];
    for (const vp of ['desktop', 'phone']) {
      if (FLAG) {
        const b = S(vp + ':beforeCycle'), d = S(vp + ':duringOverlay'), a = S(vp + ':afterCycle'), rt = S(vp + ':hookRoundTrip'), g = S(vp + ':cardGeometry');
        if (!b || !a || !d || !rt || !g) { failures.push(vp + ': missing steps'); continue; }
        eq([b.mapTag, b.container, b.canvasCount], [a.mapTag, a.container, 1], vp + ' map identity');
        if (a.removed || d.removed || !a.hostConnected) failures.push(vp + ' map removed/detached');
        eq(cam(a), cam(b), vp + ' camera'); eq([a.selectedId, a.card], [b.selectedId, b.card], vp + ' selection'); eq(a.routeActive, b.routeActive, vp + ' route');
        if (!(b.routeActive.length > 0)) failures.push(vp + ' no active journey route drawn');
        if (!(d.polls > b.polls)) failures.push(vp + ' polling did not continue (' + b.polls + ' -> ' + d.polls + ')');
        eq([rt.sameCamera, rt.sameSelection, rt.sameMap], [true, true, true], vp + ' hook round trip');
        eq(rt.after.routePreview, rt.before.routePreview, vp + ' route preview restored');
        eq(rt.after.selection, rt.before.selection, vp + ' selection ring restored');
        if (JSON.stringify(cam(rt.disturbed)) === JSON.stringify(cam(rt.before))) failures.push(vp + ' disturbance did not move the camera (test is vacuous)');
        if (g.overlapCardFlyout && g.flyoutBtnVisibility !== 'hidden') failures.push(vp + ' flyout collides with the place card');
        if (g.flyoutOverNav) failures.push(vp + ' flyout over the nav bar');
        eq(S(vp + ':hostPresent').anchor, vp === 'desktop' ? 'dock' : 'sheet', vp + ' anchor');
      } else {
        const o = S(vp + ':flagOff'); eq([o.host, o.root, o.moduleRequested, o.flag.mapFlyout], [false, false, false, false], vp + ' flag off');
      }
    }
    report.assertions = {failures};
    console.log(failures.length ? 'ASSERTIONS FAILED\n' + failures.join('\n') : 'ASSERTIONS PASSED');
  }
  report.endedUtc = new Date().toISOString(); report.console = log.slice(0, 30);
  writeFileSync(join(out, PREFIX + '-report.json'), JSON.stringify(report, null, 1));
  try { ws.close(); } catch {}
  chrome.kill('SIGKILL'); server.kill('SIGTERM');
  if (serverErr && /Error/.test(serverErr)) console.error(serverErr.slice(-1500));
  await sleep(800); rmSync(dir, {recursive: true, force: true}); rmSync(profile, {recursive: true, force: true});
  process.exit(failures.length ? 1 : 0);
}
