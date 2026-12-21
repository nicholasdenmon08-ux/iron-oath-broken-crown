// The gated model3d asset category (lane #25, owner decision 8): every refusal path, and the 2D art path unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateManifest, approvedOverrides, loadArtLibrary, sha256} from '../asset-manifest.js';
import {validateModel3d, validateModels, glbStats, verifyModelFile, approvedModelRecords, loadModelLibrary, BUDGETS} from '../model3d-gate.js';

// A minimal self-contained GLB: `tris` triangles in one mesh, optional JSON overrides and embedded images.
function glb(tris = 2, extra = {}, images = []) {
  let off = 4; const views = [], parts = [Buffer.alloc(4)];
  for (const im of images) { const padded = Buffer.concat([im, Buffer.alloc((4 - im.length % 4) % 4)]); views.push({buffer: 0, byteOffset: off, byteLength: im.length}); parts.push(padded); off += padded.length; }
  const bin = Buffer.concat(parts);
  const json = Buffer.from(JSON.stringify({asset: {version: '2.0'}, buffers: [{byteLength: bin.length}], accessors: [{count: tris * 3, componentType: 5126, type: 'VEC3'}],
    meshes: [{primitives: [{attributes: {POSITION: 0}}]}], nodes: [{mesh: 0}], ...(images.length ? {bufferViews: views, images: views.map((_, i) => ({bufferView: i, mimeType: 'image/png'}))} : {}), ...extra}));
  const pad = Buffer.alloc((4 - json.length % 4) % 4, 0x20), j = Buffer.concat([json, pad]);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  jh.writeUInt32LE(j.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + bin.length, 8);
  return Buffer.concat([head, jh, j, bh, bin]);
}
// Image headers of a given size: PNG, KTX2 and JPEG (enough for the header parser).
const pngOf = (w, h) => { const b = Buffer.alloc(33); Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const ktx2Of = (w, h) => { const b = Buffer.alloc(80); Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32LE(w, 20); b.writeUInt32LE(h, 24); return b; };
const jpegOf = (w, h) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0, 0xff, 0xd9]);
const MODEL = glb(2);
const model = (over = {}) => ({id: 'model:figure:mannequin', category: 'model3d', use: 'travel view figure', kingdom: 'all', format: 'glb', perspective: '3d',
  provenance: {method: 'cc0-pack', source: 'Quaternius Universal Animation Library', url: 'https://quaternius.com/'},
  licence: {name: 'CC0 1.0', id: 'CC0-1.0', commercialUse: true, webglDelivery: true},
  approval: {status: 'approved', by: 'Rowan', date: '2026-12-21'}, version: '1', file: 'models/mannequin.glb', sha256: sha256(MODEL), tier: 'npc', triangles: 2, bytes: MODEL.length, textureBytes: 0, maxTextureEdge: 0, ...over});
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const art = (over = {}) => ({id: 'building:Ashford:house:0', category: 'finished building', use: 'dwelling', kingdom: 'Ashford', provenance: {method: 'human', author: 'Studio artist'}, licence: {name: 'studio-owned', commercialUse: true},
  approval: {status: 'approved', by: 'Nicholas', date: '2026-12-18'}, version: '1', perspective: '2:1 dimetric isometric', format: 'png', file: 'house0.png', sha256: sha256(PNG), dimensions: {width: 1, height: 1}, anchor: [0, 0], ...over});
const refuses = (e, re) => { const errs = validateModel3d(e); assert.ok(errs.some(x => re.test(x)), `expected ${re} in ${JSON.stringify(errs)}`); assert.equal(approvedModelRecords({models: [e]}).length, 0, 'a refused model is never approved'); };

test('a complete CC0 model with a recorded approval passes every gate', () => {
  assert.deepEqual(validateModel3d(model()), []);
  assert.deepEqual(validateModels({models: [model()]}), []);
  assert.deepEqual(validateModels({entries: []}), [], 'a manifest without a models section is valid');
  assert.ok(validateModels({models: [model(), model()]}).some(e => /duplicate id/.test(e)));
  assert.ok(validateModels({models: {}}).some(e => /must be a list/.test(e)));
  assert.equal(approvedModelRecords({models: [model()]}).length, 1);
  assert.deepEqual(glbStats(MODEL), {triangles: 2, textureBytes: 0, maxTextureEdge: 0});
  assert.deepEqual(verifyModelFile(model(), MODEL, sha256), []);
  for (const id of ['MIT', 'own']) assert.deepEqual(validateModel3d(model({licence: {name: id, id, commercialUse: true, webglDelivery: true}, provenance: {method: 'human', author: 'Studio', source: 'own bake', url: 'https://example.invalid/'}})), [], id);
});

