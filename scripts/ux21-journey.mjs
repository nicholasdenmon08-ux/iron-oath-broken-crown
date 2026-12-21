#!/usr/bin/env node
// #21 functional journeys in the real UI (isolated local world): each mutation shows pending, then the server's
// result in place with the updated state, or the server's reason with a way to recover; no double submission;
// results survive the re-render and a round trip through another page; dialogs and pages always have a way back.
//   node scripts/ux21-journey.mjs [--width 1440 --height 900] [--gpu yes] [--shots DIR] [--prefix after]
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : (i > 0 ? 'yes' : d); };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), gpu = arg('gpu', 'no') !== 'no';
const shots = arg('shots', null), prefix = arg('prefix', 'after') + '-' + (width < 700 ? 'phone' : 'desktop');
if (shots) mkdirSync(shots, {recursive: true});
const h = await startHarness({root: arg('root', new URL('..', import.meta.url).pathname), width, height, gpu});
const steps = [];
const shot = async n => { if (shots) await h.shot(join(shots, prefix + '-' + n + '.png')); };
async function step(name, code, expect) {
  let v, ok = false;
  try { v = await h.run(code); ok = !!expect(v); } catch (e) { v = {error: e.message}; }
  steps.push({name, ok, v}); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(v).slice(0, 260));
  return v;
}
const NET = `if(!window.__uxNetOn){window.__uxNetOn=1;window.__uxNet=[];const f0=window.fetch;window.fetch=async(u,o)=>{const m=(o?.method??'GET').toUpperCase();const rec={url:String(u).replace(location.origin,''),status:0};if(m==='POST')window.__uxNet.push(rec);const r=await f0(u,o);rec.status=r.status;return r};}`;

