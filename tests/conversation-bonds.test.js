// Lane #22 increment 3: owner canon D. Reciprocal sharing builds lasting bonds (conversation-bonds.js), with
// separate dimensions on existing records, recall in later conversations, anti-farming and safety.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {tavernConversation, shareInConversation, respondInConversation} from '../social-memory.js';
import {bondOf, SHARE_CAP, SHARE_TRUST_CAP, NEUTRAL} from '../conversation-bonds.js';
import {relationshipAction} from '../relationships.js';

const CASTLE = 'region-5-p0-c0-f0-fort';
function world() {
  const w = seedWorld(600); w.day = 20;
  w.actors.pp = {id: 'pp', name: 'Old Ashdown', kind: 'npc', alive: false, age: 70, realm: 'Westmark', regionId: 'region-5', parentIds: [], trust: {}};
  w.actors.p = {id: 'p', name: 'Wren Ashdown', kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, trust: {}, inventory: {}, army: {}, parentIds: ['pp'], gold: 300, food: 100, soldiers: 0,
    travelJournal: [{day: 12, kind: 'journey', place: 'region-0-p0-c0'}]};
  w.actors.kid = {id: 'kid', name: 'Pip Ashdown', kind: 'player', alive: true, age: 0, realm: 'Westmark', regionId: 'region-5', parentIds: ['p'], trust: {}};
  if (!w.geography.places['region-0-p0-c0']) w.actors.p.travelJournal = [{day: 12, kind: 'journey', place: Object.keys(w.geography.places).find(k => k.startsWith('region-0-'))}];
  w.chronicles = {known: {}, serial: 4, initialized: true, events: [
    {id: 1, day: 10, type: 'birth', actor: 'kid', name: 'Pip Ashdown', related: ['p']},
    {id: 2, day: 15, type: 'death', actor: 'pp', name: 'Old Ashdown', related: []},
    {id: 3, day: 8, type: 'marriage', actor: 'mccray', name: 'Ser Aldric McCray', related: ['npc-5-30']},
  ]};
  w.exploration = {locations: {p: CASTLE}, journeys: {}};
  const mc = w.actors.mccray; mc.personality = {}; mc.trust = {p: 50};
  return w;
}
const talk = (w, other = 'mccray') => tavernConversation(w, 'p', other, {hour: 10});
const share = (w, intent, about, other = 'mccray') => shareInConversation(w, 'p', {other, intent, about});

test('sharing a true family milestone builds affection and trust, and they remember it', () => {
  const w = world(), r = talk(w);
  const opts = r.share.map(o => o.about);
  assert.ok(opts.includes('chronicle:1') && opts.includes('chronicle:2'), 'real facts offered: ' + opts);
  assert.ok(r.share.every(o => !/Pip/.test(o.label)), 'a minor is never named');
  const before = bondOf(w.actors.mccray, 'p'); assert.equal(before.affection, NEUTRAL);
  const s = share(w, 'family', 'chronicle:1');
  assert.equal(s.status, 'shared'); assert.ok(s.changes.affection > 0 && s.changes.trust > 0);
  assert.ok(bondOf(w.actors.mccray, 'p').affection > before.affection);
  assert.ok(bondOf(w.actors.mccray, 'p').familiarity > before.familiarity, 'what they know of you adds familiarity');
  assert.equal(w.actors.mccray.relationships.p.remembered[0].key, 'chronicle:1');
  // separate dimensions: an achievement-free history share moves respect, not only affection
  const h = share(w, 'history', r.share.find(o => o.intent === 'history').about);
  assert.ok(h.changes.respect > 0);
  // next day they bring it up themselves, without names
  w.day = 21; const next = talk(w).dialogue.join('\n');
  assert.match(next, /little one|new child|journey to|go back to/);
  assert.doesNotMatch(next, /Pip/);
});

