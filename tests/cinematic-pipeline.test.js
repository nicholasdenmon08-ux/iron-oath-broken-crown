// Cinematic artwork pipeline: delivery checks, delegated batch approval, stable assignments, privacy and serving.
// All images are generated fixtures; no Merlin artwork is used or committed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, statSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {validateCinematicManifest, indexCinematic, portraitFor, crowdPortrait, settlementIllustration, dialogueBackground, landscape, historicalIllustration, stablePick, entryId, emptyManifest} from '../cinematic-assign.js';
import {sha256, sniffImage, imageDimensions, stripJpegMetadata, defaultCanSee, createCinematicLibrary} from '../cinematic-art.js';
import {pullCinematic, resolveApproval, sipsDeriver, DELIVERY_SCHEMA} from '../scripts/merlin-cinematic-sync.mjs';

const crcTable = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let x = 0xffffffff; for (const y of b) x = crcTable[(x ^ y) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
// Solid-colour RGB PNG fixture; different colours give different checksums.
function png(w, h, [r, g, b]) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
let colour = 0;
const nextPng = (w = 96, h = 64) => { colour++; return png(w, h, [colour % 256, (colour * 7) % 256, (colour * 13) % 256]); };
// Test deriver: no external tool, deterministic, distinct output per input.
const fakeDeriver = buf => ({derivatives: [{width: 64, height: 64, ext: 'png', buf: png(64, 64, [buf[40], buf[41], buf[42] ^ 0x55])}], placeholder: '#112233'});

const goodProvenance = {method: 'ai-generated', author: 'Rowan', generator: 'ChatGPT image generation', prompt: 'a winter market in Ashford, oil painting'};
const goodLicence = {name: 'OpenAI terms (output owned by user)', commercialUse: true};
function delivery({items, batches = []}) {
  const from = mkdtempSync(join(tmpdir(), 'cine-from-')), dest = mkdtempSync(join(tmpdir(), 'cine-dest-'));
  mkdirSync(join(from, 'files'));
  const out = items.map((it, i) => {
    const buf = it.buf ?? nextPng(), file = it.file ?? `files/${i}.png`;
    if (!it.skipWrite) writeFileSync(join(from, file.startsWith('files/') ? file : 'files/x'), buf);
    return {sha256: sha256(buf), file, category: 'settlement', tags: {kingdom: 'Ashford'}, provenance: goodProvenance, licence: goodLicence, approval: {status: 'approved', by: 'Rowan', date: '2026-12-19'}, ...it, buf: undefined, skipWrite: undefined};
  });
  writeFileSync(join(from, 'delivery.json'), JSON.stringify({schema: DELIVERY_SCHEMA, items: out, batches}));
  return {from, dest, items: out};
}
const pull = (d, o = {}) => pullCinematic({from: d.from, dest: d.dest, deriver: fakeDeriver, ...o});
const manifestOf = d => JSON.parse(readFileSync(join(d.dest, 'manifest.json'), 'utf8'));

test('committed cinematic manifest holds only art approved by a delegated reviewer, with rights and verified files', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateCinematicManifest(m), []);
  for (const e of m.entries) {
    assert.equal(e.approval?.status, 'approved', `${e.id} is not approved`);
    assert.ok(['Rowan', 'Merlin', 'Nicholas'].includes(e.approval.by), `${e.id} approved by ${e.approval.by}, not a delegated reviewer`);
    assert.equal(e.licence?.commercialUse, true, `${e.id} has no recorded commercial-use right`);
    assert.ok(e.provenance?.method && (e.provenance.method !== 'ai-generated' || (e.provenance.generator && e.provenance.prompt)), `${e.id} provenance incomplete`);
    for (const d of e.derivatives ?? []) {
      const bytes = readFileSync(new URL('../assets/cinematic/' + d.file, import.meta.url));
      assert.equal(sha256(bytes), d.sha256, `${d.file} does not match its checksum`);
    }
  }
});

