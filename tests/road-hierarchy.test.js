// Lane #23 increment 3: road hierarchy and connectivity. Every settlement's six nearest neighbours (any kind,
// any realm) are joined by a sensible road; what detours remain are explained by terrain; the drawn roads are
// the planner's graph; and links are only ever appended, so journeys under way keep their roads.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {roadAudit} from '../scripts/road-audit.mjs';
import {transport} from '../travel-network.js';
import {buildRoadNetwork, buildWaterways} from '../atlas-network.js';

const w = initializeStrategy(seedWorld(600));
const audit = roadAudit(w);

test('all neighbouring pairs, villages included: short roads, no excessive loops', () => {
  const a = audit.all;
  assert.ok(a.pairs > 9000, 'pairs ' + a.pairs);
  assert.equal(a.unreachable, 0);
  assert.ok(a.ratioMedian <= 1.3, 'median detour ' + a.ratioMedian);
  assert.ok(a.ratioP99 <= 4.5, 'p99 detour ' + a.ratioP99);
  assert.ok(a.excessMax <= 20, 'longest extra distance ' + a.excessMax);
  assert.ok(a.excessive <= 200, 'excessive detours ' + a.excessive);
  assert.ok(a.daysMax <= 2, 'neighbours at most 2 days apart on foot, got ' + a.daysMax);
  for (const [k, v] of Object.entries(audit.byKind)) assert.ok(v.excessMax <= 20, k + ' ' + v.excessMax);
});

test('the worst remaining detours are explained by the ground, not by missing roads', () => {
  for (const r of audit.worst) assert.doesNotMatch(r.obstacle, /^none/, r.a + ' -> ' + r.b + ': ' + r.obstacle);
});

test('one connected network (islands by sea), and the drawn roads are exactly the graph', () => {
  assert.equal(audit.components, 1, 'every settlement reachable');
  assert.ok(audit.landComponents <= 2, 'islands joined by sea routes only');
  assert.equal(audit.render.payloadEdges, audit.render.graphEdges);
  assert.equal(audit.render.offGraph, 0, 'no drawn road vertex off the planner graph');
  // bridges and ferries only on roads that carry traffic; local tracks ford or take a ferry over wide water
  assert.equal(audit.crossings['track:bridge'] ?? 0, 0); assert.equal(audit.crossings['trail:bridge'] ?? 0, 0);
});

test('local roads are appended after every earlier edge (journeys under way keep their roads)', () => {
  const t = transport(w), water = buildWaterways({settlements: t.nodes}).mask;
  const before = buildRoadNetwork(t.nodes, water, {localLinks: false});
  assert.ok(t.edges.length > before.edges.length + 1500);
  for (let i = 0; i < before.edges.length; i += 7) {
    const x = before.edges[i], y = t.edges[i];
    assert.deepEqual([y.a, y.b, y.cls, y.length], [x.a, x.b, x.cls, x.length], 'edge ' + i);
  }
});
