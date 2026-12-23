// Retire for the night: real beds at disclosed prices, rest that needs one, protection that does not, and an honest return.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, tick as worldTick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {issue} from '../engine.js';
import {catalog} from '../catalog.js';
import {explorationMap, personalTravel, venueAction, explorationTick} from '../exploration.js';
import {armyAction} from '../army-movement.js';
import {lodgingAction, lodgingOptions, lodgingTick, lodgingView, noteReturn, briefing, LODGING} from '../lodging.js';
import {hostileDeath, recordPresence, shieldOf} from '../absence.js';
import {travelScene} from '../travel-scene.js';
const SECRET = 'x'.repeat(32), NOW = 1_900_000_000_000;
function setup(type = 'city') {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w); const places = Object.values(w.geography.places);
  const people = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !Object.values(w.regions).some(r => r.owner === x.id) && !places.some(p => [p.owner, p.commander, p.governor].includes(x.id)));
  const [a, b, c] = people, id = a.id; Object.assign(a, {kind: 'player', accountId: 'acct', soldiers: 0, army: {}, food: 100, gold: 100, health: 40, professions: {}}); (w.accounts ??= {}).acct = {id: 'acct', actorId: id};
  explorationMap(w, id); const here = places.filter(p => p.region === 'region-5' && p.type === type && !p.owner && !p.governor && !p.commander).sort((p, q) => p.id < q.id ? -1 : 1)[0]; w.exploration.locations[id] = here.id;
  w.battleCommand = {plans: {}, offers: {}, officers: {}}; w.fealty ??= {};
  return {w, a, id, b, c, here};
}
const act = (w, id, b) => lodgingAction(w, id, b), night = w => { w.day++; explorationTick(w, SECRET); lodgingTick(w, SECRET); }, option = (w, id, kind) => lodgingOptions(w, id).find(o => o.kind === kind);
const gold = w => Object.values(w.actors).reduce((s, x) => s + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((s, r) => s + (r.treasury ?? 0), 0);

test('an inn: the price is shown, paid night by night, for no more nights than chosen, and rest is real', () => {
  const {w, a, id} = setup(); const total = gold(w), o = option(w, id, 'inn'); assert.equal(o.price, 5); act(w, id, {action: 'retire', lodging: 'inn', nights: 2}); assert.equal(a.gold, 100, 'nothing in advance');
  assert.throws(() => act(w, id, {action: 'retire', lodging: 'inn'}), /already/); assert.throws(() => venueAction(w, id, 'lodging'), /already retired|unavailable|Venue|no tavern/);
  const h = a.health; night(w); assert.equal(a.gold, 95); assert.equal(a.health, h + LODGING.inn.health); night(w); night(w); night(w); assert.equal(a.gold, 90); assert.equal(a.health, h + 10); assert.equal(w.lodging.stays[id], undefined); assert.equal(gold(w), total);
});

test('who may stay: owned castle, invited or paid guest, monastery, church, members’ house, camp', () => {
  { const {w, id, here, a} = setup('fortress'); assert.equal(lodgingOptions(w, id).length, 0, 'an empty castle has no host'); here.owner = id; assert.equal(option(w, id, 'home').price, 0); act(w, id, {action: 'retire', lodging: 'home'}); night(w); assert.equal(a.gold, 100); }
  { const {w, a, id, b, here} = setup('fortress'); here.owner = b.id; b.relationships = {[id]: {trust: 20}}; b.trust = {}; assert.throws(() => act(w, id, {action: 'retire', lodging: 'castle'}), /Ask/); assert.match(act(w, id, {action: 'ask'}).message, /not know you/); assert.throws(() => act(w, id, {action: 'ask'}), /already answered/);
    w.day++; b.relationships[id].trust = 50; assert.match(act(w, id, {action: 'ask'}).message, /10 gold/); const had = b.gold; act(w, id, {action: 'retire', lodging: 'castle'}); night(w); assert.equal(b.gold, had + 10); assert.equal(a.gold, 90);
    w.day += 9; lodgingTick(w, SECRET); assert.ok(option(w, id, 'castle').why, 'the invitation ran out'); b.relationships[id].trust = 80; assert.match(act(w, id, {action: 'ask'}).message, /welcomes/); assert.equal(option(w, id, 'castle').price, 0); }
  { const {w, id, b, here} = setup('fortress'); here.owner = b.id; b.accountId = 'other'; assert.throws(() => act(w, id, {action: 'ask'}), /do not need|No lord/); w.exploration.locations[b.id] = here.id; act(w, b.id, {action: 'invite', guest: id, price: 3}); assert.equal(option(w, id, 'castle').price, 3); assert.equal(option(w, id, 'castle').why, null); assert.throws(() => act(w, id, {action: 'invite', guest: b.id}), /hold/); }
  { const {w, a, id} = setup('religious'); assert.equal(option(w, id, 'monastery').price, 3); a.gold = 0; assert.equal(option(w, id, 'monastery').price, 0, 'nobody is turned away'); a.gold = 50; a.professions = {clergy: {active: true, xp: 0, level: 0}}; assert.equal(option(w, id, 'monastery').price, 0); act(w, id, {action: 'retire', lodging: 'monastery', nights: 2}); night(w); night(w); assert.equal(a.professions.clergy.xp, 1, 'practice at most once in three days'); }
  { const {w, id} = setup(); assert.equal(option(w, id, 'church').price, 0); assert.equal(option(w, id, 'house'), undefined); w.institutions = {records: {t: {id: 't', name: 'Night Watchers', type: 'coven', region: 'region-5', members: {[id]: {}}, history: [], apprentices: {}}}}; assert.match(option(w, id, 'house').label, /tower/); w.institutions.records.t.members = {}; assert.equal(option(w, id, 'house'), undefined); }
  { const {w, a, id} = setup('village'); a.soldiers = 3; a.army = {levy: 3}; armyAction(w, id, {action: 'encamp'}); act(w, id, {action: 'retire', lodging: 'camp'}); const f = a.food; night(w); assert.equal(a.food, f - 1); }
});

test('a night that cannot be paid or a bed left behind takes nothing', () => {
  const {w, a, id} = setup(); act(w, id, {action: 'retire', lodging: 'inn', nights: 5}); a.gold = 3; night(w); assert.equal(a.gold, 3); assert.equal(w.lodging.stays[id], undefined);
  a.gold = 100; act(w, id, {action: 'retire', lodging: 'inn', nights: 5}); w.exploration.locations[id] = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'religious').id; night(w); assert.equal(a.gold, 100); assert.equal(w.lodging.stays[id], undefined);
  for (const bad of [{lodging: 'castle'}, {lodging: '__proto__'}, {lodging: 'inn', nights: 0}, {lodging: 'inn', nights: 99}, {lodging: 'inn', free: ['nobody']}]) assert.throws(() => act(w, id, {action: 'retire', ...bad}));
});

