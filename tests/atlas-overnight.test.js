// Living atlas (overnight atlas, v0.40.43): movers from persistent state only, filtered on the server by
// fog of war and intelligence; stale sightings; travellers, merchants, fleets and columns; real-time
// interpolation between world days; seasonal ground; coastline. Hidden entities must never reach a viewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, subPath} from '../atlas-live.js';
import {atlasSight, armySight, reportedArmies, SCOUT_DAYS} from '../atlas-sight.js';
import {seasonalAtlas, coastline, GROUND, SNOWLINE} from '../atlas-season.js';
import {inspectArmy} from '../inspect-view.js';
import {planRoute, seatOf, storedRoute} from '../travel-network.js';
import {networkTick} from '../intelligence.js';
import {courtAction} from '../intrigue.js';
import {DAY_MS} from '../world-clock.js';

const SECRET = 'atlas-overnight-secret-0123456789';
function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const adultIn = (region, skip = []) => Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === region && !skip.includes(a.id) && a.id !== 'mccray' && a.id !== 'rowan');
  return {w, viewer, adultIn};
}
const leaks = (payload, actor) => JSON.stringify(payload).includes(actor.id) || JSON.stringify(payload).includes(JSON.stringify(actor.name));
const regionOf = (w, a) => w.regions[a.regionId];

test('hidden armies, travellers and fleets never reach an unauthorised viewer', () => {
  const {w, viewer, adultIn} = world();
  const far = adultIn('region-0'); far.soldiers = 400; far.army = {levy: 400};
  const trader = adultIn('region-0', [far.id]); w.travel = {[trader.id]: {destination: 'region-2', departed: w.day, due: w.day + 3, commercial: true}};
  const wanderer = adultIn('region-1'); (w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).journeys[wanderer.id] = {destination: 'region-1', origin: 'region-1', departed: w.day, due: w.day + 2};
  w.maritime = {fleets: {'fleet-1': {id: 'fleet-1', owner: far.id, admiral: far.id, region: 'region-0', ships: 12, crew: 120}}, honors: {}, history: [], serial: 1, lastDay: -1};
  const live = liveActivity(w, viewer.id);
  for (const a of [far, trader, wanderer]) assert.ok(!leaks(live, a), a.id + ' must not appear in the payload');
  assert.ok(!live.items.some(i => i.kind === 'fleet'), 'a fleet in an unobserved port is hidden');
  assert.throws(() => inspectArmy(w, viewer.id, far.id), /Not visible/);
  assert.equal(live.quiet, false, 'the world is not quiet, but nothing about where is revealed');
});

test('observed, allied and own forces: what each viewer learns', () => {
  const {w, viewer, adultIn} = world();
  const here = viewer.regionId;
  const foe = adultIn(here); foe.soldiers = 150; foe.army = {levy: 150};
  const ally = adultIn('region-0'); ally.soldiers = 80; ally.army = {levy: 80};
  w.fealty[ally.id] = {lord: viewer.id, loyalty: 60};
  let live = liveActivity(w, viewer.id);
  const seenFoe = live.items.find(i => i.actorId === foe.id), seenAlly = live.items.find(i => i.actorId === ally.id);
  assert.equal(seenFoe.relation, 'observed'); assert.equal(seenFoe.soldiers, undefined); assert.equal(seenFoe.strength, 'host');
  assert.equal(seenAlly.relation, 'allied', 'a sworn vassal\u2019s army is shared wherever it is'); assert.equal(seenAlly.soldiers, undefined);
  assert.ok(seenAlly.arms?.field, 'named commanders carry their heraldry');
  assert.equal(inspectArmy(w, viewer.id, ally.id).allegiance.allied, true);
  // Kingdom alliances share their armies too.
  delete w.fealty[ally.id];
  assert.ok(!liveActivity(w, viewer.id).items.some(i => i.actorId === ally.id));
  const home = Object.values(w.regions).find(r => r.realm === viewer.realm).id, theirs = Object.values(w.regions).find(r => r.realm === ally.realm).id;
  w.treaties = {[[home, theirs].sort().join(':')]: 'alliance'};
  assert.equal(liveActivity(w, viewer.id).items.find(i => i.actorId === ally.id)?.relation, 'allied');
  // Minor commanders are never named and carry no arms.
  foe.age = 15; live = liveActivity(w, viewer.id);
  assert.equal(live.items.find(i => i.actorId === foe.id).commander, null); assert.equal(live.items.find(i => i.actorId === foe.id).arms, null);
});

