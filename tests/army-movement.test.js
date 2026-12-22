// Live-alpha repair 2026-12-19: a persisted world clock and player control of a moving army.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile, readFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedWorld, tick} from '../world.js';
import {march, initializeStrategy} from '../strategy.js';
import {explorationMap, personalTravel, explorationTick, travelBlock} from '../exploration.js';
import {cancelMarch, encamp, delegateCommand, rejoinArmy, resumeMarch, armyMovementTick, armyMovementView, mayExplore, releaseStalledMarch, armyAction} from '../army-movement.js';
import {clockCheck, clockEnabled, nextAfter, fileLease, DAY_MS, AUTHORITATIVE_DOMAIN} from '../world-clock.js';
import * as fs from 'node:fs';
import {startServer} from './support/isolated-server.mjs';

const SECRET = 'x'.repeat(32);
const total = w => Object.values(w.actors).reduce((n, a) => n + (a.soldiers ?? 0), 0);
function commander() {
  const w = initializeStrategy(seedWorld(600));
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && w.regions[x.regionId]?.neighbors?.length);
  a.kind = 'player'; a.soldiers = 40; a.army = {levy: 40}; a.food = 400; a.gold = 321;
  explorationMap(w, a.id);
  return {w, a};
}

test('cancel march stops at the last confirmed location, refunds unspent provisions, keeps everything else', () => {
  const {w, a} = commander(), home = a.regionId, dest = w.regions[home].neighbors[0];
  march(w, a.id, dest);
  const t = w.travel[a.id], food = a.food, army = structuredClone(a.army), gold = a.gold, soldiers0 = total(w);
  assert.equal(t.origin, home); assert.equal(t.departed, w.day); assert.ok(t.cost > 0);
  const out = cancelMarch(w, a.id);
  assert.equal(w.travel[a.id], undefined); assert.equal(a.regionId, home, 'no teleport: still where the march began');
  assert.equal(a.food, food + out.refund); assert.ok(out.refund > 0 && out.refund <= t.cost);
  assert.deepEqual(a.army, army); assert.equal(a.gold, gold); assert.equal(total(w), soldiers0);
  assert.equal(armyMovementView(w, a.id).resumeTo.id, dest);
  assert.throws(() => cancelMarch(w, a.id), /No march/);
});

test('encamped commanders explore their own region; elsewhere they must rejoin or delegate first', () => {
  const {w, a} = commander(), home = a.regionId;
  const local = Object.values(w.geography.places).find(p => p.region === home && p.type === 'village');
  const far = Object.values(w.geography.places).find(p => p.region === w.regions[home].neighbors[0] && p.type === 'village');
  assert.equal(travelBlock(w, a.id, local.id), null, 'lane #96: the army accompanies its commander (never a silent lockout)');
  armyAction(w, a.id, {action: 'explore'});
  assert.ok(mayExplore(w, a.id, local)); assert.ok(!mayExplore(w, a.id, far));
  personalTravel(w, a.id, local.id);
  assert.equal(a.regionId, home);
  assert.throws(() => march(w, a.id, w.regions[home].neighbors[0]), /journey|rejoin/, 'cannot march away mid-journey');
  for (let d = 0; d < 6 && w.exploration.journeys[a.id]; d++) { w.day++; explorationTick(w, SECRET); }
  assert.equal(w.exploration.locations[a.id], local.id);
  assert.ok(armyMovementView(w, a.id).camp.commanderAway);
  assert.throws(() => resumeMarch(w, a.id, w.regions[home].neighbors[0]), /Rejoin/);
});

test('rejoin travels back to camp and takes command on arrival; resume march breaks camp', () => {
  const {w, a} = commander(), home = a.regionId, dest = w.regions[home].neighbors[0];
  const local = Object.values(w.geography.places).find(p => p.region === home && p.type === 'village');
  const camp = encamp(w, a.id);
  personalTravel(w, a.id, local.id);
  for (let d = 0; d < 6 && w.exploration.journeys[a.id]; d++) { w.day++; explorationTick(w, SECRET); }
  const r = rejoinArmy(w, a.id, personalTravel);
  if (r.travelling) { for (let d = 0; d < 6 && w.exploration.journeys[a.id]; d++) { w.day++; explorationTick(w, SECRET); armyMovementTick(w); } }
  assert.equal(armyMovementView(w, a.id).camp.commanderAway, false);
  assert.equal(camp.rejoin, false);
  resumeMarch(w, a.id, dest);
  assert.ok(w.travel[a.id]); assert.equal(w.encampments[a.id], undefined);
});

