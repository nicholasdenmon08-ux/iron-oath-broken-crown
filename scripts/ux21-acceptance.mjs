#!/usr/bin/env node
// Rowan's acceptance journey for #21 + #23 (isolated local world, real UI, desktop or phone).
// It sets out from the journey dialog to a NEARBY destination. It then takes the shorter road (reroute), does a
// legitimate action on the road whose result persists, arrives, and stands in the settlement. Every step is
// checked against the canonical server state (GET /exploration journeyView, /state), not against the preview alone.
//
// Reroute fixture: a fresh world plans every journey on the current road network, so no shorter road exists and
// the card must show Reroute as unavailable, with its reason; that is asserted first. To exercise a real reroute,
// the script stops the isolated server and stores the same journey on a longer road through a neighbouring place,
// the way journeys planned on the old road network were stored (the live Westmark report). It then restarts the
// server on the same temporary world. Only the throwaway world file is touched.
//   node scripts/ux21-acceptance.mjs [--width 390 --height 844] [--gpu yes] [--shots DIR] [--out DIR]
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execSync} from 'node:child_process';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : (i > 0 ? 'yes' : d); };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), gpu = arg('gpu', 'no') !== 'no';
const root = arg('root', new URL('..', import.meta.url).pathname), view = width < 700 ? 'phone' : 'desktop';
const shots = arg('shots', null); if (shots) mkdirSync(shots, {recursive: true});
const commit = (() => { try { return execSync('git rev-parse --short HEAD', {cwd: root}).toString().trim(); } catch { return 'unknown'; } })();
const h = await startHarness({root, width, height, gpu});
const steps = [], pictures = [];
const shot = async n => { if (!shots) return; const at = new Date().toISOString(), file = join(shots, `${at.replace(/[:.]/g, '-')}-${commit}-${view}-${n}.png`); await h.shot(file); pictures.push({file, at, commit, view, step: n}); };
async function step(name, code, expect) {
  let v, ok = false;
  try { v = await h.run(code); ok = !!expect(v); } catch (e) { v = {error: e.message}; }
  steps.push({name, ok, v}); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(v).slice(0, 300));
  return v;
}
const NET = `if(!window.__uxNetOn){window.__uxNetOn=1;window.__uxNet=[];const f0=window.fetch;window.fetch=async(u,o)=>{const m=(o?.method??'GET').toUpperCase();const rec={url:String(u).replace(location.origin,''),body:o?.body,status:0};if(m==='POST')window.__uxNet.push(rec);const r=await f0(u,o);rec.status=r.status;return r};}`;
const CARD = `async function card(){await page('Daily life');for(let i=0;i<80&&!$q('main > section:not([hidden]) .ioTownTravel');i++)await sleep(250);await sleep(300);return $q('main > section:not([hidden]) .ioTownTravel');}
const jview=async()=>(await api('/exploration')).journeyView??null;
const btn=(c,re)=>[...(c?.querySelectorAll('button')??[])].find(b=>re.test(b.textContent));`;