test('reciprocity: they tell you something true of their own; sympathy and attention help', () => {
  const w = world(); talk(w);
  const s = share(w, 'family', 'chronicle:1');
  assert.ok(s.reciprocal, 'trust 50 is enough for a family milestone'); assert.match(s.lines.join(' '), /marriage in my family, on day 8/);
  assert.deepEqual(s.reciprocal.responses.map(x => x.response), ['empathise', 'ask', 'change', 'make-light']);
  const a0 = bondOf(w.actors.mccray, 'p').affection;
  const r = respondInConversation(w, 'p', {other: 'mccray', response: 'empathise'});
  assert.equal(r.status, 'answered'); assert.ok(bondOf(w.actors.mccray, 'p').affection > a0);
  assert.throws(() => respondInConversation(w, 'p', {other: 'mccray', response: 'empathise'}), /nothing to answer/);
  // grief is told only to someone they trust more (60)
  const w2 = world(); w2.chronicles.events.push({id: 4, day: 9, type: 'death', actor: 'npc-5-40', name: 'x', related: []}); w2.actors['npc-5-40'].parentIds = ['mccray'];
  w2.chronicles.events = w2.chronicles.events.filter(e => e.id !== 3); talk(w2);
  assert.equal(share(w2, 'grief', 'chronicle:2').reciprocal, null, 'not at trust 50');
});

test('insensitive responses hurt: making light of a loss costs affection and trust', () => {
  const w = world(); w.actors.mccray.trust = {p: 80}; w.actors.mccray.relationships = {p: {trust: 80}};
  w.chronicles.events = [{id: 2, day: 15, type: 'death', actor: 'pp', name: 'x', related: []}, {id: 5, day: 9, type: 'death', actor: 'npc-5-41', name: 'y', related: []}];
  w.actors['npc-5-41'].parentIds = ['mccray']; w.actors['npc-5-41'].alive = false;
  talk(w); const s = share(w, 'grief', 'chronicle:2');
  assert.equal(s.reciprocal?.kind, 'grief');
  const before = {...bondOf(w.actors.mccray, 'p')}, t0 = w.actors.mccray.relationships.p.trust;
  const r = respondInConversation(w, 'p', {other: 'mccray', response: 'make-light'});
  assert.equal(r.status, 'hurt'); assert.ok(r.changes.affection < 0 && r.changes.trust < 0);
  assert.ok(bondOf(w.actors.mccray, 'p').affection < before.affection); assert.ok(w.actors.mccray.relationships.p.trust < t0);
});

test('anti-farming: a fact counts once, two shares a day, shrinking gains, and caps', () => {
  const w = world(); talk(w);
  const first = share(w, 'family', 'chronicle:1');
  const again = share(w, 'family', 'chronicle:1');
  assert.equal(again.status, 'known'); assert.deepEqual(again.changes, {});
  share(w, 'grief', 'chronicle:2');
  const third = w.actors.p.travelJournal[0]; assert.throws(() => share(w, 'history', 'journey:' + third.day + ':' + third.place), /heard enough for one day/);
  // a fact that is not yours, or invented, is refused
  assert.throws(() => share(w, 'family', 'chronicle:3'), /not something you can share/);
  assert.throws(() => share(w, 'achievement', 'mission:nope'), /not something you can share/);
  // the next day the same kind of share is worth less (diminishing over seven days)
  w.day = 21; talk(w); const later = share(w, 'history', 'journey:' + third.day + ':' + third.place);
  assert.ok((later.changes.affection ?? 0) <= 1 && (first.changes.affection ?? 0) >= 2);
  // caps: sharing alone never lifts affection above SHARE_CAP nor trust by more than SHARE_TRUST_CAP
  const w2 = world(), mc = w2.actors.mccray;
  for (let i = 0; i < 80; i++) w2.chronicles.events.push({id: 100 + i, day: 1, type: 'marriage', actor: 'p', name: 'p', related: ['npc-5-' + (100 + i)]});
  for (let d = 30; d < 120; d++) { w2.day = d; talk(w2); for (let k = 0; k < 2; k++) { try { const opt = shareOptionsFor(w2); if (opt) share(w2, opt.intent, opt.about); } catch {} } }
  assert.ok(mc.relationships.p.remembered.length >= 20, 'the loop really shared');
  assert.ok(bondOf(mc, 'p').affection < 40, 'farming daily for three months barely moves affection: ' + bondOf(mc, 'p').affection);
  // the ceiling itself: one step below the cap, a fresh share stops exactly at it
  const w3 = world(); w3.actors.mccray.relationships = {p: {trust: 50, affection: SHARE_CAP - 1}}; talk(w3); share(w3, 'family', 'chronicle:1');
  assert.equal(bondOf(w3.actors.mccray, 'p').affection, SHARE_CAP);
  w3.actors.mccray.relationships.p.affection = SHARE_CAP + 10; share(w3, 'grief', 'chronicle:2');
  assert.equal(bondOf(w3.actors.mccray, 'p').affection, SHARE_CAP + 10, 'sharing never adds above the cap (other systems may)');
  assert.ok((mc.relationships.p.sharingTrust ?? 0) <= SHARE_TRUST_CAP);
  // and no friendship, courtship or loyalty follows automatically
  assert.notEqual(mc.relationships.p.bond, 'friend'); assert.equal(w2.fealty.p, undefined);
});
function shareOptionsFor(w) { const known = new Set((w.actors.mccray.relationships?.p?.remembered ?? []).map(x => x.key)); const e = w.chronicles.events.find(e => e.actor === 'p' && !known.has('chronicle:' + e.id)); return e && {intent: 'family', about: 'chronicle:' + e.id}; }

