// Lane #64 phone tap-target audit (flag on). Starts an isolated temporary world (RUN_CLOCK=no, temp data dir; never a
// real world), joins one new character in headless Chrome at 390x844, turns IRON_OATH_CINEMATIC_SHELL=1 on for that
// server only, and asserts >=44px targets and >=14px text on: the atlas controls, the Notifications sheet, the
// Sign-in & security sheet and the general navigation (top bar, breadcrumb, bottom bar, section sheet, account menu).
// Gravity's surfaces (wardrobe, paper doll, inspect, flyout) are out of scope and excluded.
//   HEAVY_LABEL="lane64: tap audit" zsh scripts/heavy.sh node scripts/tap-audit.mjs [out.json]
// Exit 0 = every listed surface passes; 1 = failures (listed); 2 = harness error.
import {writeFileSync} from 'node:fs';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';

process.env.IRON_OATH_CINEMATIC_SHELL = process.env.TAP_AUDIT_FLAG ?? '1';
const ROOT = new URL('..', import.meta.url).pathname, OUT = process.argv[2];
const MIN_TARGET = 44, MIN_FONT = 14;

// Measures every visible control and text run inside `rootSel` (a selector, or several joined by |).
export const PROBE = (surface, rootSel) => `
const roots=${JSON.stringify(rootSel)}.split('|').flatMap(s=>$a(s));
const vis=e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&cs.opacity!=='0';};
const skip=e=>e.closest('.maplibregl-marker,.maplibregl-canvas-container,.ioPlaceLabel,.ioRealmLabel,[data-wardrobe-flyout],.ioWardrobe,.ioInspect,.maplibregl-ctrl-attrib');
const name=e=>(e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\\s+/).join('.'):'')+' "'+(e.getAttribute('aria-label')||e.textContent||e.value||'').trim().slice(0,30)+'"');
const out={surface:${JSON.stringify(surface)},roots:roots.length,controls:0,texts:0,small:[],tinyText:[]};
for(const root of roots){
  for(const e of root.querySelectorAll('button,input:not([type=hidden]),select,textarea,summary,a[href],[role=button],[role=switch]')){
    if(!vis(e)||skip(e))continue;out.controls++;
    let r=e.getBoundingClientRect();
    const lab=e.matches('input[type=checkbox],input[type=radio]')?e.closest('label'):null; // a label row is the target of its box
    if(lab&&vis(lab)){const lr=lab.getBoundingClientRect();if(lr.height>=${MIN_TARGET})r={width:Math.max(r.width,lr.width),height:lr.height};}
    if(r.height<${MIN_TARGET}-0.5||r.width<${MIN_TARGET}-0.5)out.small.push(name(e)+' '+Math.round(r.width)+'x'+Math.round(r.height));
  }
  for(const e of [root,...root.querySelectorAll('*')]){
    if(!vis(e)||skip(e)||e.closest('svg'))continue;
    if(![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().length>0))continue;
    out.texts++;const f=parseFloat(getComputedStyle(e).fontSize);if(f<${MIN_FONT}-0.05)out.tinyText.push(name(e)+' '+f+'px');
  }
}
return out;`;

const h = await startHarness({root: ROOT, width: 390, height: 844, npcs: 600});
const results = [];
let code = 0;
try {
  console.log(JSON.stringify(await joinAsNewPlayer(h, 'Tap Auditor')));
  await h.send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 2, mobile: true});
  await h.send('Page.navigate', {url: h.base + '/'}); await sleep(5000);
  await h.run(`$a('button').filter(b=>/^(Acknowledge|I have saved it)/.test(b.textContent)).forEach(b=>b.click());`).catch(() => {});
  const flag = await h.run(`return {flag:await (await fetch('/shell-flags')).json(),cine:document.body.classList.contains('ioCine')};`);
  console.log('flag', JSON.stringify(flag));
  if (!flag.cine) throw Error('shell did not mount with the flag on');
  const audit = async (surface, sel) => { const r = await h.run(PROBE(surface, sel)); results.push(r); console.log(surface, `controls ${r.controls} small ${r.small.length} texts ${r.texts} tiny ${r.tinyText.length}`); return r; };
  // navigation on an ordinary page
  await h.run(`window.IronNav.go('Overview');await sleep(1500);window.scrollTo(0,0);`);
  await audit('nav: top bar, breadcrumb, bottom bar', '.ioTop|.ioCrumb|.ioBottom');
  await h.run(`$q('.ioCrumb .ioPick')?.click();await sleep(600);`);
  await audit('nav: section sheet', '.ioSheet.open .ioPanel');
  await h.run(`$q('.ioSheet.open .ioScrim')?.click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await sleep(400);$q('.ioAccountMenu summary')?.click();await sleep(400);`);
  await audit('nav: account menu', '.ioAccountMenu[open] .ioAccountList');
  await h.run(`const d=$q('.ioAccountMenu[open]');if(d)d.open=false;await sleep(300);`);
  // atlas controls
  await h.run(`window.IronNav.go('Map');await sleep(7000);$a('button').filter(b=>b.textContent==='Acknowledge').forEach(b=>b.click());`);
  await audit('atlas controls', 'section.ioAtlasPage');
  // sheets
  for (const [surface, fn] of [['Notifications sheet', 'openNotifications'], ['Sign-in & security sheet', 'openSettings']]) {
    await h.run(`window.IronNav.go('Overview');await sleep(800);const m=await import('/account-ui.js?v=5');m.${fn}();await sleep(2500);`);
    const r = await audit(surface, '.ioKitSheet .ioSheetCard');
    if (!r.roots) r.small.push('sheet did not open');
    await h.shot(OUT ? OUT.replace(/\.json$/, '') + '-' + fn + '.png' : '/dev/null').catch(() => {});
    await h.run(`$q('.ioSheetX')?.click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await sleep(500);`);
  }
  const fails = results.filter(r => r.small.length || r.tinyText.length || !r.roots);
  for (const r of fails) console.log('FAIL', r.surface, JSON.stringify({small: r.small.slice(0, 40), tinyText: r.tinyText.slice(0, 40)}, null, 1));
  code = fails.length ? 1 : 0;
  console.log(code ? 'TAP AUDIT FAILED' : 'TAP AUDIT PASSED', results.map(r => r.surface + ': ' + r.controls + ' controls').join('; '));
  if (h.log.length) console.log('page log', h.log.slice(0, 10));
} catch (e) { console.log('HARNESS ERROR', e.message); code = 2; }
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1));
await h.close(); process.exit(code);
