#!/usr/bin/env node
// Builds a Merlin cinematic delivery (merlin-cinematic-delivery/1) of a few chosen images from the director-approved
// imported collection, for the existing verified import:  node scripts/merlin-cinematic-sync.mjs pull --from DIR
//
//   node scripts/collection-delivery.mjs DIR [--catalogue runpod-review.json] [--originals DIR] SHA:place[:venue] ...
//
// SHA is a full sha256 or a unique prefix. A settlement image is assigned to the place; a dialogue background to
// "<place>:<venue>" (the venue defaults to the image's own venue tag). Only images listed in
// coordination/imported-collection-approval.json are accepted, flagged images (e.g. generated lettering) are refused,
// and only the chosen originals are copied; the import makes the derivatives. Claude approves nothing: the batch
// record names the director's decision and points at the approval file.
import {readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {homedir} from 'node:os';

const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const catPath = opt('catalogue') ?? join(homedir(), 'Downloads/Merlin_Studios/iron-oath/cinematic/runpod-review.json');
const originals = resolve(opt('originals') ?? join(homedir(), 'Movies', 'Merlin Studios'));
const [out, ...picks] = args;
if (!out || !picks.length) throw Error('usage: collection-delivery.mjs DIR SHA:place[:venue] ...');
const catalogue = JSON.parse(readFileSync(catPath, 'utf8'));
const approval = JSON.parse(readFileSync(new URL('../coordination/imported-collection-approval.json', import.meta.url), 'utf8')), approved = new Set(approval.sha256);
mkdirSync(join(out, 'files'), {recursive: true});
const items = [], batch = {id: 'imported-collection-2026-12-20', reviewer: 'Nicholas', date: approval.date, record: 'coordination/imported-collection-approval.json', approves: []};
for (const pick of picks) {
  const [prefix, place, venue] = pick.split(':');
  const hits = catalogue.items.filter(x => x.sha256.startsWith(prefix));
  if (hits.length !== 1) throw Error(`${prefix}: ${hits.length} catalogue matches`);
  const c = hits[0];
  if (!approved.has(c.sha256)) throw Error(`${prefix}: not in the approved imported collection`);
  if ((c.flags ?? []).length) throw Error(`${prefix}: flagged (${c.flags.join(', ')})`);
  if (!['settlement', 'dialogue-background'].includes(c.proposedCategory)) throw Error(`${prefix}: ${c.proposedCategory} is not a backdrop`);
  const tags = {...c.proposedTags, ...(venue ? {venue} : {})}, file = 'files/' + c.sha256 + extname(c.path).toLowerCase();
  copyFileSync(join(originals, c.path), join(out, file)); batch.approves.push(c.sha256);
  items.push({category: c.proposedCategory, sha256: c.sha256, file, title: (c.facts?.prompt ?? c.path).slice(0, 120), tags, assign: {place},
    provenance: {method: 'ai-generated', source: `Merlin Studios RunPod collection (${c.path}), catalogued in runpod-review.json; approval: coordination/imported-collection-approval.json`, generator: (c.facts?.checkpoints ?? ['flux1-schnell-fp8.safetensors'])[0], prompt: c.facts?.prompt ?? ''},
    licence: {name: c.licence, commercialUse: true, record: c.rightsRecord}});
}
writeFileSync(join(out, 'delivery.json'), JSON.stringify({schema: 'merlin-cinematic-delivery/1', items, batches: [batch]}, null, 1));
console.log(JSON.stringify({delivery: out, items: items.map(i => `${i.category} ${i.sha256.slice(0, 12)} -> ${i.assign.place}${i.category === 'dialogue-background' ? ':' + i.tags.venue : ''}`)}, null, 1));
