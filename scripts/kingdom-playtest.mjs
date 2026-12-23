#!/usr/bin/env node
// Living kingdoms in headless Chrome (isolated server, temporary world), desktop and phone: meet a castle's household, be lodged
// by its castellan, then as ruler read the kingdom's people and work and change the household. About a minute.
//   scripts/heavy.sh node scripts/kingdom-playtest.mjs --out DIR
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';
const at = process.argv.indexOf('--out'), out = resolve(at > 0 ? process.argv[at + 1] : 'kingdom-playtest'); mkdirSync(out, {recursive: true});
const report = {}, root = new URL('..', import.meta.url).pathname; let failed = false;
await Promise.all([['desktop', 1280, 800], ['phone', 390, 844]].map(async ([name, width, height]) => {
  const h = await startHarness({root, width, height}), r = report[name] = {steps: []};
  try {
    await joinAsNewPlayer(h, 'Castle Tester'); await h.advance(1);
    await h.restart(w => { const a = Object.values(w.actors).find(x => x.name === 'Castle Tester'), castle = Object.keys(w.castles).filter(p => w.geography.places[p].region === a.regionId && !w.geography.places[p].owner).sort()[0]; w.exploration ??= {}; for (const k of ['journeys', 'locations', 'encounters']) w.exploration[k] ??= {}; w.exploration.locations[a.id] = castle; Object.assign(a, {health: 40, gold: 100, food: 100}); w.castles[castle].stores = 20; });
    const until = `const until=async(f,what)=>{for(let i=0;i<240;i++){const v=f();if(v)return v;await sleep(100);}throw Error('waited for '+what+': '+($q('main')?.innerText??'').slice(0,300));};`;
    const open = async sel => { await h.send('Page.navigate', {url: h.base + '/'}); await h.run(until + `await until(()=>window.IronNav?.go('Daily life'),'nav');(await until(()=>$q('${sel}'),'${sel}')).open=true;`); };
    const look = async (step, sel) => { const s = await h.run(until + `await until(()=>$q('${sel}'),'${sel}');$a('button').filter(b=>/^(×|Dismiss$)/.test(b.textContent)).forEach(b=>b.click());await sleep(1200);let c=await until(()=>$q('${sel}'),'${sel}');c.open=true;c.scrollIntoView({block:'start'});window.scrollBy(0,-70);await sleep(300);c=$q('${sel}');if(!c.isConnected||!c.open)throw Error('card closed or replaced');const k=[...c.querySelectorAll('button,select')].map(b=>b.getBoundingClientRect());return {small:k.filter(b=>b.height<40).length,off:k.filter(b=>b.left<0||b.right>innerWidth+1).length,overflow:document.documentElement.scrollWidth>innerWidth+1,text:c.innerText.slice(0,1500)};`); r.steps.push({step, ...s}); await h.shot(join(out, `${name}-${step}.png`)); };
    const click = (sel, label, done) => h.run(until + `const b=await until(()=>[...($q('${sel}')?.querySelectorAll('button')??[])].find(b=>b.textContent.startsWith(${JSON.stringify(label)})&&!b.disabled),${JSON.stringify(label)});b.click();await until(()=>{${done}},'result of '+${JSON.stringify(label)});`);
    const me = () => h.run(`const s=await state(),e=await api('/exploration');return {gold:s.actor.gold,health:s.actor.health,lodging:e.lodging,place:e.location};`);
    await open('.ioCastle'); await click('.ioCastle', 'Speak with', `return $q('.ioCastleWord')`); await look('1-household', '.ioCastle');
    await open('.ioLodging'); await click('.ioLodging', 'Ask for hospitality', `return [...($q('.ioLodging')?.querySelectorAll('button')??[])].some(b=>b.textContent.startsWith('Retire: Guest chamber')&&!b.disabled)`); await click('.ioLodging', 'Retire: Guest chamber', `return /^Resting/.test($q('.ioLodging summary')?.textContent??'')`); r.before = await me(); await h.advance(1); r.after = await me();
    await h.advance(28); await h.restart(w => { const a = Object.values(w.actors).find(x => x.name === 'Castle Tester'); w.regions[a.regionId].owner = a.id; });
    await open('.ioStewardship'); await look('2-people-and-work', '.ioStewardship');
    await open('.ioCastle'); await click('.ioCastle', 'Dismiss', `return /vacant/.test($q('.ioCastle')?.innerText??'')`); await click('.ioCastle', 'Appoint', `return /appointed|promoted/.test($q('.ioCastle')?.innerText??'')`); await look('3-ruler', '.ioCastle'); r.pageErrors = h.log;
    r.ok = r.after.lodging.stay === null && r.after.health > r.before.health && /not mine/.test(r.steps[0].text) && /People/.test(r.steps[1].text) && /Under arms/i.test(r.steps[1].text) && r.steps.every(s => !s.small && !s.off && !s.overflow) && !h.log.some(l => l.startsWith('exception'));
  } catch (e) { r.ok = false; r.error = String(e.message).slice(0, 700); r.pageErrors = h.log; await h.shot(join(out, `${name}-error.png`)).catch(() => {}); }
  failed ||= !r.ok; await h.close();
}));
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
for (const [k, r] of Object.entries(report)) console.log(k, JSON.stringify({ok: r.ok, error: r.error, gold: [r.before?.gold, r.after?.gold], health: [r.before?.health, r.after?.health], pageErrors: r.pageErrors, layout: r.steps.map(s => [s.step, s.small, s.off, s.overflow])}));
process.exit(failed ? 1 : 0);
