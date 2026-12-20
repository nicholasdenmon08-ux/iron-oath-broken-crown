// Legendary equipment and heirlooms: verified history only from resolved events, legends kept apart, fame earned
// not bought, capture and recovery through real battles, and privacy for protected heirs and minors.
import test from 'node:test'; import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {declareWar} from '../strategy.js';
import {appendItemEvent, addLegend, itemChronicle, itemFame, notable} from '../tactical/heirlooms.js';
import {engage, tacticalAction} from '../tactical/encounter.js';
import {heirloomView, houseHeirlooms, armouryRoll} from '../tactical/heirloom-view.js';
import {appearanceOf} from '../appearance.js';
import {buyApparel} from '../apparel.js';
import {inspectArmy} from '../inspect-view.js';
const SECRET = 'test-secret-123456';
const blade = owner => ({id: 'blade-1', type: 'arming_sword', durability: 100, history: [{owner: 'smith', event: 'crafted', day: 1}, {owner, event: 'inherited', day: 2}]});

test('kills need explicit personal-combat proof; events are idempotent; legends never count as fact', () => {
  const item = blade('x');
  assert.throws(() => appendItemEvent(item, {id: 'k', itemId: item.id, event: 'personal-kill', day: 4, battleId: 'b', wielder: 'x', opponent: 'y', source: 'formation'}), /personal combat/);
  assert.throws(() => appendItemEvent(item, {id: 'k', itemId: 'other', event: 'battle', day: 4, battleId: 'b', wielder: 'x'}));
  const kill = {id: 'k', itemId: item.id, event: 'personal-kill', day: 4, battleId: 'b', wielder: 'x', opponent: 'y', source: 'personal-combat'};
  assert.ok(appendItemEvent(item, kill)); assert.equal(appendItemEvent(item, kill), false); assert.equal(appendItemEvent(item, {...kill, id: 'k2'}), false);
  assert.ok(addLegend(item, {id: 'l1', claim: 'It has slain a hundred men', source: 'social-memory', day: 5}));
  assert.throws(() => addLegend(item, {id: 'l2', claim: 'x', source: 'player-typed', day: 5}));
  const c = itemChronicle(item);
  assert.equal(c.confirmedPersonalKills, 1); assert.equal(c.legends.length, 1); assert.ok(!c.history.some(e => /hundred/.test(JSON.stringify(e))));
  assert.equal(c.creator, 'smith'); assert.deepEqual(c.owners, ['smith', 'x']);
});

test('fame is earned from recorded history: a bought item is ordinary however costly', () => {
  const w = seedWorld(), a = w.actors['npc-0-0']; a.age = 30; a.gold = 1000; a.regionId = 'region-0';
  const {id} = buyApparel(w, a.id, 'destrier');
  assert.equal(itemFame(a.items[id]).tier, 'ordinary'); assert.equal(notable(a.items[id]), false);
  assert.equal(itemFame(blade('x')).tier, 'heirloom');
  const storied = blade('x'); for (let i = 0; i < 3; i++) appendItemEvent(storied, {id: 'b' + i, itemId: storied.id, event: 'battle', battleId: 'b' + i, wielder: 'x', day: i});
  assert.equal(itemFame(storied).tier, 'storied');
});

function armies() {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
  b.regionId = a.regionId; a.age = 30; b.age = 34; a.gold = 2000; b.gold = 2000;
  recruit(w, a.id, 'sword', 20); recruit(w, b.id, 'spear', 20);
  a.items = {'blade-1': blade(a.id)}; a.equipment = {main: 'blade-1'};
  declareWar(w, 'region-0', 'region-1');
  return {w, a, b};
}
test('a weapon taken from a captive is captured, and recovered when its old owner takes it back in a later battle', () => {
  const {w, a, b} = armies();
  engage(w, a.id, b.id, SECRET); tacticalAction(w, a.id, {action: 'deploy', placements: []}, SECRET); tacticalAction(w, a.id, {action: 'surrender'}, SECRET);
  assert.equal(b.items['blade-1'].history.at(-1).event, 'captured');
  delete w.warLedger.captives[a.id]; w.battleCommand.truces = {}; a.gold = 2000; recruit(w, a.id, 'sword', 20); w.warLedger.prisoners = {};
  b.equipment = {main: 'blade-1'};
  engage(w, b.id, a.id, SECRET); tacticalAction(w, b.id, {action: 'deploy', placements: []}, SECRET); tacticalAction(w, b.id, {action: 'surrender'}, SECRET);
  const item = a.items['blade-1']; assert.ok(item); assert.equal(item.history.at(-1).event, 'recovered');
  const c = itemChronicle(item); assert.equal(c.captures, 1); assert.equal(c.recoveries, 1); assert.equal(c.battles.length, 2);
});

