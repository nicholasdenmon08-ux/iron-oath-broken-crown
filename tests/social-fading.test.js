import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {legacyTick, fadeStrangers, FADING} from '../legacy.js';

const key = (a, b) => JSON.stringify([a, b].sort());
const meet = (w, a, b, affinity, day, type = 'acquaintance') => { w.social[key(a.id, b.id)] = {a: a.id, b: b.id, affinity, type, day}; a.trust[b.id] = b.trust[a.id] = affinity; };

test('a chance meeting moves earned trust a little and never replaces it', () => {
  const w = seedWorld(); w.day = 5;
  const before = Object.fromEntries(Object.values(w.actors).map(a => [a.id, a.trust = Object.fromEntries(Object.values(w.actors).filter(b => b.id !== a.id && b.regionId === a.regionId).map(b => [b.id, 60]))]).map(([id, t]) => [id, {...t}]));
  legacyTick(w, 'secret');
  let met = 0; for (const e of Object.values(w.social)) { met++; const now = w.actors[e.a].trust[e.b]; assert.ok([60 - 8, 60 + 5, 60 - 16, 60 - 3, 60 + 10].includes(now), 'trust went from ' + before[e.a][e.b] + ' to ' + now); }
  assert.ok(met > 0);
});

test('only faint, old, crowded NPC acquaintances are forgotten', () => {
  const w = seedWorld(600); w.day = 100; w.social = {};
  const region = 'region-0', crowd = Object.values(w.actors).filter(a => a.kind === 'npc' && a.alive);
  for (const a of crowd) { a.regionId = region; a.trust = {}; a.parentIds = []; a.spouse = null; } assert.ok(crowd.length > FADING.crowd);
  const [a, b, c, d, e, f, g, h, i, player] = crowd; player.kind = 'player';
  const old = 100 - FADING.days;
  meet(w, a, b, 5, old); meet(w, a, c, 5, old + 1); meet(w, a, d, 40, old, 'friend'); meet(w, a, e, -30, old, 'rival'); meet(w, a, player, 5, old);
  meet(w, a, f, 5, old); f.parentIds = [a.id]; meet(w, a, g, 5, old); a.relationships = {[g.id]: {trust: 55}}; meet(w, h, i, 5, old); h.trust[i.id] = 62;
  assert.equal(fadeStrangers(w), 2);
  assert.equal(w.social[key(a.id, b.id)], undefined); assert.equal(a.trust[b.id], undefined); assert.equal(b.trust[a.id], undefined);
  for (const x of [c, d, e, f, g, player]) { assert.ok(w.social[key(a.id, x.id)], x.id); assert.ok(Number.isFinite(a.trust[x.id])); }
  assert.equal(h.trust[i.id], 62, 'trust earned another way outlives the faded meeting');
  for (const x of crowd.slice(FADING.crowd - 50)) x.regionId = 'region-1'; meet(w, a, b, 5, old); assert.equal(fadeStrangers(w), 0, 'a small region forgets nobody');
});
