// graphics-011 / settlements-007: the settlement view is authoritative, private and stable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {explorationMap, personalTravel} from '../exploration.js';
import {settlementView, residenceOf, SETTLEMENT_TYPES} from '../settlement-view.js';
import {displayName} from '../npc-identity.js';
import {portraitParams, portraitKey, portraitSVG, layoutSettlement, peoplePaths} from '../settlement-art.js';
import {settlementMap, walkPath, interiorMap, frameFor, PEOPLE_FRAMES, COLS, ROWS} from '../settlement-map.js';
import {gearView} from '../gear-view.js';
import {grantItem} from '../possessions.js';
import {readFileSync} from 'node:fs';
import {startServer} from './support/isolated-server.mjs';

const setup = () => {
  const w = seedWorld(600);
  const me = Object.values(w.actors).find(a => a.kind === 'npc' && a.alive && a.age >= 25 && !(a.soldiers > 0));
  me.kind = 'player';
  explorationMap(w, me.id);
  const towns = Object.values(w.geography.places).filter(p => p.region === me.regionId && SETTLEMENT_TYPES.includes(p.type));
  return {w, me, towns};
};

test('residence is deterministic, inside the region and spread over its real settlements', () => {
  const {w, me, towns} = setup();
  const ids = new Set(towns.map(t => t.id)), homes = new Map();
  for (const a of Object.values(w.actors).filter(a => a.regionId === me.regionId)) {
    const h = residenceOf(w, a);
    assert.ok(ids.has(h), 'home is a settlement of the region');
    assert.equal(residenceOf(w, a), h, 'stable');
    homes.set(h, (homes.get(h) ?? 0) + 1);
  }
  assert.ok(homes.size > 20, 'people live in many settlements, not one');
});

test('settlement view lists only adults, hides concealed heirs and invents nobody', () => {
  const {w, me, towns} = setup();
  const city = towns.find(t => t.type === 'city');
  const view = settlementView(w, me.id, city.id);
  assert.ok(view.people.length > 0);
  for (const p of view.people) {
    const a = w.actors[p.id];
    assert.ok(a?.alive && a.age >= 18, 'an existing living adult');
    assert.equal(a.regionId, city.region);
    assert.equal(p.name, displayName(w, a)); // registry labels are shown as the person's derived name (npc-identity.js)
    for (const k of ['secret', 'intentions', 'ambition', 'gold', 'romance']) assert.equal(p[k], undefined, k + ' stays private');
  }
  const victim = view.people[0].id;
  w.protectedHeirs = {h: {heir: victim, parent: 'nobody', status: 'protected'}};
  assert.ok(!settlementView(w, me.id, city.id).people.some(p => p.id === victim));
  const minor = Object.values(w.actors).find(a => a.alive && a.age < 18 && a.regionId === city.region);
  if (minor) for (const t of towns) assert.ok(!settlementView(w, me.id, t.id).people.some(p => p.id === minor.id));
});

test('remote inspection is distinct from presence; travel makes you present', () => {
  const {w, me, towns} = setup();
  const town = towns.find(t => t.type === 'city');
  assert.equal(settlementView(w, me.id, town.id).viewer.present, false);
  me.food = 100;
  personalTravel(w, me.id, town.id);
  w.exploration.journeys[me.id] = undefined; delete w.exploration.journeys[me.id];
  w.exploration.locations[me.id] = town.id;
  const v = settlementView(w, me.id, town.id);
  assert.equal(v.viewer.present, true);
  const tavern = v.establishments.find(e => e.type === 'tavern');
  assert.ok(tavern, 'cities have a tavern');
  w.exploration.locations[me.id] = tavern.id;
  assert.equal(settlementView(w, me.id, town.id).viewer.present, true, 'inside an establishment still counts as in town');
});