test('heirloom views: own items, visible wearers only, protected heirs and minors never named', () => {
  const {w, a} = armies();
  const kid = w.actors['npc-0-5']; kid.age = 12; kid.parentIds = [a.id];
  a.items['blade-1'].history.push({owner: kid.id, event: 'gifted', day: 3}, {owner: a.id, event: 'gifted', day: 4});
  const stranger = w.actors['npc-0-6']; stranger.age = 40;
  const mine = heirloomView(w, a.id, a.id, 'blade-1');
  assert.ok(mine.owners.includes(kid.name), 'a parent sees their own child');
  const theirs = heirloomView(w, stranger.id, a.id, 'blade-1');
  assert.ok(!theirs.owners.includes(kid.name)); assert.ok(theirs.owners.includes('a young member of the house'));
  w.protectedHeirs = {p: {heir: kid.id, parent: a.id, status: 'protected'}};
  assert.ok(heirloomView(w, stranger.id, a.id, 'blade-1').owners.includes('a protected heir'));
  assert.throws(() => heirloomView(w, w.actors['npc-3-0'].id, a.id, 'blade-1'), /Not visible/);
  a.equipment = {}; assert.throws(() => heirloomView(w, stranger.id, a.id, 'blade-1'), /Not visible/, 'unworn items stay private');
  assert.equal(houseHeirlooms(w, a.id)[0].id, 'blade-1');
  kid.items = {'kid-1': {...blade(kid.id), id: 'kid-1'}}; for (let i = 0; i < 6; i++) appendItemEvent(kid.items['kid-1'], {id: 'kb' + i, itemId: 'kid-1', event: 'battle', battleId: 'kb' + i, wielder: a.id, day: i});
  assert.ok(!armouryRoll(w, stranger.id).some(r => r.id === 'kid-1'), 'minors are not on the armoury roll');
});

test('storied items are visibly marked in appearance and the army inspection, with no change to buying', () => {
  const {w, a} = armies();
  assert.equal(appearanceOf(w, a.id).worn.main.storied, true);
  const gear = inspectArmy(w, a.id, a.id).commanderGear; assert.match(gear.find(g => g.slot === 'main').name, /^\u2726 .*heirloom/);
});

test('the Grand Library receives documented battle and capture records and keeps legends disputed, through its deposit API', async () => {
  const {recordsAbout, migrateKnowledge} = await import('../knowledge.js'); const {institutionTick} = await import('../institutions.js');
  const {w, a, b} = armies(); institutionTick(w); migrateKnowledge(w);
  const rec = engage(w, a.id, b.id, SECRET); tacticalAction(w, a.id, {action: 'deploy', placements: []}, SECRET); tacticalAction(w, a.id, {action: 'surrender'}, SECRET);
  assert.ok(rec.archive.length >= 2, JSON.stringify(rec.archive));
  const battle = recordsAbout(w, b.id, 'battle', rec.id); assert.equal(battle.documented.length, 1); assert.equal(battle.disputed.length, 0);
  assert.equal(recordsAbout(w, b.id, 'item', 'blade-1').documented.length, 1);
  const legends = rec.archive.filter(x => x.key.startsWith('legend:'));
  for (const l of legends) assert.equal(l.reliability, 'disputed');
});
