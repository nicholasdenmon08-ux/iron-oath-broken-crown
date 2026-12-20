#!/usr/bin/env node
// Two-way bridge between Iron Oath and Merlin Studios' game-art workspace (merlin_game.py in the Merlin bridge).
//   push: coordination/merlin-requests.json  -> <MERLIN_GAME_ROOT>/requests.json   (Merlin's production queue)
//   pull: <MERLIN_GAME_ROOT>/game-manifest.json + game/  -> assets/manifest.json + assets/art/   (approved art only)
// Pulled files are verified against their approved sha256; anything unapproved, unverifiable or without
// commercial-use rights is refused. Existing manifest entries and approval decisions are preserved.
//
//   node scripts/merlin-sync.mjs [push|pull|both] [--root DIR] [--dry-run]
import {readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {validateManifest, sha256} from '../asset-manifest.js';

const repo = new URL('..', import.meta.url).pathname, arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const mode = ['push', 'pull', 'both'].includes(process.argv[2]) ? process.argv[2] : 'both', dry = process.argv.includes('--dry-run');
const root = arg('root') ?? process.env.MERLIN_GAME_ROOT ?? join(homedir(), 'Downloads/Merlin_Studios/iron-oath');
const report = {root, mode, dry};

export function pull(root, repo, {dry = false} = {}) {
  const src = join(root, 'game-manifest.json'); if (!existsSync(src)) return {pulled: 0, refused: [], note: 'no approved Merlin deliveries yet'};
  const m = JSON.parse(readFileSync(src, 'utf8')), errors = validateManifest(m);
  if (errors.length) return {pulled: 0, refused: errors};
  const manPath = join(repo, 'assets/manifest.json'), man = JSON.parse(readFileSync(manPath, 'utf8')), refused = [], pulled = [];
  for (const e of m.entries) {
    if (e.approval?.status !== 'approved' || !['Nicholas', 'Rowan', 'Merlin'].includes(e.approval?.by)) { refused.push(e.id + ': not approved by an authorized reviewer'); continue; }
    if (e.licence?.commercialUse !== true) { refused.push(e.id + ': no commercial-use rights'); continue; }
    const file = join(root, 'game', e.file); if (!existsSync(file)) { refused.push(e.id + ': file missing'); continue; }
    if (sha256(readFileSync(file)) !== e.sha256) { refused.push(e.id + ': file does not match its approved sha256'); continue; }
    const prior = man.entries.find(x => x.id === e.id);
    if (prior?.sha256 === e.sha256) continue; // already in the game
    if (!dry) { mkdirSync(join(repo, 'assets/art'), {recursive: true}); copyFileSync(file, join(repo, 'assets/art', e.file)); }
    man.entries = man.entries.filter(x => x.id !== e.id).concat({...e, provenance: {...e.provenance, deliveredBy: 'Merlin Studios'}});
    pulled.push(e.id);
  }
  const after = validateManifest(man);
  if (after.length) return {pulled: 0, refused: [...refused, ...after]};
  if (!dry && pulled.length) writeFileSync(manPath, JSON.stringify(man, null, 1) + '\n');
  return {pulled: pulled.length, ids: pulled, refused};
}

export function push(root, repo, {dry = false} = {}) {
  const q = JSON.parse(readFileSync(join(repo, 'coordination/merlin-requests.json'), 'utf8'));
  if (!dry) { mkdirSync(root, {recursive: true}); writeFileSync(join(root, 'requests.json'), JSON.stringify({...q, pushedAt: new Date().toISOString()}, null, 1) + '\n'); }
  return {requests: q.requests.length, byPriority: Object.fromEntries(['P0', 'P1', 'P2', 'P3'].map(p => [p, q.requests.filter(r => r.priority === p).length]))};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (mode !== 'pull') report.push = push(root, repo, {dry});
  if (mode !== 'push') report.pull = pull(root, repo, {dry});
  console.log(JSON.stringify(report, null, 1));
  if (report.pull?.refused?.length) process.exitCode = 1;
}
