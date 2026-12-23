// From the ranks to knighthood: titles come only from real service, and only a kingdom's ruler knights.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import * as M from '../military-career.js';

const SECRET = 'military-career-secret-1', gold = w => financialSnapshot(w).trackedTotal;
const base = initializeStrategy(seedWorld(600)); initializeGeography(base);
function setup() { const w = structuredClone(base), a = w.actors['npc-1-0'], t = w.actors['npc-1-1']; Object.assign(a, {kind: 'player', accountId: 'acct', gold: 200, age: 30}); t.age = 30; w.regions['region-1'].owner = a.id; return {w, a, t}; }

test('service and battles make a veteran; drill alone stops short of an officer', () => {
  const {w, t} = setup(); assert.equal(M.careerOf(w, t.id).title, null);
  w.castles = {x: {posts: {}, vacant: {}, guards: [{id: t.id, arrives: 0}], history: [], stores: 0, condition: 70}};
  for (let d = 28; d <= 28 * 60; d += 28) { w.day = d; M.militaryCareerTick(w); }
  const c = M.careerOf(w, t.id); assert.equal(c.title, 'Veteran'); assert.equal(c.experience, M.CAREER.drill); assert.ok(c.served >= M.CAREER.veteranDays);
});

test('only the ruler knights, only the deserving, with a gift from their own purse', () => {
  const {w, a, t} = setup(), total = gold(w);
  assert.throws(() => M.knight(w, a.id, t.id), /not yet earned/); t.military = {experience: 0, victories: 3, defeats: 0};
  assert.throws(() => M.knight(w, 'crown-2', t.id), /Only the ruler/); assert.throws(() => M.knight(w, a.id, a.id), /someone else/);
  assert.ok(M.militaryCareerView(w, a.id).worthy.some(x => x.id === t.id)); const had = t.gold;
  M.knight(w, a.id, t.id); assert.equal(t.gold, had + M.CAREER.gift); assert.equal(M.careerOf(w, t.id).title, 'Knight'); assert.equal(gold(w), total); assert.throws(() => M.knight(w, a.id, t.id), /already/);
  t.soldiers = 30; assert.equal(M.careerOf(w, t.id).title, 'Knight commander');
});

test('the captain of the winning side is honoured once, and crowns knight their own in time', () => {
  const {w, t} = setup(); w.realmWars = {serial: 1, records: {1: {id: '1', status: 'ended', attacker: 'region-2', defender: 'region-3', captains: {attacker: t.id}, terms: {by: 'attacker', reparations: 100, cede: [], restore: []}}}, grievances: {}, truces: {}, debts: [], breaches: [], history: []};
  w.day = 7; M.militaryCareerTick(w); w.day = 14; M.militaryCareerTick(w); assert.equal(t.military.experience, M.CAREER.victoryXp); assert.equal(t.renown, M.CAREER.renown);
  const s = structuredClone(base), v = Object.values(s.actors).find(x => x.kind === 'npc' && x.regionId === 'region-2' && x.age >= 25); v.military = {experience: 50, victories: 4, defeats: 0}; const total = gold(s); s.day = M.CAREER.between; M.militaryCareerTick(s);
  assert.ok(v.military.knighted); assert.equal(gold(s), total);
});

test('a year of the world makes soldiers of its guards without breaking it', () => {
  const w = structuredClone(base), total = gold(w); for (let i = 0; i < 200; i++) tick(w, SECRET);
  assert.ok(Object.values(w.actors).some(a => (a.military?.served ?? 0) >= 112)); assert.equal(gold(w), total); assert.deepEqual(auditWorld(w).issues, []);
});

test('gear carried through a won war remembers it, and keeps that when it is inherited', async () => {
  const {grantItem, equip, markDeed, provenance, inheritItems} = await import('../possessions.js'), {gearView} = await import('../gear-view.js');
  const a = {id: 'a', alive: true}, b = {id: 'b', alive: true}, blade = grantItem(a, 'riding_gear'), idle = grantItem(a, 'book'); equip(a, blade);
  markDeed(a, 40, 'won the war of Ashford and Redvale'); assert.deepEqual(provenance(a.items[idle]), []);
  for (let day = 41; day < 80; day++) markDeed(a, day, 'won another'); assert.equal(a.items[blade].history.length, 20); assert.equal(a.items[blade].history[0].event, 'earned');
  inheritItems(a, b); const shown = gearView(b).items.find(i => i.id === blade).provenance; assert.equal(shown.at(-1), 'Passed down as an inheritance'); assert.match(shown[0], /Carried when its bearer won/); assert.ok(!shown.join().includes(' a '));
});
