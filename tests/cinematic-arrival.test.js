// Castle Delmont arrival panel (lane 9d): the director-approved gatehouse concept is bound explicitly, with its
// approval scope travelling to the UI; it never leaks into fallback picks; the knight concepts (reference only) are
// bound nowhere; named-portrait privacy still fails closed. Uses the committed manifest and derivatives.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {validateCinematicManifest, indexCinematic, arrivalPanel, settlementIllustration, portraitFor, assignedIds, KINGDOMS, PLACE_TYPES, TERRAINS, SEASONS} from '../cinematic-assign.js';
import {sha256, createCinematicLibrary} from '../cinematic-art.js';
import {fromCatalogue} from '../cinematic-ui.js';
import {resolveApproval} from '../scripts/merlin-cinematic-sync.mjs';

const DELMONT = 'region-5-p0-c0-f0-fort';
const GATE_SHA = '804055f56a5af2d550cd608d7e77d9e5e79a53c6e90a456ea188efe638bc2a36';
const GATE_ID = 'cine:settlement:804055f56a5af2d5';
const DELMONT_ILLUSTRATION = 'cine:settlement:9c0738a416f925fc';
const SCOPE = 'approved concept \u00b7 stone pass pending';
// Every Delmont knight concept render (jobs comfy-20261221T044219Z/050618Z/050950Z, SHA256SUMS): reference only.
const KNIGHTS = ['868c1c91972bdf659bfdb31d3147fdf6031015957647790b39ca142e0c007247', '540c107496a4d2b7258f946fda4d12fd07ca09ae20cc7e331e83c11b33b115a9',
  '91d80332b42b624d5adfb50265fa324fd0b9a055fc615cffae8c2a024f6f86ae', '8b6befbea6b70a6a26abe02aedf601f8e6f35c5dbc0037e4392ece3e3a367f44',
  '309a0c00536279a4e130b1df63cf6d99fb2845a5aca1db69df27c1d5d446a040', '5f07cc170f0cb0cb12de83a45707de83d130d614b3c2405323cf3cc3b9ec28d3',
  'de5df7c9d2361c6137311188a2fbe791e631fb25a80fad6e1ff46230c07131c0', '69e572a7466df808f7953cff02cd65a7f7670842d7a54370a352571b54320f2e',
  '9ad4dab5a69980617a7b129f2ad9a18ac0def630b02c911a45d41d1474a791b4', '50c7f6d24de1ffee02a084377a7c85dd71bc86ba17e63828b05cc09d9e669449',
  '74f4c00ca96c9c534171a0af893d79cfb0576eadfe66ff5790fa690fd84baa5b', 'bba0b8c68137328fbfb69bf60d652bf52c88e4d0c30d490363a7daa8b482c481'];
const LIVE_PORTRAITS = {'npc-5-73': 'cine:portrait:712226f76b4f05e1', delmont: 'cine:portrait:286e307ff8098125', mccray: 'cine:portrait:1e0be15db1e726ac',
  'npc-5-4': 'cine:portrait:18eabbb16fd34f58', 'npc-5-3': 'cine:portrait:7eb8e90f3aee0669', 'npc-5-2': 'cine:portrait:282f8f013fdb4b93'};

const manifest = () => JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url), 'utf8'));
const record = () => JSON.parse(readFileSync(new URL('../coordination/gatehouse-arrival-approval.json', import.meta.url), 'utf8'));

// RC #39: Rowan rejected the pale gatehouse for shipping, so the committed manifest no longer binds it as Delmont's
// arrival panel (the old approved place illustration shows). The arrival mechanism is still exercised with the binding
// put back in memory only.
const withArrival = m => ({...m, assignments: {...m.assignments, arrivals: {...m.assignments.arrivals, [DELMONT]: GATE_ID}}});
test('RC: the rejected pale gatehouse is not bound as Castle Delmont\'s arrival panel; the place illustration shows', () => {
  const m = manifest();
  assert.deepEqual(validateCinematicManifest(m), []);
  assert.equal(m.assignments.arrivals?.[DELMONT], undefined, 'rejected for shipping by Rowan');
  const lib = indexCinematic(m);
  assert.equal(arrivalPanel(lib, DELMONT), null);
  assert.equal(settlementIllustration(lib, {id: DELMONT, type: 'fortress', kingdom: 'Westmark'}).id, DELMONT_ILLUSTRATION);
});

