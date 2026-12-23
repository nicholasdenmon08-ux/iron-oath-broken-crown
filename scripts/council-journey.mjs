#!/usr/bin/env node
// A king with concurrent delegated work, on an isolated test server: orders given from the page, the ruler away on the road while
// officials carry them on, limits refused, and everything kept after a restart.
//   node scripts/council-journey.mjs [--width 390 --height 844] [--shots DIR]
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), shots = arg('shots', null), size = width < 700 ? 'phone' : 'desktop'; if (shots) mkdirSync(shots, {recursive: true});
const h = await startHarness({root: new URL('..', import.meta.url).pathname, width, height}), steps = [];
const step = async (name, code, expect) => { let v, ok = false; try { v = await h.run(code); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v).slice(0, 600))); return v; };
const shot = n => shots && h.shot(join(shots, size + '-' + n + '.png'));
// Press a council button by its words, agree if asked, and wait for the world to answer.
const PRESS = `const press=async re=>{const sec=await page('Household and works');const b=[...sec.querySelectorAll('.ioCouncil button')].find(b=>re.test(b.textContent)&&!b.disabled);if(!b)throw Error('no button '+re+' among: '+[...sec.querySelectorAll('.ioCouncil button')].map(b=>b.textContent).join(' | '));const n=JSON.stringify((await state()).royalCouncil);b.scrollIntoView({block:'center'});b.click();for(let i=0;i<60;i++){await sleep(150);const yes=$q('.ioKitSheet .ioBtn.primary, .ioKitSheet .ioBtn.danger');if(yes&&!yes.disabled)yes.click();if(JSON.stringify((await state()).royalCouncil)!==n)break;}await sleep(500);return (await state()).royalCouncil.domains[0];};`;
const ops = d => d.operations.filter(o => ['active', 'waiting', 'escalated'].includes(o.status));
try {
  await joinAsNewPlayer(h, 'Council Ruler');
  await h.advance(10);
  await h.restart(w => { const a = Object.values(w.actors).find(x => x.name.startsWith('Council Ruler')), r = w.regions['region-1']; r.owner = a.id; r.treasury = 4000; r.banditStrength = 60; r.infrastructure = 70; r.market.wood = 500; a.gold = 1000; a.food = 500; r.foodSupply = 6000;
    // a farm of their own, run by a follower: the worksite a crew can join
    const f = Object.values(w.actors).find(x => x.kind === 'npc' && x.regionId === r.id && x.age >= 25 && x.id !== a.id), place = Object.values(w.geography.places).find(p => p.region === r.id && p.type === 'village'); ((w.service ??= {ties: {}}).ties ??= {})[f.id] = {lord: a.id, role: 'household'}; f.military = {experience: 0, victories: 3, defeats: 0, doctrine: 'balanced'}; a.age = Math.max(a.age ?? 30, 30);
    (w.estates ??= {records: {}, history: [], serial: 0, lastDay: -1}).records['farm-qa'] = {id: 'farm-qa', owner: a.id, shares: 100, kind: 'farm', place: place.id, tax: 5, regent: null, production: {owner: a.id, worker: f.id, place: place.id, lastDay: -1, output: 0, craft: null}};
    for (const x of Object.values(w.actors)) if (x.kind === 'npc' && x.regionId === r.id) (x.trust ??= {})[a.id] = 60; });
  await h.run('await refresh();await sleep(600);');
  await step('the council shows its officials and room for work', `const sec=await page('Household and works');const d=(await state()).royalCouncil.domains[0];return {d:{used:d.used,capacity:d.capacity,officials:d.officials.length},t:sec.querySelector('.ioCouncil')?.textContent.slice(0,200),wide:document.documentElement.scrollWidth-innerWidth};`, v => v.d.officials >= 3 && v.d.capacity >= 3 && /Royal Council of Ashford/.test(v.t) && v.wide <= 1); await shot('01-council');
  await step('road patrols are ordered from the page', PRESS + `return await press(/^Order road patrols/);`, d => ops(d).length === 1);
  await step('grain is ordered while the patrols run', PRESS + `return await press(/^Order grain for the granary/);`, d => ops(d).length === 2);
  await step('a third officer is told to fill a castle guard', PRESS + `return await press(/^Order fill a castle guard/);`, d => ops(d).length === 3); await shot('02-three');
  await step('one official is refused a second order, with a reason', `const d=(await state()).royalCouncil.domains[0],busy=d.officials.find(o=>o.busy);try{await api('/council',{action:'order',kind:'patrol',region:d.region,official:busy.id,budget:96});return {m:'accepted'};}catch(e){return {m:e.message};}`, v => v.m !== 'accepted');
  await step('another kingdom cannot be ordered', `try{await api('/council',{action:'order',kind:'patrol',region:'region-2',official:'npc-2-1',budget:96});return {m:'accepted'};}catch(e){return {m:e.message};}`, v => /Only the ruler/.test(v.m));
  await step('a hand is hired for the farm from the page', `const sec=await page('Estates');let b;for(let i=0;i<60&&!b;i++){await sleep(150);b=[...document.querySelectorAll('.ioWorksites button')].find(b=>b.textContent==='Hire a hand'&&b.offsetParent);}if(!b)return {nobutton:true,t:sec.textContent.slice(0,300)};b.scrollIntoView({block:'center'});b.click();let c;for(let i=0;i<40;i++){await sleep(150);const yes=$q('.ioKitSheet .ioBtn.primary');if(yes&&!yes.disabled)yes.click();c=(await state()).properties[0].crew;if(c.hands.length)break;}await sleep(600);return {hands:c.hands.length,wide:document.documentElement.scrollWidth-innerWidth,t:document.querySelector('.ioWorksites').textContent.slice(0,400)};`, v => v.hands === 1 && /Hands: 1 of 3/.test(v.t) && v.wide <= 1); await shot('02c-crew');
  await step('a veteran is knighted from the page', `const sec=await page('Household and works');const b=[...sec.querySelectorAll('button')].find(b=>/^Knight /.test(b.textContent));if(!b)return {nobutton:true,m:(await state()).soldiering};b.scrollIntoView({block:'center'});b.click();const id=b.textContent;let st;for(let i=0;i<60;i++){await sleep(150);const yes=$q('.ioKitSheet .ioBtn.primary');if(yes&&!yes.disabled)yes.click();st=(await state()).soldiering;if(!st.worthy.some(x=>id.includes(x.name)))break;}await sleep(800);return {gone:!st.worthy.some(x=>id.includes(x.name)),name:id};`, v => v.gone); await shot('02d-knight');
  await step('the ruler sets out on their own journey', `const e=await api('/exploration');for(const p of e.places.filter(p=>p.type==='village'&&p.region==='region-1').reverse().slice(0,40)){try{await api('/personal-travel',{destination:p.id});if((await api('/exploration')).journey){await refresh();return {ok:true,turns:(await state()).actor.turnBudget??null};}}catch(x){}}return {ok:false};`, v => v.ok);
  await h.advance(22); await h.run('await refresh();await sleep(600);');
  await step('the farm crew has been paid and has produced', `const c=(await state()).properties[0].crew;return c.last;`, v => v?.output > 0 && v.wages === 4);
  await step('the foreman is left in charge from the page', `const sec=await page('Estates');const b=[...sec.querySelectorAll('button')].find(b=>b.textContent==='Leave the foreman in charge');if(!b)return {none:true};b.scrollIntoView({block:'center'});b.click();let o;for(let i=0;i<40&&!o;i++){await sleep(150);const yes=$q('.ioKitSheet .ioBtn.primary');if(yes&&!yes.disabled)yes.click();o=(await state()).properties[0].crew.orders;}await sleep(500);return {o,wide:document.documentElement.scrollWidth-innerWidth};`, v => v.o?.budget === 200 && v.wide <= 1);
  const before = await step('three weeks later all three have progressed', `const s=await state();const d=s.royalCouncil.domains[0];const sec=await page('Household and works');return {ops:d.operations,t:sec.querySelector('.ioCouncil').textContent,wide:document.documentElement.scrollWidth-innerWidth};`, v => v.ops.length === 3 && v.ops.every(o => o.steps >= 1) && !/undefined|NaN|region-\d|npc-\d/.test(v.t) && v.wide <= 1); await shot('03-progress');
  await h.restart(() => {}); await h.run('await refresh();await sleep(600);');
  await step('the same work and the same figures are there after a restart', `return (await state()).royalCouncil.domains[0].operations;`, v => JSON.stringify(v) === JSON.stringify(before.ops));
  { const had = await h.run("return (await state()).royalCouncil.domains[0].operations.map(o=>o.id+':'+o.official);");
    await step('work is handed to another official from the page', PRESS + `return await press(/^Hand /);`, d => d.operations.map(o => o.id + ':' + o.official).join() !== had.join()); }
  await step('the books of an operation are audited from the page', PRESS + `return await press(/^Audit /);`, d => d.operations.some(o => o.audited)); await shot('04-audit');
  await step('a standing order is called off from the page', PRESS + `return await press(/^Cancel road patrols|^Cancel grain|^Cancel fill/);`, d => d.operations.some(o => o.status === 'cancelled'));
} finally { await h.close(); }
console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exitCode = steps.every(Boolean) ? 0 : 1;
