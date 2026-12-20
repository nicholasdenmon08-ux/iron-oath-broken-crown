// Unit tests for agent-access.js (Rowan Autonomous Player bridge).
import test from 'node:test';
import assert from 'node:assert/strict';
import {migrateRowanAgent, keeperStatus, mintAgentToken, agentGate, agentSettle, agentDriving, routeAllowed, bodySummary,
  agentState, MEMORY_LIMIT, JOURNAL_LIMIT, ALLOW_POST} from '../agent-access.js';
import {rowanDailyLife} from '../rowan.js';

function world() {
  return {day: 40, actors: {
    rowan: {id: 'rowan', name: 'Sir Rowan Peregrine', kind: 'authority', alive: true, regionId: 'r', realm: 'Yamamah', gold: 5000, food: 100,
      relationships: {npc1: {bond: 'friend', since: 3}}, inventory: {quill: 1}, enduringOath: 'preserve-grand-library'},
    npc1: {id: 'npc1', name: 'Scribe', kind: 'npc', alive: true, age: 30, regionId: 'r', gold: 50}},
  regions: {r: {id: 'r', name: 'Yamamah', treasury: 100}},
  accounts: {}, sessions: {},
  institutions: {records: {'grand-library': {id: 'grand-library', keeper: 'rowan', leader: 'npc1', members: {npc1: {joined: 2}}, politics: {keeper: 'rowan'}, history: []}}}};
}
const req = (method, url, token, extra = {}) => ({method, url, headers: {authorization: 'Bearer ' + token, ...extra}});

test('migration is idempotent, preserves identity and possessions, and restores the Keeper office with an audit note', () => {
  const w = world(), before = structuredClone(w.actors.rowan);
  const first = migrateRowanAgent(w);
  assert.equal(first.ok, true);
  assert.ok(first.changes.includes('account created'));
  assert.ok(first.changes.some(c => c.startsWith('keeper office restored')));
  const i = w.institutions.records['grand-library'];
  assert.equal(i.leader, 'rowan'); assert.ok(i.members.rowan); assert.equal(i.history.at(-1).event, 'keeper office restored');
  assert.deepEqual(w.accounts.rowan, {...w.accounts.rowan, id: 'rowan', actorId: 'rowan', agent: true, chatRestricted: true});
  assert.equal(w.accounts.rowan.recoveryDigest, undefined);
  for (const k of ['id', 'name', 'kind', 'gold', 'food', 'relationships', 'inventory', 'regionId', 'enduringOath']) assert.deepEqual(w.actors.rowan[k], before[k], k);
  assert.equal(w.actors.rowan.kind, 'authority', 'Rowan stays a canonical authority, not a player');
  const snapshot = structuredClone(w);
  const second = migrateRowanAgent(w);
  assert.deepEqual(second.changes, []);
  assert.deepEqual(w, snapshot, 'the second run changes nothing at all');
  assert.equal(keeperStatus(w).ok, true);
});

test('migration removes browser sessions and canonical invites for rowan', () => {
  const w = world(); w.sessions = {abc: {id: 'rowan', expires: Date.now() + 1e6}, def: {id: 'other', expires: Date.now() + 1e6}}; w.canonicalInvites = {rowan: {digest: 'x'}};
  migrateRowanAgent(w);
  assert.deepEqual(Object.keys(w.sessions), ['def']); assert.equal(w.canonicalInvites.rowan, undefined);
});

test('scope: an explicit allowlist with body-level refusals', () => {
  for (const p of ['/operator/alpha/agent', '/account/password', '/join', '/recover', '/billing/test-webhook', '/logout', '/house/link', '/character/select', '/military', '/war', '/politics', '/court', '/institution', '/library', '/report', '/message'])
    assert.equal(routeAllowed('POST', p, {}), false, p);
  for (const p of ['/operator/alpha/accounts', '/operator/reports', '/account/sessions', '/tactical'])
    assert.equal(routeAllowed('GET', p, {}), false, p);
  assert.equal(routeAllowed('POST', '/society', {system: 'correspondence'}), true);
  assert.equal(routeAllowed('POST', '/society', {system: 'relationships', action: 'preference'}), false);
  assert.equal(routeAllowed('POST', '/economy', {action: 'regencyClaim'}), false);
  assert.equal(routeAllowed('DELETE', '/state', {}), false);
  assert.ok(!ALLOW_POST.some(p => /operator|account|join|recover|billing|login|logout|house|character|message|chat/.test(p)));
});

