// Lane #35: player-facing refusals and result strings never show a registry label ("Ashford inhabitant 98",
// "Westmark citizen 412"). They use the same display name every view shows (npc-identity.js displayName), the
// stored name is untouched, a refused action changes nothing, and minors and concealed heirs get no more
// identity in a refusal than before (none).
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {displayName, isRegistryName} from '../npc-identity.js';
import {relationshipAction} from '../relationships.js';
import {tavernConversation} from '../social-memory.js';
import {shareWith} from '../conversation-bonds.js';
import {residenceOf} from '../settlement-view.js';
import {employmentEligibility, resolveEmployer, TERMS, duties} from '../employment.js';
import {mentorshipEligibility} from '../mentorship.js';
import {professions} from '../professions.js';
import {society} from '../society-common.js';

const LABEL = /\b(inhabitant|citizen) \d+\b/;
const CASTLE = 'region-5-p0-c0-f0-fort';
const PRESENT = 'npc-5-73'; // "Westmark inhabitant 74": a registry-labelled adult who is at Castle Delmont by day

function world() {
  const w = seedWorld(600); w.day = 15;
  w.actors.me = {id: 'me', name: 'Player Me', kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, gold: 300, food: 100, soldiers: 0, trust: {}, inventory: {}, army: {}, parentIds: []};
  (w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {}; w.exploration.locations.me = CASTLE;
  society(w); // the society store is created on first use; create it up front so snapshots compare game state only
  const local = Object.values(w.actors).filter(a => a.kind === 'npc' && a.alive && a.regionId === 'region-5' && a.age >= 18 && isRegistryName(a.name) && a.id !== PRESENT);
  const far = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && a.regionId === 'region-1' && a.age >= 18 && isRegistryName(a.name));
  assert.ok(isRegistryName(w.actors[PRESENT].name) && local.length >= 3 && far, 'fixture: registry-labelled adults exist');
  return {w, me: w.actors.me, local, far};
}
const setTrust = (w, from, to, t) => { const a = w.actors[from]; a.trust = {...(typeof a.trust === 'object' ? a.trust : {}), [to]: t}; (a.relationships ??= {})[to] = {...(a.relationships[to] ?? {}), trust: t}; };
function refusal(fn) { try { fn(); } catch (e) { return e; } assert.fail('expected a refusal'); }
// A refusal for a registry-named person names them by display name, never by label, and changes nothing.
function namesThem(w, fn, people) {
  const before = structuredClone(w), stored = people.map(p => p.name);
  const e = refusal(fn);
  assert.doesNotMatch(e.message, LABEL, e.message);
  for (const p of people) assert.ok(e.message.includes(displayName(w, p)), `"${e.message}" names ${displayName(w, p)}`);
  assert.deepEqual(people.map(p => w.actors[p.id].name), stored, 'stored names unchanged');
  assert.deepEqual(w, before, 'a refusal changes no state');
  return e;
}

test('gift refusal ("already given ... a gift today") uses the display name, not the registry label', () => {
  const {w, local: [b]} = world();
  assert.match(b.name, LABEL);
  assert.equal(relationshipAction(w, 'me', {action: 'gift', other: b.id, gold: 1}).status, 'given');
  const e = namesThem(w, () => relationshipAction(w, 'me', {action: 'gift', other: b.id, gold: 1}), [b]);
  assert.equal(e.code, 'rested'); assert.equal(e.message, `You have already given ${displayName(w, b)} a gift today`);
  // a rival's refusal too
  b.relationships = {...(b.relationships ?? {}), me: {...(b.relationships?.me ?? {}), bond: 'rival'}};
  w.day += 1;
  assert.match(namesThem(w, () => relationshipAction(w, 'me', {action: 'gift', other: b.id, gold: 1}), [b]).message, /will not accept gifts from a rival/);
});

