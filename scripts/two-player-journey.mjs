#!/usr/bin/env node
// Two signed-in players in two browsers: one asks, the other agrees, they travel together, and each sees the other move in the castle.
//   node scripts/two-player-journey.mjs --assets DIR [--width 390 --height 844] [--shots DIR] [--gpu]
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 1000)), shots = arg('shots', null), assets = arg('assets', null), size = width < 700 ? 'phone' : 'desktop'; if (shots) mkdirSync(shots, {recursive: true});
if (!assets) { console.error('--assets DIR is required'); process.exit(2); }
Object.assign(process.env, {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'nobody-yet', PREVIEW_3D_ACCOUNTS: '', PREVIEW_3D_ASSET_DIR: assets});
const h = await startHarness({root: new URL('..', import.meta.url).pathname, width, height, gpu: process.argv.includes('--gpu')}), b = await h.more(), steps = [];
const step = async (name, look, expect) => { let v, ok = false; try { v = await look(); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v)?.slice(0, 500))); };
const shot = async n => { if (shots) { await h.shot(join(shots, size + '-' + n + '-A.png')); await b.shot(join(shots, size + '-' + n + '-B.png')); } };
const CASTLE = 'region-5-p0-c0-f0-fort', START = 'region-5-p0-c0-f1', both = code => Promise.all([h.run(code), b.run(code)]);
const press = text => `const btn=[...$a('.ioSheetFoot button')].find(x=>x.textContent.startsWith(${JSON.stringify(text)}));if(!btn)throw Error('no button '+${JSON.stringify(text)}+': '+[...$a('.ioSheetFoot button')].map(x=>x.textContent));btn.click();`;
const waitFor = (test, ms = 15000) => `for(let i=0;i<${ms / 150}&&!(${test});i++)await sleep(150);`;
const enter = `await refresh();await page('Daily life');${waitFor("$q('.io3dEnter')", 20000)}$q('.io3dEnter').click();${waitFor("$q('.io3dShell')?.dataset.at", 30000)}await sleep(500);return $q('.io3dShell')?.dataset.at??null;`;
const peer = `return JSON.parse($q('.io3dShell')?.dataset.peers??'[]');`, hold = (code, ms) => `dispatchEvent(new KeyboardEvent('keydown',{code:'${code}'}));await sleep(${ms});dispatchEvent(new KeyboardEvent('keyup',{code:'${code}'}));`;
try {
  await joinAsNewPlayer(h, 'Aldric North'); await joinAsNewPlayer(b, 'Bertram South'); await h.advance(1);
  await h.restart(w => { const ids = []; w.exploration ??= {}; w.exploration.locations ??= {}; for (const a of Object.values(w.actors)) if (/^(Aldric North|Bertram South)/.test(a.name)) { ids.push(a.id); Object.assign(a, {regionId: 'region-5', food: 200, gold: 200}); w.exploration.locations[a.id] = START; } process.env.PREVIEW_3D_ACTORS = ids.join(','); });
  await sleep(1500); await both('await refresh();return 1;');
  await step('the journey sheet offers to ask the other player, and nobody has moved yet', () => h.run(`const m=await import('/travel-ui.js?v=7');m.confirmTravel({to:${JSON.stringify(CASTLE)},name:'Castle Delmont',api,done:refresh});${waitFor("[...$a('.ioSheetFoot button')].some(x=>/^Ask Bertram/.test(x.textContent))")}return [...$a('.ioSheetFoot button')].map(x=>x.textContent);`), v => v.some(x => /^Ask Bertram South.* to come$/.test(x)));
  await shot('1-ask');
  await step('the other player is asked at once, without refreshing', async () => { await h.run(press('Ask Bertram')); return b.run(`${waitFor("$q('.ioSheetTitle')&&/Travel with Aldric/.test($q('.ioSheetTitle').textContent)", 10000)}const s=await state();return {t:$q('.ioSheetTitle')?.textContent,body:$q('.ioSheet')?.textContent.slice(0,400),at:s.whereabouts.state};`); }, v => /Travel with Aldric North/.test(v.t) && v.at === 'here');
  await shot('2-asked');
  await step('agreeing sets both on the road, due on the same day', async () => { await b.run(press('Set out together')); await sleep(1500); return both(`const s=await state();return {w:s.whereabouts.state,with:s.party.with,due:(await api('/exploration')).journey?.due};`); }, ([x, y]) => x.w !== 'here' && y.w !== 'here' && x.due === y.due && /Bertram/.test(x.with) && /Aldric/.test(y.with));
  await h.advance(4); await both('await refresh();return 1;');
  await step('both arrive at the castle', () => both(`return (await state()).whereabouts.place?.id;`), v => v.every(x => x === CASTLE));
  const purse = await both(`const s=await state();return [s.actor.gold,s.actor.food,s.actor.soldiers,s.day];`);
  await step('each walks into the castle and sees the other by name', async () => { await h.run(enter); await b.run(enter); await sleep(2500); return both(peer); }, ([x, y]) => x.length === 1 && y.length === 1 && /Bertram/.test(x[0].name) && /Aldric/.test(y[0].name) && x[0].at && y[0].at);
  await shot('3-together');
  await step('they do not stand inside each other', () => both(`return $q('.io3dShell').dataset.at;`), ([x, y]) => { const [p, q] = [x, y].map(v => v.split(' ')); return Math.hypot(p[1] - q[1], p[2] - q[2]) > 1; });
  await step('when one runs, the other sees them run and arrive at the same spot', async () => { const was = (await b.run(peer))[0].at, run = h.run(hold('KeyD', 1600) + `return 1;`); await sleep(1000); const during = (await b.run(peer))[0].at; await run; await sleep(1200); return {was, during, after: (await b.run(peer))[0].at, real: await h.run(`return $q('.io3dShell').dataset.at;`)}; }, v => { const f = x => x.split(' '), [w, d, a, r] = [v.was, v.during, v.after, v.real].map(f); return Number(d[4]) > 1.5 && Number(d[1]) > Number(w[1]) + 0.5 && Math.hypot(a[1] - r[1], a[2] - r[2]) < 0.4 && Number(a[4]) === 0; });
  const toHorse = `const at=()=>$q('.io3dShell').dataset.at.split(' ');const hx=${'HX'},hz=24.5;for(let i=0;i<40;i++){const [,x,z]=at().map(Number),dx=hx-x,dz=hz-z;if(Math.hypot(dx,dz)<2.5)break;const code=Math.abs(dx)>Math.abs(dz)?(dx>0?'KeyD':'KeyA'):(dz>0?'KeyS':'KeyW');${hold('XX', 400).replaceAll("'XX'", 'code')}await sleep(60);}dispatchEvent(new KeyboardEvent('keydown',{code:'KeyM'}));await sleep(500);return at()[3];`;
  await step('both mount and ride, and each sees the other riding', async () => { const up = [await h.run(toHorse.replace('HX', '-3.2')), await b.run(toHorse.replace('HX', '-6.2'))]; const go = both(hold('KeyD', 1500) + 'return 1;'); await sleep(1000); const seen = await both(peer); await shot('4-riding'); await go; return {up, seen}; }, v => v.up.every(x => x === 'mounted') && v.seen.every(x => / mounted /.test(x[0]?.at) && Number(x[0].at.split(' ')[4]) > 2));
  await step('one leaves: they vanish for the other, and return when they come back', async () => { await b.run(`[...$a('.io3dShell button')].find(x=>x.textContent==='2D Settlement View').click();return 1;`); await sleep(1500); const gone = await h.run(peer); await b.run(enter); await sleep(2500); return {gone, back: await h.run(peer)}; }, v => v.gone.length === 0 && v.back.length === 1);
  await step('a lost page is dropped after a few seconds', async () => { await b.send('Page.navigate', {url: 'about:blank'}); await sleep(8000); return h.run(peer); }, v => v.length === 0);
  await step('walking and riding together cost nothing and changed nothing', async () => { await b.send('Page.navigate', {url: h.base + '/'}); await sleep(3500); return both(`const s=await state();return [s.actor.gold,s.actor.food,s.actor.soldiers,s.day];`); }, v => JSON.stringify(v) === JSON.stringify(purse));
  await step('no page errors', async () => [...h.log, ...b.log].filter(l => /^exception/.test(l) && !/Failed to fetch/.test(l)), v => v.length === 0);
} finally { await h.close?.(); }
console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exit(steps.every(Boolean) ? 0 : 1);
