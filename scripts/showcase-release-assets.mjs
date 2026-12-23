#!/usr/bin/env node
// Builds (and optionally stages) the exact asset manifest for the Castle Delmont showcase release path.
//   node scripts/showcase-release-assets.mjs --manifest              # write dev/slice/release-assets.json from the showcase source + local libraries
//   node scripts/showcase-release-assets.mjs --stage /path/to/volume # copy the listed files to <volume>/showcase/<group>/<file>, verifying sha256
//   node scripts/showcase-release-assets.mjs --verify /path/to/volume
// Source locations default to the local Merlin library and can be overridden with --bench --lod --opt --pilot10 --slice.
// The assets are never committed to the repository; only the manifest (names, sizes, sha256, licence, approval record) is.
import {readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, join, dirname} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), has = f => argv.includes(f), opt = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const M = join(homedir(), 'Movies/Merlin Studios/Inbox');
const SRC = {
  bench: resolve(opt('--bench', join(M, 'benchmark-delmont-141'))),
  lod: resolve(opt('--lod', join(M, 'library-127/polyhaven-lod'))),
  opt: resolve(opt('--opt', join(M, 'optimized'))),
  pilot10: resolve(opt('--pilot10', join(M, 'pilot-10'))),
  slice: resolve(opt('--slice', join(homedir(), 'Library/Mobile Documents/com~apple~CloudDocs/Iron Oath/Assets/Optimized/merlin-optimized-2026-12-21'))),
};
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const showcase = readFileSync(join(ROOT, 'dev/slice/delmont-showcase.js'), 'utf8');
const sliceDev = readFileSync(join(ROOT, 'slice-dev.js'), 'utf8');
const models = JSON.parse(readFileSync(join(ROOT, 'dev/slice/models.json'), 'utf8')).models;

const APPROVAL = 'Nicholas confirmation of artistic and third-party approval relayed by Rowan, mailbox #14 comment 8008452611 (2026-12-23); recorded here against this exact manifest, not re-verified per file by Gravity';
const LIC = {
  ph: 'CC0-1.0 (Poly Haven)',
  mk: 'CC0-1.0 (Quaternius Fantasy Props MegaKit [Standard], licence file License_Standard.txt)',
  g6: 'CC0-1.0 (System G6 / Qoma; walk clips: Quaternius Universal Animation Library)',
  gravity: 'Gravity-built Blender asset, no third-party geometry',
  hyper3d: 'Gravity Blender derivative of a Hyper3D output; account terms per Nicholas confirmation, not independently verified',
  pilot10: 'Merlin pilot-10 deliverable (provenance held by Merlin)',
};
const uniq = a => [...new Set(a)];
const grab = re => uniq([...showcase.matchAll(re)].map(m => m[1]));

const entries = {};   // key -> {src, licence}
const add = (group, file, src, licence) => { entries[`${group}/${file}`] = {src, licence}; };

for (const f of grab(/BENCH_BASE \+ '([^']+)'/g)) {
  const lic = /^ph_/.test(f) || /^(fir_sapling|shrub_01|boulder_01)/.test(f) ? LIC.ph + ', decimated by Gravity' : (/knight_realistic|horse_realistic/.test(f) ? LIC.hyper3d : LIC.gravity);
  add('bench', f, join(SRC.bench, f), lic);
}
for (const f of grab(/LOD_BASE \+ '([^']+)'/g)) add('lod', f, join(SRC.lod, f), LIC.ph + ', decimated');
// props and textures: the showcase asks the gated prop route by file name; the route's allowlist gives the source path
const propMap = new Map([...sliceDev.matchAll(/\['([^']+)', '([^']+)'\]/g)].map(m => [m[1], m[2]]));
const propNames = uniq([...grab(/PROP_BASE \+ '([^']+)'/g), ...grab(/loadTex\('([^']+)'/g)]);
for (const f of propNames) {
  const rel = propMap.get(f); if (!rel) { console.warn('no allowlist source for prop', f); continue; }
  add('prop', f, join(SRC.opt, rel), /^g6_/.test(f) ? LIC.g6 : (/^ph_|\.jpg$/.test(f) ? LIC.ph : LIC.gravity));
}
for (const n of ['anvil', 'weaponstand', 'sword_bronze', 'axe_bronze', 'shield_wooden', 'workbench', 'bucket_metal', 'barrel', 'torch_metal', 'pickaxe_bronze', 'chest_wood', 'crate_wooden'])
  add('prop', `mk_${n}.glb`, join(SRC.opt, 'smithy154', `mk_${n}.glb`), LIC.mk);
add('pilot10', 'castle-delmont-pilot10.glb', join(SRC.pilot10, 'castle-delmont-pilot10.glb'), LIC.pilot10);
const g6ids = grab(/loadSliceModel\('([^']+)'\)/g);
const g6 = [];
for (const id of g6ids) {
  const m = models.find(x => x.id === id); if (!m) { console.warn('no models.json entry', id); continue; }
  add('g6', m.file, join(SRC.slice, m.dir, m.file), LIC.g6); g6.push({id, key: `g6/${m.file}`, sha256: m.sha256});
}

const fileRows = {};
let bad = 0;
for (const [key, e] of Object.entries(entries).sort()) {
  if (!existsSync(e.src)) { console.warn('MISSING', key, e.src); bad++; continue; }
  fileRows[key] = {bytes: statSync(e.src).size, sha256: sha(e.src), licence: e.licence, approval: APPROVAL};
}
for (const g of g6) if (fileRows[g.key] && fileRows[g.key].sha256 !== g.sha256) console.warn('G6 sha differs from models.json (walk re-export?)', g.id);
const manifest = {version: 1, generated: new Date().toISOString().slice(0, 10), note: 'Assets are not in the repository. They live on a private volume and are served only by the authenticated, allowlisted /preview/delmont-3d/asset route, which verifies each file against these hashes.', g6: g6.map(({id, key}) => ({id, key})), files: fileRows};

if (has('--manifest')) {
  writeFileSync(join(ROOT, 'dev/slice/release-assets.json'), JSON.stringify(manifest, null, 1) + '\n');
  const total = Object.values(fileRows).reduce((a, r) => a + r.bytes, 0);
  console.log(`manifest: ${Object.keys(fileRows).length} files, ${(total / 1e6).toFixed(1)} MB, missing ${bad}`);
}
if (has('--stage')) {
  const dest = resolve(opt('--stage'));
  for (const [key, e] of Object.entries(entries)) {
    if (!fileRows[key]) continue;
    const to = join(dest, 'showcase', key); mkdirSync(dirname(to), {recursive: true}); copyFileSync(e.src, to);
    if (sha(to) !== fileRows[key].sha256) { console.error('copy mismatch', key); process.exit(1); }
  }
  console.log('staged', Object.keys(fileRows).length, 'files to', join(dest, 'showcase'));
}
if (has('--verify')) {
  const dest = resolve(opt('--verify')); let fail = 0;
  const mf = JSON.parse(readFileSync(join(ROOT, 'dev/slice/release-assets.json'), 'utf8'));
  for (const [key, r] of Object.entries(mf.files)) {
    const p = join(dest, 'showcase', key);
    if (!existsSync(p) || sha(p) !== r.sha256) { console.error('FAIL', key); fail++; }
  }
  console.log(fail ? `${fail} failures` : `verified ${Object.keys(mf.files).length} files OK`); process.exit(fail ? 1 : 0);
}
if (bad && !has('--manifest')) process.exit(1);