test('a marching enemy is seen only while it is in observed land, and its destination only if observed', () => {
  const {w, viewer, adultIn} = world();
  const here = viewer.regionId, other = Object.keys(w.regions).find(r => r !== here);
  const foe = adultIn(here); foe.soldiers = 60; foe.army = {levy: 60};
  const plan = planRoute(w, seatOf(w, here), seatOf(w, other), {mode: 'army', party: 60});
  assert.ok(plan, 'a road exists');
  w.travel = {[foe.id]: {destination: other, origin: here, departed: w.day, due: w.day + plan.days, route: storedRoute(plan)}};
  let item = liveActivity(w, viewer.id).items.find(i => i.actorId === foe.id);
  assert.ok(item, 'visible while still in our kingdom');
  assert.equal(item.destination, null, 'where it is bound is not observed'); assert.equal(item.eta, null);
  assert.equal(inspectArmy(w, viewer.id, foe.id).orders.to, null, 'the inspector keeps the same secret');
  // Once its column has crossed into the other kingdom, it leaves the viewer's sight.
  const sight = atlasSight(w, viewer.id), start = w.day;
  let hiddenDays = 0;
  for (let d = start; d < w.travel[foe.id].due; d++) {
    w.day = d;
    const where = armySight(w, sight, foe), shown = liveActivity(w, viewer.id).items.some(i => i.actorId === foe.id);
    assert.equal(shown, !!where, 'the feed follows the sight rule on day ' + d);
    if (!where) hiddenDays++;
  }
  if (w.travel[foe.id].route.via.at(-2) && w.geography.places[w.travel[foe.id].route.via.at(-2)]?.region === other) assert.ok(hiddenDays > 0, 'out of sight once across the border');
  // Marching toward an observed kingdom: the destination is known.
  w.day = start;
  w.travel[foe.id].destination = here;
  item = liveActivity(w, viewer.id).items.find(i => i.actorId === foe.id);
  assert.equal(item.destination, here);
});

test('stale sightings: scout and agent reports place armies at their last known region, then lapse', () => {
  const {w, viewer, adultIn} = world();
  const far = adultIn('region-0'); far.soldiers = 220; far.army = {levy: 220};
  w.court = {offices: {}, offers: {}, factions: {}, reports: {[viewer.id + ':' + far.id]: {day: w.day, actor: viewer.id, target: far.id, region: 'region-0', success: true, soldiers: 220}}, plans: {}, history: [], serial: 0};
  let item = liveActivity(w, viewer.id).items.find(i => i.actorId === far.id);
  assert.equal(item.stale, true); assert.equal(item.relation, 'reported'); assert.equal(item.reportedDay, w.day); assert.equal(item.soldiers, 220); assert.equal(item.region, 'region-0');
  assert.throws(() => inspectArmy(w, viewer.id, far.id), /Not visible/, 'a report is not live sight');
  w.day += SCOUT_DAYS + 1;
  assert.ok(!liveActivity(w, viewer.id).items.some(i => i.actorId === far.id), 'old scout reports lapse');
  // An agent report carries a size band, never numbers; another viewer's report reveals nothing to us.
  w.intelligenceNetwork = {agents: {}, offers: {}, reports: [{owner: viewer.id, agent: 'x', region: 'region-0', day: w.day, expires: w.day + 7, success: true, confidence: 80, armies: [{actor: far.id, band: 'host'}]},
    {owner: 'someone-else', agent: 'y', region: 'region-2', day: w.day, expires: w.day + 7, success: true, armies: [{actor: 'rowan', band: 'band'}]}], buildings: {}, plans: [], serial: 0};
  const live = liveActivity(w, viewer.id);
  item = live.items.find(i => i.actorId === far.id);
  assert.equal(item.stale, true); assert.equal(item.strength, 'host'); assert.equal(item.soldiers, undefined); assert.equal(item.source, 'agent');
  assert.ok(!live.items.some(i => i.actorId === 'rowan' && i.stale));
  assert.equal(reportedArmies(w, atlasSight(w, 'rowan')).size, 0);
  // A live sighting supersedes the stale one.
  far.regionId = viewer.regionId;
  const now = liveActivity(w, viewer.id).items.filter(i => i.actorId === far.id);
  assert.equal(now.length, 1); assert.equal(now[0].stale, undefined);
});