test('licence gate: only CC0, MIT or our own work, explicitly permitting live WebGL delivery and commercial use', () => {
  refuses(model({licence: {name: 'CC-BY-NC', id: 'CC-BY-NC-4.0', commercialUse: false, webglDelivery: true}}), /licence\.id must be one of/);
  refuses(model({licence: {name: 'CC-BY', id: 'CC-BY-4.0', commercialUse: true, webglDelivery: true}}), /licence\.id must be one of/);
  refuses(model({licence: {name: 'CC0', id: 'CC0-1.0', commercialUse: true}}), /WebGL delivery/);
  refuses(model({licence: {name: 'CC0', id: 'CC0-1.0', commercialUse: true, webglDelivery: 'yes'}}), /WebGL delivery/);
  refuses(model({licence: {name: 'CC0', id: 'CC0-1.0', commercialUse: false, webglDelivery: true}}), /commercial use/);
  refuses(model({licence: undefined}), /licence\.id/);
});

test('refused sources: TurboSquid, Fab and the Unity Asset Store always; CODEMA until verified', () => {
  const lic = {name: 'CC0', id: 'CC0-1.0', commercialUse: true, webglDelivery: true};
  refuses(model({provenance: {method: 'human', source: 'TurboSquid', url: 'https://www.turbosquid.com/x'}}), /TurboSquid/);
  refuses(model({licence: {...lic, note: 'Turbo Squid standard licence'}}), /TurboSquid/);
  refuses(model({provenance: {method: 'human', source: 'Fab', url: 'https://www.fab.com/listings/x'}}), /Fab/);
  refuses(model({provenance: {method: 'human', source: 'Quixel Megascans', url: 'https://quixel.com/'}}), /Fab/);
  refuses(model({provenance: {method: 'human', source: 'Unity Asset Store', url: 'https://assetstore.unity.com/x'}}), /Unity/);
  refuses(model({provenance: {method: 'human', source: 'CODEMA', url: 'https://codema.example/'}}), /CODEMA.*until/);
});

test('integrity and provenance gates: sha256, a source with an https URL (or an author for our own work)', () => {
  refuses(model({sha256: undefined}), /sha256/);
  refuses(model({sha256: 'xyz'}), /sha256/);
  refuses(model({provenance: {method: 'cc0-pack', source: 'Quaternius'}}), /provenance needs a source and an https URL/);
  refuses(model({provenance: {method: 'cc0-pack', source: 'Quaternius', url: 'http://quaternius.com/'}}), /https URL/);
  refuses(model({provenance: {source: 'x', url: 'https://x.invalid/'}}), /provenance needs a method/);
  refuses(model({licence: {name: 'own', id: 'own', commercialUse: true, webglDelivery: true}, provenance: {method: 'human'}}), /an author/);
  refuses(model({file: '../escape.glb'}), /relative \.glb path/);
  refuses(model({file: 'models/x.gltf'}), /relative \.glb path/);
  refuses(model({format: 'gltf'}), /format must be glb/);
  refuses(model({category: 'finished building'}), /model3d category/);
  refuses(model({id: 'building:Ashford:x'}), /stable key like model:/);
  refuses(model({approval: {status: 'maybe'}}), /approval\.status/);
});

test('performance gates: a tier, and triangles and bytes inside its budget', () => {
  assert.equal(BUDGETS.hero.triangles, 12000); assert.equal(BUDGETS.npc.triangles, 3000);
  refuses(model({tier: 'titan'}), /tier must be one of/);
  refuses(model({tier: undefined}), /tier must be one of/);
  refuses(model({tier: 'hero', triangles: 12001}), /over the hero budget of 12000/);
  refuses(model({tier: 'npc', triangles: 3001}), /over the npc budget of 3000/);
  refuses(model({tier: 'prop', bytes: BUDGETS.prop.bytes + 1}), /over the prop budget/);
  refuses(model({triangles: undefined}), /triangle count/);
  refuses(model({bytes: 0}), /byte size/);
  assert.deepEqual(validateModel3d(model({tier: 'hero', triangles: 12000})), [], 'exactly on budget passes');
});