test('sync refuses checksum mismatches, missing provenance, missing commercial rights and unauthorized reviewers', () => {
  const d = delivery({items: [
    {sha256: 'f'.repeat(64)},
    {provenance: {method: 'ai-generated', author: 'Rowan'}},
    {provenance: {method: 'human'}},
    {licence: {name: 'unknown', commercialUse: 'yes'}},
    {licence: {name: 'all rights reserved'}},
    {approval: {status: 'approved', by: 'Claude', date: '2026-12-19'}},
    {approval: {status: 'approved', by: 'Rowan'}},
    {approval: {status: 'pending', by: 'Rowan', date: '2026-12-19'}}
  ]});
  const r = pull(d);
  assert.deepEqual(r.added, []);
  const expect = [/sha256/, /generator and prompt/, /author or source/, /commercialUse must be exactly true/, /commercialUse must be exactly true/, /not approved by an authorized reviewer/, /not approved/, /not approved/];
  expect.forEach((re, i) => assert.match(r.refused[i], re, `item ${i}: ${r.refused[i]}`));
  assert.ok(r.notes.some(n => /Claude is not an authorized reviewer|not from an authorized reviewer/.test(n)));
  assert.equal(existsSync(join(d.dest, 'manifest.json')), false, 'nothing written when everything is refused');
});

test('sync refuses non-cinematic categories, excluded library classes, traversal, symlinks and fake images', () => {
  const outside = mkdtempSync(join(tmpdir(), 'outside-')), secret = nextPng(); writeFileSync(join(outside, 'secret.png'), secret);
  const d = delivery({items: [
    {category: 'personal-photo'},
    {category: undefined},
    {libraryClass: 'private_excluded'},
    {buf: secret, file: '../' + outside.split('/').pop() + '/secret.png', skipWrite: true},
    {buf: secret, file: outside + '/secret.png', skipWrite: true},
    {buf: secret, file: 'files/link.png', skipWrite: true},
    {buf: Buffer.from('GIF89a this is not one of our formats, padded to length'), file: 'files/fake.png'},
    {buf: Buffer.from('#!/bin/sh\necho installer pretending to be an image file....'), file: 'files/setup.png'},
    {buf: png(32, 32, [1, 2, 3]), file: 'files/tiny.png'}
  ]});
  symlinkSync(join(outside, 'secret.png'), join(d.from, 'files/link.png'));
  const r = pull(d);
  assert.deepEqual(r.added, []);
  const expect = [/category must be one of/, /category must be one of/, /private_excluded/, /plain relative path/, /plain relative path/, /symlinks are refused/, /not a PNG, JPEG or WebP/, /not a PNG, JPEG or WebP/, /dimensions out of range/];
  expect.forEach((re, i) => assert.match(r.refused[i], re, `item ${i}: ${r.refused[i]}`));
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ' + '\0'.repeat(20), 'latin1')), 'webp');
  assert.equal(sniffImage(Buffer.from('ffd8ffe000104a464946000101000001', 'hex')), 'jpeg');
});