test('delegated command moves the troops whole to a sworn officer and back, never duplicating them', () => {
  const {w, a} = commander();
  const o = Object.values(w.actors).find(x => x.alive && x.age >= 20 && x.id !== a.id && x.regionId === a.regionId && !(x.soldiers > 0));
  o.soldiers = 0; o.army = {};
  w.fealty ??= {}; w.fealty[o.id] = {lord: a.id, loyalty: 70};
  (w.battleCommand ??= {plans: {}, officers: {}, offers: {}}).officers[o.id] = {lord: a.id, officer: o.id, status: 'active'};
  assert.throws(() => delegateCommand(w, a.id, o.id), /Encamp/);
  encamp(w, a.id);
  const before = total(w);
  const stranger = Object.values(w.actors).find(x => x.alive && x.age >= 20 && x.id !== a.id && x.id !== o.id && x.regionId === a.regionId);
  assert.throws(() => delegateCommand(w, a.id, stranger.id), /sworn officer|unavailable/, 'no unauthorised command');
  delegateCommand(w, a.id, o.id);
  assert.equal(a.soldiers, 0); assert.equal(o.soldiers, 40); assert.equal(total(w), before);
  assert.throws(() => resumeMarch(w, a.id, w.regions[a.regionId].neighbors[0]), /command|march/i);
  rejoinArmy(w, a.id, personalTravel);
  assert.equal(a.soldiers, 40); assert.equal(o.soldiers, 0); assert.equal(total(w), before);
});

test('an uninterrupted march still arrives on its due day', () => {
  const {w, a} = commander(), dest = w.regions[a.regionId].neighbors[0];
  march(w, a.id, dest);
  const due = w.travel[a.id].due;
  while (w.day < due) tick(w, SECRET);
  assert.equal(a.regionId, dest); assert.equal(w.travel[a.id], undefined);
});

test('stalled-march repair releases the commander and preserves soldiers, gold and equipment', () => {
  const {w, a} = commander();
  march(w, a.id, w.regions[a.regionId].neighbors[0]);
  const gold = a.gold, army = structuredClone(a.army), items = structuredClone(a.items ?? null);
  const out = releaseStalledMarch(w, a.id, 'test');
  assert.equal(out.soldiersBefore, out.soldiersAfter); assert.deepEqual(a.army, army); assert.equal(a.gold, gold); assert.deepEqual(a.items ?? null, items);
  assert.equal(w.travel[a.id], undefined); assert.ok(w.encampments[a.id]);
  const town = Object.values(w.geography.places).find(p => p.region === a.regionId && p.type === 'city');
  assert.doesNotThrow(() => personalTravel(w, a.id, town.id), 'can explore independently');
});

