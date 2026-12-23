// Delegated work: officials carry several operations at once in world time while the ruler does other things.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap} from '../exploration.js';
import {canSpendTurn} from '../integration.js';
import {recordPresence} from '../absence.js';
import {castleTick, guardsOf} from '../castles.js';
import {dutyBlock} from '../travel-party.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import * as C from '../royal-council.js';

const SECRET = 'royal-council-secret-01', gold = w => financialSnapshot(w).trackedTotal;
const base = (() => { const w = initializeStrategy(seedWorld(600)); initializeGeography(w); explorationMap(w, 'npc-1-0'); w.day++; castleTick(w); w.day += 9; castleTick(w); return w; })();
const week = w => { w.day = Math.floor(w.day / 7) * 7 + 7; C.royalCouncilTick(w); };
function ruler() {
  const w = structuredClone(base), r = w.regions['region-1'], a = w.actors['npc-1-0']; Object.assign(a, {kind: 'player', accountId: 'acct', gold: 2000, food: 500, regionId: r.id}); (w.accounts ??= {}).acct = {id: 'acct', actorId: a.id}; r.owner = a.id; r.treasury = 4000; r.banditStrength = 60; recordPresence(w, 'acct');
  const officials = () => C.officialsOf(w, r.id).filter(x => x.id !== a.id), who = (kind, taken = []) => officials().find(x => C.KINDS[kind].offices.includes(x.office) && !taken.includes(x.id))?.id;
  return {w, r, a, id: a.id, officials, who};
}
function three(t) {
  const {w, r, id, who} = t, patrol = who('patrol'), provision = who('provision', [patrol]), guard = who('guard', [patrol, provision]), castle = C.royalCouncilView(w, id).domains[0].castles[0];
  return [C.order(w, id, {kind: 'patrol', region: r.id, official: patrol, budget: 96, weeks: 4}), C.order(w, id, {kind: 'provision', region: r.id, official: provision, budget: 300, weeks: 4}), C.order(w, id, {kind: 'guard', region: r.id, official: guard, place: castle.id, target: Math.min(8, castle.guards + 3)})];
}

test('three operations run at once while the ruler travels, spend only what they were given, and survive a restart', () => {
  const t = ruler(), {w, r, a, id} = t; r.foodSupply = 100000; const [p, g, u] = three(t), total = gold(w), had = guardsOf(w, u.place).length, food = r.foodSupply;
  assert.ok(canSpendTurn(w, id)); assert.equal(a.turnBudget, undefined, 'delegating costs no daily turn');
  w.travel ??= {}; w.travel[id] = {to: 'region-2'}; week(w); week(w);
  const copy = JSON.parse(JSON.stringify(w)); week(copy); week(w); assert.deepEqual(copy.royalCouncil, w.royalCouncil);
  assert.ok(p.steps >= 3 && g.steps >= 1 && guardsOf(w, u.place).length > had); assert.ok(r.banditStrength < 60); assert.ok(g.food > 0 && g.spent <= g.budget && p.spent <= p.budget); assert.equal(gold(w), total); assert.deepEqual(auditWorld(w).issues, []);
});

test('nobody carries two orders, a kingdom has a limit, and only its ruler or regent gives them', () => {
  const t = ruler(), {w, r, id, who} = t, official = who('patrol');
  assert.throws(() => C.order(w, 'npc-1-1', {kind: 'patrol', region: r.id, official, budget: 96}), /Only the ruler/);
  assert.throws(() => C.order(w, id, {kind: 'patrol', region: 'region-2', official, budget: 96}), /Only the ruler/);
  assert.throws(() => C.order(w, id, {kind: 'patrol', region: r.id, official: 'npc-1-5', budget: 96}), /office covers/);
  assert.throws(() => C.order(w, id, {kind: 'patrol', region: r.id, official, budget: 999999}), /between 0 and/);
  C.order(w, id, {kind: 'patrol', region: r.id, official, budget: 96});
  assert.throws(() => C.order(w, id, {kind: 'guard', region: r.id, official, place: 'x', target: 4}), /already has work/); assert.match(dutyBlock(w, official), /household|royal operation/);
  r.infrastructure = 0; const other = who('provision', [official]); C.order(w, id, {kind: 'provision', region: r.id, official: other, budget: 100});
  assert.throws(() => C.order(w, id, {kind: 'patrol', region: r.id, official: who('patrol', [official, other]), budget: 96}), /no more than 2/);
});

test('a spent budget stops the work and asks; approval carries it on; cancelling ends it', () => {
  const t = ruler(), {w, r, id, who} = t, o = C.order(w, id, {kind: 'patrol', region: r.id, official: who('patrol'), budget: 24, weeks: 0});
  week(w); week(w); assert.equal(o.status, 'escalated'); assert.equal(o.spent, 24); assert.ok(w.notices.some(n => n.actor === id && /spent its budget/.test(n.text)));
  assert.throws(() => C.approve(w, id, o.id, 10), /larger total/); C.approve(w, id, o.id, 72); week(w); assert.equal(o.status, 'active'); assert.equal(o.spent, 48);
  C.cancel(w, id, o.id); week(w); assert.equal(o.status, 'cancelled'); assert.equal(o.spent, 48); assert.throws(() => C.cancel(w, id, o.id), /not an operation of yours/);
});