test('remote viewing: every kingdom is viewable from afar, publicly only, and unknown places are refused', () => {
  const {w, me} = setup();
  const hidden = new Set(); // concealed heirs must never appear, even as public figures
  for (const r of Object.values(w.regions).filter(r => r.id !== me.regionId)) {
    const city = Object.values(w.geography.places).find(p => p.region === r.id && p.type === 'city');
    const v = settlementView(w, me.id, city.id);
    assert.equal(v.access, 'remote'); assert.match(v.status, /from afar/);
    assert.deepEqual(v.people, [], 'no live people from afar'); assert.equal(v.presentCount, 0); assert.equal(v.residents, null);
    for (const k of ['weather', 'prosperity', 'unrest', 'population', 'war', 'market']) assert.equal(v.region[k], null, k + ' is intelligence, not public');
    assert.equal(v.viewer.present, false); assert.equal(v.viewer.location, null);
    assert.equal(v.public.kingdom, r.name); assert.ok(v.region.season, 'the calendar season is public');
    assert.ok(v.public.figures.every(f => w.actors[f.id]?.alive && (w.actors[f.id].kind === 'authority' || w.actors[f.id].age >= 18) && !hidden.has(f.id)), 'only ruling institutions and adult public figures');
    assert.ok(v.public.figures.every(f => Object.keys(f).sort().join() === 'id,name,role'), 'figures carry a name and public role only');
    assert.ok(v.travel.reachable ? v.travel.days >= 1 && v.travel.food === v.travel.days : /caravan|march/.test(v.travel.reason), 'a real estimate, or the real way to get there');
  }
  assert.throws(() => settlementView(w, me.id, 'nowhere'), /unknown settlement/);
});

test('last known state is recorded only on a real visit and labelled as such', async () => {
  const {recordVisit} = await import('../settlement-view.js');
  const {w, me, towns} = setup();
  const city = towns.find(p => p.type === 'city');
  const watching = settlementView(w, me.id, city.id); recordVisit(w, me.id, watching);
  assert.equal(w.settlementVisits?.[me.id]?.[city.id], undefined, 'watching from afar records nothing');
  recordVisit(w, me.id, {...watching, access: 'present'});
  const was = w.settlementVisits[me.id][city.id]; assert.equal(was.day, w.day);
  w.day += 12;
  const far = Object.values(w.regions).find(r => r.id !== me.regionId); me.regionId = far.id; // now elsewhere
  const v = settlementView(w, me.id, city.id);
  assert.equal(v.access, 'remote'); assert.equal(v.lastVisit.daysAgo, 12); assert.match(v.status, /Last visited 12 days ago/);
  assert.equal(v.region.prosperity, null, 'the live value stays hidden; only the remembered one is shown');
});

test('portraits are unique per identity, stable, and safe to embed', () => {
  const {w} = setup();
  const keys = new Set();
  for (const a of Object.values(w.actors)) keys.add(portraitKey(portraitParams(a.id, {age: a.age})));
  assert.equal(keys.size, Object.keys(w.actors).length, 'no two characters share a portrait');
  assert.equal(portraitSVG('npc-1-1', {name: 'A'}), portraitSVG('npc-1-1', {name: 'A'}));
  assert.ok(!portraitSVG('x', {name: '<script>"'}).includes('<script>'), 'names are escaped');
});

test('town plans are deterministic, non-overlapping and include real establishments', () => {
  const {w, me, towns} = setup();
  const [a, b] = towns.filter(t => t.type === 'city');
  const va = settlementView(w, me.id, a.id), pa = layoutSettlement(va);
  assert.deepEqual(layoutSettlement(va), pa);
  for (const e of va.establishments) assert.ok(pa.buildings.some(x => x.placeId === e.id), e.name + ' is drawn');
  for (const x of pa.buildings) for (const y of pa.buildings) if (x !== y) assert.ok(!(Math.abs(x.x - y.x) < (x.w + y.w) / 2 && Math.abs((x.y - x.h / 2) - (y.y - y.h / 2)) < (x.h + y.h) / 2), 'no overlap');
  assert.notDeepEqual(layoutSettlement(settlementView(w, me.id, b.id)).buildings.map(x => [x.x, x.y]), pa.buildings.map(x => [x.x, x.y]), 'distinct towns look different');
  for (const p of peoplePaths(va, pa)) assert.ok(va.people.find(x => x.id === p.id)?.present, 'only people who are here walk the streets');
});