test('world clock: persisted schedule, one day per check, survives restarts, no fast-forward', () => {
  const w = seedWorld(600); let now = 1_000_000, saved = 0, world = w;
  const opts = {getWorld: () => world, setWorld: x => { world = x; }, tick: x => tick(x, SECRET), save: () => { saved++; }, now: () => now};
  const d0 = w.day;
  assert.equal(clockCheck(opts), true, 'first check after installation runs the overdue day');
  assert.equal(world.day, d0 + 1); assert.equal(world.clock.nextTickAt, now + DAY_MS);
  now += 30 * 60000; assert.equal(clockCheck(opts), false, 'not due yet');
  // restart: a new process loads the saved world; the schedule is kept, not reset to a fresh hour
  world = JSON.parse(JSON.stringify(world)); opts.getWorld = () => world;
  now += 31 * 60000; assert.equal(clockCheck(opts), true); assert.equal(world.day, d0 + 2);
  assert.equal(world.clock.nextTickAt, 1_000_000 + 2 * DAY_MS, 'cadence kept without drift');
  // ten hours of downtime: exactly one day passes, then the hourly cadence restarts from now
  now += 10 * DAY_MS; assert.equal(clockCheck(opts), true); assert.equal(world.day, d0 + 3);
  assert.equal(clockCheck(opts), false, 'never more than one day per check'); assert.equal(world.clock.nextTickAt, now + DAY_MS);
  assert.equal(saved, 3);
  // a failing tick rolls back and keeps the schedule
  const failing = {...opts, tick: () => { throw Error('boom'); }, log: () => {}};
  now += DAY_MS; assert.equal(clockCheck(failing), false); assert.equal(world.day, d0 + 3);
  assert.equal(nextAfter({nextTickAt: 100}, 150, 1000), 1100); assert.equal(nextAfter({nextTickAt: 100}, 5000, 1000), 6000);
  assert.ok(clockEnabled({RUN_CLOCK: 'yes'})); assert.ok(!clockEnabled({RUN_CLOCK: 'no', RAILWAY_ENVIRONMENT_NAME: 'production'}));
  assert.ok(!clockEnabled({RAILWAY_ENVIRONMENT_NAME: 'production'}), 'being on Railway is not authority'); assert.ok(!clockEnabled({}));
  assert.ok(!clockEnabled({RAILWAY_ENVIRONMENT_NAME: 'production', RAILWAY_PUBLIC_DOMAIN: 'secondary.up.railway.app'}), 'secondary services never tick');
  assert.ok(!clockEnabled({RAILWAY_ENVIRONMENT_NAME: 'staging', RAILWAY_PUBLIC_DOMAIN: AUTHORITATIVE_DOMAIN}), 'staging never ticks');
  assert.ok(clockEnabled({RAILWAY_ENVIRONMENT_NAME: 'production', RAILWAY_PUBLIC_DOMAIN: AUTHORITATIVE_DOMAIN}), 'the alpha world ticks');
});

