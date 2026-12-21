// Cinematic benchmark (lane #26): the dev-only page is gated exactly like #25's, its corridor description is public
// place geography only, its light set agrees with the baked kit, its sun gives golden light in the evening phase,
// its stations are well formed, and the Westmark minors who live by the corridor never reach the scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {planRoute, storedRoute, transport} from '../travel-network.js';
import {bakedLightSet} from '../baked-kit.js';
import {isMinor} from '../society-common.js';
import {DAY_MS} from '../world-clock.js';
import {travelScene} from '../travel-scene.js';
import {benchmarkDevFile, corridorInfo} from '../benchmark-dev.js';
import * as C from '../dev/benchmark/bench-core.js';
import {startServer} from './support/isolated-server.mjs';

const world = () => { const w = seedWorld(); initializeGeography(w); return w; };
const MINORS = ['delmont-eliza', 'delmont-sloane', 'zen-mccray', 'korben-mccray', 'kamilla-stevenson'];

test('light set: identical to the baked kit for every phase and condition', () => {
  for (const phase of ['night', 'dawn', 'morning', 'midday', 'afternoon', 'evening'])
    for (const cond of ['clear', 'rain', 'fog', 'storm', 'snow', 'drought', undefined]) assert.equal(C.lightSet(phase, cond), bakedLightSet(phase, cond), phase + '/' + cond);
});

test('sun: golden (4-10 degrees) inside the evening phase, high at midday, below the horizon at night', () => {
  const golden = C.sunAt(18.75, 'spring');
  assert.ok(golden.golden && golden.elevation >= 4 && golden.elevation <= 10, 'evening elevation ' + golden.elevation);
  assert.ok(golden.azimuth > 240 && golden.azimuth < 280, 'evening sun in the west: ' + golden.azimuth);
  assert.ok(C.sunAt(12.5, 'summer').elevation > 55);
  assert.ok(C.sunAt(2, 'spring').elevation < 0 && C.sunAt(23, 'winter').elevation < 0);
  assert.ok(C.sunAt(6.2, 'spring').elevation > 0 && C.sunAt(6.2, 'spring').azimuth < 120, 'dawn sun low in the east');
  const d = golden.dir; assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9);
});

test('fractional hour: the same clock as hourOf, without the floor; a stopped clock gives the middle of the hour', () => {
  const next = 1e12, at = f => ({serverNow: next - (1 - f) * DAY_MS, clock: {running: true, nextDayAt: next}, light: {hour: Math.floor(f * 24)}});
  assert.ok(Math.abs(C.fractionalHour(at(.78125)) - 18.75) < 1e-6);
  assert.equal(C.fractionalHour({light: {hour: 9}, clock: {running: false, nextDayAt: null}}), 9.5);
});

test('tiers: only High and Standard are built this round; Cinematic waits for WebGPU vendoring', () => {
  assert.ok(C.tierOf('high') && C.tierOf('standard'));
  for (const t of ['cinematic', 'mobile', 'performance', 'ultra']) assert.equal(C.tierOf(t), null, t);
  assert.deepEqual(C.TIERS.high.budget, {calls: 400, triangles: 1.5e6, textureMB: 256}, 'the #25 desktop-high budget');
  assert.deepEqual(C.TIERS.mobile.budget, {calls: 120, triangles: 2.5e5, textureMB: 64}, 'the #25 mid-phone budget');
});

test('corridor: the Castle Delmont gate road is the real road edge between the castle and Juniperwatercross', () => {
  const w = world(), c = corridorInfo(w, 'delmont-gate-road');
  assert.equal(c.castle.name, 'Castle Delmont'); assert.equal(c.town.name, 'Juniperwatercross');
  const e = transport(w).edges[c.edge.id]; assert.deepEqual([e.a, e.b].sort(), [c.castle.id, c.town.id].sort()); assert.equal(c.edge.cls, 'road'); assert.equal(c.edge.joins, true);
  assert.ok(Math.abs(c.edge.length - 1.4) < .2);
  assert.equal(corridorInfo(w, 'winderwell-track').edge.joins, true, 'the alternative corridor is a real edge too');
  assert.equal(corridorInfo(w, 'nowhere'), null);
  // Public place geography only: no person, owner, governor or commander field.
  const keys = JSON.stringify(c); for (const k of ['owner', 'governor', 'commander', 'actor', 'delmont"', 'mccray']) assert.ok(!keys.includes(k), k);
});

test('stations: six named stations, finite, S1 inside the gate, S5 at the town end, S3 behind the party', () => {
  const road = Array.from({length: 71}, (_, i) => [i * 4, Math.sin(i / 10) * 6]), castle = [-20, 0], town = [300, 0], party = [140, Math.sin(3.5) * 6];
  const s = C.stations({road, castle, town, party, castleRadius: 34});
  assert.deepEqual(Object.keys(s).sort(), [...C.STATION_IDS]);
  for (const k of C.STATION_IDS) { assert.ok(s[k].pos.every(Number.isFinite) && s[k].look.every(Number.isFinite), k); assert.ok(s[k].name); }
  assert.ok(Math.hypot(s.S1.pos[0] - castle[0], s.S1.pos[1] - castle[1]) < 34, 'S1 stands in the gate passage');
  assert.ok(Math.hypot(s.S5.pos[0] - road.at(-1)[0], s.S5.pos[1] - road.at(-1)[1]) < 40, 'S5 near the town end');
  assert.ok(Math.abs(Math.hypot(s.S3.pos[0] - party[0], s.S3.pos[1] - party[1]) - 4) < .01 && s.S3.pos[0] < party[0], 'S3 4 m behind');
  assert.ok(Math.abs(Math.hypot(s.S4.pos[0] - party[0], s.S4.pos[1] - party[1]) - 8) < .01, 'S4 8 m to the side');
  const cr = C.corridorRoad([[400, 0], [200, 0], [-60, 0]], castle, town);
  assert.ok(cr[0][0] < cr.at(-1)[0], 'the corridor always runs castle -> town');
});