test('approval gate: only Nicholas, Rowan or Merlin with a date; pending models are never served; tooling cannot approve', () => {
  refuses(model({approval: {status: 'approved', by: 'Claude', date: '2026-12-21'}}), /Nicholas, Rowan or Merlin/);
  refuses(model({approval: {status: 'approved', by: 'Rowan'}}), /Nicholas, Rowan or Merlin and a date/);
  for (const by of ['Nicholas', 'Rowan', 'Merlin']) assert.deepEqual(validateModel3d(model({approval: {status: 'approved', by, date: '2026-12-21'}})), [], by);
  const pending = model({approval: {status: 'pending'}});
  assert.deepEqual(validateModel3d(pending), [], 'a pending record is valid to keep');
  assert.equal(approvedModelRecords({models: [pending]}).length, 0, 'but never approved');
});

test('file gates: the GLB must match its hash, size and triangle count, be glTF 2.0, self-contained and use known extensions only', () => {
  assert.match(verifyModelFile(model(), null, sha256)[0], /missing/);
  assert.match(verifyModelFile(model(), glb(3), sha256)[0], /sha256/);
  const three = glb(3); assert.match(verifyModelFile(model({sha256: sha256(three)}), three, sha256)[0], /bytes|triangles/);
  const lies = glb(3); assert.match(verifyModelFile(model({sha256: sha256(lies), bytes: lies.length}), lies, sha256)[0], /3 triangles, the record says 2/);
  const ext = glb(2, {buffers: [{byteLength: 4, uri: 'https://example.invalid/data.bin'}]}); assert.match(glbStats(ext).error, /self-contained/);
  const img = glb(2, {images: [{uri: 'data:image/png;base64,AAAA'}]}); assert.match(glbStats(img).error, /self-contained/);
  const draco = glb(2, {extensionsRequired: ['KHR_draco_mesh_compression']}); assert.match(glbStats(draco).error, /unsupported extensions/);
  assert.deepEqual(glbStats(glb(2, {extensionsRequired: ['KHR_texture_basisu']})), {triangles: 2, textureBytes: 0, maxTextureEdge: 0});
  assert.match(glbStats(PNG).error, /not a GLB|not a glTF/);
  const bad = Buffer.from(MODEL); bad.writeUInt32LE(1, 4); assert.match(glbStats(bad).error, /glTF 2\.0/);
  const inst = glb(2, {nodes: [{mesh: 0}, {mesh: 0}, {mesh: 0}]}); assert.equal(glbStats(inst).triangles, 6, 'a mesh drawn by three nodes counts three times');
});

test('isolation: models live in their own manifest section; the 2D art path is unchanged and never sees them', () => {
  assert.deepEqual(validateManifest({entries: [art()], models: [model({tier: 'titan'})]}), [], 'the 2D validator ignores the models section, even a bad one');
  assert.ok(validateManifest({entries: [art({file: 'house0.glb'})]}).some(e => /\.png or \.webp/.test(e)), 'a .glb in the 2D entries is still refused by the existing rule');
  assert.deepEqual(Object.keys(approvedOverrides({entries: [art()], models: [model()]})), ['building:Ashford:house:0'], 'models are never 2D overrides');
  const root = mkdtempSync(join(tmpdir(), 'merlin3d-')); mkdirSync(join(root, 'game/models'), {recursive: true});
  writeFileSync(join(root, 'game/house0.png'), PNG); writeFileSync(join(root, 'game/models/mannequin.glb'), MODEL);
  const refused = model({id: 'model:prop:turbo', file: 'models/turbo.glb', provenance: {method: 'human', source: 'TurboSquid', url: 'https://www.turbosquid.com/x'}});
  const unapproved = model({id: 'model:figure:pending', approval: {status: 'pending'}});
  writeFileSync(join(root, 'game-manifest.json'), JSON.stringify({version: 1, entries: [art()], models: [model(), refused, unapproved]}));
  const opts = {repoDir: mkdtempSync(join(tmpdir(), 'empty-')), merlinRoot: root, readFile: (p, e) => readFileSync(p, e), exists: existsSync};
  const lib = loadArtLibrary(opts);
  assert.deepEqual(Object.keys(lib.overrides), ['building:Ashford:house:0'], '2D art loads exactly as before beside a refused model');
  assert.deepEqual(lib.problems, [], 'and the 2D loader does not even look at models');
  assert.ok(![...lib.files.keys()].some(f => f.endsWith('.glb')), 'no model is added to the served 2D files');
  const ml = loadModelLibrary({...opts, hash: sha256});
  assert.deepEqual(Object.keys(ml.models), ['model:figure:mannequin'], 'only the approved, verified model');
  assert.ok(ml.problems.some(p => /TurboSquid/.test(p)));
  writeFileSync(join(root, 'game/models/mannequin.glb'), glb(3));
  const tampered = loadModelLibrary({...opts, hash: sha256});
  assert.deepEqual(tampered.models, {}); assert.ok(tampered.problems.some(p => /sha256/.test(p)));
  const committed = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  assert.deepEqual(validateManifest(committed), [], 'the committed manifest is still valid');
  assert.deepEqual(validateModels(committed), [], 'and has no invalid models');
  assert.deepEqual(loadModelLibrary({repoDir: new URL('..', import.meta.url).pathname.replace(/\/$/, ''), readFile: (p, e) => readFileSync(p, e), exists: existsSync, hash: sha256}).models, {}, 'no model ships today');
});

