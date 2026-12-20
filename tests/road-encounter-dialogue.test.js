import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveEncounter} from '../exploration.js';

// Task #5: listening to someone who stops you on arrival must return what they say, so the client can keep the
// conversation in the settlement scene instead of re-rendering the page with nothing shown.
function fixture() {
  return {day: 12, regions: {r: {weather: {condition: 'rain'}}},
    actors: {a: {id: 'a', name: 'Aldwin', alive: true, age: 30, kind: 'player', regionId: 'r'}, n: {id: 'n', name: 'Mara Fenwick', alive: true, age: 40, kind: 'npc', regionId: 'r', professions: {merchant: {active: true}}}},
    exploration: {locations: {a: 'v'}, journeys: {}, encounters: {a: {day: 12, place: 'v', contact: 'n', name: 'Mara Fenwick', kind: 'traveling merchant'}}},
    geography: {places: {v: {id: 'v', name: 'Ashford', type: 'village', region: 'r'}}}};
}

test('listening returns the speaker and what they say, and records the meeting', () => {
  const w = fixture();
  const r = resolveEncounter(w, 'a', 'listen');
  assert.equal(r.name, 'Mara Fenwick'); assert.equal(r.contact, 'n'); assert.equal(r.choice, 'listen');
  assert.ok(r.dialogue.length >= 2, 'a greeting and their errand');
  assert.ok(r.dialogue.every(l => l.startsWith('Mara Fenwick: ')));
  assert.match(r.dialogue.join(' '), /Prices are up/);
  assert.equal(w.exploration.encounters.a, undefined);
  assert.equal(w.actors.a.travelContacts.n.meetings, 1);
});

test('moving on returns no dialogue and still clears the encounter', () => {
  const w = fixture();
  const r = resolveEncounter(w, 'a', 'continue');
  assert.deepEqual(r.dialogue, []); assert.equal(w.exploration.encounters.a, undefined);
});

test('a speaker who has left is reported, not invented', () => {
  const w = fixture(); w.actors.n.regionId = 'elsewhere';
  const r = resolveEncounter(w, 'a', 'listen');
  assert.deepEqual(r.dialogue, ['Mara Fenwick has already gone on their way.']);
});
