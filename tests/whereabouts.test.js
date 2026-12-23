import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {whereabouts, standsIn} from '../settlement-view.js';
import {settlementActions} from '../atlas-client.js';
import {preview3dRoute} from '../preview-3d-gate.js';

const CASTLE = 'region-5-p0-c0-f0-fort', castle = {id: CASTLE, name: 'Castle Delmont', type: 'fortress', region: 'region-5'};
const world = () => {
  const w = seedWorld(600); const a = w.actors.mccray; a.regionId = 'region-5';
  w.exploration ??= {}; w.exploration.locations ??= {}; w.exploration.journeys ??= {}; w.travel ??= {};
  w.exploration.locations.mccray = CASTLE; delete w.exploration.journeys.mccray; delete w.travel.mccray; return w;
};
const labels = (w, place = castle) => settlementActions(place, {actor: {id: 'mccray', regionId: w.actors.mccray.regionId}, region: {id: w.actors.mccray.regionId, neighbors: w.regions[w.actors.mccray.regionId].neighbors}, regions: w.regions, whereabouts: whereabouts(w, 'mccray')}).map(a => a.note ?? a.label);

test('standing in the castle: it can be explored, and travelling to it is not offered', () => {
  const w = world(), l = labels(w);
  assert.deepEqual(whereabouts(w, 'mccray').place, {id: CASTLE, name: w.geography.places[CASTLE].name, type: 'fortress'});
  assert.equal(l[0], 'Explore Castle'); assert.ok(!l.some(x => /Travel here|not here/.test(x))); assert.ok(standsIn(w, 'mccray', [CASTLE]));
});
test('a town says Enter settlement, not Explore Castle', () => {
  const w = world(), town = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'city'); w.exploration.locations.mccray = town.id;
  assert.equal(labels(w, town)[0], 'Enter settlement');
});
test('elsewhere: says where you are and offers no way in', () => {
  const w = world(), town = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'city'); w.exploration.locations.mccray = town.id;
  const l = labels(w); assert.ok(l[0].startsWith('You are not here. You are in ' + town.name)); assert.ok(!l.includes('Explore Castle')); assert.ok(!standsIn(w, 'mccray', [CASTLE]));
});
test('on the road, on the march or captive: nobody is in the castle, even if it was the last place recorded', () => {
  let w = world(); w.exploration.journeys.mccray = {destination: CASTLE, due: w.day + 2, departed: w.day};
  assert.equal(whereabouts(w, 'mccray').state, 'road'); assert.match(labels(w)[0], /^You are on the road to .*2 days to go.*once you arrive/); assert.ok(!standsIn(w, 'mccray', [CASTLE]));
  w = world(); w.travel.mccray = {destination: 'region-4'}; assert.equal(whereabouts(w, 'mccray').state, 'march'); assert.ok(!standsIn(w, 'mccray', [CASTLE])); assert.ok(!labels(w).includes('Explore Castle'));
  w = world(); w.warLedger ??= {}; w.warLedger.captives = {...w.warLedger.captives, mccray: {by: 'x'}}; assert.equal(whereabouts(w, 'mccray').state, 'captive'); assert.ok(!standsIn(w, 'mccray', [CASTLE]));
});
test('the scene is refused to an allowed player who is not there', () => {
  const env = {IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'mccray'}, ask = there => { let out; const res = {writeHead: s => { out ??= {status: s}; }, setHeader() {}, end() {}}; preview3dRoute({method: 'GET', url: '/preview/delmont-3d/config', headers: {}}, res, {env, accountId: 'a', actorId: 'mccray', standing: () => there, json: (r, status, body) => { out = {status, body}; }}); return out; };
  assert.equal(ask(false).status, 409); assert.equal(ask(true).status, 200);
});
