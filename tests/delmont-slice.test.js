// Castle Delmont vertical slice (mailbox task #4): real names for registry labels, seats, duties that bring
// people to the keep at working hours, empty rooms that say when and where, and the conversation outcome.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {settlementView, residenceOf, dutyOf} from '../settlement-view.js';
import {interiorView} from '../settlement-interiors.js';
import {displayName, isRegistryName, humanize, feminine} from '../npc-identity.js';
import {portraitParams} from '../settlement-art.js';
import {tavernConversation} from '../social-memory.js';
import {recordAction} from '../action-journal.js';

const CASTLE = 'region-5-p0-c0-f0-fort';
function world() {
  const w = seedWorld(600);
  const me = Object.values(w.actors).find(a => a.regionId === 'region-5' && a.kind === 'npc' && isRegistryName(a.name) && a.age > 20 && a.age < 50);
  (w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {};
  w.exploration.locations[me.id] = CASTLE;
  return {w, me};
}
const working = w => { w.day = 15; return w; }; // not a holy day (day % 7 === 0)

test('registry labels become stable, unique names; real names are kept and saves are untouched', () => {
  for (const n of [600, 10000]) {
    const w = seedWorld(n), names = new Map();
    for (const a of Object.values(w.actors)) {
      const d = displayName(w, a);
      if (!isRegistryName(a.name)) { assert.equal(d, a.name); continue; }
      assert.ok(!isRegistryName(d) && /^\S+ \S+/.test(d), d);
      assert.ok(!names.has(d), 'duplicate name ' + d); names.set(d, a.id);
    }
    assert.equal(w.actors['npc-5-73'].name, 'Westmark inhabitant 74', 'the stored label is unchanged');
  }
  const a = seedWorld(600), b = seedWorld(600);
  assert.equal(displayName(a, a.actors['npc-5-73']), displayName(b, b.actors['npc-5-73']), 'deterministic across worlds and restarts');
  assert.equal(displayName(a, a.actors.delmont), 'Lord Delmont');
});

test('a masculine or feminine name agrees with the portrait (no beard on a feminine name)', () => {
  const w = seedWorld(600);
  for (const a of Object.values(w.actors).filter(x => isRegistryName(x.name))) if (feminine(a.id)) assert.ok(portraitParams(a.id).beard < 0);
});

test('names inside sentences are humanized only for the person the label really denotes', () => {
  const w = seedWorld(600);
  assert.equal(humanize(w, 'Westmark inhabitant 74\u2019s household'), displayName(w, w.actors['npc-5-73']) + '\u2019s household');
  assert.equal(humanize(w, 'Nowhere inhabitant 3'), 'Nowhere inhabitant 3');
});

test('lords live at their seat and commanders keep their post there', () => {
  const w = seedWorld(600);
  assert.equal(residenceOf(w, w.actors.delmont), CASTLE);
  assert.equal(residenceOf(w, w.actors.mccray), CASTLE);
  assert.equal(residenceOf(w, w.actors['nat-stevenson']), 'region-5-p0-c0-f1');
});

test('the keep is inhabited in working hours from real roles, and only by listed adults', () => {
  const {w, me} = world(); working(w);
  const morning = settlementView(w, me.id, CASTLE, {hour: 10}), inKeep = morning.people.filter(p => p.present && p.schedule?.building === 'civic:keep');
  assert.deepEqual(inKeep.map(p => p.id).sort(), ['delmont', 'mccray']);
  assert.equal(morning.people.find(p => p.id === 'delmont').occupation, 'Lord of Castle Delmont');
  const afternoon = settlementView(w, me.id, CASTLE, {hour: 15}), court = afternoon.people.filter(p => p.present && p.schedule?.building === 'civic:keep').map(p => p.id);
  for (const id of ['npc-5-2', 'npc-5-3', 'npc-5-4']) assert.ok(court.includes(id), id + ' attends court in the afternoon');
  for (const p of afternoon.people) { const a = w.actors[p.id]; assert.ok(a.alive && a.age >= 18 && a.regionId === 'region-5'); }
  // the courtiers are not in two places at once: at home they are shown away at court
  const home = residenceOf(w, w.actors['npc-5-2']), there = settlementView(w, me.id, home, {hour: 15}).people.find(p => p.id === 'npc-5-2');
  if (there) { assert.equal(there.present, false); assert.match(there.schedule.activity, /Castle Delmont/); }
  // night: everyone at home, the keep empty
  assert.equal(settlementView(w, me.id, CASTLE, {hour: 23}).people.filter(p => p.present && p.schedule?.building === 'civic:keep' && !/watch/.test(p.schedule.activity)).length, 0);
  // holy day: no court
  w.day = 14; assert.ok(!settlementView(w, me.id, CASTLE, {hour: 15}).people.some(p => p.present && p.id === 'npc-5-2'));
});

test('household service and offices bring people to their lord\u2019s seat; nobody is invented', () => {
  const {w, me} = world(); working(w);
  const servant = Object.values(w.actors).find(a => a.regionId === 'region-5' && a.kind === 'npc' && a.id !== me.id && isRegistryName(a.name) && residenceOf(w, a) !== CASTLE && a.age > 20);
  w.society ??= {}; const before = Object.keys(w.actors).length;
  const contracts = (w.society.employment ??= {contracts: {}}).contracts ??= {};
  contracts['test-1'] = {id: 'test-1', worker: servant.id, employer: {type: 'household', id: 'delmont'}, profession: 'household', status: 'active', wage: 3};
  const d = dutyOf(w, servant);
  assert.equal(d.town, CASTLE); assert.equal(d.at, 'keep'); assert.match(d.role, /Lord Delmont/);
  const v = settlementView(w, me.id, CASTLE, {hour: 10}), p = v.people.find(x => x.id === servant.id);
  assert.ok(p.present && p.commuter && p.schedule.building === 'civic:keep', 'serving in the keep in the morning');
  assert.ok(!settlementView(w, me.id, CASTLE, {hour: 20}).people.find(x => x.id === servant.id)?.present, 'gone home in the evening');
  // a soldier in the lord's pay stands with the guard at the barracks
  contracts['test-1'].profession = 'soldier';
  assert.equal(dutyOf(w, servant).at, 'barracks');
  assert.equal(Object.keys(w.actors).length, before, 'no people were created');
});

test('an empty room says who comes, when, and where people are now', () => {
  const {w, me} = world(); working(w);
  const night = interiorView(w, me.id, CASTLE, 'civic:keep', {hour: 21});
  assert.equal(night.occupants.length, 0);
  const who = night.expected.map(e => e.id);
  assert.ok(who.includes('delmont') && who.includes('mccray'));
  const lord = night.expected.find(e => e.id === 'delmont'); assert.equal(lord.phase, 'Morning'); assert.ok(lord.inHours > 0 && lord.inHours <= 24);
  const stables = interiorView(w, me.id, CASTLE, 'civic:stable', {hour: 10});
  assert.ok(stables.elsewhere.some(e => e.id === 'delmont' && e.building === 'civic:keep'), 'points to the keep, where the lord is now');
  const full = interiorView(w, me.id, CASTLE, 'civic:keep', {hour: 10});
  assert.deepEqual(full.expected, []);
  assert.ok(full.occupants.every(o => o.occupation && !isRegistryName(o.name)));
});

test('speaking with someone in the keep is remembered, shown on their card and written in the journal', () => {
  const {w, me} = world(); working(w);
  const before = JSON.parse(JSON.stringify({actors: {[me.id]: w.actors[me.id]}}));
  const r = tavernConversation(w, me.id, 'mccray');
  assert.equal(r.name, 'Ser Aldric McCray');
  const entry = recordAction(w, me.id, '/tavern-conversation', {other: 'mccray'}, before);
  assert.equal(entry.label, 'Conversation'); assert.equal(entry.detail, 'with Ser Aldric McCray');
  const p = settlementView(w, me.id, CASTLE, {hour: 10}).people.find(x => x.id === 'mccray');
  assert.equal(p.acquaintance.meetings, 1); assert.equal(p.acquaintance.talkedToday, true);
  assert.throws(() => tavernConversation(w, me.id, 'mccray'), /already caught up/);
});

test('a shown name never changes when the person marries', () => {
  const w = seedWorld(600), a = w.actors['npc-5-73'], b = w.actors['npc-5-12'], before = [displayName(w, a), displayName(w, b)];
  a.spouse = b.id; b.spouse = a.id;
  assert.deepEqual([displayName(w, a), displayName(w, b)], before);
});

test('assigned portraits: distinct, inside the approved imported collection, derivatives only, manifest valid', async () => {
  const {readFileSync, existsSync, statSync} = await import('node:fs');
  const {validateCinematicManifest} = await import('../cinematic-assign.js');
  const man = JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url)));
  const record = JSON.parse(readFileSync(new URL('../coordination/imported-collection-approval.json', import.meta.url)));
  assert.deepEqual(validateCinematicManifest(man), []);
  const approved = new Set(record.sha256), actors = Object.entries(man.assignments.actors);
  assert.ok(actors.length >= 6);
  for (const id of ['delmont', 'mccray', 'npc-5-2', 'npc-5-3', 'npc-5-4']) assert.ok(man.assignments.actors[id], 'portrait for ' + id);
  assert.equal(new Set(actors.map(([, v]) => v)).size, actors.length, 'no face shared');
  for (const [, id] of actors) {
    const e = man.entries.find(x => x.id === id);
    assert.equal(e.category, 'portrait'); assert.ok(approved.has(e.sha256)); assert.equal(e.approval.batch, 'imported-collection-2026-12-20');
    assert.equal(e.licence.commercialUse, true); assert.ok(!e.original, 'no original shipped');
    for (const d of e.derivatives) { assert.ok(d.width <= 384); assert.ok(statSync(new URL('../assets/cinematic/' + d.file, import.meta.url)).size === d.bytes); }
  }
});

