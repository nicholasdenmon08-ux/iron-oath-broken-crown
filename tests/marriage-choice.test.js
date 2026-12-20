import test from 'node:test';
import assert from 'node:assert/strict';
import {familyTick, chooseSpouse} from '../autonomy.js';

const npc = (id, extra = {}) => ({id, name: id, kind: 'npc', alive: true, age: 30, realm: 'A', regionId: 'r1', rank: 0, ambition: 'wealth', parentIds: [], gold: 10, food: 10, soldiers: 0, ...extra});
const world = actors => ({day: 1, journal: [], regions: {r1: {id: 'r1', foodSupply: 100, foodDemand: 10}, r2: {id: 'r2', foodSupply: 100, foodDemand: 10}}, actors: Object.fromEntries(actors.map(a => [a.id, a]))});

test('spouse choice: not simply the first listed; same region, similar age and unrelated', () => {
  const w = world([npc('far', {regionId: 'r2'}), npc('old', {age: 70}), npc('sib', {parentIds: ['p']}), npc('me', {parentIds: ['p'], ambition: 'family'}), npc('near', {age: 35})]);
  const adults = Object.values(w.actors);
  assert.equal(chooseSpouse(w, 'secret-for-tests-1', w.actors.me, adults).id, 'near');
});

test('nobles prefer a noble match; a political marriage binds the two families in trust', () => {
  const w = world([npc('commoner'), npc('lordP', {age: 55, rank: 4}), npc('heir', {rank: 3, ambition: 'family', parentIds: []}), npc('lady', {rank: 3, parentIds: ['lordP']})]);
  let day = 0;
  while (!w.actors.heir.spouse && day < 3000) { w.day = ++day; familyTick(w, 'secret-for-tests-1'); }
  assert.equal(w.actors.heir.spouse, 'lady');
  assert.equal(w.journal.find(e => e.actor === 'heir').event, 'political marriage');
  assert.ok(w.actors.heir.trust.lordP > 50 && w.actors.lordP.trust.heir > 50, 'the houses are bound');
});

test('a commoner whose aim is family standing looks first for a local partner of higher rank', () => {
  const w = world([npc('peer1'), npc('peer2'), npc('peer3'), npc('knight', {rank: 2}), npc('me', {ambition: 'family'})]);
  const adults = Object.values(w.actors);
  w.actors.me.intentions = {aim: {goal: 'standing'}};
  for (let d = 1; d <= 20; d++) { w.day = d; assert.equal(chooseSpouse(w, 'secret-for-tests-1', w.actors.me, adults).id, 'knight'); }
  w.actors.me.intentions = {};
  const picks = new Set(); for (let d = 1; d <= 20; d++) { w.day = d; picks.add(chooseSpouse(w, 'secret-for-tests-1', w.actors.me, adults).id); }
  assert.ok(picks.has('peer1') || picks.has('peer2') || picks.has('peer3'), 'without the aim, the commoner\'s ordinary preference applies');
});
