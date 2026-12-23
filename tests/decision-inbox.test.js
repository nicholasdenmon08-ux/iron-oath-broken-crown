// Decision inbox, phase 1 (lane #24): a read-only view over decisions already pending in existing modules.
// Own items only; another player's items never appear; minors and hidden heirs are never named; every source has a
// deep link to a page that exists in mobile.html; empty inbox; read-only; large seeded world performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {seedPopulation} from '../scale.js';
import {addActor} from '../engine.js';
import {decisionInbox, SOURCES, urgencyFor} from '../decision-inbox.js';
import {rowText, badgeCount} from '../decision-inbox-client.js';
import {ROUTES} from '../nav-shell.js';
import {ALLOW_GET} from '../agent-access.js';

const html = readFileSync(new URL('../mobile.html', import.meta.url), 'utf8');
const PAGES = new Set([...html.matchAll(/panel\(main,\s*['"]([^'"]+)['"]/g)].map(m => m[1]));

function person(w, id, extra = {}) {
  addActor(w, {id, name: 'Name of ' + id, kind: 'player', realm: 'Yamamah', regionId: 'region-0', gold: 500, food: 100, soldiers: 10, age: 30, parentIds: [], army: {}, skills: {}, inventory: {}, rank: 2, ...extra});
  return w.actors[id];
}

// Puts one pending record addressed TO `to` FROM `from` in every source, using each module's own record shape.
function seedPending(w, to, from, tag) {
  const d = w.day;
  w.missions['m-' + tag] = {id: 'm-' + tag, title: 'Carry the writ', templateId: 'writ', targetId: to, issuerId: from, status: 'available', responses: {}, expires: d + 5, obligation: 'request'};
  (w.court ??= {offers: {}}).offers['c-' + tag] = {id: 'c-' + tag, from, to, type: 'alliance', status: 'pending', day: d};
  (w.dynastic ??= {offers: {}}).offers['d-' + tag] = {id: 'd-' + tag, from, to, gold: 0, status: 'pending', day: d};
  (w.battleCommand ??= {offers: {}}).offers[from + '-' + tag] = {from, to, status: 'pending', day: d, terms: 'prisoner', ransom: 20};
  (w.advancement ??= {offers: {}}).offers['a-' + tag] = {id: 'a-' + tag, employer: from, worker: to, profession: 'smith', wage: 5, status: 'pending', expires: d + 14};
  const net = w.intelligenceNetwork ??= {offers: {}, doubleOffers: {}};
  net.offers['offer-' + tag] = {id: 'offer-' + tag, owner: from, target: to, status: 'pending', expires: d + 7};
  net.doubleOffers['double-' + tag] = {id: 'double-' + tag, owner: from, target: to, status: 'pending', expires: d + 7};
  (w.service ??= {requests: {}}).requests[from] = {lord: to, role: 'soldier'};
  (w.politics ??= {requests: {}}).requests['p-' + tag] = {id: 'p-' + tag, from, to, action: 'offer oath', status: 'pending', day: d};
  (w.fertilityServices ??= {offers: {}}).offers['f-' + tag] = {id: 'f-' + tag, provider: from, target: to, kind: 'assist', status: 'pending', expires: d + 7};
  const eco = w.economy ??= {leases: {}, claims: {}};
  eco.leases['l-' + tag] = {id: 'l-' + tag, property: 'x', landlord: from, tenant: to, rent: 5, status: 'pending', expires: d + 14};
  w.regions['r-' + tag] = {id: 'r-' + tag, owner: to, neighbors: []};
  w.geography.places['pl-' + tag] = {region: 'r-' + tag};
  (w.estates ??= {records: {}}).records ??= {}; w.estates.records['e-' + tag] = {place: 'pl-' + tag, owner: 'someone'};
  eco.claims['cl-' + tag] = {id: 'cl-' + tag, property: 'e-' + tag, claimant: from, owner: 'someone', status: 'pending'};
  w.fealty[from] = {lord: to, loyalty: 50, aid: {kind: 'relief', day: d, due: d + 7, status: 'pending'}};
  w.fealty[to] = {lord: from, loyalty: 50, levy: {count: 4, day: d, due: d + 2, status: 'pending'}};
  (w.displacedDynasties ??= []).push({former: from, region: 'r-' + tag, asylum: {host: to, destination: 'r-' + tag, status: 'pending', due: d + 14}});
  w.displacedDynasties.push({former: to, region: 'rr-' + tag, asylum: {host: from, status: 'accepted', departure: {status: 'pending', due: d + 7}}});
  const s = w.succession ??= {defections: {}, motions: {}};
  s.defections ??= {}; s.motions ??= {};
  s.defections['df-' + tag] = {id: 'df-' + tag, from, to, old: 'x', status: 'pending', deadline: d + 14};
  s.motions['mo-' + tag] = {id: 'mo-' + tag, lord: from, policy: 'relief', voters: [to], votes: {}, status: 'pending', deadline: d + 7};
  (w.governance ??= {appointments: {}}).appointments['g-' + tag] = {region: 'r-' + tag, office: 'steward', ruler: from, advisor: to, limit: 10, spent: 0, status: 'pending', day: d};
  (w.worldDepth ??= {pacts: {}}).pacts['["' + tag + '"]'] = {members: [to, from], consents: [from], status: 'pending'};
  (w.hospitality ??= {events: {}}).events['h-' + tag] = {id: 'h-' + tag, host: from, kind: 'feast', due: d + 3, status: 'pending', guests: {[to]: 'pending'}};
  (w.rebellions ??= {coalitions: {}}).coalitions['rb-' + tag] = {id: 'rb-' + tag, lord: from, founder: to, status: 'active', members: {[to]: 'rebel'}, offer: {gold: 30, status: 'pending', due: d + 7, votes: {}}};
  ((w.accords ??= {serial: 0, offers: {}, active: {}, duties: {}, refused: {}}).offers)['ac-' + tag] = {id: 'ac-' + tag, kind: 'trade', from: 'region-0', to: 'r-' + tag, by: from, ruler: to, gold: 0, day: d, due: d + 14};
  ((w.lordship ??= {serial: 0, projects: {}, budgets: {}, petitions: {}, history: []}).petitions)['pt-' + tag] = {id: 'pt-' + tag, kind: 'roads', region: 'r-' + tag, from, to, day: d, due: d + 21, status: 'pending', fact: 'roads at 30 of 100'};
  ((w.realmWars ??= {records: {}}).records ??= {})['rw-' + tag] = {id: 'rw-' + tag, status: 'active', attacker: 'region-0', defender: 'region-1', rulers: {attacker: from, defender: to}, offer: {by: 'attacker', day: d, due: d + 14, terms: {reparations: 10, cede: [], restore: [], prisoners: true}}};
  ((w.diplomacy ??= {plans: []}).plans ??= []).push({id: 'plan-' + tag, sovereign: to, status: 'active', stage: 'proposal', deadline: d + 10});
  (w.exploration ??= {encounters: {}}).encounters ??= {}; w.exploration.encounters[to] = {day: d, place: 'pl-' + tag, contact: from, name: w.actors[from].name, kind: 'pilgrim'};
}

function fixture() {
  const w = seedWorld(600);
  w.day = 40;
  person(w, 'alice'); person(w, 'bob'); person(w, 'carol');
  seedPending(w, 'alice', 'bob', 'ab');
  seedPending(w, 'bob', 'carol', 'bc');
  return w;
}

test('empty inbox for a character with nothing pending', () => {
  const w = seedWorld(600); person(w, 'lonely');
  const v = decisionInbox(w, 'lonely');
  assert.equal(v.count, 0); assert.deepEqual(v.items, []); assert.equal(v.nextDueDay, null); assert.equal(v.urgent, 0);
  assert.throws(() => decisionInbox(w, 'nobody'), /unknown character/);
  assert.equal(badgeCount(v), 0); assert.equal(badgeCount(null), 0);
});

test('every source is covered and links to a page that exists in mobile.html', () => {
  const w = fixture();
  // A child's guardian duty is the one source an adult never holds: give the fixture a child with one.
  person(w, 'child', {age: 12, parentIds: ['bob']}); w.actors.child.duty = {guardianId: 'bob', kind: 'scholar', status: 'pending', day: w.day};
  const v = {items: [...decisionInbox(w, 'alice').items, ...decisionInbox(w, 'child').items]};
  const kinds = new Set(v.items.map(i => i.source));
  for (const [source] of SOURCES) assert.ok(kinds.has(source), 'fixture exercises ' + source);
  assert.equal(decisionInbox(w, 'child').items[0].who?.name, 'Name of bob', 'a child sees the adult guardian who set the duty');
  for (const [source, page] of SOURCES) if (page) assert.ok(PAGES.has(page), source + ' → ' + page);
  for (const i of v.items) {
    assert.ok(PAGES.has(i.link.page), i.id + ' → ' + i.link.page);
    assert.equal(typeof i.link.target, 'object');
    assert.ok(i.title && !/Name of/.test(i.title), 'titles never carry names');
  }
  // Every linked page reachable through the navigation shell's registry except Sovereign decisions, which mobile.html
  // shows to rulers outside the shell table (it still exists as a page).
  const shell = new Set(ROUTES.map(r => r.page));
  for (const p of new Set(v.items.map(i => i.link.page))) assert.ok(shell.has(p) || p === 'Sovereign decisions', p);
});

test('own items only: another player\'s decisions and the viewer\'s own outgoing offers never appear', () => {
  const w = fixture();
  const a = decisionInbox(w, 'alice'), b = decisionInbox(w, 'bob'), c = decisionInbox(w, 'carol');
  assert.ok(a.count >= SOURCES.length && b.count >= SOURCES.length);
  assert.equal(c.count, 0, 'carol only sent offers; outgoing items are not decisions for her');
  const ids = new Set(a.items.map(i => i.id));
  for (const i of b.items) assert.ok(!ids.has(i.id), 'no overlap ' + i.id);
  assert.ok(a.items.every(i => !i.id.endsWith('-bc') && !/bc/.test(JSON.stringify(i.link.target))), 'nothing of bob\'s reaches alice');
  for (const i of a.items) if (i.who) assert.equal(i.who.id, i.source === 'accord' ? 'rowan' : 'bob');
});

test('minors and hidden heirs are never named or identified', () => {
  const w = fixture();
  person(w, 'kid', {age: 15}); person(w, 'heir', {age: 20}); person(w, 'flagged', {age: 25, accountId: 'acct-f'});
  w.accounts['acct-f'] = {id: 'acct-f', ageBand: 'minor'};
  w.protectedHeirs = {h1: {heir: 'heir', parent: 'carol', guardian: 'carol', status: 'protected'}};
  for (const from of ['kid', 'heir', 'flagged']) w.court.offers['x-' + from] = {id: 'x-' + from, from, to: 'alice', type: 'faction', status: 'pending', day: w.day};
  w.politics.requests['y-heir'] = {id: 'y-heir', from: 'heir', to: 'alice', action: 'offer oath', status: 'pending', day: w.day};
  const v = decisionInbox(w, 'alice'), text = JSON.stringify(v);
  for (const id of ['kid', 'heir', 'flagged']) {
    assert.ok(!text.includes('Name of ' + id), id + ' name hidden');
    assert.ok(!text.includes('"' + id + '"'), id + ' id hidden');
  }
  const hidden = v.items.filter(i => i.id.startsWith('court:x-') || i.id === 'politics:y-heir');
  assert.equal(hidden.length, 4); assert.ok(hidden.every(i => i.who === null));
  // The guardian, an adult allowed to see the heir, may see the name; the heir's privacy is per viewer.
  w.politics.requests['z'] = {id: 'z', from: 'heir', to: 'carol', action: 'offer oath', status: 'pending', day: w.day};
  assert.equal(decisionInbox(w, 'carol').items.find(i => i.id === 'politics:z').who?.name, 'Name of heir');
});

test('deadlines follow each source\'s own test; lapsed items drop out; sorted by urgency then due day', () => {
  const w = fixture();
  const before = decisionInbox(w, 'alice');
  const levy = before.items.find(i => i.source === 'fealty' && i.kind === 'levy');
  assert.equal(levy.dueDay, 42); assert.equal(levy.urgency, 'soon');
  const mission = before.items.find(i => i.source === 'missions');
  assert.equal(mission.dueDay, 44, 'engine.js accepts while w.day < expires');
  for (let k = 1; k < before.items.length; k++) {
    const p = before.items[k - 1], q = before.items[k], R = {urgent: 3, soon: 2, normal: 1, open: 0};
    assert.ok(R[p.urgency] > R[q.urgency] || (R[p.urgency] === R[q.urgency] && (p.dueDay ?? Infinity) <= (q.dueDay ?? Infinity)), 'sorted');
  }
  w.day = 43;
  const later = decisionInbox(w, 'alice');
  assert.ok(!later.items.some(i => i.kind === 'levy'), 'levy lapsed (fealty refuses w.day > due)');
  assert.ok(later.items.some(i => i.source === 'missions' && i.urgency === 'urgent'));
  assert.equal(urgencyFor(10, null), 'open'); assert.equal(urgencyFor(10, 11), 'urgent'); assert.equal(urgencyFor(10, 13), 'soon'); assert.equal(urgencyFor(10, 20), 'normal');
});

test('the inbox is read-only: the world is byte-identical after building it', () => {
  const w = fixture(), snap = JSON.stringify(w);
  decisionInbox(w, 'alice'); decisionInbox(w, 'bob'); decisionInbox(w, 'carol');
  assert.equal(JSON.stringify(w), snap);
});

test('a malformed source record does not break the rest of the inbox', () => {
  const w = fixture();
  w.dynastic.offers = null; w.succession.motions = {bad: {status: 'pending', deadline: 99, voters: 'not-an-array'}};
  const v = decisionInbox(w, 'alice');
  assert.ok(v.count > 0);
});

test('client rows: names only when the server provided one; due text', () => {
  const r = rowText({title: 'Lease offered', who: {id: 'bob', name: 'Bob'}, dueDay: 12, urgency: 'normal'}, 8);
  assert.equal(r.title, 'Lease offered — Bob'); assert.match(r.meta, /day 12 \(4 days\)/);
  assert.equal(rowText({title: 'Covert offer', who: null, dueDay: null, urgency: 'open'}, 8).title, 'Covert offer');
  assert.match(rowText({title: 'x', who: null, dueDay: 8, urgency: 'urgent'}, 8).meta, /end of today/);
});

test('Rowan\'s agent cannot read the inbox until the owner decides (open decision #9)', () => {
  assert.ok(!ALLOW_GET.includes('/decisions'));
});

test('large seeded world: building an inbox stays fast', () => {
  const w = seedWorld(600); seedPopulation(w, 20000); w.day = 40;
  person(w, 'alice'); person(w, 'bob');
  const ids = Object.keys(w.actors);
  for (let k = 0; k < 400; k++) seedPending(w, ids[(k * 37) % ids.length], ids[(k * 53 + 1) % ids.length], 'bulk' + k);
  seedPending(w, 'alice', 'bob', 'ab');
  decisionInbox(w, 'alice');
  const t0 = performance.now();
  for (let k = 0; k < 20; k++) decisionInbox(w, 'alice');
  const per = (performance.now() - t0) / 20;
  assert.ok(per < 100, 'per inbox ' + per.toFixed(1) + ' ms');
  assert.ok(decisionInbox(w, 'alice').count >= SOURCES.length);
});

test('records created by the real source actions appear for the right character', async () => {
  const {levyRequest} = await import('../fealty.js');
  const {politicalAction} = await import('../politics.js');
  const {issue} = await import('../engine.js');
  const w = seedWorld(600); w.day = 10;
  person(w, 'lord', {rank: 3}); person(w, 'vas', {rank: 1});
  politicalAction(w, 'vas', {action: 'offer oath', other: 'lord'});
  w.fealty.vas = {lord: 'lord', loyalty: 50};
  levyRequest(w, 'lord', 'vas', 2);
  const lord = decisionInbox(w, 'lord'), vas = decisionInbox(w, 'vas');
  assert.ok(lord.items.some(i => i.source === 'politics' && i.who?.id === 'vas' && i.link.page === 'Fealty'));
  assert.ok(vas.items.some(i => i.id === 'fealty:levy:vas' && i.dueDay === 17 && i.link.page === 'Feudal obligations'));
  assert.ok(!lord.items.some(i => i.source === 'fealty'), 'the lord who summoned does not answer the levy');
  const tpl = (await import('../catalog.js')).catalog?.find?.(t => !t.faithRequired && !t.institution && t.category !== 'childhood');
  if (tpl) {
    issue(w, {id: 'real-m', templateId: tpl.id, regionId: 'region-0', issuerId: 'crown-0', obligation: 'request', targetId: 'vas', expiresIn: 7});
    assert.ok(decisionInbox(w, 'vas').items.some(i => i.id === 'missions:real-m' && i.dueDay === 16 && i.link.page === 'Missions'));
  }
});
