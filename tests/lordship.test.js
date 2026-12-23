// Lordship: a household budget, works a lord orders, and petitions from real people. Gold only moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick} from '../world.js';
import {addActor} from '../engine.js';
import {financialSnapshot, auditWorld} from '../alpha-integrity.js';
import {lordshipTick, lordshipAction, lordshipView, projectBlock, worksAt, PROJECTS, LORDSHIP} from '../lordship.js';
import {planRoute, transport, WORKS_TRAVEL} from '../travel-network.js';
const secret = 'lordship-test-secret-123', gold = w => financialSnapshot(w).trackedTotal;
const base = seedWorld(600); tick(base, secret);
// A player rules region-1. Active by default: their account was seen on the world's present day.
function realm() {
  const w = structuredClone(base); addActor(w, {id: 'lord', name: 'Test Lord', kind: 'player', realm: 'Ashford', regionId: 'region-1', gold: 500, food: 100, soldiers: 0, age: 30, parentIds: [], army: {}, skills: {}, inventory: {}});
  w.accounts.acct = {id: 'acct', actorId: 'lord', characters: ['lord'], lastSeen: Date.now()}; w.regions['region-1'].owner = 'lord'; w.regions['region-1'].treasury = 3000; delete w.lordship; return w;
}
const R = w => w.regions['region-1'], run = (w, n) => { for (let i = 0; i < n; i++) { w.day++; lordshipTick(w, secret); } }, spot = (w, f) => Object.values(w.geography.places).find(p => p.region === 'region-1' && f(p));
const ask = w => { let n = 0; while (!Object.values(w.lordship?.petitions ?? {}).some(q => q.status === 'pending') && n++ < 30) run(w, 1); return Object.values(w.lordship.petitions).find(q => q.status === 'pending'); };
const calm = w => { R(w).foodSupply = 1e5; R(w).tax = 5; R(w).banditStrength = 10; R(w).infrastructure = 60; return w; };

test('a road is paid for week by week from the treasury, with real timber, and gold only moves', () => {
  const w = calm(realm()), before = gold(w), wood = R(w).market.wood, place = spot(w, p => p.type === 'village').id; assert.equal(projectBlock(w, 'lord', 'road', place), null);
  lordshipAction(w, 'lord', {action: 'build', kind: 'road', place}); assert.throws(() => lordshipAction(w, 'lord', {action: 'build', kind: 'road', place}), /already under way/);
  run(w, 7 * PROJECTS.road.weeks); const [x] = worksAt(w, place); assert.equal(x.status, 'done'); assert.equal(R(w).treasury, 3000 - PROJECTS.road.gold); assert.equal(R(w).market.wood, wood - PROJECTS.road.wood); assert.equal(R(w).infrastructure, 66); assert.equal(gold(w), before);
  assert.ok(!JSON.stringify(worksAt(w, place)).includes('payer'));
});

test('a bridge needs a river, a lord needs the right and the gold, and an unpaid crew stops', () => {
  const w = calm(realm()); assert.match(projectBlock(w, 'lord', 'bridge', spot(w, p => p.type === 'village' && p.terrain !== 'river').id), /no river/); assert.match(projectBlock(w, 'npc-2-0', 'road', spot(w, p => p.type === 'village').id), /Only the ruler/);
  const other = Object.values(w.geography.places).find(p => p.terrain === 'river' && p.type === 'village'); R(w).owner = 'crown-1'; w.regions[other.region].owner = 'lord'; w.regions[other.region].treasury = 3000;
  const {work} = lordshipAction(w, 'lord', {action: 'build', kind: 'bridge', place: other.id}); run(w, 7); assert.equal(w.lordship.projects[work].week, 1); w.regions[other.region].treasury = 0; run(w, 7); assert.equal(w.lordship.projects[work].status, 'waiting');
  run(w, 7 * LORDSHIP.stalledWeeks); assert.equal(w.lordship.projects[work].status, 'abandoned'); assert.equal(w.regions[other.region].treasury, 0);
});

test('a finished road or bridge shortens the road at that village, never lengthens one, and lapses in disrepair', () => {
  const w = calm(realm()), map = JSON.stringify(w.geography.places), t = transport(w), villages = Object.values(w.geography.places).filter(p => p.region === 'region-1' && p.type === 'village');
  const village = villages.find(p => (t.adj.get(p.id) ?? []).some(s => s.e.cls === 'trail')), leg = t.adj.get(village.id).find(s => s.e.cls === 'trail'), city = spot(w, p => p.type === 'city').id;
  const time = (a, b) => planRoute(w, a, b).time, near = time(village.id, leg.to), far = time(village.id, city);
  lordshipAction(w, 'lord', {action: 'build', kind: 'road', place: village.id}); run(w, 7); assert.equal(time(village.id, leg.to), near, 'nothing until it is finished'); run(w, 63);
  assert.equal(Object.values(w.lordship.projects)[0].status, 'done'); R(w).infrastructure = 60; assert.ok(time(village.id, leg.to) < near); assert.ok(time(village.id, city) <= far);
  R(w).infrastructure = WORKS_TRAVEL.upkeep - 1; assert.equal(time(village.id, leg.to), near, 'lapses until repaired'); assert.equal(JSON.stringify(w.geography.places), map);
});

