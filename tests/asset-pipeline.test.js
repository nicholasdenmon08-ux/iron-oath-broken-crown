// Merlin delivery pipeline: manifest validation, sync from Merlin, and approved-only serving.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateManifest, approvedOverrides, loadArtLibrary, sha256} from '../asset-manifest.js';
import {pull, push} from '../scripts/merlin-sync.mjs';
import {startServer} from './support/isolated-server.mjs';

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const entry = (over = {}) => ({id: 'building:Ashford:house:0', category: 'finished building', use: 'dwelling', kingdom: 'Ashford', provenance: {method: 'human', author: 'Studio artist'}, licence: {name: 'studio-owned', commercialUse: true},
  approval: {status: 'approved', by: 'Nicholas', date: '2026-12-18'}, version: '1', perspective: '2:1 dimetric isometric', format: 'png', file: 'house0.png', sha256: sha256(PNG), dimensions: {width: 1, height: 1}, anchor: [0, 0], footprintCells: [4, 3], ...over});
const merlinRoot = entries => { const d = mkdtempSync(join(tmpdir(), 'merlin-')); mkdirSync(join(d, 'game')); writeFileSync(join(d, 'game', 'house0.png'), PNG); writeFileSync(join(d, 'game-manifest.json'), JSON.stringify({version: 1, entries})); return d; };

test('manifest rules: approval needs who, when and commercial rights; AI art needs its prompt; duplicates refused', () => {
  assert.deepEqual(validateManifest({entries: [entry()]}), []);
  assert.ok(validateManifest({entries: [entry({approval: {status: 'approved'}})]}).some(e => /who approved/.test(e)));
  assert.ok(validateManifest({entries: [entry({licence: {name: 'x', commercialUse: false}})]}).some(e => /commercial/.test(e)));
  assert.ok(validateManifest({entries: [entry({provenance: {method: 'ai-generated'}})]}).some(e => /prompt/.test(e)));
  assert.ok(validateManifest({entries: [entry(), entry({id: 'building:Ashford:house:1'})]}).some(e => /duplicate/.test(e)));
  assert.equal(Object.keys(approvedOverrides({entries: [entry(), entry({id: 'building:Ashford:house:1', approval: {status: 'pending'}, sha256: 'a'.repeat(64)})]})).length, 1);
  const committed = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  assert.deepEqual(validateManifest(committed), [], 'the committed manifest is valid');
});

test('sync pulls only art approved by an authorized reviewer (Nicholas, Rowan or Merlin by owner delegation), hash-verified art and preserves existing decisions', () => {
  const repo = mkdtempSync(join(tmpdir(), 'repo-')); mkdirSync(join(repo, 'assets'), {recursive: true}); mkdirSync(join(repo, 'coordination'));
  const kept = {...entry({id: 'sheet:all:kept', file: undefined, sha256: undefined, dimensions: undefined, anchor: undefined})}; writeFileSync(join(repo, 'assets/manifest.json'), JSON.stringify({entries: [kept]}));
  const ok = pull(merlinRoot([entry()]), repo); assert.equal(ok.pulled, 1); assert.deepEqual(ok.refused, []);
  const man = JSON.parse(readFileSync(join(repo, 'assets/manifest.json'))); assert.deepEqual(man.entries.map(e => e.id).sort(), ['building:Ashford:house:0', 'sheet:all:kept']);
  assert.ok(existsSync(join(repo, 'assets/art/house0.png')));
  assert.match(pull(merlinRoot([entry({approval: {status: 'approved', by: 'Someone else', date: '2026-12-18'}})]), repo).refused[0], /not approved by an authorized reviewer/);
  assert.match(pull(merlinRoot([entry({approval: {status: 'pending', by: 'Rowan', date: '2026-12-18'}})]), repo).refused[0], /not approved/);
  assert.match(pull(merlinRoot([entry({sha256: 'b'.repeat(64)})]), repo).refused[0], /sha256/);
  writeFileSync(join(repo, 'coordination/merlin-requests.json'), JSON.stringify({requests: [{id: 'tree:Ashford:oak:*:*', priority: 'P0'}]}));
  const out = mkdtempSync(join(tmpdir(), 'mq-')); assert.equal(push(out, repo).requests, 1); assert.equal(JSON.parse(readFileSync(join(out, 'requests.json'))).requests[0].id, 'tree:Ashford:oak:*:*');
});

test('art library refuses tampered files and the server serves approved art only', {timeout: 120000}, async () => {
  const root = merlinRoot([entry(), entry({id: 'building:Ashford:house:1', file: 'missing.png', sha256: 'c'.repeat(64)})]);
  const lib = loadArtLibrary({repoDir: mkdtempSync(join(tmpdir(), 'empty-')), merlinRoot: root, readFile: (p, e) => readFileSync(p, e), exists: existsSync});
  assert.deepEqual(Object.keys(lib.overrides), ['building:Ashford:house:0']); assert.ok(lib.problems.some(p => /missing/.test(p)));
  assert.deepEqual(lib.overrides['building:Ashford:house:0'].footprint, [4, 3], 'family variants carry their footprint, so art is never stretched onto another size');
  const srv = await startServer({MERLIN_ART_ROOT: root});
  try {
    const o = await (await fetch(srv.base + '/assets/overrides.json')).json();
    assert.deepEqual(Object.keys(o), ['building:Ashford:house:0']);
    const img = await fetch(srv.base + o['building:Ashford:house:0'].url); assert.equal(img.status, 200); assert.equal(sha256(Buffer.from(await img.arrayBuffer())), sha256(PNG));
    for (const bad of ['/assets/art/missing.png', '/assets/art/..%2Fgame-manifest.json', '/assets/art/house0.png%00']) assert.equal((await fetch(srv.base + bad)).status, 404, bad);
  } finally { await srv.stop(); }
});
