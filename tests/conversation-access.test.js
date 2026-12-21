// Lane #22 increment 1: owner canon A (own-realm conversation) and B (lordship and rank), 2026-12-20.
// One server decision, conversationAccess (conversation-access.js), enforced by tavernConversation and shown by
// the settlement view. Safety rules (minors, concealed heirs, player and Rowan consent) are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {conversationAccess, privilegedAccess, PRIVILEGED_TRUST, TALK_TRUST, UNREST_REFUSE, LOYALTY_REFUSE} from '../conversation-access.js';
import {settlementView, residenceOf} from '../settlement-view.js';
import {tavernConversation, conversationConsent} from '../social-memory.js';
import {relationshipAction, FRIEND_TRUST, INTRODUCER_TRUST} from '../relationships.js';

const CASTLE = 'region-5-p0-c0-f0-fort';
const opts = {residence: residenceOf};
const access = (w, a, b) => conversationAccess(w, a, b, opts);
function setTrust(w, from, to, t) {
  const a = w.actors[from]; a.trust = {...(typeof a.trust === 'object' ? a.trust : {}), [to]: t};
  (a.relationships ??= {})[to] = {...(a.relationships[to] ?? {}), trust: t}; if (a.travelContacts?.[to]) a.travelContacts[to].trust = t;
}
function player(w, id, extra = {}) {
  w.actors[id] = {id, name: 'Player ' + id, kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, gold: 300, food: 100, soldiers: 0, trust: {}, inventory: {}, army: {}, parentIds: [], ...extra};
  (w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {}; w.exploration.locations[id] = CASTLE;
  return w.actors[id];
}
function world() {
  const w = seedWorld(600); w.day = 15;
  const me = player(w, 'p-commoner'), lord = player(w, 'p-lord', {rank: 3});
  // an ordinary Westmark adult (not a noble, not a seat holder)
  const npc = Object.values(w.actors).find(a => a.kind === 'npc' && a.realm === 'Westmark' && a.regionId === 'region-5' && (a.rank ?? 0) <= 1 && a.age >= 25 && a.age < 60 && !w.fealty?.[a.id]);
  for (const id of [me.id, lord.id]) setTrust(w, npc.id, id, 5);
  w.regions['region-5'].unrest = 20;
  return {w, me, lord, npc};
}
const holdHome = (w, lordId, npc) => { const home = residenceOf(w, npc); w.geography.places[home].owner = lordId; return home; };

test('a low-trust loyal citizen of your own realm talks with you (canon A)', () => {
  const {w, me, npc} = world();
  const r = access(w, me.id, npc.id);
  assert.equal(r.allowed, true); assert.equal(r.relation, 'citizen'); assert.equal(r.tier, 'guarded'); assert.equal(r.needed, null, 'no trust minimum');
  assert.match(r.reason, /fellow citizen of Westmark/);
  // enforced by the server path too, at Castle Delmont, with a Westmark knight who barely trusts you
  setTrust(w, 'mccray', me.id, 5);
  const c = tavernConversation(w, me.id, 'mccray');
  assert.equal(c.access.tier, 'guarded'); assert.ok(c.dialogue.length >= 1);
  // and the settlement view shows the same decision and reason
  const p = settlementView(w, me.id, CASTLE, {hour: 10}).people.find(x => x.id === 'mccray');
  assert.equal(p.talk.allowed, true); assert.equal(p.talk.today, true);
});

test('unrest that is about you refuses, with a reason; unrelated unrest does not', () => {
  const {w, me, lord, npc} = world();
  holdHome(w, lord.id, npc); w.regions['region-5'].unrest = UNREST_REFUSE + 8;
  const r = access(w, lord.id, npc.id);
  assert.equal(r.allowed, false); assert.equal(r.code, 'unrest'); assert.match(r.reason, /Unrest in Westmark runs high \(78\), and you hold authority here/);
  // the same unrest, a commoner with no authority there: still talks, and is told it is not about them
  const c = access(w, me.id, npc.id);
  assert.equal(c.allowed, true); assert.match(c.reason, /does not hold you to blame/);
  // unrest in a region the lord rules elsewhere is unrelated to a calm Westmark
  w.regions['region-5'].unrest = 10; w.geography.places[residenceOf(w, npc)].owner = 'delmont';
  w.regions['region-1'].unrest = 95; w.regions['region-1'].owner = lord.id;
  const d = access(w, lord.id, npc.id);
  assert.equal(d.allowed, true); assert.notEqual(d.code, 'unrest');
  // enforced on the server path: a lord ruling troubled Westmark is refused at their own castle
  w.regions['region-5'].unrest = 85; w.regions['region-5'].owner = lord.id; setTrust(w, 'mccray', lord.id, 90);
  assert.throws(() => tavernConversation(w, lord.id, 'mccray'), /Unrest in Westmark runs high/);
});

test('a foreigner meets the trust gate', () => {
  const {w, me, npc} = world();
  me.realm = 'Ashford';
  let r = access(w, me.id, npc.id);
  assert.equal(r.allowed, false); assert.equal(r.code, 'trust'); assert.equal(r.needed, TALK_TRUST); assert.match(r.reason, /wary of you/);
  setTrust(w, npc.id, me.id, 30); r = access(w, me.id, npc.id);
  assert.equal(r.allowed, true); assert.equal(r.relation, 'foreign'); assert.equal(r.tier, 'guarded');
  // presence is not citizenship: a foreign visitor living under your roof is not your subject
  const {w: w2, lord, npc: n2} = world(); holdHome(w2, lord.id, n2); n2.realm = 'Ashford';
  assert.notEqual(access(w2, lord.id, n2.id).relation, 'subject');
});

test('privileged requests keep their trust gates, for citizens and for lords alike', () => {
  const {w, me, lord, npc} = world();
  const r = access(w, me.id, npc.id);
  assert.equal(r.allowed, true);
  for (const k of ['favour', 'secret', 'sensitive', 'recruit', 'friendship', 'employ', 'introduction', 'audience']) assert.equal(r.privileged[k].allowed, false, k);
  assert.equal(r.privileged.petition.allowed, false, 'a commoner hears no petitions');
  // the existing systems still refuse: friendship needs FRIEND_TRUST whatever conversation allows
  assert.throws(() => relationshipAction(w, me.id, {action: 'befriend', other: npc.id}), /does not know you well enough/);
  // their rightful lord gets official business, not confidences
  holdHome(w, lord.id, npc);
  const l = access(w, lord.id, npc.id);
  assert.equal(l.tier, 'official'); assert.equal(l.privileged.petition.allowed, true); assert.equal(l.privileged.lawfulRequest.allowed, true);
  for (const k of ['favour', 'secret', 'sensitive', 'recruit', 'friendship']) assert.equal(l.privileged[k].allowed, false, k);
  assert.match(l.privileged.secret.reason, /does not make you their confidant/);
  assert.throws(() => relationshipAction(w, lord.id, {action: 'befriend', other: npc.id}), /does not know you well enough/);
  assert.equal(privilegedAccess(w, lord.id, npc.id, 'secret', opts).allowed, false);
  setTrust(w, npc.id, lord.id, 72); assert.equal(privilegedAccess(w, lord.id, npc.id, 'secret', opts).allowed, true, 'earned by trust');
  // the mirrored values stay in step with the systems that act on them
  assert.equal(PRIVILEGED_TRUST.friendship, FRIEND_TRUST); assert.equal(PRIVILEGED_TRUST.introduction, INTRODUCER_TRUST);
  assert.equal(PRIVILEGED_TRUST.employ, Number(/MIN_TRUST = (\d+)/.exec(readFileSync(new URL('../employment.js', import.meta.url), 'utf8'))[1]));
  assert.match(readFileSync(new URL('../intelligence.js', import.meta.url), 'utf8'), />=50\?'accept':'decline'/);
  assert.equal(PRIVILEGED_TRUST.recruit, 50);
});

test('the same person speaks differently to a commoner and to their rightful lord', () => {
  const {w, me, lord, npc} = world();
  const before = access(w, lord.id, npc.id), commoner = access(w, me.id, npc.id);
  assert.equal(before.relation, 'citizen'); assert.equal(commoner.relation, 'citizen');
  for (const [route, grant] of [['holding', () => holdHome(w, lord.id, npc)], ['oath', () => { w.fealty[npc.id] = {lord: lord.id, loyalty: 60, arrears: 0, lastDay: w.day, tribute: 0}; }]]) {
    grant();
    const r = access(w, lord.id, npc.id), c = access(w, me.id, npc.id);
    assert.equal(r.allowed, true, route); assert.equal(r.relation, 'subject'); assert.equal(r.tier, 'official'); assert.equal(r.address, 'my liege');
    assert.match(r.reason, /acknowledges you as their lord/);
    assert.ok(r.deference > c.deference, 'more deference to their lord');
    assert.equal(c.relation, 'citizen'); assert.equal(c.tier, 'guarded'); assert.equal(c.privileged.petition.allowed, false);
  }
  // a ruler is addressed as such
  w.regions['region-5'].owner = lord.id; assert.equal(access(w, lord.id, npc.id).address, 'Your Grace');
});

test('a rebel or aggrieved subject refuses their lord, but not a commoner', () => {
  const {w, me, lord, npc} = world();
  holdHome(w, lord.id, npc); npc.rebelAgainst = lord.id;
  const r = access(w, lord.id, npc.id);
  assert.equal(r.allowed, false); assert.equal(r.code, 'rebel'); assert.match(r.reason, /renounced your authority/);
  assert.equal(access(w, me.id, npc.id).allowed, true, 'rebellion against someone else is unrelated to you');
  delete npc.rebelAgainst;
  w.fealty[npc.id] = {lord: lord.id, loyalty: 20, grievances: 3, arrears: 0, lastDay: w.day, tribute: 0};
  const g = access(w, lord.id, npc.id);
  assert.equal(g.allowed, false); assert.equal(g.code, 'grievance'); assert.match(g.reason, /grievances/);
  // a personal rival is not refused: they talk, guarded (owner, 2026-12-20), at any trust; confidences stay gated
  delete w.fealty[npc.id]; w.geography.places[residenceOf(w, npc)].owner = 'delmont';
  npc.relationships[me.id].bond = 'rival';
  for (const t of [5, 80]) {
    setTrust(w, npc.id, me.id, t); const r = access(w, me.id, npc.id);
    assert.equal(r.allowed, true); assert.equal(r.tier, 'guarded'); assert.equal(r.rival, true); assert.match(r.reason, /rival/);
  }
  assert.equal(access(w, me.id, npc.id).privileged.secret.allowed, true, 'trust 80 still earns a confidence; rivalry only sets the tone');
  setTrust(w, npc.id, me.id, 5); assert.equal(access(w, me.id, npc.id).privileged.favour.allowed, false);
});

test('enemy parley: rebels and enemies at war refuse below trust 60 and parley, guarded, from 60', () => {
  const {w, lord, npc} = world();
  holdHome(w, lord.id, npc); npc.rebelAgainst = lord.id;
  setTrust(w, npc.id, lord.id, 59); assert.equal(access(w, lord.id, npc.id).code, 'rebel');
  setTrust(w, npc.id, lord.id, 60);
  let r = access(w, lord.id, npc.id);
  assert.equal(r.allowed, true); assert.equal(r.tier, 'guarded'); assert.equal(r.code, 'parley'); assert.equal(r.privileged.petition.allowed, false, 'a rebel brings no petitions');
  // war between realms: the same threshold, for citizen and lord alike
  const fl = Object.values(w.actors).find(a => a.kind === 'npc' && a.realm === 'Ashford' && a.age >= 18);
  w.treaties = {...(w.treaties ?? {}), 'region-1:region-5': 'war'};
  setTrust(w, fl.id, lord.id, 59); assert.equal(access(w, lord.id, fl.id).code, 'war');
  setTrust(w, fl.id, lord.id, 60); r = access(w, lord.id, fl.id);
  assert.equal(r.code, 'parley'); assert.equal(r.tier, 'guarded'); assert.match(r.reason, /at war, but .* parley/);
});

test('loyalty (provisional 25) and unrest (provisional 70) close a lord\u2019s own lands; legitimacy is the record', () => {
  const {w, me, lord, npc} = world();
  holdHome(w, lord.id, npc); const r = w.regions['region-5'];
  r.loyalty = LOYALTY_REFUSE + 1; let a = access(w, lord.id, npc.id); assert.equal(a.tier, 'official');
  const high = (r.loyalty = 90, access(w, lord.id, npc.id).deference), low = (r.loyalty = 30, access(w, lord.id, npc.id).deference);
  assert.ok(high > low, 'loyal lands show more deference');
  r.loyalty = LOYALTY_REFUSE; a = access(w, lord.id, npc.id);
  assert.equal(a.allowed, false); assert.equal(a.code, 'loyalty'); assert.match(a.reason, /Loyalty in Westmark has fallen to 25/);
  assert.equal(access(w, me.id, npc.id).allowed, true, 'disloyalty to a lord is not about a commoner');
  r.loyalty = 65; r.unrest = UNREST_REFUSE - 1; assert.equal(access(w, lord.id, npc.id).allowed, true);
  r.unrest = UNREST_REFUSE; assert.equal(access(w, lord.id, npc.id).code, 'unrest');
});

test('a foreign lord: trust gate, rank register, and war closes the door', () => {
  const {w, me, lord} = world();
  const fl = Object.values(w.actors).find(a => a.kind === 'npc' && a.realm === 'Ashford' && a.rank >= 3 && a.age >= 18);
  setTrust(w, fl.id, me.id, 10); setTrust(w, fl.id, lord.id, 40);
  let r = access(w, me.id, fl.id);
  assert.equal(r.relation, 'foreign-lord'); assert.equal(r.allowed, false); assert.equal(r.code, 'trust');
  r = access(w, lord.id, fl.id);
  assert.equal(r.allowed, true); assert.equal(r.address, 'my peer from abroad'); assert.equal(r.privileged.audience.allowed, false, 'no automatic audience abroad');
  w.treaties = {...(w.treaties ?? {}), 'region-1:region-5': 'war'};
  r = access(w, lord.id, fl.id);
  assert.equal(r.allowed, false); assert.equal(r.code, 'war'); assert.match(r.reason, /at war/);
});

test('your own superior lord speaks with you at any trust, and grants an audience, not secrets', () => {
  const {w, me} = world();
  w.fealty[me.id] = {lord: 'delmont', loyalty: 70, arrears: 0, lastDay: w.day, tribute: 0};
  setTrust(w, 'delmont', me.id, 5);
  const r = access(w, me.id, 'delmont');
  assert.equal(r.allowed, true); assert.equal(r.relation, 'liege'); assert.equal(r.tier, 'conversation');
  assert.match(r.reason, /is your lord \(you are sworn to them by oath\)/);
  assert.equal(r.privileged.audience.allowed, true); assert.equal(r.privileged.secret.allowed, false); assert.equal(r.privileged.petition.allowed, false);
  assert.ok(r.deference < 50, 'a lord owes their vassal no deference');
  // a fellow noble of the realm
  me.rank = 3; delete w.fealty[me.id];
  const n = access(w, me.id, 'mccray'); assert.equal(n.relation, 'fellow-noble'); assert.equal(n.privileged.audience.allowed, true);
});

test('SAFETY: minors, unknown ages, concealed heirs and consent are unchanged', () => {
  const {w, me, lord, npc} = world();
  const child = Object.values(w.actors).find(a => a.alive && a.age < 18) ?? Object.assign(npc, {age: 12});
  holdHome(w, lord.id, child); child.realm = 'Westmark';
  for (const v of [me.id, lord.id]) { const r = access(w, v, child.id); assert.equal(r.allowed, false); assert.equal(r.code, 'minor'); assert.equal(r.relation, undefined, 'nothing about a minor is disclosed'); }
  const {w: w2, me: m2, npc: n2} = world();
  m2.age = 15; assert.equal(access(w2, m2.id, n2.id).code, 'minor', 'a minor player cannot converse with an adult');
  m2.age = 30; n2.provisionalAge = true; assert.equal(access(w2, m2.id, n2.id).code, 'minor', 'an age not yet established is treated as a minor');
  delete n2.provisionalAge;
  // a concealed heir is indistinguishable from nobody, even to their would-be lord
  w2.protectedHeirs = {h: {heir: n2.id, parent: 'delmont', guardian: 'mccray', status: 'protected'}};
  const h = access(w2, m2.id, n2.id);
  assert.deepEqual(h, {allowed: false, tier: 'refused', code: 'unavailable', reason: 'Conversation unavailable'});
  assert.equal(access(w2, 'mccray', n2.id).allowed !== undefined, true, 'their guardian is not refused as unavailable');
  assert.notEqual(access(w2, 'mccray', n2.id).code, 'unavailable');
  assert.ok(!settlementView(w2, m2.id, residenceOf(w2, n2), {hour: 10}).people.some(p => p.id === n2.id), 'still not listed');
  // players and Rowan: realm and rank never compel them; consent and the trust gate stay
  const {w: w3, me: m3, lord: l3} = world();
  m3.rank = 0; w3.geography.places[CASTLE].owner = l3.id;
  assert.equal(access(w3, l3.id, m3.id).code, 'consent', 'a player in your holding is asked, not commanded');
  setTrust(w3, m3.id, l3.id, 5); assert.equal(access(w3, l3.id, m3.id).allowed, false);
  setTrust(w3, m3.id, l3.id, 60); assert.throws(() => tavernConversation(w3, l3.id, m3.id), /consent/);
  conversationConsent(w3, m3.id, l3.id, true); assert.equal(tavernConversation(w3, l3.id, m3.id).access.code, 'consent');
  w3.actors.rowan.realm = 'Westmark'; assert.equal(access(w3, m3.id, 'rowan').code, 'consent', 'Rowan keeps his own consent');
  // choice-based only: the route takes an id, never text (no free text before age assurance)
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(server, /case '\/tavern-conversation':reply=tavernConversation\(w,id,body\.other\)/);
});
