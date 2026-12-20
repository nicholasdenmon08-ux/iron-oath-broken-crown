#!/usr/bin/env node
// Stateful conversation check (mailbox task #5, live bug: "Listen" on a road encounter rerouted the player).
// Plays an isolated world until a named person stops the player on arrival, then answers "Listen" from the
// settlement scene and asserts that the player stays on the same page, in the same settlement, with the
// speaker's name, what they actually said, next choices and an explicit way back, and that the server recorded
// the meeting. Also checks that "Approach and speak" keeps the scene. Desktop and phone.
//
//   node scripts/conversation-check.mjs [--root DIR] [--out DIR] [--width 1440 --height 900]
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = arg('root', new URL('..', import.meta.url).pathname);
const width = Number(arg('width', 1440)), height = Number(arg('height', 900));
const out = arg('out', join(tmpdir(), 'iron-conversation-' + width + 'x' + height + '-' + Date.now()));
mkdirSync(out, {recursive: true});
const h = await startHarness({root, width, height, chrome: arg('chrome', undefined)});
const steps = [];
const check = (name, value, ok) => { steps.push({step: name, ok: !!ok, detail: value}); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(value).slice(0, 260)); };
const TOWN = `for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1800);`;
try {
  await joinAsNewPlayer(h, 'Conversation Rider');
  await h.advance(1);
  // travel until someone stops us on arrival (the simulation draws it; 65% per arrival where locals live)
  let enc = null, trips = 0;
  for (; trips < 6 && !enc; trips++) {
    const go = await h.run(`const ex=await api('/exploration');const opts=ex.places.filter(p=>['village','city','fiefdom'].includes(p.type)&&p.id!==ex.location);const p=opts[${trips}%opts.length];if(!p)return null;await api('/personal-travel',{destination:p.id});return p.name;`);
    if (!go) break;
    for (let d = 0; d < 14; d++) { const j = await h.run(`return (await api('/exploration')).journey`); if (!j) break; await h.advance(1); }
    enc = await h.run(`return (await api('/exploration')).encounter??null`);
  }
  check('a named person stops the player on arrival', {trips, encounter: enc}, !!enc);
  if (enc) {
    await h.run(`await refresh();await page('Daily life');${TOWN}window.scrollTo(0,0);`);
    const before = await h.run(`const sec=$a('main > section').find(s=>!s.hidden);const box=sec.querySelector('.ioTownEncounter');box?.scrollIntoView({block:'center'});return {page:sec.dataset.page,hash:location.hash,place:sec.querySelector('.ioTownHead h3')?.textContent,box:box?.textContent.slice(0,200),buttons:[...(box?.querySelectorAll('button')??[])].map(b=>b.textContent)};`);
    check('the encounter is shown in the settlement scene with Listen and Move on', before, before.box && before.buttons.some(b => b.startsWith('Listen')));
    await h.shot(join(out, 'conv-01-encounter.png'));
    const after = await h.run(`const sec0=$a('main > section').find(s=>!s.hidden);const b=[...sec0.querySelectorAll('.ioTownEncounter button')].find(b=>b.textContent.startsWith('Listen'));const pages=[];const t0=Date.now();b.click();
      for(let i=0;i<40;i++){await sleep(200);const v=$a('main > section').find(s=>!s.hidden);pages.push(v?.dataset.page+'|'+location.hash);}
      const sec=$a('main > section').find(s=>!s.hidden);const talk=sec.querySelector('.ioTownEncounter .ioTownTalk, .ioTownConversation');const box=talk?.closest('.ioTownEncounter,.ioTownConversation')??talk;box?.scrollIntoView({block:'center'});
      return {page:sec.dataset.page,hash:location.hash,distinctViews:[...new Set(pages)],place:sec.querySelector('.ioTownHead h3')?.textContent,speaker:box?.querySelector('h4')?.textContent??null,lines:[...(talk?.querySelectorAll('p')??[])].map(p=>p.textContent),choices:[...(box?.querySelectorAll('button')??[])].map(b=>b.textContent),status:$q('#status').textContent};`);
    check('Listen keeps the player on the same page and settlement (no reroute)', after, after.page === before.page && after.hash === before.hash && after.distinctViews.length === 1 && after.place === before.place);
    check('the speaker is named and what they say is shown', after, after.speaker?.includes(enc.name) && after.lines.length >= 2 && after.lines.some(l => l.startsWith(enc.name + ':')));
    check('next choices and an explicit way back are offered', after.choices, after.choices.length >= 2 && after.choices.some(c => /^(Back to|Done|Farewell)/.test(c)));
    await h.shot(join(out, 'conv-02-listening.png'));
    const server = await h.run(`const s=await state();const ex=await api('/exploration');return {encounterLeft:!!ex.encounter,journal:s.actionJournal?.[0]?.label??null};`);
    check('the server resolved the encounter and journaled it', server, !server.encounterLeft && server.journal === 'Road encounter');
    // the conversation survives the 30-second scene refresh and the next full page render
    const kept = await h.run(`await refresh();await sleep(1500);const sec=$a('main > section').find(s=>!s.hidden);return {page:sec.dataset.page,talk:!!sec.querySelector('.ioTownTalk p'),speaker:sec.querySelector('.ioTownConversation h4, .ioTownEncounter h4')?.textContent??null};`);
    check('the conversation stays visible after a game refresh', kept, kept.page === before.page && kept.talk);
    const backed = await h.run(`const sec=$a('main > section').find(s=>!s.hidden);const b=[...sec.querySelectorAll('.ioTownConversation button, .ioTownEncounter button')].find(b=>/^(Back to|Done|Farewell)/.test(b.textContent));if(!b)return {noBack:true};b.click();await sleep(1500);const s2=$a('main > section').find(s=>!s.hidden);return {page:s2.dataset.page,open:!!s2.querySelector('.ioTownConversation, .ioTownEncounter'),people:s2.querySelectorAll('.ioTownList button').length,place:s2.querySelector('.ioTownHead h3')?.textContent};`);
    check('Back returns to the street of the same settlement', backed, backed.page === before.page && !backed.open && backed.people > 0 && backed.place === before.place);
  }
  // Approach and speak with a named resident: the scene and page stay; the reply appears in the panel
  const speak = await h.run(`await page('Daily life');${TOWN}const sec=$a('main > section').find(s=>!s.hidden);const hash=location.hash;const people=[...sec.querySelectorAll('.ioTownList button[data-kind=person]')];const p=people.find(b=>!/away$/.test(b.textContent))??people[0];if(!p)return {none:true};p.scrollIntoView({block:'center'});p.click();await sleep(700);const sp=[...sec.querySelectorAll('.ioTownPanel button')].find(x=>x.textContent.startsWith('Approach and speak'));if(!sp)return {noSpeak:true};sp.scrollIntoView({block:'center'});sp.click();for(let i=0;i<60&&!sec.querySelector('.ioTownPanel .ioTownTalk p:not(.ioNote)');i++)await sleep(200);await sleep(1500);const v=$a('main > section').find(s=>!s.hidden);return {person:p.textContent,page:v.dataset.page,sameHash:location.hash===hash,panelName:v.querySelector('.ioTownPanel h4')?.textContent??null,reply:[...v.querySelectorAll('.ioTownPanel .ioTownTalk p')].map(p=>p.textContent)};`);
  check('Approach and speak answers in place, keeping the person selected', speak, speak.none || (speak.page === 'Daily life' && speak.sameHash && speak.reply?.length && speak.panelName));
  await h.shot(join(out, 'conv-03-speak.png'));
} catch (e) { console.error('aborted:', e); steps.push({step: 'aborted', ok: false, detail: String(e.stack ?? e)}); }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify({root, viewport: [width, height], steps, console: h.log.slice(-40)}, null, 2));
  await h.close();
  console.log(steps.filter(s => s.ok).length + '/' + steps.length + ' passed. ' + join(out, 'report.json'));
  process.exitCode = steps.every(s => s.ok) ? 0 : 1;
}
