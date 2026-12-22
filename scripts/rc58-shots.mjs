#!/usr/bin/env node
// Lane #58 RC capture: ONE before/after run on isolated TEMPORARY worlds (127.0.0.1, RUN_CLOCK=no, never production,
// never POST /join on production). before = LIVE f06a1c5, after = rc-58 (flags at their RC defaults; the approved 2D
// knight sprites served from a local private dir, as production would need them). Desktop 1440x900, phone 390x844.
// Covers: atlas with a route, arrival + HUD/route refresh, iso-town figures, tactical commander card, the wardrobe,
// library entry -> forced render failure -> "Return to the streets", with an API check of viewer.venue after the exit.
//   node scripts/rc58-shots.mjs --root <rc-58> --before-root <f06a1c5 checkout> --out <scratch dir> [--sprites DIR]
// Captures stay OUT of the repo.
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {homedir} from 'node:os';
import {pathToFileURL} from 'node:url';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = resolve(arg('root', '.')), BEFORE = resolve(arg('before-root')), OUT = resolve(arg('out'));
const {startHarness, joinAsNewPlayer, sleep, PRELUDE} = await import(pathToFileURL(join(ROOT, 'scripts/lib/browser-harness.mjs')));
mkdirSync(OUT, {recursive: true});
const SPRITES = arg('sprites', join(homedir(), 'Movies/Merlin Studios/Inbox/optimized/knight-sprites46'));
const FLAG_KEYS = ['IRON_OATH_APPROVED_KNIGHT_2D', 'IRON_OATH_NO_STICK_FIGURES', 'APPROVED_KNIGHT_2D_DIR'];
const report = {lane: 58, note: 'emulated viewports in headless Chrome (swiftshader), not a real device', runs: {}};
const only = arg('only', 'before,after').split(',');

const H = `const click=t=>{const b=$a('button').find(b=>b.textContent.trim().startsWith(t)&&!b.disabled);if(!b)throw Error('no button '+t);b.click();};
async function until(f,n=80){for(let i=0;i<n;i++){const v=await f();if(v)return v;await sleep(250);}throw Error('timed out '+f);}
const sc=()=>globalThis.__ioPhaserGame?.scene,active=k=>!!sc()?.isActive(k);
const clientUrl=()=>performance.getEntriesByType('resource').map(r=>r.name).find(n=>/settlement-client\\.js/.test(n));
async function refresh(){try{await (await import(clientUrl())).refreshSettlement();}catch(e){}await sleep(2500);}
const au=()=>performance.getEntriesByType('resource').map(r=>r.name).find(n=>/atlas-client\\.js/.test(n));const A=async()=>(await import(au())).atlasInstance();
if(!window.__qaFetch){window.__qaFetch=true;window.__qaHour??=10;const f1=window.fetch;window.fetch=(u,o)=>{if(typeof u==='string'&&window.__qaHour!=null&&(u.startsWith('/settlement?')||u.startsWith('/settlement-interior?')))u+='&hour='+window.__qaHour;return f1(u,o);};}
const ack=()=>{for(const b of $a('button').filter(b=>/^(Acknowledge|I have saved it)/.test(b.textContent)))b.click();};`;