test('Castle Delmont arrival panel mechanism: an explicit binding resolves stably, with its scope recorded', () => {
  const m = withArrival(manifest());
  assert.deepEqual(validateCinematicManifest(m), []);
  assert.equal(m.assignments.arrivals[DELMONT], GATE_ID);
  assert.equal(m.assignments.places[DELMONT], DELMONT_ILLUSTRATION, 'the existing place illustration is not moved');
  const e = m.entries.find(x => x.id === GATE_ID);
  assert.equal(e.sha256, GATE_SHA);
  assert.deepEqual({by: e.approval.by, status: e.approval.status, scope: e.approval.scope, record: e.approval.record},
    {by: 'Nicholas', status: 'approved', scope: SCOPE, record: 'coordination/gatehouse-arrival-approval.json'});
  const lib = indexCinematic(m);
  for (let i = 0; i < 3; i++) assert.equal(arrivalPanel(lib, DELMONT).id, GATE_ID, 'same answer every time');
  for (const season of SEASONS) assert.equal(arrivalPanel(lib, DELMONT, {season}).id, GATE_ID);
  assert.equal(arrivalPanel(lib, 'region-1-p0-c0-f0-fort'), null, 'no other place has an arrival panel');
  assert.equal(arrivalPanel(lib, undefined), null);
  // fallback: the place's own illustration is unchanged
  assert.equal(settlementIllustration(lib, {id: DELMONT, type: 'fortress', kingdom: 'Westmark'}).id, DELMONT_ILLUSTRATION);
});

test('scoped (conditionally approved) art never appears through a fallback pick anywhere', () => {
  const lib = indexCinematic(manifest());
  assert.ok(!lib.byCategory.settlement.some(e => e.id === GATE_ID));
  for (const kingdom of [undefined, ...KINGDOMS]) for (const type of PLACE_TYPES) for (const terrain of [undefined, ...TERRAINS])
    assert.notEqual(settlementIllustration(lib, {id: `p-${kingdom}-${type}-${terrain}`, type, terrain, kingdom})?.id, GATE_ID);
});

test('public catalogue and browser helper carry the arrival binding and its visible scope note', () => {
  const cine = createCinematicLibrary();
  assert.deepEqual(cine.problems, []);
  const cat = cine.publicCatalogue();
  assert.equal(cat.assignments.arrivals?.[DELMONT], undefined, 'RC: not bound in the shipped catalogue');
  assert.equal(fromCatalogue(JSON.parse(JSON.stringify(cat))).arrival(DELMONT), null);
  const pub = cat.entries.find(e => e.id === GATE_ID);
  assert.equal(pub.note, SCOPE);
  assert.ok(cat.entries.filter(e => e.id !== GATE_ID).every(e => e.note === undefined), 'unscoped art has no note');
  const art = fromCatalogue(withArrival(JSON.parse(JSON.stringify(cat))));
  assert.equal(art.arrival(DELMONT).id, GATE_ID); assert.equal(art.arrival(DELMONT).note, SCOPE);
  assert.equal(art.arrival('elsewhere'), null);
  assert.equal(art.settlement({id: DELMONT, type: 'fortress', kingdom: 'Westmark'}).id, DELMONT_ILLUSTRATION);
  // the settlement header reads the arrival panel first and labels it
  const client = readFileSync(new URL('../settlement-client.js', import.meta.url), 'utf8');
  assert.match(client, /art\.arrival\?\.\(view\.place\.id[^)]*\) \?\? ui\.settlementArtFor\(art, view\.place, view\.region\)/); // RC: falls back through the shared picker (#36)
  assert.match(client, /'Arrival illustration \\u00b7 ' \+ pick\.note/);
});

test('provenance: derivatives and record match the original render job (checked against the originals when present)', () => {
  const e = manifest().entries.find(x => x.id === GATE_ID), r = record();
  assert.equal(r.sha256, GATE_SHA);
  assert.equal(e.provenance.generator, 'flux1-schnell-fp8.safetensors');
  assert.equal(r.provenance.generator, e.provenance.generator);
  assert.match(e.provenance.source, /comfy-20261221T050953Z-gothic_gatehouse_v3/);
  assert.deepEqual(e.licence, {name: 'Apache-2.0', commercialUse: true});
  for (const d of e.derivatives) assert.equal(sha256(readFileSync(new URL('../assets/cinematic/' + d.file, import.meta.url))), d.sha256);
  const job = join(homedir(), 'Movies/Merlin Studios/Inbox/RunPod/renders/comfy-20261221T050953Z-gothic_gatehouse_v3');
  if (!existsSync(job)) return; // originals live only on the art machine
  assert.equal(sha256(readFileSync(join(job, 'files/gothic_gatehouse_v3_00003_.png'))), GATE_SHA);
  assert.match(readFileSync(join(job, 'SHA256SUMS'), 'utf8'), new RegExp(GATE_SHA + '  gothic_gatehouse_v3_00003_\\.png'));
  const jobJson = JSON.parse(readFileSync(join(job, 'JOB.json'), 'utf8')), wf = readFileSync(join(job, 'workflow.json'));
  assert.equal(sha256(wf), jobJson.workflowSha256);
  assert.equal(JSON.parse(wf)['1'].inputs.ckpt_name, e.provenance.generator);
  assert.equal(JSON.parse(wf)['2'].inputs.text, e.provenance.prompt);
});