test('road relief fade: no decor relief within one and a half terrain cells of the road, full relief well away', () => {
  for (const cell of [5, 10]) {
    for (let d = 0; d <= 3 + 1.5 * cell; d += .5) assert.equal(C.roadReliefFade(d, cell), 0, `cell ${cell}, ${d} m`);
    assert.equal(C.roadReliefFade(40, cell), 1);
  }
});

test('frame statistics: percentiles and the pass rule', () => {
  const ok = C.frameStats(Array(100).fill(16.7), 60), bad = C.frameStats([...Array(80).fill(16.7), ...Array(20).fill(40)], 60);
  assert.equal(ok.pass, true); assert.equal(Math.round(ok.meanFps), 60);
  assert.equal(bad.pass, false); assert.equal(bad.p95Ms, 40); assert.equal(Math.round(bad.overBudgetPct), 20);
  assert.equal(C.frameStats([], 60).pass, false);
});

test('dev gate: served only with IMMERSIVE_DEV=yes and never on Railway, and only the listed files', () => {
  assert.equal(benchmarkDevFile('/dev/benchmark/', {}), null);
  assert.equal(benchmarkDevFile('/dev/benchmark/', {IMMERSIVE_DEV: 'yes', RAILWAY_ENVIRONMENT: 'production'}), null);
  assert.equal(benchmarkDevFile('/dev/benchmark/', {IMMERSIVE_DEV: 'yes', RAILWAY_SERVICE_ID: 'x'}), null);
  assert.ok(benchmarkDevFile('/dev/benchmark/bench.js', {IMMERSIVE_DEV: 'yes'}));
  for (const p of ['/dev/benchmark/../server.js', '/dev/benchmark/world.json', '/dev/benchmark/bench-core.js.map']) assert.equal(benchmarkDevFile(p, {IMMERSIVE_DEV: 'yes'}), null, p);
});

test('privacy: the Westmark minors who live by the corridor never reach the benchmark scene, even travelling the same road', () => {
  const w = world();
  for (const id of MINORS) assert.ok(w.actors[id] && isMinor(w, w.actors[id]), id + ' is a minor in the seed');
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const plan = planRoute(w, 'region-5-p0-c0-f0-city', 'region-5-p0-c0-f0-fort', {mode: 'foot', party: 1});
  assert.deepEqual(plan.edges, [corridorInfo(w, 'delmont-gate-road').edge.id]);
  const trip = () => ({destination: 'region-5-p0-c0-f0-fort', origin: 'region-5', departed: w.day, due: w.day + plan.days, route: storedRoute(plan)});
  w.exploration = {journeys: {[viewer.id]: trip()}, locations: {}, encounters: {}};
  for (const id of MINORS) w.exploration.journeys[id] = trip(); // on the very same road, at the same progress
  const adult = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === 'region-5' && !a.accountId && !['mccray', 'rowan', 'delmont'].includes(a.id) && !/inhabitant \d+$/i.test(a.name));
  w.exploration.journeys[adult.id] = trip(); // control: an adult on the same road IS shown, so the test is not vacuous
  const next = 1e12; w.clock = {nextTickAt: next};
  for (const f of [.1, .5, .78]) {
    const s = travelScene(w, viewer.id, {now: next - DAY_MS + f * DAY_MS, clockRunning: true}), text = JSON.stringify(s.nearby);
    assert.equal(s.travelling, true);
    for (const id of MINORS) { assert.ok(!text.includes(w.actors[id].name), w.actors[id].name + ' at f=' + f); }
    assert.equal(s.nearby.items.filter(i => i.kind === 'traveller').length, 1, 'only the adult control traveller at f=' + f);
  }
});

test('HTTP: the benchmark page, its core and the corridor are served only with the dev switch; #25 dev page still served', async () => {
  for (const [env, want] of [[{IMMERSIVE_DEV: 'yes'}, 200], [{}, 404]]) {
    const s = await startServer(env);
    try {
      const page = await fetch(s.base + '/dev/benchmark/'); assert.equal(page.status, want);
      if (want === 200) {
        assert.match(await page.text(), /PROVISIONAL/);
        const core = await fetch(s.base + '/dev/benchmark/bench-core.js'); assert.equal(core.status, 200); assert.match(core.headers.get('content-type'), /javascript/);
        const c = await (await fetch(s.base + '/dev/benchmark/corridor?id=delmont-gate-road')).json(); assert.equal(c.edge.joins, true);
        assert.equal((await fetch(s.base + '/dev/benchmark/corridor?id=nowhere')).status, 404);
        assert.equal((await fetch(s.base + '/dev/travel-scene.html')).status, 200, "#25's dev page is unaffected");
      } else assert.equal((await fetch(s.base + '/dev/benchmark/corridor')).status, 404);
    } finally { await s.stop(); }
  }
});

test('benchmark looks: every light set defines the round-3 lights; golden stays brighter than round 2', () => {
  for (const [k, L] of Object.entries(C.LOOKS)) for (const f of ['fill', 'exposure', 'bounce', 'partyKey', 'partyRim', 'passage']) assert.ok(Number.isFinite(L[f]) && L[f] >= 0, `${k}.${f}`);
  assert.ok(C.LOOKS.evening.exposure > .8 && C.LOOKS.evening.fill > .95, 'evening lift over round 2 (.8 exposure, .95 fill)');
  assert.equal(C.LOOKS.night.partyRim, 0, 'no invented rim at night');
});
