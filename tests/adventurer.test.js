// An adventurer's living: ask for work, be paid from real purses, hire a companion who takes the road with you, and be remembered.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {addActor} from '../engine.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import {careerAction} from '../professions.js';
import {openPositions, employmentAction, currentEmployment} from '../employment.js';
import {companionCandidates, assignCompanion, company, partyView, joinBlock} from '../travel-party.js';
import {personalTravel, travelPlan, localTown} from '../exploration.js';
import {setTrust} from '../trust-store.js';
const secret = 'adventurer-test-secret-12', gold = w => financialSnapshot(w).trackedTotal, base = seedWorld(600); for (let i = 0; i < 30; i++) tick(base, secret);
function world() {
  const w = structuredClone(base); addActor(w, {id: 'rover', name: 'Test Rover', kind: 'player', realm: 'Ashford', regionId: 'region-1', gold: 400, food: 200, soldiers: 0, age: 25, parentIds: [], army: {}, skills: {}, inventory: {}});
  careerAction(w, 'rover', {action: 'join', profession: 'swordsman'}); return w;
}

test('work is offered only for a craft you practise, by employers who trust you and can pay', () => {
  const w = world(), open = openPositions(w, 'rover'); assert.ok(open.length, 'there is work'); assert.ok(open.every(p => p.profession === 'swordsman' && p.wage > 0 && p.employer.id !== 'rowan'));
  const bare = world(); delete bare.actors.rover.professions; assert.deepEqual(openPositions(bare, 'rover'), []);
  for (const x of Object.values(w.actors)) if (x.id !== 'rover') setTrust(x, 'rover', 0); assert.deepEqual(openPositions(w, 'rover'), []);
  assert.throws(() => employmentAction(w, 'rover', {action: 'apply', employer: open[0].employer, profession: 'swordsman'}), /no longer open/);
});

test('a position taken is paid from the employer, and a term served is remembered', () => {
  const w = world(), [p] = openPositions(w, 'rover'), before = gold(w); const c = employmentAction(w, 'rover', {action: 'apply', employer: p.employer, profession: p.profession});
  assert.equal(currentEmployment(w, 'rover').id, c.id); assert.deepEqual(openPositions(w, 'rover'), [], 'one position at a time');
  for (let i = 0; i < 29; i++) tick(w, secret); assert.equal(c.status, 'completed'); assert.ok(c.paid >= p.wage * 4); assert.ok(w.actors.rover.renown >= 2); assert.equal(w.actors.rover.service_record[0].ended, 'completed'); assert.equal(gold(w), before); assert.deepEqual(auditWorld(w).issues, []);
});

test('a hired companion comes on the road, is paid weekly, and leaves with the contract', () => {
  const w = world(), town = localTown(w, 'region-1'), x = Object.values(w.actors).find(a => a.kind === 'npc' && a.regionId === 'region-1' && a.alive && a.age >= 18 && !(a.soldiers > 0) && !a.professions?.swordsman?.active);
  x.professions = {soldier: {active: true, xp: 10, level: 0}}; setTrust(x, 'rover', 90); (w.exploration.locations ??= {}).rover = town; w.exploration.locations[x.id] = town;
  const cand = companionCandidates(w, 'rover').find(c => c.id === x.id) ?? (() => { throw Error('not offered: ' + JSON.stringify(companionCandidates(w, 'rover'))); })();
  assert.match(joinBlock(w, 'rover', x.id), /officer or a hired companion/); const offer = employmentAction(w, 'rover', {action: 'offer', worker: x.id, ...cand}); employmentAction(w, x.id, {action: 'accept', contract: offer.id});
  assert.equal(joinBlock(w, 'rover', x.id), null); assignCompanion(w, 'rover', x.id, true); assert.equal(company(w, 'rover').going[0].id, x.id); assert.equal(partyView(w, 'rover').officers[0].hired, true);
  const dest = Object.values(w.geography.places).find(p => p.type === 'village' && p.region === 'region-1' && localTown(w, p.id) !== town && travelPlan(w, 'rover', p.id).ok); personalTravel(w, 'rover', dest.id); assert.equal(w.exploration.journeys[x.id].with, 'rover');
  const g = x.gold; for (let i = 0; i < 40 && w.exploration.journeys.rover; i++) tick(w, secret); assert.ok(!w.exploration.journeys.rover, 'arrived'); assert.equal(w.exploration.locations[x.id], w.exploration.locations.rover);
  for (let i = 0; i < 8; i++) tick(w, secret); assert.ok(x.gold >= g); assert.equal(currentEmployment(w, x.id).paid > 0, true); employmentAction(w, 'rover', {action: 'dismiss', contract: offer.id}); assert.match(joinBlock(w, 'rover', x.id), /officer or a hired companion/);
});
