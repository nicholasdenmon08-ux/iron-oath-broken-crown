// Atlas inspection (Phase II): places and armies show what the viewer may legitimately know, and no more.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy, march} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap} from '../exploration.js';
import {inspectPlace, inspectArmy, inspectConvoy} from '../inspect-view.js';
import {hashString} from '../atlas-live.js';
import {startServer} from './support/isolated-server.mjs';

function world() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const viewer = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-1');
  viewer.kind = 'player'; explorationMap(w, viewer.id);
  return {w, viewer};
}
const city = (w, region) => Object.values(w.geography.places).find(p => p.region === region && p.type === 'city');

test('a place in your region shows its defences, conditions, buildings, allegiance and heraldry', () => {
  const {w, viewer} = world(), c = city(w, 'region-1'), v = inspectPlace(w, viewer.id, c.id);
  assert.equal(v.observed, true); assert.equal(v.place.id, c.id);
  assert.ok(v.defences && v.condition, 'observed region: defences and conditions');
  assert.ok(v.establishments.some(e => e.type === 'tavern'));
  assert.ok(v.allegiance.ruler?.arms?.colours?.field, 'ruler and arms');
  assert.ok(v.travel || v.here);
  const inn = inspectPlace(w, viewer.id, c.id + '-tavern');
  assert.equal(inn.place.id, c.id, 'a building is inspected within its town'); assert.equal(inn.place.building.type, 'tavern');
});

test('a distant place shows public knowledge only: no garrison, defences or live conditions', () => {
  const {w, viewer} = world(), far = Object.keys(w.regions).find(r => r !== 'region-1' && w.regions[r].owner !== viewer.id);
  const v = inspectPlace(w, viewer.id, city(w, far).id);
  assert.equal(v.observed, false); assert.equal(v.defences, undefined); assert.equal(v.condition, undefined); assert.ok(v.notice);
  assert.ok(v.kingdom.name && v.place.name, 'public geography is still shown');
  const k = inspectPlace(w, viewer.id, far);
  assert.equal(k.place.type, 'kingdom');
});

test('concealed heirs and minors are never named as lords', () => {
  const {w, viewer} = world(), c = city(w, 'region-1'), child = Object.values(w.actors).find(a => a.alive && a.age < 18);
  c.owner = child.id;
  const v = inspectPlace(w, viewer.id, c.id);
  assert.notEqual(v.allegiance.lord?.id, child.id);
  assert.equal(JSON.stringify(v).includes(child.name), false);
});

test('your own army: composition, supplies, morale, orders and movement controls', () => {
  const {w, viewer} = world(); viewer.soldiers = 30; viewer.army = {levy: 30}; viewer.food = 300;
  march(w, viewer.id, w.regions[viewer.regionId].neighbors[0]);
  const v = inspectArmy(w, viewer.id, viewer.id);
  assert.equal(v.own, true); assert.equal(v.strength.soldiers, 30); assert.deepEqual(v.strength.composition, [{type: 'levy', count: 30}]);
  assert.equal(v.orders.kind, 'march'); assert.ok(v.orders.daysRemaining >= 1); assert.ok(v.supplies.days > 0); assert.ok(v.morale.label);
  assert.equal(v.movement.canCancel, true);
});

test('another army: a strength band and visible orders, exact numbers only from a recent report, nothing when unobserved', () => {
  const {w, viewer} = world();
  const other = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.id !== viewer.id && a.regionId === viewer.regionId);
  other.soldiers = 140; other.army = {levy: 140}; other.food = 99;
  let v = inspectArmy(w, viewer.id, other.id);
  assert.equal(v.own, false); assert.equal(v.strength.soldiers, undefined); assert.equal(v.strength.label, 'host');
  assert.equal(v.supplies, undefined); assert.equal(v.morale, undefined); assert.equal(v.movement, undefined);
  (w.court ??= {}).reports = {[viewer.id + ':' + other.id]: {success: true, day: w.day, soldiers: 140}};
  v = inspectArmy(w, viewer.id, other.id); assert.equal(v.strength.soldiers, 140, 'court report');
  w.day += 8; assert.equal(inspectArmy(w, viewer.id, other.id).strength.soldiers, undefined, 'stale reports expire');
  const far = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId !== viewer.regionId && w.regions[a.regionId].owner !== viewer.id);
  far.soldiers = 50; far.army = {levy: 50};
  assert.throws(() => inspectArmy(w, viewer.id, far.id), /Not visible/);
});

test('HTTP: /inspect requires a session and refuses unseen armies', async () => {
  const srv = await startServer();
  try {
    assert.equal((await srv.call('/inspect?kind=place&id=region-1')).status, 401);
    const t = await srv.join('Atlas Inspector', 'region-1');
    const s = (await srv.call('/state', {token: t})).data;
    const v = await srv.call('/inspect?kind=place&id=' + s.actor.regionId, {token: t});
    assert.equal(v.status, 200); assert.equal(v.data.kind, 'place');
    assert.equal((await srv.call('/inspect?kind=army&id=nobody', {token: t})).status, 400);
    assert.equal((await srv.call('/inspect?kind=spy&id=x', {token: t})).status, 400);
  } finally { await srv.stop(); }
});

test('a monastery shows its community, what it offers and the nearest tavern', () => {
  const {w, viewer} = world(), abbey = Object.values(w.geography.places).find(p => p.type === 'religious' && p.region === 'region-1');
  const v = inspectPlace(w, viewer.id, abbey.id);
  assert.ok(v.religious.house.includes('Guest house') && v.religious.house.includes('Scriptorium'));
  assert.ok(v.religious.offers.some(o => /guest house/.test(o)));
  assert.ok(v.religious.nearestTavern?.days >= 1);
});

test('caravans: good, route and progress for everyone who can see them; owner and cargo only for the shipper', () => {
  const {w, viewer} = world();
  const other = Object.values(w.actors).find(a => a.alive && a.id !== viewer.id);
  w.routes = {'k1': {id: other.id, from: 'region-1', to: 'region-1', good: 'grain', quantity: 40, due: w.day + 2, status: 'traveling', mode: 'land'},
    'k2': {id: viewer.id, from: 'region-1', to: 'region-1', good: 'iron', quantity: 12, due: w.day + 1, status: 'traveling', mode: 'sea'},
    'k3': {id: other.id, from: 'region-7', to: 'region-8', good: 'wine', quantity: 5, due: w.day + 1, status: 'traveling', mode: 'land'}};
  const id = k => 'trade-' + hashString(k).toString(36);
  const theirs = inspectConvoy(w, viewer.id, id('k1'));
  assert.equal(theirs.convoy.good, 'grain'); assert.equal(theirs.convoy.quantity, null); assert.doesNotMatch(theirs.convoy.shipper, new RegExp(other.name));
  const mine = inspectConvoy(w, viewer.id, id('k2'));
  assert.equal(mine.convoy.type, 'ship'); assert.equal(mine.convoy.quantity, 12); assert.equal(mine.own, true);
  assert.throws(() => inspectConvoy(w, viewer.id, id('k3')), /Not visible/, 'far-off trade is not visible');
  assert.throws(() => inspectConvoy(w, viewer.id, 'trade-nothing'), /Not visible/);
});
