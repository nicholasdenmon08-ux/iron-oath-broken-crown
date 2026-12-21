// Lane #27b item 1 (and lane #21's finding): the approach dialogue and the conversation access line showed the
// registry label ("Ashford inhabitant 95 is a fellow citizen...") instead of the person's display name
// (npc-identity.js displayName, which every other view uses). Privacy rules are unchanged: minors and concealed
// heirs are still refused without any name, and are never chosen as road contacts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {conversationAccess} from '../conversation-access.js';
import {residenceOf} from '../settlement-view.js';
import {explorationMap, resolveEncounter} from '../exploration.js';
import {liveActivity, peopleInSight} from '../atlas-live.js';
import {displayName, isRegistryName} from '../npc-identity.js';

const LABEL = /\b[A-Z][a-z]+ (inhabitant|citizen) \d+\b/;
const CASTLE = 'region-5-p0-c0-f0-fort';
function world() {
  const w = seedWorld(600); w.day = 15;
  const me = w.actors['p1'] = {id: 'p1', name: 'Player One', kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, gold: 300, food: 100, soldiers: 0, trust: {}, inventory: {}, army: {}, parentIds: []};
  (w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {}; w.exploration.encounters ??= {}; w.exploration.locations[me.id] = CASTLE;
  const npc = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && a.realm === 'Westmark' && a.regionId === 'region-5' && a.age >= 25 && a.age < 60 && isRegistryName(a.name) && !w.fealty?.[a.id]);
  return {w, me, npc};
}

test('the conversation access line names the person, never the registry label', () => {
  const {w, me, npc} = world();
  assert.ok(npc, 'a registry-labelled Westmark adult exists'); assert.match(npc.name, LABEL);
  const r = conversationAccess(w, me.id, npc.id, {residence: residenceOf});
  assert.equal(r.allowed, true);
  assert.ok(r.reason.startsWith(displayName(w, npc) + ' '), r.reason);
  assert.doesNotMatch(r.reason, LABEL);
  // a foreigner refused by the trust gate is also named properly
  const far = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && a.realm === 'Ashford' && a.age >= 25 && isRegistryName(a.name));
  far.trust = {[me.id]: 0}; far.relationships = {[me.id]: {trust: 0}};
  const f = conversationAccess(w, me.id, far.id, {residence: residenceOf});
  assert.equal(f.code, 'trust'); assert.ok(f.reason.startsWith(displayName(w, far) + ' is wary'), f.reason); assert.doesNotMatch(f.reason, LABEL);
});

test('PRIVACY: minors and concealed heirs are still refused with no name at all', () => {
  const {w, me, npc} = world();
  const shown = displayName(w, npc);
  w.protectedHeirs = {h: {heir: npc.id, parent: 'delmont', guardian: 'mccray', status: 'protected'}};
  const h = conversationAccess(w, me.id, npc.id, {residence: residenceOf});
  assert.deepEqual(h, {allowed: false, tier: 'refused', code: 'unavailable', reason: 'Conversation unavailable'});
  delete w.protectedHeirs; npc.age = 12;
  const m = conversationAccess(w, me.id, npc.id, {residence: residenceOf});
  assert.equal(m.code, 'minor'); assert.ok(!JSON.stringify(m).includes(shown) && !JSON.stringify(m).includes(npc.name));
});

test('the road encounter (approach) shows and speaks with the display name', () => {
  const {w, me, npc} = world();
  w.exploration.encounters[me.id] = {day: w.day, place: CASTLE, contact: npc.id, name: npc.name, kind: 'roadside pilgrim'};
  const shown = displayName(w, npc);
  const map = explorationMap(w, me.id);
  assert.equal(map.encounter.name, shown); assert.equal(map.encounter.contact, npc.id);
  assert.equal(w.exploration.encounters[me.id].name, npc.name, 'the stored record is not rewritten (saves untouched)');
  for (const c of map.contacts) assert.doesNotMatch(c.name, LABEL);
  const out = resolveEncounter(w, me.id, 'listen');
  assert.equal(out.name, shown);
  assert.ok(out.dialogue.some(l => l.startsWith(shown + ': ')), out.dialogue.join(' | '));
  assert.doesNotMatch(JSON.stringify(out), LABEL);
  // someone who has gone on: still named properly
  w.exploration.encounters[me.id] = {day: w.day, place: CASTLE, contact: npc.id, name: npc.name, kind: 'roadside pilgrim'};
  npc.regionId = 'region-0';
  const gone = resolveEncounter(w, me.id, 'continue');
  assert.equal(gone.name, shown);
});

test('the atlas names people and travellers by display name; minors and concealed heirs stay unnamed', () => {
  const {w, me} = world();
  const live = liveActivity(w, me.id, {now: Date.now()});
  assert.doesNotMatch(JSON.stringify(live.items ?? []), LABEL);
  assert.doesNotMatch(JSON.stringify((live.people ?? []).map(p => p.name)), LABEL);
  const {people} = peopleInSight(w, me.id);
  for (const p of people) if (p.actorId) { const a = w.actors[p.actorId]; assert.ok(a.age >= 18); assert.equal(p.name, displayName(w, a)); }
});
