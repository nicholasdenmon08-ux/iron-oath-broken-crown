// Caravan fog of war (Nicholas, 2026-12-20, via Rowan): other players' and houses' caravans are visible only when
// close by (their current position lies in a region the viewer observes). Even at war, an army cannot seek out a
// hidden caravan by atlas or global coordinates. A viewer's own caravans stay visible anywhere (Rowan's proposed
// exception). Enforced server-side, in every payload that carries a caravan position.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography, geographyView} from '../geography.js';
import {liveActivity, hashString} from '../atlas-live.js';
import {atlasSight, caravanVisible} from '../atlas-sight.js';
import {inspectConvoy} from '../inspect-view.js';
import {visibleMap} from '../visibility.js';
import {depthTick, depthView} from '../world-depth.js';

function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const here = viewer.regionId, far = Object.keys(w.regions).find(r => r !== here), far2 = Object.keys(w.regions).find(r => r !== here && r !== far);
  const adultIn = (region, skip = []) => Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === region && !skip.includes(a.id) && a.id !== 'mccray' && a.id !== 'rowan');
  return {w, viewer, here, far, far2, adultIn};
}
const caravans = live => live.items.filter(i => ['caravan', 'ship', 'column'].includes(i.kind));
const war = (w, a, b) => { (w.treaties ??= {})[[a, b].sort().join(':')] = 'war'; };

test('a distant foreign merchant caravan is absent from the atlas payload; a nearby one is present', () => {
  const {w, viewer, here, far, far2, adultIn} = world();
  const distant = adultIn(far), near = adultIn(here);
  w.travel = {[distant.id]: {destination: far2, departed: w.day, due: w.day + 3, commercial: true},
    [near.id]: {destination: far, departed: w.day, due: w.day + 3, commercial: true}};
  const live = liveActivity(w, viewer.id), json = JSON.stringify(live);
  assert.ok(!json.includes('merchant-' + hashString(distant.id).toString(36)), 'the distant caravan never leaves the server');
  assert.ok(live.items.some(i => i.id === 'merchant-' + hashString(near.id).toString(36)), 'a caravan in the viewer\u2019s own region is seen');
});

test('a distant trade shipment is absent from /atlas/live, /map activity and /inspect; a nearby one is present', () => {
  const {w, viewer, here, far, far2} = world();
  const other = Object.values(w.actors).find(a => a.alive && a.id !== viewer.id && a.kind === 'npc');
  w.routes = {distant: {id: other.id, status: 'traveling', from: far, to: far2, good: 'iron', quantity: 9, due: w.day + 2},
    near: {id: other.id, status: 'traveling', from: here, to: here, good: 'grain', quantity: 5, due: w.day + 2}};
  const live = liveActivity(w, viewer.id), ids = caravans(live).map(i => i.id);
  assert.ok(!ids.includes('trade-' + hashString('distant').toString(36)));
  assert.ok(ids.includes('trade-' + hashString('near').toString(36)));
  assert.throws(() => inspectConvoy(w, viewer.id, 'trade-' + hashString('distant').toString(36)), /Not visible/);
  assert.equal(inspectConvoy(w, viewer.id, 'trade-' + hashString('near').toString(36)).convoy.quantity, null, 'cargo size stays private');
  const map = visibleMap(w, viewer.id, geographyView(w, null));
  assert.equal(map.activity.filter(a => a.kind === 'caravan' || a.kind === 'ship').length, 1, 'only the nearby shipment is drawn on /map');
  // Settlement search on the atlas ranks places only (atlas-client searchPlaces over kingdoms and settlements);
  // no caravan record is part of the searchable map data.
  assert.ok(!JSON.stringify(map.places ?? []).includes('"caravan"'));
});

test('the viewer\u2019s own caravans stay visible anywhere (Rowan\u2019s proposed exception)', () => {
  const {w, viewer, far, far2} = world();
  w.routes = {mine: {id: viewer.id, status: 'traveling', from: far, to: far2, good: 'iron', quantity: 9, due: w.day + 2}};
  const sender = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.regionId === far);
  w.greatHouses = {convoys: {[sender.id]: {sender: sender.id, receiver: viewer.id, from: far, to: far2, units: {levy: 25}, due: w.day + 2}}};
  const live = liveActivity(w, viewer.id);
  const shipment = live.items.find(i => i.id === 'trade-' + hashString('mine').toString(36));
  assert.ok(shipment?.own, 'own shipment shown far away'); assert.equal(shipment.quantity, 9);
  assert.ok(live.items.find(i => i.kind === 'column')?.own, 'a column sent to the viewer is the viewer\u2019s own');
  assert.equal(inspectConvoy(w, viewer.id, shipment.id).convoy.quantity, 9);
  assert.equal(depthView(w, viewer.id).convoys.length, 1, 'world-depth only lists the viewer\u2019s own convoys');
  assert.equal(depthView(w, 'rowan').convoys.length, 0, 'a third party gets none');
});