async function run(label, root, flags) {
  for (const k of FLAG_KEYS) delete process.env[k]; Object.assign(process.env, flags);
  const h = await startHarness({root, width: 1440, height: 900, npcs: 600}); const R = report.runs[label] = {root, flags, steps: [], console: []};
  const note = (k, v) => { R.steps.push({k, v}); console.log(label, k, JSON.stringify(v).slice(0, 260)); return v; };
  const x = (code, ms = 120000) => h.evaluate(`(async()=>{${PRELUDE}${H}${code}})()`, ms);
  const api = (code, ms = 120000) => h.evaluate(`(async()=>{${PRELUDE}${code}})()`, ms);
  const snap = async (name, dev) => { await x(`ack();await sleep(400);`).catch(() => {}); await h.shot(join(OUT, `${label}-${dev}-${name}.png`)); note('shot', `${dev}-${name}`); };
  const vp = async dev => { const phone = dev === 'phone'; await h.send('Emulation.setDeviceMetricsOverride', {width: phone ? 390 : 1440, height: phone ? 844 : 900, deviceScaleFactor: phone ? 2 : 1, mobile: phone}); };
  const step = async (name, fn) => { try { return note(name, await fn()); } catch (e) { note(name + ' FAILED', String(e.message ?? e)); return null; } };
  const home = async () => { await h.send('Page.navigate', {url: h.base + '/'}); await sleep(3500); await x(`ack();`).catch(() => {}); };
  const arrive = async () => { let n = 0; for (; n < 25; n++) { if (!(await api(`return (await api('/exploration')).journey??null`))) break; await h.advance(1); } return n; };
  try {
    note('join', await joinAsNewPlayer(h, 'Aldric Penhallow'));
    note('knight2d status', await api(`const r=await fetch('/knight/2d/status.json');return {status:r.status,body:r.ok?await r.json():null};`));
    // stage a knight's kit in the TEMPORARY world only (the same staging as lane 54 / battle-shots.mjs); the army comes later
    await h.restart(w => {
      const id = Object.values(w.actors).find(a => a.name === 'Aldric Penhallow')?.id, a = w.actors[id];
      a.age = Math.max(a.age ?? 0, 32);
      const item = (iid, type) => ({id: iid, type, durability: 100, quality: 60, rarity: 'common', history: [{owner: id, event: 'bought', day: 1}]});
      a.items = {...(a.items ?? {}), 'c-sword': item('c-sword', 'arming_sword'), 'c-helm': item('c-helm', 'great_helm'), 'c-mail': item('c-mail', 'mail_hauberk'), 'c-coat': item('c-coat', 'heraldic_surcoat'), 'c-shield': item('c-shield', 'heater_shield')};
      a.equipment = {main: 'c-sword', head: 'c-helm', torso: 'c-mail', cloak: 'c-coat', off: 'c-shield'};
    });
    const stageArmy = () => h.restart(w => {
      const id = Object.values(w.actors).find(a => a.name === 'Aldric Penhallow')?.id, a = w.actors[id];
      a.soldiers = 140; a.army = {sword: 40, archer: 30, heavyCavalry: 20, spear: 30, levy: 20}; a.leadership = 70;
      a.military = {experience: 30, victories: 4, defeats: 1, doctrine: 'balanced', heroicDeeds: 5, honors: ['Distinguished in the field'], deeds: []};
      const foe = Object.values(w.actors).filter(f => f.kind === 'npc' && /^npc-\d+-\d+$/.test(f.id) && f.alive && f.realm !== a.realm && f.age >= 18).sort((p, q) => p.id.localeCompare(q.id))[0];
      foe.regionId = a.regionId; foe.soldiers = 150; foe.army = {spear: 50, sword: 30, archer: 30, lightCavalry: 20, levy: 20};
      const homeR = Object.values(w.regions).find(r => r.realm === a.realm), enemy = Object.values(w.regions).find(r => r.realm === foe.realm);
      (w.treaties ??= {})[[homeR.id, enemy.id].sort().join(':')] = 'war';
    });
    R.lib = await api(`const ex=await api('/exploration');return ex.places.find(p=>p.type==='library')?.id??null;`);
    R.city = await api(`const s=await state(),ex=await api('/exploration');const c=ex.places.filter(p=>p.region===s.actor.regionId&&['city','fortress','village'].includes(p.type)).sort((a,b)=>(b.type==='city')-(a.type==='city')||a.id.localeCompare(b.id));return c[0]?.id??null;`);
    for (const dev of ['desktop', 'phone']) {
      await vp(dev); await home();
      // 1. atlas: pick a city in the home region, show the route card, travel, arrive, HUD/route refresh
      const dest = note(dev + ' atlas dest', R.city);
      await step(dev + ' atlas route card', () => x(`if(window.IronNav)window.IronNav.go('Map');await until(()=>globalThis.__ioAtlasMap,160);await sleep(4000);$q('#qaDismiss')?.remove();const inst=await A();inst.focusPlace(${JSON.stringify(dest)});await until(()=>$q('.ioKitSheet .ioInspect'));await sleep(2000);return {title:$q('.ioSheetCard h3')?.textContent,route:$q('.ioRouteStatus')?.innerText?.slice(0,120)??null};`));
      await snap('1-atlas-route', dev);
      await step(dev + ' travel', () => x(`$q('.ioSheetX')?.click();const r=await api('/personal-travel',{destination:${JSON.stringify(dest)}});window.dispatchEvent(new CustomEvent('io:travel-changed'));await sleep(2500);return (await api('/exploration')).journey?{to:(await api('/exploration')).journey.to??null}:r;`));
      await snap('2-travelling', dev);
      note(dev + ' arrival advances', await arrive());
      await step(dev + ' arrival refresh', () => x(`try{await (await A()).refreshState?.(await api('/state'));}catch(e){}await sleep(2500);const e=await api('/exploration'),live=await api('/atlas/live');return {location:e.location,journey:e.journey??null,own:live.people.find(p=>p.own)?.place??null,hud:$q('.ioRail')?.innerText?.slice(0,160)??null,route:$q('.ioRouteStatus')?.innerText?.slice(0,80)??null};`));
      await snap('3-arrived', dev);
      // 2. iso-town figures at the arrival place
      await step(dev + ' iso-town', () => x(`window.__qaHour=10;if(window.IronNav)window.IronNav.go('Daily life');await until(()=>active('town')||active('interior'),160);await sleep(4000);await refresh();
        $q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-90);await sleep(1200);return {people:$a('.ioTownList button').length,place:$q('.ioTownHead h3')?.textContent};`, 180000));
      await snap('4-iso-town', dev);
      await step(dev + ' figure kinds', () => x(`const t=globalThis.__ioPhaserGame?.textures;return t?{fig54:t.getTextureKeys().filter(k=>/^iso-fig54:/.test(k)).length,painted:t.getTextureKeys().filter(k=>/^iso-fig:/.test(k)).length,k2d:t.getTextureKeys().filter(k=>/k2d|knight2d/.test(k)).length}:null;`));
      // 2b. an interior with patrons (guards at the barracks/keep first, for the knight art)
      await step(dev + ' interior patrons', () => x(`let got=null;const back=async()=>{const b=$a('.ioTownPanel button').find(b=>b.textContent.startsWith('Step back out'));b?.click();await sleep(1800);};
        outer:for(const hr of [10,19]){window.__qaHour=hr;await refresh();
          for(const kind of ['barracks','keep','hall','tavern','smithy','chapel']){const b=$a('.ioTownList button').find(b=>b.dataset.kind===kind);if(!b)continue;b.click();await sleep(400);const go=$a('.ioTownPanel button').find(x=>x.textContent.startsWith('Go into'));if(!go)continue;go.click();
            for(let i=0;i<80&&!active('interior');i++)await sleep(250);await sleep(2500);
            if(!document.body.innerText.includes('Nobody')){got={hour:hr,kind,title:$q('.ioTownHead h3')?.textContent};break outer;}await back();}}
        $q('.ioTownStage')?.scrollIntoView();window.scrollBy(0,-90);await sleep(900);return got;`, 240000));
      await snap('4b-interior-patrons', dev);
      await step(dev + ' leave interior', () => x(`const b=$a('.ioTownPanel button').find(b=>b.textContent.startsWith('Step back out'));b?.click();await sleep(1800);return !!b;`));
      // 4. wardrobe (Health & gear)
      await home();
      await step(dev + ' wardrobe', () => x(`if(window.IronNav)window.IronNav.go('Health & gear');await until(()=>$q('.ioWardrobeHost canvas, .ioWardrobe canvas'),120);await sleep(2500);$q('.ioWardrobeHost')?.scrollIntoView();await sleep(600);
        const t=$q('.ioWardrobeHost')?.innerText??'';return {text:t.slice(0,200),devLabels:/Sword layer|Shield layer|DEV_ART|stick/i.test(t)};`));
      await snap('6-wardrobe', dev);
      // 5. library: entry, forced failure, "Return to the streets", API check of viewer.venue
      if (R.lib) {
        await step(dev + ' to library', () => api(`await api('/personal-travel',{destination:${JSON.stringify(R.lib)}});return true;`)); note(dev + ' library advances', await arrive());
        await home();
        await step(dev + ' library town', () => x(`window.__qaHour=10;if(window.IronNav)window.IronNav.go('Daily life');await until(()=>active('town')||active('interior'),160);await sleep(3500);return {place:$q('.ioTownHead h3')?.textContent,kinds:[...new Set($a('.ioTownList button').map(b=>b.dataset.kind))]};`, 120000));
        await step(dev + ' library step out', () => x(`const b=$a('.ioTownPanel button, .ioTownList button, .ioTownReturn button').find(b=>/^(Step back out|Leave|Return to)/.test(b.textContent));if(!b)return {noExit:true};const t=b.textContent;b.click();await until(()=>active('town'),160);await sleep(2500);return {clicked:t,place:$q('.ioTownHead h3')?.textContent};`, 120000));
        await step(dev + ' library forced failure', () => x(`globalThis.__ioPhaserGame.scene.getScene('interior').create=function(){throw new Error('forced')};const b=$a('.ioTownList button[data-kind=library]')[0];if(!b)return {missing:true};b.click();await sleep(400);
          const go=$a('.ioTownPanel button').find(x=>/^Go into/.test(x.textContent));if(!go)return {noGo:true};go.click();await sleep(8000);$q('.ioTownStage')?.scrollIntoView({block:'center'});await sleep(500);
          return {h:$q('.ioTownHead h3')?.textContent,persistent:$a('.ioTownReturn button').map(b=>b.textContent),card:$a('.ioTownBlank button').map(b=>b.textContent)};`, 120000));
        await snap('7-library-failure', dev);
        await step(dev + ' return to the streets', () => x(`const b=$q('.ioTownBlank .ioTownCardReturn')??$q('.ioTownReturn button');if(!b)return {noButton:true};const t=b.textContent;b.click();for(let i=0;i<60&&!active('town');i++)await sleep(200);await sleep(2000);
          const e=await api('/exploration'),v=await api('/settlement?place='+encodeURIComponent(e.location));return {clicked:t,town:active('town'),interior:active('interior'),venue:v.viewer?.venue??null,placeId:v.place?.id,venueEqualsPlace:(v.viewer?.venue??null)===v.place?.id,present:v.viewer?.present};`, 120000));
        await snap('8-after-return', dev);
      }
    }
    await stageArmy(); note('army staged', true);
    for (const dev of ['desktop', 'phone']) {
      await vp(dev);
      // 3. tactical commander card (knight look: mail hauberk + great helm)
      await home(); await x(`$q('.tbRoot')?.remove?.();`).catch(() => {});
      await step(dev + ' tactical', () => x(`if(window.IronNav)window.IronNav.go('Military');await sleep(800);await until(()=>$a('button').find(b=>b.textContent==='Field battle…'));click('Field battle…');
        await until(()=>$q('.tbRoot')||$a('.ioKitSheet .ioBtn.primary').find(b=>b.textContent==='Give battle'));
        if(!$q('.tbRoot')){$a('.ioKitSheet .ioBtn.primary').find(b=>b.textContent==='Give battle').click();(await until(()=>$a('.ioKitSheet .ioBtn').find(b=>b.textContent==='Attack'))).click();}
        await until(()=>globalThis.__ioBattleScene?.sys?.isActive());await sleep(2500);
        const B=globalThis.__ioBattle,v=B.view,c=v.units.find(u=>u.side===v.side&&u.commander);if(c)B.select(c.id);await sleep(1200);
        const s2=globalThis.__ioBattleScene,cam=s2.cameras.main;if(c){cam.setZoom(1.6);cam.centerOn(c.x*48+24,c.y*48+24);}await sleep(1200);$q('.tbCmd')?.scrollIntoView();await sleep(500);
        const cv=$q('.tbPortrait');return {cmd:!!c,card:cv?{w:cv.width,h:cv.height}:null};`, 180000));
      await snap('5-tactical', dev);
    }
  } catch (e) { note('error', String(e.message ?? e)); }
  R.console = h.log.slice(0, 40); R.stderr = (await h.close()).slice(-800);
}
try {
  if (only.includes('before')) await run('before', BEFORE, {});
  if (only.includes('after')) await run('after', ROOT, {APPROVED_KNIGHT_2D_DIR: SPRITES});
} finally { writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 1)); }
