// The Brotherhood of the Open Road patrols on its own, but a member claimed by a player is never moved
// or credited automatically (players act only by their own choices).
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {brotherhood, initializeRoadBrotherhood, roadBrotherhoodTick} from '../road-brotherhood.js';

function ready() {
  const w = seedWorld(); initializeGeography(w); initializeRoadBrotherhood(w);
  w.roadBrotherhood.nextPatrol = w.day;
  const target = w.regions[w.actors[brotherhood[0].id].regionId]; target.banditStrength = 50;
  // members start apart; the patrol gathers the free members in the leader's region
  const away = Object.keys(w.regions).find(id => id !== target.id);
  for (const p of brotherhood.slice(1)) w.actors[p.id].regionId = away;
  return {w, away, target};
}

test('all-NPC Brotherhood still patrols as before', () => {
  const {w, target} = ready();
  roadBrotherhoodTick(w, 'secret');
  for (const p of brotherhood) assert.equal(w.actors[p.id].regionId, target.id);
});

test('a member claimed by a player is never moved or credited by the patrol', () => {
  const {w, away} = ready();
  const claimed = w.actors[brotherhood[1].id];
  claimed.kind = 'player'; claimed.accountId = 'acct-founder';
  const renown = claimed.renown;
  roadBrotherhoodTick(w, 'secret');
  assert.equal(claimed.regionId, away, 'the player character stays where the player left them');
  assert.equal(claimed.renown, renown);
  assert.ok(!w.roadBrotherhood.history.at(-1)?.members.includes(claimed.id));
});
