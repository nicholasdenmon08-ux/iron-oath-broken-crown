#!/usr/bin/env node
// Cinematic artwork sync: Merlin Studios -> Iron Oath. Separate from the sprite/tile sync (merlin-sync.mjs).
// Merlin stays the single art library; the game only mirrors approved, verified deliveries.
//
//   node scripts/merlin-cinematic-sync.mjs pull   [--from DIR] [--dest DIR] [--dry-run] [--with-originals]
//   node scripts/merlin-cinematic-sync.mjs verify [--dest DIR]
//
// --from  Merlin's cinematic delivery folder (default $MERLIN_CINEMATIC_ROOT or
//         ~/Downloads/Merlin_Studios/iron-oath/cinematic), containing delivery.json written by merlin_cinematic.py.
// --dest  the game's cinematic folder (default $CINEMATIC_ART_ROOT or assets/cinematic).
//
// Every item must pass, in order: an allowed category (portraits, settlements, dialogue backgrounds, landscapes,
// historical illustrations; personal photos, documents, installers and unrelated media are refused); a regular
// file inside the delivery folder (no traversal, no symlinks); its sha256; real PNG/JPEG/WebP magic bytes;
// provenance (author/source, method; generator and prompt for AI art); a licence with commercialUse === true
// recorded explicitly; approval by an authorized reviewer (Nicholas, Rowan or Merlin), individually or through a
// delegated batch record; valid tags; and no conflict with existing stable assignments or earlier decisions.
// Originals are never modified: derivatives are new files made from a private temporary copy.
import {readFileSync, writeFileSync, existsSync, mkdirSync, lstatSync, realpathSync, renameSync, mkdtempSync, rmSync} from 'node:fs';
import {join, sep, isAbsolute} from 'node:path';
import {homedir, tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {CATEGORIES, AUTHORIZED_REVIEWERS, SEASONS, entryId, emptyManifest, validateCinematicManifest, provenanceProblems, licenceProblems, tagProblems, assignedIds} from '../cinematic-assign.js';
import {sha256, sniffImage, imageDimensions, stripJpegMetadata, loadCinematicLibrary} from '../cinematic-art.js';

export const WIDTHS = [320, 768, 1600];
export const DELIVERY_SCHEMA = 'merlin-cinematic-delivery/1';
const SHA = /^[0-9a-f]{64}$/;
const EXCLUDED_CLASSES = ['private_excluded', 'duplicate', 'unrelated', 'filmmaking'];
const MAX_BYTES = 64 * 1024 * 1024;
const MIN_SIDE = 64;

// Resolve the approval of one sha256 from its own record and the delegated batch records.
export function resolveApproval(item, batches) {
  const notes = [];
  let approval = null;
  for (const b of batches) {
    const rejection = (b.rejections ?? []).find(r => r?.sha256 === item.sha256);
    if (!(b.approves ?? []).includes(item.sha256) && !rejection) continue;
    if (!AUTHORIZED_REVIEWERS.includes(b.reviewer)) { notes.push(`batch ${b.id ?? '?'} ignored: ${b.reviewer ?? 'nobody'} is not an authorized reviewer`); continue; }
    if (!/^\d{4}-\d{2}-\d{2}/.test(b.date ?? '') || !b.id) { notes.push(`batch ${b.id ?? '?'} ignored: a batch needs an id and a date`); continue; }
    if (rejection) return {rejected: `rejected by ${b.reviewer} in batch ${b.id}: ${rejection.reason || 'no reason given'}`, notes};
    // a batch may record the scope of a conditional approval (e.g. a concept approved before a requested materials
    // pass) and where the decision is recorded; both travel with the entry so the game can show and audit them
    approval ??= {status: 'approved', by: b.reviewer, date: b.date.slice(0, 10), batch: b.id, ...(typeof b.scope === 'string' ? {scope: b.scope} : {}), ...(typeof b.record === 'string' && b.scope ? {record: b.record} : {})};
  }
  const own = item.approval;
  if (own?.status === 'rejected') return {rejected: `rejected by ${own.by ?? 'a reviewer'}`, notes};
  if (!approval && own?.status === 'approved') {
    if (!AUTHORIZED_REVIEWERS.includes(own.by)) notes.push(`approval by ${own.by ?? 'nobody'} is not from an authorized reviewer (${AUTHORIZED_REVIEWERS.join(', ')})`);
    else if (!/^\d{4}-\d{2}-\d{2}/.test(own.date ?? '')) notes.push('approval has no date');
    else approval = {status: 'approved', by: own.by, date: own.date.slice(0, 10)};
  }
  return {approval, notes};
}

// Read a delivered file safely: relative path, inside root after resolving links, not itself a link, a regular file.
export function readDelivered(root, rel) {
  if (typeof rel !== 'string' || !rel || isAbsolute(rel) || rel.includes('\\') || rel.includes('\0') || rel.split('/').some(p => p === '..' || p === '')) throw Error('file must be a plain relative path inside the delivery folder');
  const path = join(root, rel);
  let st;
  try { st = lstatSync(path); } catch { throw Error('file missing'); }
  if (st.isSymbolicLink()) throw Error('symlinks are refused');
  if (!st.isFile()) throw Error('not a regular file');
  if (st.size > MAX_BYTES) throw Error('file too large');
  if (!realpathSync(path).startsWith(realpathSync(root) + sep)) throw Error('file resolves outside the delivery folder');
  return readFileSync(path);
}

// Free, local derivative generator using macOS `sips` (no installs, no network). Returns null when unavailable.
export function sipsDeriver(sips = '/usr/bin/sips') {
  if (!existsSync(sips)) return null;
  return (buf, {width}) => {
    const dir = mkdtempSync(join(tmpdir(), 'cine-'));
    try {
      const src = join(dir, 'source.' + ({png: 'png', jpeg: 'jpg', webp: 'webp'})[sniffImage(buf)]);
      writeFileSync(src, buf, {mode: 0o600}); // private copy: the original is never opened for writing
      const widths = WIDTHS.filter(w => w < width); if (!widths.length) widths.push(width);
      const derivatives = [];
      for (const w of widths) {
        const out = join(dir, `${w}.jpg`);
        const r = spawnSync(sips, ['-s', 'format', 'jpeg', '-s', 'formatOptions', '80', '--resampleWidth', String(w), src, '--out', out], {timeout: 120000, stdio: 'ignore'});
        if (r.status !== 0 || !existsSync(out)) throw Error('sips could not make a derivative');
        const data = stripJpegMetadata(readFileSync(out)), dims = imageDimensions(data);
        if (!dims) throw Error('derivative unreadable');
        derivatives.push({width: dims.width, height: dims.height, ext: 'jpg', buf: data});
      }
      const bmp = join(dir, 'px.bmp');
      const r = spawnSync(sips, ['-s', 'format', 'bmp', '-z', '1', '1', src, '--out', bmp], {timeout: 60000, stdio: 'ignore'});
      let placeholder = null;
      if (r.status === 0 && existsSync(bmp)) {
        const b = readFileSync(bmp), off = b.readUInt32LE(10);
        if (b.length >= off + 3) placeholder = '#' + [b[off + 2], b[off + 1], b[off]].map(x => x.toString(16).padStart(2, '0')).join('');
      }
      return {derivatives, placeholder};
    } finally { rmSync(dir, {recursive: true, force: true}); }
  };
}

const assignmentSlot = item => {
  const a = item.assign ?? {}, season = item.tags?.season, variant = SEASONS.includes(season) ? season : 'default';
  switch (item.category) {
    case 'portrait': return a.actor ? {kind: 'actors', key: String(a.actor), variant: 'default'} : null;
    case 'settlement': return a.arrival ? {kind: 'arrivals', key: String(a.arrival), variant} : a.place ? {kind: 'places', key: String(a.place), variant} : null;
    case 'dialogue-background': return a.place ? {kind: 'venues', key: `${a.place}:${item.tags?.venue}`, variant} : null;
    case 'landscape': return a.region ? {kind: 'landscapes', key: String(a.region), variant} : null;
    case 'historical': return a.event != null ? {kind: 'events', key: `chronicle:${a.event}`, variant: 'default'} : null;
  }
  return null;
};
const getSlot = (map, key, variant) => { const v = map[key]; return v == null ? null : typeof v === 'string' ? (variant === 'default' ? v : null) : v[variant] ?? null; };
const setSlot = (map, key, variant, id) => {
  const v = map[key];
  if (variant === 'default' && (v == null || typeof v === 'string')) map[key] = id;
  else map[key] = {...(typeof v === 'string' ? {default: v} : v ?? {}), [variant]: id};
};

export function readManifest(dest) {
  const p = join(dest, 'manifest.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : emptyManifest();
}

export function pullCinematic({from, dest, dry = false, withOriginals = false, deriver = sipsDeriver(), today = new Date().toISOString().slice(0, 10)}) {
  const deliveryPath = join(from, 'delivery.json');
  if (!existsSync(deliveryPath)) return {added: [], refused: [], unchanged: 0, note: 'no cinematic delivery from Merlin yet'};
  const delivery = JSON.parse(readFileSync(deliveryPath, 'utf8'));
  if (delivery.schema !== DELIVERY_SCHEMA || !Array.isArray(delivery.items)) return {added: [], refused: [`delivery.json must have schema ${DELIVERY_SCHEMA} and an items array`], unchanged: 0};
  const batches = Array.isArray(delivery.batches) ? delivery.batches : [];
  const man = readManifest(dest), before = validateCinematicManifest(man);
  if (before.length) return {added: [], refused: before.map(e => 'existing manifest invalid: ' + e), unchanged: 0};
  for (const k of ['actors', 'places', 'venues', 'landscapes', 'events', 'arrivals']) man.assignments[k] ??= {};
  const added = [], refused = [], notes = [], writes = [];
  let unchanged = 0;
  for (const item of delivery.items) {
    const label = `${item?.category ?? '?'} ${String(item?.sha256 ?? '?').slice(0, 12)}`, refuse = why => refused.push(`${label}: ${why}`);
    if (!CATEGORIES.includes(item?.category)) { refuse(`category must be one of ${CATEGORIES.join(', ')}; personal photos, documents, installers and unrelated media are not cinematic art`); continue; }
    if (EXCLUDED_CLASSES.includes(item.libraryClass)) { refuse(`Merlin classified this as ${item.libraryClass}; it is excluded from game art`); continue; }
    if (!SHA.test(item.sha256 ?? '')) { refuse('needs a sha256'); continue; }
    const id = entryId(item.category, item.sha256), prior = man.entries.find(e => e.sha256 === item.sha256);
    if (prior && prior.approval?.status !== 'approved') { refuse(`earlier decision preserved: ${prior.approval?.status} by ${prior.approval?.by}`); continue; }
    if (prior && prior.category !== item.category) { refuse(`already in the game as ${prior.category} art`); continue; }
    let buf;
    try { buf = readDelivered(from, item.file); } catch (e) { refuse(e.message); continue; }
    if (sha256(buf) !== item.sha256) { refuse('file does not match its sha256'); continue; }
    const dims = imageDimensions(buf);
    if (!dims) { refuse('not a PNG, JPEG or WebP image (checked by content, not extension)'); continue; }
    if (dims.width < MIN_SIDE || dims.height < MIN_SIDE || dims.width > 16384 || dims.height > 16384) { refuse('image dimensions out of range'); continue; }
    const problems = [...provenanceProblems(item.provenance), ...licenceProblems(item.licence), ...tagProblems(item.category, item.tags ?? {})];
    if (item.subject != null && (typeof item.subject !== 'object' || Object.keys(item.subject).some(k => !['minor', 'concealed', 'named'].includes(k)))) problems.push('subject may only record minor, concealed and named');
    if (problems.length) { refuse(problems.join('; ')); continue; }
    const {approval, rejected, notes: n} = resolveApproval(item, batches); notes.push(...n.map(x => `${label}: ${x}`));
    if (rejected) { refuse(rejected); continue; }
    if (!approval) { refuse('not approved by an authorized reviewer (Nicholas, Rowan or Merlin; individually or in a delegated batch)'); continue; }
    const slot = assignmentSlot(item);
    if (slot) {
      if ((man.withdrawn ?? []).some(w => w.kind === slot.kind && w.key === slot.key && w.id === id)) { refuse(`${slot.kind} ${slot.key}: ${id} was withdrawn by a reviewer; a delivery never restores it`); continue; }
      const map = man.assignments[slot.kind], current = getSlot(map, slot.key, slot.variant);
      if (current && current !== id) { refuse(`${slot.kind} ${slot.key} already has ${current}; stable assignments are never moved by a delivery`); continue; }
      if (slot.kind === 'actors') {
        if (item.tags?.pool) { refuse('a crowd-pool portrait cannot be assigned to a named character'); continue; }
        const other = Object.entries(map).find(([actor, v]) => actor !== slot.key && assignedIds(v).includes(id));
        if (other) { refuse(`portrait already belongs to ${other[0]}; named characters never share a portrait`); continue; }
      }
    }
    if (prior) {
      if (slot && !getSlot(man.assignments[slot.kind], slot.key, slot.variant)) { setSlot(man.assignments[slot.kind], slot.key, slot.variant, id); added.push(id + ' (assignment)'); } else unchanged++;
      continue;
    }
    if (!deriver) { refuse('no derivative generator available (macOS sips not found)'); continue; }
    let made;
    try { made = deriver(buf, dims); } catch (e) { refuse('derivatives failed: ' + e.message); continue; }
    const derivatives = made.derivatives.map(d => ({file: `derived/${item.sha256}-${d.width}.${d.ext}`, width: d.width, height: d.height, sha256: sha256(d.buf), bytes: d.buf.length}));
    made.derivatives.forEach((d, i) => writes.push([derivatives[i].file, d.buf]));
    const ext = {png: 'png', jpeg: 'jpg', webp: 'webp'}[dims.format];
    if (withOriginals) writes.push([`originals/${item.sha256}.${ext}`, buf]);
    const entry = {id, category: item.category, title: typeof item.title === 'string' ? item.title.slice(0, 200) : undefined, sha256: item.sha256, format: dims.format,
      dimensions: {width: dims.width, height: dims.height}, tags: item.tags ?? {}, ...(item.subject ? {subject: item.subject} : {}),
      provenance: {...item.provenance, deliveredBy: 'Merlin Studios', ...(item.merlinAssetId ? {merlinAssetId: item.merlinAssetId} : {})},
      licence: {name: item.licence.name, commercialUse: true}, approval, derivatives, ...(withOriginals ? {original: {file: `originals/${item.sha256}.${ext}`}} : {}),
      placeholder: made.placeholder ?? undefined, syncedAt: today};
    man.entries.push(JSON.parse(JSON.stringify(entry)));
    if (slot) setSlot(man.assignments[slot.kind], slot.key, slot.variant, id);
    added.push(id);
  }
  const after = validateCinematicManifest(man);
  if (after.length) return {added: [], refused: [...refused, ...after.map(e => 'resulting manifest invalid: ' + e)], unchanged, notes};
  if (!dry && added.length) {
    for (const [file, data] of writes) { mkdirSync(join(dest, file.split('/')[0]), {recursive: true}); if (!existsSync(join(dest, file))) writeFileSync(join(dest, file), data); }
    mkdirSync(dest, {recursive: true});
    const tmp = join(dest, `.manifest.${process.pid}.tmp`);
    writeFileSync(tmp, JSON.stringify(man, null, 1) + '\n'); renameSync(tmp, join(dest, 'manifest.json'));
  }
  return {added, refused, unchanged, notes, dry};
}

export function verifyCinematic(dest) {
  const r = loadCinematicLibrary({root: dest});
  return {entries: r.manifest.entries.length, problems: r.problems};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
  const repo = new URL('..', import.meta.url).pathname;
  const from = arg('from') ?? process.env.MERLIN_CINEMATIC_ROOT ?? join(homedir(), 'Downloads/Merlin_Studios/iron-oath/cinematic');
  const dest = arg('dest') ?? process.env.CINEMATIC_ART_ROOT ?? join(repo, 'assets/cinematic');
  const cmd = process.argv[2];
  let out;
  if (cmd === 'pull') out = {from, dest, ...pullCinematic({from, dest, dry: process.argv.includes('--dry-run'), withOriginals: process.argv.includes('--with-originals')})};
  else if (cmd === 'verify') out = {dest, ...verifyCinematic(dest)};
  else { console.error('usage: merlin-cinematic-sync.mjs pull|verify [--from DIR] [--dest DIR] [--dry-run] [--with-originals]'); process.exit(2); }
  console.log(JSON.stringify(out, null, 1));
  if (out.refused?.length || out.problems?.length) process.exitCode = 1;
}
