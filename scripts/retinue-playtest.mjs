#!/usr/bin/env node
// Living retinue playthrough in headless Chrome on an isolated server with a temporary world, desktop then phone.
// The officers, their loyalty and one open mission are fixtures; sending, asking, beginning and ordering use the page's buttons.
//   scripts/heavy.sh node scripts/retinue-playtest.mjs --out DIR
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';
const at = process.argv.indexOf('--out'), out = resolve(at > 0 ? process.argv[at + 1] : 'retinue-playtest'); mkdirSync(out, {recursive: true});
const report = {}, root = new URL('..', import.meta.url).pathname; let failed = false;
await Promise.all([['desktop', 1280, 800], ['phone', 390, 844]].map(async ([name, width, height]) => {
  const h = await startHarness({root, width, height}), r = report[name] = {};
  try {
    await joinAsNewPlayer(h, 'Retinue Tester');
    r.fixture = await h.restart(w => {
      const a = Object.values(w.actors).find(x => x.name === 'Retinue Tester'), g = w.geography.places, realm = a.realm;
      const town = Object.values(g).filter(p => p.region === a.regionId && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1)[0].id;
      const friends = Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && !x.accountId && x.age >= 25 && !x.provisionalAge && x.realm === realm && x.regionId === a.regionId && !w.exploration?.journeys?.[x.id] && !Object.values(g).some(p => p.commander === x.id || p.governor === x.id) && !Object.values(w.regions).some(q => q.owner === x.id) && !Object.values(w.missions).some(m => m.assignment?.actorId === x.id)).slice(-2);
      w.exploration ??= {}; for (const k of ['journeys', 'locations', 'encounters']) w.exploration[k] ??= {};
      for (const x of [a, ...friends]) w.exploration.locations[x.id] = town; delete w.exploration.journeys[a.id];
      w.battleCommand ??= {plans: {}, officers: {}, offers: {}}; w.fealty ??= {};
      for (const f of friends) { w.battleCommand.officers[f.id] = {lord: a.id, officer: f.id, status: 'active', day: w.day}; w.fealty[f.id] = {lord: a.id, loyalty: 95, grievances: 0}; Object.assign(f, {soldiers: 0, army: {}, gold: 500, food: 500, health: 100, skill: 100, rank: 3}); }
      Object.assign(a, {food: 500, gold: 500, skill: 100});
      const issuer = w.regions[a.regionId].owner, base = {category: 'exploration', objective: 'Chart the old road.', difficulty: 0, duration: 2, approaches: ['investigate', 'negotiate'], cost: {gold: 5, food: 5, soldiers: 0}, reward: {gold: 400, renown: 5, influence: 5, experience: 50}, regionId: a.regionId, realm, issuerId: issuer, obligation: 'optional', minimumRank: 0, targetId: null, created: w.day, expires: w.day + 30, status: 'available', escrow: 400, responses: {}};
      for (const [id, title] of [['play-1', 'Chart roads'], ['play-2', 'Survey wilderness']]) w.missions[id] = {...base, id, title, templateId: 'exploration-3', cost: {...base.cost}, reward: {...base.reward}, responses: {}};
      return {lord: a.id, friends: friends.map(f => f.id), town};
    });
    const [x, y] = r.fixture.friends, ex = () => h.run(`return await api('/exploration');`);
    const openCard = async () => { await h.send('Page.navigate', {url: h.base + '/'}); await sleep(1500); await h.run(`for(let i=0;i<120&&!window.IronNav?.go('Daily life');i++)await sleep(250);for(let i=0;i<80&&!$q('.ioRetinue');i++)await sleep(250);if(!$q('.ioRetinue'))throw Error('no retinue card');$q('.ioRetinue').open=true;await sleep(300);`); };
    const find = `const card=()=>$q('.ioRetinue');const vis=async()=>{for(let i=0;i<80&&!card();i++)await sleep(250);card().open=true;};`;
    const choose = id => h.run(find + `await vis();const s=card().querySelector('select');s.value='${id}';s.onchange();return s.value;`);
    const click = label => h.run(find + `await vis();const f=()=>[...card().querySelectorAll('button')].find(b=>b.textContent.startsWith(${JSON.stringify(label)})&&!b.disabled);for(let i=0;i<60&&!f();i++)await sleep(250);if(!f())throw Error('no button '+${JSON.stringify(label)}+' in '+card()?.innerText);f().click();await sleep(1500);for(let i=0;i<60&&$q('.ioRetinue [aria-busy=true]');i++)await sleep(250);await sleep(400);return true;`);
    const look = async step => { const s = await h.run(find + `await vis();$a('button').filter(b=>/^(×|Dismiss)/.test(b.textContent)).forEach(b=>b.click());card().scrollIntoView({block:'start'});window.scrollBy(0,-70);await sleep(300);const c=[...card().querySelectorAll('button,select')].map(b=>b.getBoundingClientRect());return {small:c.filter(b=>b.height<40).length,off:c.filter(b=>b.left<0||b.right>innerWidth+1).length,overflow:document.documentElement.scrollWidth>innerWidth+1,text:card().innerText.slice(0,900)};`); (r.steps ??= []).push({step, ...s}); await h.shot(join(out, `${name}-${step}.png`)); return s; };
    const names = Object.fromEntries((await ex()).retinue.people.map(p => [p.id, p.name]));
    await openCard(); await choose('play-1'); await look('1-missions');
    await click('Send ' + names[x]); r.sent = (await ex()).retinue.away.map(q => [q.id, q.expected]); await openCard(); await look('2-away');
    // a shared mission with the other officer: ask, see the terms, begin
    await choose('play-2'); await h.run(find + `await vis();const c=card().querySelector('input[data-person="${y}"]');c.checked=true;c.onchange();`);
    await click('Ask them to join'); await look('3-terms'); r.asked = (await ex()).retinue.asked; await click('Begin the mission on these terms');
    r.shared = (await ex()).retinue.shared; await openCard(); await look('4-shared');
    await h.advance(1); await h.restart(() => {}); let v = (await ex()).retinue; r.kept = v.shared.length + v.away.length; // a server restart in the middle keeps both
    for (let i = 0; i < 8 && (v.shared.length || v.away.length); i++) { await h.advance(1); v = (await ex()).retinue; }
    r.reports = v.reports; r.present = (await ex()).party.present; r.left = v.away.length + v.shared.length;
    await openCard(); await look('5-reunited');
    // order the officers to wait, then ride away without them
    await h.run(find + `await vis();const c=card().querySelector('input[data-person="${y}"]');if(!c.checked){c.checked=true;c.onchange();}`); await click('Order ' + names[y] + ' to wait here');
    r.waiting = (await ex()).retinue.away.map(q => [q.id, q.order]);
    r.pageErrors = h.log;
    const met = r.reports.filter(q => q.event === 'reunited');
    r.ok = r.sent.length === 1 && r.sent[0][0] === x && r.asked.answers[0].yes && r.shared.length === 1 && r.kept >= 1 && r.left === 0 && met.length === 1 && met[0].paid === Math.floor(met[0].earned * .05) && met[0].paid > 0 && r.waiting.length === 1
      && r.steps.every(s => !s.small && !s.off && !s.overflow) && !h.log.some(l => l.startsWith('exception'));
  } catch (e) { r.ok = false; r.error = String(e.message).slice(0, 900); r.pageErrors = h.log; await h.shot(join(out, `${name}-error.png`)).catch(() => {}); }
  failed ||= !r.ok; await h.close();
}));
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
for (const [k, r] of Object.entries(report)) console.log(k, JSON.stringify({ok: r.ok, error: r.error, sent: r.sent, shared: r.shared?.length, kept: r.kept, left: r.left, reports: r.reports, waiting: r.waiting, pageErrors: r.pageErrors, layout: r.steps?.map(s => [s.step, s.small, s.off, s.overflow])}));
process.exit(failed ? 1 : 0);
