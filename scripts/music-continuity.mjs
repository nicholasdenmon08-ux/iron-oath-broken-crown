#!/usr/bin/env node
// Soundtrack continuity check (mailbox task #5: "the music is intermittent or cuts out"). Isolated local world.
// After the player's first real tap starts the soundtrack, asserts that the playing <audio> stays the SAME object with
// currentTime still increasing (never reset) across ordinary play: page changes, game refreshes, taps, an action,
// entering and leaving a tavern, a burst of simultaneous refresh/poll calls; that mute/unmute resumes the same element
// where it was; and that a deliberate track change crossfades to exactly one playing track.
//
//   node scripts/music-continuity.mjs [--root DIR] [--out DIR] [--width 1440 --height 900]
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = arg('root', new URL('..', import.meta.url).pathname);
const width = Number(arg('width', 1440)), height = Number(arg('height', 900));
const out = arg('out', join(tmpdir(), 'iron-music-' + width + 'x' + height + '-' + Date.now()));
mkdirSync(out, {recursive: true});
const h = await startHarness({root, width, height, chrome: arg('chrome', undefined)});
const steps = [];
const check = (name, v, ok) => { steps.push({step: name, ok: !!ok, detail: v}); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + JSON.stringify(v).slice(0, 240)); };
// count every Audio element the page creates, and which are playing
await h.send('Page.addScriptToEvaluateOnNewDocument', {source: `(()=>{const A=window.Audio;window.__ioAudios=[];window.Audio=function(...a){const x=new A(...a);window.__ioAudios.push(x);return x;};window.Audio.prototype=A.prototype;})();`});
// a real tap (a trusted user gesture, as a player gives) on a neutral spot
const tap = async (x = Math.round(width / 2), y = 30) => { for (const type of ['mousePressed', 'mouseReleased']) await h.send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1}); };
const now = `const pl=window.__ioAudios.filter(a=>!a.paused);const a=window.__ioMusic?.audio??pl.at(-1)??null;return {same:a===window.__ioRef,t:a?Math.round(a.currentTime*100)/100:null,src:a?.getAttribute('src')?.split('/').pop()??null,paused:a?.paused??null,playing:pl.length,created:window.__ioAudios.length};`;
let last = 0;
async function holds(name, action) {
  await h.run(action); await sleep(1200);
  const v = await h.run(now);
  check(name + ': same element, still playing, time moves on', v, v.same && !v.paused && v.playing === 1 && v.t > last);
  last = v.t ?? last;
}
try {
  await joinAsNewPlayer(h, 'Music Rider');
  await h.advance(1); await h.run(`await refresh();`);
  await tap(); await sleep(400); await tap();
  for (let i = 0; i < 40; i++) { const v = await h.run(`const a=window.__ioMusic?.audio??window.__ioAudios.find(a=>!a.paused);return a&&!a.paused&&a.currentTime>0.3;`); if (v) break; await sleep(250); }
  const start = await h.run(`const a=window.__ioMusic?.audio??window.__ioAudios.find(a=>!a.paused);window.__ioRef=a;${now}`);
  check('the first tap starts one soundtrack', start, start.same && !start.paused && start.playing === 1);
  last = start.t ?? 0;
  await holds('game refresh', `await refresh();await refresh();`);
  await tap(); await sleep(300); await tap(Math.round(width / 3), 30); await holds('taps on the page', `0`);
  await holds('page changes (Map, Daily life, Market, Overview)', `for(const p of ['Map','Daily life','Market','Overview']){window.IronNav.go(p);await sleep(500);}`);
  await holds('an action and its refresh', `try{await api('/train',{skill:'leadership'});}catch{}await refresh();`);
  await holds('enter a tavern and step back out', `const ex=await api('/exploration');const tv=ex.places.find(p=>p.type==='tavern'&&p.parent===ex.location)??ex.places.find(p=>p.type==='tavern');if(tv){try{await api('/personal-travel',{destination:tv.id});}catch{}await refresh();await sleep(600);try{await api('/personal-travel',{destination:ex.location});}catch{}await refresh();}`);
  await holds('a burst of simultaneous refreshes, polls and taps', `await Promise.all([refresh(),refresh(),window.__ioMusic?.play?.(),window.__ioMusic?.play?.(),document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))]);`);
  // mute / unmute: the same element pauses and resumes where it was
  const muted = await h.run(`$q('#ambience').click();await sleep(500);${now}`);
  check('mute pauses the soundtrack', muted, muted.paused && muted.playing === 0);
  await tap(); await sleep(600);
  const still = await h.run(now);
  check('a tap while muted does not force playback', still, still.playing === 0);
  const un = await h.run(`$q('#ambience').click();for(let i=0;i<20&&!window.__ioAudios.some(a=>!a.paused);i++)await sleep(150);await sleep(800);${now}`);
  check('unmute resumes the same element where it was (not from the start)', un, un.same && !un.paused && un.t >= muted.t);
  last = un.t ?? last;
  // a deliberate change of track: one crossfade, then exactly one track playing
  const changed = await h.run(`const sel=$q('#musicChoice');const cur=window.__ioMusic?.track;const o=[...sel.options].find(o=>o.value!=='auto'&&o.value!==cur);sel.value=o.value;sel.dispatchEvent(new Event('change'));await sleep(400);const during=window.__ioAudios.filter(a=>!a.paused).length;await sleep(1800);const pl=window.__ioAudios.filter(a=>!a.paused);return {to:o.value,during,playing:pl.length,src:pl[0]?.getAttribute('src')?.split('/').pop(),volume:pl[0]?.volume,created:window.__ioAudios.length};`);
  check('choosing another track crossfades to exactly one playing track', changed, changed.playing === 1 && changed.src === changed.to + '.mp3');
  await h.run(`window.__ioRef=window.__ioMusic?.audio??window.__ioAudios.find(a=>!a.paused);`); last = 0;
  await holds('after the change, ordinary play keeps the new track', `await refresh();window.IronNav.go('Map');await sleep(500);window.IronNav.go('Overview');`);
} catch (e) { console.error('aborted:', e); steps.push({step: 'aborted', ok: false, detail: String(e.stack ?? e)}); }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify({root, viewport: [width, height], steps, console: h.log.slice(-40)}, null, 2));
  await h.close();
  console.log(steps.filter(s => s.ok).length + '/' + steps.length + ' passed. ' + join(out, 'report.json'));
  process.exitCode = steps.every(s => s.ok) ? 0 : 1;
}
