#!/usr/bin/env node
// Before/after evidence for the owner's live-recording feedback (#21). Run against any checkout (--root). It joins an
// isolated local world, opens each page named in the feedback, records what the player reads there, and takes a
// screenshot. No assertions: the JSON is compared before vs after.
//   node scripts/ux21-feedback.mjs --root DIR [--width 390 --height 844] [--gpu yes] --shots DIR --prefix before|after
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : (i > 0 ? 'yes' : d); };
const width = Number(arg('width', 1440)), height = Number(arg('height', 900)), gpu = arg('gpu', 'no') !== 'no';
const root = arg('root', new URL('..', import.meta.url).pathname), prefix = arg('prefix', 'after') + '-' + (width < 700 ? 'phone' : 'desktop');
const shots = arg('shots', null); if (shots) mkdirSync(shots, {recursive: true});
const h = await startHarness({root, width, height, gpu});
const out = {};
const grab = async (name, code) => { try { out[name] = await h.run(code); } catch (e) { out[name] = {error: e.message}; } if (shots) await h.shot(join(shots, prefix + '-' + name + '.png')); console.log(name, JSON.stringify(out[name]).slice(0, 400)); };
const TXT = `const sec=$a('main > section').find(s=>!s.hidden);const words=x=>x?.textContent?.replace(/\\s+/g,' ').trim();`;
try {
  console.log('joined', JSON.stringify(await joinAsNewPlayer(h)));
  await h.advance(1); await h.run('await refresh();');
  await grab('family', `await page('Family');await sleep(500);${TXT}return {buttons:[...sec.querySelectorAll('button')].map(b=>words(b)).filter(t=>t&&!/^back$/i.test(t)).slice(0,20),why:[...sec.querySelectorAll('.ioWhy')].map(words),tiles:sec.querySelectorAll('.ioTile').length,text:words(sec).slice(0,600)};`);
  await grab('family-chronicles', `await page('Family chronicles');await sleep(400);${TXT}return {text:words(sec).slice(0,500),entries:sec.querySelectorAll('.ioTimelineItem').length};`);
  await grab('realm', `await page('Realm');await sleep(400);${TXT}return {lines:[...sec.querySelectorAll('article')].map(a=>words(a.querySelector('h3'))+': '+words([...a.querySelectorAll('p')].find(p=>/Unrest|report/i.test(p.textContent)))).slice(0,8),unknown:(words(sec).match(/unknown|undefined/gi)??[]).length};`);
  await grab('formations', `const pages=window.IronNav.routes.map(r=>r.page);const sections=$a('main > section').map(s=>s.dataset.page);
    const where=sections.filter(p=>[...$a('main > section')].find(s=>s.dataset.page===p).textContent.match(/conspirac|plots against/i));
    const f=$a('main > section').find(s=>s.dataset.page==='Military animal formations');const sv=$a('main > section').find(s=>s.dataset.page==='Sovereign decisions');
    const b=[...$a('main button')].find(x=>/conspirac|plots against/i.test(x.textContent));
    if(f&&window.IronNav.go(f.dataset.page))await sleep(300);
    return {sections:where,formationButtons:f?[...f.querySelectorAll('button')].map(x=>x.textContent.trim()).filter(t=>!/^back$/i.test(t)):null,search:b?.textContent,searchDisabled:b?.disabled,why:b?.parentElement?.querySelector('.ioWhy')?.textContent??null,sovereign:!!sv};`);
} catch (e) { console.error('aborted', e); out.aborted = String(e); }
finally {
  const file = join(arg('out', tmpdir()), 'ux21-feedback-' + prefix + '.json'); writeFileSync(file, JSON.stringify(out, null, 2));
  await h.close(); console.log('wrote', file);
}