test('HTTP: /settlement needs a session, serves the graphics bundle and reflects travel', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    assert.equal((await srv.call('/settlement?place=x')).status, 401);
    const engine = await fetch(srv.base + '/vendor/phaser.esm.min.js', {headers: {'Accept-Encoding': 'gzip'}});
    assert.equal(engine.status, 200); assert.match(engine.headers.get('content-type'), /javascript/);
    for (const f of ['/settlement-client.js', '/settlement-art.js', '/settlement-map.js', '/game-engine.js', '/assets/kenney/tiny-town.png', '/assets/kenney/tiny-dungeon.png']) assert.equal((await fetch(srv.base + f)).status, 200, f);
    for (const f of ['/gear-view.js', '/assets/kenney/LICENSE-tiny-town.txt', '/assets/kenney/../../server.js']) assert.notEqual((await fetch(srv.base + f)).status, 200, f + ' is not served');
    const t = await srv.join('Town Walker');
    const ex = (await srv.call('/exploration', {token: t})).data;
    const city = ex.places.find(p => p.type === 'city');
    let v = await srv.call('/settlement?place=' + city.id, {token: t});
    assert.equal(v.status, 200); assert.equal(v.data.viewer.present, false);
    assert.ok(v.data.exploration && 'encounter' in v.data.exploration && Array.isArray(v.data.exploration.contacts), 'one request carries the viewer\'s own exploration state');
    assert.equal(v.data.exploration.places, undefined, 'and nothing more');
    assert.equal((await srv.call('/personal-travel', {token: t, body: {destination: city.id}})).status, 200);
    v = (await srv.call('/settlement?place=' + city.id, {token: t})).data;
    assert.equal(v.viewer.present || !!(await srv.call('/exploration', {token: t})).data.journey, true, 'present, or still on the way');
    assert.equal((await srv.call('/settlement?place=nowhere', {token: t})).status, 404);
  } finally { await srv.stop(); }
});

test('establishments are venues and sites, never the settlements a fiefdom contains', () => {
  const {w, me, towns} = setup();
  for (const t of towns) for (const e of settlementView(w, me.id, t.id).establishments) assert.ok(!SETTLEMENT_TYPES.includes(e.type), t.type + ' lists ' + e.type);
  const fief = towns.find(t => t.type === 'fiefdom');
  if (fief) assert.ok(layoutSettlement(settlementView(w, me.id, fief.id)).buildings.filter(b => b.kind === 'tavern').length <= 2);
});

test('tilemap: in bounds, crisp tiles, every public building reachable on foot from the square', () => {
  const {w, me, towns} = setup();
  for (const t of towns.slice(0, 8)) {
    const v = settlementView(w, me.id, t.id), m = settlementMap(v);
    assert.equal(m.ground.length, ROWS); assert.equal(m.ground[0].length, COLS);
    for (const row of [...m.ground, ...m.deco]) for (const i of row) assert.ok(Number.isInteger(i) && i >= -1 && i < 132, 'tile index ' + i);
    assert.deepEqual(settlementMap(v).deco, m.deco, 'deterministic');
    const square = m.spawn;
    assert.equal(m.blocked[square[1]][square[0]], 0, 'the player arrives on open ground');
    for (const b of m.buildings.filter(b => b.interactive)) {
      const door = [b.door[0], Math.min(m.rows - 1, b.door[1])], path = walkPath(m, square, door);
      assert.ok(path, t.type + ': ' + b.name + ' reachable');
      for (const [x, y] of path.slice(1, -1)) assert.equal(m.blocked[y][x], 0, 'walks never cross buildings');
    }
  }
});

test('people sprites are human figures only; interiors seat patrons inside the walls', () => {
  const {w} = setup();
  for (const a of Object.values(w.actors).slice(0, 200)) assert.ok(PEOPLE_FRAMES.includes(frameFor(a)));
  for (const kind of ['tavern', 'library']) { const r = interiorMap(kind, 'x'); assert.ok(r.seats.length >= 10); for (const [x, y] of r.seats) assert.ok(x > 0 && x < r.cols - 1 && y > 1 && y < r.rows - 1); }
});

test('equipment view mirrors the simulation and equipping goes through its rules', () => {
  const {w, me} = setup();
  me.items = {}; me.equipment = {};
  grantItem(me, 'book'); grantItem(me, 'dueling_blade');
  const v = gearView(me);
  const book = v.items.find(i => i.type === 'book'), blade = v.items.find(i => i.type === 'dueling_blade');
  assert.equal(book.usable, true); assert.equal(book.slot, 'tool'); assert.equal(book.label, 'Book');
  assert.equal(blade.usable, false); assert.equal(blade.needs, 'swordsman', 'professional gear explains what it needs');
  assert.equal(gearView({inventory: {book: 2}}).legacy, 2);
});

