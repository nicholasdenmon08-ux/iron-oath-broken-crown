#!/usr/bin/env node
// Two roles on an isolated test server: a castle lord who rules no kingdom, and a knight. Page controls, refusals and persistence.
//   node scripts/roles-journey.mjs [--width 390 --height 844] [--shots DIR]
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), shots = arg('shots', null), size = width < 700 ? 'phone' : 'desktop'; if (shots) mkdirSync(shots, {recursive: true});
const h = await startHarness({root: new URL('..', import.meta.url).pathname, width, height}), steps = [];
const step = async (name, code, expect) => { let v, ok = false; try { v = await h.run(code); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v).slice(0, 600))); return v; };
const shot = n => shots && h.shot(join(shots, size + '-' + n + '.png'));
// Open a castle from the settlement page's own pickers and return its card.
const CARD = `const card=async id=>{await page('Daily life');let s;for(let i=0;i<60;i++){await sleep(150);s=[...document.querySelectorAll('.ioTownHost select')];if(s.length>=3)break;}s[0].value=[...s[0].options].find(o=>o.textContent==='Ashford').value;s[0].onchange();s[1].value='fortress';s[1].onchange();s[2].value=id;s[2].onchange();for(let i=0;i<80;i++){await sleep(150);const c=$q('.ioCastle');if(c){c.open=true;return c;}}throw Error('no castle card; the page shows '+(document.querySelector('.ioTown')?.textContent??'nothing').slice(0,60));};`;
try {
  await joinAsNewPlayer(h, 'Role Lord');
  await h.advance(10);
  let castle;
  await h.restart(w => {
    const a = Object.values(w.actors).find(x => x.name.startsWith('Role Lord')); a.gold = 500; a.food = 500; a.age = Math.max(a.age ?? 30, 30);
    castle = Object.keys(w.castles).filter(p => p.startsWith('region-1')).sort()[0]; w.geography.places[castle].owner = a.id;
    for (const x of Object.values(w.actors)) if (x.kind === 'npc' && x.regionId === 'region-1') (x.trust ??= {})[a.id] = 70;
  });
  await h.run('await refresh();await sleep(600);');
  const id = JSON.stringify(castle);
  await step('a castle lord with no kingdom sees their own household and may order it', CARD + `const c=await card(${id});const v=(await api('/settlement?place='+${id})).castle;return {manage:v.canManage,rules:(await state()).royalCouncil.domains.length,t:c.textContent.slice(0,200),wide:document.documentElement.scrollWidth-innerWidth};`, v => v.manage && v.rules === 0 && v.wide <= 1);
  await step('they enlist a guard from the card and pay them from their own purse', CARD + `const c=await card(${id});const before=(await api('/settlement?place='+${id})).castle.guards.length;const b=[...c.querySelectorAll('button')].find(b=>b.textContent==='Enlist guard');b.scrollIntoView({block:'center'});b.click();let n=before;for(let i=0;i<40&&n===before;i++){await sleep(150);const yes=$q('.ioKitSheet .ioBtn.primary');if(yes&&!yes.disabled)yes.click();n=(await api('/settlement?place='+${id})).castle.guards.length;}await sleep(400);return {before,n,gold:(await state()).actor.gold};`, v => v.n === v.before + 1); await shot('01-lord');
  await step('a lord who rules no kingdom cannot command the kingdom', `try{await api('/council',{action:'order',kind:'patrol',region:'region-1',official:'npc-1-1',budget:96});return {m:'accepted'};}catch(e){return {m:e.message};}`, v => /Only the ruler/.test(v.m));
  const paid = await h.run('return (await state()).actor.gold;');
  await h.advance(21); await h.run('await refresh();await sleep(400);');
  const kept = await step('three weeks on the guard serves and has been paid by the owner', `return {guards:(await api('/settlement?place='+${id})).castle.guards,gold:(await state()).actor.gold};`, v => v.guards.length >= 1 && v.gold < paid);
  await h.restart(w => { const a = Object.values(w.actors).find(x => x.name.startsWith('Role Lord')); a.items = {blade: {id: 'blade', type: 'riding_gear', durability: 80, quality: 50, history: [{owner: 'x', event: 'earned'}, {owner: 'x', event: 'carried', day: 12, deed: 'won the war of Ashford and Redvale'}, {owner: a.id, event: 'inherited'}]}}; a.military = {experience: 25, victories: 3, defeats: 1, doctrine: 'balanced', served: 200, knighted: {by: 'crown-1', day: w.day, region: 'region-1'}}; });
  await h.run('await refresh();await sleep(600);');
  await step('the guard is still there after a restart', `return (await api('/settlement?place='+${id})).castle.guards.map(g=>g.id);`, v => JSON.stringify(v) === JSON.stringify(kept.guards.map(g => g.id)));
  await step('a knight reads their own standing on the page', `const sec=await page('Household and works');const s=(await state()).soldiering.own;return {s,t:sec.textContent.slice(0,800),wide:document.documentElement.scrollWidth-innerWidth};`, v => v.s.title === 'Knight' && /Your standing in arms: Knight, 2\d\d days of service, 4 battles, knighted by/.test(v.t) && !/undefined|NaN|crown-\d/.test(v.t) && v.wide <= 1); await shot('02-knight');
  await step('gear shows the wars it was carried through, without naming anyone', `let t='';for(const n of ['Character','Family','Belongings','Household and works','Daily life']){try{const sec=await page(n);}catch{}if(/Carried when its bearer/.test(document.body.textContent))break;}const p=[...document.querySelectorAll('p')].find(p=>/Carried when its bearer/.test(p.textContent));return {t:p?.textContent,wide:document.documentElement.scrollWidth-innerWidth};`, v => /won the war of Ashford and Redvale \(day 12\)\. Passed down as an inheritance\./.test(v.t ?? '') && v.wide <= 1);
  await step('searching the menu for armour leads to the wardrobe', `const find=()=>$q('input[aria-label="Find a game section"]');if(!find()){const b=[...document.querySelectorAll('button[aria-label="Character"],button.ioDest')].find(b=>/Character/.test(b.getAttribute('aria-label')||b.textContent));b?.click();await sleep(500);if(!find()){b?.click();await sleep(600);}}const box=find();if(!box)return {nobox:true};box.value='armour';box.dispatchEvent(new Event('input',{bubbles:true}));await sleep(500);const hit=[...document.querySelectorAll('.ioFindResults button')].find(b=>/Armour, wardrobe & health/.test(b.textContent));if(!hit)return {nohit:box.parentElement.nextElementSibling?.textContent};hit.click();let w;for(let i=0;i<60&&!w;i++){await sleep(200);w=$q('.ioWardrobe');}await sleep(800);const tab=w&&[...w.querySelectorAll('button')].find(b=>/^Armour/.test(b.textContent.trim()));w?.scrollIntoView();return {w:!!w,tab:!!tab,buttons:w&&!tab?[...w.querySelectorAll('button')].map(b=>b.textContent.trim()).slice(0,12):null,wide:document.documentElement.scrollWidth-innerWidth};`, v => v.w && v.tab && v.wide <= 1); await shot('03-armour');
  await step('a knight cannot knight others without a kingdom', `try{await api('/knight',{other:'npc-1-1'});return {m:'accepted'};}catch(e){return {m:e.message};}`, v => v.m !== 'accepted');
} finally { await h.close(); }
console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exitCode = steps.every(Boolean) ? 0 : 1;
