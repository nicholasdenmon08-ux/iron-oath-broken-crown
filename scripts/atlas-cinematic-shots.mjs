#!/usr/bin/env node
// Atlas-first landing evidence (mailbox task #7). An isolated server (temporary world, no network services) with
// one player and a few live movers (an encamped army and a merchant in the player's realm). Headless Chrome signs
// in exactly as a returning player does (token in the session, page load) and captures, for one viewport:
//   1-first      the first view after sign-in, untouched (where the game opens)
//   2-continent  the atlas at the zoom that fits the continent
//   3-local      local zoom around the player's own settlement (named people markers where the build has them)
//   4-inspect    a settlement chosen on the map (clicked with the mouse), its inspection sheet
//   5-route      Travel here: the route preview and travel sheet
//   6-person     (if the build draws people) a person marker clicked, its sheet
// and measures fps while zooming and panning (the same motion as the browser tour). Works on older builds too,
// so before/after captures use the same world, character and steps.
//   node scripts/atlas-cinematic-shots.mjs --out DIR [--width 1440 --height 900] [--gpu yes] [--prefix after-desktop]
import {spawn} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {inflateSync} from 'node:zlib';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'docs/screenshots/atlas/cinematic-7'), prefix = arg('prefix', 'shot');
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), phone = width < 700;
const chromePath = arg('chrome', process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!chromePath) { console.error('No Chrome found; pass --chrome PATH'); process.exit(2); }
mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