test('delegated batch approval by Rowan or Merlin approves many files; per-item rejections and unauthorized batches are honoured', () => {
  const bufs = [nextPng(), nextPng(), nextPng(), nextPng()], shas = bufs.map(sha256);
  const items = bufs.map((buf, i) => ({buf, approval: undefined, tags: {kingdom: 'Valewood', terrain: 'forest'}, title: 'Valewood ' + i}));
  const d = delivery({items, batches: [
    {id: 'batch-2026-12-19-a', reviewer: 'Rowan', date: '2026-12-19', status: 'approved', approves: shas.slice(0, 3), rejections: [{sha256: shas[1], reason: 'lighting inconsistent'}]},
    {id: 'batch-x', reviewer: 'Claude', date: '2026-12-19', approves: [shas[3]]}
  ]});
  const r = pull(d);
  assert.deepEqual(r.added, [entryId('settlement', shas[0]), entryId('settlement', shas[2])]);
  assert.match(r.refused.find(x => x.includes(shas[1].slice(0, 12))), /rejected by Rowan in batch batch-2026-12-19-a: lighting inconsistent/);
  assert.match(r.refused.find(x => x.includes(shas[3].slice(0, 12))), /not approved by an authorized reviewer/);
  assert.ok(r.notes.some(n => /batch-x ignored: Claude is not an authorized reviewer/.test(n)));
  const m = manifestOf(d);
  assert.deepEqual(m.entries.map(e => e.approval), [0, 2].map(() => ({status: 'approved', by: 'Rowan', date: '2026-12-19', batch: 'batch-2026-12-19-a'})));
  assert.ok(m.entries.every(e => e.approval.by !== 'Nicholas'), 'Nicholas is not a required approval gate');
  assert.equal(resolveApproval({sha256: shas[0]}, [{id: 'b', reviewer: 'Merlin', date: '2026-12-19', approves: [shas[0]]}]).approval.by, 'Merlin');
  assert.equal(resolveApproval({sha256: shas[0]}, [{reviewer: 'Rowan', approves: [shas[0]]}]).approval, null, 'a batch without id/date approves nothing');
});

test('stable assignments: named characters never share a portrait, assignments never move, earlier decisions are preserved', () => {
  const p1 = nextPng(), p2 = nextPng(), s1 = nextPng(), s2 = nextPng();
  const d = delivery({items: [
    {buf: p1, category: 'portrait', tags: {kingdom: 'Ashford'}, assign: {actor: 'delmont'}, subject: {named: true}},
    {buf: p2, category: 'portrait', tags: {kingdom: 'Ashford'}, assign: {actor: 'lyanne'}, subject: {named: true}},
    {buf: s1, category: 'settlement', tags: {kingdom: 'Ashford', season: 'winter'}, assign: {place: 'place-ashford-1'}}
  ]});
  const first = pull(d); assert.equal(first.added.length, 3); assert.deepEqual(first.refused, []);
  const m = manifestOf(d);
  assert.deepEqual(m.assignments.actors, {delmont: entryId('portrait', sha256(p1)), lyanne: entryId('portrait', sha256(p2))});
  assert.deepEqual(m.assignments.places, {'place-ashford-1': {winter: entryId('settlement', sha256(s1))}});
  // A second delivery tries to reuse p1 for another character, replace delmont's portrait, and re-approve rejected art.
  const rejected = nextPng(), m2 = manifestOf(d);
  m2.entries.push({id: entryId('landscape', sha256(rejected)), category: 'landscape', sha256: sha256(rejected), format: 'png', dimensions: {width: 96, height: 64}, tags: {}, provenance: {method: 'human', author: 'Studio'}, licence: {name: 'x', commercialUse: false}, approval: {status: 'rejected', by: 'Rowan', date: '2026-12-18'}});
  writeFileSync(join(d.dest, 'manifest.json'), JSON.stringify(m2));
  const items = [
    {buf: p1, category: 'portrait', tags: {kingdom: 'Ashford'}, assign: {actor: 'elswyth'}, file: 'files/a.png'},
    {buf: s2, category: 'portrait', tags: {kingdom: 'Ashford'}, assign: {actor: 'delmont'}, file: 'files/b.png'},
    {buf: rejected, category: 'landscape', tags: {}, file: 'files/c.png'},
    {buf: s1, category: 'settlement', tags: {kingdom: 'Ashford', season: 'winter'}, assign: {place: 'place-ashford-1'}, file: 'files/d.png'},
    {buf: nextPng(), category: 'portrait', tags: {kingdom: 'Ashford', pool: true}, assign: {actor: 'stranger'}, file: 'files/e.png'}
  ].map(it => { writeFileSync(join(d.from, it.file), it.buf); return {...it, sha256: sha256(it.buf), provenance: goodProvenance, licence: goodLicence, approval: {status: 'approved', by: 'Merlin', date: '2026-12-19'}, buf: undefined}; });
  writeFileSync(join(d.from, 'delivery.json'), JSON.stringify({schema: DELIVERY_SCHEMA, items}));
  const second = pull(d);
  assert.deepEqual(second.added, []);
  assert.match(second.refused[0], /already belongs to delmont/);
  assert.match(second.refused[1], /actors delmont already has/);
  assert.match(second.refused[2], /earlier decision preserved: rejected by Rowan/);
  assert.equal(second.unchanged, 1, 'an identical re-delivery is a no-op');
  assert.match(second.refused[3], /crowd-pool portrait/);
  assert.deepEqual(manifestOf(d).assignments.actors, m.assignments.actors);
  // Validation enforces uniqueness even on hand-edited manifests.
  const bad = {...m, assignments: {...m.assignments, actors: {...m.assignments.actors, elswyth: m.assignments.actors.delmont}}};
  assert.ok(validateCinematicManifest(bad).some(e => /never share a portrait/.test(e)));
});

