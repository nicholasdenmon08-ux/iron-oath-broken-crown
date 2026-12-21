// Lane #35 QA fixtures (Rowan's request): a fresh phone-conversation success path and a repeat-refusal path.
// Both drive the route the phone UI calls (settlement-client.js speakButton: POST /tavern-conversation {other})
// on an isolated server (temporary world file, RUN_CLOCK=no, loopback only; never a live save).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startServer} from './support/isolated-server.mjs';
import {seedWorld} from '../world.js';
import {tavernConversation} from '../social-memory.js';
import {society} from '../society-common.js';
import {isRegistryName} from '../npc-identity.js';

const LABEL = /\b(inhabitant|citizen) \d+\b/;
const HOME = 'region-2'; // Northreach: a new character starts in a city where an adult citizen is about by day

// A new adult character, standing in their home town, and an adult NPC there who will talk with them.
async function arrive(srv, name) {
  const t = await srv.join(name, HOME);
  const me = (await srv.call('/state', {token: t})).data.actor;
  assert.ok(me.age >= 18, 'the player is an adult');
  const town = (await srv.call('/exploration', {token: t})).data.town;
  assert.equal((await srv.call('/personal-travel', {token: t, body: {destination: town}})).status, 200);
  const view = (await srv.call('/settlement?place=' + encodeURIComponent(town), {token: t})).data;
  assert.equal(view.viewer.present, true, 'standing in the town');
  const npc = view.people.find(p => p.kind === 'npc' && p.present && !p.requiresConsent && p.talk?.allowed && p.talk.today === false);
  assert.ok(npc, 'fixture: an adult NPC who is present and willing to talk: ' + JSON.stringify(view.people.map(p => [p.id, p.present, p.talk?.code])));
  return {t, me, town, npc};
}
const stateOf = async (srv, t) => { const s = (await srv.call('/state', {token: t})).data; return {actor: s.actor, actionJournal: s.actionJournal, localContacts: s.localContacts, notices: s.notices}; };

test('the phone route is the conversation handler', () => {
  assert.match(readFileSync(new URL('../settlement-client.js', import.meta.url), 'utf8'), /api\('\/tavern-conversation', \{other: p\.id\}\)/);
  assert.match(readFileSync(new URL('../server.js', import.meta.url), 'utf8'), /case '\/tavern-conversation':reply=tavernConversation\(w,id,body\.other\)/);
});

test('HTTP fixture: an adult player and a present, willing adult NPC converse through the phone route', {timeout: 180000}, async () => {
  const srv = await startServer({RUN_CLOCK: 'no'});
  try {
    const {t, npc, town} = await arrive(srv, 'Phone Fixture');
    assert.doesNotMatch(npc.name, LABEL, 'the town view shows a name, not a registry label');
    const r = await srv.call('/tavern-conversation', {token: t, body: {other: npc.id}});
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const out = r.data.result;
    assert.equal(out.other, npc.id); assert.equal(out.name, npc.name, 'the same name the town view shows');
    assert.ok(Array.isArray(out.dialogue) && out.dialogue.length >= 1, 'they speak');
    assert.doesNotMatch(JSON.stringify(out), LABEL, 'no registry label anywhere in the reply');
    assert.equal(out.access.tier === 'refused', false);
    // the outcome persists: the town view now records today's talk
    const after = (await srv.call('/settlement?place=' + encodeURIComponent(town), {token: t})).data;
    assert.equal(after.people.find(p => p.id === npc.id)?.talk?.today, true, 'remembered as talked with today');
  } finally { await srv.stop(); }
});

test('HTTP fixture: the same disallowed request twice is refused both times, identically, with nothing changed', {timeout: 180000}, async () => {
  const srv = await startServer({RUN_CLOCK: 'no'});
  try {
    const {t, npc} = await arrive(srv, 'Repeat Fixture');
    assert.equal((await srv.call('/tavern-conversation', {token: t, body: {other: npc.id}})).status, 200);
    // three disallowed requests: talking again today, someone far away, and nobody at all
    for (const other of [npc.id, 'delmont', 'npc-2-999999']) {
      const before = await stateOf(srv, t);
      const first = await srv.call('/tavern-conversation', {token: t, body: {other}});
      const second = await srv.call('/tavern-conversation', {token: t, body: {other}});
      assert.equal(first.status, 400, other + ': ' + JSON.stringify(first.data)); assert.equal(second.status, first.status);
      assert.deepEqual(second.data, first.data, other + ': the repeat says exactly what the first said, no more');
      assert.deepEqual(Object.keys(first.data), ['error'], 'a refusal carries only its reason');
      assert.doesNotMatch(first.data.error, LABEL);
      assert.deepEqual(await stateOf(srv, t), before, other + ': state unchanged');
    }
  } finally { await srv.stop(); }
});

test('in-process fixture: a minor target is refused twice the same way, naming nobody, with the world unchanged', () => {
  const w = seedWorld(600); w.day = 15; society(w);
  w.actors.me = {id: 'me', name: 'Player Me', kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, gold: 300, food: 100, soldiers: 0, trust: {}, inventory: {}, army: {}, parentIds: []};
  (w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {}; w.exploration.locations.me = 'region-5-p0-c0-f0-fort';
  const kid = w.actors['npc-5-73']; assert.ok(isRegistryName(kid.name)); kid.age = 11; // present at the castle by day
  const before = structuredClone(w), errors = [];
  for (let i = 0; i < 2; i++) try { tavernConversation(w, 'me', kid.id); assert.fail('refused'); } catch (e) { errors.push(e.message); }
  assert.equal(errors[0], 'Conversations with minors are not available'); assert.equal(errors[1], errors[0]);
  assert.deepEqual(w, before, 'no state changed by either refusal');
});