test('context matters: a guarded listener gains less; a confiding friend shares their own news unasked', () => {
  const w = world(); w.actors.p.realm = 'Westmark'; w.actors.mccray.trust = {p: 10}; w.actors.mccray.relationships = {p: {trust: 10}};
  const r = talk(w); assert.equal(r.access.tier, 'guarded');
  const g = share(w, 'grief', 'chronicle:2');
  assert.ok((g.changes.affection ?? 0) <= 2, 'half the warmth when guarded'); assert.equal(g.reciprocal, null);
  // fond and trusting: their own milestones since you last met come up without asking (no shareLifeNews needed)
  const w2 = world(), mc = w2.actors.mccray; mc.trust = {p: 70}; mc.relationships = {p: {trust: 70, affection: 35}};
  mc.travelContacts = {p: {meetings: 3, lastDay: 5, trust: 70}}; w2.actors.p.travelContacts = {mccray: {meetings: 3, lastDay: 5, trust: 70}};
  const r2 = talk(w2);
  assert.ok(r2.news.some(n => n.type === 'marriage' && n.day === 8)); assert.ok(r2.news.every(n => !('name' in n)), 'no names in news');
  mc.relationships.p.affection = 20; w2.day = 21; assert.deepEqual(talk(w2).news, [], 'not to someone they are not fond of');
});

test('SAFETY: concealed heirs, minors, players and Rowan; choice-based routes only', () => {
  const w = world();
  // a child who is a concealed heir is never offered, nor told of, nor in news
  w.protectedHeirs = {h: {heir: 'kid', parent: 'p', guardian: 'p', status: 'protected'}};
  const r = talk(w);
  assert.ok(!r.share.some(o => o.about === 'chronicle:1'), 'the concealed heir\u2019s birth is not offered');
  assert.throws(() => share(w, 'family', 'chronicle:1'), /not something you can share/);
  // sharing needs a conversation today with an autonomous adult NPC: never a player, never Rowan
  const w2 = world();
  assert.throws(() => share(w2, 'family', 'chronicle:1'), /Speak with/);
  w2.actors.q = {...w2.actors.p, id: 'q', name: 'Other Player', parentIds: [], travelJournal: []}; w2.exploration.locations.q = CASTLE;
  assert.throws(() => shareInConversation(w2, 'p', {other: 'q', intent: 'family', about: 'chronicle:1'}), /not other players/);
  assert.throws(() => shareInConversation(w2, 'p', {other: 'rowan', intent: 'family', about: 'chronicle:1'}), /not other players/);
  // minors: a minor cannot share (they cannot converse with adults at all)
  const w3 = world(); w3.actors.p.age = 15; assert.throws(() => talk(w3), /minors/); assert.throws(() => share(w3, 'family', 'chronicle:1'), /minors|not other players|Speak with/);
  // the server passes only whitelisted ids: no free text
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(server, /case '\/conversation-share':reply=shareInConversation\(w,id,\{other:body\.other,intent:body\.intent,about:body\.about\}\)/);
  assert.match(server, /case '\/conversation-respond':reply=respondInConversation\(w,id,\{other:body\.other,response:body\.response\}\)/);
  // sharing does not open privileged doors: friendship still needs its own trust
  const w4 = world(); w4.actors.mccray.trust = {p: 30}; w4.actors.mccray.relationships = {p: {trust: 30}}; talk(w4); share(w4, 'family', 'chronicle:1');
  assert.throws(() => relationshipAction(w4, 'p', {action: 'befriend', other: 'mccray'}), /does not know you well enough/);
});