test('the Delmont knight concepts are bound to nobody and are not in the game library', () => {
  const m = manifest(), knights = new Set(KNIGHTS);
  assert.ok(!m.entries.some(e => knights.has(e.sha256)), 'no knight concept is a manifest entry');
  const idsOfKnights = new Set(m.entries.filter(e => knights.has(e.sha256)).map(e => e.id));
  for (const kind of Object.keys(m.assignments)) for (const v of Object.values(m.assignments[kind])) for (const id of assignedIds(v)) assert.ok(!idsOfKnights.has(id));
  assert.deepEqual(m.assignments.actors, LIVE_PORTRAITS, 'the six live portrait assignments are unchanged');
});

test('named portraits still fail closed: hidden people and minors get a 404, no predicate gets nothing', () => {
  const cine = createCinematicLibrary(), lib = indexCinematic(manifest());
  for (const id of Object.keys(LIVE_PORTRAITS)) assert.equal(portraitFor(lib, id), null);
  const actors = Object.fromEntries(Object.keys(LIVE_PORTRAITS).map(id => [id, {id, age: 40}]));
  const world = {actors: {...actors, viewer: {id: 'viewer', age: 30}, 'npc-5-2': {id: 'npc-5-2', age: 15, parentIds: ['delmont']}, 'npc-5-3': {id: 'npc-5-3', age: 30, provisionalAge: true}}};
  const res = () => { const r = {status: 0, body: null, writeHead(s) { r.status = s; }, end(b) { r.body = b; }}; return r; };
  const get = (url, ctx) => { const r = res(); cine.route({url, method: 'GET', headers: {}}, r, ctx); return r; };
  assert.equal(get('/cinematic/portrait/delmont', {world, viewer: 'viewer'}).status, 200);
  assert.equal(get('/cinematic/portrait/npc-5-2', {world, viewer: 'viewer'}).status, 404, 'a minor looks exactly like no portrait');
  assert.equal(get('/cinematic/portrait/npc-5-3', {world, viewer: 'viewer'}).status, 404, 'a provisional age is treated as a minor');
  assert.equal(get('/cinematic/portrait/mccray', {world, viewer: 'viewer', canSee: id => id !== 'mccray'}).status, 404, 'hidden from this viewer');
  assert.equal(get('/cinematic/portrait/delmont', {world: {actors: {viewer: {id: 'viewer', age: 30}}}, viewer: 'viewer'}).status, 404, 'unknown to the world');
  // the gatehouse is public scene art, not a gated portrait
  const pub = cine.publicCatalogue().entries.find(e => e.id === GATE_ID);
  assert.equal(get(pub.src).status, 200);
});

test('sync carries a batch scope note and binds arrivals without moving the place assignment', () => {
  const sha = 'a'.repeat(64);
  const {approval} = resolveApproval({sha256: sha}, [{id: 'b', reviewer: 'Nicholas', date: '2026-12-21', scope: SCOPE, record: 'r.json', approves: [sha]}]);
  assert.deepEqual(approval, {status: 'approved', by: 'Nicholas', date: '2026-12-21', batch: 'b', scope: SCOPE, record: 'r.json'});
  const plain = resolveApproval({sha256: sha}, [{id: 'b', reviewer: 'Rowan', date: '2026-12-21', record: 'r.json', approves: [sha]}]).approval;
  assert.deepEqual(plain, {status: 'approved', by: 'Rowan', date: '2026-12-21', batch: 'b'}, 'unscoped batches are unchanged');
  assert.ok(validateCinematicManifest({...manifest(), entries: manifest().entries.map(e => e.id === GATE_ID ? {...e, approval: {...e.approval, scope: ''}} : e)}).some(x => /approval.scope/.test(x)));
});