// Build an in-memory manifest of approved entries for the assignment rules.
function library(specs, assignments = {}) {
  const entries = specs.map((s, i) => { const sha = sha256(Buffer.from('fixture' + i + JSON.stringify(s))); return {id: entryId(s.category, sha), sha256: sha, format: 'png', dimensions: {width: 800, height: 600}, provenance: {method: 'human', author: 'Studio'}, licence: {name: 'studio', commercialUse: true}, approval: {status: 'approved', by: 'Rowan', date: '2026-12-19'}, derivatives: [{file: `derived/${sha}-320.jpg`, width: 320, height: 240, sha256: sha}], ...s}; });
  const m = {...emptyManifest(), entries, assignments: {...emptyManifest().assignments, ...assignments}};
  assert.deepEqual(validateCinematicManifest(m), []);
  return {m, lib: indexCinematic(m), entries};
}

test('assignments are deterministic, tiered and stable as new art arrives', () => {
  const specs = [];
  for (const k of ['Ashford', 'Yamamah']) for (let i = 0; i < 6; i++) specs.push({category: 'settlement', tags: {kingdom: k, placeType: i % 2 ? 'village' : 'city', ...(i === 5 ? {season: 'winter'} : {})}});
  specs.push({category: 'settlement', tags: {kingdom: 'Ashford', placeType: 'village', season: 'summer'}});
  specs.push({category: 'dialogue-background', tags: {venue: 'tavern'}}, {category: 'dialogue-background', tags: {venue: 'tavern', kingdom: 'Ashford'}});
  specs.push({category: 'landscape', tags: {kingdom: 'Ashford', season: 'winter'}}, {category: 'landscape', tags: {season: 'spring'}});
  specs.push({category: 'historical', tags: {eventType: 'battle'}}, {category: 'historical', tags: {eventType: 'chronicle'}});
  const {m, lib, entries} = library(specs);
  const place = {id: 'place-17', type: 'village', culture: 'Ashford', terrain: 'plains'};
  const a = settlementIllustration(lib, place, {season: 'autumn'});
  assert.equal(a.id, settlementIllustration(indexCinematic(structuredClone(m)), place, {season: 'autumn'}).id, 'same key, same picture');
  assert.equal(a.tags.kingdom, 'Ashford'); assert.equal(a.tags.placeType, 'village'); assert.notEqual(a.tags.season, 'summer', 'summer-only art is not used in autumn');
  assert.equal(settlementIllustration(lib, place, {season: 'winter'}).tags.season, 'winter', 'season-specific art wins in its season');
  // Rendezvous stability: adding one candidate changes few existing choices.
  const places = Array.from({length: 400}, (_, i) => ({id: 'p' + i, type: 'city', culture: 'Yamamah'}));
  const before = places.map(p => settlementIllustration(lib, p).id);
  const more = library([...specs, {category: 'settlement', tags: {kingdom: 'Yamamah', placeType: 'city'}}]);
  const moved = places.filter((p, i) => settlementIllustration(more.lib, p).id !== before[i]).length;
  assert.ok(moved > 0 && moved < 200, `adding art moves only the keys it wins (${moved}/400)`);
  assert.equal(dialogueBackground(lib, {venue: 'tavern', kingdom: 'Ashford'}).tags.kingdom, 'Ashford');
  assert.equal(dialogueBackground(lib, {venue: 'tavern', kingdom: 'Dunmere'}).tags.kingdom, undefined);
  assert.equal(dialogueBackground(lib, {venue: 'not-a-venue'}), null);
  assert.equal(landscape(lib, {regionId: 'region-1', kingdom: 'Ashford', season: 'winter'}).tags.season, 'winter');
  assert.equal(landscape(lib, {regionId: 'region-2', kingdom: 'Dunmere', season: 'spring'}).tags.season, 'spring');
  assert.equal(historicalIllustration(lib, {id: 9, type: 'battle'}).tags.eventType, 'battle');
  assert.equal(historicalIllustration(lib, {id: 10, type: 'marriage'}).tags.eventType, 'chronicle');
  // Explicit assignments win over fallbacks, with seasonal variants.
  const pinned = library(specs, {places: {'place-17': {default: entries[0].id, winter: entries[5].id}}});
  assert.equal(settlementIllustration(pinned.lib, place).id, entries[0].id);
  assert.equal(settlementIllustration(pinned.lib, place, {season: 'winter'}).id, entries[5].id);
  assert.equal(stablePick([], 'x'), null);
});

