#!/usr/bin/env node
// Two signed-in players in the detailed castle (delmont-showcase.js): each sees the other's own knight, horse, arms and name, moving by itself.
//   node scripts/castle-riders-journey.mjs --assets DIR [--width 390 --height 844] [--shots DIR] [--film DIR] [--gpu]     DIR holds showcase/ (scripts/showcase-release-assets.mjs --stage)
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const width = Number(arg('width', 1440)), height = Number(arg('height', 1000)), shots = arg('shots', null), reel = arg('film', null), assets = arg('assets', null), size = width < 700 ? 'phone' : 'desktop'; for (const d of [shots, reel]) if (d) mkdirSync(d, {recursive: true});
if (!assets) { console.error('--assets DIR is required'); process.exit(2); }
Object.assign(process.env, {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'nobody-yet', PREVIEW_3D_ACCOUNTS: '', PREVIEW_3D_ASSET_DIR: assets});
const h = await startHarness({root: new URL('..', import.meta.url).pathname, width, height, gpu: process.argv.includes('--gpu')}), b = await h.more(), steps = [], both = code => Promise.all([h.run(code), b.run(code)]);
const step = async (name, look, expect) => { let v, ok = false; try { v = await look(); ok = !!expect(v); } catch (e) { v = {error: e.message}; } steps.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + size + ': ' + name + (ok ? '' : ' — ' + JSON.stringify(v)?.slice(0, 600))); };
const shot = async n => { if (shots) { await h.shot(join(shots, size + '-' + n + '-A.png')); await b.shot(join(shots, size + '-' + n + '-B.png')); } };
const waitFor = (test, ms = 45000) => `for(let i=0;i<${ms / 150}&&!(${test});i++)await sleep(150);`, CASTLE = 'region-5-p0-c0-f0-fort';
const F = `const fw=()=>[...$a('iframe')].map(f=>f.contentWindow).find(w=>w?.__showcaseMultiplayer),mp=()=>fw()?.__showcaseMultiplayer;`, me = F + 'return mp()?.me()??null;', peers = F + 'return mp()?.list()??null;';
const key = (code, ms, also = '') => F + `const k=(t,c)=>fw().dispatchEvent(new (fw().KeyboardEvent)(t,{code:c}));for(const c of ['${code}'${also ? `,'${also}'` : ''}])k('keydown',c);await sleep(${ms});for(const c of ['${code}'${also ? `,'${also}'` : ''}])k('keyup',c);`;
const enter = `await refresh();await page('Daily life');${waitFor("$q('.io3dEnter')", 20000)}$q('.io3dEnter').click();return 1;`, ready = F + waitFor('mp()?.me', 50000) + 'return !!mp();', until = (w, test, ms = 15000) => w.run(F + `const L=()=>mp()?.list()??[];${waitFor(test, ms)}return L();`);
const far = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
try {
  await joinAsNewPlayer(h, 'Aldric North'); await joinAsNewPlayer(b, 'Bertram South'); await h.advance(1);
  await h.restart(async w => {
    const {TINCTURES} = await import('../appearance.js'), ARMS = [{house: 'north', field: 'argent', other: 'sable', division: 'fess', charge: 'crescent'}, {house: 'south', field: 'azure', other: 'or', division: 'chevron', charge: 'star'}], ids = [];
    w.exploration ??= {}; w.exploration.locations ??= {};
    ['Aldric North', 'Bertram South'].forEach((name, i) => { const a = Object.values(w.actors).find(a => a.name.startsWith(name)); ids.push(a.id); w.exploration.locations[a.id] = CASTLE; const items = {}, equipment = {};
      for (const [slot, type] of [['torso', 'mail_hauberk'], ['cloak', 'heraldic_surcoat'], ['main', 'arming_sword'], ['off', 'heater_shield']]) { const id = a.id + ':' + type; items[id] = {id, type, name: type, durability: 100}; equipment[slot] = id; }
      Object.assign(a, {regionId: 'region-5', food: 200, gold: 200, age: 30, items: {...a.items, ...items}, equipment: {...a.equipment, ...equipment}, heraldry: {...ARMS[i], colours: {field: TINCTURES[ARMS[i].field], other: TINCTURES[ARMS[i].other]}}}); }); process.env.PREVIEW_3D_ACTORS = ids.join(',');
  });
  const purse = () => both(`const s=await state();return [s.actor.gold,s.actor.food,s.actor.soldiers,s.day,s.whereabouts.place?.id];`), was = await purse();
  await step('both walk into the detailed castle', async () => { await h.run(enter); const x = await h.run(ready); await b.run(enter); return [x, await b.run(ready)]; }, v => v.every(Boolean));
  await step('each player\'s own knight has their own name and arms, the same ones the other player sees', async () => { const own = F + waitFor('mp()?.own?.().house', 20000) + 'return mp().own();'; return {a: await h.run(own), b: await b.run(own), aSeen: (await until(b, 'L().length'))[0], bSeen: (await until(h, 'L().length'))[0]}; },
    v => /Aldric/.test(v.a.name) && /Bertram/.test(v.b.name) && v.a.field !== v.b.field && v.a.house === v.aSeen.house && v.b.house === v.bSeen.house);
  await step('each sees one other knight, with the right name and house', async () => [await until(h, 'L().length'), await until(b, 'L().length')], ([x, y]) => x.length === 1 && y.length === 1 && /Bertram/.test(x[0].name) && /Aldric/.test(y[0].name) && x[0].house !== y[0].house);
  await sleep(3000); console.log('  frames a second, each window:', (await both(F + `let n=0,t=performance.now();await new Promise(r=>{const f=()=>{n++;performance.now()-t>3000?r():fw().requestAnimationFrame(f)};f();});return Math.round(n/3);`)).join(' and '), '|', JSON.stringify(await both(peers)));
  await step('they do not stand inside each other', () => both(me), ([x, y]) => far(x, y) > 1);
  await shot('1-together'); if (reel) await Promise.all([h.film(join(reel, size + '-A')), b.film(join(reel, size + '-B'))]);
  await step('one walks: the other sees only that knight walk, and stop at the same spot', async () => { const still = await b.run(me), start = await h.run(me), go = h.run(key('KeyW', 2500, 'KeyC') + 'return 1;'); await sleep(1500); const during = (await b.run(peers))[0]; await go; await sleep(1800); return {start, during, end: await h.run(me), seen: (await b.run(peers))[0], still, after: await b.run(me)}; }, v => far(v.start, v.end) > .8 && v.during.speed > .2 && v.during.gait !== 'idle' && far(v.seen, v.end) < .5 && v.seen.speed < .2 && far(v.still, v.after) < .1);
  await shot('2-walked');
  await step('one mounts while the other stays on foot', async () => { await h.run(key('KeyM', 80) + 'await sleep(1800);return 1;'); return [await h.run(me), (await until(b, 'L()[0]?.mounted'))[0], (await h.run(peers))[0]]; }, ([m, seen, other]) => m.mounted && seen.mounted && !other.mounted);
  await shot('3-one-mounted');
  await step('both ride, each at their own pace', async () => { await b.run(key('KeyM', 80) + 'await sleep(1800);return 1;'); const go = Promise.all([h.run(key('KeyW', 3000, 'ShiftLeft') + 'return 1;'), b.run(key('KeyW', 3000) + 'return 1;')]); const track = []; await sleep(900); const seen = await both(peers); for (let i = 0; i < 6; i++) { track.push((await both(me)).map(q => [+q.x.toFixed(1), +q.z.toFixed(1)])); if (i === 1) await shot('4-riding'); await sleep(250); } await go; await sleep(1500); console.log('  ride, every quarter second [A, B]:', JSON.stringify(track)); return {seen, at: await both(me), end: await both(peers)}; }, v => v.seen.every(x => x[0].mounted && x[0].speed > .5) && v.seen[0][0].speed < v.seen[1][0].speed && far(v.at[0], v.end[1][0]) < .8 && far(v.at[1], v.end[0][0]) < .8);
  await step('both dismount', async () => { await both(key('KeyM', 80) + 'await sleep(1400);return 1;'); await Promise.all([h, b].map(w => until(w, 'L()[0]&&!L()[0].mounted', 1500))); return [await both(me), await both(peers)]; }, ([m, p]) => m.every(x => !x.mounted) && p.every(x => !x[0].mounted));
  await step('one puts away shield and surcoat, and the other sees the change without reloading', async () => { const list = `const w=await api('/wardrobe');return w.owned.filter(o=>o.worn).map(o=>o.type??o.id);`, had = await b.run(list); if (shots) await h.shot(join(shots, size + '-5-before-change-A.png'));
    const sent = await b.run(`const w=await api('/wardrobe'),out=[];for(const o of w.owned.filter(o=>o.worn&&['off','cloak'].includes(o.slot))){try{await api('/wardrobe',{action:'remove',slot:o.slot,item:o.id});out.push('ok');}catch(e){out.push(e.message);}}return out;`); await sleep(3500); if (shots) await h.shot(join(shots, size + '-5-after-change-A.png')); return {had, sent, now: await b.run(list), seen: (await h.run(peers))[0]}; }, v => v.sent.length === 2 && v.sent.every(x => x === 'ok') && v.now.length === v.had.length - 2 && !!v.seen);
  await step('one is cut off and disappears; after signing back in they return with the same name and house', async () => { const old = (await h.run(peers))[0]; await b.send('Page.navigate', {url: 'about:blank'}); const gone = await until(h, '!L().length', 20000); await b.send('Page.navigate', {url: h.base + '/'}); await sleep(4000); await b.run(enter); await b.run(ready); return {old, gone, back: await until(h, 'L().length', 30000), sees: await until(b, 'L().length', 30000)}; }, v => v.gone.length === 0 && v.back.length === 1 && v.back[0].name === v.old.name && v.back[0].house === v.old.house && v.sees.length === 1);
  await shot('6-returned'); if (reel) await Promise.all([h.cut(), b.cut()]);
  await step('nothing was spent and nobody left the castle', purse, v => JSON.stringify(v) === JSON.stringify(was));
  await step('no page errors', async () => [...h.log, ...b.log].filter(l => /^exception/.test(l) && !/Failed to fetch/.test(l)), v => v.length === 0);
} finally { await h.close?.(); }
console.log(size + ' ' + steps.filter(Boolean).length + '/' + steps.length); process.exit(steps.every(Boolean) ? 0 : 1);
