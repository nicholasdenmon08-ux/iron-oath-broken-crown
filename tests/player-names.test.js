// Lane qa32 (2026-12-21): player-chosen names were an unfiltered free-text channel that other players read
// (characters, dynasties, descendants, businesses, institutions, pets). Reproduced on a local QA server: /join
// accepted "Visit www.example.com", "@handle", "call me 5551234567" and markup as a character name. The
// free-text lock (AGENTS.md) now covers names: contact details, links and markup are refused; ordinary names pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {nameRefusal} from '../player-names.js';
import {seedWorld} from '../world.js';
import {register} from '../safety.js';
import {ensureHouse} from '../life.js';
import {createDescendant} from '../dynasty.js';
import {enterpriseAction} from '../enterprise.js';
import {householdAction} from '../household.js';

const BAD = ['Visit www.example.com', 'Ser Aldric @handle', 'mail me a@b.co', 'call me 5551234567', 'Rowan 555-1234', '<b>Ser</b>', 'https://x', 'Ser\u0007Bell',
  'add me on discord', 'snap kidfinder', 'Lord example.gg'];
const GOOD = ['Ser Aldric McCray', 'Anselm Vosper', "Jeanne d'Arc", 'Henry VIII', 'Mary-Kate O\'Neil', 'Bashir al-Ayn', 'Óðinn Ásgeirsson', 'Zhang Wei 张伟', 'House 12', 'Sir Rowan Peregrine', 'St. Brigid'];

test('names with contact details, links or markup are refused; ordinary names pass', () => {
  for (const n of BAD) assert.ok(nameRefusal(n), 'refused: ' + n);
  for (const n of GOOD) assert.equal(nameRefusal(n), null, 'allowed: ' + n);
});

test('descendants, businesses and pets apply the same rule', () => {
  const w = seedWorld(600);
  w.actors.a = {id: 'a', name: 'a', kind: 'player', alive: true, age: 30, gold: 5000, food: 100, realm: 'Yamamah', regionId: 'region-0', parentIds: []};
  register(w, 'a', 'unknown', 'a'); ensureHouse(w, 'a');
  assert.throws(() => createDescendant(w, 'a', 'Find me at www.example.com', 'a'), /contact details/);
  assert.ok(createDescendant(w, 'a', 'Edmund', 'a'));
  assert.throws(() => enterpriseAction(w, 'a', {action: 'found', name: 'Text me 5551234567'}), /contact details/);
  assert.equal(w.actors.a.gold, 5000, 'a refused founding costs nothing');
  assert.ok(enterpriseAction(w, 'a', {action: 'found', name: 'House of A'}));
  assert.throws(() => householdAction(w, 'a', {action: 'adopt', species: 'cat', name: '@catfinder'}), /contact details/);
  householdAction(w, 'a', {action: 'adopt', species: 'cat', name: 'Ash'});
});

test('/join refuses contact details in a character or dynasty name and admits an ordinary name', {timeout: 120000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-names-')); let child;
  const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const port = l.address().port; await new Promise(r => l.close(r));
  const base = 'http://127.0.0.1:' + port;
  const call = async (path, body) => { const res = await fetch(base + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); return {status: res.status, data: await res.json()}; };
  try {
    child = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'names-world-secret-0123456789', OPERATOR_SECRET: 'names-operator-secret-0123456789abcdef', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}, stdio: ['ignore', 'ignore', 'pipe']});
    for (let i = 0; i < 300; i++) { try { await fetch(base + '/'); break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const bad = await call('/join', {name: 'Visit www.example.com', homeland: 'region-0'});
    assert.equal(bad.status, 400); assert.match(bad.data.error, /contact details/);
    const badDynasty = await call('/join', {name: 'Edmund', dynasty: 'call me 5551234567', homeland: 'region-0'});
    assert.equal(badDynasty.status, 400); assert.match(badDynasty.data.error, /contact details/);
    const ok = await call('/join', {name: 'Edmund', dynasty: 'Thornvale', homeland: 'region-0'});
    assert.equal(ok.status, 200); assert.ok(ok.data.token);
  } finally { if (child && child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }
});