test('Right of Absence is the same outdoors, on the road and in a bed', () => {
  for (const where of ['outdoors', 'road', 'inn']) {
    const {w, a, id, b} = setup(); recordPresence(w, 'acct', NOW); const later = {now: NOW + 864e5}; a.health = 90;
    if (where === 'inn') act(w, id, {action: 'retire', lodging: 'inn'}); if (where === 'road') { const to = explorationMap(w, id).neighborPlaces[0].id; personalTravel(w, id, to); assert.ok(w.exploration.journeys[id]); }
    const shield = shieldOf(w, id, later); assert.ok(shield, where); hostileDeath(w, id, {cause: 'assassination', by: b.id}, later); assert.equal(a.alive, true, where); assert.equal(a.gold, 100, 'nothing taken');
  }
});

test('companions share the lodging, and one given leave takes work by their own choice while the lord rests', () => {
  const {w, a, id, b, c, here} = setup(); for (const x of [b, c]) { Object.assign(x, {soldiers: 0, gold: 200, food: 200, health: 80, rank: 3, ambition: 'knowledge', realm: w.regions['region-5'].realm}); w.battleCommand.officers[x.id] = {officer: x.id, lord: id, status: 'active', day: 0, accompany: true}; w.fealty[x.id] = {lord: id, loyalty: 95, grievances: 0}; w.exploration.locations[x.id] = here.id; }
  a.realm = w.regions['region-5'].realm; const T = catalog.find(t => t.category === 'exploration' && !t.authority && !t.institution && !t.professionRequired && !t.faithRequired), issuer = w.regions['region-5'].owner; w.actors[issuer].gold += 5000; Object.assign(issue(w, {id: 'm', templateId: T.id, regionId: 'region-5', issuerId: issuer, expiresIn: 30}), {difficulty: 0});
  act(w, id, {action: 'retire', lodging: 'inn', nights: 3, free: [b.id]}); assert.deepEqual(travelScene(w, id, {now: NOW}).lodging.companions.sort(), [b.id, c.id].sort());
  night(w); assert.equal(a.gold, 85, 'three beds'); assert.equal(c.health, 85); assert.equal(w.missions.m.assignment.actorId, b.id); assert.equal(w.retinue.away[b.id].mission, 'm'); assert.equal(w.retinue.away[c.id], undefined, 'nobody goes without leave'); night(w); assert.equal(a.gold, 75, 'two beds');
});

test('the return briefing tells what the records show, after a night or an unexpected absence, until it is put away', () => {
  const {w, a, id} = setup(); noteReturn(w, id, false); assert.equal(briefing(w, id), null); act(w, id, {action: 'retire', lodging: 'inn', nights: 2}); night(w); night(w); noteReturn(w, id, true);
  let v = lodgingView(w, id).briefing; assert.equal(v.toDay - v.fromDay, 2); assert.equal(v.change.gold, -10); assert.equal(v.lines.filter(l => /You slept/.test(l.text)).length, 2); assert.ok(v.lines.some(l => /stay ended/.test(l.text)));
  w.day++; noteReturn(w, id, true); assert.equal(briefing(w, id).fromDay, v.fromDay, 'unread days are kept'); act(w, id, {action: 'read'}); assert.equal(briefing(w, id), null); noteReturn(w, id, false); assert.equal(briefing(w, id), null);
  w.day += 3; noteReturn(w, id, true); assert.deepEqual(briefing(w, id).lines, []); assert.equal(briefing(w, id).change.gold, 0, 'nothing invented');
});

test('the whole daily simulation keeps a resting player and survives a reload', () => {
  let {w, id} = setup(); act(w, id, {action: 'retire', lodging: 'church', nights: 3}); for (let i = 0; i < 3; i++) { worldTick(w, SECRET); w = JSON.parse(JSON.stringify(w)); } assert.equal(w.lodging.log.filter(e => e.actor === id && e.event === 'slept').length, 3); assert.equal(w.lodging.stays[id], undefined);
});
