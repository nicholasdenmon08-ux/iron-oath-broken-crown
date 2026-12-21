// Live acceptance feedback (2026-12-20): monasteries have no tavern but a guest house, the nearest tavern is
// signposted, anyone present can be approached and talked to anywhere in the settlement, and refusals explain.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {explorationMap, venueAction, personalTravel} from '../exploration.js';
import {settlementView, presentAt} from '../settlement-view.js';
import {tavernConversation} from '../social-memory.js';

function at(type) {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  const place = Object.values(w.geography.places).find(p => p.type === type && Object.values(w.actors).some(a => a.alive && a.age >= 25 && a.kind === 'npc' && a.regionId === p.region));
  const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.kind === 'npc' && a.regionId === place.region);
  me.kind = 'player'; me.gold = 100; me.food = 50; explorationMap(w, me.id); w.exploration.locations[me.id] = place.id;
  return {w, me, place};
}

test('a monastery has no tavern: its guest house feeds and lodges, and the nearest tavern is signposted', () => {
  const {w, me, place} = at('religious'), v = settlementView(w, me.id, place.id);
  assert.equal(v.viewer.present, true);
  assert.equal(v.establishments.some(e => e.type === 'tavern'), false);
  assert.equal(v.hospitality.tavern, null); assert.ok(v.hospitality.guestHouse);
  assert.ok(v.hospitality.nearestTavern?.days >= 1 && v.hospitality.nearestTavern.townId, 'directions to the nearest tavern');
  const gold = me.gold; venueAction(w, me.id, 'meal'); assert.equal(me.gold, gold - 2, 'an offering at the guest house');
  venueAction(w, me.id, 'lodging'); venueAction(w, me.id, 'research');
  assert.throws(() => venueAction(w, me.id, 'lodging'), /room/);
});

test('a city signposts its own tavern', () => {
  const {w, me, place} = at('city');
  assert.equal(settlementView(w, me.id, place.id).hospitality.tavern.id, place.id + '-tavern');
});

test('anyone present can be approached in the street; refusals say why; minors are never conversation partners', () => {
  const {w, me, place} = at('city'), v = settlementView(w, me.id, place.id);
  const other = v.people.find(p => p.present && p.kind === 'npc');
  assert.ok(other, 'someone is about'); assert.equal(presentAt(w, other.id, place.id), true);
  assert.ok('house' in other, 'household is reported (null when no house is known)');
  const r = tavernConversation(w, me.id, other.id);
  assert.ok(r.dialogue.length >= 1 && r.dialogue[0].startsWith(other.name + ':'));
  assert.throws(() => tavernConversation(w, me.id, other.id), /already caught up/);
  const wary = v.people.find(p => p.present && p.kind === 'npc' && p.id !== other.id);
  // owner canon A (2026-12-20): a fellow citizen talks at any trust; a foreigner needs trust (conversation-access.js)
  if (wary) { w.actors[wary.id].trust = {[me.id]: 5}; const realm = w.actors[me.id].realm; w.actors[me.id].realm = 'a foreign realm';
    assert.throws(() => tavernConversation(w, me.id, wary.id), /wary of you/); w.actors[me.id].realm = realm;
    assert.equal(tavernConversation(w, me.id, wary.id).access.tier, 'guarded', 'a low-trust fellow citizen still talks'); }
  const away = Object.values(w.actors).find(a => a.alive && a.age >= 18 && a.regionId !== me.regionId);
  assert.throws(() => tavernConversation(w, me.id, away.id), /not here/);
  const child = Object.values(w.actors).find(a => a.alive && a.age < 18);
  assert.throws(() => tavernConversation(w, me.id, child.id), /minors|not here|unavailable/);
});

test('conversations and walking about the settlement never advance world time', () => {
  const {w, me, place} = at('city'), day = w.day, clock = JSON.stringify(w.clock ?? null);
  const v = settlementView(w, me.id, place.id), others = v.people.filter(p => p.present && p.kind === 'npc').slice(0, 3);
  assert.ok(others.length, 'someone to talk to');
  let talked = 0;
  for (const o of others) { try { tavernConversation(w, me.id, o.id); talked++; } catch {} try { tavernConversation(w, me.id, o.id); } catch {} }
  assert.ok(talked >= 1, 'at least one conversation took place');
  const tavern = place.id + '-tavern';
  for (let i = 0; i < 4; i++) { try { personalTravel(w, me.id, tavern); } catch {} try { personalTravel(w, me.id, place.id); } catch {} }
  personalTravel(w, me.id, tavern); assert.equal(w.exploration.locations[me.id], tavern, 'the walk really happened');
  assert.equal(w.day, day, 'no day passed');
  assert.equal(JSON.stringify(w.clock ?? null), clock, 'the clock state is untouched');
  assert.equal(w.exploration?.journeys?.[me.id], undefined, 'local steps are not journeys');
});
