import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {partyAction, partyTravelView} from '../player-party.js';

const START = 'region-5-p0-c0-f1', SECRET = 'test-world-secret-123456789';
function world() {
  const w = seedWorld(600); initializeGeography(w); w.exploration = {journeys: {}, locations: {}, encounters: {}};
  for (const [id, acc] of [['delmont', 'n'], ['mccray', 'c']]) { Object.assign(w.actors[id], {kind: 'player', accountId: acc, age: 42, health: 100, regionId: 'region-5', food: 500, gold: 50, soldiers: 0, army: {}}); w.exploration.locations[id] = START; w.accounts[acc] = {actorId: id}; }
  return w;
}
const act = (w, id, body) => partyAction(w, id, body, SECRET), other = {delmont: 'mccray', mccray: 'delmont'}, view = partyTravelView;
const sum = (w, k) => w.actors.delmont[k] + w.actors.mccray[k];

test('gold and food change hands and none is made or lost; one of each a day', () => {
  const w = world(), gold = sum(w, 'gold'), food = sum(w, 'food'); const r = act(w, 'delmont', {action: 'give', other: 'mccray', gold: 20}); assert.equal(r.tell, 'mccray'); assert.match(r.note, /gave you 20 gold/);
  act(w, 'delmont', {action: 'give', other: 'mccray', food: 30}); assert.deepEqual([w.actors.mccray.gold, w.actors.mccray.food], [70, 530]); assert.deepEqual([sum(w, 'gold'), sum(w, 'food')], [gold, food]);
  assert.throws(() => act(w, 'delmont', {action: 'give', other: 'mccray', food: 1})); for (const bad of [{food: -5}, {food: 1.5}, {food: 101}, {gold: 5, food: 5}, {}, {item: 'nothing'}]) assert.throws(() => act(w, 'mccray', {action: 'give', other: 'delmont', ...bad}), undefined, JSON.stringify(bad));
  assert.deepEqual([sum(w, 'gold'), sum(w, 'food')], [gold, food]);
});
test('players speak in set phrases only, and only face to face', () => {
  const w = world(), before = JSON.stringify(w); assert.match(act(w, 'delmont', {action: 'say', other: 'mccray', phrase: 'follow'}).note, /Follow me/); assert.equal(JSON.stringify(w), before, 'nothing said is kept');
  for (const phrase of ['my own words', '__proto__', undefined]) assert.throws(() => act(w, 'delmont', {action: 'say', other: 'mccray', phrase}));
  w.accounts.c.blocked = ['n']; assert.throws(() => act(w, 'delmont', {action: 'say', other: 'mccray', phrase: 'greet'})); w.accounts.c.blocked = []; w.exploration.locations.mccray = 'region-5-p0-c0-f0-fort'; assert.throws(() => act(w, 'delmont', {action: 'say', other: 'mccray', phrase: 'greet'}), /same settlement/);
});
test('a bout needs both to agree, waits for both orders, hides the first order, and nobody dies or pays', () => {
  const w = world(), gold = sum(w, 'gold'); act(w, 'delmont', {action: 'bout-ask', other: 'mccray'}); assert.equal(view(w, 'delmont').bout.status, 'asked'); assert.equal(view(w, 'mccray').bout.status, 'invited');
  assert.throws(() => act(w, 'delmont', {action: 'bout-answer', accept: true}), /waiting for your answer/); act(w, 'mccray', {action: 'bout-answer', accept: true}); assert.equal(view(w, 'mccray').bout.status, 'active');
  act(w, 'delmont', {action: 'bout-order', order: 'heavy', round: 0}); const seen = view(w, 'mccray').bout; assert.equal(seen.round, 0); assert.equal(seen.theyChose, true); assert.ok(!JSON.stringify(seen).includes('"chosen":"heavy"')); assert.throws(() => act(w, 'delmont', {action: 'bout-order', order: 'attack', round: 0}), /waiting/);
  act(w, 'mccray', {action: 'bout-order', order: 'attack', round: 0}); assert.equal(view(w, 'mccray').bout.round, 1); assert.equal(w.playerBouts[0].encounter.seed, '', 'the seed is never stored'); assert.throws(() => act(w, 'mccray', {action: 'bout-order', order: 'attack', round: 0}), /already fought/);
  for (let i = 1; i < 20 && view(w, 'delmont').bout.status === 'active'; i++) for (const id of ['delmont', 'mccray']) act(w, id, {action: 'bout-order', order: 'attack', round: i});
  const [a, b] = [view(w, 'delmont').bout, view(w, 'mccray').bout]; assert.equal(a.status, 'over'); assert.deepEqual([a.result, b.result].sort(), ['lost', 'won']); assert.ok(w.actors.delmont.alive && w.actors.mccray.alive); assert.equal(sum(w, 'gold'), gold);
});
test('no, yielding, and calling it off all end it; a new day clears it; a child or the badly hurt cannot be challenged', () => {
  let w = world(); act(w, 'delmont', {action: 'bout-ask', other: 'mccray'}); act(w, 'mccray', {action: 'bout-answer', accept: false}); assert.equal(view(w, 'delmont').bout, null);
  act(w, 'delmont', {action: 'bout-ask', other: 'mccray'}); act(w, 'mccray', {action: 'bout-answer', accept: true}); act(w, 'mccray', {action: 'bout-order', order: 'surrender', round: 0}); assert.equal(view(w, 'delmont').bout.result, 'won'); assert.equal(w.actors.mccray.health, 100);
  act(w, 'mccray', {action: 'bout-ask', other: 'delmont'}); act(w, 'delmont', {action: 'bout-end'}); w.day++; assert.equal(view(w, 'delmont').bout, null);
  w.actors.mccray.health = 5; assert.throws(() => act(w, 'delmont', {action: 'bout-ask', other: 'mccray'}), /too badly hurt/); w.actors.mccray.health = 100; w.actors.mccray.age = 15; assert.throws(() => act(w, 'delmont', {action: 'bout-ask', other: 'mccray'}), /adult/);
});
test('a late reply never replaces a newer one on screen', async () => {
  const said = [], el = () => ({style: {}, dataset: {}, classList: {add() {}}, children: [], isConnected: true, append(...k) { this.children.push(...k); }, replaceChildren(...k) { this.children = k; }, setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], focus() {}, remove() { this.isConnected = false; }, set textContent(v) { if (/^Round/.test(v)) said.push(v); }});
  const page = {body: el(), head: el(), createElement: el, createElementNS: el, createTextNode: t => ({t, nodeType: 3}), addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, dispatchEvent() {}}, had = globalThis.document; globalThis.document = page;
  try {
    const {checkParty} = await import('../player-party-ui.js'), bout = round => ({invite: null, bout: {status: 'active', other: 'm', name: 'Lord McCray', round, actions: ['attack'], chosen: null, theyChose: false, result: null, fighters: [], events: []}});
    await checkParty({api: async () => bout(0)}); let late; const slow = checkParty({api: () => new Promise(r => { late = r; })}); await checkParty({api: async () => bout(2)}); late(bout(1)); await slow; assert.deepEqual(said.map(t => t.slice(0, 8)), ['Round 1.', 'Round 3.']);
  } finally { globalThis.document = had; }
});