test('building and environment tiers: #26 LOD0 triangle budgets, with texture budgets for every tier', () => {
  assert.deepEqual(['building-hero', 'building', 'tree', 'hedgerow'].map(t => BUDGETS[t].triangles), [120000, 30000, 40000, 4000]);
  assert.equal(BUDGETS.tree.cinematicOnly, true, 'LOD0 trees are for the Cinematic tier only');
  for (const [t, b] of Object.entries(BUDGETS)) { assert.ok(b.textureBytes > 0 && b.textureBytes <= b.bytes && b.maxTextureEdge > 0 && b.group, t); }
  const gate = model({id: 'model:building:delmont-gatehouse', tier: 'building-hero', triangles: 120000, bytes: 30 * 1024 * 1024, textureBytes: 24 * 1024 * 1024, maxTextureEdge: 4096});
  assert.deepEqual(validateModel3d(gate), [], 'a gatehouse at its LOD0 budget passes');
  refuses(model({tier: 'building-hero', triangles: 120001}), /over the building-hero budget of 120000/);
  refuses(model({tier: 'building', triangles: 30001}), /over the building budget of 30000/);
  refuses(model({tier: 'tree', triangles: 40001}), /over the tree budget of 40000/);
  refuses(model({tier: 'hedgerow', triangles: 4001}), /over the hedgerow budget of 4000/);
  refuses(model({tier: 'npc', textureBytes: BUDGETS.npc.textureBytes + 1}), /texture budget/);
  refuses(model({tier: 'building', maxTextureEdge: 4096}), /4096 px texture is over the building limit of 2048 px/);
  refuses(model({textureBytes: undefined}), /texture byte size/);
  refuses(model({maxTextureEdge: -1}), /largest texture edge/);
});

test('embedded textures are measured from the GLB: bytes and the largest edge (PNG, KTX2, JPEG); unknown formats refused', () => {
  const imgs = [pngOf(512, 256), ktx2Of(1024, 1024), jpegOf(300, 700)], g = glb(2, {}, imgs);
  assert.deepEqual(glbStats(g), {triangles: 2, textureBytes: imgs.reduce((s, b) => s + b.length, 0), maxTextureEdge: 1024});
  const rec = model({tier: 'mount', sha256: sha256(g), bytes: g.length, textureBytes: glbStats(g).textureBytes, maxTextureEdge: 1024});
  assert.deepEqual(validateModel3d(rec), []); assert.deepEqual(verifyModelFile(rec, g, sha256), []);
  assert.match(verifyModelFile({...rec, maxTextureEdge: 512}, g, sha256)[0], /largest texture is 1024 px, the record says 512/);
  assert.match(verifyModelFile({...rec, textureBytes: 1}, g, sha256)[0], /texture bytes/);
  assert.match(glbStats(glb(2, {}, [Buffer.from('RIFFxxxxWEBPVP8 ')])).error, /format not recognised/);
  assert.match(glbStats(glb(2, {images: [{bufferView: 7}]})).error, /no buffer view/);
});