test('Castle Delmont backdrops come from the approved collection and resolve for the keep and the stables', async () => {
  const {readFileSync} = await import('node:fs');
  const {indexCinematic, dialogueBackground, settlementIllustration} = await import('../cinematic-assign.js');
  const man = JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url)));
  const approved = new Set(JSON.parse(readFileSync(new URL('../coordination/imported-collection-approval.json', import.meta.url))).sha256);
  const lib = indexCinematic(man), castle = 'region-5-p0-c0-f0-fort';
  for (const venue of ['council', 'camp']) {
    const pick = dialogueBackground(lib, {venue, placeId: castle, kingdom: 'Westmark'});
    assert.ok(pick && approved.has(pick.sha256), venue);
    assert.equal(man.assignments.venues[`${castle}:${venue}`], pick.id);
  }
  assert.ok(approved.has(settlementIllustration(lib, {id: castle, type: 'castle', kingdom: 'Westmark'})?.sha256));
});

test('the settlement view says in advance whether someone will talk, by the same trust rule the server applies', () => {
  const {w, me} = world(); working(w);
  const mc = w.actors.mccray; mc.trust = {...(typeof mc.trust === 'object' ? mc.trust : {}), [me.id]: 5}; mc.relationships = {...(mc.relationships ?? {}), [me.id]: {trust: 5}};
  delete mc.travelContacts?.[me.id];
  // owner canon A (2026-12-20): a fellow Westmark citizen talks at low trust (guarded); a foreigner needs trust 25
  let p = settlementView(w, me.id, CASTLE, {hour: 10}).people.find(x => x.id === 'mccray');
  assert.deepEqual([p.talk.trust, p.talk.needed, p.talk.today, p.talk.allowed, p.talk.tier], [5, null, false, true, 'guarded']);
  const realm = me.realm; me.realm = 'Ashford';
  p = settlementView(w, me.id, CASTLE, {hour: 10}).people.find(x => x.id === 'mccray');
  assert.deepEqual([p.talk.trust, p.talk.needed, p.talk.allowed], [5, 25, false]); assert.match(p.talk.reason, /wary/);
  assert.throws(() => tavernConversation(w, me.id, 'mccray'), /wary/);
  mc.trust[me.id] = 60; mc.relationships[me.id].trust = 60;
  p = settlementView(w, me.id, CASTLE, {hour: 10}).people.find(x => x.id === 'mccray');
  assert.ok(p.talk.trust >= 25); tavernConversation(w, me.id, 'mccray');
  p = settlementView(w, me.id, CASTLE, {hour: 10}).people.find(x => x.id === 'mccray');
  assert.equal(p.talk.today, true); me.realm = realm;
});

test('settlement-view keeps the Westmark courtier list in step with westmark.js', async () => {
  const {courtiers} = await import('../westmark.js');
  const src = (await import('node:fs')).readFileSync(new URL('../settlement-view.js', import.meta.url), 'utf8');
  assert.ok(src.includes(JSON.stringify(courtiers).replaceAll('"', "'").replaceAll(',', ', ')));
});