test('portrait privacy: lookups need a visibility predicate; minors and concealed heirs are never revealed', () => {
  const named = {category: 'portrait', tags: {kingdom: 'Ashford'}, subject: {named: true}};
  const {lib, entries} = library([named, {...named, subject: {named: true, minor: true}}, {category: 'portrait', tags: {kingdom: 'Ashford', pool: true}}, {...named, title: 'heir'}]);
  const {lib: assigned} = library([named, {...named, subject: {named: true, minor: true}}, {category: 'portrait', tags: {kingdom: 'Ashford', pool: true}}, {...named, title: 'heir'}],
    {actors: {adult: entries[0].id, child: entries[1].id, heir: entries[3].id}});
  const world = {actors: {viewer: {id: 'viewer', age: 30}, adult: {id: 'adult', age: 40}, child: {id: 'child', age: 9, parentIds: ['parent']}, parent: {id: 'parent', age: 35}, heir: {id: 'heir', age: 25}},
    protectedHeirs: {h: {status: 'protected', heir: 'heir', parent: 'parent', guardian: 'adult'}}};
  assert.equal(portraitFor(assigned, 'adult'), null, 'no predicate: fail closed');
  const viewer = defaultCanSee(world, 'viewer');
  assert.equal(portraitFor(assigned, 'adult', {canSee: viewer}).id, entries[0].id);
  assert.equal(portraitFor(assigned, 'child', {canSee: viewer}), null, 'minors are not shown to strangers');
  assert.equal(portraitFor(assigned, 'heir', {canSee: viewer}), null, 'concealed heirs are not shown');
  assert.equal(portraitFor(assigned, 'child', {canSee: defaultCanSee(world, 'parent')}).id, entries[1].id, 'a parent sees their child');
  assert.equal(portraitFor(assigned, 'heir', {canSee: defaultCanSee(world, 'adult')}).id, entries[3].id, 'the guardian sees the heir');
  const crowd = crowdPortrait(lib, 'npc-77');
  assert.equal(crowd.id, entries[2].id, 'only pool portraits are used for crowds');
  for (let i = 0; i < 50; i++) assert.equal(crowdPortrait(assigned, 'npc-' + i).id, entries[2].id, 'named and assigned portraits never appear in crowds');
});

