// Living castles: real people in real posts, accountable to the lord of the land, who never come to own what they keep.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {explorationMap, explorationTick} from '../exploration.js';
import {castleTick, castleAction, castleView, authorityOf, postOf, ROLES} from '../castles.js';
import {lodgingAction, lodgingOptions, lodgingTick} from '../lodging.js';
import {travelScene} from '../travel-scene.js';
import {residenceOf, presentAt, settlementView} from '../settlement-view.js';
import {dutyBlock} from '../travel-party.js';
import {financialSnapshot} from '../alpha-integrity.js';
const SECRET = 'x'.repeat(32), gold = w => financialSnapshot(w).trackedTotal;
function setup(npcs = 600) {
  const w = initializeStrategy(seedWorld(npcs)); w.fealty ??= {}; const id = 'npc-1-0', a = w.actors[id];
  explorationMap(w, id); w.day++; castleTick(w);
  const [place, c] = Object.entries(w.castles).filter(([p]) => p.startsWith('region-1') && !ROLES.some(r => w.castles[p].posts[r].id === id))[0];
  Object.assign(a, {kind: 'player', accountId: 'acct', soldiers: 0, gold: 100, food: 100, health: 40}); (w.accounts ??= {}).acct = {id: 'acct', actorId: id}; w.exploration.locations[id] = place;
  return {w, a, id, place, c, region: w.regions['region-1']};
}
const day = (w, n = 1) => { for (let i = 0; i < n; i++) { w.day++; explorationTick(w, SECRET); castleTick(w); lodgingTick(w, SECRET); } };

test('castles are staffed by existing people, once each, and only as many as the kingdom can spare', () => {
  const before = Object.keys(seedWorld(600).actors).length, {w} = setup(), ids = Object.values(w.castles).flatMap(c => Object.values(c.posts).map(p => p.id));
  assert.equal(Object.keys(w.actors).length, before, 'nobody is created'); assert.equal(new Set(ids).size, ids.length); assert.ok(Object.keys(w.castles).length >= 18);
  for (const r of Object.keys(w.regions)) { const n = ids.filter(x => w.actors[x].regionId === r).length; assert.ok(n > 0 && n <= 25, r + ' ' + n); }
  for (const [p, c] of Object.entries(w.castles)) for (const q of Object.values(c.posts)) { assert.equal(residenceOf(w, w.actors[q.id]), p); assert.ok(presentAt(w, q.id, p)); assert.match(dutyBlock(w, q.id), /household of/); }
  const d = w.castles['region-5-p0-c0-f0-fort']; assert.ok(d, 'Castle Delmont has a household'); assert.equal(d.posts.captain, undefined, 'its commander already leads the guard');
  const big = initializeStrategy(seedWorld(10000)); big.day++; castleTick(big); assert.ok(Object.keys(big.castles).length >= 240, 'with ten thousand people most castles are kept');
});

test('a steward keeps the castle for its lord and never becomes its owner', () => {
  const {w, id, place, c, region} = setup(), p = w.geography.places[place], owners = JSON.stringify(Object.values(w.geography.places).map(q => [q.owner, q.governor, q.commander]));
  day(w, 60); assert.equal(JSON.stringify(Object.values(w.geography.places).map(q => [q.owner, q.governor, q.commander])), owners); assert.equal(region.owner, 'crown-1'); assert.equal(authorityOf(w, place), 'crown-1');
  const v = castleView(w, id, place); assert.equal(v.accountableTo.id, 'crown-1'); assert.equal(v.household[0].title, 'Castellan'); assert.equal(v.canManage, false); assert.equal(v.household[0].loyalty, undefined);
  assert.throws(() => castleAction(w, id, {action: 'dismiss', place, role: 'steward'}), /Only the lord/); region.owner = id; assert.equal(authorityOf(w, place), id, 'the household follows the land'); assert.equal(castleView(w, id, place).canManage, true); assert.ok(c.posts.steward); assert.equal(p.owner, null);
});

test('a visitor is lodged by the castellan, pays the crown and not the castellan, and eats from the stores', () => {
  const {w, a, id, place, c, region} = setup(), total = gold(w), keeper = c.posts.steward.id, had = w.actors[keeper].gold;
  c.stores = 10; assert.match(lodgingOptions(w, id).find(o => o.kind === 'castle').label, /kept by/); assert.throws(() => lodgingAction(w, id, {action: 'retire', lodging: 'castle'}), /Ask/);
  assert.match(lodgingAction(w, id, {action: 'ask'}).message, /10 gold/); lodgingAction(w, id, {action: 'retire', lodging: 'castle', nights: 2}); const t = region.treasury; day(w, 2);
  assert.equal(a.gold, 80); assert.equal(region.treasury, t + 20); assert.equal(w.actors[keeper].gold, had); assert.equal(c.stores, 8); assert.ok(a.health >= 56); assert.equal(gold(w), total);
  c.stores = 0; assert.match(lodgingOptions(w, id).find(o => o.kind === 'castle').why, /no provisions/); c.stores = 5; w.sieges = {'region-1': {id: 'crown-0', progress: 0}}; assert.match(lodgingOptions(w, id).find(o => o.kind === 'castle').why, /siege/);
});

