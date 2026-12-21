// Lane #23 (#21 acceptance, 2026-12-20): a journey that sets out from a place that is not itself a road node
// (a district or site; the route starts at the nearest road node, route.via[0]) must name ONE starting place:
// journeyView.from and the turn-back offer both read journeyOrigin, the place the traveller actually left.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, cancelJourney, journeyOrigin, turnBackPlan} from '../exploration.js';
import {transport, nodeFor} from '../travel-network.js';
import {journeyView} from '../travel-view.js';

function setup() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-1');
  a.kind = 'player'; a.soldiers = 0; a.army = {}; a.food = 300; a.gold = 300;
  explorationMap(w, a.id);
  return {w, a};
}
// a region-1 place that is not a road node, so the route starts elsewhere (the reported "Ashford" vs "Fernmereham")
function offGraphStart(w) {
  const t = transport(w);
  return Object.values(w.geography.places).find(p => p.region === 'region-1' && !t.byId.has(p.id) && nodeFor(w, p.id) && nodeFor(w, p.id) !== p.id && ['site', 'county', 'province'].includes(p.type));
}
function depart(w, a) {
  const start = offGraphStart(w); assert.ok(start, 'an off-graph starting place');
  w.exploration.locations[a.id] = start.id;
  const dest = Object.values(w.geography.places).find(p => p.region === 'region-1' && p.type === 'city' && p.id !== nodeFor(w, start.id));
  const j = personalTravel(w, a.id, dest.id);
  assert.notEqual(j.route.via[0], start.id, 'route starts at a road node, not the place left');
  return {start, j};
}

test('on the day of departure: from and "stay" name the same place, the one actually left', () => {
  const {w, a} = setup(), {start} = depart(w, a), v = journeyView(w, a.id);
  assert.equal(v.from.id, start.id); assert.equal(v.turnBack.to.id, start.id); assert.equal(v.from.name, v.turnBack.to.name);
  assert.equal(v.turnBack.kind, 'stay');
  assert.equal(journeyOrigin(w, a.id), start.id);
});

test('after days on the road: from and "return" still agree, and turning back leads home to that place', () => {
  const {w, a} = setup(), {start, j} = depart(w, a);
  w.day += Math.max(1, Math.floor((j.due - j.departed) / 2));
  const v = journeyView(w, a.id);
  assert.equal(v.from.id, start.id); assert.equal(v.turnBack.to.id, start.id); assert.equal(v.turnBack.kind, 'return');
  assert.equal(turnBackPlan(w, a.id).to, start.id);
  const back = cancelJourney(w, a.id); assert.equal(back.at, start.id);
  assert.equal(journeyView(w, a.id).to.id, start.id, 'the way home ends where the journey began');
});

test('older journeys without a stored starting place fall back to the current location, never the road node', () => {
  const {w, a} = setup(), {start, j} = depart(w, a);
  delete j.from;
  const v = journeyView(w, a.id); assert.equal(v.from.id, start.id); assert.equal(v.turnBack.to.id, start.id);
});
