// Friendly bouts: the recovered party combat engine reached through a real road encounter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, resolveEncounter} from '../exploration.js';
import {personalCombat, boutView, BOUT_ACTIONS} from '../personal-combat.js';
import {startServer} from './support/isolated-server.mjs';

const SECRET = 'x'.repeat(32);
function setup({companion = false} = {}) {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const [a, foe, friend] = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5');
  a.kind = 'player'; for (const x of [a, foe, friend]) x.health = 100;
  explorationMap(w, a.id);
  w.exploration.encounters[a.id] = {day: w.day, place: w.exploration.locations[a.id], contact: foe.id, name: foe.name, kind: 'roadside pilgrim'};
  if (companion) (w.battleCommand ??= {officers: {}}).officers = {[friend.id]: {officer: friend.id, lord: a.id, status: 'active'}};
  return {w, a, foe, friend};
}
const fight = (w, id, action = 'attack') => { let v = boutView(w, id), n = 0; while (v.status === 'active' && n++ < 25) v = personalCombat(w, id, {action}, SECRET); return v; };
const gold = w => Object.values(w.actors).reduce((n, a) => n + (a.gold ?? 0), 0);

test('a duel runs to a result: one turn spent, no gold moved, nobody dies, recorded once', () => {
  const {w, a, foe} = setup(), before = gold(w), events = w.chronicles?.events.length ?? 0;
  assert.equal(boutView(w, a.id).available, true);
  const v0 = personalCombat(w, a.id, {action: 'start'}, SECRET);
  assert.deepEqual(v0.fighters.map(f => f.id), [a.id, foe.id]);
  const v = fight(w, a.id);
  assert.equal(v.status, 'resolved'); assert.ok(['won', 'lost', 'draw'].includes(v.result));
  assert.ok(a.alive && foe.alive); assert.equal(gold(w), before);
  assert.equal(a.turnBudget.used, 1); assert.equal(w.chronicles.events.length, events + 1);
  assert.throws(() => personalCombat(w, a.id, {action: 'attack'}, SECRET), /No bout/);
  assert.throws(() => personalCombat(w, a.id, {action: 'start'}, SECRET), /already crossed/);
  assert.equal(a.turnBudget.used, 1, 'a refusal costs nothing');
});

test('a sworn officer fights beside you, two against two; anyone else is refused', () => {
  const {w, a, foe, friend} = setup({companion: true});
  assert.deepEqual(boutView(w, a.id).companions.map(c => c.id), [friend.id]);
  assert.throws(() => personalCombat(w, a.id, {action: 'start', companion: foe.id}, SECRET), /companion/);
  const v0 = personalCombat(w, a.id, {action: 'start', companion: friend.id}, SECRET);
  assert.deepEqual([0, 1].map(s => v0.fighters.filter(f => f.side === s).length), [2, 2]);
  assert.equal(new Set(v0.fighters.map(f => f.id)).size, 4);
  assert.equal(personalCombat(w, a.id, {action: 'attack', target: v0.fighters[3].id}, SECRET).round, 1);
  const end = personalCombat(w, a.id, {action: 'surrender'}, SECRET);
  assert.equal(end.status, 'resolved', 'the bout ends when you yield'); assert.equal(end.result, 'lost');
});

test('the same choices give the same bout, a reload keeps it, and the seed is never stored or shown', () => {
  const x = setup(), y = setup();
  for (const s of [x, y]) { personalCombat(s.w, s.a.id, {action: 'start'}, SECRET); personalCombat(s.w, s.a.id, {action: 'attack'}, SECRET); }
  y.w = JSON.parse(JSON.stringify(y.w));
  assert.equal(y.w.personalBouts[y.a.id].encounter.seed, '');
  assert.deepEqual(fight(x.w, x.a.id), fight(y.w, y.a.id));
  assert.ok(!('seed' in boutView(x.w, x.a.id)));
});

test('minors, provisional ages, players, hidden heirs, captives and the badly hurt never fight', () => {
  const cases = {
    minor: ({foe}) => { foe.age = 17; }, provisional: ({foe}) => { foe.provisionalAge = true; }, player: ({foe}) => { foe.accountId = 'x'; },
    hidden: ({w, foe}) => { w.protectedHeirs = {h: {heir: foe.id, parent: 'p', guardian: 'g', status: 'protected'}}; },
    captive: ({w, foe}) => { (w.warLedger ??= {}).captives = {[foe.id]: {}}; }, hurt: ({foe}) => { foe.health = 49; },
    selfHurt: ({a}) => { a.health = 49; }, selfMinor: ({a}) => { a.age = 17; }, gone: ({foe}) => { foe.regionId = 'region-0'; }};
  for (const [name, change] of Object.entries(cases)) {
    const s = setup(); change(s);
    assert.equal(boutView(s.w, s.a.id).available, false, name);
    assert.throws(() => personalCombat(s.w, s.a.id, {action: 'start'}, SECRET), undefined, name);
  }
});

test('invalid actions are refused; moving on or a new day ends the bout without a wound', () => {
  const {w, a} = setup();
  assert.throws(() => personalCombat(w, a.id, {action: 'attack'}, SECRET), /No bout/);
  personalCombat(w, a.id, {action: 'start'}, SECRET);
  for (const action of ['retreat', 'kill', undefined, '__proto__']) assert.throws(() => personalCombat(w, a.id, {action}, SECRET), /Unknown/);
  resolveEncounter(w, a.id, 'continue');
  assert.equal(boutView(w, a.id), null); assert.equal(a.health, 100);
  const s = setup(); personalCombat(s.w, s.a.id, {action: 'start'}, SECRET); s.w.day++;
  assert.throws(() => personalCombat(s.w, s.a.id, {action: 'attack'}, SECRET), /No bout/); assert.equal(s.a.health, 100);
});

test('the settlement page offers every action the server accepts', () => {
  const ui = readFileSync(new URL('../settlement-client.js', import.meta.url), 'utf8');
  for (const a of BOUT_ACTIONS) assert.match(ui, new RegExp(a + ": '"));
});

test('real server route: refused without an encounter, on a temporary world', async () => {
  const srv = await startServer({RUN_CLOCK: 'no'});
  try {
    const token = await srv.join('Bout Tester', 'region-1');
    const r = await srv.call('/personal-combat', {token, body: {action: 'start'}});
    assert.notEqual(r.status, 200); assert.match(JSON.stringify(r.data), /Nobody has stopped you/);
    assert.equal((await srv.call('/exploration', {token})).data.bout, null);
  } finally { await srv.stop(); }
});
