// gameplay-006: player journeys are reachable, enforce the server's rules and leave persistent consequences.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {institutionOptions, familyOptions, claimOptions, idChoices, journalLines, hospitalityOptions} from '../journeys.js';
import {recordAction, journalView, actionEffects, JOURNAL_LIMIT} from '../action-journal.js';
import {playerOptions} from '../player-options.js';
import {startServer, OPERATOR} from './support/isolated-server.mjs';

const baseState = over => ({day: 10, actor: {id: 'p1', name: 'Player', regionId: 'region-1', gold: 200, soldiers: 0, professions: {merchant: {active: true}}},
  region: {id: 'region-1', name: 'Ashford', owner: 'crown-1'}, localContacts: [{id: 'n1', name: 'Neighbour'}], destinations: [{id: 'region-2', name: 'Northreach'}], institutions: [], ...over});
const inst = over => ({id: '7', name: 'Ashford Guild', type: 'guild', region: 'region-1', leader: 'n1', treasury: 100, influence: 0, members: {n1: {}}, applications: {}, apprentices: {}, property: {}, politics: {}, ...over});
const actions = list => list.filter(o => o.body).map(o => o.body.action + (o.body.kind ? ':' + o.body.kind : ''));

test('institution options follow role, place and treasury', () => {
  const s = baseState();
  assert.deepEqual(actions(institutionOptions(inst(), s)), [], 'an outsider sees no member or leader actions');
  const member = inst({members: {n1: {}, p1: {}}, politics: {election: {ends: 20, candidates: {n1: true}, votes: {}}}});
  assert.deepEqual(actions(institutionOptions(member, s)), ['donate', 'train', 'stand', 'vote']);
  const led = inst({leader: 'p1', members: {p1: {}, n1: {}}, treasury: 200, influence: 25, applications: {n2: {}}});
  const a = actions(institutionOptions(led, s));
  for (const x of ['election', 'nominate', 'admit', 'build:workshop', 'project:tradeFair', 'petition:marketAccess', 'loan']) assert.ok(a.includes(x), x);
  assert.ok(!a.includes('donate'), 'leaders cannot donate to their own institution');
  const ruler = baseState({region: {id: 'region-1', name: 'Ashford', owner: 'p1'}});
  assert.deepEqual(actions(institutionOptions(inst(), ruler)), ['royalOrder']);
  const crisis = inst({members: {n1: {}, p1: {}}, politics: {crisis: {status: 'pending', appealed: true, ruler: 'crown-1', support: {}}}});
  assert.deepEqual(actions(institutionOptions(crisis, s)).filter(x => x.startsWith('support')), ['support:fund', 'support:mediate']);
  const remote = inst({region: 'region-2', members: {n1: {}, p1: {}}});
  assert.ok(!actions(institutionOptions(remote, s)).includes('train'), 'training needs presence');
  const loan = inst({members: {n1: {}, p1: {}}, politics: {loans: {L1: {borrower: 'p1', status: 'offered', expires: 30, principal: 40}}}});
  assert.ok(actions(institutionOptions(loan, s)).includes('acceptLoan'));
});

test('family and claim options explain refusals instead of offering dead buttons', () => {
  const off = familyOptions(baseState({options: {adult: true, courtship: {enabled: false, partners: []}, claims: [], regency: []}}));
  assert.match(off[0].note, /Courtship is off/);
  const on = familyOptions(baseState({options: {adult: true, courtship: {enabled: true, partners: [{id: 'n1', name: 'Neighbour', age: 30}]}, regency: [{id: 'e1', kind: 'farm'}]}}));
  assert.match(on[0].note, /trust in you reaches 60/);
  assert.equal(on[1].body.action, 'propose'); assert.equal(on[1].input.options[0].value, 'n1'); assert.match(on[1].input.options[0].label, /trust 0\/60/);
  assert.equal(on[2].body.action, 'regencyClaim');
  assert.match(claimOptions(baseState({options: {adult: true, claims: []}}))[0].note, /no bloodline claim/);
  assert.equal(claimOptions(baseState({options: {adult: true, claims: [{id: 'region-2', name: 'Northreach'}]}}))[0].body.region, 'region-2');
  assert.deepEqual(familyOptions(baseState({options: {adult: false}})), [], 'minors get no marriage options');
});