function fakeRes() { const r = {status: 0, headers: {}, body: null, writeHead(s, h) { r.status = s; r.headers = h; }, end(b) { r.body = b; }}; return r; }
const get = (cine, url, ctx, method = 'GET', headers = {}) => { const res = fakeRes(); const handled = cine.route({url, method, headers}, res, ctx); return {handled, ...res}; };

test('server route: public catalogue, hash-verified immutable files, capability-gated portraits, read only', () => {
  const p = nextPng(), s = nextPng(), minor = nextPng();
  const d = delivery({items: [
    {buf: p, category: 'portrait', tags: {kingdom: 'Ashford'}, assign: {actor: 'adult'}, subject: {named: true}},
    {buf: s, category: 'settlement', tags: {kingdom: 'Ashford'}, assign: {place: 'place-1'}},
    {buf: minor, category: 'portrait', tags: {kingdom: 'Ashford'}, assign: {actor: 'child'}, subject: {named: true, minor: true}}
  ]});
  assert.equal(pull(d).added.length, 3);
  const cine = createCinematicLibrary({root: d.dest});
  assert.deepEqual(cine.problems, []);
  const cat = get(cine, '/cinematic/manifest.json');
  const body = JSON.parse(cat.body);
  assert.deepEqual(body.entries.map(e => e.category), ['settlement'], 'actor portraits and restricted art are not in the public catalogue');
  assert.deepEqual(Object.keys(body.assignments.places), ['place-1']); assert.equal(body.assignments.actors, undefined);
  assert.equal(get(cine, '/cinematic/manifest.json', null, 'GET', {'if-none-match': cat.headers.ETag}).status, 304);
  const img = get(cine, body.entries[0].srcset[0].url);
  assert.equal(img.status, 200); assert.equal(img.headers['Content-Type'], 'image/png'); assert.match(img.headers['Cache-Control'], /immutable/);
  assert.equal(get(cine, body.entries[0].src, null, 'HEAD').body, undefined);
  assert.equal(get(cine, body.entries[0].src, null, 'POST').status, 405);
  for (const bad of ['/cinematic/f/../manifest.json', '/cinematic/f/derived%2F..%2F..%2Fmanifest.json', '/cinematic/f/manifest.json', '/cinematic/f/%E0%A4%A', '/cinematic/nothing']) assert.equal(get(cine, bad).status, 404, bad);
  assert.equal(get(cine, '/unrelated').handled, false);
  // Portraits: not handled before authentication; with a viewer, privacy applies; files need the issued capability.
  assert.equal(get(cine, '/cinematic/portrait/adult').handled, false);
  const world = {actors: {viewer: {id: 'viewer', age: 30}, adult: {id: 'adult', age: 40}, child: {id: 'child', age: 8, parentIds: ['someone']}}};
  const port = get(cine, '/cinematic/portrait/adult', {world, viewer: 'viewer'});
  assert.equal(port.status, 200); const url = JSON.parse(port.body).portrait.srcset[0].url;
  assert.match(url, /\?cap=/); assert.equal(get(cine, url).status, 200); assert.match(get(cine, url).headers['Cache-Control'], /private/);
  assert.equal(get(cine, url.split('?')[0]).status, 404, 'no capability, no portrait file');
  assert.equal(get(cine, url.replace(/cap=\d+/, 'cap=1')).status, 404, 'expired or forged capability');
  assert.equal(get(cine, '/cinematic/portrait/child', {world, viewer: 'viewer'}).status, 404, 'a minor looks exactly like no portrait');
  assert.equal(get(cine, '/cinematic/portrait/nobody', {world, viewer: 'viewer'}).status, 404);
  // Tampering after load: never served.
  const file = body.entries[0].srcset[0].url.slice('/cinematic/f/'.length);
  writeFileSync(join(d.dest, file), nextPng());
  assert.equal(get(cine, '/cinematic/f/' + file).status, 404);
  assert.match(createCinematicLibrary({root: d.dest}).problems.join(), /does not match its sha256/);
  assert.equal(get(cine, '/cinematic-ui.js').status, 200);
});

