// Enlisted castle guards: existing people, paid and fed, who patrol and help hold the land.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {explorationMap, explorationTick} from '../exploration.js';
import {castleTick, castleAction, castleView, guardsOf, GUARD} from '../castles.js';
import {holdingForce} from '../realm-wars.js';
import {residenceOf, dutyOf} from '../settlement-view.js';
import {dutyBlock} from '../travel-party.js';
import {financialSnapshot} from '../alpha-integrity.js';
const SECRET = 'x'.repeat(32), gold = w => financialSnapshot(w).trackedTotal;
const day = (w, n = 1) => { for (let i = 0; i < n; i++) { w.day++; explorationTick(w, SECRET); castleTick(w); } };
function setup() { const w = initializeStrategy(seedWorld(600)); explorationMap(w, 'npc-1-0'); day(w, 90); return w; }
const all = w => Object.values(w.castles).flatMap(c => [...Object.values(c.posts), ...c.guards ?? []].map(q => q.id));

test('households run by custom enlist existing people, once each, pay them and keep nobody twice', () => {
  const w = setup(), before = Object.keys(w.actors).length, total = gold(w), guards = Object.entries(w.castles).flatMap(([p, c]) => (c.guards ?? []).map(g => [p, g]));
  assert.ok(guards.length >= 6); assert.equal(new Set(all(w)).size, all(w).length);
  for (const c of Object.values(w.castles)) assert.ok((c.guards?.length ?? 0) <= GUARD.custom);
  const [place, g] = guards[0], had = w.actors[g.id].gold; day(w, 14);
  assert.ok(w.actors[g.id].gold > had); assert.equal(Object.keys(w.actors).length, before); assert.equal(gold(w), total);
  assert.equal(residenceOf(w, w.actors[g.id]), place); assert.match(dutyOf(w, w.actors[g.id]).role, /^Guard of /); assert.match(dutyBlock(w, g.id), /household of/);
});

test('guards on duty thin the bandits and count toward holding the land', () => {
  const w = setup(), r = w.regions['region-1'], idle = structuredClone(w);
  for (const c of Object.values(idle.castles)) c.guards = [];
  assert.ok(holdingForce(w, r) > holdingForce(idle, idle.regions['region-1']));
  r.banditStrength = idle.regions['region-1'].banditStrength = 50; w.day = idle.day = Math.floor(w.day / 7) * 7 + 6; day(w); day(idle);
  assert.ok(r.banditStrength < idle.regions['region-1'].banditStrength); assert.ok(r.banditStrength >= GUARD.quiet);
});

test('a player lord chooses their own guards, can raise one to captain, and none are chosen for them', () => {
  const w = setup(), [place, c] = Object.entries(w.castles).find(([p, x]) => p.startsWith('region-1') && x.posts.captain), id = 'npc-1-0';
  for (const x of Object.values(w.castles)) x.guards = (x.guards ?? []).filter(g => g.id !== id);
  Object.assign(w.actors[id], {kind: 'player', accountId: 'acct', gold: 1000, regionId: 'region-1'}); (w.accounts ??= {}).acct = {id: 'acct', actorId: id}; w.geography.places[place].owner = id; c.guards = [];
  day(w, 60); assert.equal(guardsOf(w, place).length, 0, 'nothing is filled for a player');
  let v = castleView(w, id, place); assert.ok(v.canManage && v.recruits.length); for (const x of v.recruits) w.actors[x.id].trust = {[id]: 60};
  const pick = v.recruits[0].id, total = gold(w); assert.match(castleAction(w, id, {action: 'enlist', place, person: pick}).message, /enlists/);
  assert.throws(() => castleAction(w, id, {action: 'enlist', place, person: pick}), /not free/); assert.equal(gold(w), total);
  const purse = w.actors[id].gold; day(w, 21); assert.ok(w.actors[id].gold < purse, 'the owner pays');
  if (c.posts.captain) castleAction(w, id, {action: 'dismiss', place, role: 'captain'});
  w.actors[pick].trust = {[id]: 60}; castleAction(w, id, {action: 'appoint', place, role: 'captain', person: pick});
  assert.equal(c.posts.captain.id, pick); assert.equal(guardsOf(w, place).length, 0, 'raised from the ranks'); assert.equal(c.history.at(-1).event, 'promoted');
  v = castleView(w, id, place); const next = v.recruits[0].id; w.actors[next].trust = {[id]: 60}; castleAction(w, id, {action: 'enlist', place, person: next});
  castleAction(w, id, {action: 'discharge', place, person: next}); assert.equal(guardsOf(w, place).length, 0);
});