test('memory is bounded and journal is bounded and append-only', () => {
  const w = world(); migrateRowanAgent(w);
  const {token} = mintAgentToken(w, {days: 1});
  for (let k = 0; k < MEMORY_LIMIT + 7; k++) {
    const r = agentGate(w, req('POST', '/agent/memory', token), {op: 'add', topic: 'person', subject: 'npc1', text: 'note ' + k});
    assert.equal(r.status, 200);
  }
  const s = agentState(w);
  assert.equal(s.memory.length, MEMORY_LIMIT);
  assert.equal(s.memory[0].text, 'note 7', 'the oldest notes are evicted first');
  assert.equal(agentGate(w, req('POST', '/agent/memory', token), {op: 'add', topic: 'person', text: 'y'.repeat(501)}).status, 400);
  for (let k = 0; k < JOURNAL_LIMIT + 20; k++) agentGate(w, req('GET', '/operator/alpha/accounts', token), {});
  assert.equal(s.journal.length, JOURNAL_LIMIT);
  const seqs = s.journal.map(e => e.seq);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
});

test('spending is measured from the ledgers, including institution payments that bypass the purse ledger', () => {
  const w = world(); migrateRowanAgent(w);
  const {token} = mintAgentToken(w, {days: 1});
  w.integration = {serial: 4, ledger: [{id: 4, from: 'actor:rowan', to: 'region:r', amount: 1}]};
  w.society = {ledger: [{day: 1, from: 'actor:x', to: 'actor:y', amount: 1}]};
  const r = req('POST', '/trade', token);
  assert.equal(agentGate(w, r, {good: 'food'}), null);
  const before = structuredClone(w);
  // spends 3 to a region and 4 to an institution, then earns 7 back: the purse is unchanged but 7 gold left it
  w.integration.ledger.push({id: 5, from: 'actor:rowan', to: 'region:r', amount: 3}); w.integration.serial = 5;
  w.society.ledger.push({day: 40, from: 'actor:rowan', to: 'institution:grand-library', amount: 4});
  assert.equal(agentSettle(w, before, r), null);
  assert.equal(agentState(w).journal.at(-1).goldSpent, 7);
  assert.equal(agentState(w).usage.realDay.gold, 7);
});

test('a spending breach returns the world as it was, paused', () => {
  const w = world(); migrateRowanAgent(w);
  const {token} = mintAgentToken(w, {days: 1});
  agentState(w).limits.actionGold = 5;
  const r = req('POST', '/trade', token, {'x-agent-reason': 'buy books'});
  assert.equal(agentGate(w, r, {good: 'books'}), null);
  const before = structuredClone(w);
  w.actors.rowan.gold -= 50;
  const out = agentSettle(w, before, r);
  assert.equal(out.status, 423);
  assert.equal(out.world.actors.rowan.gold, 5000);
  assert.equal(agentState(out.world).paused.by, 'limit');
  assert.equal(agentState(out.world).journal.at(-2).attempted, 50);
});

test('the daily-life fallback stands down only while the agent is driving Rowan', () => {
  const w = world(); migrateRowanAgent(w);
  const env = {};
  assert.equal(agentDriving(w, env), false, 'no token: the server fallback runs');
  mintAgentToken(w, {days: 1});
  assert.equal(agentDriving(w, env), false, 'a token alone is not activity');
  agentState(w).lastActionDay = w.day - 1;
  assert.equal(agentDriving(w, env), true);
  assert.equal(agentDriving(w, {ROWAN_AGENT_PAUSED: 'yes'}), false, 'paused: the fallback takes over');
  agentState(w).lastActionDay = w.day - 3;
  assert.equal(agentDriving(w, env), false, 'idle agent: the fallback takes over');
  agentState(w).lastActionDay = w.day;
  const snap = JSON.stringify(w.actors.rowan);
  rowanDailyLife(w);
  assert.equal(JSON.stringify(w.actors.rowan), snap, 'rowanDailyLife did nothing while the agent drives');
  assert.equal(w.rowanHouse?.lastLifeDay, undefined);
});

test('request summaries keep identifiers only, never free text', () => {
  assert.deepEqual(bodySummary({action: 'send', template: 'greeting', to: 'npc-1-2', count: 3, buy: true, text: 'hello there, a long sentence with punctuation!', nested: {a: 1}}),
    {action: 'send', template: 'greeting', to: 'npc-1-2', count: 3, buy: true});
});
