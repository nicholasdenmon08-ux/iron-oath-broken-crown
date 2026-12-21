// Lane #22 increment 2: owner canon C. A compositional, state-grounded, authored dialogue grammar with seeded
// variation and recent-utterance suppression (dialogue-grammar.js, social-memory.js speak/dialogueContext),
// and its measurement (scripts/dialogue-variety.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {composeDialogue, enumerateSlots, remember, fingerprint, SAID, HEARD} from '../dialogue-grammar.js';
import {tavernConversation, dialogueContext} from '../social-memory.js';
import {conversationAccess} from '../conversation-access.js';
import {residenceOf} from '../settlement-view.js';
import {contextsFor, countReachable, normalize} from '../scripts/dialogue-variety.mjs';

const CASTLE = 'region-5-p0-c0-f0-fort';
function world() {
  const w = seedWorld(600); w.day = 15;
  w.actors.p = {id: 'p', name: 'Wren Ashdown', kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, trust: {}, inventory: {}, army: {}, parentIds: []};
  w.exploration = {locations: {p: CASTLE}, journeys: {}};
  return w;
}
const ctxFor = (w, other = 'mccray', o = {}) => {
  const access = conversationAccess(w, 'p', other, {residence: residenceOf}), town = residenceOf(w, w.actors[other]);
  return dialogueContext(w, w.actors.p, w.actors[other], {access, place: w.geography.places[town], town, hour: 10, first: false, daysSince: 3, ...o});
};
const strings = c => enumerateSlots(c).flatMap(s => [...s.strings]).filter(Boolean);

test('deterministic: the same moment gives the same words; another day gives other words', () => {
  const w = world(), c = ctxFor(w);
  assert.deepEqual(composeDialogue(c).lines, composeDialogue(c).lines);
  const days = new Set(); for (let d = 0; d < 20; d++) days.add(composeDialogue({...c, day: d}).lines.join('\n'));
  assert.ok(days.size >= 18, 'varied across days: ' + days.size);
});

test('every line is complete, attributed and authored: no unfilled holes, no placeholders', () => {
  const w = world();
  for (const weather of ['clear', 'rain', 'fog', 'snow', 'storm', 'drought']) for (const hour of [2, 7, 10, 13, 16, 20]) {
    w.regions['region-5'].weather.condition = weather;
    for (const c of [ctxFor(w, 'mccray', {hour}), ctxFor(w, 'delmont', {hour, first: true})]) {
      for (const s of strings(c)) { assert.doesNotMatch(s, /\{|\}|§|undefined|null|NaN/, s); assert.match(s, /^[A-Z].*[.?!]$/, s); }
      for (const l of composeDialogue(c).lines) assert.ok(l.startsWith(c.name + ': '), l);
    }
  }
});

test('coherence: only what is true is said (weather, war, unrest, oaths, work, register)', () => {
  const w = world(); const r = w.regions['region-5'];
  r.weather.condition = 'clear'; r.unrest = 5; w.treaties = {};
  let all = strings(ctxFor(w)).join('\n');
  assert.doesNotMatch(all, /rain|snow|fog|storm|thunder|drought/i, 'no weather that is not happening');
  assert.doesNotMatch(all, /the war|soldiers on every road/i, 'no war in peace');
  assert.doesNotMatch(all, /angry|grumbling/i, 'no anger in a calm region');
  assert.match(all, /sworn to Lord Delmont|Lord Delmont is my lord|oath to Lord Delmont/, 'McCray\u2019s real oath');
  r.weather.condition = 'snow'; r.unrest = 80; w.treaties = {'region-1:region-5': 'war'};
  all = strings(ctxFor(w)).join('\n');
  assert.match(all, /snow/i); assert.match(all, /war/i); assert.match(all, /angry|anger/i);
  // nobody without a sworn lord claims one; nobody talks of a trade they do not have
  const plain = Object.values(w.actors).find(a => a.kind === 'npc' && a.realm === 'Westmark' && a.regionId === 'region-5' && a.age >= 18 && !w.fealty[a.id] && !Object.values(a.professions ?? {}).some(v => v?.active));
  const pc = ctxFor(w, plain.id); assert.equal(pc.lord, null); assert.equal(pc.profession, null);
  assert.doesNotMatch(strings(pc).join('\n'), /sworn to|my lord,|my bench|trade keeps me|work as a/);
  // register: their lord is addressed as such, a stranger never as \"my liege\"
  w.geography.places[residenceOf(w, w.actors.mccray)].owner = 'p'; r.unrest = 10;
  const lord = ctxFor(w); assert.equal(lord.register, 'subject');
  assert.ok(enumerateSlots(lord)[0].strings.size > 0 && [...enumerateSlots(lord)[0].strings].every(s => /my liege|your honour/.test(s)));
  w.geography.places[residenceOf(w, w.actors.mccray)].owner = 'delmont'; w.actors.p.realm = 'Ashford'; w.actors.mccray.trust = {p: 60};
  assert.doesNotMatch([...enumerateSlots(ctxFor(w))[0].strings].join('\n'), /my liege|Your Grace/);
});