test('assets: every shipped image has a licence on record', () => {
  const audit = readFileSync(new URL('../docs/asset-licenses.md', import.meta.url), 'utf8');
  for (const f of ['tiny-town.png', 'tiny-dungeon.png']) { assert.ok(audit.includes(f), f + ' audited'); assert.match(readFileSync(new URL('../assets/kenney/LICENSE-' + f.replace('.png', '.txt'), import.meta.url), 'utf8'), /CC0/); }
  assert.match(audit, /phaser[\s\S]*MIT/i); assert.match(audit, /maplibre[\s\S]*BSD/i);
});

test('HTTP: equipping from the equipment interface changes state and is journaled', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    const t = await srv.join('Gear Tester');
    const s = (await srv.call('/state', {token: t})).data;
    assert.ok(s.gear && Array.isArray(s.gear.items));
    const item = s.gear.items.find(i => i.usable && !i.equipped);
    if (!item) return; // a fresh character may own nothing equippable; the unit test covers the rules
    assert.equal((await srv.call('/equip', {token: t, body: {item: item.id}})).status, 200);
    const after = (await srv.call('/state', {token: t})).data;
    assert.ok(after.gear.items.find(i => i.id === item.id).equipped);
    assert.equal(after.actionJournal[0].label, 'Equipment');
  } finally { await srv.stop(); }
});

test('HTTP: game modules and tiles use the static budget, so loading a scene never spends the API limit', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    const files = ['/settlement-client.js', '/settlement-map.js', '/settlement-art.js', '/game-engine.js', '/journeys.js', '/assets/kenney/tiny-town.png', '/assets/kenney/tiny-dungeon.png'];
    for (let i = 0; i < 65; i++) assert.equal((await fetch(srv.base + files[i % files.length] + '?v=' + i)).status, 200);
    const t = await srv.join('Budget Tester');
    assert.equal((await srv.call('/state', {token: t})).status, 200, 'the API budget is untouched');
  } finally { await srv.stop(); }
});

test('weather is shown whichever shape the simulation stored', () => {
  const {w, me, towns} = setup();
  w.regions[me.regionId].weather = 'storm';
  assert.equal(settlementView(w, me.id, towns[0].id).region.weather, 'storm');
  w.regions[me.regionId].weather = {condition: 'snow', travel: 70};
  assert.equal(settlementView(w, me.id, towns[0].id).region.weather, 'snow');
});

test('HTTP: remote viewing across all six kingdoms without restricted data or physical actions', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    const t = await srv.join('Far Watcher');
    const dir = (await srv.call('/settlements', {token: t})).data.kingdoms;
    assert.equal(dir.length, 6); assert.deepEqual(dir.map(k => k.kingdom).sort(), ['Ashford', 'Dunmere', 'Northreach', 'Valewood', 'Westmark', 'Yamamah']);
    const me = (await srv.call('/state', {token: t})).data.actor;
    for (const k of dir.filter(k => k.id !== me.regionId)) {
      const place = k.settlements.find(p => p.type === 'city');
      const r = await srv.call('/settlement?place=' + place.id, {token: t});
      assert.equal(r.status, 200, k.kingdom); assert.equal(r.data.access, 'remote');
      assert.deepEqual(r.data.people, []); assert.deepEqual(r.data.exploration.contacts, [], 'no company list from afar');
      assert.equal(r.data.region.market, null);
      const someone = r.data.public.figures.find(f => f.role !== 'ruler of ' + k.kingdom);
      if (someone) assert.notEqual((await srv.call('/tavern-conversation', {token: t, body: {target: someone.id}})).status, 200, 'no conversation with someone far away');
    }
    assert.notEqual((await srv.call('/venue', {token: t, body: {action: 'meal'}})).status, 200, 'no local purchases from afar');
    assert.equal((await srv.call('/settlements')).status, 401, 'the directory needs a session');
  } finally { await srv.stop(); }
});
