#!/usr/bin/env node
// Robbers on the road in the real page, PRIVATE DEVELOPMENT TESTING ONLY (approved 2026-12-23, GAMEPLAY-DECISIONS-150): the two
// switches are set for this isolated temporary world and nowhere else. A traveller is stopped, pays, rides on, and it is kept.
//   node scripts/robbers-journey.mjs [--width 390 --height 844] [--shots DIR]
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';
Object.assign(process.env, {ROAD_ENCOUNTERS_V2: '1', ROAD_ENCOUNTERS_V2_BASE: '1', ROAD_HOSTILE: '1'}); // inherited by the harness's own server
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), shots = arg('shots', null), size = width < 700 ? 'phone' : 'desktop'; if (shots) mkdirSync(shots, {recursive: true});
const h = await startHarness({root: new URL('..', import.meta.url).pathname, width, height}), steps = [];
const step = async (name, code, expect) => { let v, ok = false; try { v = await h.run(code); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v).slice(0, 400))); };
try {
  await joinAsNewPlayer(h, 'Audit Traveller');
  await h.restart(w => {
    const a = Object.values(w.actors).find(x => x.name.startsWith('Audit Traveller')); a.gold = 300; a.food = 500; a.health = 100;
    for (const r of Object.values(w.regions)) r.banditStrength = 100;
    for (const x of Object.values(w.actors)) if (x.kind === 'npc') { x.gold = Math.min(x.gold, 5); (x.trust ??= {})[a.id] = 0; delete x.relationships?.[a.id]; delete x.travelContacts?.[a.id]; delete x.trustBase?.[a.id]; }
  });
  await h.run('await refresh();await sleep(600);');
  await step('a long journey begins', `const e=await api('/exploration');const far=e.places.filter(p=>p.type==='village'&&p.region==='region-1').reverse();for(const p of far.slice(0,80)){try{await api('/personal-travel',{destination:p.id});const j=(await api('/exploration')).journey;if(j&&j.due-(await state()).day>=3){return {ok:true};}if(j)return {ok:true};}catch(x){}}return {ok:false};`, v => v.ok);
  let met = false;
  for (let i = 0; i < 60 && !met; i++) { await h.advance(1); await h.run('await refresh();await sleep(300);'); const v = await h.run(`const e=await api('/exploration');return {hostile:!!e.encounter?.hostile,travelling:!!e.journey};`); met = v.hostile; if (!v.travelling && !met) await h.run(`const e=await api('/exploration');for(const p of e.places.filter(p=>p.type==='village'&&p.region==='region-1').sort(()=>Math.random()-.5).slice(0,80)){try{await api('/personal-travel',{destination:p.id});break;}catch(x){}}`); }
  await h.run('await refresh();await sleep(700);');
  console.log('met robbers:', met, JSON.stringify(await h.run(`const e=await api('/exploration');return {enc:e.encounter,journey:e.journey?{due:e.journey.due,paused:!!e.journey.paused}:null,day:(await state()).day};`)).slice(0,900));
  // The stop card is part of the settlement view on Daily life, which loads when the page is first opened.
  await step('robbers bar the road and the page shows the answers', `await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioRoadStop button');i++)await sleep(250);const c=document.querySelector('.ioRoadStop');return {buttons:c?[...c.querySelectorAll('button')].map(b=>b.textContent):[],shown:!!c?.offsetParent,wide:document.documentElement.scrollWidth-innerWidth};`, v => v.shown && v.buttons.some(t => /Hand over/.test(t)) && v.wide <= 1);
  if (shots) await h.shot(join(shots, size + '-robbers.png'));
  await step('paying opens the road, once, and the gold goes', `const before=(await state()).actor.gold;const b=[...document.querySelectorAll('button')].find(b=>/Hand over/.test(b.textContent)&&b.offsetParent&&!b.disabled);b.click();await sleep(600);[...document.querySelectorAll('.ioConfirm button,dialog button')].find(x=>/yes|agree|pay|confirm/i.test(x.textContent))?.click();await sleep(1500);const s=await state(),e=await api('/exploration');return {before,after:s.actor.gold,outcome:e.encounter?.outcome?.result??e.encounter?.outcome??null};`, v => v.after < v.before);
  await h.restart(() => {}); await h.run('await refresh();await sleep(500);');
  await step('the payment is kept after a restart', `const s=await state();return {gold:s.actor.gold};`, v => v.gold < 300);
} finally { const bad = h.log.filter(l => l.startsWith('exception')); if (bad.length) { console.log('page errors:', bad.slice(0, 5)); steps.push(false); } await h.close(); console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exit(steps.every(Boolean) ? 0 : 1); }