test('id prompts become numbered real choices', () => {
  const s = baseState({properties: [{id: 'e1', owner: 'p1', kind: 'farm', place: 'Ashford'}, {id: 'e2', owner: 'x', kind: 'home'}]});
  assert.deepEqual(idChoices('Property ID', s), [{value: 'e1', label: 'farm at Ashford'}]);
  assert.equal(idChoices('Heir ID', s)[0].value, 'n1');
  assert.equal(idChoices('Weekly rent', s), null, 'non-id prompts are left alone');
});

test('player options use server rules, exclude concealed heirs and never list minors', () => {
  const w = seedWorld();
  const me = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && a.age >= 20 && !a.spouse);
  me.kind = 'player'; me.romance = {courtshipEnabled: true};
  const local = Object.values(w.actors).filter(t => t.regionId === me.regionId && t.id !== me.id && t.alive);
  const partner = local.find(t => t.age >= 18 && !t.spouse && t.kind === 'npc');
  const minor = local.find(t => t.age < 18);
  w.protectedHeirs = {h: {heir: partner.id, parent: 'someone-else', status: 'protected'}};
  const o = playerOptions(w, me.id);
  assert.equal(o.courtship.enabled, true);
  assert.ok(!o.courtship.partners.some(p => p.id === partner.id), 'concealed heir is not offered');
  if (minor) assert.ok(!o.courtship.partners.some(p => p.id === minor.id));
  assert.ok(o.courtship.partners.every(p => p.age >= 18));
  assert.deepEqual(o.claims, [], 'no kinship, no claim');
});

test('action journal records effects, never free text, and stays bounded', () => {
  const w = seedWorld(), id = Object.keys(w.actors)[0], before = structuredClone(w);
  w.actors[id].gold += 25; w.actors[id].food -= 3;
  const e = recordAction(w, id, '/trade', {action: 'buy', message: 'free text must never be stored', name: 'x'}, before);
  assert.deepEqual(e.effects, ['Gold +25', 'Provisions -3']);
  assert.ok(!JSON.stringify(w.actionJournal).includes('free text'));
  assert.equal(recordAction(w, id, '/notices/read', {}, before), null, 'reading notices is not a deed');
  for (let i = 0; i < JOURNAL_LIMIT + 10; i++) recordAction(w, id, '/train', {}, before);
  assert.equal(w.actionJournal[id].length, JOURNAL_LIMIT);
  assert.equal(journalView(w, 'someone-else').length, 0);
  assert.match(journalLines({actionJournal: journalView(w, id)})[0], /^Day \d+ · Training/);
  assert.deepEqual(actionEffects({regionId: 'a'}, {regionId: 'b'}), ['Moved region']);
});

test('HTTP journeys: courtship, marriage proposal, institution founding and election persist', {timeout: 180000}, async () => {
  const srv = await startServer();
  try {
    const t = await srv.join('Journey Tester');
    const state = async () => (await srv.call('/state', {token: t})).data;
    let s = await state();
    assert.equal(s.options.courtship.enabled, false, 'players start opted out of courtship');
    assert.equal((await srv.call('/dynastic', {token: t, body: {action: 'optIn', enabled: true}})).status, 200);
    s = await state();
    assert.equal(s.options.courtship.enabled, true);
    const partner = s.options.courtship.partners[0];
    assert.ok(partner, 'an eligible local partner is listed');
    const proposal = await srv.call('/dynastic', {token: t, body: {action: 'propose', other: partner.id, gold: 0}});
    assert.equal(proposal.status, 200, JSON.stringify(proposal.data));
    s = await state();
    assert.ok(JSON.stringify(s.dynastic).includes(partner.id), 'the proposal is recorded');
    assert.equal((await srv.call('/trade', {token: t, body: {good: 'food', count: 5, buy: true}})).status, 200);
    assert.equal((await srv.call('/career', {token: t, body: {action: 'join', profession: 'merchant'}})).status, 200);
    const found = await srv.call('/institution', {token: t, body: {action: 'found', type: 'guild', name: 'Journey Guild'}});
    assert.equal(found.status, 200, JSON.stringify(found.data));
    s = await state();
    const guild = s.institutions.find(i => i.name === 'Journey Guild');
    assert.equal(guild.leader, s.actor.id);
    const opts = actions(institutionOptions(guild, s));
    assert.ok(opts.includes('election'), 'the founder can call an election: ' + opts);
    assert.equal((await srv.call('/institution', {token: t, body: {action: 'election', institution: guild.id}})).status, 200);
    s = await state();
    const g2 = s.institutions.find(i => i.id === guild.id);
    assert.ok(g2.politics.election, 'election is open');
    assert.ok(g2.politics.election.candidates[s.actor.id], 'the caller stands automatically');
    assert.ok(!actions(institutionOptions(g2, s)).includes('stand'));
    assert.ok(actions(institutionOptions(g2, s)).includes('vote'));
    const vote = await srv.call('/institution', {token: t, body: {action: 'vote', institution: guild.id, other: s.actor.id}});
    assert.equal(vote.status, 200, JSON.stringify(vote.data));
    s = await state();
    const deeds = s.actionJournal.map(e => e.label + ':' + e.detail);
    for (const x of ['Family:opt in', 'Family:propose', 'Market trade:', 'Profession:join', 'Institution:found', 'Institution:election', 'Institution:vote'])
      assert.ok(deeds.includes(x), 'journal has ' + x + ' in ' + deeds);
    assert.ok(s.actionJournal.find(e => e.detail === 'found').effects.includes('Gold -100'));
    const other = await srv.join('Second Player');
    assert.equal((await srv.call('/state', {token: other})).data.actionJournal.length, 0, 'journals are private');
    const refused = await srv.call('/institution', {token: other, body: {action: 'election', institution: guild.id}});
    assert.equal(refused.status, 400, 'the server still enforces leadership');
  } finally { await srv.stop(); }
});

