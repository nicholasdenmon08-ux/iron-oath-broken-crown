#!/usr/bin/env node
// Does the detailed castle open with its castle and knight for the way this player signed in?   IO_TOKEN_STORAGE=local for "keep me signed in".
//   node scripts/castle-opens.mjs --root DIR --assets DIR [--shot file.png]     DIR of assets holds showcase/
import {resolve} from 'node:path';
import {startHarness, joinAsNewPlayer, sleep} from './lib/browser-harness.mjs';
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; }, root = resolve(arg('root') ?? '.');
Object.assign(process.env, {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'nobody-yet', PREVIEW_3D_ACCOUNTS: '', PREVIEW_3D_ASSET_DIR: resolve(arg('assets'))});
const h = await startHarness({root, width: 1440, height: 1000, gpu: true}); let ok = false;
try {
  await joinAsNewPlayer(h, 'Aldric North'); await h.advance(1);
  await h.restart(w => { const a = Object.values(w.actors).find(x => x.name.startsWith('Aldric North')); a.regionId = 'region-5'; ((w.exploration ??= {}).locations ??= {})[a.id] = 'region-5-p0-c0-f0-fort'; process.env.PREVIEW_3D_ACTORS = a.id; });
  await h.run(`await refresh();await page('Daily life');for(let i=0;i<150&&!$q('.io3dEnter');i++)await sleep(150);$q('.io3dEnter').click();return 1;`);
  let v = null; for (let i = 0; i < 20 && !ok; i++) { await sleep(3000); v = await h.run(`const w=$q('iframe')?.contentWindow;if(!w)return null;const r=w.performance.getEntriesByType('resource').filter(e=>/asset/.test(e.name)),t=w.document.body.innerText;return {mode:sessionStorage.getItem('token')?'tab':'kept',models:r.filter(e=>/\\.glb/.test(e.name)&&e.responseStatus===200).length,refused:r.filter(e=>e.responseStatus>=400).length,ktris:Number(/([\\d.]+)k tris/.exec(t)?.[1]??0),guest:/Guest preview/.test(t)};`); ok = !!v && v.models >= 5 && v.refused === 0 && v.ktris > 300 && !v.guest; }
  if (arg('shot')) { await h.run(`$q('iframe')?.scrollIntoView();return 1;`); await h.shot(arg('shot')); }
  console.log((ok ? 'PASS' : 'FAIL') + ' the detailed castle opens: ' + JSON.stringify(v));
} finally { await h.close(); }
process.exit(ok ? 0 : 1);
