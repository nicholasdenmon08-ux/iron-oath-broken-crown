import test from 'node:test';
import assert from 'node:assert/strict';
import {depthTick, crownsAtWar} from '../world-depth.js';

// Caravan canon (Nicholas, 2026-12-20): regular armies may intercept a caravan only while their crown is at active
// war with the caravan's crown. Neutral, friendly and third-party caravans are protected. Enforced server-side.
function world(treaties = {}) {
  return {day: 10, treaties,
    regions: {a1: {id: 'a1', realm: 'Ashford', neighbors: ['b1']}, b1: {id: 'b1', realm: 'Westmark', neighbors: ['a1', 'c1']}, c1: {id: 'c1', realm: 'Valewood', neighbors: ['b1']}},
    actors: {sender: {id: 'sender', alive: true, realm: 'Ashford', regionId: 'a1'}, receiver: {id: 'receiver', alive: true, realm: 'Ashford', regionId: 'a1'},
      army: {id: 'army', alive: true, realm: 'Westmark', regionId: 'b1', soldiers: 50}},
    greatHouses: {convoys: {cv: {sender: 'sender', receiver: 'receiver', from: 'a1', to: 'b1', due: 9, units: {infantry: 40}}}}};
}
// One leg is travelled per day; run enough seeded days for a 50% intercept to show if it is allowed.
const losses = treaties => { let lost = 0; for (let i = 0; i < 40; i++) { const w = world(treaties); w.day = 10; depthTick(w, 'seed-' + i); w.day = 11; depthTick(w, 'seed-' + i); lost += w.greatHouses.convoys.cv.intercepted ?? 0; } return lost; };

test('an army whose crown is at war with the caravan sender\'s crown may intercept', () => {
  assert.ok(losses({'a1:b1': 'war'}) > 0);
});

test('at peace (no war recorded) an army never intercepts', () => {
  assert.equal(losses({}), 0);
  assert.equal(losses({'a1:b1': 'peace'}), 0);
});

test('a neutral third party: an army at war with someone else never intercepts this caravan', () => {
  assert.equal(losses({'b1:c1': 'war'}), 0);
});

test('a peace treaty ends interception at once', () => {
  const w = world({'a1:b1': 'war'}); assert.equal(crownsAtWar(w, 'Westmark', 'Ashford'), true);
  w.treaties['a1:b1'] = 'peace'; assert.equal(crownsAtWar(w, 'Westmark', 'Ashford'), false);
});

test('an army never intercepts its own crown\'s caravan', () => {
  const w = world({'a1:b1': 'war'}); assert.equal(crownsAtWar(w, 'Ashford', 'Ashford'), false);
});

test('a neutral crown\'s caravan departing a warring region is not intercepted (old rule keyed on the region)', () => {
  const t = {'a1:b1': 'war'}; let lost = 0;
  for (let i = 0; i < 40; i++) { const w = world(t); w.actors.sender.realm = 'Valewood'; w.day = 10; depthTick(w, 's' + i); w.day = 11; depthTick(w, 's' + i); lost += w.greatHouses.convoys.cv.intercepted ?? 0; }
  assert.equal(lost, 0);
});
