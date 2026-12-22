// Lane #51: atlas-first follow-through. Route/access status for the place card, public "here now" line, and one
// real destination selection -> travel -> arrival with the destination IDs agreeing afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, personalTravel, explorationTick} from '../exploration.js';
import {planRoute} from '../travel-network.js';
import {inspectPlace} from '../inspect-view.js';
import {settlementView} from '../settlement-view.js';
import {liveActivity} from '../atlas-live.js';
import {routeStatus, hereLine} from '../atlas-client.js';

const CASTLE = 'region-5-p0-c0-f0-fort';
function setup() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  const a = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5');
  a.kind = 'player'; a.soldiers = 0; a.army = {}; a.food = 200; a.gold = 200;
  explorationMap(w, a.id); w.exploration.locations[a.id] = CASTLE;
  return {w, a};
}
const city = (w, region) => Object.values(w.geography.places).find(p => p.region === region && p.type === 'city');

test('route status: destination, days, food and toll for a reachable place; plain refusal reason otherwise; "here" when present', () => {
  const {w, a} = setup(), near = city(w, 'region-5');
  const ok = routeStatus(inspectPlace(w, a.id, near.id));
  assert.equal(ok.tone, 'ok'); assert.equal(ok.destination, near.name); assert.match(ok.text, /\d+ days? · \d+ food/);
  const refused = routeStatus({place: {name: 'Far', type: 'city'}, travel: {reachable: false, reason: 'Journeys on foot stay within your own kingdom.'}});
  assert.equal(refused.tone, 'warn'); assert.equal(refused.refused, true); assert.equal(refused.text, 'Not on foot \u00b7 Journeys on foot stay within your own kingdom.');
  assert.equal(routeStatus(inspectPlace(w, a.id, 'region-5')), null, 'a kingdom has no on-foot route');
  w.exploration.locations[a.id] = near.id;
  assert.deepEqual(routeStatus(inspectPlace(w, a.id, near.id)), {tone: 'good', destination: near.name, text: 'You are here'});
});

test('hereLine: public people only, capped, remainder as a count; none when nobody is there', () => {
  assert.equal(hereLine(null), null); assert.equal(hereLine({people: []}), null);
  const ppl = ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({name, role: i ? undefined : 'Reeve'}));
  assert.equal(hereLine({people: [...ppl, {name: 'Me', own: true}]}), 'A (Reeve), B, C +2 more');
});

test('select -> travel -> real arrival: destination ids agree (viewer.present, place.id, atlas marker), no stale route', () => {
  const {w, a} = setup(), dest = Object.values(w.geography.places).find(p => p.region === 'region-0' && p.type === 'city' && planRoute(w, CASTLE, p.id).days >= 4);
  const sel = inspectPlace(w, a.id, dest.id), rs = routeStatus(sel);
  assert.equal(sel.travel.reachable, true); assert.equal(rs.destination, dest.name);
  const j = personalTravel(w, a.id, dest.id);
  assert.equal(j.destination, dest.id);
  const road = liveActivity(w, a.id);
  assert.ok(road.items.some(i => i.own), 'on the road: the own journey is drawn'); assert.equal(road.people.find(p => p.own), undefined, 'and the own pin is not a settlement marker');
  const mid = settlementView(w, a.id, dest.id); assert.equal(mid.viewer.present, false, 'not there while on the road');
  w.day = j.due; explorationTick(w, 's'.repeat(32)); // the real arrival path, not deleting the journey
  assert.equal(w.exploration.journeys[a.id], undefined); assert.equal(w.exploration.locations[a.id], dest.id);
  const v = settlementView(w, a.id, dest.id);
  assert.equal(v.viewer.present, true); assert.equal(v.place.id, dest.id);
  const arrived = liveActivity(w, a.id), me = arrived.people.find(p => p.own);
  assert.equal(arrived.items.some(i => i.own), false, 'after arrival no own journey line remains (no stale route)');
  assert.equal(me.place, dest.id, 'the atlas marker is at the destination, not the origin or a stale place');
  const after = inspectPlace(w, a.id, dest.id); assert.equal(after.here, true);
  assert.equal(routeStatus(after).text, 'You are here');
  const other = inspectPlace(w, a.id, CASTLE); assert.equal(routeStatus(other).destination, w.geography.places[CASTLE].name, 're-selection shows the new place, not the previous one');
});

test('layout: the status strip is the first thing in the place card, ahead of the picture and the long sections', () => {
  const src = readFileSync(new URL('../inspect-ui.js', import.meta.url), 'utf8');
  assert.match(src, /body\.unshift\(placeArt\(v\)\); body\.unshift\(statusStrip\(v, statusOf\)\)/);
  assert.match(src, /\.ioInspectArt\{[^}]*max-height:150px/); assert.match(src, /\.ioInspectArt\{aspect-ratio:auto;height:88px\}/);
  const atlas = readFileSync(new URL('../atlas-client.js', import.meta.url), 'utf8');
  assert.match(atlas, /visibilitychange', \(\) => \{ if \(!document\.hidden\) poll\(\); \}/);
  // One engine module instance: every importer must use the same game-engine cache key (rc-58: 57 bumped it to v=11).
  const keys = new Set(['tactical-ui.js', 'settlement-client.js'].flatMap(f => [...readFileSync(new URL('../' + f, import.meta.url), 'utf8').matchAll(/game-engine\.js\?v=(\d+)/g)].map(m => m[1])));
  assert.equal(keys.size, 1, `game-engine cache keys diverge: ${[...keys]}`);
  assert.ok(Number([...keys][0]) >= 11);
});
