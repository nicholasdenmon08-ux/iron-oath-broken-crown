#!/usr/bin/env node
// Asset compatibility and layered 2D paper-doll manifest validator.
// Read-only audit across repo assets/manifest.json, optional Merlin game-manifest.json,
// and optional layered character/equipment manifests (e.g., knight-sprites.json).
// Never modifies assets, downloads files, or promotes unapproved / test-only assets.
//
// Usage:
//   node scripts/validate-asset-compatibility.mjs [--manifest PATH] [--merlin PATH] [--layer PATH] [--json]
import {readFileSync, existsSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {validateManifest, sha256} from '../asset-manifest.js';
import {SLOTS, WARDROBE} from '../apparel.js';

export const CANONICAL_KINGDOMS = ['Ashford', 'Yamamah', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'];
export const AUTHORIZED_REVIEWERS = ['Nicholas', 'Rowan', 'Merlin'];
export const LAYER_MODES = ['independent', 'fused', 'overlay'];
export const VALID_FRAME_FORMAT = /^(png|webp)$/;

// Collect every valid part/material pair defined by the authoritative apparel catalogue.
export function wardrobeCatalogIndex() {
  const bySlot = Object.fromEntries(SLOTS.map(s => [s, []]));
  const partMats = new Set();
  for (const [type, item] of Object.entries(WARDROBE)) {
    bySlot[item.slot]?.push({type, name: item.name, part: item.look.part, mat: item.look.mat, heraldic: !!item.heraldic, hands: item.hands ?? null});
    partMats.add(`${item.slot}:${item.look.part}:${item.look.mat}`);
  }
  return {slots: SLOTS, totalItems: Object.keys(WARDROBE).length, bySlot, partMats};
}

// Validate a layered 2D paper-doll manifest entry or kit.
// Core rule: fused sheets (e.g., body.png containing head+torso+arms+legs) CANNOT masquerade
// as interchangeable per-slot equipment layers.
export function validateLayerEntry(entry, {index = 0} = {}) {
  const errors = [];
  const warnings = [];
  const at = `layer ${index} (${entry?.id ?? 'no id'})`;
  if (!entry || typeof entry !== 'object') return {errors: [`${at}: must be an object`], warnings};
  if (!entry.id || typeof entry.id !== 'string') errors.push(`${at}: missing id`);
  if (!LAYER_MODES.includes(entry.layerMode)) errors.push(`${at}: layerMode must be one of ${LAYER_MODES.join(', ')}`);
  if (entry.format && !VALID_FRAME_FORMAT.test(entry.format)) errors.push(`${at}: format must be png or webp`);
  if (entry.transparent !== true) errors.push(`${at}: layered 2D asset must declare transparent: true`);
  if (!Array.isArray(entry.frame) || entry.frame.length !== 2 || !(entry.frame[0] > 0 && entry.frame[1] > 0)) {
    errors.push(`${at}: frame must be [width, height] with positive numbers`);
  }
  if (!Array.isArray(entry.anchor) || entry.anchor.length !== 2) {
    errors.push(`${at}: anchor must be [x, y]`);
  } else if (Array.isArray(entry.frame) && entry.frame.length === 2) {
    const [ax, ay] = entry.anchor, [fw, fh] = entry.frame;
    if (ax < 0 || ax > fw || ay < 0 || ay > fh) errors.push(`${at}: anchor [${ax}, ${ay}] is outside frame [${fw}, ${fh}]`);
  }
  const covers = Array.isArray(entry.coversSlots) ? entry.coversSlots : [];
  const claims = Array.isArray(entry.interchangeableSlots) ? entry.interchangeableSlots : [];
  for (const s of [...covers, ...claims]) {
    if (!SLOTS.includes(s)) errors.push(`${at}: unknown slot '${s}'`);
  }
  // Crucial anti-fiction guard: fused assets may NOT claim interchangeable equipment slots.
  if (entry.layerMode === 'fused' && claims.length > 0) {
    errors.push(`${at}: fused asset cannot masquerade as interchangeable slots (${claims.join(', ')})`);
  }
  if (entry.layerMode === 'fused' && covers.length < 2) {
    warnings.push(`${at}: fused asset covers fewer than 2 slots; verify whether it is actually independent`);
  }
  if (entry.layerMode === 'independent' && claims.length !== 1) {
    errors.push(`${at}: independent equipment layer must claim exactly one slot`);
  }
  if (entry.layerMode === 'independent' && claims.length === 1 && entry.part && entry.mat) {
    const idx = wardrobeCatalogIndex();
    const key = `${claims[0]}:${entry.part}:${entry.mat}`;
    if (!idx.partMats.has(key)) warnings.push(`${at}: part/material '${key}' not found in apparel.js WARDROBE`);
  }
  // Approval separation: test-only approvals never qualify as player-facing release approvals.
  const isTestOnly = entry.approval?.notRelease === true || /testing only/i.test(String(entry.approval?.decision ?? ''));
  if (isTestOnly && entry.playerFacing === true) {
    errors.push(`${at}: test-only approval cannot be marked playerFacing: true`);
  }
  if (entry.approval?.status === 'approved' && !AUTHORIZED_REVIEWERS.includes(entry.approval?.by)) {
    errors.push(`${at}: approval.by must be one of ${AUTHORIZED_REVIEWERS.join(', ')}`);
  }
  return {errors, warnings, isTestOnly};
}

// Inspect a baked knight-sprites.json (lane #46 format) honestly without modifying it.
export function inspectKnightSpritesKit(kit, {dir = null, readFile = null} = {}) {
  const issues = [];
  const fileChecks = [];
  const files = kit?.files ?? {};
  for (const [name, meta] of Object.entries(files)) {
    let ok = null;
    if (dir && readFile) {
      const p = join(dir, name);
      if (!existsSync(p)) { ok = false; issues.push(`missing file: ${name}`); }
      else {
        const buf = readFile(p);
        const h = sha256(buf);
        ok = buf.length === meta.bytes && h === meta.sha256;
        if (!ok) issues.push(`checksum/size mismatch: ${name}`);
      }
    }
    fileChecks.push({name, bytes: meta.bytes, sha256: meta.sha256, verified: ok});
  }
  // Honest fusion classification: body.png fuses head+torso+shoulders+arms+hands+legs+feet.
  const bodyEntry = {
    id: 'figure:knight-sprites46:body',
    layerMode: 'fused',
    format: 'png',
    transparent: true,
    frame: kit?.spec?.frame ?? [0, 0],
    anchor: [Math.round((kit?.spec?.frame?.[0] ?? 0) / 2), kit?.spec?.footY ?? 0],
    coversSlots: ['head', 'torso', 'shoulders', 'arms', 'hands', 'legs', 'feet'],
    interchangeableSlots: [],
    approval: {status: 'pending', decision: 'appearance approved; props test-only'},
    playerFacing: false,
  };
  const bodyCheck = validateLayerEntry(bodyEntry);
  return {
    schema: 'iron-oath-layer-audit/1',
    frame: kit?.spec?.frame ?? null,
    footY: kit?.spec?.footY ?? null,
    rows: kit?.spec?.rows ?? [],
    fileChecks,
    layerBreakdown: {
      fused: ['head', 'torso', 'shoulders', 'arms', 'hands', 'legs', 'feet'],
      independentOverlays: ['body-mask (heraldic tabard)', 'sword (main toggle)', 'shield + shield-mask (off toggle + heraldry)'],
      missingIndependentSlots: ['head', 'torso', 'shoulders', 'arms', 'hands', 'legs', 'feet', 'cloak', 'accessory', 'mount'],
      interchangeableBodyEquipment: false,
    },
    validation: bodyCheck,
    issues,
  };
}

// Produce a full compatibility summary for a repo or Merlin manifest.
export function auditManifest(manifest, {label = 'manifest', rootDir = null, readFile = null} = {}) {
  const schemaErrors = validateManifest(manifest);
  const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
  const byCategory = {};
  const byStatus = {};
  const byKingdom = Object.fromEntries(CANONICAL_KINGDOMS.map(k => [k, {total: 0, approved: 0, withFile: 0}]));
  const hashProblems = [];
  const releaseEligible = [];
  const testOnly = [];
  for (const e of entries) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
    const st = e.approval?.status ?? 'missing';
    byStatus[st] = (byStatus[st] ?? 0) + 1;
    if (e.kingdom && byKingdom[e.kingdom]) {
      byKingdom[e.kingdom].total++;
      if (st === 'approved') byKingdom[e.kingdom].approved++;
      if (e.file) byKingdom[e.kingdom].withFile++;
    }
    const isTestOnly = e.approval?.notRelease === true || /testing only/i.test(String(e.approval?.decision ?? ''));
    if (isTestOnly) testOnly.push(e.id);
    if (st === 'approved' && e.file && e.licence?.commercialUse === true && AUTHORIZED_REVIEWERS.includes(e.approval?.by) && !isTestOnly) {
      releaseEligible.push(e.id);
    }
    if (rootDir && readFile && e.file) {
      const p = join(rootDir, e.file);
      if (!existsSync(p)) hashProblems.push(`${e.id}: missing ${e.file}`);
      else if (sha256(readFile(p)) !== e.sha256) hashProblems.push(`${e.id}: sha256 mismatch for ${e.file}`);
    }
  }
  return {
    label,
    totalEntries: entries.length,
    schemaValid: schemaErrors.length === 0,
    schemaErrors,
    hashProblems,
    byCategory,
    byStatus,
    byKingdom,
    withFile: entries.filter(e => !!e.file).length,
    releaseEligibleCount: releaseEligible.length,
    testOnlyCount: testOnly.length,
    characterOrWardrobeLayers: entries.filter(e => /figure|character|wardrobe|paperdoll|equipment/i.test(`${e.category} ${e.id}`)).map(e => ({id: e.id, status: e.approval?.status ?? 'missing', hasFile: !!e.file})),
  };
}

function parseArg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const repoRoot = resolve(new URL('..', import.meta.url).pathname);
  const manifestPath = resolve(parseArg('manifest') ?? join(repoRoot, 'assets/manifest.json'));
  const merlinPath = parseArg('merlin');
  const layerPath = parseArg('layer');
  const asJson = process.argv.includes('--json');

  const out = {
    generatedAt: new Date().toISOString(),
    wardrobeCatalog: (() => {
      const idx = wardrobeCatalogIndex();
      return {slots: idx.slots.length, totalItems: idx.totalItems, slotNames: idx.slots};
    })(),
    repoManifest: auditManifest(JSON.parse(readFileSync(manifestPath, 'utf8')), {label: manifestPath}),
  };
  let exitCode = out.repoManifest.schemaValid ? 0 : 1;

  if (merlinPath && existsSync(merlinPath)) {
    const merlinDir = resolve(merlinPath, '..', 'game');
    out.merlinManifest = auditManifest(JSON.parse(readFileSync(merlinPath, 'utf8')), {
      label: merlinPath,
      rootDir: existsSync(merlinDir) ? merlinDir : null,
      readFile: p => readFileSync(p),
    });
    if (!out.merlinManifest.schemaValid || out.merlinManifest.hashProblems.length) exitCode = 1;
  }
  if (layerPath && existsSync(layerPath)) {
    const layerDir = resolve(layerPath, '..');
    out.knightLayerAudit = inspectKnightSpritesKit(JSON.parse(readFileSync(layerPath, 'utf8')), {
      dir: layerDir,
      readFile: p => readFileSync(p),
    });
    if (out.knightLayerAudit.issues.length || out.knightLayerAudit.validation.errors.length) exitCode = 1;
  }

  if (asJson) {
    console.log(JSON.stringify(out, null, 2));
  } else {
    console.log(`Repo manifest: ${out.repoManifest.totalEntries} entries, schemaValid=${out.repoManifest.schemaValid}, withFile=${out.repoManifest.withFile}, releaseEligible=${out.repoManifest.releaseEligibleCount}`);
    if (out.merlinManifest) {
      console.log(`Merlin manifest: ${out.merlinManifest.totalEntries} entries, schemaValid=${out.merlinManifest.schemaValid}, hashProblems=${out.merlinManifest.hashProblems.length}, releaseEligible=${out.merlinManifest.releaseEligibleCount}, categories=${JSON.stringify(out.merlinManifest.byCategory)}`);
    }
    if (out.knightLayerAudit) {
      console.log(`Knight layer kit: files=${out.knightLayerAudit.fileChecks.length}, verified=${out.knightLayerAudit.fileChecks.filter(f => f.verified).length}, interchangeableBodyEquipment=${out.knightLayerAudit.layerBreakdown.interchangeableBodyEquipment}, issues=${out.knightLayerAudit.issues.length}`);
    }
    console.log(`Wardrobe catalog: ${out.wardrobeCatalog.totalItems} items across ${out.wardrobeCatalog.slots} slots`);
  }
  process.exitCode = exitCode;
}
