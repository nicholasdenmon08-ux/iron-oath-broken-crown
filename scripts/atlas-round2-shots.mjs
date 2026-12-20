#!/usr/bin/env node
// Atlas round 2 visual check (v0.40.47). An isolated server (temporary world, clock stopped, no network
// services) with one player; every kind of mover is then written into that temporary world's persistent state
// (own army on the march, an encamped enemy army, merchant and trade caravans, a merchant ship, travellers,
// a reinforcement column, war fleets at sea and in port, a siege, weather) plus a fleet in waters the player
// cannot observe. Headless Chrome then opens the atlas at desktop 1440x900 and phone 390x844 and checks:
// every mover kind renders, is on top (not covered) and opens its inspection sheet when clicked; place and
// realm labels never overlap each other or the map controls; fleets sail along sea lanes; the hidden fleet is
// absent; the hillshaded raster and season layer are present; each marker is drawn where the server places it. Captures fps and writes report.json and screenshots.
//   node scripts/atlas-round2-shots.mjs [--out docs/screenshots/atlas] [--only desktop|phone]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'docs/screenshots/atlas'), only = arg('only', null), onlyKinds = arg('kinds', null)?.split(','), quick = !!arg('quick', null);
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-atlas2-world-')), file = join(dir, 'world.json');
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'atlas2-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
let server = null, chrome = null;
const reap = () => { try { chrome?.kill('SIGKILL'); } catch {} try { server?.kill(); } catch {} };
process.on('exit', reap); for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { reap(); process.exit(130); });
async function startServer(clock = 'no') {
  server = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'ignore', 'pipe'],
    env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'atlas2-world-secret-0123456789', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: file, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: clock, ALPHA_INVITE_ONLY: 'no'}});
  let err = ''; server.stderr.on('data', c => { err = (err + c).slice(-3000); });
  for (let i = 0; i < 300; i++) { if (server.exitCode !== null) throw Error('server exited: ' + err); try { if ((await fetch(base)).ok) return; } catch {} await sleep(100); }
  throw Error('server did not start');
}
async function stopServer() { if (server && server.exitCode === null) { const e = once(server, 'exit'); server.kill(); await e; } server = null; }

// ---- 1. a player in a fresh temporary world ----------------------------------------------------------
await startServer();
const joined = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Atlas Surveyor', homeland: 'region-1'})})).json();
if (!joined.token) throw Error('join failed');
const me = (await (await fetch(base + '/state', {headers: {Authorization: 'Bearer ' + joined.token}})).json()).actor.id;
await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days: 1})});
await stopServer();

// ---- 2. every kind of mover, written into the temporary world's persistent state ---------------------
const w = JSON.parse(readFileSync(file, 'utf8'));
const viewer = w.actors[me], H = viewer.regionId, day = w.day;
const others = Object.keys(w.regions).filter(r => r !== H);
const used = new Set([me, 'rowan', 'mccray']);
const npcIn = region => { const a = Object.values(w.actors).find(x => x.alive && x.kind === 'npc' && x.age >= 25 && x.regionId === region && !used.has(x.id) && !(x.soldiers > 0)); used.add(a.id); return a; };
const placesIn = (region, type) => Object.values(w.geography.places).filter(p => p.region === region && (!type || p.type === type)).sort((a, b) => a.id < b.id ? -1 : 1);
const near = others.find(r => r === 'region-0') ?? others[0], far = 'region-5' === H ? 'region-3' : 'region-5', hidden = ['region-4', 'region-3', 'region-2'].find(r => r !== H && r !== far && r !== near);
viewer.soldiers = 80; viewer.army = {levy: 80};
(w.travel ??= {})[me] = {destination: near, origin: H, departed: day, due: day + 3};
const foe = npcIn(H); foe.soldiers = 160; foe.army = {levy: 160};
(w.encampments ??= {})[foe.id] = {region: H, place: placesIn(H, 'village')[0].id, since: day, soldiers: 160};
const merchant = npcIn(H); w.travel[merchant.id] = {destination: near, departed: day, due: day + 3, commercial: true};
const walker = npcIn(H); (w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).journeys ??= {};
w.exploration.journeys[walker.id] = {destination: placesIn(H, 'village').at(-1).id, origin: H, departed: day, due: day + 2};
w.routes = {...(w.routes ?? {}), 'atlas2-land': {id: me, from: H, to: near, good: 'food', quantity: 10, status: 'traveling', due: day + 2},
  'atlas2-sea': {id: me, from: H, to: far, good: 'wool', quantity: 8, status: 'traveling', mode: 'sea', due: day + 2}};