test('an empty treasury or a missing official holds the work, and a lost kingdom ends it', () => {
  const t = ruler(), {w, r, id, who} = t, official = who('patrol'), o = C.order(w, id, {kind: 'patrol', region: r.id, official, budget: 500, weeks: 0});
  r.treasury = 0; week(w); assert.equal(o.status, 'waiting'); assert.equal(o.spent, 0);
  r.treasury = 4000; w.actors[official].alive = false; week(w); assert.equal(o.status, 'waiting'); w.actors[official].alive = true; week(w); assert.equal(o.status, 'active');
  r.owner = 'crown-1'; week(w); assert.equal(o.status, 'cancelled');
});

test('works are built by the crew under an official, and an embassy delivers a real offer', () => {
  const t = ruler(), {w, r, id, who} = t; r.infrastructure = 80; r.market.wood = 500;
  const village = Object.values(w.geography.places).find(p => p.region === r.id && p.type === 'village'), builder = who('works'), envoy = who('envoy', [builder]);
  const o = C.order(w, id, {kind: 'works', region: r.id, official: builder, work: 'road', place: village.id}), total = gold(w);
  assert.equal(w.lordship.projects[o.work].status, 'building');
  w.lordship.projects[o.work].status = 'done'; week(w); assert.equal(o.status, 'done'); assert.equal(gold(w), total);
  if (envoy) { const e = C.order(w, id, {kind: 'envoy', region: r.id, official: envoy, to: 'region-2', accord: 'trade'}); week(w); week(w); assert.equal(e.status, 'done'); assert.ok(Object.values(w.accords.offers).some(x => x.from === r.id && x.to === 'region-2') || Object.values(w.accords.active).length); }
});

test('crowns run their own kingdoms the same way, and the world stays whole', () => {
  const w = structuredClone(base); w.regions['region-2'].banditStrength = 80; const total = gold(w); for (let i = 0; i < 30; i++) tick(w, SECRET);
  const o = Object.values(w.royalCouncil.operations).find(o => o.ruler === 'crown-2' && o.kind === 'patrol'); assert.ok(o); assert.equal(gold(w), total); assert.deepEqual(auditWorld(w).issues, []);
  o.spent = o.budget; o.status = 'active'; week(w); assert.equal(o.status, 'done', 'a crown is never left waiting on itself');
});

test('a disloyal official takes from the money, is suspected, and an audit recovers it; an honest one is offended', () => {
  const t = ruler(), {w, r, id, who} = t, official = who('patrol'), a = w.actors[official]; a.ambition = 'wealth'; a.trust = {[id]: 10}; assert.ok(C.crooked(w, {official, ruler: id}));
  const o = C.order(w, id, {kind: 'patrol', region: r.id, official, budget: 500, weeks: 0}), total = gold(w), had = a.gold;
  for (let i = 0; i < 5; i++) week(w);
  assert.equal(o.skimmed, 15); assert.equal(a.gold, had + 15); assert.ok(w.notices.some(n => n.actor === id && /do not add up/.test(n.text))); assert.equal(C.royalCouncilView(w, id).domains[0].operations[0].loss, null, 'the sum is unknown until the books are read');
  const treasury = r.treasury, found = C.audit(w, id, o.id); assert.equal(found.found, 15); assert.equal(r.treasury, treasury - C.ROYAL.audit + 15); assert.equal(o.status, 'cancelled'); assert.equal(gold(w), total); assert.throws(() => C.audit(w, id, o.id), /have been read/);
  const honest = who('provision', [official]); w.actors[honest].trust = {[id]: 70}; r.foodSupply = 100000; const p = C.order(w, id, {kind: 'provision', region: r.id, official: honest, budget: 300}); week(w);
  assert.equal(C.audit(w, id, p.id).found, 0); assert.equal(p.status, 'active'); assert.ok(w.actors[honest].trust[id] < 70);
});

test('work passes to another official with its progress; a noticed shortfall must be read first', () => {
  const t = ruler(), {w, r, id, officials} = t; const [p] = three(t); week(w);
  const free = officials().filter(x => C.KINDS.patrol.offices.includes(x.office) && x.id !== p.official && !C.operationOf(w, x.id)); assert.ok(free.length, 'a second officer to hand it to');
  const steps = p.steps, spent = p.spent; assert.throws(() => C.royalCouncilAction(w, id, {action: 'reassign', operation: p.id, official: p.official}), /free to take it up/); assert.throws(() => C.reassign(w, 'npc-2-0', p.id, free[0].id), /not an operation of yours/);
  C.reassign(w, id, p.id, free[0].id); assert.equal(p.official, free[0].id); assert.equal(p.steps, steps); assert.equal(p.spent, spent); assert.equal(C.operationOf(w, free[0].id).id, p.id);
  const before = p.official; p.skimmed = 20; p.suspected = true; const other = officials().find(x => C.KINDS.patrol.offices.includes(x.office) && x.id !== before && !C.operationOf(w, x.id));
  if (other) assert.throws(() => C.reassign(w, id, p.id, other.id), /Read the books/);
});
