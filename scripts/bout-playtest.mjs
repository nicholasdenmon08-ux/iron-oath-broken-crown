#!/usr/bin/env node
// Friendly bout playthrough in headless Chrome, desktop then phone, on an isolated server with a temporary world.
// The meeting, a sworn officer and equipment are placed in that temporary world as fixtures; everything after that is
// done with the page's own buttons: side against side, every action, the result, moving on, and setting out again.
//   scripts/heavy.sh node scripts/bout-playtest.mjs --out DIR [--road] [--size 2..5]
// --road: no meeting is placed. The player sets out on a real journey (ROAD_ENCOUNTERS_V2 on) and is stopped on the way.
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const at = process.argv.indexOf('--out'), out = resolve(at > 0 ? process.argv[at + 1] : 'bout-playtest');
mkdirSync(out, {recursive: true});
const road = process.argv.includes('--road');
if (road) Object.assign(process.env, {ROAD_ENCOUNTERS_V2: 'on', ROAD_ENCOUNTERS_V2_BASE: '1'}); // inherited by the isolated server only
const size = Number(process.argv[process.argv.indexOf('--size') + 1]) || 2, words = ['', 'one', 'two', 'three', 'four', 'five'];
const report = {}, root = new URL('..', import.meta.url).pathname;
let failed = false;
await Promise.all([['desktop', 1280, 800], ['phone', 390, 844]].map(async ([name, width, height]) => {
  const h = await startHarness({root, width, height}), r = report[name] = {steps: []};
  try {
    await joinAsNewPlayer(h, 'Bout Tester');
    await h.restart(w => { // a fixture in the temporary world
      const a = Object.values(w.actors).find(x => x.name === 'Bout Tester'), g = w.geography.places;
      const [foe, ...friends] = Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && !x.accountId && x.age >= 25 && !x.provisionalAge && x.regionId === a.regionId && !w.exploration?.journeys?.[x.id] && !Object.values(g).some(p => p.commander === x.id || p.governor === x.id) && !Object.values(w.regions).some(z => z.owner === x.id)).slice(0, size + 1);
      const place = w.exploration?.locations?.[a.id] ?? Object.values(g).find(p => p.region === a.regionId && p.type === 'city').id;
      w.exploration ??= {}; for (const k of ['journeys', 'locations', 'encounters']) w.exploration[k] ??= {};
      for (const x of [a, ...friends]) w.exploration.locations[x.id] = place; delete w.exploration.journeys[a.id];
      if (road) delete w.exploration.encounters[a.id]; else w.exploration.encounters[a.id] = {day: w.day, place, contact: foe.id, name: foe.name, kind: 'roadside pilgrim'};
      w.battleCommand ??= {plans: {}, officers: {}, offers: {}};
      for (const f of friends) w.battleCommand.officers[f.id] = {lord: a.id, officer: f.id, status: 'active', day: w.day};
      w.fealty ??= {}; for (const f of friends) { w.fealty[f.id] = {lord: a.id, loyalty: 80, grievances: 0}; f.soldiers = 0; f.army = {}; f.relationships = {...f.relationships, [a.id]: {trust: 70}}; }
      friends[0].items = {fp: {id: 'fp', type: 'pollaxe', durability: 100, quality: 50, history: []}}; friends[0].equipment = {main: 'fp'};
      a.items = {...a.items, bs: {id: 'bs', type: 'arming_sword', durability: 100, quality: 50, history: []}, bh: {id: 'bh', type: 'mail_hauberk', durability: 100, quality: 50, history: []}};
      a.equipment = {...a.equipment, main: 'bs', torso: 'bh'}; a.food = 200;
    });
    const where = () => h.run(`const e=await api('/exploration');return {journey:e.journey,encounter:e.encounter,location:e.location,bout:e.bout};`);
    let stop = null;
        const party = () => h.run(`return (await api('/exploration')).party;`), openTown = need => h.run(`for(let i=0;i<120&&!window.IronNav?.go('Daily life');i++)await sleep(250);for(let i=0;i<80&&!$q('${need}');i++)await sleep(250);if(!$q('${need}'))throw Error('not shown: ${need}');`);
    if (road) { // choose the companions on the page, then cross into another kingdom
      await h.send('Page.navigate', {url: h.base + '/'}); await sleep(1500); await openTown('.ioTownParty');
      for (let k = 1; k < size; k++) await h.run(`const n=()=>$a('.ioTownParty button').filter(x=>x.textContent.includes('comes with you')).length,was=n();for(let i=0;i<80&&!$q('.ioTownParty');i++)await sleep(250);$q('.ioTownParty').open=true;const b=$a('.ioTownParty button').find(x=>x.textContent.startsWith('Ask ')&&!x.disabled);if(!b)throw Error('nobody to ask');b.click();for(let i=0;i<80&&n()<=was;i++)await sleep(250);if(n()<=was)throw Error('not asked');await sleep(300);`);
      await h.run(`for(let i=0;i<80&&!$q('.ioTownParty');i++)await sleep(250);$q('.ioTownParty').open=true;$q('.ioTownParty').scrollIntoView({block:'start'});window.scrollBy(0,-70);await sleep(300);for(const x of $a('button').filter(x=>/^(×|Dismiss)/.test(x.textContent)))x.click();await sleep(300);`); await h.shot(join(out, `${name}-0-party.png`));
      r.party = {asked: (await party()).present.map(x => x.id), stayed: (await party()).officers.filter(x => !x.assigned).map(x => x.id)};
      r.border = await h.run(`const e=await api('/exploration');for(const p of e.neighborPlaces){const v=await api('/travel/preview?to='+p.id);if(v.ok&&v.route.days>=3){await api('/personal-travel',{destination:p.id});return {to:p.id,food:v.route.food,company:v.company};}}throw Error('no kingdom to ride to');`);
      for (let i = 0; i < 40 && !stop; i++) {
        const e = await where(); if (!e.journey) break;
        if (e.encounter?.road && e.bout?.available && Math.min(e.bout.companions.length, e.bout.seconds.length) >= size - 1) { stop = e; break; }
        if (e.encounter) await h.run(`await api('/road-encounter',{choice:'continue'});`);
        await h.advance(1);
      }
      if (!stop) throw Error('never stopped mid-journey with the party');
    }
    await h.send('Page.navigate', {url: h.base + '/'}); await sleep(1500);
    await h.run(`for(let i=0;i<120&&!window.IronNav?.go('Daily life');i++)await sleep(250);for(let i=0;i<80&&!$q('.ioTownEncounter');i++)await sleep(250);if(!$q('.ioTownEncounter'))throw Error('no encounter card');`);
    const look = async step => {
      const s = await h.run(`let b;for(let i=0;i<60&&!(b=$q('.ioTownEncounter button')?.closest('.ioTownEncounter'));i++)await sleep(250);b?.scrollIntoView({block:'start'});window.scrollBy(0,-70);await sleep(300);if(!b)return null;
        const btn=$a('.ioTownEncounter button').map(x=>{const r=x.getBoundingClientRect();return {t:x.textContent,h:Math.round(r.height),l:Math.round(r.left),r:Math.round(r.right)}});
        return {title:b.querySelector('h5')?.textContent??null,buttons:btn.map(x=>x.t),small:btn.filter(x=>x.h<40).map(x=>x.t+' '+x.h),offscreen:btn.filter(x=>x.l<0||x.r>innerWidth).map(x=>x.t),
          bars:$a('.ioTownEncounter progress').length,spill:$a('.ioBoutCard *').filter(x=>x.getBoundingClientRect().right>x.closest('.ioBoutCard').getBoundingClientRect().right+1).length,overflow:document.documentElement.scrollWidth>innerWidth+1,text:b.innerText.slice(0,900)};`);
      r.steps.push({step, ...s}); await h.shot(join(out, `${name}-${step}.png`)); return s;
    };
    // Click by label, then wait until the card has been redrawn from the server's answer.
    const click = (label, last = false) => h.run(`const last=${last};const f=()=>$a('.ioTownEncounter button').find(x=>x.textContent.startsWith(${JSON.stringify(label)})&&!x.disabled);for(let i=0;i<80&&!f();i++)await sleep(250);
      const b=f();if(!b)throw Error('no button: '+${JSON.stringify(label)}+' in '+$q('.ioTownEncounter')?.innerText);const was=$q('.ioTownEncounter')?.innerText;b.click();for(let i=0;i<160;i++){const now=$q('.ioTownEncounter');if(now?now.innerText!==was&&!now.querySelector('[aria-busy=true]'):last)break;await sleep(250);}await sleep(400);return true;`);
    await look('1-offer');
    await h.run(`for(let i=1;i<${size};i++){const p=$a('.ioTownEncounter [aria-label=Companions] button').find(x=>x.getAttribute('aria-pressed')==='false'&&!x.disabled);if(!p)throw Error('no companion to choose: '+$q('.ioTownEncounter')?.innerText);p.click();}return true;`);
    await look('1b-party'); await click('Spar ' + words[size] + ' against ' + words[size]);
    r.target = await h.run(`const c=$a('.ioBoutCard[data-id]').at(-1);c.click();const s=$a('.ioTownEncounter button').find(x=>x.textContent.startsWith('Strike'));return {chosen:c.dataset.name,pressed:c.getAttribute('aria-pressed'),strike:s.textContent};`); const start = await look('2-start');
    for (const a of ['Strike', 'Heavy strike', 'Block', 'Parry', 'Dodge', 'Catch your breath']) {
      const s = await h.run(`for(let i=0;i<60&&!$q('.ioTownEncounter button');i++)await sleep(250);return $a('.ioTownEncounter button').map(x=>x.textContent)`);
      if (!s.some(t => t.startsWith(a))) break;
      await click(a); r.used = [...(r.used ?? []), a];
    }
    r.endedEarly = /The bout is over/.test((await look('3-midway')).title ?? ''); // dice may settle it before Yield is reached
    if (await h.run(`return $a('.ioTownEncounter button').some(x=>x.textContent==='Yield')`)) { await click('Yield'); r.used.push('Yield'); }
    const end = await look('4-result');
    await click('Part as friends', true); await sleep(1500);
    r.gone = await h.run(`return !$q('.ioTownEncounter')`);
    if (road) { const e = await where(), b = stop.journey, j = e.journey; r.travel = {to: b.destination, journey: j?.destination ?? null, resumed: !!j && !j.paused && !e.encounter && j.due === b.due && e.location === stop.location && JSON.stringify(j.route) === JSON.stringify(b.route)}; }
    else r.travel = await h.run(`const ex=await api('/exploration');const p=[...ex.places,...ex.neighborPlaces].find(p=>['city','village'].includes(p.type)&&p.id!==ex.location&&p.id!==ex.town);await api('/personal-travel',{destination:p.id});const e2=await api('/exploration');return {to:p.id,journey:e2.journey?.destination??null,location:e2.location,encounter:e2.encounter,bout:e2.bout};`);
    if (road) { // ride on to the end, reload the page and the server, and find everyone where they should be
      for (let i = 0; i < 40 && (await where()).journey; i++) { if ((await where()).encounter) await h.run(`await api('/road-encounter',{choice:'continue'});`); await h.advance(1); }
      let w; await h.restart(x => { w = structuredClone(x); }); const me = Object.values(w.actors).find(x => x.name === 'Bout Tester'), at = w.exploration.locations;
      r.arrived = {place: at[me.id], kingdom: me.regionId, together: r.party.asked.length === size - 1 && r.party.asked.every(x => at[x] === at[me.id] && w.actors[x].regionId === me.regionId && !w.exploration.journeys[x]), stayed: r.party.stayed.every(x => w.actors[x].regionId !== me.regionId && at[x] !== at[me.id]), people: new Set(Object.keys(w.actors)).size};
      await h.send('Page.navigate', {url: h.base + '/'}); await sleep(1500); await openTown('.ioTownParty'); await h.run(`for(let i=0;i<80&&!$q('.ioTownParty');i++)await sleep(250);$q('.ioTownParty').open=true;$q('.ioTownParty').scrollIntoView({block:'start'});window.scrollBy(0,-70);await sleep(300);`); await h.shot(join(out, `${name}-5-arrived.png`));
      r.arrived.ok = r.arrived.place === r.border.to && r.arrived.together && r.arrived.stayed;
    }
    r.pageErrors = h.log;
    const all = r.steps;
    r.ok = start.bars === size * 4 && r.target.pressed === 'true' && r.target.strike.endsWith(r.target.chosen) && /The bout is over/.test(end.title ?? '') && (r.used.length === 7 || r.endedEarly) && r.gone && (!road || r.travel.resumed && r.arrived.ok) && (r.travel.journey === r.travel.to || r.travel.location === r.travel.to)
      && all.every(s => !s.small.length && !s.offscreen.length && !s.overflow && !s.spill) && !h.log.some(l => l.startsWith('exception'));
  } catch (e) { r.ok = false; r.error = String(e.message).slice(0, 600); r.pageErrors = h.log; await h.shot(join(out, `${name}-error.png`)).catch(() => {}); }
  failed ||= !r.ok; await h.close();
}));
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
for (const [k, r] of Object.entries(report)) console.log(k, JSON.stringify({ok: r.ok, error: r.error, used: r.used, target: r.target, gone: r.gone, travel: r.travel, party: r.party, border: r.border, arrived: r.arrived, pageErrors: r.pageErrors, steps: r.steps.map(s => ({step: s.step, title: s.title, small: s.small, offscreen: s.offscreen, overflow: s.overflow, spill: s.spill, bars: s.bars}))}));
process.exit(failed ? 1 : 0);