test('suppression: talking every day for 60 days, no topic line repeats within 30 days; rings stay small', () => {
  const w = world(); const base = ctxFor(w); let mem = {said: [], heard: []}; const seen = [];
  for (let d = 0; d < 60; d++) {
    const r = composeDialogue({...base, day: d, meeting: d, daysSince: 1}, mem);
    mem = {said: remember(mem.said, r.used, SAID), heard: remember(mem.heard, r.used, HEARD)};
    for (const l of r.lines.slice(1)) { const prior = seen.find(x => x.l === l && x.d > d - 30); assert.ok(!prior, 'day ' + d + ' repeats day ' + prior?.d + ': ' + l); }
    for (const l of r.lines) seen.push({l, d});
  }
  assert.ok(mem.said.length <= SAID && mem.heard.length <= HEARD);
  // the live path stores fingerprints, not text, on the actors
  const w2 = world();
  for (let d = 15; d < 25; d++) { w2.day = d; tavernConversation(w2, 'p', 'mccray', {hour: 10}); }
  const said = w2.actors.mccray.dialogueMemory.said, heard = w2.actors.p.dialogueMemory.heard;
  assert.ok(said.length > 0 && said.length <= SAID && heard.length <= HEARD);
  assert.ok(said.every(f => /^[0-9a-z]{1,7}$/.test(f)));
  assert.equal(fingerprint('a'), fingerprint('a'));
});

test('measured: over a million reachable, valid, distinct outputs (names and places normalised away)', () => {
  const w = seedWorld(600);
  const count = countReachable(contextsFor(w, {speakersPerRegion: 4}));
  assert.ok(count.lowerBound >= 1e6, 'lower bound ' + count.lowerBound);
  assert.ok(count.minPerContext >= 1000, 'even the plainest context has ' + count.minPerContext);
  // normalisation really removes names: a context differing only by names gives the same strings
  const c = contextsFor(w, {speakersPerRegion: 1})[0];
  assert.deepEqual(enumerateSlots(normalize(c)).map(s => [...s.strings]), enumerateSlots(normalize({...c, name: 'X', listenerFirst: 'Y'})).map(s => [...s.strings]));
});

test('performance: composing is cheap enough for every tap on a phone (server-side, lines only)', () => {
  const w = world(), c = ctxFor(w), t = performance.now();
  for (let i = 0; i < 2000; i++) composeDialogue({...c, day: i});
  const ms = (performance.now() - t) / 2000;
  assert.ok(ms < 2, ms + ' ms per dialogue');
  const r = composeDialogue(c); assert.ok(JSON.stringify(r.lines).length < 1200, 'small payload');
});

test('SAFETY: no minors, no concealed heirs, no free text; the grammar only speaks from the context', () => {
  const w = world();
  // a concealed heir as someone's lord is never named to an outsider
  const heir = Object.values(w.actors).find(a => a.kind === 'npc' && a.regionId === 'region-5' && a.age >= 18 && a.id !== 'mccray');
  w.fealty.mccray.lord = heir.id; w.protectedHeirs = {h: {heir: heir.id, parent: 'delmont', guardian: 'delmont', status: 'protected'}};
  assert.equal(ctxFor(w).lord, null);
  // contexts used for measurement never include minors or concealed heirs
  for (const c of contextsFor(w, {speakersPerRegion: 3})) { const b = w.actors[c.speaker]; assert.ok(b.age >= 18 && b.id !== heir.id); }
  // choice-based: the route takes an id, never text
  assert.match(readFileSync(new URL('../server.js', import.meta.url), 'utf8'), /case '\/tavern-conversation':reply=tavernConversation\(w,id,body\.other\)/);
  // nothing from outside the authored banks and the context reaches the output
  const c = {...ctxFor(w), name: 'Q', placeName: 'Zed', realm: 'Ywr'};
  for (const s of strings(c)) assert.doesNotMatch(s, /http|<|>/);
});
