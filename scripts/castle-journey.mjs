#!/usr/bin/env node
// Signed-in journey for the walkable castle and the settlement labels: absent, on the road, arrived, exploring, leaving, and a player who is not allowed.
//   node scripts/castle-journey.mjs --assets DIR [--width 390 --height 844] [--shots DIR] [--gpu]
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), shots = arg('shots', null), assets = arg('assets', null), size = width < 700 ? 'phone' : 'desktop'; if (shots) mkdirSync(shots, {recursive: true});
if (!assets) { console.error('--assets DIR is required: the folder PREVIEW_3D_ASSET_DIR would name'); process.exit(2); }
Object.assign(process.env, {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'nobody-yet', PREVIEW_3D_ACCOUNTS: '', PREVIEW_3D_ASSET_DIR: assets});
const h = await startHarness({root: new URL('..', import.meta.url).pathname, width, height, gpu: process.argv.includes('--gpu')}), steps = [];
const step = async (name, code, expect) => { let v, ok = false; try { v = await h.run(code); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v).slice(0, 700))); return v; };
const shot = async n => { if (shots) await h.shot(join(shots, size + '-' + n + '.png')); };
const CASTLE = 'region-5-p0-c0-f0-fort';
const LABELS = `const {settlementActions}=await import('/atlas-client.js?v=0.40.83');const s=await state();const labels=(id,type,region)=>settlementActions({id,type,region,name:'Castle Delmont'},s).filter(a=>a.note||a.explore||a.open||a.travel).map(a=>a.note?'NOTE '+a.note:a.label);`;
const TOWN = `const town=async id=>{sessionStorage.setItem('io.settlementPlace',JSON.stringify({id,from:(await state()).whereabouts.place?.id??null}));await refresh();await page('Daily life');for(let i=0;i<100;i++){await sleep(150);if(document.querySelector('.ioTownHost .ioTownStatus,.ioTownHost .ioTownAway'))break;}await sleep(700);return document.querySelector('.ioTownHost');};`;
const place = (at, extra = () => {}) => h.restart(w => { const a = Object.values(w.actors).find(x => x.name.startsWith('Castle Walker')); process.env.PREVIEW_3D_ACTORS = a.id; a.gold = 500; a.food = 500; a.regionId = at.split('-').slice(0, 2).join('-'); w.exploration.locations[a.id] = at; delete w.exploration.journeys[a.id]; extra(w, a); });
try {
  await joinAsNewPlayer(h, 'Castle Walker'); await h.advance(1);
  await step('a player who is not on the list never sees the 3D button and gets no scene', `return {p:(await state()).preview3d,c:(await fetch('/preview/delmont-3d/config',{headers:{Authorization:'Bearer '+token}})).status,b:!!$q('.io3dEnter')};`, v => v.p === false && v.c === 404 && !v.b);
  await place('region-4-p0-c0-f0');
  await step('elsewhere: "You are not here", where you are, and a way to travel', LABELS + `return labels(${JSON.stringify(CASTLE)},'fortress','region-5');`, v => /^NOTE You are not here\. You are in /.test(v[0]) && !v.some(x => /Explore Castle|Enter settlement|if you are there/.test(x)));
  await step('elsewhere: the server refuses the scene to an allowed player', `const r=await fetch('/preview/delmont-3d/config',{headers:{Authorization:'Bearer '+token}});return {p:(await state()).preview3d,s:r.status,e:(await r.json()).error};`, v => v.p === true && v.s === 409 && /not at Castle Delmont/.test(v.e));
  await place('region-5-p0-c0-f0', (w, a) => { w.exploration.journeys[a.id] = {destination: 'region-5-p0-c0-f0-fort', origin: 'region-5', due: w.day + 1, departed: w.day, food: 1, from: 'region-5-p0-c0-f0'}; });
  await step('on the road: the journey is shown and there is no way in yet', LABELS + `return {l:labels(${JSON.stringify(CASTLE)},'fortress','region-5'),s:(await fetch('/preview/delmont-3d/config',{headers:{Authorization:'Bearer '+token}})).status,b:!!$q('.io3dEnter')};`, v => /^NOTE You are on the road to .*once you arrive/.test(v.l[0]) && !v.l.some(x => /Explore|Travel here/.test(x)) && v.s === 409 && !v.b);
  await h.advance(2);
  await step('on arrival the castle can be explored, from the map and the settlement page', LABELS + TOWN + `await refresh();const l=(await (async()=>{const s=await state();return settlementActions({id:${JSON.stringify(CASTLE)},type:'fortress',region:'region-5',name:'Castle Delmont'},s).map(a=>a.note??a.label);})());await town(${JSON.stringify(CASTLE)});for(let i=0;i<40&&!$q('.io3dEnter');i++)await sleep(150);const b=$q('.io3dEnter'),r=b?.getBoundingClientRect();return {w:(await state()).whereabouts,l,b:b?.textContent,h:r?.height};`, v => v.w.state === 'here' && v.w.place.id === CASTLE && v.l[0] === 'Explore Castle' && v.b === 'Explore Castle' && v.h >= 44);
  await shot('1-button');
  const at = `const at=()=>$q('.io3dShell')?.dataset.at?.split(' ')??null;`;
  await step('the button opens the castle with the player standing in it', at + `$q('.io3dEnter').click();for(let i=0;i<200&&!at();i++)await sleep(150);await sleep(1500);return {at:at(),note:$q('.io3dNote')?.textContent};`, v => v.at?.[0] === 'exterior' && v.at[3] === 'foot');
  await shot('2-inside');
  await step('walking works with the keyboard and with the touch pad', at + `const a=at();dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));await sleep(1200);dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}));await sleep(300);const b=at();const r=[...$a('.io3dShell button')].find(x=>x.textContent==='\\u2192');r.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await sleep(1200);r.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));await sleep(300);return {a,b,c:at()};`, v => Number(v.b[2]) < Number(v.a[2]) - 1 && Number(v.c[1]) > Number(v.b[1]) + 1);
  await shot('3-walked');
  const hold = (code, ms, look) => `dispatchEvent(new KeyboardEvent('keydown',{code:'${code}'}));await sleep(${ms});${look}dispatchEvent(new KeyboardEvent('keyup',{code:'${code}'}));await sleep(500);`, gait = `const gait=()=>$q('.io3dShell').dataset.gait;`;
  await step('the horse stands, the knight steps when moving and stands when stopped', gait + `const still=gait();let run=null;` + hold('KeyD', 900, 'run=gait();') + `return {still,run,after:gait()};`, v => v.still === 'human_male_idle Idle' && v.run === 'human_male_run Idle' && v.after === 'human_male_idle Idle');
  await step('mounting, riding and getting off: the horse runs under its rider and nobody falls', at + gait + `const [,hx,hz]=['',-3.2,24.5];for(let i=0;i<60;i++){const [,x,z]=at().map(Number);const dx=hx-x,dz=hz-z;if(Math.hypot(dx,dz)<2.5)break;const code=Math.abs(dx)>Math.abs(dz)?(dx>0?'KeyD':'KeyA'):(dz>0?'KeyS':'KeyW');dispatchEvent(new KeyboardEvent('keydown',{code}));await sleep(400);dispatchEvent(new KeyboardEvent('keyup',{code}));await sleep(60);}dispatchEvent(new KeyboardEvent('keydown',{code:'KeyM'}));await sleep(400);const up=at()[3];let ride=null;` + hold('KeyD', 900, 'ride=gait();') + `const halt=gait();dispatchEvent(new KeyboardEvent('keydown',{code:'KeyM'}));await sleep(400);return {up,ride,halt,down:at()[3]};`, v => v.up === 'mounted' && v.ride === 'human_male_idle Run' && v.halt === 'human_male_idle Idle' && v.down === 'foot');
  await step('the map opens and closes back to the same spot', at + `const a=at();[...$a('.io3dShell button')].find(x=>/^Open Map/.test(x.textContent)).click();await sleep(800);const p=$q('#io3dReturnPill');p.click();await sleep(800);return {a,b:at(),shown:!!$q('.io3dShell')?.offsetHeight};`, v => v.shown && v.a.join() === v.b.join());
  await step('the 2D page is one press away and the button comes back', `[...$a('.io3dShell button')].find(x=>x.textContent==='2D Settlement View').click();for(let i=0;i<60&&!$q('.io3dEnter');i++)await sleep(150);return {shell:!!$q('.io3dShell'),b:!!$q('.io3dEnter'),town:!!$q('.ioTown')?.offsetHeight};`, v => !v.shell && v.b && v.town);
  await step('nothing about the player changed by walking', `const s=await state();return {g:s.actor.gold,w:s.whereabouts.place.id};`, v => v.g > 0 && v.w === CASTLE);
  await place('region-4-p0-c0-f0');
  await step('after leaving, the way in is gone', TOWN + `await town(${JSON.stringify(CASTLE)});for(let i=0;i<20&&!$q('.ioTownAway');i++)await sleep(150);return {b:!!$q('.io3dEnter'),t:$q('.ioTownAway')?.textContent,s:$q('.ioTownHost .ioTownStatus')?.textContent};`, v => !v.b && /^You are not here\. You are in /.test(v.t));
  await shot('4-away');
  // the server is stopped and started between places, so a picture asked for in that moment fails; anything else is a fault
  await step('no page errors', 'return 0;', () => !h.log.some(l => /^exception/.test(l) && !/^exception: TypeError: Failed to fetch/.test(l))); if (h.log.length) console.log(h.log.slice(0, 5).join('\n'));
} finally { await h.close?.(); }
console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exit(steps.every(Boolean) ? 0 : 1);