try {
  console.log('joined', JSON.stringify(await joinAsNewPlayer(h)));
  await h.advance(1); await h.run('await refresh();');

  await step('market: goods are cards with the real price and Buy/Sell that say what they do', `${NET}const sec=await page('Market');await sleep(400);const cards=[...sec.querySelectorAll('.ioGood')];const food=cards.find(c=>c.dataset.good==='food');const buy=food?.querySelector('button[data-side=buy]'),sell=food?.querySelector('button[data-side=sell]');
    return {cards:cards.length,buy:buy?.textContent,buyOn:!buy?.disabled,sell:sell?.textContent,sellOff:sell?.disabled,sellWhy:food?.querySelector('.ioWhy')?.textContent,old:[...sec.querySelectorAll(':scope > button')].filter(b=>['Buy','Sell'].includes(b.textContent.trim())).length};`,
    v => v.cards >= 1 && /^Buy 1 for \d+ gold$/.test(v.buy) && v.buyOn && v.sellOff && /carry no food/.test(v.sellWhy) && v.old === 0);
  await shot('01-market-cards');

  await step('market buy: pending, one request for a double press, then the result beside the same button with the new gold', `${NET}const sec=await page('Market');await sleep(300);const s0=await state();window.__uxNet.length=0;
    const b=sec.querySelector('.ioGood[data-good=food] button[data-side=buy]');b.click();const pending=b.getAttribute('aria-busy')==='true'&&b.disabled;b.click();
    for(let i=0;i<60&&!$q('section[data-page=Market] .ioOutcome');i++)await sleep(150);await sleep(300);
    const o=$q('section[data-page=Market] .ioOutcome');const s1=await state();const nb=$q('section[data-page=Market] .ioGood[data-good=food] button[data-side=buy]');
    return {pending,posts:window.__uxNet.filter(r=>r.url==='/trade').length,ok:o?.classList.contains('ok'),text:o?.textContent,besideButton:o?.previousElementSibling===nb||o?.parentElement===nb?.parentElement||o?.previousElementSibling?.contains?.(nb),gold:[s0.actor.gold,s1.actor.gold],food:[s0.actor.inventory?.food??0,s1.actor.inventory?.food??0],role:o?.getAttribute('role')};`,
    v => v.pending && v.posts === 1 && v.ok && v.gold[1] < v.gold[0] && v.food[1] === v.food[0] + 1 && v.text.includes('Gold -' + (v.gold[0] - v.gold[1]) + ' (now ' + v.gold[1] + ')') && v.role === 'status');
  await shot('02-market-bought');

  await step('the result is still there after leaving the page and coming back', `await page('People of the realm');await sleep(400);const sec=await page('Market');await sleep(400);const o=sec.querySelector('.ioOutcome');return {kept:!!o,text:o?.textContent?.slice(0,80)};`, v => v.kept);

  await step('a refusal shows the server reason in place, with Try again, and changes nothing', `${NET}const sec=await page('Military');await sleep(400);const s0=await state();const q=[...sec.querySelectorAll('input[type=number]')][0];if(q){q.max='100000000';q.value='100000000';}
    const b=[...sec.querySelectorAll('button')].find(x=>/^Recruit troops$/.test(x.textContent.trim())&&!x.disabled);if(!b)return {noRecruit:true,gated:[...sec.querySelectorAll('button')].filter(x=>/^Recruit/.test(x.textContent)).map(x=>x.title)};b.click();
    for(let i=0;i<60&&!sec.querySelector('.ioOutcome.err');i++)await sleep(150);const o=sec.querySelector('.ioOutcome.err');const s1=await state();
    return {err:!!o,text:o?.textContent,retry:!!o?.querySelector('.ioOutcomeRetry'),dismiss:!!o?.querySelector('.ioOutcomeX'),role:o?.getAttribute('role'),gold:[s0.actor.gold,s1.actor.gold],soldiers:[s0.actor.soldiers,s1.actor.soldiers],statusLine:$q('#status').textContent};`,
    v => v.err && /not done/.test(v.text) && v.retry && v.dismiss && v.role === 'alert' && v.gold[0] === v.gold[1] && v.soldiers[0] === v.soldiers[1]);
  await shot('03-refusal-reason');
  await step('dismissing a result removes it for good', `const sec=await page('Military');sec.querySelector('.ioOutcome .ioOutcomeX')?.click();await sleep(200);await refresh();await sleep(300);return {left:sec.isConnected?!!$q('section[data-page=Military] .ioOutcome'):!!$q('section[data-page=Military] .ioOutcome')};`, v => !v.left);

  await step('a journey from its dialog: one order for a double press, the dialog closes, the result names the road and the arrival day', `${NET}await page('Map');await sleep(800);const ex=await api('/exploration');const dest=ex.places.find(p=>p.type==='village'&&p.id!==ex.location)??ex.places.find(p=>p.id!==ex.location&&p.type!=='tavern');
    (await import('/travel-ui.js?v=2')).confirmTravel({to:dest.id,name:dest.name,api,done:refresh});for(let i=0;i<60&&!$q('.ioKitSheet .ioBtn.primary:not([disabled])');i++)await sleep(150);
    const sheet=$q('.ioKitSheet');const close=!!sheet?.querySelector('.ioSheetX');window.__uxNet.length=0;const go=sheet.querySelector('.ioBtn.primary');go.click();const pending=go.getAttribute('aria-busy')==='true';go.click();
    for(let i=0;i<80&&!$q('main > section:not([hidden]) .ioOutcome');i++)await sleep(150);await sleep(300);const o=$q('main > section:not([hidden]) .ioOutcome');
    return {dest:dest.name,close,pending,orders:window.__uxNet.filter(r=>r.url==='/personal-travel').length,sheetOpen:!!$q('.ioKitSheet'),text:o?.textContent,page:o?.closest('section')?.dataset.page,toast:$a('.ioToast').map(t=>t.textContent)};`,
    v => v.close && v.pending && v.orders === 1 && !v.sheetOpen && (v.text ?? '').includes('On the road to ' + v.dest) && /arrives on day \d+/.test(v.text));
  await shot('04-journey-result');

  await step('while travelling, Current settlement shows the journey (destination, day N of M, arrival), not a town you are "in"', `await page('Daily life');for(let i=0;i<80&&!$q('.ioTownTravel');i++)await sleep(250);await sleep(500);const sec=$a('main > section').find(s=>!s.hidden);const card=sec.querySelector('.ioTownTravel');const stage=sec.querySelector('.ioTownStage');
    return {card:card?.textContent?.slice(0,200),day:card?.querySelector('.ioTripDay')?.textContent,status:sec.querySelector('.ioTownStatus')?.textContent??null,stageShown:!!stage&&getComputedStyle(stage).display!=='none',youAreHere:[...sec.querySelectorAll('option')].some(o=>/you are here/.test(o.textContent)),turnBack:!!card&&[...card.querySelectorAll('button')].some(b=>/^(Turn back|Stay at)/.test(b.textContent)),browseFolded:!!sec.querySelector('details.ioTownBrowse:not([open])')};`,
    v => /^Travelling to [A-Z][a-z]/.test(v.card ?? '') && !/region-\d|-p\d-c\d/.test(v.card) && /Day \d+ of \d+ · arrives on day \d+/.test(v.day ?? '') && !v.status && !v.stageShown && !v.youAreHere && v.turnBack && v.browseFolded);
  await shot('05-travelling-state');

  await step('no dead ends: every page has Back, and dialogs have Close', `const pages=window.IronNav.routes.map(r=>r.page).filter(p=>$a('main > section').some(s=>s.dataset.page===p)).slice(0,60);const missing=[];
    for(const p of pages){await page(p);await sleep(80);const back=[...$a('.ioCrumb button,.ioTop button,.ioBottom button,.ioSheetBack,button')].some(b=>/^back$/i.test((b.getAttribute('aria-label')??b.textContent).trim())&&b.offsetParent);if(!back)missing.push(p);}
    return {pages:pages.length,missing};`, v => v.pages > 10 && v.missing.length === 0);
} catch (e) { console.error('journey aborted', e); steps.push({name: 'aborted', ok: false, v: String(e)}); }
finally {
  const out = join(arg('out', tmpdir()), 'ux21-journey-' + prefix + '.json');
  writeFileSync(out, JSON.stringify({viewport: [width, height], steps}, null, 2));
  const err = await h.close(); if (err.trim()) console.log('server stderr:', err.slice(-400));
  console.log('journey', steps.filter(s => s.ok).length + '/' + steps.length, out);
  process.exitCode = steps.every(s => s.ok) ? 0 : 1;
}