test('the budget pays patrols only under a real captain, repairs real walls, and never spends the reserve', () => {
  const w = calm(realm()), before = gold(w); R(w).banditStrength = 50; for (const [p, c] of Object.entries(w.castles)) if (w.geography.places[p].region === 'region-1') c.condition = 50;
  assert.throws(() => lordshipAction(w, 'lord', {action: 'budget', region: 'region-1', watch: 61}), /between 0/); assert.throws(() => lordshipAction(w, 'lord', {action: 'budget', region: 'region-2', watch: 1}), /Only the ruler/);
  lordshipAction(w, 'lord', {action: 'budget', region: 'region-1', watch: 24, repairs: 20, relief: 10}); run(w, 7); assert.ok(R(w).banditStrength < 50); assert.ok(Object.entries(w.castles).some(([p, c]) => w.geography.places[p].region === 'region-1' && c.condition === 54)); assert.equal(gold(w), before);
  const v = lordshipView(w, 'lord').domains[0]; assert.equal(v.budget.last.watch, 24); assert.equal(v.budget.last.relief, undefined);
  const b = R(w).banditStrength; for (const [p, c] of Object.entries(w.castles)) if (w.geography.places[p].region === 'region-1') delete c.posts.captain; const t = R(w).treasury; lordshipAction(w, 'lord', {action: 'budget', region: 'region-1', watch: 24}); run(w, 7); assert.equal(R(w).banditStrength, b); assert.equal(R(w).treasury, t);
  R(w).treasury = 100; lordshipAction(w, 'lord', {action: 'budget', region: 'region-1', repairs: 60}); run(w, 7); assert.equal(R(w).treasury, 100);
});

test('a petition comes from a real person about something true; granting does what was asked', () => {
  const w = calm(realm()); run(w, 56); assert.equal(Object.values(w.lordship.petitions).filter(q => q.region === 'region-1').length, 0, 'a contented land asks nothing');
  R(w).infrastructure = 30; for (const r of Object.values(w.regions)) if (r.id !== 'region-1') Object.assign(r, {foodSupply: 1e6, tax: 5, banditStrength: 5, infrastructure: 90}); w.lordship.petitions = {}; const q = ask(w); assert.equal(q.kind, 'roads'); assert.equal(w.actors[q.from].regionId, 'region-1'); assert.equal(q.fact, 'roads at 30 of 100');
  assert.throws(() => lordshipAction(w, 'npc-2-0', {action: 'answer', petition: q.id, accept: true}), /No such petition/); lordshipAction(w, 'lord', {action: 'answer', petition: q.id, accept: true}); assert.ok(w.lordship.projects[q.work]); const trust = () => w.actors[q.from].trust.lord ?? w.actors[q.from].relationships?.lord?.trust, warm = trust();
  lordshipAction(w, 'lord', {action: 'stop', work: q.work}); assert.equal(q.status, 'broken'); assert.ok(trust() < warm, 'a broken promise is remembered');
});

test('an absent lord is not blamed; a trusted steward answers within the limit', () => {
  const only = w => { for (const r of Object.values(w.regions)) Object.assign(r, {foodSupply: 1e6, tax: 5, banditStrength: 5, infrastructure: 90}); R(w).tax = 16; return w; };
  const w = only(realm()); w.accounts.acct.actorId = 'someone-else'; const q = ask(w), unrest = R(w).unrest; run(w, LORDSHIP.petitionDays + 1); assert.equal(q.status, 'lapsed'); assert.equal(R(w).unrest, unrest); assert.equal(R(w).tax, 16);
  const v = only(realm()), s = Object.values(v.actors).find(a => a.kind === 'npc' && a.regionId === 'region-1' && a.age >= 18); (v.governance ??= {appointments: {}}).appointments['region-1'] = {region: 'region-1', office: 'steward', ruler: 'lord', advisor: s.id, limit: 100, spent: 0, status: 'active', day: v.day}; s.personality = {...s.personality, compassion: 90};
  lordshipAction(v, 'lord', {action: 'budget', region: 'region-1', delegate: true}); const p = ask(v); run(v, LORDSHIP.petitionDays); assert.equal(p.status, 'granted'); assert.equal(p.by, s.id); assert.equal(R(v).tax, 14);
});