test('befriend and introduce refusals use display names', () => {
  const {w, local: [b, c, d], far} = world();
  for (const x of [b, c, d]) setTrust(w, x.id, 'me', 0);
  assert.match(namesThem(w, () => relationshipAction(w, 'me', {action: 'befriend', other: b.id}), [b]).message, /does not know you well enough yet/);
  assert.match(namesThem(w, () => relationshipAction(w, 'me', {action: 'befriend', other: far.id}), [far]).message, /is not nearby/);
  assert.match(namesThem(w, () => relationshipAction(w, 'me', {action: 'introduce', other: c.id, to: d.id}), [c]).message, /does not trust you enough to accept your introduction/);
  for (const x of [c, d]) setTrust(w, x.id, 'me', 90);
  (c.relationships ??= {})[d.id] = {...(c.relationships[d.id] ?? {}), bond: 'rival'};
  assert.match(namesThem(w, () => relationshipAction(w, 'me', {action: 'introduce', other: c.id, to: d.id}), [c, d]).message, /are rivals/);
});

test('conversation refusals (not here, already caught up, speak first) use display names', () => {
  const {w, local} = world();
  const p = w.actors[PRESENT];
  const away = local.find(a => residenceOf(w, a) !== CASTLE && !w.travel?.[a.id]);
  assert.match(namesThem(w, () => tavernConversation(w, 'me', away.id), [away]).message, /is not here/);
  assert.match(namesThem(w, () => shareWith(w, 'me', p.id, {intent: 'history', about: 'x'}, {residence: residenceOf}), [p]).message, /^Speak with .* first$/);
  const ok = tavernConversation(w, 'me', p.id);
  assert.equal(ok.name, displayName(w, p)); assert.doesNotMatch(JSON.stringify(ok.dialogue), LABEL);
  assert.match(namesThem(w, () => tavernConversation(w, 'me', p.id), [p]).message, /already caught up with/);
});

test('employment and mentorship eligibility reasons use display names', () => {
  const {w, local: [t, m]} = world();
  const p = Object.keys(professions).find(k => !t.professions?.[k]?.active && duties(k).length);
  const reasons = employmentEligibility(w, {type: 'household', id: 'me'}, t.id, {profession: p, duty: duties(p)[0].id, wage: 5, term: TERMS[0]});
  assert.ok(reasons.some(r => r.code === 'skill'), JSON.stringify(reasons));
  for (const r of reasons) assert.doesNotMatch(r.text, LABEL, r.text);
  assert.ok(reasons.find(r => r.code === 'skill').text.startsWith(displayName(w, t) + ' '));
  assert.equal(resolveEmployer(w, {type: 'household', id: m.id}).name, displayName(w, m) + "'s household");
  const mr = mentorshipEligibility(w, m.id, t.id, p);
  assert.ok(mr.some(r => r.code === 'skill'));
  for (const r of mr) assert.doesNotMatch(r.text, LABEL, r.text);
  assert.equal(t.name, w.actors[t.id].name); assert.match(t.name, LABEL, 'stored registry name kept');
});

test('minors and concealed heirs: refusals carry no name at all, label or display, and change nothing', () => {
  const {w, local: [kid, heir]} = world();
  kid.age = 12;
  heir.age = 25; (w.protectedHeirs ??= {})[heir.id] = {heir: heir.id, parent: 'someone-else', guardian: 'someone-else', status: 'protected'};
  for (const [who, action] of [[kid, () => relationshipAction(w, 'me', {action: 'gift', other: kid.id, gold: 1})],
    [kid, () => relationshipAction(w, 'me', {action: 'befriend', other: kid.id})],
    [kid, () => tavernConversation(w, 'me', kid.id)],
    [heir, () => relationshipAction(w, 'me', {action: 'gift', other: heir.id, gold: 1})],
    [heir, () => tavernConversation(w, 'me', heir.id)]]) {
    const before = structuredClone(w), first = refusal(action), second = refusal(action);
    assert.equal(second.message, first.message, 'a repeat is refused identically');
    for (const e of [first, second]) {
      assert.doesNotMatch(e.message, LABEL); assert.ok(!e.message.includes(displayName(w, who)), e.message);
      assert.ok(!e.message.includes(who.id), e.message);
    }
    assert.deepEqual(w, before);
  }
});