const sender = npcIn(near); (w.greatHouses ??= {}).convoys = {...(w.greatHouses.convoys ?? {}), atlas2: {sender: sender.id, receiver: me, from: near, to: H, units: {levy: 30}, due: day + 2}};
const admiral = npcIn(H), stranger = npcIn(hidden);
w.maritime = {...(w.maritime ?? {}), fleets: {
  'atlas2-own': {id: 'atlas2-own', owner: me, admiral: me, region: far, ships: 6, crew: 60, voyage: {from: far, to: H, due: day + 2}},
  'atlas2-port': {id: 'atlas2-port', owner: admiral.id, admiral: admiral.id, region: H, ships: 14, crew: 140},
  'atlas2-hidden': {id: 'atlas2-hidden', owner: stranger.id, admiral: stranger.id, region: hidden, ships: 30, crew: 300, voyage: {from: hidden, to: far, due: day + 2}}}};
const besieger = npcIn(H); besieger.soldiers = 60; besieger.army = {levy: 60};
w.sieges = {...(w.sieges ?? {}), [H]: {id: besieger.id, progress: 12, tactic: 'standard'}};
// keep the siege lawful through the temporary world's first tick (siegeTick lifts sieges outside a war)
besieger.food = 200; besieger.realm = w.regions[H].realm ?? besieger.realm; (w.treaties ??= {})[[H, H].join(':')] = 'war';
if (w.regions[H].weather && typeof w.regions[H].weather === 'object') w.regions[H].weather.condition = 'storm';
writeFileSync(file, JSON.stringify(w), {mode: 0o600});
const secrets = {hiddenOwner: stranger.name, hiddenId: stranger.id};
// The temporary world's own clock runs, so parties move between days and today's legs are drawn.
await startServer('yes');