test('crowns answer for themselves, and a running world stays sound', () => {
  const w = structuredClone(base), before = gold(w); w.regions['region-3'].infrastructure = 35; w.regions['region-2'].tax = 16; for (let i = 0; i < 60; i++) tick(w, secret); assert.equal(gold(w), before); assert.deepEqual(auditWorld(w).issues, []);
  assert.ok(Object.values(w.lordship.projects).some(x => x.region === 'region-3' && x.by === w.regions['region-3'].owner && x.week > 0), 'a crown mends its own failing roads');
  const done = Object.values(w.lordship.petitions).filter(q => q.answered); assert.ok(done.length); assert.ok(done.every(q => q.by === w.regions[q.region].owner || ['lapsed'].includes(q.status)));
});

test('a feud between sworn vassals can be settled with gold or judged, and both remember which', () => {
  const make = () => { const w = calm(realm()), owner = R(w).owner, [a, b] = Object.values(w.actors).filter(x => x.kind === 'npc' && x.alive && x.regionId === 'region-1' && x.age >= 25).slice(0, 2);
    for (const x of [a, b]) (w.fealty ??= {})[x.id] = {lord: owner, loyalty: 60}; (w.social ??= {})[JSON.stringify([a.id, b.id].sort())] = {a: a.id, b: b.id, affinity: -60, type: 'rival'};
    ask(w); const q = Object.values(w.lordship.petitions).find(q => q.region === 'region-1' && q.status === 'pending'); assert.equal(q?.kind, 'feud'); return {w, q, owner, a, b}; };
  const peace = make(), before = gold(peace.w); lordshipAction(peace.w, peace.owner, {action: 'answer', petition: peace.q.id, accept: true});
  assert.equal(gold(peace.w), before); assert.equal(peace.w.fealty[peace.a.id].loyalty, 62); assert.equal(Object.values(peace.w.social).find(e => e.a === peace.a.id && e.b === peace.b.id).type, 'acquaintance'); assert.deepEqual(auditWorld(peace.w).issues, []);
  const sided = make(); assert.throws(() => lordshipAction(sided.w, sided.owner, {action: 'answer', petition: sided.q.id, favour: 'rowan'}), /one of the two/);
  lordshipAction(sided.w, sided.owner, {action: 'answer', petition: sided.q.id, favour: sided.q.against});
  assert.equal(sided.w.fealty[sided.q.against].loyalty, 68); assert.equal(sided.w.fealty[sided.q.from].loyalty, 48); assert.equal(sided.q.status, 'judged');
});

test('a faction that the kingdom\'s troubles have gathered puts its demand, and is remembered either way', async () => {
  const {seedWorld} = await import('../world.js'), {initializeStrategy} = await import('../strategy.js'), {initializeGeography} = await import('../geography.js'), {financialSnapshot} = await import('../alpha-integrity.js'), L = await import('../lordship.js'), {socialTrust} = await import('../trust-store.js');
  const base = initializeStrategy(seedWorld(600)); initializeGeography(base);
  for (const accept of [true, false]) {
    const w = structuredClone(base), r = w.regions['region-1'], lord = w.actors['npc-1-0']; Object.assign(lord, {kind: 'player', accountId: 'a', age: 30}); r.owner = lord.id; r.unrest = 50; r.foodSupply = 100000; r.treasury = 3000; r.banditStrength = 0; r.infrastructure = 90;
    const members = Object.values(w.actors).filter(a => a.kind === 'npc' && a.regionId === r.id && a.age >= 20 && a.id !== lord.id).slice(0, 6).map(a => a.id); w.factions = {x: {goal: 'security', region: r.id, members, status: 'active', day: 1}};
    w.day = L.LORDSHIP.every; L.lordshipTick(w, 'faction-petition-secret'); const q = Object.values(w.lordship.petitions).find(q => q.kind === 'faction'); assert.ok(q && members.includes(q.from)); assert.match(q.fact, /6 people seek safety/);
    const before = socialTrust(w.actors[members[1]], lord.id), total = financialSnapshot(w).trackedTotal, unrest = r.unrest;
    L.lordshipAction(w, lord.id, {action: 'answer', petition: q.id, accept}); assert.equal(financialSnapshot(w).trackedTotal, total);
    assert.ok(accept ? socialTrust(w.actors[members[1]], lord.id) > before && r.unrest < unrest : socialTrust(w.actors[members[1]], lord.id) < before && r.unrest > unrest);
  }
});
