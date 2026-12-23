#!/usr/bin/env node
// Retire for the night in headless Chrome (isolated server, temporary world), desktop and phone: choose the inn, sleep two
// nights, read the account of them, put it away, and set the next night in the church. About a minute.
//   scripts/heavy.sh node scripts/lodging-playtest.mjs --out DIR
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';
const at = process.argv.indexOf('--out'), out = resolve(at > 0 ? process.argv[at + 1] : 'lodging-playtest'); mkdirSync(out, {recursive: true});
const report = {}, root = new URL('..', import.meta.url).pathname; let failed = false;
await Promise.all([['desktop', 1280, 800], ['phone', 390, 844]].map(async ([name, width, height]) => {
  const h = await startHarness({root, width, height}), r = report[name] = {steps: []};
  try {
    await joinAsNewPlayer(h, 'Lodging Tester');
    await h.restart(w => { const a = Object.values(w.actors).find(x => x.name === 'Lodging Tester'); const town = Object.values(w.geography.places).filter(p => p.region === a.regionId && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1)[0].id; w.exploration ??= {}; for (const k of ['journeys', 'locations', 'encounters']) w.exploration[k] ??= {}; w.exploration.locations[a.id] = town; Object.assign(a, {health: 40, gold: 100, food: 100}); });
    const until = `const until=async(f,what)=>{for(let i=0;i<240;i++){const v=f();if(v)return v;await sleep(100);}throw Error('waited for '+what+': '+($q('main')?.innerText??'').slice(0,300));};`;
    const open = async sel => { await h.send('Page.navigate', {url: h.base + '/'}); await h.run(until + `await until(()=>window.IronNav?.go('Daily life'),'nav');(await until(()=>$q('${sel}'),'${sel}')).open=true;`); };
    const look = async (step, sel) => { const s = await h.run(`$a('button').filter(b=>/^(×|Dismiss)/.test(b.textContent)).forEach(b=>b.click());const c=$q('${sel}');c.open=true;c.scrollIntoView({block:'start'});window.scrollBy(0,-70);await sleep(200);const k=[...c.querySelectorAll('button,select')].map(b=>b.getBoundingClientRect());return {small:k.filter(b=>b.height<40).length,off:k.filter(b=>b.left<0||b.right>innerWidth+1).length,overflow:document.documentElement.scrollWidth>innerWidth+1,text:c.innerText.slice(0,900)};`); r.steps.push({step, ...s}); await h.shot(join(out, `${name}-${step}.png`)); };
    const click = (sel, label, done) => h.run(until + `const b=await until(()=>[...($q('${sel}')?.querySelectorAll('button')??[])].find(b=>b.textContent.startsWith(${JSON.stringify(label)})&&!b.disabled),${JSON.stringify(label)});b.click();await until(()=>{${done}},'result of '+${JSON.stringify(label)});`);
    const me = () => h.run(`const s=await state(),e=await api('/exploration');return {gold:s.actor.gold,health:s.actor.health,lodging:e.lodging};`);
    await open('.ioLodging'); await look('1-choices', '.ioLodging');
    await h.run(`const s=$q('.ioLodging select');s.value='2';s.onchange();`); await click('.ioLodging', 'Retire: A room at', `return /^Resting/.test($q('.ioLodging summary')?.textContent??'')`); await look('2-resting', '.ioLodging');
    r.before = await me(); await h.advance(2); r.after = await me();
    await open('.ioBriefingAway'); await look('3-briefing', '.ioBriefingAway'); await click('.ioBriefingAway', 'Put this account away', `return !$q('.ioBriefingAway')`);
    await open('.ioLodging'); await click('.ioLodging', 'Retire: A pallet in the church', `return /church/.test($q('.ioLodging summary')?.textContent??'')`); r.end = await me(); r.pageErrors = h.log;
    r.ok = r.after.health >= r.before.health + 10 && r.after.lodging.briefing.lines.filter(l => /You slept.*Paid 5 gold/.test(l.text)).length === 2 && r.end.lodging.briefing === null && r.end.lodging.stay.kind === 'church' && r.steps.every(s => !s.small && !s.off && !s.overflow) && !h.log.some(l => l.startsWith('exception'));
  } catch (e) { r.ok = false; r.error = String(e.message).slice(0, 700); r.pageErrors = h.log; await h.shot(join(out, `${name}-error.png`)).catch(() => {}); }
  failed ||= !r.ok; await h.close();
}));
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
for (const [k, r] of Object.entries(report)) console.log(k, JSON.stringify({ok: r.ok, error: r.error, gold: [r.before?.gold, r.after?.gold], health: [r.before?.health, r.after?.health], briefing: r.after?.lodging.briefing, pageErrors: r.pageErrors, layout: r.steps.map(s => [s.step, s.small, s.off, s.overflow])}));
process.exit(failed ? 1 : 0);