const dir = mkdtempSync(join(tmpdir(), 'iron-atlas7-world-')), file = join(dir, 'world.json');
const port = await freePort(), base = 'http://127.0.0.1:' + port, operator = 'atlas7-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
let server = null, chrome = null;
const reap = () => { try { chrome?.kill('SIGKILL'); } catch {} try { server?.kill(); } catch {} };
process.on('exit', reap); for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { reap(); process.exit(130); });
async function startServer() {
  server = spawn(process.execPath, ['server.js'], {cwd: arg('root', new URL('..', import.meta.url).pathname), // --root: serve another build (identical-view before/after) stdio: ['ignore', 'ignore', 'pipe'],
    env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'atlas7-world-secret-0123456789', OPERATOR_SECRET: operator, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: file, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
  let err = ''; server.stderr.on('data', c => { err = (err + c).slice(-3000); });
  for (let i = 0; i < 300; i++) { if (server.exitCode !== null) throw Error('server exited: ' + err); try { if ((await fetch(base)).ok) return; } catch {} await sleep(100); }
  throw Error('server did not start');
}
async function stopServer() { if (server && server.exitCode === null) { const e = once(server, 'exit'); server.kill(); await e; } server = null; }

// ---- a player in a fresh temporary world, with a few movers in sight -------------------------------
await startServer();
const joined = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Atlas Surveyor', homeland: arg('homeland', 'region-1')})})).json();
if (!joined.token) throw Error('join failed');
const me = (await (await fetch(base + '/state', {headers: {Authorization: 'Bearer ' + joined.token}})).json()).actor.id;
await fetch(base + '/operator/alpha/advance', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, body: JSON.stringify({days: 1})});
await stopServer();
const w = JSON.parse(readFileSync(file, 'utf8'));
const H = w.actors[me].regionId, day = w.day, used = new Set([me, 'rowan', 'mccray']);
const npcIn = region => { const a = Object.values(w.actors).find(x => x.alive && x.kind === 'npc' && x.age >= 25 && x.regionId === region && !used.has(x.id) && !(x.soldiers > 0)); used.add(a.id); return a; };
const village = Object.values(w.geography.places).filter(p => p.region === H && p.type === 'village').sort((a, b) => a.id < b.id ? -1 : 1)[0];
const near = Object.keys(w.regions).find(r => r !== H && (w.regions[H].neighbors ?? []).includes(r)) ?? Object.keys(w.regions).find(r => r !== H);
const foe = npcIn(H); foe.soldiers = 160; foe.army = {levy: 160};
(w.encampments ??= {})[foe.id] = {region: H, place: village.id, since: day, soldiers: 160};
const merchant = npcIn(H); (w.travel ??= {})[merchant.id] = {destination: near, departed: day, due: day + 3, commercial: true};
w.routes = {...(w.routes ?? {}), 'atlas7-land': {id: me, from: H, to: near, good: 'food', quantity: 10, status: 'traveling', due: day + 2}};
// Three of the canon's named characters (adults, not players) are moved into the player's realm, so the local
// view has named people to show: the seed world's named characters all live in Westmark and Yamamah.
for (const id of ['humphreys-thomas', 'delmont', 'halvar']) { const a = w.actors[id] ?? Object.values(w.actors).find(x => x.kind === 'npc' && x.age >= 18 && !/inhabitant \d+$/.test(x.name) && !used.has(x.id) && !(x.soldiers > 0)); if (a) { a.regionId = H; used.add(a.id); } }
writeFileSync(file, JSON.stringify(w), {mode: 0o600});
await startServer();

// ---- headless Chrome ---------------------------------------------------------------------------------
const cport = await freePort(), profile = mkdtempSync(join(tmpdir(), 'iron-playtest-chrome-atlas7-'));
chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=' + cport, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
  ...(arg('gpu', null) ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], {stdio: 'ignore'});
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
const evaluate = async (expr, ms = 120000) => {
  const r = await Promise.race([send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}), sleep(ms).then(() => ({timeout: true}))]);
  if (r.timeout) throw Error('page did not respond');
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result.value;
};
const shots = [];
const shot = async name => { const r = await send('Page.captureScreenshot', {format: 'png'}); const f = prefix + '-' + name + '.png'; writeFileSync(join(out, f), Buffer.from(r.data, 'base64')); shots.push(f); };
// RGBA pixels of a PNG screenshot (8-bit RGB/RGBA, non-interlaced: what Chrome writes)
function decodePNG(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; } else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break; p += 12 + len; }
  const bpp = ct === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = new Uint8Array(w * h * 4), prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)]; for (let i = 0; i < stride; i++) { const x = raw[y * (stride + 1) + 1 + i], a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      cur[i] = (x + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255; }
    for (let i = 0; i < w; i++) { out.set([cur[i * bpp], cur[i * bpp + 1], cur[i * bpp + 2], bpp === 4 ? cur[i * bpp + 3] : 255], (y * w + i) * 4); } prev.set(cur); }
  return {w, h, px: out};
}
// Visual proof a symbol is on screen: the same clip with the settlement layer shown and hidden must differ.
const clipShot = async (name, x, y, size = 200) => { const clip = {x: Math.max(0, x - size / 2), y: Math.max(0, y - size * .7), width: size, height: size, scale: 1}; const r = await send('Page.captureScreenshot', {format: 'png', clip}); const b = Buffer.from(r.data, 'base64'); writeFileSync(join(out, prefix + '-' + name + '.png'), b); shots.push(prefix + '-' + name + '.png'); return b; };
async function spriteVisible(name, x, y) {
  const on = decodePNG(await clipShot(name, x, y));
  await run(`M().setLayoutProperty('settlementArt','visibility','none');await sleep(700);`);
  const off = decodePNG(await clipShot(name + '-without', x, y));
  await run(`M().setLayoutProperty('settlementArt','visibility','visible');await sleep(700);`);
  let changed = 0; for (let i = 0; i < on.px.length; i += 4) if (Math.abs(on.px[i] - off.px[i]) + Math.abs(on.px[i + 1] - off.px[i + 1]) + Math.abs(on.px[i + 2] - off.px[i + 2]) > 40) changed++;
  return {changedPixels: changed, share: +(changed / (on.w * on.h)).toFixed(3)};
}
const settleShot = async name => { await run('await settle();'); await shot(name); };
const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1}); };
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const api=async p=>{const r=await fetch(p,{headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}});return r.json();};
const M=()=>globalThis.__ioAtlasMap;const pt=q=>[((q.mapX??q.x)-150)*.12,(100-(q.mapY??q.y))*.12];
function dismiss(){for(const b of $a('button'))if(/^(Acknowledge|I have saved it)$/.test(b.textContent.trim()))b.click();}
async function settle(){dismiss();const m=M();await Promise.race([new Promise(r=>m.once('idle',r)),sleep(5000)]);await sleep(1200);}
async function closeSheets(){for(let k=0;k<3;k++){const x=$q('.ioKitSheet .ioSheetX');if(!x)break;x.click();await sleep(500);}}`;
const run = code => evaluate(`(async()=>{${PRELUDE}${code}})()`);
const results = [];
async function step(name, code, expect) {
  const t = Date.now();
  try { const value = await run(code); const ok = expect ? !!expect(value) : true; results.push({step: name, ok, ms: Date.now() - t, detail: value}); }
  catch (e) { results.push({step: name, ok: false, ms: Date.now() - t, detail: e.message}); }
  const r = results.at(-1); console.log((r.ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(r.detail).slice(0, 400));
  return r.detail;
}

try {
  await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone});
  await send('Page.navigate', {url: base + '/'}); await sleep(1500);
  await run(`sessionStorage.setItem('token',${JSON.stringify(joined.token)});sessionStorage.setItem('io.opened','1');localStorage.setItem('io.nav.away','Military');`); // a previous visit ended on Military: the atlas offers "Continue" (#14a)
  await send('Page.navigate', {url: base + '/' + arg('query', '')}); await sleep(2500);
  // 1. where the game opens, untouched apart from dismissing the one-time notices
  await step('first view after sign-in', `const t0=performance.now();for(let i=0;i<80&&!window.IronNav?.current;i++)await sleep(250);dismiss();for(let i=0;i<60&&!$q('.ioRealmLabel');i++)await sleep(250);if(M())await settle();else await sleep(2000);
    const sec=$a('main > section').find(s=>!s.hidden),a=$q('.ioAtlas')?.getBoundingClientRect();return {coldStartMs:Math.round(performance.now()-t0),page:sec?.dataset.page,hash:location.hash,atlasShare:a&&a.width?Math.round(a.width*a.height/(innerWidth*innerHeight)*100):0,zoom:M()?.getZoom(),base:globalThis.__ioAtlasBaseZoom};`);
  await shot('1-first');
  if (arg('only', null) === 'looks') {
    // Identical views for before/after comparison (Rowan's atlas review): fixed centre, zoom (relative to the
    // continent-fit zoom), pitch and bearing; the HUD and chips are hidden so only the map is compared.
    await run(`for(const el of $a('.ioAtlasHud,.ioResume,.ioAtlasBrowse'))el.style.visibility='hidden';return 1;`);
    const views = [['overview', [0, 0], 0, 0], ['ironspine-tilt', [.24, 3.6], 2.3, 50], ['homeland-tilt', null, 2.6, 50], ['local', null, 4.2, 40],
      ...(arg('regional', null) ? [['yamamah-kingdom', 'region-0', 2.9, 0], ['northreach-local', 'region-2', 4.4, 30], ['dunmere-local', 'region-4', 4.4, 30]] : [])]; // --regional yes: regional glyphs in kingdoms without landmark sprites
    const only = arg('views', null)?.split(','); // --views a,b: re-verify just these views
    for (const [name, centre, dz, pitch] of views.filter(v => !only || only.includes(v[0]))) {
      await step('looks: ' + name, `const m=M(),B=globalThis.__ioAtlasBaseZoom??2.3;const d=globalThis.__ioAtlasData;const own=(await api('/state')).actor.regionId;const seat=(d.settlements??[]).filter(q=>q.id.startsWith(own+'-')&&q.type==='city').sort((a,b)=>a.id<b.id?-1:1)[0];
        const cr=${JSON.stringify(centre)};const rs=typeof cr==='string'?(d.settlements??[]).filter(q=>q.id.startsWith(cr+'-')&&q.type==='city').sort((a,b)=>a.id<b.id?-1:1)[0]:null;const c=rs?pt(rs):cr??(seat?pt(seat):[0,0]);m.jumpTo({center:c,zoom:B+${dz},pitch:${pitch},bearing:0});await settle();await sleep(1500);return {center:c,zoom:+m.getZoom().toFixed(2),pitch:m.getPitch(),terrain:$q('.ioAtlas')?.dataset.terrain,landmarks:globalThis.__ioAtlasLandmarks?.sprites??null,realms:$a('.ioRealmLabel').filter(e=>e.style.visibility!=='hidden').map(e=>e.textContent),ground:globalThis.__ioAtlasGround??null,tint:globalThis.__ioAtlasTint??null,key:globalThis.__ioAtlasKeyNames??null,labelEls:$a('.ioPlaceLabel').length,nameDbg:(()=>{const f=m.queryRenderedFeatures({layers:['settlementArt']}),ids=new Set(f.map(x=>x.properties.id)),b=m.getBounds(),inb=(d.settlements??[]).filter(q=>{const c=pt(q);return c[0]>b.getWest()&&c[0]<b.getEast()&&c[1]>b.getSouth()&&c[1]<b.getNorth()});return {inView:inb.length,placed:ids.size,placedInView:inb.filter(q=>ids.has(q.id)).length,sampleIds:[...ids].slice(0,3),sampleView:inb.slice(0,3).map(q=>q.id+':'+q.rank)}})(),band:$q('.ioAtlas')?.dataset.zoomBand,shown:$q('.ioAtlas')?.dataset.labels,names:$a('.ioPlaceLabel').filter(e=>e.style.visibility==='visible').map(e=>e.textContent),glyphs:globalThis.__ioAtlasGlyphs??null,symbols:(()=>{const f=m.queryRenderedFeatures({layers:['settlementArt']});return {n:f.length,sprites:f.filter(x=>x.properties.sprite).length,types:[...new Set(f.map(x=>x.properties.type+'/'+(x.properties.style??'')))].slice(0,8),hasGlyph:m.hasImage?.('g-city-0-Yamamah')??null,filter:JSON.stringify(m.getFilter('settlementArt')).slice(0,120),base:globalThis.__ioAtlasBaseZoom}})()};`);
      await shot('looks-' + name);
    }
    // --diag yes: the Northreach local view again with one overlay family hidden at a time (find the layer that draws
    // a stair-stepped coast); every layer is restored after its shot
    if (arg('diag', null)) {
      const sets = [['all-on', []], ['no-season', ['seasonTint', 'weatherVeil']], ['no-hillshade', ['hillshade', 'snowline']], ['no-tint', ['realmTint']], ['no-coastlines', ['coastSurf', 'coastInk']], ['no-detail', ['terrainDetail']]];
      for (const [tag, ids] of sets) {
        await step('looks: diag ' + tag, `const m=M(),B=globalThis.__ioAtlasBaseZoom??2.3;const d=globalThis.__ioAtlasData;const rs=(d.settlements??[]).filter(q=>q.id.startsWith('region-2-')&&q.type==='city').sort((a,b)=>a.id<b.id?-1:1)[0];m.jumpTo({center:pt(rs),zoom:B+4.4,pitch:30,bearing:0});
          const ids=${JSON.stringify(ids)},was={};for(const id of ids)if(m.getLayer(id)){was[id]=m.getLayoutProperty(id,'visibility')??'visible';m.setLayoutProperty(id,'visibility','none');}await settle();await sleep(1500);globalThis.__ioDiagWas=was;return {hidden:Object.keys(was)};`);
        await shot('diag-' + tag);
        await run(`const m=M();for(const [id,v] of Object.entries(globalThis.__ioDiagWas??{}))m.setLayoutProperty(id,'visibility',v);return 1;`);
      }
    }
    await step('looks: fps at the pitched regional camera (zoom and pan)', `const m=M(),B=globalThis.__ioAtlasBaseZoom??2.3;m.jumpTo({center:[.24,3.6],zoom:B+2.3,pitch:50,bearing:0});await settle();let n=0,on=true;const f=()=>{if(!on)return;n++;requestAnimationFrame(f)};requestAnimationFrame(f);const t0=performance.now();
      for(let i=0;i<4;i++){m.easeTo({zoom:B+2.3+(i%2?-.6:.6),center:[.24+(i%2?1.2:-1.2),3.6],duration:900});await sleep(1000);}on=false;return {fps:Math.round(n*1000/(performance.now()-t0))};`, v => v.fps >= (phone ? 30 : 30));
  }
  if (arg('only', null) !== 'looks') {
  // 1b. map-first shell (#14a): how much of the view is map, the HUD, your own medallion, Continue, Browse, Return
  await step('map-first: the map fills the view; HUD from server data; your medallion; Continue offered', `for(let i=0;i<40&&!$q('.ioAtlasHud .ioHudWhere')?.textContent;i++)await sleep(250);
    const a=$q('.ioAtlasPage')?.getBoundingClientRect(),dbg=globalThis.__ioAtlasDebug?.(),me=$q('.ioSelf'),r=me?.getBoundingClientRect(),hud=$q('.ioAtlasHud'),chip=$q('.ioResume');
    const covered=me&&r.width?document.elementFromPoint(r.x+r.width/2,r.y+r.height/3)?.closest('.ioSelf')===me:false;
    return {mapShare:a?Math.round(a.width*a.height/(innerWidth*innerHeight)*100):0,mapFirst:document.body.classList.contains('ioMapFirst'),rail:Math.round($q('.ioRail')?.getBoundingClientRect().width??0),
      hud:{where:$q('.ioHudWhere')?.textContent,region:$q('.ioHudRegion')?.textContent,sky:$q('.ioHudSky')?.textContent,road:$q('.ioHudRoad')?.textContent,gaps:hud?.dataset.gaps},
      self:dbg?.self??null,selfClickable:covered,selfLabel:me?.getAttribute('aria-label'),face:me?.querySelector('.ioSelfFace')?.firstElementChild?.tagName,
      resume:chip&&!chip.hidden?chip.textContent:null,crumb:$q('.ioCrumb')?.textContent};`,
    v => v.mapFirst && v.mapShare >= (phone ? 75 : 85) && v.hud.where && v.hud.sky && v.self && v.selfClickable && /Armies/.test(v.resume ?? '')); // 'Military' is the Armies page
  await shot('1b-mapfirst');
  await step('map-first: Browse settlements lists places and shows one (navigation only)', `$q('.ioHudBrowse').click();await sleep(400);const items=$a('.ioBrowseItem');const open=!$q('.ioAtlasBrowse').hidden;
    const f=$q('.ioBrowseFind');f.value=items[0]?.firstChild.textContent.slice(0,4)??'';f.dispatchEvent(new Event('input'));await sleep(100);const filtered=$a('.ioBrowseItem').length;f.value='';f.dispatchEvent(new Event('input'));
    return {open,items:items.length,regions:$a('.ioBrowseRegion').length,filtered};`, v => v.open && v.items > 3 && v.filtered >= 1);
  await shot('1c-browse');
  await step('map-first: picking a settlement flies there and opens its sheet; nothing changes in the game', `const s0=await api('/state');const b=$a('.ioBrowseItem').find(x=>!/village/.test(x.lastChild.textContent))??$a('.ioBrowseItem')[0];const name=b.firstChild.textContent;b.click();
    for(let i=0;i<40&&!$q('.ioKitSheet h3');i++)await sleep(200);await sleep(600);const sheet=$q('.ioKitSheet h3')?.textContent;const s1=await api('/state');await closeSheets();
    return {name,sheet,closed:$q('.ioAtlasBrowse').hidden,sameDay:s0.day===s1.day,sameTravel:JSON.stringify(s0.travel??null)===JSON.stringify(s1.travel??null),sameGold:s0.actor.gold===s1.actor.gold};`,
    v => v.sheet === v.name && v.closed && v.sameDay && v.sameTravel && v.sameGold);
  await step('map-first: Return to my location recentres on you (camera only)', `const m=M();m.jumpTo({center:[12,-8],zoom:(globalThis.__ioAtlasBaseZoom??2.3)+1});await sleep(400);$q('.ioHudHome').click();await new Promise(r=>m.once('moveend',r));await sleep(300);
    const c=m.getCenter().toArray(),p=globalThis.__ioAtlasDebug().self?.lngLat;return {center:c.map(x=>+x.toFixed(3)),self:p,off:p?+Math.hypot(c[0]-p[0],c[1]-p[1]).toFixed(3):null};`, v => v.off != null && v.off < .05);
  await settleShot('1d-home');
  await step('map-first: your medallion opens your character; the rail opens over the map', `$q('.ioSelf').click();for(let i=0;i<20&&window.IronNav.current!=='Overview';i++)await sleep(100);const opened=window.IronNav.current;const mf=document.body.classList.contains('ioMapFirst');
    window.IronNav.go('Map');await sleep(600);let rail=null;if(innerWidth>=900){$q('.ioRailToggle').click();await sleep(300);rail={open:document.body.classList.contains('ioRailOpen'),w:Math.round($q('.ioRail').getBoundingClientRect().width)};}
    return {opened,mapFirstOnProfile:mf,rail,resumeAfterLeaving:!$q('.ioResume')||$q('.ioResume').hidden};`, v => v.opened === 'Overview' && !v.mapFirstOnProfile && (!v.rail || (v.rail.open && v.rail.w >= 240)) && v.resumeAfterLeaving);
  if (!phone) { await shot('1e-rail-open'); await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await sleep(300);`); }
  }
  const mapfirstOnly = ['mapfirst', 'looks'].includes(arg('only', null));
  if (!mapfirstOnly) {
  // 2. continent
  await step('continent', `if(!window.IronNav.go('Map'))throw Error('no Map');for(let i=0;i<120&&!(M()&&$q('.ioRealmLabel'));i++)await sleep(250);await sleep(1500);const m=M();const b0=globalThis.__ioAtlasBaseZoom??2.3;m.jumpTo({center:[0,0],zoom:b0});await settle();
    const a=$q('.ioAtlas').getBoundingClientRect();return {band:$q('.ioAtlas').dataset.zoomBand,atlasShare:Math.round(a.width*a.height/(innerWidth*innerHeight)*100),realms:$a('.ioRealmLabel').filter(e=>e.style.visibility!=='hidden').length,clusters:$a('.ioCluster').length,movers:$a('.ioActivity').length,settlementSymbols:m.queryRenderedFeatures({layers:['settlementArt']}).length,placeLabels:$a('.ioPlaceLabel').filter(e=>e.style.visibility!=='hidden').length,terrain:$q('.ioAtlas').dataset.terrain};`);
  await shot('2-continent');
  // 3. local zoom on the player's own place
  const local = await step('local zoom with people', `const m=M();const s=await api('/state');const ex=await api('/exploration');const all=globalThis.__ioAtlasData.settlements;const here=all.find(q=>q.id===ex.location)??all.find(q=>q.id===ex.town?.id)??all.find(q=>q.id.startsWith(s.region.id+'-')&&q.type==='city');
    const b0=globalThis.__ioAtlasBaseZoom??2.3;m.jumpTo({center:pt(here),zoom:b0+4.6});await settle();
    return {here:here?.name,band:$q('.ioAtlas').dataset.zoomBand,people:$a('.ioPerson').length,tiles:(globalThis.__ioAtlasDebug?.().detailTiles??[]).slice(0,6),named:$a('.ioPerson .ioPersonName').filter(e=>e.offsetParent&&e.closest('.ioPerson').style.visibility!=='hidden').map(e=>e.textContent).slice(0,8),placeLabels:$a('.ioPlaceLabel').filter(e=>e.style.visibility!=='hidden').length,settlementSymbols:m.queryRenderedFeatures({layers:['settlementArt']}).length,pitch:Math.round(m.getPitch()),movers:$a('.ioActivity').length};`);
  await shot('3-local');
  // 4. click a settlement in the player's region (not where they stand) with the mouse
  const target = await run(`const m=M();const ex=await api('/exploration');const ids=new Set(ex.places.filter(p=>p.id!==ex.location&&['village','city','fiefdom'].includes(p.type)).map(p=>p.id));const all=globalThis.__ioAtlasData.settlements.filter(q=>ids.has(q.id));
    const here=globalThis.__ioAtlasData.settlements.find(q=>q.id===ex.location)??all[0];const c=pt(here);all.sort((a,b)=>Math.hypot(pt(a)[0]-c[0],pt(a)[1]-c[1])-Math.hypot(pt(b)[0]-c[0],pt(b)[1]-c[1]));const q=all[0];
    m.jumpTo({center:pt(q),zoom:(globalThis.__ioAtlasBaseZoom??2.3)+4.2});await settle();const drawn=new Set(m.queryRenderedFeatures({layers:['settlementArt']}).map(f=>f.properties.id));const q2=all.find(x=>drawn.has(x.id));if(q2&&q2!==q){m.jumpTo({center:pt(q2)});await settle();}const q3=q2??q;const p=m.project(pt(q3)),r=m.getContainer().getBoundingClientRect();return {name:q3.name,id:q3.id,x:r.left+p.x,y:r.top+p.y};`);
  await click(target.x, target.y);
  await step('click a settlement: inspection sheet with actions', `for(let i=0;i<40&&!$q('.ioKitSheet .ioSheetFoot button');i++)await sleep(200);await sleep(800);const sh=$q('.ioKitSheet');return {clicked:${JSON.stringify(target.name)},title:sh?.querySelector('h3')?.textContent,actions:[...(sh?.querySelectorAll('.ioSheetFoot button')??[])].map(b=>b.textContent)};`,
    v => v.title && v.actions.some(a => /^Travel here/.test(a)));
  await shot('4-inspect');
  await step('travel here: route preview', `const b=[...$a('.ioKitSheet .ioSheetFoot button')].find(x=>x.textContent.startsWith('Travel here'));if(!b)return {travel:false};b.click();const journey=()=>[...$a('.ioKitSheet')].find(x=>/^Travel to/.test(x.querySelector('h3')?.textContent??'')&&x.querySelector('.ioChip'));for(let i=0;i<60&&!journey();i++)await sleep(150);await sleep(1600);const sh=journey();const src=M().getSource('io-route-preview');
    return {chips:[...(sh?.querySelectorAll('.ioChip')??[])].map(c=>c.textContent),drawn:src?._data?.features?.length??(await src?.getData?.())?.features?.length,go:sh?.querySelector('.ioBtn.primary')?.textContent,enabled:!sh?.querySelector('.ioBtn.primary')?.disabled};`, v => v.drawn === 1 && v.enabled);
  await shot('5-route');
  await run(`await closeSheets();`);
  // 6. a named person at local zoom (builds that draw people)
  const person = await run(`const m=M();const live=await api('/atlas/live');const p=(live.people??[]).find(x=>!x.own);if(!p)return null;m.jumpTo({center:p.position,zoom:(globalThis.__ioAtlasBaseZoom??2.3)+4.6});await settle();const el=$a('.ioPerson').find(e=>e.dataset.id===p.id);if(!el)return {name:p.name,rendered:false};const r=el.querySelector('.ioPersonPin')?.getBoundingClientRect()??el.getBoundingClientRect();return {name:p.name,x:r.left+r.width/2,y:r.top+r.height/2};`);
  if (person?.x != null) {
    await click(person.x, person.y);
    await step('click a named person: who, where, and an action', `for(let i=0;i<40&&!$q('.ioKitSheet h3');i++)await sleep(200);await sleep(800);const sh=$q('.ioKitSheet');return {person:${JSON.stringify(person.name)},title:sh?.querySelector('h3')?.textContent,text:sh?.innerText.slice(0,200),actions:[...(sh?.querySelectorAll('.ioSheetFoot button')??[])].map(b=>b.textContent)};`, v => !!v.title);
    await shot('6-person');
    await run(`await closeSheets();`);
  } else results.push({step: 'named person', ok: false, detail: person ?? 'this build sends no people'});
  // same-scale regional views (oblique where terrain is on): the player's realm and Westmark
  for (const [label, rid] of [['7-region', null], ['8-westmark', 'region-5']]) {
    await step('regional view ' + label, `const m=M();const s=await api('/state');const id=${JSON.stringify(rid)}??s.region.id;const k=(globalThis.__ioAtlasData.places??[]).find(p=>p.id===id);m.jumpTo({center:pt({x:k.x,y:k.y+12}),zoom:(globalThis.__ioAtlasBaseZoom??2.3)+1.6,pitch:$q('.ioAtlas').dataset.terrain==='3d'?45:0,bearing:0});await settle();await sleep(1500);
      return {realm:k.name,band:$q('.ioAtlas').dataset.zoomBand,pitch:Math.round(m.getPitch()),settlementSymbols:m.queryRenderedFeatures({layers:['settlementArt']}).length,placeLabels:$a('.ioPlaceLabel').filter(e=>e.style.visibility!=='hidden').length,terrain:$q('.ioAtlas').dataset.terrain,people:$a('.ioPerson').filter(e=>e.style.visibility!=='hidden').map(e=>e.querySelector('.ioPersonName')?.textContent),debug:(({landmarks,requests})=>({landmarks,requests}))(globalThis.__ioAtlasDebug?.()??{}),symbols:m.queryRenderedFeatures({layers:['settlementArt']}).slice(0,6).map(f=>{const c=f.geometry.coordinates,p=m.project(c),img=f.properties.sprite&&m.getImage?.(f.properties.sprite);return {name:f.properties.name,type:f.properties.type,rank:f.properties.rank,sprite:f.properties.sprite??null,off:f.properties.off??null,ss:f.properties.ss??null,has:f.properties.sprite?m.hasImage(f.properties.sprite):null,img:img?[img.data?.width,img.data?.height]:null,px:[Math.round(p.x),Math.round(p.y)],elev:Math.round(m.queryTerrainElevation?.(c)??0)}}),elevCrest:Math.round(m.queryTerrainElevation?.(pt({x:150,y:66}))??-1),elevLow:Math.round(m.queryTerrainElevation?.(pt({x:150,y:150}))??-1)};`);
    await shot(label);
  }
  // Westmark: Castle Delmont (a garrisoned castle) at regional zoom, clicked with the mouse, then Travel here
  const delmont = await run(`const m=M();const q=globalThis.__ioAtlasData.settlements.find(x=>x.name==='Castle Delmont');if(!q)return null;m.jumpTo({center:pt(q),zoom:(globalThis.__ioAtlasBaseZoom??2.3)+1.8,pitch:$q('.ioAtlas').dataset.terrain==='3d'?45:0});await settle();await sleep(800);
    const drawn=m.queryRenderedFeatures({layers:['settlementArt']}).find(f=>f.properties.id===q.id);const p=m.project(pt(q)),r=m.getContainer().getBoundingClientRect();return {name:q.name,drawn:!!drawn,sprite:drawn?.properties?.sprite??null,label:$a('.ioPlaceLabel').some(e=>e.textContent==='Castle Delmont'&&e.style.visibility!=='hidden'),x:r.left+p.x,y:r.top+p.y};`);
  results.push({step: 'Castle Delmont drawn at regional zoom', ok: !!delmont?.drawn, detail: delmont}); console.log((delmont?.drawn ? 'PASS' : 'FAIL') + ' Castle Delmont drawn — ' + JSON.stringify(delmont));
  await shot('9-delmont');
  if (delmont?.drawn) {
    const reg = await spriteVisible('9b-delmont-close-regional', delmont.x, delmont.y);
    const loc = await run(`const m=M();const q=globalThis.__ioAtlasData.settlements.find(x=>x.name==='Castle Delmont');m.jumpTo({center:pt(q),zoom:(globalThis.__ioAtlasBaseZoom??2.3)+4});await settle();await sleep(800);const p=m.project(pt(q)),r=m.getContainer().getBoundingClientRect();return {x:r.left+p.x,y:r.top+p.y};`);
    const local = await spriteVisible('9c-delmont-close-local', loc.x, loc.y);
    const ok = reg.changedPixels > 150 && local.changedPixels > 300;
    results.push({step: 'Castle Delmont keep sprite visible (pixel check)', ok, detail: {regional: reg, local}}); console.log((ok ? 'PASS' : 'FAIL') + ' Castle Delmont keep sprite visible — ' + JSON.stringify({regional: reg, local}));
    await run(`const m=M();const q=globalThis.__ioAtlasData.settlements.find(x=>x.name==='Castle Delmont');m.jumpTo({center:pt(q),zoom:(globalThis.__ioAtlasBaseZoom??2.3)+1.8});await settle();await sleep(800);`);
  }
  if (delmont?.drawn) {
    await click(delmont.x, delmont.y);
    await step('Castle Delmont: sheet, travel, route on the terrain', `for(let i=0;i<50&&!($q('.ioKitSheet .ioSheetFoot button')&&!/Gathering what you know/.test($q('.ioKitSheet')?.textContent??''));i++)await sleep(200);await sleep(600);const sh=$q('.ioKitSheet');const title=sh?.querySelector('h3')?.textContent;const acts=[...$a('.ioKitSheet .ioSheetFoot button')].map(x=>x.textContent);const b=[...$a('.ioKitSheet .ioSheetFoot button')].find(x=>x.textContent.startsWith('Travel here'));if(!b)return {title,travel:false,actions:acts,note:'Travel here is offered only inside your own realm (game rule)'};b.click();
      for(let i=0;i<50;i++){const src=M().getSource('io-route-preview');if(src?._data?.features?.length||(await src?.getData?.())?.features?.length)break;await sleep(200);}await sleep(1500);const j=[...$a('.ioKitSheet')].at(-1);return {title,chips:[...(j?.querySelectorAll('.ioChip')??[])].map(c=>c.textContent),drawn:M().getSource('io-route-preview')?._data?.features?.length??(await M().getSource('io-route-preview')?.getData?.())?.features?.length??0,go:j?.querySelector('.ioBtn.primary')?.textContent};`, v => v.title === 'Castle Delmont' && (v.drawn > 0 || (v.travel === false && v.actions?.length > 1)));
    await shot('10-delmont-route');
    await run(`await closeSheets();`);
  }
  // entry: the player's own settlement, opened from the map
  await step('enter the settlement you stand in, from the map', `const m=M();const ex=await api('/exploration');const s=await api('/state');const all=globalThis.__ioAtlasData.settlements;const q=all.find(x=>x.id===ex.location)??all.find(x=>x.id===ex.town?.id)??all.find(x=>x.id.startsWith(s.region.id+'-')&&x.type==='city');if(!q)return {none:true};m.jumpTo({center:pt(q),zoom:(globalThis.__ioAtlasBaseZoom??2.3)+4.2});await settle();
    globalThis.__ioAtlasShowSettlement?.(q.id);for(let i=0;i<30&&!$q('.ioKitSheet .ioSheetFoot button');i++)await sleep(200);const v=[...$a('.ioKitSheet .ioSheetFoot button')].find(x=>/^View /.test(x.textContent));const label=v?.textContent;v?.click();await sleep(2500);const sec=$a('main > section').find(s=>!s.hidden);return {place:q.name,action:label,page:sec?.dataset.page,hash:location.hash};`, v => v.action && v.page && v.page !== 'Map');
  await shot('11-enter');
  await run(`if(window.IronNav)window.IronNav.go('Map');await sleep(1500);`);
  } // end of the full capture (skipped with --only mapfirst)
  // fps while zooming and panning: the browser tour's motion, from the kingdoms zoom
  // the living-atlas tour's motion from LOCAL zoom (the tour measured 1 fps here): fps, long tasks and a CPU profile
  if (arg('closefps', null)) {
    await send('Profiler.enable'); await send('Profiler.setSamplingInterval', {interval: 500});
    const live = await run(`const m=M();const live=await api('/atlas/live');const mine=live.items.find(i=>i.own)??live.items[0];m.jumpTo({center:mine?.position??[0,0],zoom:(globalThis.__ioAtlasBaseZoom??2.3)+4.2});await settle();await sleep(2500);return {zoom:m.getZoom(),pitch:m.getPitch()};`);
    await send('Profiler.start');
    await step('fps from local zoom (tour motion)', `const m=M();const long=[];const po=new PerformanceObserver(l=>{for(const e of l.getEntries())long.push(Math.round(e.duration))});try{po.observe({type:'longtask',buffered:false})}catch{}let frames=0,run=true;const tick=()=>{if(!run)return;frames++;requestAnimationFrame(tick)};requestAnimationFrame(tick);const t0=performance.now();const c=m.getCenter(),z=m.getZoom();m.easeTo({zoom:z+1.5,duration:1500});await sleep(1600);m.easeTo({zoom:z,center:c,duration:1500});await sleep(1600);m.panBy([120,60],{duration:900});await sleep(1000);run=false;po.disconnect();return {start:${JSON.stringify(live)},fps:Math.round(frames*1000/(performance.now()-t0)),longTasks:long.length,longestMs:Math.max(0,...long),totalLongMs:long.reduce((a,b)=>a+b,0)};`);
    const {profile} = await send('Profiler.stop');
    const self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n])), dt = profile.timeDeltas ?? [];
    profile.samples.forEach((id, i) => { const n = byId.get(id), k = (n.callFrame.functionName || '(anon)') + ' ' + (n.callFrame.url.split('/').pop() || '') + ':' + n.callFrame.lineNumber; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0)); });
    const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, us]) => k + ' ' + Math.round(us / 1000) + 'ms');
    results.push({step: 'profile of the close-zoom motion', ok: true, detail: top}); console.log('PROFILE ' + JSON.stringify(top));
  }
  await step('fps (zoom and pan)', `const m=M();m.jumpTo({center:[0,0],zoom:(globalThis.__ioAtlasBaseZoom??2.3)+2});await settle();let idle=0,on=true;const it=()=>{if(!on)return;idle++;requestAnimationFrame(it)};requestAnimationFrame(it);await sleep(2000);on=false;let frames=0,run=true;const tick=()=>{if(!run)return;frames++;requestAnimationFrame(tick)};requestAnimationFrame(tick);const t0=performance.now();const c=m.getCenter(),z=m.getZoom();m.easeTo({zoom:z+1.5,duration:1500});await sleep(1600);m.easeTo({zoom:z,center:c,duration:1500});await sleep(1600);m.panBy([120,60],{duration:900});await sleep(1000);run=false;return {fps:Math.round(frames*1000/(performance.now()-t0)),idleFps:Math.round(idle/2),markers:$a('.maplibregl-marker').length,heapMB:Math.round((performance.memory?.usedJSHeapSize??0)/1048576)};`);
} finally {
  const passed = results.filter(r => r.ok).length;
  writeFileSync(join(out, prefix + '-report.json'), JSON.stringify({width, height, passed, total: results.length, results, shots, console: consoleLog.slice(0, 30)}, null, 2));
  console.log(`\n${passed}/${results.length} passed; report ${join(out, prefix + '-report.json')}`);
  if (consoleLog.length) console.log('console:', consoleLog.slice(0, 10).join('\n'));
  try { ws.close(); } catch {}
  reap(); await sleep(500);
  try { rmSync(profile, {recursive: true, force: true}); rmSync(dir, {recursive: true, force: true}); } catch {}
  process.exitCode = passed === results.length ? 0 : 1;
}