test('derivatives with macOS sips: new files only, smaller widths, metadata stripped, placeholder colour; originals untouched', {skip: !sipsDeriver() && 'sips not available'}, () => {
  const big = png(1000, 600, [200, 100, 50]);
  const d = delivery({items: [{buf: big, category: 'landscape', tags: {kingdom: 'Northreach', season: 'winter'}, assign: {region: 'region-2'}}]});
  const original = join(d.from, 'files/0.png'), mtime = statSync(original).mtimeMs;
  const r = pullCinematic({from: d.from, dest: d.dest, withOriginals: true});
  assert.deepEqual(r.refused, []); assert.equal(r.added.length, 1);
  const e = manifestOf(d).entries[0];
  assert.deepEqual(e.derivatives.map(x => x.width), [320, 768]);
  assert.equal(e.placeholder, '#c86432');
  for (const x of e.derivatives) {
    const buf = readFileSync(join(d.dest, x.file));
    assert.equal(sniffImage(buf), 'jpeg'); assert.equal(sha256(buf), x.sha256); assert.equal(imageDimensions(buf).width, x.width);
  }
  assert.equal(sha256(readFileSync(original)), sha256(big)); assert.equal(statSync(original).mtimeMs, mtime, 'the original is never modified');
  assert.equal(sha256(readFileSync(join(d.dest, e.original.file))), sha256(big));
  assert.deepEqual(readdirSync(d.from).sort(), ['delivery.json', 'files']);
  assert.deepEqual(createCinematicLibrary({root: d.dest}).problems, []);
});

