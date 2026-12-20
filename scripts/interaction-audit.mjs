#!/usr/bin/env node
// Interaction audit (mailbox task #5): inventories every visible control on every page, probes a sample of them,
// and plays the first-player loop with assertions on real state effects. Isolated local world only.
//
//   node scripts/interaction-audit.mjs [--root DIR] [--out DIR] [--width 1440 --height 900] [--probe 3] [--skip inventory,probe,loop]
//
// Inventory classification (per visible control):
//   ok-handler        active, has a click handler (own or delegated within its page), not covered
//   ok-native         <summary>, link with href, or a submit button inside a form
//   disabled-reason   disabled and says why (title, aria-describedby, or a reason next to it)
//   disabled-silent   disabled with no reason            -> misleading affordance
//   missing-handler   active, nothing listens            -> missing handler
//   covered           another element sits on top of it  -> click overlay
// Probe outcome (per clicked control): feedback (toast/message), dialog, route, rejected (server refusal shown),
// silent-refresh (the page re-rendered with no message), no-effect (nothing observable), exception.
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = arg('root', new URL('..', import.meta.url).pathname);
const width = Number(arg('width', 1440)), height = Number(arg('height', 900));
const out = arg('out', join(tmpdir(), 'iron-interaction-' + width + 'x' + height + '-' + Date.now()));
const probeN = Number(arg('probe', 3)), skip = new Set((arg('skip', '') ?? '').split(',').filter(Boolean));
mkdirSync(out, {recursive: true});
const h = await startHarness({root, width, height, chrome: arg('chrome', undefined)});
const report = {root, viewport: [width, height], inventory: null, probe: null, loop: [], shots: []};
const shot = async name => { const f = join(out, name + '.png'); await h.shot(f); report.shots.push(f); return f; };
// Never press controls that end the session or are irreversible for the test character's household.
const UNSAFE = /sign out|log out|delete|abdicate|renounce|disinherit|break|declare war|rebellion|exile|confiscate|end (?:this )?life|surrender|leave the world|transfer the crown|retire/i;

// ---- inventory -------------------------------------------------------------------------------------------------
async function inventory() {
  const pages = await h.run(`return window.IronNav.routes.map(r=>r.page).filter(p=>$a('main > section').some(s=>s.dataset.page===p));`);
  const rows = [], seenChrome = new Set();
  for (const pageName of pages) {
    await h.run(`await page(${JSON.stringify(pageName)});window.scrollTo(0,0);await sleep(${['Map', 'Daily life'].includes(pageName) ? 2500 : 500});`);
    const list = await h.run(`const sec=$a('main > section').find(s=>!s.hidden);let n=0;const res=[];const chrome=[...$a('.ioTop button,.ioTop summary,.ioRail button,.ioBottom button,.ioCrumb button')];
      const all=[...chrome.map(e=>[e,'shell']),...[...sec.querySelectorAll('button,[role=button],a[href],summary,input[type=submit]')].map(e=>[e,'page'])];
      for(const [e,scope] of all){const r=e.getBoundingClientRect();const cs=getComputedStyle(e);if(!r.width||!r.height||cs.visibility==='hidden'||cs.display==='none'||e.closest('[hidden]'))continue;
        const id='a'+(n++);e.dataset.ioAudit=id;let anc=[];for(let p=e.parentElement;p&&p!==sec.parentElement&&p!==document.body;p=p.parentElement){p.dataset.ioAuditAnc??=('p'+Math.random().toString(36).slice(2,8));anc.push(p.dataset.ioAuditAnc);}
        const label=(e.getAttribute('aria-label')||e.textContent||e.value||'').replace(/\\s+/g,' ').trim().slice(0,90);
        const near=e.nextElementSibling;const reason=e.title||e.getAttribute('aria-describedby')||e.dataset.why||(near&&/ioWhy|ioReason/.test(near.className)?near.textContent:'');
        res.push({id,scope,tag:e.tagName.toLowerCase(),label,disabled:!!e.disabled||e.getAttribute('aria-disabled')==='true',reason:String(reason).slice(0,120),onclick:!!(e.onclick||e.onpointerdown||e.onpointerup||e.onmousedown||e.ontouchend),native:e.tagName==='SUMMARY'||(e.tagName==='A'&&!!e.getAttribute('href')&&e.getAttribute('href')!=='#')||(e.type==='submit'&&!!e.form),anc,inMap:!!e.closest('.ioAtlas,.maplibregl-map,.ioTownStage')});}
      return res;`);
    const ancCache = new Map();
    const ancListens = async a => { if (!ancCache.has(a)) ancCache.set(a, (await h.listeners(`[data-io-audit-anc="${a}"]`)).some(t => /click|pointer|mouse|touch/.test(t))); return ancCache.get(a); };
    for (const c of list) {
      if (c.scope === 'shell') { if (seenChrome.has(c.label)) continue; seenChrome.add(c.label); }
      let handler = c.onclick;
      if (!handler && !c.native) handler = (await h.listeners(`[data-io-audit="${c.id}"]`)).some(t => /click|pointer|mouse|touch|keydown/.test(t));
      if (!handler && !c.native) for (const a of c.anc) if (await ancListens(a)) { handler = 'delegated'; break; }
      let covered = false;
      if (!c.disabled && !c.inMap) covered = await h.run(`const e=$q('[data-io-audit="${c.id}"]');if(!e||!e.isConnected)return 'stale';e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});await sleep(60);const r=e.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(r.height/2,12));return !!t&&!e.contains(t)&&!t.contains(e)?(t.className||t.tagName).toString().slice(0,40)+' at y='+Math.round(r.top)+' of '+innerHeight+' (scrollY '+Math.round(scrollY)+', top bar '+Math.round($q('.ioTop')?.getBoundingClientRect().height??0)+')':false;`);
      if (covered === 'stale') covered = false; // the page re-rendered (a refresh) after the inventory: not an overlay
      const cls = c.disabled ? (c.reason ? 'disabled-reason' : 'disabled-silent') : c.native ? 'ok-native' : !handler ? 'missing-handler' : covered ? 'covered' : 'ok-handler';
      rows.push({page: c.scope === 'shell' ? '(navigation shell)' : pageName, label: c.label, tag: c.tag, cls, covered: covered || undefined, reason: c.reason || undefined});
    }
  }
  const counts = rows.reduce((m, r) => (m[r.cls] = (m[r.cls] ?? 0) + 1, m), {});
  return {pages: pages.length, controls: rows.length, counts, failed: rows.filter(r => ['disabled-silent', 'missing-handler', 'covered'].includes(r.cls)), rows};
}

