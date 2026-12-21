// The Brotherhood of the Open Road patrols CONNECTED kingdoms (Nicholas, 2026-12-20): a patrol moves only to its
// own kingdom or one joined to it by road in the travel network, and only autonomous NPC members move.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {connectedRegions} from '../travel-network.js';
import {brotherhood, initializeRoadBrotherhood, roadBrotherhoodTick} from '../road-brotherhood.js';

function ready() {
  const w = seedWorld(); initializeGeography(w); initializeRoadBrotherhood(w);
  w.roadBrotherhood.nextPatrol = w.day;
  for (const r of Object.values(w.regions)) { r.banditStrength = 0; delete r.neighbors; }
  const home = w.actors[brotherhood[0].id].regionId;
  for (const p of brotherhood) w.actors[p.id].regionId = home;
  const linked = connectedRegions(w, home), apart = Object.keys(w.regions).filter(r => r !== home && !linked.includes(r));
  return {w, home, linked, apart};
}

test('connected kingdoms come from the road network, and are symmetric', () => {
  const {w, home, linked} = ready();
  assert.ok(linked.length > 0, 'the patrol\u2019s home kingdom has road links');
  for (const r of linked) assert.ok(connectedRegions(w, r).includes(home));
  assert.equal(connectedRegions({regions: {a: {id: 'a'}}}, 'a'), null, 'no geography: no answer, no side effect');
});

test('the patrol rides to the most bandit-ridden connected kingdom', () => {
  const {w, linked} = ready();
  const target = linked.at(-1); w.regions[target].banditStrength = 60;
  roadBrotherhoodTick(w, 'secret');
  for (const p of brotherhood) assert.equal(w.actors[p.id].regionId, target);
  assert.equal(w.roadBrotherhood.history.at(-1).region, target);
});

test('a kingdom with no road link is never patrolled, however bad its bandits', () => {
  const {w, home, apart} = ready();
  assert.ok(apart.length > 0, 'the seeded map has a kingdom not joined to the patrol\u2019s');
  w.regions[apart[0]].banditStrength = 99;
  roadBrotherhoodTick(w, 'secret');
  for (const p of brotherhood) assert.equal(w.actors[p.id].regionId, home);
});

test('a player-claimed member stays put while the NPC members patrol a connected kingdom', () => {
  const {w, home, linked} = ready();
  const claimed = w.actors[brotherhood[2].id]; claimed.kind = 'player'; claimed.accountId = 'acct-x';
  const target = linked[0]; w.regions[target].banditStrength = 60;
  roadBrotherhoodTick(w, 'secret');
  assert.equal(claimed.regionId, home);
  assert.equal(w.actors[brotherhood[0].id].regionId, target);
});