test('reports record what was seen: scouts note the region, agents note armies by size band', () => {
  const {w, viewer, adultIn} = world();
  const target = adultIn(viewer.regionId); target.soldiers = 30; viewer.gold = 500;
  let report = null;
  for (let d = 0; d < 40 && !report?.success; d++) { w.day = d; try { courtAction(w, viewer.id, {action: 'scout', other: target.id}, SECRET); } catch {} report = w.court.reports[viewer.id + ':' + target.id]; }
  assert.equal(report.success, true); assert.equal(report.region, viewer.regionId);
  const agent = adultIn('region-0'), there = adultIn('region-0', [agent.id]); there.soldiers = 130;
  w.intelligenceNetwork = {agents: {[agent.id]: {id: agent.id, owner: viewer.id, skill: 100, assignment: {region: 'region-0', due: w.day}}}, offers: {}, reports: [], buildings: {}, plans: [], serial: 0};
  w.regions['region-0'].weather = {season: 'spring', condition: 'clear', harvest: 100, travel: 100, trade: 100, visibility: 100};
  networkTick(w, SECRET);
  const r = w.intelligenceNetwork.reports.find(x => x.owner === viewer.id);
  assert.equal(r.success, true);
  assert.deepEqual(r.armies.find(a => a.actor === there.id), {actor: there.id, band: 'host', marching: false});
  assert.ok(r.armies.every(a => !('soldiers' in a)));
});

test('travellers, merchants, reinforcement columns and fleets come from persistent state', () => {
  const {w, viewer, adultIn} = world();
  const here = viewer.regionId, other = Object.keys(w.regions).find(r => r !== here);
  const merchant = adultIn(here); const plan = planRoute(w, seatOf(w, here), seatOf(w, other), {mode: 'caravan', party: 20});
  w.travel = {[merchant.id]: {destination: other, departed: w.day, due: w.day + plan.days, commercial: true, route: storedRoute(plan)}};
  const player = adultIn(here, [merchant.id]); player.kind = 'player';
  const child = adultIn(here, [merchant.id, player.id]); child.age = 12;
  const npc = adultIn(here, [merchant.id, player.id, child.id]);
  const town = Object.values(w.geography.places).find(p => p.region === here && p.type === 'village');
  w.exploration = {journeys: {}, locations: {}, encounters: {}};
  for (const a of [viewer, player, child, npc]) w.exploration.journeys[a.id] = {destination: town.id, origin: here, departed: w.day, due: w.day + 2};
  const sender = adultIn('region-0');
  w.greatHouses = {convoys: {[sender.id]: {sender: sender.id, receiver: viewer.id, from: 'region-0', to: here, units: {levy: 25}, due: w.day + 2}}};
  w.maritime = {fleets: {'fleet-1': {id: 'fleet-1', owner: npc.id, admiral: npc.id, region: here, ships: 4, crew: 40}, 'fleet-2': {id: 'fleet-2', owner: viewer.id, admiral: viewer.id, region: 'region-0', ships: 2, crew: 20, voyage: {from: 'region-0', to: here, due: w.day + 2}}}};
  const live = liveActivity(w, viewer.id);
  const m = live.items.find(i => i.kind === 'caravan' && i.merchant);
  assert.ok(m, 'merchant caravan'); assert.match(m.shipper, /^Merchants of /); assert.equal(m.traveller, null); assert.ok(!JSON.stringify(m).includes(merchant.id));
  const travellers = live.items.filter(i => i.kind === 'traveller');
  assert.ok(travellers.some(i => i.own && i.traveller === viewer.name && i.to === here), 'your own journey');
  assert.ok(travellers.some(i => i.traveller === npc.name), 'an adult travelling in your kingdom');
  assert.ok(!leaks(live, player), 'other players\u2019 journeys are private');
  assert.ok(!leaks(live, child), 'children are never shown travelling');
  const col = live.items.find(i => i.kind === 'column');
  assert.equal(col.own, true); assert.equal(col.soldiers, 25); assert.equal(col.strength, 'company');
  const fleets = live.items.filter(i => i.kind === 'fleet');
  assert.equal(fleets.find(f => f.own).ships, 2); assert.equal(fleets.find(f => f.own).sailing, true);
  assert.equal(fleets.find(f => !f.own).ships, undefined); assert.equal(fleets.find(f => !f.own).strength, 'squadron');
  for (const i of live.items) assert.ok(Math.abs(i.position[0]) <= 18 && Math.abs(i.position[1]) <= 12, i.id + ' is on the map');
});