test('JPEG metadata (EXIF/XMP/comments) is stripped from derivatives', () => {
  const seg = (m, data) => { const b = Buffer.alloc(4); b[0] = 0xff; b[1] = m; b.writeUInt16BE(data.length + 2, 2); return Buffer.concat([b, data]); };
  const sof = Buffer.from([8, 0, 20, 0, 30, 1, 1, 0x11, 0]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')), seg(0xe1, Buffer.from('Exif\0\0GPS 51.5N 0.1W')), seg(0xfe, Buffer.from('private comment')), seg(0xc0, sof), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])]);
  const out = stripJpegMetadata(jpg);
  assert.equal(out.includes(Buffer.from('GPS')), false); assert.equal(out.includes(Buffer.from('private comment')), false);
  assert.deepEqual(imageDimensions(out), {format: 'jpeg', width: 30, height: 20});
});

test('client helper: catalogue lookups and lazy, responsive, placeholder-first images', async () => {
  const {fromCatalogue, cinematicImage, cinematicBackground} = await import('../cinematic-ui.js');
  const sha = 'a'.repeat(64), art = {id: entryId('settlement', sha), category: 'settlement', tags: {kingdom: 'Ashford'}, width: 1600, height: 900, placeholder: '#405060', alt: 'Ashford',
    src: `/cinematic/f/derived/${sha}-1600.jpg`, srcset: [{width: 320, url: `/cinematic/f/derived/${sha}-320.jpg`}, {width: 1600, url: `/cinematic/f/derived/${sha}-1600.jpg`}]};
  const art2 = fromCatalogue({entries: [art], assignments: {places: {}}});
  assert.equal(art2.settlement({id: 'p1', culture: 'Ashford'}).id, art.id);
  assert.equal(art2.settlement({id: 'p1', culture: 'Dunmere'}), null);
  const el = () => ({style: {}, addEventListener() {}, remove() {}});
  const img = cinematicImage(art, {doc: {createElement: el}, sizes: '50vw'});
  assert.equal(img.loading, 'lazy'); assert.equal(img.decoding, 'async'); assert.equal(img.sizes, '50vw');
  assert.equal(img.srcset, `${art.srcset[0].url} 320w, ${art.srcset[1].url} 1600w`); assert.equal(img.style.backgroundColor, '#405060'); assert.equal(img.width, 1600);
  let observed = null;
  const win = {devicePixelRatio: 1, IntersectionObserver: class { constructor(cb) { this.cb = cb; } observe(t) { observed = this; } disconnect() {} }};
  const panel = {style: {}, clientWidth: 300};
  cinematicBackground(panel, art, {win});
  assert.equal(panel.style.backgroundImage, undefined, 'nothing loads until the panel is near the viewport');
  observed.cb([{isIntersecting: true}]);
  assert.equal(panel.style.backgroundImage, `url("${art.srcset[0].url}")`);
});

test('fallback tiers never show art tagged for another kingdom', () => {
  const e = (sha, tags, category = 'settlement') => ({id: entryId(category, sha), category, sha256: sha, tags, approval: {status: 'approved'}});
  const lib = indexCinematic({schema: 'iron-oath-cinematic/1', entries: [e('a'.repeat(64), {kingdom: 'Yamamah', placeType: 'fortress'}), e('b'.repeat(64), {terrain: 'coast'})], assignments: {}});
  assert.equal(settlementIllustration(lib, {id: 'wm-keep', kingdom: 'Westmark', type: 'fortress', terrain: 'mountains'}), null, 'desert citadel must not illustrate a Westmark fortress');
  assert.equal(settlementIllustration(lib, {id: 'wm-port', kingdom: 'Westmark', type: 'city', terrain: 'coast'})?.sha256, 'b'.repeat(64), 'untagged art remains usable');
  assert.equal(settlementIllustration(lib, {id: 'ya-keep', kingdom: 'Yamamah', type: 'fortress'})?.sha256, 'a'.repeat(64));
});

test('a withdrawn arrival binding is never restored by a later Merlin delivery (pale gatehouse, RC #39)', () => {
  const buf = nextPng(), d = delivery({items: [{buf, assign: {arrival: 'region-5-p0-c0-f0-fort'}}]});
  assert.deepEqual(pull(d).refused, []);
  const id = entryId('settlement', sha256(buf)), m = manifestOf(d);
  assert.equal(m.assignments.arrivals['region-5-p0-c0-f0-fort'], id);
  // a reviewer withdraws the binding, then Merlin re-delivers the same item with the same assignment
  m.assignments.arrivals = {};
  m.withdrawn = [{kind: 'arrivals', key: 'region-5-p0-c0-f0-fort', id, by: 'Rowan', date: '2026-12-21', reason: 'rejected for shipping'}];
  writeFileSync(join(d.dest, 'manifest.json'), JSON.stringify(m));
  const r = pull(d);
  assert.ok(r.refused.some(x => /withdrawn by a reviewer/.test(x)), r.refused.join('\n'));
  assert.deepEqual(manifestOf(d).assignments.arrivals, {});
  // malformed withdrawals and unauthorized withdrawers are rejected by the validator
  assert.ok(validateCinematicManifest({...m, withdrawn: [{kind: 'arrivals', key: 'x', id, by: 'Claude', reason: 'r'}]}).some(e => /authorized reviewer/.test(e)));
  assert.ok(validateCinematicManifest({...m, withdrawn: {}}).some(e => /must be an array/.test(e)));
});

test('the committed manifest withdraws the pale gatehouse arrival and leaves Castle Delmont unbound', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateCinematicManifest(m), []);
  assert.equal(m.assignments.arrivals?.['region-5-p0-c0-f0-fort'], undefined);
  assert.ok(m.withdrawn.some(w => w.kind === 'arrivals' && w.key === 'region-5-p0-c0-f0-fort' && w.id === 'cine:settlement:804055f56a5af2d5'));
});