test('cross-process lease and persisted schedule prevent a second process from taking the same day', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-lease-')), path = join(dir, 'world.clock.lease'); let now = 5000;
  try {
    const a = fileLease(path, {fs, holder: 'A', ttl: 1000, now: () => now}), b = fileLease(path, {fs, holder: 'B', ttl: 1000, now: () => now});
    assert.equal(a.acquire(), true); assert.equal(b.acquire(), false, 'held by A'); assert.equal(a.acquire(), true, 'A renews');
    now += 2000; assert.equal(b.acquire(), true, 'expired lease can be taken over'); assert.equal(a.acquire(), false);
    const w = seedWorld(600); w.clock = {nextTickAt: 0}; let world = w;
    const opts = {getWorld: () => world, setWorld: x => { world = x; }, tick: x => tick(x, SECRET), save: () => {}, now: () => 10, persistedNext: () => 50};
    const day = w.day; assert.equal(clockCheck(opts), false, 'another process already advanced'); assert.equal(world.day, day); assert.equal(world.clock.nextTickAt, 50);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

// Wait for the first day (up to 10 s on a busy machine) instead of a fixed pause; /world-clock reports it.
async function untilTicked(servers) {
  for (let i = 0; i < 100; i++) { for (const s of servers) if ((await s.call('/world-clock')).data?.clock?.daysAdvanced > 0) return; await new Promise(r => setTimeout(r, 100)); }
}

test('two server processes sharing one world advance it by exactly one day; the repair spares new marches', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-dual-')), file = join(dir, 'world.json');
  try {
    const w = initializeStrategy(seedWorld(600)), m = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.id !== 'mccray');
    m.soldiers = 20; m.army = {levy: 20}; m.food = 500; march(w, m.id, w.regions[m.regionId].neighbors[0]);
    if (w.actors.mccray) { const k = w.actors.mccray; k.soldiers = 25; k.army = {levy: 25}; k.food = 500; march(w, 'mccray', w.regions[k.regionId].neighbors[0]); }
    w.clock = {nextTickAt: Date.now() - DAY_MS}; const day0 = w.day; await writeFile(file, JSON.stringify(w));
    const env = {WORLD_FILE: file, RUN_CLOCK: 'yes', WORLD_CLOCK_CHECK_MS: '120'};
    const started = await Promise.allSettled([startServer(env), startServer(env)]);
    try {
      for (const s of started) assert.equal(s.status, 'fulfilled', 'both processes run: ' + (s.reason?.message ?? ''));
      await untilTicked(started.map(s => s.value)); await new Promise(r => setTimeout(r, 1000)); // then give a second day every chance to (wrongly) happen
    } finally { await Promise.all(started.filter(s => s.status === 'fulfilled').map(s => s.value.stop().catch(() => {}))); }
    const after = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(after.day, day0 + 1, 'one day, not two');
    assert.ok(after.travel[m.id] || after.actors[m.id].regionId !== m.regionId, 'a legitimate march is never cancelled by the repair');
    if (w.actors.mccray) { // the 2026-12-20 repair halts McCray's march only because it never moved (the clock was frozen)
      const r = after.repairs['2026-12-20-release-frozen-movement']?.result?.find(x => x.actor === 'mccray');
      assert.ok(r?.changed, 'frozen march released'); assert.equal(after.travel.mccray, undefined); assert.equal(after.actors.mccray.soldiers, 25, 'no soldier lost');
      assert.ok(after.encampments.mccray, 'army holds camp'); assert.ok(after.lastMarch.mccray, 'campaign can be resumed');
    }
    assert.deepEqual(Object.keys(after.encampments ?? {}).filter(id => id !== 'mccray'), [], 'nobody else is touched');
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('server: overdue day runs once after a restart, repair is backed up and applied once, /army works', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iron-clock-')), file = join(dir, 'world.json');
  try {
    const w = initializeStrategy(seedWorld(600)), m = w.actors.mccray ?? Object.values(w.actors).find(a => a.alive && a.age >= 25);
    m.id = m.id ?? 'mccray'; m.soldiers = 30; m.army = {levy: 30}; m.food = 500; m.gold = 777;
    march(w, m.id, w.regions[m.regionId].neighbors[0]);
    for (const k of ['departed', 'origin', 'cost']) delete w.travel[m.id][k]; // a march recorded before this fix
    w.clock = {nextTickAt: Date.now() - 5 * DAY_MS};
    const day0 = w.day; await writeFile(file, JSON.stringify(w));
    const srv = await startServer({WORLD_FILE: file, RUN_CLOCK: 'yes', WORLD_CLOCK_CHECK_MS: '150'});
    try {
      await untilTicked([srv]); await new Promise(r => setTimeout(r, 1000));
    } finally { await srv.stop().catch(() => {}); }
    const after = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(after.day, day0 + 1, 'exactly one day despite five hours overdue');
    assert.ok(after.clock.nextTickAt > Date.now() + DAY_MS - 60000);
    if (m.id === 'mccray') {
      const r = after.repairs['2026-12-19-release-stalled-march'];
      assert.ok(r, 'repair recorded'); assert.equal(after.travel.mccray, undefined); assert.ok(after.encampments.mccray);
      const rec = r.result.find(x => x.actor === 'mccray'); assert.equal(rec.soldiersBefore, 30); assert.equal(rec.soldiersAfter, 30); assert.equal(rec.goldAfter, rec.goldBefore, 'the repair itself moves no gold');
      assert.equal(after.actors.mccray.soldiers, 30, 'every soldier kept through the repair and the day that followed');
      assert.ok((await readdir(join(dir, 'backups'))).some(f => f.startsWith('world-before-2026-12-19')), 'backup written first');
      // idempotent: a restart with a new march in place neither repeats the repair nor cancels the march
      after.actors.mccray.food = 500; after.actors.mccray.soldiers = 30; after.actors.mccray.army = {levy: 30}; delete after.encampments.mccray;
      march(after, 'mccray', after.regions[after.actors.mccray.regionId].neighbors[0]); await writeFile(file, JSON.stringify(after));
      const again = await startServer({WORLD_FILE: file, RUN_CLOCK: 'no'}); await again.stop().catch(() => {});
      const final = JSON.parse(await readFile(file, 'utf8'));
      assert.ok(final.travel.mccray, 'the new march stands'); assert.equal((await readdir(join(dir, 'backups'))).length, 1, 'no second repair');
    }
  } finally { await rm(dir, {recursive: true, force: true}); }
});