test('between world days a party moves along its real route by the real time left in the day', () => {
  const {w, viewer} = world();
  viewer.soldiers = 40; viewer.army = {levy: 40};
  const here = viewer.regionId, other = Object.keys(w.regions).find(r => r !== here);
  const plan = planRoute(w, seatOf(w, here), seatOf(w, other), {mode: 'army', party: 40});
  w.travel = {[viewer.id]: {destination: other, origin: here, departed: w.day, due: w.day + Math.max(2, plan.days), route: storedRoute(plan)}};
  const span = w.travel[viewer.id].due - w.day;
  const still = liveActivity(w, viewer.id).items.find(i => i.own && i.kind === 'army');
  assert.equal(still.motion, undefined, 'no motion while the clock is stopped'); assert.equal(still.progress, 0);
  const next = 1_000_000_000_000; w.clock = {nextTickAt: next};
  const half = liveActivity(w, viewer.id, {clockRunning: true, now: next - DAY_MS / 2}).items.find(i => i.own && i.kind === 'army');
  assert.ok(Math.abs(half.progress - .5 / span) < 1e-3, 'half a day along: ' + half.progress);
  assert.equal(half.motion.t0, next - DAY_MS); assert.equal(half.motion.t1, next);
  assert.ok(half.motion.segment.length >= 2 && half.motion.segment.length <= 24);
  assert.deepEqual(half.motion.segment[0], still.position, 'today\u2019s leg starts where the party stood at the start of the day');
  const late = liveActivity(w, viewer.id, {clockRunning: true, now: next + 5 * DAY_MS}).items.find(i => i.own && i.kind === 'army');
  assert.ok(Math.abs(late.progress - 1 / span) < 1e-4, 'an overdue tick never runs ahead of tomorrow');
  const before = JSON.stringify(w); liveActivity(w, viewer.id, {clockRunning: true, now: next}); assert.equal(JSON.stringify(w), before);
  const line = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(subPath(line, .25, .75), [[5, 0], [10, 0], [10, 5]]);
});

test('seasonal ground: snowline by season everywhere, live weather only where observed', () => {
  const {w, viewer} = world();
  const here = viewer.regionId, far = Object.keys(w.regions).find(r => r !== here);
  const set = (season, condition) => { for (const r of Object.values(w.regions)) r.weather = {season, condition, harvest: 100, travel: 100, trade: 100, visibility: 100}; };
  set('summer', 'clear'); const summer = seasonalAtlas(w, atlasSight(w, viewer.id).seen);
  set('winter', 'clear'); const winter = seasonalAtlas(w, atlasSight(w, viewer.id).seen);
  assert.ok(SNOWLINE.winter < SNOWLINE.summer);
  assert.ok(winter.counts[GROUND.snowcap] > summer.counts[GROUND.snowcap] * 2, 'snow reaches lower in winter');
  assert.ok(winter.counts[GROUND.frost] > 0 && !summer.counts[GROUND.frost]);
  set('spring', 'storm'); w.regions[far].weather.condition = 'snow';
  const spring = seasonalAtlas(w, atlasSight(w, viewer.id).seen);
  assert.ok(spring.counts[GROUND.mud] > 0, 'rain and storms muddy observed lowlands');
  assert.ok(!spring.counts[GROUND.snow], 'snowfall in an unobserved kingdom is not revealed');
  assert.deepEqual(Object.keys(spring.conditions), [...atlasSight(w, viewer.id).seen].sort());
  assert.notEqual(spring.signature, winter.signature);
  assert.equal(seasonalAtlas(w, atlasSight(w, viewer.id).seen), spring, 'cached by signature');
  const coast = coastline();
  assert.ok(coast.features.length >= 1);
  for (const f of coast.features) for (const [x, y] of f.geometry.coordinates) assert.ok(Math.abs(x) <= 18 && Math.abs(y) <= 12);
});

