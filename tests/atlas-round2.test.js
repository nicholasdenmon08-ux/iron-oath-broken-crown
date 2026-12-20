// Atlas round 2 (v0.40.47): sea lanes for fleets, ships and sea marches; fog of war on those routes;
// phone label placement. Hidden movers must never reach a viewer, and sea routes must never cross land.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, portOf} from '../atlas-live.js';
import {seaLane, isSea, distanceToSea, anchorage, SEA_MARGIN} from '../atlas-sea.js';
import {atlasSight} from '../atlas-sight.js';
import {DAY_MS} from '../world-clock.js';

function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const adultIn = (region, skip = []) => Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === region && !skip.includes(a.id) && a.id !== 'mccray' && a.id !== 'rowan');
  return {w, viewer, adultIn};
}
const fromMap = ([lng, lat]) => [lng / .12 + 150, 100 - lat / .12];
// Every point of a line (sampled every tenth of a segment) is at sea, except within `near` of either end.
function landHits(points, ends, near = 12) {
  let hits = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    for (let f = 0; f <= 1; f += .1) {
      const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
      if (ends.some(e => Math.hypot(x - e[0], y - e[1]) < near)) continue;
      if (!isSea(x, y)) hits++;
    }
  }
  return hits;
}

test('ports stand on the coast and every pair of ports is joined by a sea lane that never crosses land', () => {
  const {w} = world();
  const regions = Object.keys(w.regions);
  for (const r of regions) assert.ok(distanceToSea(...portOf(w, r)) <= 3, r + ' port is on the coast');
  let detours = 0;
  for (const a of regions) for (const b of regions) {
    if (a >= b) continue;
    const pa = portOf(w, a), pb = portOf(w, b), lane = seaLane(pa, pb);
    assert.ok(lane.length > 2, a + '→' + b + ' follows the water, not a straight line');
    assert.deepEqual(lane[0], pa.map(v => Math.round(v * 1000) / 1000)); assert.deepEqual(lane.at(-1), pb.map(v => Math.round(v * 1000) / 1000));
    assert.equal(landHits(lane, [pa, pb]), 0, a + '→' + b + ' crosses land');
    for (const [x, y] of lane) assert.ok(x >= -SEA_MARGIN && x <= 300 + SEA_MARGIN && y >= -SEA_MARGIN && y <= 200 + SEA_MARGIN);
    if (landHits([pa, pb], [pa, pb]) > 0) detours++;
    assert.deepEqual(seaLane([...pa], [...pb]), lane, 'deterministic');
  }
  assert.ok(detours >= 5, 'many straight lines between ports would have crossed land: ' + detours);
  for (const r of regions) assert.ok(isSea(...anchorage(portOf(w, r), 'fleet-x')), r + ' anchorage is at sea');
});

test('a fleet under sail moves along its sea lane between world days', () => {
  const {w, viewer} = world();
  const here = viewer.regionId, from = 'region-0';
  w.maritime = {fleets: {'fleet-own': {id: 'fleet-own', owner: viewer.id, admiral: viewer.id, region: from, ships: 6, crew: 60, voyage: {from, to: here, due: w.day + 3}}}};
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  const f = liveActivity(w, viewer.id, {clockRunning: true, now: next - DAY_MS / 2}).items.find(i => i.kind === 'fleet');
  assert.ok(f?.own && f.sailing && f.motion, 'own fleet under sail with today\u2019s leg');
  const seg = f.motion.segment.map(fromMap), ends = [portOf(w, from), portOf(w, here)];
  assert.ok(seg.length > 2, 'today\u2019s leg bends with the coast');
  assert.equal(landHits(seg, ends), 0, 'today\u2019s leg stays at sea');
  assert.ok(isSea(...fromMap(f.position)) || ends.some(e => Math.hypot(fromMap(f.position)[0] - e[0], fromMap(f.position)[1] - e[1]) < 12), 'the fleet is drawn at sea');
  const docked = liveActivity(w, viewer.id).items.find(i => i.kind === 'fleet');
  w.maritime.fleets['fleet-own'].voyage = null; w.maritime.fleets['fleet-own'].region = here;
  const inPort = liveActivity(w, viewer.id).items.find(i => i.kind === 'fleet');
  assert.ok(docked && !inPort.sailing && isSea(...fromMap(inPort.position)), 'a fleet in port rides at anchor offshore');
});

test('fog of war on sea lanes: hidden fleets, ships and sea flows never reach the viewer', () => {
  const {w, viewer, adultIn} = world();
  const seen = atlasSight(w, viewer.id).seen, unseen = Object.keys(w.regions).filter(r => !seen.has(r));
  assert.ok(unseen.length >= 2 && seen.has(viewer.regionId));
  const [r1, r2] = unseen, here = viewer.regionId;
  const enemy = adultIn(r1), next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  w.maritime = {fleets: {
    'fleet-hidden': {id: 'fleet-hidden', owner: enemy.id, admiral: enemy.id, region: r1, ships: 40, crew: 400, voyage: {from: r1, to: r2, due: w.day + 2}},
    'fleet-docked': {id: 'fleet-docked', owner: enemy.id, admiral: enemy.id, region: r2, ships: 12, crew: 120},
    // Sailing out of the viewer's waters towards an unobserved coast: seen today, destination unknown.
    'fleet-leaving': {id: 'fleet-leaving', owner: enemy.id, admiral: enemy.id, region: here, ships: 3, crew: 30, voyage: {from: here, to: r2, due: w.day + 3}}}};
  w.routes = {'ship-hidden': {id: enemy.id, from: r1, to: r2, good: 'timber', quantity: 9, status: 'traveling', mode: 'sea', due: w.day + 2},
    'ship-half': {id: enemy.id, from: here, to: r1, good: 'wool', quantity: 5, status: 'traveling', mode: 'sea', due: w.day + 2}};
  const live = liveActivity(w, viewer.id, {clockRunning: true, now: next - DAY_MS / 3});
  const text = JSON.stringify(live);
  assert.ok(!text.includes(enemy.id), 'the owner id never leaks');
  const fleets = live.items.filter(i => i.kind === 'fleet');
  assert.equal(fleets.length, 1, 'only the fleet in observed waters is shown');
  const leaving = fleets[0];
  assert.equal(leaving.region, here); assert.equal(leaving.to, null); assert.equal(leaving.eta, null);
  assert.equal(leaving.ships, undefined, 'exact strength of a foreign fleet is hidden');
  assert.equal(leaving.motion.segment.length <= 24, true, 'only today\u2019s leg is sent, never the whole lane');
  assert.ok(!live.items.some(i => i.kind === 'ship'), 'ships between unobserved or half-observed coasts are hidden');
  assert.ok(!live.flows.some(f => f.sea), 'no sea trade flow is drawn for coasts the viewer does not observe');
  // The hidden fleet's lane is nowhere in the payload: none of its points is sent.
  const lane = seaLane(portOf(w, r1), portOf(w, r2)).map(([x, y]) => [Math.round(((x - 150) * .12) * 1e4) / 1e4, Math.round(((100 - y) * .12) * 1e4) / 1e4]);
  const sent = new Set(live.items.flatMap(i => [i.position, ...(i.motion?.segment ?? [])]).filter(Boolean).map(p => p.join(',')));
  assert.ok(!lane.slice(1, -1).some(p => sent.has(p.join(','))), 'no point of a hidden lane is sent');
});