test('conversation tells the truth of the day, only face to face', () => {
  const {w, id, place, c, region} = setup(); const r = castleAction(w, id, {action: 'speak', place, role: 'steward'}); assert.ok(r.lines.some(l => l.includes(c.stores + ' measures')) && r.lines.some(l => /not mine/.test(l)));
  region.unrest = 80; assert.match(castleAction(w, id, {action: 'speak', place, role: 'captain'}).lines[0], /revolt/); w.exploration.locations[id] = 'region-1-p0-c0-f0-city'; assert.throws(() => castleAction(w, id, {action: 'speak', place, role: 'steward'}), /Go to/); assert.throws(() => castleAction(w, id, {action: 'speak', place, role: '__proto__'}));
});

test('appointment, promotion, dismissal, death and succession', () => {
  const {w, id, place, c, region} = setup(); region.owner = id; const first = c.posts.steward.id, servant = c.posts.servant.id;
  castleAction(w, id, {action: 'dismiss', place, role: 'steward'}); assert.equal(postOf(w, first), null); assert.match(castleAction(w, id, {action: 'appoint', place, role: 'steward', person: servant}).message, /promoted/); assert.equal(c.posts.servant, undefined); assert.equal(c.posts.steward.id, servant);
  const next = castleView(w, id, place).vacant.find(v => v.role === 'servant').candidates.find(x => !x.promotion).id; castleAction(w, id, {action: 'appoint', place, role: 'servant', person: next}); const q = c.posts.servant;
  if (q.arrives > w.day) { assert.notEqual(residenceOf(w, w.actors[next]), place, 'they travel first'); day(w, q.arrives - w.day); } assert.equal(residenceOf(w, w.actors[next]), place);
  w.actors[servant].alive = false; day(w); assert.equal(c.posts.steward, undefined); day(w, 5); assert.equal(c.posts.steward, undefined, 'a player ruler is given time to choose'); day(w, 10); assert.ok(c.posts.steward, 'then custom fills it'); assert.notEqual(c.posts.steward.id, servant);
  const s = w.actors[(c.posts.captain ?? c.posts.stablemaster ?? c.posts.servant).id]; s.relationships = {[id]: {trust: 5}}; s.trust = {}; castleAction(w, id, {action: 'dismiss', place, role: 'steward'}); assert.equal(castleAction(w, id, {action: 'appoint', place, role: 'steward', person: s.id}).declined, true); assert.throws(() => castleAction(w, id, {action: 'appoint', place, role: 'steward', person: 'delmont'}), /not free/);
});

test('wages come from the kingdom, unpaid servants leave, and the household survives a reload', () => {
  const {w, place, region} = setup(), total = gold(w); day(w, 14); assert.equal(gold(w), total); assert.ok(w.castles[place].posts.steward.loyalty > 50);
  const copy = JSON.parse(JSON.stringify(w)); assert.deepEqual(castleView(copy, 'npc-1-0', place), castleView(w, 'npc-1-0', place)); region.treasury = 0; const was = w.castles[place].posts.steward.id; day(w, 84); assert.ok(w.castles[place].history.some(h => h.event === 'left unpaid' && h.person === was));
});

test('the town view shows the household at work', () => {
  const {w, id, place, c} = setup(), v = settlementView(w, id, place, {hour: 10}), s = v.people.find(p => p.id === c.posts.steward.id), g = v.people.find(p => p.id === c.posts.captain.id);
  assert.match(s.duty.role, /^Castellan of/); assert.equal(s.schedule.at, 'keep'); assert.equal(g.schedule.at, 'barracks'); assert.equal(v.place.owner, null);
});
test('the scene interface describes the castle a visitor stands in, without wages or loyalty', () => {
  const {w, id, place, c} = setup(), h = travelScene(w, id, {now: 1_900_000_000_000}).here; assert.equal(h.place, place); assert.equal(h.type, 'fortress'); assert.ok(h.population > 0); assert.equal(h.accountableTo.id, authorityOf(w, place));
  assert.equal(h.household.find(p => p.role === 'steward').id, c.posts.steward.id); assert.ok(h.household.every(p => p.name && p.figure && !('wage' in p) && !('loyalty' in p)));
});