async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
test('HTTP: live atlas sends seasons and coastline, resends only on change, and requires a session', {timeout: 120000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-atlas-night-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  try {
    for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    assert.equal((await fetch(base + '/atlas/live')).status, 401);
    const raster = await fetch(base + '/atlas/raster.png?v=3&w=750'); // atlas round 2: hillshade baked in, versioned ETag
    assert.equal(raster.status, 200); assert.equal(raster.headers.get('content-type'), 'image/png'); assert.match(raster.headers.get('etag'), /-r2-750"$/); // RELIEF_VERSION 2: cast shadows and occlusion
    const lite = await (await fetch(base + '/atlas/terrain?lite=1&coast=1')).json();
    assert.ok(lite.coast.features.length >= 1 && lite.rivers.features.length > 0);
    const joined = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Season Watcher', homeland: 'region-1'})})).json();
    const auth = {Authorization: 'Bearer ' + joined.token};
    const live = await (await fetch(base + '/atlas/live', {headers: auth})).json();
    assert.ok(live.season?.grid?.data && ['spring', 'summer', 'autumn', 'winter'].includes(live.season.season));
    assert.equal(live.clock.running, false); assert.ok(Number.isFinite(live.serverNow));
    const again = await (await fetch(base + '/atlas/live?signature=' + live.political.signature + '&season=' + live.season.signature, {headers: auth})).json();
    assert.equal(again.season, null); assert.equal(again.political, null);
  } finally { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }
});

test('atlas client: interpolation, seasonal pixels, zoom bands, heraldry, descriptions and the military hand-off', async () => {
  const c = await import('../atlas-client.js');
  const item = {position: [0, 0], motion: {t0: 1000, t1: 2000, segment: [[0, 0], [1, 0], [1, 1]]}};
  assert.deepEqual(c.motionPoint(item, 1000), [0, 0]); assert.deepEqual(c.motionPoint(item, 1500), [1, 0]); assert.deepEqual(c.motionPoint(item, 9000), [1, 1]);
  assert.deepEqual(c.motionPoint({position: [3, 4]}, 1500), [3, 4], 'no motion: stays put');
  const px = c.seasonPixels(Uint8Array.from([0, GROUND.snowcap, GROUND.mud, GROUND.frost]), 4, 1);
  assert.equal(px[3], 0); assert.ok(px[7] > 150); assert.ok(px[8] < 120); assert.ok(px[15] > 0 && px[15] < 100);
  assert.deepEqual([1, 3.5, 7].map(z => c.zoomBand(z)), ['continent', 'region', 'local']);
  assert.equal(c.zoomBand(4, 3.6), 'continent', 'bands follow the zoom that fits the continent on this screen');
  const svg = c.shieldSvg({field: '#a3272a', other: '#d4a93a', division: 'per-pale'});
  assert.match(svg, /#a3272a/); assert.match(svg, /#d4a93a/); assert.match(svg, /clipPath/);
  const name = id => ({'region-1': 'Ashford'})[id] ?? id;
  assert.match(c.describeActivity({kind: 'army', stale: true, strength: 'host', region: 'region-1', reportedDay: 4, source: 'agent'}, name), /last reported in Ashford on day 4 .* may have moved/);
  assert.match(c.describeActivity({kind: 'army', strength: 'company', marching: true, destination: null, region: 'region-1'}, name), /bound for a place unknown to you/);
  assert.match(c.describeActivity({kind: 'army', own: true, soldiers: 30, encamped: true, camp: {place: 'Oakford', since: 2}}, name), /encamped at Oakford since day 2/);
  assert.match(c.describeActivity({kind: 'fleet', strength: 'squadron', owner: 'Lady Ash', sailing: true, to: 'region-1', eta: 2}, name), /Lady Ash’s squadron, under sail to Ashford \(2 days\)/);
  assert.match(c.describeActivity({kind: 'traveller', traveller: 'Rowan', destinationName: 'Oakford', eta: 1}, name), /^Rowan on the road to Oakford \(1 day\)$/);
  assert.match(c.describeActivity({kind: 'caravan', merchant: true, shipper: 'Merchants of Ashford', to: null}, name), /^Merchants of Ashford — a caravan, bound for/);
  const s = {actor: {id: 'me', soldiers: 20}, opponents: [{id: 'foe', name: 'Foe'}]};
  assert.deepEqual(c.armyActions({kind: 'army', actorId: 'foe', stale: true}, s), [], 'no attacks on stale sightings');
  assert.deepEqual(c.militaryHandoff({actorId: 'foe', commander: 'Foe', region: 'region-1'}), {label: 'Prepare to meet Foe’s army…', open: 'military', opponent: 'foe', region: 'region-1'});
});