try {
  console.log('joined', JSON.stringify(await joinAsNewPlayer(h)));
  await h.advance(1); await h.run('await refresh();');

  // 1. choose the nearest reachable settlement by the server's own preview
  const pick = await step('a nearby destination, chosen by the server preview (1-3 days)', `const ex=await api('/exploration');const here=ex.places.find(p=>p.id===ex.location);
    const near=ex.places.filter(p=>p.id!==ex.location&&['city','village','town','fiefdom','fortress'].includes(p.type)&&p.parent!==ex.location&&here?.parent!==p.id)
      .map(p=>({p,d:Number.isFinite(p.x)&&Number.isFinite(here?.x)?Math.hypot(p.x-here.x,p.y-here.y):1e9})).sort((a,b)=>a.d-b.d).slice(0,10);
    const out=[];for(const {p} of near){const v=await api('/travel/preview?to='+encodeURIComponent(p.id)).catch(e=>({ok:false,why:e.message}));if(v.ok&&v.route?.days>=1)out.push({id:p.id,name:p.name,type:p.type,days:v.route.days,food:v.route.food});await sleep(150);}
    const rank=t=>({city:0,village:1,town:1,fortress:2,fiefdom:3}[t]??4);out.sort((a,b)=>a.days-b.days||rank(a.type)-rank(b.type));return {from:here?.name,choice:out[0]??null,others:out.slice(1,4)};`, v => v.choice && v.choice.days <= 3);
  const dest = pick.choice;

  // 2. set out from the journey dialog; the result's arrival day is the server's canonical arrival
  await step('set out from the dialog: one order, the result names the road and the canonical arrival day', `${NET}${CARD}const s0=await state();await page('Map');await sleep(600);
    (await import('/travel-ui.js?v=2')).confirmTravel({to:${JSON.stringify(dest.id)},name:${JSON.stringify(dest.name)},api,done:refresh});
    for(let i=0;i<60&&!$q('.ioKitSheet .ioBtn.primary:not([disabled])');i++)await sleep(150);
    window.__uxNet.length=0;const go=$q('.ioKitSheet .ioBtn.primary');go.click();const pending=go.getAttribute('aria-busy')==='true';go.click();
    for(let i=0;i<80&&!$q('main > section:not([hidden]) .ioOutcome');i++)await sleep(150);await sleep(300);
    const o=$q('main > section:not([hidden]) .ioOutcome')?.textContent??'';const jv=await jview();const st=await state();
    return {pending,orders:window.__uxNet.filter(r=>r.url==='/personal-travel').length,text:o,day:st.day,jv:jv&&{to:jv.to.name,arrivalDay:jv.arrivalDay,totalDays:jv.totalDays,dayOfJourney:jv.dayOfJourney,heading:jv.heading,via:jv.via,reroute:jv.reroute,turnBack:jv.turnBack},previewDays:${dest.days},food:[s0.actor.food,st.actor.food]};`,
    v => v.pending && v.orders === 1 && v.jv?.to === dest.name && v.text.includes('arrives on day ' + v.jv.arrivalDay) && v.jv.arrivalDay === v.day + v.jv.totalDays - v.jv.dayOfJourney + 1);
  await shot('01-set-out-result');

  // 3. the travelling card agrees with the server; a fresh journey has no shorter road, so Reroute says why
  await step('the travelling card shows the server journey: destination, heading, day N of M, arrival; Reroute is disabled with its reason', `${CARD}const c=await card();const jv=await jview();
    const rr=btn(c,/shorter road/i),tb=btn(c,/^(Turn back|Stay at)/);window.__uxNet=window.__uxNet??[];const n0=(window.__uxNet??[]).length;rr?.click();await sleep(400);
    return {text:c?.textContent,dayN:jv.dayOfJourney,total:jv.totalDays,arrival:jv.arrivalDay,heading:jv.heading,to:jv.to.name,rrDisabled:rr?.disabled,rrWhy:rr?.parentElement?.querySelector('.ioWhy')?.textContent,rrAvail:jv.reroute.available,tb:tb?.textContent,tbText:jv.turnBack.text,posted:(window.__uxNet??[]).length-n0,progress:c?.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')};`,
    v => v.text?.startsWith('Travelling to ' + v.to) && v.text.includes('Day ' + v.dayN + ' of ' + v.total) && v.text.includes('arrives on day ' + v.arrival) && (!v.heading || v.text.includes('heading ' + v.heading))
      && v.rrAvail === false && v.rrDisabled === true && /shorter road/i.test(v.rrWhy ?? '') && v.posted === 0 && v.tb && (!v.tbText || v.text.includes(v.tbText)) && v.progress === String(v.dayN));
  await shot('02-travelling-no-shorter-road');

  // 4. fixture: the same journey stored on a longer road through a neighbouring place (as the old network did)
  const actor = await h.run('return (await state()).actor.id;');
  const fixture = await h.restart(async w => {
    const {transport, planRoute} = await import(new URL('../travel-network.js', import.meta.url));
    const j = w.exploration.journeys[actor], best = j.route, t = transport(w), o = best.via[0], onBest = new Set(best.via), O = t.byId.get(o);
    // the same journey stored on a longer road: out to a nearby place off the best road, then on to the destination
    const cands = [...t.byId.entries()].filter(([id]) => !onBest.has(id) && w.geography?.places?.[id]).map(([id, n]) => [id, Math.hypot(n.x - O.x, n.y - O.y)]).sort((a, b) => a[1] - b[1]).slice(0, 80);
    let worst = null;
    for (const [n] of cands) {
      const first = planRoute(w, o, n, {mode: best.mode ?? 'foot'}), leg = first && planRoute(w, n, j.destination, {mode: best.mode ?? 'foot'});
      if (!leg) continue; const days = first.days + leg.days;
      if (days <= best.days + 1 || days > best.days + 5) continue;
      worst = {days, edges: [...first.edges, ...leg.edges], via: [...first.via, ...leg.via.slice(1)], length: Math.round(((first.length ?? 0) + (leg.length ?? 0)) * 10) / 10, through: w.geography.places[n].name}; break;
    }
    if (!worst) return {ok: false};
    j.route = {...best, days: worst.days, edges: worst.edges, via: worst.via, length: worst.length};
    j.food = Math.max(j.food ?? 0, Math.ceil((j.food ?? 0) * worst.days / Math.max(1, best.days)));
    j.due = j.departed + worst.days;
    return {ok: true, through: worst.through, days: worst.days, bestDays: best.days};
  });
  console.log('fixture', JSON.stringify(fixture));
  await h.send('Page.navigate', {url: h.base + '/'}); await sleep(3500);
  await h.run(`for(let i=0;i<60&&!window.IronNav;i++)await sleep(250);await sleep(800);`);

  // 5. reroute: pending, one order, result on the card with the new canonical arrival; the offer is spent afterwards
  await step('Reroute: the offer uses the server words; pending, one order, the result stays on the card with the new arrival day', `${NET}${CARD}let c=await card();const before=await jview();const s0=await state();
    const rr=btn(c,/shorter road/i);const offer=rr?.parentElement?.textContent;window.__uxNet.length=0;rr.click();const pending=rr.getAttribute('aria-busy')==='true'||rr.disabled;rr.click();
    for(let i=0;i<80&&!$q('main > section:not([hidden]) .ioTripOutcome');i++)await sleep(150);await sleep(400);
    c=$q('main > section:not([hidden]) .ioTownTravel');const after=await jview();const st=await state();
    return {offer,serverText:before.reroute.text,beforeArrival:before.arrivalDay,afterArrival:after.arrivalDay,pending,orders:window.__uxNet.filter(r=>r.url==='/army'&&/reroute/.test(r.body??'')).length,
      result:c?.querySelector('.ioTripOutcome')?.textContent,role:c?.querySelector('.ioTripOutcome')?.getAttribute('role'),card:c?.textContent,nowAvail:after.reroute.available,
      nowDisabled:btn(c,/shorter road/i)?.disabled,food:[s0.actor.food,st.actor.food]};`,
    v => fixture.ok && v.offer?.includes(v.serverText) && v.pending && v.orders === 1 && v.afterArrival < v.beforeArrival && (v.result ?? '').includes('on day ' + v.afterArrival)
      && v.role === 'status' && v.card.includes('arrives on day ' + v.afterArrival) && v.nowAvail === false && v.nowDisabled === true);
  await shot('03-rerouted-result');

  // 6. a legitimate action on the road: buy provisions at the regional market; the result persists
  await step('on the road: buy provisions at the regional market; the result and the new gold persist after leaving and returning', `${NET}${CARD}const s0=await state();let sec=await page('Market');await sleep(400);
    const b=sec.querySelector('.ioGood[data-good=food] button[data-side=buy]');window.__uxNet.length=0;b.click();for(let i=0;i<60&&!sec.querySelector('.ioOutcome');i++)await sleep(150);await sleep(300);
    const s1=await state();await page('Daily life');await sleep(500);sec=await page('Market');await sleep(500);const o=sec.querySelector('.ioOutcome');const jv=await jview();
    return {ok:o?.classList.contains('ok'),text:o?.textContent,gold:[s0.actor.gold,s1.actor.gold],food:[s0.actor.inventory?.food??0,s1.actor.inventory?.food??0],stillTravelling:!!jv,posts:window.__uxNet.length};`,
    v => v.ok && v.gold[1] < v.gold[0] && v.text.includes('now ' + v.gold[1]) && v.stillTravelling && v.posts === 1);
  await shot('04-on-the-road-action');

  // 7. arrival: advance the QA clock to the canonical arrival day; the party is in the destination and can walk it
  const arrival = await h.run('return (await api("/exploration")).journeyView?.arrivalDay;');
  const today = await h.run('return (await state()).day;');
  if (arrival > today) await h.advance(arrival - today);
  await step('arrival on the canonical day: located in the destination, no travelling card, the walkable settlement and its people', `await refresh();await sleep(400);const ex=await api('/exploration');const st=await state();
    await page('Daily life');for(let i=0;i<80&&!$q('main > section:not([hidden]) .ioTownStage canvas, main > section:not([hidden]) .ioTownStage img');i++)await sleep(250);await sleep(800);const sec=$q('main > section:not([hidden])');
    const stage=sec.querySelector('.ioTownStage');const head=sec.querySelector('.ioTownHead h3, .ioTownHead h4')?.textContent;
    return {day:st.day,location:ex.location,journey:!!ex.journey,jv:ex.journeyView,card:!!sec.querySelector('.ioTownTravel'),stageShown:!!stage&&getComputedStyle(stage).display!=='none',status:sec.querySelector('.ioTownStatus')?.textContent,head,people:sec.querySelectorAll('.ioTownList button').length,where:$q('.ioCrumb .ioWhere')?.textContent};`,
    v => v.day === arrival && v.location === dest.id && !v.journey && !v.jv && !v.card && v.stageShown && !/afar/i.test(v.status ?? ''));
  await shot('05-arrived-in-settlement');

  // 8. conversation with a named person who is present (#4 / #22 own the conversation; recorded for Rowan's bundle)
  await step('a named person who is present: Speak opens the conversation in the scene', `const sec=$q('main > section:not([hidden])');const people=[...sec.querySelectorAll('.ioTownList button')];
    let opened=null;for(const p of people.slice(0,12)){p.click();await sleep(500);const sp=[...sec.querySelectorAll('.ioTownPanel button')].find(b=>/^Speak with/.test(b.textContent)&&!b.disabled);if(sp){sp.click();opened=sp.textContent;break;}}
    if(!opened){const l=[...sec.querySelectorAll('button')].find(b=>/^Listen to /.test(b.textContent)&&!b.disabled);if(l){l.click();opened=l.textContent;}}
    for(let i=0;i<60&&!sec.querySelector('.ioTownConversation, .ioTownTalk p:not(.ioNote), .ioTownDone, .ioOutcome');i++)await sleep(200);await sleep(500);
    const sec2=$q('main > section:not([hidden])');const panel=sec2?.querySelector('.ioTownConversation')??sec2?.querySelector('.ioTownPanel'); // the page re-renders after speakingpanel?.scrollIntoView({block:'center'});await sleep(800);
    const who=(opened??'').replace(/^(Speak with|Listen to) /,'').trim();
    return {opened,who,text:panel?.textContent?.replace(/\s+/g,' ').slice(0,400),conversation:!!sec2?.querySelector('.ioTownConversation'),travelHere:/Travel here to meet/.test(panel?.textContent??'')};`,
    v => v.opened && v.who && (v.text ?? '').includes(v.who) && !v.travelHere);
  await shot('06-conversation');
} catch (e) { console.error('acceptance aborted', e); steps.push({name: 'aborted', ok: false, v: String(e)}); }
finally {
  const out = join(arg('out', tmpdir()), 'ux21-acceptance-' + view + '.json');
  writeFileSync(out, JSON.stringify({commit, viewport: [width, height], steps, pictures}, null, 2));
  const err = await h.close(); if (err.trim()) console.log('server stderr:', err.slice(-400));
  console.log('acceptance', steps.filter(s => s.ok).length + '/' + steps.length, out);
  process.exitCode = steps.every(s => s.ok) ? 0 : 1;
}
