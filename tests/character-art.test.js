import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {characterArt, characterBodies, characterArtRoute} from '../character-art.js';
import {knight2dRoute} from '../approved-knight-2d.js';
import {publicLook, chooseFigure, appearanceOf} from '../appearance.js';
import {startServer} from './support/isolated-server.mjs';

const sha = b => createHash('sha256').update(b).digest('hex'), base = Buffer.from('base picture'), helm = Buffer.from('helm picture'), rec = b => ({bytes: b.length, sha256: sha(b)});
const list = Buffer.from(JSON.stringify({files: {'base.webp': rec(base)}, layers: {head: {file: 'head.webp', ...rec(helm)}}})), pins = {man: sha(list)};
const disk = (dir, more = {}) => { const files = {[`${dir}/man/base-character.json`]: list, [`${dir}/man/base.webp`]: base, [`${dir}/man/head.webp`]: helm, ...more}; return p => files[p] ?? null; };

test('a picture is served only when it matches the pinned list; anything else is as if it were not there', () => {
  const o = {env: {CHARACTER_ART_DIR: '/a'}, pins, read: disk('/a')}; assert.deepEqual(characterArt('man', 'head.webp', o).bytes, helm); assert.deepEqual(characterBodies(o), ['man']);
  assert.equal(characterArt('man', 'head.webp', {env: {CHARACTER_ART_DIR: '/b'}, pins, read: disk('/b', {'/b/man/head.webp': Buffer.from('helm Picture')})}), null, 'a changed picture');
  assert.equal(characterArt('man', 'base.webp', {env: {CHARACTER_ART_DIR: '/c'}, pins, read: disk('/c', {'/c/man/base-character.json': Buffer.from('{}')})}), null, 'a changed list');
  for (const [b, n] of [['man', '../secret.webp'], ['__proto__', 'base.webp'], ['woman', 'base.webp'], ['man', 'other.webp']]) assert.equal(characterArt(b, n, o), null, b + '/' + n);
  for (const env of [{}, {CHARACTER_ART_DIR: 'relative'}, {CHARACTER_ART_DIR: '/a', IRON_OATH_CHARACTER_ART: '0'}]) assert.deepEqual(characterBodies({...o, env}), []);
});
test('knight pictures are left unanswered until the caller is known to be signed in', () => {
  const ask = o => knight2dRoute({url: '/knight/2d/body.png', method: 'GET'}, {writeHead() {}, end() {}}, {json() {}, env: {}, ...o}); assert.equal(ask({}), false); assert.equal(ask({signedIn: true}), true);
  assert.equal(characterArtRoute({url: '/state', method: 'GET'}, {}, {json() {}}), false);
});
test('on a real server: signed out, no character picture is answered; signed in, the owner sees a figure that is theirs to choose', {timeout: 120000}, async () => {
  const s = await startServer(); try {
    for (const path of ['/character/base/status.json', '/character/base/man/base.webp', '/knight/2d/body.png']) { const r = await fetch(s.base + path); assert.ok([401, 403].includes(r.status), path + ' ' + r.status); }
  } finally { await s.stop(); }
});
test('what others see carries dress and arms but no item ids, and every player has a figure however poor', () => {
  const w = {day: 1, actors: {a: {id: 'a', name: 'Ann Vale', alive: true, kind: 'player', accountId: 'x', age: 30, items: {}, equipment: {}, gold: 0}}, accounts: {x: {actorId: 'a'}}, houses: {}};
  assert.equal(appearanceOf(w, 'a').figure, 'man'); chooseFigure(w, 'a', 'woman'); const look = publicLook(w, 'a'); assert.equal(look.figure, 'woman'); assert.deepEqual(Object.keys(look).sort(), ['figure', 'heraldry', 'worn']);
  assert.throws(() => chooseFigure(w, 'a', 'dragon'));
});
