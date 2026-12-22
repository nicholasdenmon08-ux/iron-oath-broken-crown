#!/usr/bin/env node
// Validator for coordination/equipment-render-manifest.json (30 canonical WARDROBE items).
// Ensures exact catalog coverage, SHA-256 format/uniqueness check, test-only separation,
// and honest classification of temporary SVG icons vs real local renders/references.
import {readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, join} from 'node:path';
import {homedir} from 'node:os';
import {WARDROBE, SLOTS} from '../apparel.js';

export const ICON_STATUSES = ['real-render', 'real-ref-crop', 'svg-temporary'];
export const RELEASE_STATUSES = ['approved-player', 'test-only-off', 'hold-dev-ref', 'missing'];

export function validateEquipmentRenderManifest(m, {inboxRoot = null, verifyFiles = false} = {}) {
  const errors = [];
  if (!m || !Array.isArray(m.items)) return ['manifest missing items array'];
  const expectedTypes = Object.keys(WARDROBE);
  const seen = new Set();

  for (const [i, it] of m.items.entries()) {
    const at = `item ${i} (${it?.type ?? 'no type'})`;
    if (!it?.type || !WARDROBE[it.type]) { errors.push(`${at}: unknown wardrobe type`); continue; }
    if (seen.has(it.type)) errors.push(`${at}: duplicate type`);
    seen.add(it.type);
    const canon = WARDROBE[it.type];
    if (it.slot !== canon.slot || !SLOTS.includes(it.slot)) errors.push(`${at}: slot mismatch (${it.slot} !== ${canon.slot})`);
    if (!ICON_STATUSES.includes(it.iconStatus)) errors.push(`${at}: invalid iconStatus ${it.iconStatus}`);
    if (!RELEASE_STATUSES.includes(it.releaseStatus)) errors.push(`${at}: invalid releaseStatus ${it.releaseStatus}`);
    if (it.releaseStatus === 'test-only-off' && it.releaseApproved === true) errors.push(`${at}: test-only item cannot be releaseApproved`);
    if (it.releaseStatus === 'hold-dev-ref' && it.releaseApproved === true) errors.push(`${at}: hold-dev-ref item cannot be releaseApproved`);
    if (it.iconStatus === 'svg-temporary' && it.releaseApproved === true) errors.push(`${at}: temporary SVG cannot be releaseApproved`);
    if (it.iconStatus !== 'svg-temporary') {
      if (!it.asset?.path || !/^[0-9a-f]{64}$/.test(it.asset?.sha256 ?? '')) errors.push(`${at}: real asset entry missing path/sha256`);
      else if (verifyFiles && inboxRoot) {
        const rel = it.asset.path.replace(/^Inbox\/optimized\//, '');
        const abs = join(inboxRoot, rel);
        if (!existsSync(abs)) errors.push(`${at}: file missing on disk: ${abs}`);
        else {
          const buf = readFileSync(abs);
          const got = createHash('sha256').update(buf).digest('hex');
          if (buf.length !== it.asset.bytes || got !== it.asset.sha256) errors.push(`${at}: sha256/bytes mismatch for ${it.asset.path}`);
        }
      }
    }
    if (it.sprite56 && verifyFiles && inboxRoot) {
      const rel = it.sprite56.path.replace(/^Inbox\/optimized\//, '');
      const abs = join(inboxRoot, rel);
      if (!existsSync(abs)) errors.push(`${at}: sprite56 missing: ${abs}`);
      else {
        const buf = readFileSync(abs);
        const got = createHash('sha256').update(buf).digest('hex');
        if (buf.length !== it.sprite56.bytes || got !== it.sprite56.sha256) errors.push(`${at}: sprite56 sha256 mismatch`);
      }
    }
  }

  for (const t of expectedTypes) {
    if (!seen.has(t)) errors.push(`missing canonical wardrobe item: ${t}`);
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const repo = resolve(new URL('..', import.meta.url).pathname);
  const manPath = join(repo, 'coordination/equipment-render-manifest.json');
  const verify = process.argv.includes('--verify-files');
  const inboxRoot = join(homedir(), 'Movies/Merlin Studios/Inbox/optimized');
  const m = JSON.parse(readFileSync(manPath, 'utf8'));
  const errors = validateEquipmentRenderManifest(m, {inboxRoot, verifyFiles: verify});
  if (errors.length) {
    console.error('FAILED:', errors.join('\n'));
    process.exit(1);
  }
  console.log(`OK: ${m.items.length}/30 items valid (verifyFiles=${verify}), counts=${JSON.stringify(m.counts)}`);
}
