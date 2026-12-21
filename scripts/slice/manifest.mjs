#!/usr/bin/env node
// Vertical slice (lane #27): write slice model records (dev/slice/models.json) for GLBs in one kit folder under
// SLICE_ASSET_DIR, measured from the files themselves (sha256, bytes, triangles, embedded textures). Licence and
// provenance come from a small kit description; nothing here approves anything (approval.status is always 'pending').
//   node scripts/slice/manifest.mjs <kit.json>      kit.json: {kit, dir, tier, tiers?:{piece: tier}, use?, licence, provenance, pieces: [names]}
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {glbStats} from '../../model3d-gate.js';
import {validateSliceModel} from '../../slice-dev.js';

const root = process.env.SLICE_ASSET_DIR; if (!root) { console.error('set SLICE_ASSET_DIR'); process.exit(2); }
const kit = JSON.parse(readFileSync(process.argv[2], 'utf8')), out = new URL('../../dev/slice/models.json', import.meta.url);
const m = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {note: 'Dev slice (lane #27) model records. Metadata only: the files live under SLICE_ASSET_DIR, never in git. PROVISIONAL; approval belongs to Merlin/Rowan and Nicholas.', models: []};
let bad = 0;
for (const piece of kit.pieces) {
  const file = piece.replace(/\.glb$/, '') + '.glb', b = readFileSync(join(root, kit.dir, file)), s = glbStats(b);
  if (s.error) { console.error(piece, s.error); bad++; continue; }
  const id = `slice:${kit.kit}:${piece.replace(/\.glb$/, '').toLowerCase()}`;
  const rec = {id, dir: kit.dir, file, use: kit.use?.[piece] ?? kit.useAll ?? null, tier: kit.tiers?.[piece] ?? kit.tier, sha256: createHash('sha256').update(b).digest('hex'), bytes: b.length,
    triangles: s.triangles, textureBytes: s.textureBytes, maxTextureEdge: s.maxTextureEdge, licence: kit.licence, provenance: kit.provenance, approval: {status: 'pending'}};
  const errs = validateSliceModel(rec); if (errs.length) { console.error(errs.join('\n')); bad++; continue; }
  m.models = m.models.filter(x => x.id !== id); m.models.push(rec);
}
m.models.sort((a, b) => a.id < b.id ? -1 : 1);
writeFileSync(out, JSON.stringify(m, null, 1) + '\n'); console.log(m.models.length, 'records', bad ? bad + ' refused' : '');
process.exit(bad ? 1 : 0);
