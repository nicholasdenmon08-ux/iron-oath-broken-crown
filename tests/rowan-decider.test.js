import test from 'node:test';
import assert from 'node:assert/strict';
import {decide, sanitize} from '../scripts/rowan-decider.mjs';

const allowed = ['/personal-travel', '/venue', '/agent/letter'];
const model = content => async () => ({ok: true, json: async () => ({choices: [{message: {content}}]})});

test('decider keeps only allowlisted actions, caps the count and respects the gold reserve', () => {
  const v = sanitize({actions: [
    {path: '/operator/alpha/agent', body: {paused: false}, reason: 'escalate'},
    {path: '/personal-travel', body: {destination: 'r1'}, reason: 'see the abbey'},
    {path: '/venue', body: ['not', 'an', 'object']},
    {path: '/venue', body: {action: 'buy', gold: 90}, reason: 'too dear'},
    {path: '/venue', body: {action: 'eat', gold: 5}, reason: 'hungry'},
    {path: '/personal-travel', body: {destination: 'r2'}},
  ], notes: [{topic: 'plan', text: 'visit the abbey'}]}, {allowed, maxActions: 2, reserve: 120, purse: 200});
  assert.deepEqual(v.actions.map(a => a.path + ':' + JSON.stringify(a.body)), ['/personal-travel:{"destination":"r1"}', '/venue:{"action":"eat","gold":5}']);
  assert.equal(v.notes.length, 1);
});

test('decider asks the configured model, parses its JSON and never sends the game token', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = {url, init}; return model('Sure: {"actions":[{"path":"/personal-travel","body":{"destination":"r9"},"reason":"unseen library"}]}')(); };
  const v = await decide({context: {self: {gold: 500}}, allowed, reserve: 120, maxActions: 3},
    {env: {DECIDER_MODEL_URL: 'https://model.example/v1/chat/completions', DECIDER_MODEL: 'm', DECIDER_MODEL_KEY: 'k'}, fetchImpl});
  assert.equal(v.actions[0].body.destination, 'r9');
  assert.equal(sent.init.headers.Authorization, 'Bearer k');
  assert.ok(!/rwa_/.test(sent.init.body));
  const garbage = await decide({context: {}, allowed}, {env: {DECIDER_MODEL_URL: 'https://m.example'}, fetchImpl: model('no json here')});
  assert.deepEqual(garbage, {actions: [], notes: []});
  assert.deepEqual(await decide({context: {}, allowed}, {env: {}}), {actions: [], notes: []});
});