// ---- probe: press a sample of active page controls and observe what the player would see ------------------------
async function probe() {
  const pages = await h.run(`return window.IronNav.routes.map(r=>r.page).filter(p=>$a('main > section').some(s=>s.dataset.page===p)&&!['Map','Daily life'].includes(p));`);
  const results = [];
  for (const pageName of pages) {
    const labels = await h.run(`const sec=await page(${JSON.stringify(pageName)});await sleep(400);return [...new Set([...sec.querySelectorAll('button')].filter(b=>!b.disabled&&b.offsetParent&&!b.closest('.ioGuide,.ioPendingList')&&!/→$/.test(b.textContent.trim())).map(b=>b.textContent.replace(/\\s+/g,' ').trim()).filter(t=>t&&!${UNSAFE}.test(t)))];`);
    for (const label of labels.slice(0, probeN)) {
      await sleep(1200); // human pacing: the server allows 60 requests a minute
      const r = await h.run(`const sec=await page(${JSON.stringify(pageName)});await sleep(300);const b=[...sec.querySelectorAll('button')].find(x=>x.textContent.replace(/\\s+/g,' ').trim()===${JSON.stringify(label)});if(!b)return {outcome:'gone'};
        b.scrollIntoView({block:'center'});const st=$q('#status');st.textContent='';const first=$q('main').firstElementChild;first.__ioMark=1;const hash=location.hash,sheets=$a('.ioKitSheet').length,toasts=$a('.ioToast').length,s0=JSON.stringify(window.__ioLastState?.actor??{});let exc=null;const onErr=e=>{exc=String(e.reason?.message??e.message??e).slice(0,160)};addEventListener('unhandledrejection',onErr);addEventListener('error',onErr);
        b.click();let outcome=null,text='';
        for(let i=0;i<40&&!outcome;i++){await sleep(150);
          if($a('.ioKitSheet').length>sheets){outcome='dialog';text=$q('.ioKitSheet h3')?.textContent??'';}
          else if($a('.ioToast').length>toasts){const t=$a('.ioToast').at(-1);outcome=t.classList.contains('ioToastErr')?'rejected':'feedback';text=t.textContent;}
          else if(st.textContent.trim()){outcome='rejected';text=st.textContent;}
          else if(location.hash!==hash){outcome='route';text=location.hash;}
          else if(sec.querySelector('.ioTownDone,.ioTownError,.ioResult,[role=alert]')){outcome='feedback';text=sec.querySelector('.ioTownDone,.ioTownError,.ioResult,[role=alert]').textContent;}}
        if(!outcome){await sleep(1500);const rebuilt=!$q('main').firstElementChild?.__ioMark;outcome=st.textContent.trim()?'rejected':$a('.ioToast').length>toasts?'feedback':rebuilt?'silent-refresh':exc?'exception':'no-effect';text=st.textContent||$a('.ioToast').at(-1)?.textContent||exc||'';}
        removeEventListener('unhandledrejection',onErr);removeEventListener('error',onErr);
        $a('.ioKitSheet .ioSheetX').forEach(x=>x.click());$a('.ioToast').forEach(t=>t.remove());
        return {outcome,text:text.replace(/\\s+/g,' ').slice(0,200),changed:JSON.stringify(window.__ioLastState?.actor??{})!==s0};`).catch(e => ({outcome: 'exception', text: e.message.slice(0, 160)}));
      results.push({page: pageName, label, ...r});
      console.log('probe', pageName, '/', label.slice(0, 50), '→', r.outcome, (r.text ?? '').slice(0, 90));
    }
  }
  const counts = results.reduce((m, r) => (m[r.outcome] = (m[r.outcome] ?? 0) + 1, m), {});
  return {clicked: results.length, counts, results};
}

