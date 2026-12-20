#!/usr/bin/env node
// Rowan's browser QA worker (Playwright, v0.40). Automated QA only: it is entirely separate from Rowan's live-world
// play (scripts/rowan-agent.mjs) and never uses Rowan's agent token.
//
// By default it spawns an ISOLATED local server (temporary world file, QA clock, no billing, invite-only with
// throwaway invites from a random operator secret it generates) and drives the real graphical interface in
// headless Chrome: join with a test invite, open the atlas, explore a town, travel, talk to a townsperson,
// enter the tavern, trade at the market, check the layout. It runs at desktop 1440x900 and phone 390x844.
// Every failed expectation and every console error becomes a reproducible defect record (steps, expected vs
// actual, screenshot, console errors, build version, fingerprint) in --out, ready for rowan-report-issue.mjs.
//
//   node scripts/rowan-qa.mjs [--out DIR] [--chrome PATH] [--viewports desktop,phone] [--pace 1500]
//   node scripts/rowan-qa.mjs --base https://... --allow-production   (also needs ROWAN_QA_ALLOW_PRODUCTION=yes;
//                                                                       read-only page checks, never joins)
//
// Uses playwright-core (Apache-2.0) with the system Chrome (channel 'chrome' or --chrome/CHROME_PATH); it never
// downloads browsers. Chrome and the server are always stopped on exit, including on signals.
import {spawn, execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {createHash, randomBytes} from 'node:crypto';
import net from 'node:net';
import {once} from 'node:events';

export const VIEWPORTS = Object.freeze({desktop: {width: 1440, height: 900, isMobile: false}, phone: {width: 390, height: 844, isMobile: true}});
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

// The production guard: isolated by default; any non-local target needs both the flag and the env confirmation.
export function targetGuard({base = null, allowProduction = false, env = process.env} = {}) {
  if (!base) return {mode: 'isolated'};
  let u; try { u = new URL(base); } catch { throw Error('--base is not a URL'); }
  if (LOCAL.has(u.hostname)) return {mode: 'local', base: u.origin};
  if (!allowProduction || env.ROWAN_QA_ALLOW_PRODUCTION !== 'yes')
    throw Error('Refusing to run against ' + u.origin + ': QA runs on an isolated server by default. A non-local target needs --allow-production and ROWAN_QA_ALLOW_PRODUCTION=yes.');
  if (u.protocol !== 'https:') throw Error('Production targets must use https');
  return {mode: 'production', base: u.origin, readOnly: true};
}

// A stable fingerprint for de-duplication: the step, the viewport class and the shape of the failure, with
// numbers, ids, hex and URLs normalised away so repeated runs map to the same issue.
export function normalise(s) {
  return String(s ?? '').replace(/https?:\/\/[^\s"')]+/g, '<url>').replace(/\b[a-f0-9]{16,}\b/gi, '<hex>').replace(/region-\d+(-[a-z0-9-]+)?/g, '<place>')
    .replace(/\b\d+(\.\d+)?\b/g, '<n>').replace(/\s+/g, ' ').trim().slice(0, 300);
}
export const fingerprint = (...parts) => createHash('sha256').update(parts.map(normalise).join('|')).digest('hex').slice(0, 16);

export function buildVersion(root) {
  let version = 'unknown', commit = process.env.BUILD_SHA ?? null;
  try { version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version; } catch {}
  if (!commit) try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {cwd: root, stdio: ['ignore', 'pipe', 'ignore']}).toString().trim(); } catch {}
  return {version, commit};
}

async function loadChromium() {
  try { const m = await import('playwright-core'); return m.chromium ?? m.default.chromium; } catch {}
  const dir = process.env.PLAYWRIGHT_CORE_DIR;
  if (dir) { const m = await import(pathToFileURL(join(dir, 'index.mjs')).href); return m.chromium ?? m.default.chromium; }
  throw Error('playwright-core is not installed: run npm install (it is a devDependency) or set PLAYWRIGHT_CORE_DIR');
}
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// In-page helpers, the same idioms as scripts/browser-playtest.mjs.
const PRELUDE = `const $q=s=>document.querySelector(s),$a=s=>[...document.querySelectorAll(s)],sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!window.__ioRetry){window.__ioRetry=true;const f0=window.fetch;window.fetch=async(u,o)=>{const r=await f0(u,o);if(r.status!==429)return r;await new Promise(z=>setTimeout(z,15000));return f0(u,o);};}
async function page(name){if(!window.IronNav)throw Error('navigation shell missing');if(!window.IronNav.go(name))throw Error('page not reachable: '+name);await sleep(250);return $a('main > section').find(s=>!s.hidden);}
async function sheetGo(){for(let i=0;i<60&&!document.querySelector('.ioKitSheet .ioBtn.primary');i++)await sleep(150);const sh=document.querySelector('.ioKitSheet');if(!sh)return {sheet:false};const go=sh.querySelector('.ioBtn.primary');if(!go||go.disabled){const why=sh.querySelector('.ioWhy')?.textContent??'';sh.querySelector('.ioSheetX')?.click();return {sheet:true,refused:why};}go.click();for(let i=0;i<60&&document.querySelector('.ioKitSheet');i++)await sleep(150);await sleep(600);return {sheet:true,closed:!document.querySelector('.ioKitSheet')};}
async function press(sec,text,{exact=false}={}){const btn=[...sec.querySelectorAll('button')].find(b=>exact?b.textContent.trim()===text:b.textContent.includes(text));if(!btn)throw Error('control missing: '+text);$q('#status').textContent='';btn.click();for(let i=0;i<40;i++){await sleep(150);if($q('#status').textContent)break;}await sleep(600);return $q('#status').textContent;}
async function town(){const sec=await page('Daily life');for(let i=0;i<80&&!document.querySelector('.ioTownStage canvas');i++)await sleep(250);await sleep(1200);const enc=document.querySelector('.ioTownEncounter');if(enc){[...enc.querySelectorAll('button')].find(b=>b.textContent.startsWith('Listen'))?.click();for(let i=0;i<30&&document.querySelector('.ioTownEncounter');i++)await sleep(200);await sleep(500);}return sec;}
const state=()=>api('/state');`;

// Scenario steps: [name, category, expectation (plain words), in-page code, check(value)].
export const STEPS = [
  ['overview renders after joining', 'visual', 'the overview shows the navigation and the character', `return {nav:!!(window.IronNav),name:(await state()).actor?.name??null,hScroll:document.scrollingElement.scrollWidth-innerWidth};`, v => v.nav && !!v.name],
  ['no horizontal scrolling on the overview', 'visual', 'the page is no wider than the viewport', `return {overflow:document.scrollingElement.scrollWidth-innerWidth,width:innerWidth};`, v => v.overflow <= 1],
  ['open the atlas', 'visual', 'the Map page draws the terrain atlas with realm labels', `const sec=await page('Map');for(let i=0;i<80&&!$q('.ioRealmLabel');i++)await sleep(250);return {canvas:!!$q('.ioAtlas canvas'),realms:$a('.ioRealmLabel').length};`, v => v.canvas && v.realms >= 3],
  ['explore the town', 'visual', 'Daily life draws the graphical settlement with buildings and people', `const sec=await town();for(let i=0;i<30&&!(window.__ioSettlementMetrics?.objects>0);i++)await sleep(250);return {canvas:!!$q('.ioTownStage canvas'),objects:window.__ioSettlementMetrics?.objects??0,list:sec.querySelectorAll('.ioTownList button').length};`, v => v.canvas && v.objects > 0 && v.list > 0],
  ['travel into the settlement', 'gameplay', 'the travel sheet opens and a journey begins', `const sec=await town();const btn=[...document.querySelectorAll('.ioTownHead button')].find(b=>b.textContent.startsWith('Travel to'));if(!btn)return {already:true};btn.click();const sheet=await sheetGo();await sleep(1200);return {sheet,journey:!!(await api('/exploration')).journey};`, v => v.already || (v.sheet.closed && v.journey)],
  ['@arrive', 'gameplay', '', '', null],
  ['arrive and stand in the town', 'gameplay', 'after the journey the character is present in the settlement', `await page('Overview');await sleep(300);const sec=await town();const ex=await api('/exploration');const sv=await api('/settlement?place='+encodeURIComponent(ex.location));return {present:sv.viewer.present,journey:!!ex.journey,encounter:!!ex.encounter};`, v => v.present && !v.journey && !v.encounter],
  ['talk to a townsperson', 'gameplay', 'selecting a resident shows a portrait and "Approach and speak" yields an answer', `const sec=await town();const people=[...sec.querySelectorAll('.ioTownList button[data-kind=person]')];const b=people.find(b=>!b.textContent.endsWith('\\u2014 away'))??people[0];if(!b)return {none:true};b.click();await sleep(600);const p=sec.querySelector('.ioTownPanel');const portrait=!!p.querySelector('svg[role=img]');const s=[...p.querySelectorAll('button')].find(x=>x.textContent.startsWith('Approach and speak'));if(!s)return {portrait,speak:false};s.click();for(let i=0;i<100&&!sec.querySelector('.ioTownTalk p:not(.ioNote)');i++)await sleep(200);return {portrait,speak:true,lines:[...sec.querySelectorAll('.ioTownTalk p')].map(p=>p.textContent.slice(0,120))};`, v => v.none || (v.portrait && (!v.speak || v.lines?.length >= 1))],
  ['enter the tavern', 'gameplay', 'walking into the tavern takes no day and opens the interior scene', `const sec=await town();const t=sec.querySelector('.ioTownList button[data-kind=tavern]');if(!t)return {noTavern:true};t.click();await sleep(500);const go=[...sec.querySelectorAll('.ioTownPanel button')].find(b=>b.textContent.startsWith('Go into'));if(!go)return {noEnter:true};const d0=(await state()).day;go.click();await sleep(2500);await page('Overview');await sleep(300);await town();for(let i=0;i<20&&!globalThis.__ioPhaserGame?.scene?.isActive('interior');i++)await sleep(200);const ex=await api('/exploration');return {venue:ex.venue,sameDay:(await state()).day===d0,interior:!!globalThis.__ioPhaserGame?.scene?.isActive('interior'),actions:[...document.querySelectorAll('.ioTownPanel button')].map(b=>b.textContent).slice(0,8)};`, v => v.noTavern || (v.venue === 'tavern' && v.sameDay && v.interior)],
  ['trade at the market', 'gameplay', 'buying food at the regional market spends gold and adds food', `const sec=await page('Market');const g0=(await state()).actor.gold;sec.querySelector('select').value='food';const n=sec.querySelector('input[type=number]');n.value='5';const msg=await press(sec,'Buy',{exact:true});const s=await state();return {msg,goldBefore:g0,goldAfter:s.actor.gold};`, v => v.goldAfter < v.goldBefore],
  ['no horizontal scrolling on the market', 'visual', 'the page is no wider than the viewport', `return {overflow:document.scrollingElement.scrollWidth-innerWidth,width:innerWidth};`, v => v.overflow <= 1]
];
// Read-only checks for an explicitly allowed production target: load the sign-in page and look for errors.
const PRODUCTION_STEPS = [
  ['sign-in page loads', 'visual', 'the sign-in page shows the join and recovery controls', `return {open:!!$q('#openWorld'),recover:!!$q('#recover')};`, v => v.open && v.recover],
  ['no horizontal scrolling on sign-in', 'visual', 'the page is no wider than the viewport', `return {overflow:document.scrollingElement.scrollWidth-innerWidth};`, v => v.overflow <= 1]
];

export async function main(argv = process.argv.slice(2), env = process.env) {
  const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  const guard = targetGuard({base: arg('base', null), allowProduction: argv.includes('--allow-production'), env});
  const root = fileURLToPath(new URL('..', import.meta.url));
  const out = arg('out', join(tmpdir(), 'rowan-qa-' + Date.now())); mkdirSync(join(out, 'defects'), {recursive: true});
  const pace = Number(arg('pace', 1500)), only = arg('viewports', 'desktop,phone').split(',').filter(v => VIEWPORTS[v]);
  const build = buildVersion(root);
  let server = null, browser = null, dir = null, base = guard.base, operator = null;
  const reap = () => { try { server?.kill('SIGKILL'); } catch {} try { browser?.close(); } catch {} };
  const onSignal = () => { reap(); process.exit(130); };
  process.on('exit', reap); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, onSignal);
  const report = {build, target: guard.mode, started: new Date().toISOString(), viewports: {}, defects: []};
  try {
    if (guard.mode === 'isolated') {
      dir = mkdtempSync(join(tmpdir(), 'rowan-qa-world-'));
      const port = await freePort(); base = 'http://127.0.0.1:' + port; operator = 'qa-' + randomBytes(24).toString('hex');
      server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
        env: {PATH: env.PATH, HOME: env.HOME, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'qa-' + randomBytes(16).toString('hex'), OPERATOR_SECRET: operator,
          ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'yes', ROWAN_AGENT_PAUSED: 'yes'}});
      let err = ''; server.stderr.on('data', c => { err = (err + c).slice(-4000); });
      let up = false; for (let i = 0; i < 400 && !up; i++) { if (server.exitCode !== null) throw Error('isolated server exited: ' + err); try { up = (await fetch(base)).ok; } catch {} if (!up) await sleep(100); }
      if (!up) throw Error('isolated server did not start');
    }
    const op = async (path, body) => (await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + operator}, ...(body === undefined ? {} : {body: JSON.stringify(body)})})).json();
    const chromium = await loadChromium();
    const chrome = arg('chrome', env.CHROME_PATH);
    browser = await chromium.launch({headless: true, ...(chrome ? {executablePath: chrome} : {channel: 'chrome'}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check']});
    for (const vp of only) {
      const v = VIEWPORTS[vp], results = [], consoleErrors = []; let current = 'load the game';
      const ctx = await browser.newContext({viewport: {width: v.width, height: v.height}, deviceScaleFactor: 1, isMobile: v.isMobile, hasTouch: v.isMobile});
      const page = await ctx.newPage();
      page.on('console', m => { if (m.type() === 'error') consoleErrors.push({step: current, text: m.text().slice(0, 300)}); });
      page.on('pageerror', e => consoleErrors.push({step: current, text: String(e.message).slice(0, 300)}));
      page.on('dialog', d => d.accept().catch(() => {}));
      const shot = async name => { const f = vp + '-' + name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png'; await page.screenshot({path: join(out, f)}).catch(() => {}); return f; };
      const run = code => page.evaluate(`(async()=>{${PRELUDE}${code}})()`);
      const done = [];
      const defect = async (step, category, expected, actual) => {
        const screenshot = await shot('defect-' + step);
        const d = {title: `[${vp}] ${step}: ${expected}`, category, viewport: vp + ' ' + v.width + 'x' + v.height, steps: [...done, step], expected, actual: typeof actual === 'string' ? actual : JSON.stringify(actual).slice(0, 800),
          screenshot, consoleErrors: consoleErrors.slice(-10), build, target: guard.mode, at: new Date().toISOString(), fingerprint: fingerprint(category, step, vp === 'phone' ? 'phone' : 'desktop', typeof actual === 'string' ? actual : Object.keys(actual ?? {}).join(','))};
        report.defects.push(d); writeFileSync(join(out, 'defects', d.fingerprint + '.json'), JSON.stringify(d, null, 2));
      };
      await page.goto(base + '/', {waitUntil: 'load'}); await sleep(2000);
      if (guard.mode === 'production') {
        for (const [name, category, expected, code, check] of PRODUCTION_STEPS) {
          try { const value = await run(code); const ok = !!check(value); results.push({step: name, ok, value}); if (!ok) await defect(name, category, expected, value); } catch (e) { results.push({step: name, ok: false, error: e.message}); await defect(name, category, expected, e.message); }
          done.push(name);
        }
      } else {
        // join through the real form with a throwaway test invite
        const invite = (await op('/operator/alpha/invite', {})).invite; current = 'join with a test invite';
        try {
          await page.evaluate(({invite, vp}) => { document.querySelector('#openWorld')?.click(); const set = (id, v) => { const e = document.getElementById(id); if (e) { e.value = v; e.dispatchEvent(new Event('input')); } };
            set('alphaInvite', invite); set('name', 'Rowan QA ' + vp); set('dynasty', 'Peregrine Test'); set('homeland', 'region-0'); document.getElementById('enter').click(); }, {invite, vp});
          await page.waitForFunction(() => !!window.IronNav && !!document.querySelector('main'), null, {timeout: 30000});
          await sleep(1500);
          await page.evaluate(() => [...document.querySelectorAll('.ioKitSheet button')].find(b => b.textContent === 'I have saved it')?.click()); // recovery key: never read or stored
          await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.textContent === 'Acknowledge').forEach(b => b.click()));
          results.push({step: 'join with a test invite', ok: true}); done.push('join with a test invite (Begin, invite, name, dynasty, homeland, Enter)');
        } catch (e) {
          results.push({step: 'join with a test invite', ok: false, error: e.message});
          await defect('join with a test invite', 'gameplay', 'a new character can join through the form with a valid invite', e.message);
          await ctx.close(); report.viewports[vp] = {results, consoleErrors}; continue;
        }
        await shot('01-overview');
        for (const [name, category, expected, code, check] of STEPS) {
          if (name === '@arrive') { for (let d = 0; d < 14; d++) { const ex = await run(`return (await api('/exploration')).journey`).catch(() => null); if (!ex) break; await op('/operator/alpha/advance', {days: 1}); } done.push('advance the QA clock until the journey ends'); continue; }
          await sleep(pace);
          const t = Date.now(); current = name;
          try {
            const value = await run(code);
            const ok = !!check(value);
            results.push({step: name, ok, ms: Date.now() - t, value});
            if (!ok) await defect(name, category, expected, value);
          } catch (e) { results.push({step: name, ok: false, ms: Date.now() - t, error: e.message}); await defect(name, category, expected, e.message); }
          await shot(String(results.length).padStart(2, '0') + '-' + name);
          done.push(name);
          console.log((results.at(-1).ok ? 'PASS ' : 'FAIL ') + vp + ' / ' + name);
        }
      }
      // console errors are defects too, one per distinct message
      for (const e of [...new Map(consoleErrors.map(e => [normalise(e.text), e])).values()]) {
        const d = {title: `[${vp}] console error during "${e.step}"`, category: 'console', viewport: vp + ' ' + v.width + 'x' + v.height, steps: [...done.slice(0, done.indexOf(e.step) + 1 || done.length)], expected: 'no console errors',
          actual: e.text, screenshot: null, consoleErrors: [e], build, target: guard.mode, at: new Date().toISOString(), fingerprint: fingerprint('console', e.text)}; // the same error on both viewports is one defect
        report.defects.push(d); writeFileSync(join(out, 'defects', d.fingerprint + '.json'), JSON.stringify(d, null, 2));
      }
      report.viewports[vp] = {results, consoleErrors: consoleErrors.length};
      await ctx.close();
    }
  } finally {
    try { await browser?.close(); } catch {} browser = null;
    if (server && server.exitCode === null) { const e = once(server, 'exit'); server.kill(); await Promise.race([e, sleep(5000)]); if (server.exitCode === null) server.kill('SIGKILL'); }
    server = null;
    if (dir) rmSync(dir, {recursive: true, force: true});
    process.off('exit', reap); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(s, onSignal);
    report.finished = new Date().toISOString();
    writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  }
  const steps = Object.values(report.viewports).flatMap(v => v.results);
  console.log(`rowan-qa: ${steps.filter(s => s.ok).length}/${steps.length} steps passed, ${report.defects.length} defect record(s) in ${out}`);
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(r => { process.exitCode = r.defects.length ? 1 : 0; }).catch(e => { console.error('rowan-qa: ' + e.message); process.exitCode = 2; });
}
