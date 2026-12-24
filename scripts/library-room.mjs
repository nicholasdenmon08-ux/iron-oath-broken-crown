#!/usr/bin/env node
// A town library, or with --venue tavern an inn, on foot: the room, the player in it, nobody else there, study in the stacks, and the way out.
//   node scripts/library-room.mjs [--root checkout] [--width 390 --height 844] [--night] [--shots DIR] [--gpu]
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 1000)), shots = arg('shots', null), size = width < 700 ? 'phone' : 'desktop'; if (shots) mkdirSync(shots, {recursive: true});
const NIGHT = process.argv.includes('--night'), kind = arg('venue', 'library'), MARK = kind === 'library' ? 'Research in the stacks' : 'Buy a meal';
const h = await startHarness({root: arg('root', new URL('..', import.meta.url).pathname), width, height, gpu: process.argv.includes('--gpu')}), steps = [];
const step = async (name, look, expect) => { let v, ok = false; try { v = await look(); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v)?.slice(0, 500))); };
const waitFor = (test, ms = 45000) => `for(let i=0;i<${ms / 150}&&!(${test});i++)await sleep(150);`;
try {
  await joinAsNewPlayer(h, 'Aldric North'); await h.advance(1);
  const lib = await h.restart(async w => {
    const {grandLibrarySeat} = await import('../library.js'), me = Object.values(w.actors).find(a => a.name.startsWith('Aldric North')), seat = grandLibrarySeat(w), places = w.geography.places;
    const l = Object.values(places).find(p => p.type === kind && p.id !== seat && places[p.parent]?.type === 'city'), town = places[l.parent]; let up = town; while (up && !w.regions[up.id]) up = places[up.parent];
    me.regionId = up?.id ?? town.region ?? me.regionId; me.gold = 50; w.exploration.locations[me.id] = l.id; w.clock = {...w.clock, nextTickAt: Date.now() + (NIGHT ? 3300000 : 1800000)}; /* midday, or with --night two in the morning */ return {id: l.id, name: l.name, town: town.name};
  }); console.log('  ' + lib.name + ', ' + lib.town);
  const view = `({title:$q('.ioTown h3, h3')?.textContent,canvas:!!$q('canvas'),text:document.body.innerText.includes(${JSON.stringify(MARK)}),gold:(await state()).actor.gold})`;
  await step('the ' + kind + ' opens', () => h.run(`await refresh();await page('Daily life');${waitFor("document.body.innerText.includes(" + JSON.stringify(MARK) + ")&&$q('canvas')")}await sleep(4000);$q('canvas')?.scrollIntoView({block:'center'});await sleep(500);return ${view};`), v => v.canvas && v.text);
  await h.run(`const x=[...$a('button')].find(b=>b.offsetParent&&/Once the six realms/.test(b.parentElement.textContent)&&/^(×|✕|✖|)$/.test(b.textContent.trim()));x?.click();await sleep(600);$q('canvas')?.scrollIntoView({block:'center'});await sleep(400);return !!x;`);
  if (shots) await h.shot(join(shots, size + '-' + kind + '.png'));
  await step('the main action works: ' + MARK, () => h.run(`const b=[...$a('button')].find(x=>x.textContent.startsWith(${JSON.stringify(MARK)}));const had=(await state()).actor.gold;b.click();for(let i=0;i<${NIGHT ? 6 : 60}&&(await state()).actor.gold===had;i++)await sleep(500);return ${view};`), v => v.gold === (NIGHT && kind === 'tavern' ? 50 : kind === 'library' ? 48 : 47));
  await step('the way out returns to the town', () => h.run(`const out=()=>[...$a('button')].find(x=>x.offsetParent&&/^Step back out/.test(x.textContent));${waitFor('out()', 15000)}out().click();${waitFor("!document.body.innerText.includes(" + JSON.stringify(MARK) + ")", 20000)}return document.body.innerText.includes(${JSON.stringify(MARK)});`), v => v === false);
  await step('no page errors', async () => h.log.filter(x => /error/i.test(String(x.level ?? x.type ?? x)) && !/404|Failed to load|Failed to fetch/.test(JSON.stringify(x))), v => v.length === 0);
} finally { await h.close(); }
console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exit(steps.every(Boolean) ? 0 : 1);