// ---- the first-player loop, asserting real state effects ----------------------------------------------------------
async function step(name, code, expect) {
  const t = Date.now(); let value, ok = false;
  try { value = await h.run(code); ok = !!expect(value); } catch (e) { value = {error: e.message}; }
  report.loop.push({step: name, ok, ms: Date.now() - t, detail: value});
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(value).slice(0, 220));
  return value;
}
const TOWN = `for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1500);const enc=document.querySelector('.ioTownEncounter');if(enc){[...enc.querySelectorAll('button')].find(b=>/^Listen/.test(b.textContent))?.click();for(let i=0;i<30&&document.querySelector('.ioTownEncounter');i++)await sleep(200);await sleep(600);}`;
async function loop() {
  await step('1 open the atlas and choose a destination', `await page('Map');for(let i=0;i<80&&!$q('.ioAtlas canvas');i++)await sleep(250);await sleep(1500);const s=$q('.ioAtlasSearch');if(!s)return {noSearch:true};const ex=await api('/exploration');const here=ex.places.find(p=>p.id===ex.location);const dest=ex.places.find(p=>p.type==='city'&&p.id!==ex.location)??ex.places.find(p=>p.type==='village'&&p.id!==ex.location)??ex.places.find(p=>p.id!==ex.location&&!['tavern','library'].includes(p.type));window.__ioLoopDest=dest;s.value=dest.name.slice(0,6);s.dispatchEvent(new Event('input'));await sleep(400);const li=$a('.ioAtlasResults li').find(l=>l.textContent.includes(dest.name))??$a('.ioAtlasResults li')[0];li?.click();for(let i=0;i<40&&!$q('.ioKitSheet .ioInspectSec');i++)await sleep(200);const sh=$q('.ioKitSheet');return {from:here?.name,dest:dest.name,inspect:sh?.querySelector('h3')?.textContent,actions:[...(sh?.querySelectorAll('.ioSheetFoot button')??[])].map(b=>b.textContent)};`, v => v.inspect && v.actions.length > 0);
  await shot('loop-01-destination');
  const pre = await step('2 preview the journey (days, food, road)', `const dest=window.__ioLoopDest;const b=[...$a('.ioKitSheet .ioSheetFoot button')].find(x=>/^Travel/.test(x.textContent));if(b)b.click();else{$a('.ioKitSheet .ioSheetX').forEach(x=>x.click());(await import('/travel-ui.js?v=2')).confirmTravel({to:dest.id,name:dest.name,api,done:refresh});}const j=()=>[...$a('.ioKitSheet')].find(x=>/^Travel to/.test(x.querySelector('h3')?.textContent??''));for(let i=0;i<60&&!(j()?.querySelector('.ioChip'));i++)await sleep(150);await sleep(800);const sh=j();return {title:sh?.querySelector('h3')?.textContent,chips:[...(sh?.querySelectorAll('.ioChip')??[])].map(c=>c.textContent),go:sh?.querySelector('.ioBtn.primary')?.textContent,ready:!!sh&&!sh.querySelector('.ioBtn.primary')?.disabled,why:sh?.querySelector('.ioWhy')?.textContent??null};`, v => v.chips?.some(c => /day/.test(c)) && v.ready);
  await shot('loop-02-preview');
  await step('3 set out: the journey begins on the server and the player is told', `const s0=await state();const sh=[...$a('.ioKitSheet')].find(x=>/^Travel to/.test(x.querySelector('h3')?.textContent??''));const go=sh.querySelector('.ioBtn.primary');go.click();go.click();/* double press must not double-submit */for(let i=0;i<60&&$q('.ioKitSheet');i++)await sleep(150);await sleep(1500);const ex=await api('/exploration');const s1=await state();return {journey:ex.journey?{to:ex.journey.destinationName??ex.journey.destination,arrival:ex.journey.arrivalDay}:null,day:s1.day,dayBefore:s0.day,feedback:($a('.ioToast').at(-1)?.textContent??$q('#status').textContent??'').slice(0,160),header:$q('.ioTop')?.textContent.slice(0,160)};`, v => !!v.journey && v.day === v.dayBefore);
  await shot('loop-03-set-out');
  let days = 0; for (; days < 14; days++) { const j = await h.run(`return (await api('/exploration')).journey`); if (!j) break; await h.advance(1); }
  await step('4 arrive after game time passes (isolated QA clock)', `await refresh();const ex=await api('/exploration');const s=await state();return {days:${days},location:ex.places.find(p=>p.id===ex.location)?.name,expected:window.__ioLoopDest.name,journey:ex.journey,day:s.day};`, v => !v.journey && v.location === v.expected);
  await step('5 enter the settlement: present, with named people and places', `await page('Daily life');${TOWN}const sec=$a('main > section').find(s=>!s.hidden);const ex=await api('/exploration');const sv=await api('/settlement?place='+encodeURIComponent(ex.location));const head=sec.querySelector('.ioTownHead')?.textContent??'';return {present:sv.viewer.present,head:head.slice(0,120),people:sec.querySelectorAll('.ioTownList button[data-kind=person]').length,buildings:[...sec.querySelectorAll('.ioTownList button')].filter(b=>!['person','figure','patron','exit'].includes(b.dataset.kind)).map(b=>b.dataset.kind).slice(0,12)};`, v => v.present && v.people > 0);
  await shot('loop-04-arrived');
  await step('6 speak with a named resident and get an answer', `${TOWN}const sec=$a('main > section').find(s=>!s.hidden);const people=[...sec.querySelectorAll('.ioTownList button[data-kind=person]')];const b=people.find(b=>!/away$/.test(b.textContent))??people[0];b.scrollIntoView({block:'center'});b.click();await sleep(700);const sp=[...sec.querySelectorAll('.ioTownPanel button')].find(x=>x.textContent.startsWith('Approach and speak'));if(!sp)return {name:b.textContent,noSpeak:true,panel:sec.querySelector('.ioTownPanel')?.textContent.slice(0,200)};sp.scrollIntoView({block:'center'});const t=sp.getBoundingClientRect();const top=document.elementFromPoint(t.left+t.width/2,t.top+t.height/2);sp.click();for(let i=0;i<100&&!sec.querySelector('.ioTownPanel .ioTownTalk p:not(.ioNote)');i++)await sleep(200);return {name:b.textContent,panel:sec.querySelector('.ioTownPanel h4')?.textContent??null,clickable:sp.contains(top),reply:[...sec.querySelectorAll('.ioTownPanel .ioTownTalk p')].map(p=>p.textContent).join(' ').slice(0,200)};`, v => v.reply && !/^You approach/.test(v.reply) && v.name.startsWith(v.panel) && v.reply.startsWith(v.panel + ':'));
  await shot('loop-05-conversation');
  await step('7 walk into the tavern (no game day passes)', `await sleep(2500);${TOWN}const sec=$a('main > section').find(s=>!s.hidden);const t=sec.querySelector('.ioTownList button[data-kind=tavern]');if(!t)return {noTavern:true};t.scrollIntoView({block:'center'});t.click();await sleep(600);const go=[...sec.querySelectorAll('.ioTownPanel button')].find(b=>/^Go into|^Enter/.test(b.textContent));if(!go)return {noEnter:true,panel:sec.querySelector('.ioTownPanel')?.textContent.slice(0,200)};const d0=(await state()).day;go.click();await sleep(2500);const ex=await api('/exploration');return {venue:ex.venue,journey:ex.journey,day:(await state()).day,dayBefore:d0};`, v => v.venue === 'tavern' && !v.journey && v.day === v.dayBefore);
  await step('8 buy a meal: gold falls, the journal records it, the player sees it', `await page('Daily life');${TOWN}const sec=$a('main > section').find(s=>!s.hidden);$a('.ioToast').forEach(t=>t.remove());const s0=await state();const b=[...sec.querySelectorAll('.ioTownPanel button')].find(b=>b.textContent.startsWith('Buy a meal'));if(!b)return {noMeal:true,actions:[...sec.querySelectorAll('.ioTownPanel button')].map(b=>b.textContent)};b.scrollIntoView({block:'center'});b.click();for(let i=0;i<30&&!sec.querySelector('.ioTownDone,.ioTownError')&&!$q('.ioToast');i++)await sleep(150);const msg=$q('.ioToast')?.textContent??sec.querySelector('.ioTownDone,.ioTownError')?.textContent??null;await sleep(1200);const s1=await state();return {gold:[s0.actor.gold,s1.actor.gold],journal:[s0.actionJournal?.length??0,s1.actionJournal?.length??0],latest:s1.actionJournal?.[0]?.label+': '+s1.actionJournal?.[0]?.detail,msg};`, v => v.gold[1] < v.gold[0] && !!v.msg);
  await shot('loop-06-meal');
  await step('9 step back out into the street', `${TOWN}const sec=$a('main > section').find(s=>!s.hidden);const out=[...sec.querySelectorAll('.ioTownPanel button, .ioTownList button')].find(b=>b.textContent.startsWith('Step back out'))??(sec.querySelector('.ioTownList button[data-kind=exit]')?.click(),await sleep(500),[...sec.querySelectorAll('.ioTownPanel button')].find(b=>b.textContent.startsWith('Step back out')));if(!out)return {noExit:true};out.click();await sleep(2500);const ex=await api('/exploration');return {venue:ex.venue??null,journey:ex.journey};`, v => !v.noExit && v.venue !== 'tavern' && !v.journey);
  await step('10 a market purchase changes gold and stock, with visible feedback', `const sec=await page('Market');await sleep(400);const s0=await state();const sel=sec.querySelector('select');const num=sec.querySelector('input[type=number]');if(num)num.value='1';const b=[...sec.querySelectorAll('button')].find(b=>/^Buy/i.test(b.textContent.trim()));if(!b)return {noBuy:true};$q('#status').textContent='';$a('.ioToast').forEach(t=>t.remove());const label=b.textContent;b.click();b.click();for(let i=0;i<40&&!$q('.ioToast')&&!$q('#status').textContent;i++)await sleep(150);const fb=($q('.ioToast')?.textContent??$q('#status').textContent).slice(0,200);await sleep(1200);const s1=await state();return {label,gold:[s0.actor.gold,s1.actor.gold],food:[s0.actor.food,s1.actor.food],feedback:fb};`, v => v.gold[1] !== v.gold[0] && !!v.feedback);
  await shot('loop-07-market');
  await step('11 navigate back: Back returns to the previous page with location context shown', `window.IronNav.go('Daily life');await sleep(300);window.IronNav.go('Market');await sleep(300);const back=[...$a('.ioCrumb button')].find(b=>b.getAttribute('aria-label')==='Back'&&b.offsetParent);if(!back)return {noBack:true};back.click();await sleep(600);const vis=$a('main > section').find(s=>!s.hidden)?.dataset.page;const crumb=$q('.ioCrumb')?.innerText.replace(/\\s+/g,' ').slice(0,140);return {page:vis,crumb};`, v => v.page === 'Daily life' && !!v.crumb);
  await shot('loop-08-back');
}

try {
  const who = await joinAsNewPlayer(h);
  console.log('joined', JSON.stringify(who));
  await h.advance(2); await h.run(`await refresh();`);
  if (!skip.has('loop')) await loop();
  if (!skip.has('inventory')) { report.inventory = await inventory(); console.log('inventory', JSON.stringify(report.inventory.counts)); }
  if (!skip.has('probe')) { report.probe = await probe(); console.log('probe', JSON.stringify(report.probe.counts)); }
} catch (e) { console.error('audit aborted:', e); report.error = String(e.stack ?? e); }
finally {
  report.console = h.log.slice(-60);
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  const err = await h.close();
  if (err.trim()) console.log('server stderr:', err.slice(-800));
  console.log('loop', report.loop.filter(s => s.ok).length + '/' + report.loop.length, 'report', join(out, 'report.json'));
}