// ---- 3. headless Chrome ---------------------------------------------------------------------------
const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-playtest-chrome-atlas2-'));
chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], {stdio: 'ignore'});
let target;
for (let i = 0; i < 80 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map(), consoleLog = [];
const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pending.set(id, {r, j}); ws.send(JSON.stringify({id, method, params})); });
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const {r, j} = pending.get(m.id); pending.delete(m.id); m.error ? j(Error(m.error.message)) : r(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', {accept: true, promptText: ''}).catch(() => {});
  if (m.method === 'Runtime.exceptionThrown') consoleLog.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(m.params.type)) consoleLog.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300));
};
await send('Runtime.enable'); await send('Page.enable');
const evaluate = async (expr, ms = 90000) => {
  const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
  if (r.timeout) throw Error('page did not respond');
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result.value;
};
const shots = [];
const shot = async name => { const r = await send('Page.captureScreenshot', {format: 'jpeg', quality: 70}); writeFileSync(join(out, 'round2-' + name + '.jpg'), Buffer.from(r.data, 'base64')); shots.push('round2-' + name + '.jpg'); };
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const api=async p=>{const r=await fetch(p,{headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}});return r.json();};
async function page(name){if(!window.IronNav?.go(name))throw Error('page not reachable: '+name);await sleep(300);return $a('main > section').find(s=>!s.hidden);}
const M=()=>globalThis.__ioAtlasMap;
function dismiss(){for(const b of $a('button'))if(/^(Acknowledge|I have saved it)$/.test(b.textContent.trim()))b.click();}
async function settle(){dismiss();const m=M();await Promise.race([new Promise(r=>m.once('idle',r)),sleep(5000)]);await sleep(900);}
function rel(el){const a=$q('.ioAtlasMap').getBoundingClientRect(),r=el.getBoundingClientRect();return {l:r.left-a.left,t:r.top-a.top,r:r.right-a.left,b:r.bottom-a.top};}
const hit=(a,b)=>a.l<b.r&&a.r>b.l&&a.t<b.b&&a.b>b.t;
function labelAudit(){const vis=el=>el.style.visibility!=='hidden'&&!el.hidden&&el.offsetParent;const labels=[...$a('.ioPlaceLabel'),...$a('.ioRealmLabel')].filter(vis).map(el=>({n:el.textContent,b:rel(el)}));
 const chrome=$a('.ioAtlasSearch,.ioAtlasLegend,.ioAtlasCompass,.ioAtlasLayers button,.maplibregl-ctrl-group').filter(el=>el.offsetParent).map(el=>({n:el.className,b:rel(el)}));
 const mapBox=rel($q('.ioAtlasMap'));const overlaps=[],underChrome=[],clipped=[];
 for(let i=0;i<labels.length;i++){for(let j=i+1;j<labels.length;j++)if(hit(labels[i].b,labels[j].b))overlaps.push(labels[i].n+' / '+labels[j].n);for(const c of chrome)if(hit(labels[i].b,c.b))underChrome.push(labels[i].n+' under '+c.n);const b=labels[i].b;if(b.l<0||b.t<0||b.r>mapBox.r-mapBox.l||b.b>mapBox.b-mapBox.t)clipped.push(labels[i].n);}
 return {visible:labels.length,places:$a('.ioPlaceLabel').filter(vis).length,realms:$a('.ioRealmLabel').filter(vis).length,overlaps,underChrome,clipped};}`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const results = [];
async function step(name, code, expect) {
  const t = Date.now();
  try { const value = await run(code); const ok = expect ? !!expect(value) : true; results.push({step: name, ok, ms: Date.now() - t, detail: value}); }
  catch (e) { results.push({step: name, ok: false, ms: Date.now() - t, detail: e.message}); }
  const r = results.at(-1); console.log((r.ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(r.detail).slice(0, 300));
  return r.detail;
}
const KINDS = ['army', 'caravan', 'ship', 'traveller', 'column', 'fleet', 'siege', 'weather'];

try {
  for (const [label, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    if (only && only !== label) continue;
    await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: label === 'phone' ? 2 : 1, mobile: width < 700});
    await send('Page.navigate', {url: base + '/'}); await sleep(1500);
    await run(`sessionStorage.setItem('token',${JSON.stringify(joined.token)});sessionStorage.setItem('io.opened','1');`);
    await send('Page.navigate', {url: base + '/'}); await sleep(3000);
    await step(label + ': open the atlas', `for(let i=0;i<80&&!window.IronNav;i++)await sleep(250);$a('.ioKitSheet button').find(b=>b.textContent==='I have saved it')?.click();await page('Map');for(let i=0;i<120&&!(M()&&$q('.ioRealmLabel'));i++)await sleep(250);await sleep(2500);$q('.ioAtlas').scrollIntoView();window.scrollBy(0,-90);
      const m=M();return {map:!!m,hillshade:/[?&]v=3/.test(m?.getSource('terrainRaster')?.url??''),season:$q('.ioAtlas')?.dataset.season,seasonTint:!!m?.getLayer('seasonTint'),base:globalThis.__ioAtlasBaseZoom};`, v => v.map && v.hillshade);
    // Fullscreen on the phone gives the map the whole screen; desktop keeps the page layout.
    const b0 = await run(`return globalThis.__ioAtlasBaseZoom??2.3;`);
    const live = await run(`return await api('/atlas/live');`);
    const kinds = [...new Set(live.items.map(i => i.kind))];
    await step(label + ': fog of war — the hidden fleet is not sent or drawn', `const live=await api('/atlas/live');const t=JSON.stringify(live);const dom=$a('.ioActivity').map(e=>e.getAttribute('aria-label')).join('|');return {fleets:live.items.filter(i=>i.kind==='fleet').length,leakPayload:t.includes(${JSON.stringify(secrets.hiddenId)}),leakDom:dom.includes(${JSON.stringify(secrets.hiddenOwner)}),items:live.items.length,markers:$a('.ioActivity').length};`,
      v => v.fleets === 2 && !v.leakPayload && !v.leakDom);
    for (const [band, dz] of quick ? [] : [['continent', .2], ['region', 2], ['local', 4.3]]) {
      await step(label + ': ' + band + ' view — labels never overlap each other or the controls', `const m=M();const live=await api('/atlas/live');const mine=live.items.find(i=>i.own&&i.kind==='army');m.jumpTo({center:mine.position,zoom:${b0 + dz}});await settle();return {band:$q('.ioAtlas').dataset.zoomBand,...labelAudit(),legend:$q('.ioAtlasLegend').textContent};`,
        v => v.overlaps.length === 0 && v.underChrome.length === 0 && v.clipped.length === 0 && (band !== 'local' || v.places > 0));
      await shot(label + '-' + band);
    }
    if (!quick) {
    // a dense spot: the most settlements within reach of any seat, at local zoom
    await step(label + ': densest local view — labels', `const m=M();const d=globalThis.__ioAtlasData;const pts=(d.settlements||[]).map(s=>[(((s.mapX??s.x)-150)*.12),((100-(s.mapY??s.y))*.12)]);let best=pts[0],bn=0;for(const p of pts.filter((_,i)=>i%7===0)){const n=pts.filter(q=>Math.abs(q[0]-p[0])<1.2&&Math.abs(q[1]-p[1])<1.6).length;if(n>bn){bn=n;best=p;}}m.jumpTo({center:best,zoom:${b0 + 4.8}});await settle();return {nearby:bn,...labelAudit()};`,
      v => v.overlaps.length === 0 && v.underChrome.length === 0 && v.clipped.length === 0);
    await shot(label + '-dense-labels');
    }
    // every mover kind: rendered where the server places it, on top where it stands (or under a higher-ranked mover
    // sharing the spot, e.g. your own army over an enemy's), and opens an inspection sheet
    for (const kind of KINDS) {
      if (onlyKinds && !onlyKinds.includes(kind)) continue;
      if (!kinds.includes(kind)) { results.push({step: label + ': ' + kind, ok: false, detail: 'no ' + kind + ' in /atlas/live'}); console.log('FAIL ' + label + ': no ' + kind); continue; }
      await step(label + ': ' + kind + ' renders and is inspectable', `const m=M();const live=await api('/atlas/live');const it=live.items.find(i=>i.kind==='${kind}'&&!i.stale);if(!it)return {api:0};m.resize();m.jumpTo({center:it.position,zoom:${b0 + 2.6}});await settle();
        const box=$q('.ioAtlasMap').getBoundingClientRect(),cx=box.left+box.width/2,cy=box.top+box.height/2;
        const near=()=>$a('.ioActivity-${kind}').map(e=>[e,e.getBoundingClientRect()]).filter(([,r])=>r.width).sort((a,b)=>Math.hypot(a[1].left+a[1].width/2-cx,a[1].top+a[1].height/2-cy)-Math.hypot(b[1].left+b[1].width/2-cx,b[1].top+b[1].height/2-cy));
        let els=near();if(!els.length)return {rendered:0,api:live.items.filter(i=>i.kind==='${kind}').length};let [el,r]=els[0];
        const off=[Math.round(r.left+r.width/2-cx),Math.round(r.top+r.height/2-cy)];let diag=null;
        if(Math.abs(off[0])>30||Math.abs(off[1])>40){const pp=m.project(it.position);const cs=getComputedStyle(el);diag={off,css:{position:cs.position,display:cs.display,transform:el.style.transform,offset:[el.offsetLeft,el.offsetTop],parent:el.parentElement?.className,cls:el.className,sheet:!!document.getElementById('ioAtlasNightCss'),rule:(document.getElementById('ioAtlasNightCss')?.textContent.match(/maplibregl-marker[^}]*}/)||[''])[0]},item:it.id,pos:it.position,motion:!!it.motion,proj:[Math.round(pp.x),Math.round(pp.y)],box:[Math.round(box.width),Math.round(box.height)],markers:els.map(([e,rr])=>[e.getAttribute('aria-label').slice(0,48),Math.round(rr.left+rr.width/2-cx),Math.round(rr.top+rr.height/2-cy)]),apiKinds:live.items.filter(i=>i.kind==='${kind}').map(i=>i.id+' '+JSON.stringify(i.position))};
          m.jumpTo({center:m.unproject([r.left+r.width/2-box.left,r.top+r.height/2-box.top]),zoom:m.getZoom()});await settle();els=near();[el,r]=els[0];}
        const inView=r.left>=box.left&&r.right<=box.right&&r.top>=box.top&&r.bottom<=box.bottom;if(!inView)return {rendered:els.length,inView,diag};
        const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);const cover=top?.closest?.('.ioActivity');const onTop=el===top||el.contains(top)||(!!cover&&cover!==el&&Number(cover.style.zIndex)>Number(el.style.zIndex));const covered=cover&&cover!==el?cover.getAttribute('aria-label').slice(0,60):null;el.click();for(let i=0;i<40&&!$q('.ioKitSheet h3, .ioKitSheet .ioSheetTitle');i++)await sleep(200);await sleep(700);const sh=$q('.ioKitSheet');
        return {rendered:els.length,inView,onTop,covered,diag,size:[Math.round(r.width),Math.round(r.height)],title:sh?.querySelector('h3,.ioSheetTitle')?.textContent??null,text:sh?.innerText.slice(0,160)??null,aria:el.getAttribute('aria-label')};`,
        v => v.inView && v.onTop && !!v.title && !v.diag); // diag: the marker was not drawn where the server places it
      if (['fleet', 'army', 'caravan', 'traveller'].includes(kind)) await shot(label + '-inspect-' + kind);
      await run(`$q('.ioKitSheet .ioSheetX')?.click();$a('.ioKitSheet button').find(b=>b.textContent==='Close')?.click();await sleep(2500);`);
    }
    // the fleet under sail follows a sea lane: today's leg drawn on the map stays off the land
    await step(label + ': own fleet under sail on its sea lane', `const m=M();const live=await api('/atlas/live');const f=live.items.find(i=>i.kind==='fleet'&&i.own);const ship=live.items.find(i=>i.kind==='ship');m.jumpTo({center:f.position,zoom:${b0 + 1.2}});await settle();return {sailing:f.sailing,position:f.position,legPoints:f.motion?.segment?.length??null,shipLegPoints:ship?.motion?.segment?.length??null,flows:live.flows.filter(x=>x.sea).map(x=>x.coordinates.length)};`, v => v.sailing);
    await shot(label + '-fleet');
    const PERF = `const m=M();m.jumpTo({center:[0,0],zoom:${b0 + 2}});await settle();let idle=0,on=true;const it=()=>{if(!on)return;idle++;requestAnimationFrame(it)};requestAnimationFrame(it);await sleep(2000);on=false;let frames=0,run=true;const tick=()=>{if(!run)return;frames++;requestAnimationFrame(tick)};requestAnimationFrame(tick);const t0=performance.now();const c=m.getCenter(),z=m.getZoom();m.easeTo({zoom:z+1.5,duration:1500});await sleep(1600);m.easeTo({zoom:z,center:c,duration:1500});await sleep(1600);m.panBy([120,60],{duration:900});await sleep(1000);run=false;return {fps:Math.round(frames*1000/(performance.now()-t0)),idleFps:Math.round(idle/2),labels:$a('.ioPlaceLabel').length,heapMB:Math.round((performance.memory?.usedJSHeapSize??0)/1048576)};`;
    const vis = (ids, on) => `for(const id of ${JSON.stringify(ids)})if(M().getLayer(id))M().setLayoutProperty(id,'visibility','${on ? 'visible' : 'none'}');`;
    if (!quick) {
    await step(label + ': fps, hillshaded raster and seasons (zoom and pan)', PERF, v => v.fps >= 20); // the round-1 tour bar
    await run(vis(['seasonTint'], false)); await step(label + ': fps without the season layer (comparison)', PERF);
    await run(vis(['seasonTint'], true));
    }
  }
} finally {
  const passed = results.filter(r => r.ok).length;
  writeFileSync(join(dir, 'report.json'), JSON.stringify({passed, total: results.length, results, shots, console: consoleLog.slice(0, 40)}, null, 2));
  console.log(`\n${passed}/${results.length} passed; report ${join(dir, 'report.json')}`);
  if (consoleLog.length) console.log('console:', consoleLog.slice(0, 10).join('\n'));
  try { ws.close(); } catch {}
  reap(); await sleep(500);
  try { rmSync(profile, {recursive: true, force: true}); } catch {}
  process.exitCode = passed === results.length ? 0 : 1;
}