test('alliance or fealty does not share a distant caravan\u2019s position', () => {
  const {w, viewer, far, far2, adultIn} = world();
  const vassal = adultIn(far), lordOfColumn = adultIn(far, [vassal.id]), receiver = adultIn(far2);
  w.fealty = {[vassal.id]: {lord: viewer.id}, [lordOfColumn.id]: {lord: viewer.id}};
  w.travel = {[vassal.id]: {destination: far2, departed: w.day, due: w.day + 3, commercial: true}};
  w.greatHouses = {convoys: {[lordOfColumn.id]: {sender: lordOfColumn.id, receiver: receiver.id, from: far, to: far2, units: {levy: 25}, due: w.day + 2}}};
  assert.equal(atlasSight(w, viewer.id).allies.has(vassal.id), true, 'they are allies');
  const live = liveActivity(w, viewer.id);
  assert.deepEqual(caravans(live), [], 'an ally\u2019s caravan and column far away are not drawn');
  assert.ok(!JSON.stringify(live).includes(vassal.id) && !JSON.stringify(live).includes(lordOfColumn.id));
});

test('at war, a viewer whose army is not in range learns no caravan coordinates', () => {
  const {w, viewer, here, far, far2, adultIn} = world();
  viewer.soldiers = 300; viewer.army = {levy: 300};
  war(w, here, far);
  const merchant = adultIn(far);
  w.travel = {[merchant.id]: {destination: far2, departed: w.day, due: w.day + 3, commercial: true}};
  w.routes = {enemy: {id: merchant.id, status: 'traveling', from: far, to: far2, good: 'iron', quantity: 9, due: w.day + 2}};
  w.greatHouses = {convoys: {[merchant.id + '-c']: {sender: merchant.id, receiver: adultIn(far2).id, from: far, to: far2, units: {levy: 30}, due: w.day + 2}}};
  const live = liveActivity(w, viewer.id);
  assert.deepEqual(caravans(live), [], 'no enemy caravan, shipment or column, and so no x/y, reaches the viewer');
  assert.equal(visibleMap(w, viewer.id, geographyView(w, null)).activity.filter(a => a.kind === 'caravan').length, 0);
  assert.throws(() => inspectConvoy(w, viewer.id, 'trade-' + hashString('enemy').toString(36)), /Not visible/);
  assert.equal(caravanVisible(atlasSight(w, viewer.id), false, far), false);
});

// NPC (and player) interception is local: world-depth.js only lets an army in the caravan's current route region
// intercept, and nothing else chooses a caravan as a target.
function small(armyRegion) {
  return {day: 10, treaties: {'a1:b1': 'war'},
    regions: {a1: {id: 'a1', realm: 'Ashford', neighbors: ['b1']}, b1: {id: 'b1', realm: 'Westmark', neighbors: ['a1', 'c1']}, c1: {id: 'c1', realm: 'Westmark', neighbors: ['b1']}},
    actors: {sender: {id: 'sender', alive: true, realm: 'Ashford', regionId: 'a1'}, receiver: {id: 'receiver', alive: true, realm: 'Ashford', regionId: 'a1'},
      army: {id: 'army', alive: true, realm: 'Westmark', regionId: armyRegion, soldiers: 500}},
    greatHouses: {convoys: {cv: {sender: 'sender', receiver: 'receiver', from: 'a1', to: 'b1', due: 9, units: {infantry: 40}}}}};
}
const losses = armyRegion => { let lost = 0; for (let i = 0; i < 40; i++) { const w = small(armyRegion); depthTick(w, 'fog-' + i); w.day = 11; depthTick(w, 'fog-' + i); lost += w.greatHouses.convoys.cv.intercepted ?? 0; } return lost; };

test('at war, an army outside the caravan\u2019s route region cannot target it', () => {
  assert.equal(losses('c1'), 0, 'a warring army one region away never reaches the caravan');
  assert.ok(losses('b1') > 0, 'the same army on the caravan\u2019s road may intercept (bb041cd canon)');
});
