import test from 'node:test';
import assert from 'node:assert/strict';
import {story, inWords} from '../story.js';
const w = {regions: {r1: {name: 'Ashford'}, r2: {name: 'Veyr'}}, actors: {
  me: {id: 'me', name: 'Ada', renown: 3, service_record: [{day: 40, employer: 'The Mill', profession: 'soldier', ended: 'completed'}],
    companies: {spear: {name: 'The Ford Spears', honours: [{day: 5, title: 'the ford', result: 'defeat', men: 30, lost: 8}, {day: 9, title: 'the hill', result: 'victory', men: 22, lost: 2}]}},
    fallenCompanies: [{name: 'The Old Bows', ended: 2, last: 'the pass', fought: 1}]},
  wed: {id: 'wed', name: 'Bren'}},
  chronicles: {events: [{day: 12, type: 'war-declared', actor: 'me', name: 'Ada', related: [], to: 'r2', cause: 'for old injuries'},
    {day: 13, type: 'army-marched', actor: 'me', name: 'Ada', related: []}, {day: 14, type: 'marriage', actor: 'wed', name: 'Bren', related: ['me']},
    {day: 15, type: 'war-declared', actor: 'wed', name: 'Bren', related: [], to: 'r1'}]}};

test('the story is made of what happened to this character, in words, newest first, without routine or codes', () => {
  const s = story(w, 'me'), text = s.lines.map(l => l.text);
  assert.deepEqual(s.lines.map(l => l.day), [40, 14, 12, 9, 5, 2]); assert.equal(s.renown, 3);
  assert.ok(text.includes('You declared war on Veyr, for old injuries.')); assert.ok(text.includes('You married Bren.')); assert.ok(text.includes('The Ford Spears won the hill, losing 2 of 22.'));
  assert.ok(!text.some(t => /war-declared|army-marched|undefined/.test(t)));
  assert.deepEqual(inWords(w, w.chronicles.events.slice(1, 2), 'me'), []);
});

test('a concealed heir is not named by anyone else\'s story', () => {
  const hid = {...w, protectedHeirs: {h: {heir: 'wed', parent: 'x', guardian: 'y', status: 'protected'}}};
  assert.ok(!story(hid, 'me').lines.some(l => /Bren/.test(l.text))); assert.equal(inWords(hid, w.chronicles.events, 'me').some(l => /Bren/.test(l.text)), false);
});
