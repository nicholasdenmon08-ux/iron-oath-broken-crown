#!/usr/bin/env node
// ASSET-INTEGRATION-126: Validate & register private flag-off handoff-124 GLB candidates
// (including b61 knight derivative [privateOnly], horse, sword/shield, environment, villagers,
// and licensed G6 modular separated parts) from SLICE_ASSET_DIR into dev/slice/handoff-124.json.
//
// Usage:
//   SLICE_ASSET_DIR=/abs/path/to/optimized node scripts/slice/register-handoff-124.mjs <spec.json>
// Never copies binaries into git; never sets approval.status to 'approved'; refuses any candidate
// that fails valid GLB parsing, licence/provenance verification, or runtime budget ceilings.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {glbStats} from '../../model3d-gate.js';
import {validateHandoffCandidate, PRIVATE_ONLY_CANDIDATES} from '../../dev/slice/asset-integration.js';

const root = process.env.SLICE_ASSET_DIR;
if (!root) { console.error('Set SLICE_ASSET_DIR to an absolute path'); process.exit(2); }
if (!process.argv[2]) { console.error('Usage: register-handoff-124.mjs <spec.json>'); process.exit(2); }

const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const outUrl = new URL('../../dev/slice/handoff-124.json', import.meta.url);
const existing = existsSync(outUrl)
  ? JSON.parse(readFileSync(outUrl, 'utf8'))
  : {
    note: 'ASSET-INTEGRATION-126 private flag-off candidates (handoff-124 + G6 modular parts). Metadata only; GLBs live under SLICE_ASSET_DIR. PROVISIONAL; final approval belongs to Nicholas.',
    models: [],
  };

let refused = 0;
for (const item of spec.candidates ?? []) {
  const filePath = join(root, item.dir, item.file);
  if (!existsSync(filePath)) {
    console.error(`MISSING: ${item.id} (${filePath})`);
    refused++;
    continue;
  }
  const buf = readFileSync(filePath);
  const st = glbStats(buf);
  if (st.error) {
    console.error(`INVALID GLB ${item.id}: ${st.error}`);
    refused++;
    continue;
  }
  const rec = {
    id: item.id,
    dir: item.dir,
    file: item.file,
    use: item.use ?? null,
    tier: item.tier,
    privateOnly: Boolean(item.privateOnly) || PRIVATE_ONLY_CANDIDATES.has(item.id),
    sha256: createHash('sha256').update(buf).digest('hex'),
    bytes: buf.length,
    triangles: st.triangles,
    textureBytes: st.textureBytes,
    maxTextureEdge: st.maxTextureEdge,
    licence: item.licence,
    provenance: item.provenance,
    approval: {status: 'pending'},
  };
  const errs = validateHandoffCandidate(rec, {context: 'private-dev'});
  if (errs.length) {
    console.error(errs.join('\n'));
    refused++;
    continue;
  }
  existing.models = existing.models.filter(m => m.id !== rec.id);
  existing.models.push(rec);
}

existing.models.sort((a, b) => (a.id < b.id ? -1 : 1));
writeFileSync(outUrl, JSON.stringify(existing, null, 2) + '\n');
console.log(`${existing.models.length} verified private candidates recorded (${refused} refused)`);
process.exit(refused ? 1 : 0);
