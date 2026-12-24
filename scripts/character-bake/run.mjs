#!/usr/bin/env node
// Bakes the 2D character sheets (a clothed body and every wearable piece) from the free CC0 System G6 kit. Output is written to a private
// folder for review; it is served only through the signed-in route (character-art.js) once its record is pinned and approved.
//   node scripts/character-bake/run.mjs --kit g6_human_male.glb --walk g6_male_villager_a.glb --three DIR --out DIR [--sex male]
import http from 'node:http';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join, resolve, sep} from 'node:path';
import {startHarness, sleep} from '../lib/browser-harness.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }, sha = b => createHash('sha256').update(b).digest('hex');
const kit = arg('kit'), walk = arg('walk'), three = arg('three'), out = arg('out'), sex = arg('sex', 'male'); if (!kit || !walk || !three || !out) { console.error('--kit --walk --three --out are required'); process.exit(2); }
const here = new URL('.', import.meta.url).pathname, root = resolve(three), files = {'/': [here + 'page.html', 'text/html'], '/bake.js': [here + 'bake.js', 'text/javascript'], '/kit.glb': [kit, 'model/gltf-binary'], '/walk.glb': [walk, 'model/gltf-binary']};
const srv = http.createServer((q, r) => { const p = q.url.split('?')[0]; let f = files[p]; if (!f && p.startsWith('/three/')) { const t = resolve(root, '.' + p.slice(6)); if (t.startsWith(root + sep)) f = [t, 'text/javascript']; } try { if (!f) throw 0; const b = readFileSync(f[0]); r.writeHead(200, {'Content-Type': f[1]}); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const h = await startHarness({root: new URL('../..', import.meta.url).pathname, width: 800, height: 900, gpu: true});
try {
  await h.send('Page.navigate', {url: `http://127.0.0.1:${srv.address().port}/`}); for (let i = 0; i < 100; i++) { if (await h.evaluate('window.ready===true').catch(() => false)) break; await sleep(200); }
  const r = await h.evaluate(`bake(${JSON.stringify({sex, hair: arg('hair', 'hair_1'), head: arg('head', 'head_default')})})`, 600000); mkdirSync(out, {recursive: true});
  const put = (name, s) => { const b = Buffer.from(s.png, 'base64'); writeFileSync(join(out, name), b); return {bytes: b.length, sha256: sha(b)}; };
  const man = {version: 1, body: sex === 'female' ? 'woman' : 'man', spec: r.spec, source: {name: 'Modular RPG Characters by System G6 (Qoma), CC0 1.0', kit: sha(readFileSync(kit)), walk: sha(readFileSync(walk))}, files: {'base.webp': put('base.webp', r.base)}, baseBox: r.base.box, layers: {}};
  for (const [k, l] of Object.entries(r.layers)) { const file = k.replace(/:/g, '-') + '.webp', {png, ...meta} = l; man.layers[k] = {file, ...put(file, l), ...meta}; }
  writeFileSync(join(out, 'base-character.json'), JSON.stringify(man)); console.log('layers', Object.keys(man.layers).length, 'empty', r.empty.join(' ') || 'none', 'bytes', Object.values(man.layers).reduce((n, l) => n + l.bytes, man.files['base.webp'].bytes), 'pin', sha(readFileSync(join(out, 'base-character.json'))));
} finally { console.log('page log', h.log.slice(0, 5)); await h.close(); srv.close(); } process.exit(0);