test('HTTP journey: gatherings build a partner\'s trust; low-trust proposals are declined', {timeout: 180000}, async () => {
  const srv = await startServer({OPERATOR_SECRET: OPERATOR, ALPHA_QA_CLOCK: 'yes'});
  try {
    const t = await srv.join('Host Tester');
    const state = async () => (await srv.call('/state', {token: t})).data;
    await srv.call('/dynastic', {token: t, body: {action: 'optIn', enabled: true}});
    let s = await state();
    const partner = s.options.courtship.partners[0];
    assert.equal(partner.trust, 0);
    assert.equal((await srv.call('/dynastic', {token: t, body: {action: 'propose', other: partner.id, gold: 0}})).status, 200);
    const host = hospitalityOptions(s)[0];
    assert.equal(host.body.action, 'host');
    const body = host.after({...host.body, kind: 'banquet', guests: [partner.id]});
    assert.equal(body.honored, partner.id);
    const hosted = await srv.call('/hospitality', {token: t, body});
    assert.equal(hosted.status, 200, JSON.stringify(hosted.data));
    s = await state();
    assert.match(hospitalityOptions(s)[0].note, /host again on day 7/);
    const adv = await srv.call('/operator/alpha/advance', {token: OPERATOR, body: {days: 4}});
    assert.equal(adv.status, 200, JSON.stringify(adv.data));
    s = await state();
    assert.equal(s.localContacts.find(p => p.id === partner.id).trust, 8, 'banquet +5, honoured +3');
    assert.ok(s.dynastic.some(o => o.to === partner.id && o.status === 'declined'), 'NPC declined while trust was low');
    assert.ok(s.actionJournal.some(e => e.label === 'Hospitality' && e.effects.includes('Gold -22')));
  } finally { await srv.stop(); }
});

test('every ID prompt offers only what fits it, by name, and an empty list rather than everything', () => {
  const s = {actor: {id: 'me'}, region: {id: 'r0'}, destinations: [{id: 'r1', name: 'Redvale'}], family: [], localContacts: [{id: 'n1', name: 'Ann'}, {id: 'n2', name: 'Bo'}], network: {agents: [{id: 'n2', owner: 'me'}], buildings: [{id: 'b1', owner: 'me', kind: 'stable'}]}, companions: {pets: [{id: 'p1', name: 'Ash', alive: true, species: 'dog'}]}, institutions: [{id: 'g1', name: 'Guild'}]};
  assert.deepEqual(idChoices('Agent ID', s), [{value: 'n1', label: 'Ann'}], 'people here, not my own agents, and no hint of who serves whom');
  assert.deepEqual(idChoices('Neighboring destination ID', s), [{value: 'r1', label: 'Redvale'}]);
  assert.deepEqual(idChoices('Building ID', s), [{value: 'b1', label: 'stable'}]); assert.deepEqual(idChoices('Partner animal ID', s), [{value: 'p1', label: 'Ash'}]); assert.deepEqual(idChoices('Your unicorn ID', s), []);
  assert.deepEqual(idChoices('Adjudicated conspiracy ID', s), []);
  for (const label of ['Agent ID', 'Character ID', 'Property ID', 'Business ID', 'Institution ID', 'Region ID', 'Heir ID']) assert.ok(Array.isArray(idChoices(label, s)), label);
});
