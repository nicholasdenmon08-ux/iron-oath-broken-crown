// Tactical round 2 in the live world: storming a besieged town on the tactical wall, NPC battles fought headless
// through the same engine, NPC military life, standing orders, service records and documented item records.
import test from 'node:test'; import assert from 'node:assert/strict';
import {seedWorld, recruit, tick} from '../world.js';
import {declareWar} from '../strategy.js';
import {startSiege} from '../layers.js';
import {engage, tacticalAction, tacticalOverview, storm, stormBlock, fieldBattleHeadless, stormHeadless, settle, autoResolve} from '../tactical/encounter.js';
import {aiDeployment, aiOrders, report} from '../tactical/engine.js';
import {npcWarTick, npcWarState, autonomousLord} from '../tactical/npc-war.js';
import {combatRecord, itemEpithet, appendItemEvent} from '../tactical/heirlooms.js';
import {readFileSync} from 'node:fs';
const SECRET = 'test-secret-123456';
const soldiersOf = w => Object.values(w.actors).reduce((n, x) => n + (x.soldiers ?? 0), 0) + Object.values(w.warLedger?.garrisons ?? {}).reduce((n, g) => n + Object.values(g.units).reduce((s, v) => s + v, 0), 0);
const goldOf = w => Object.values(w.actors).reduce((n, x) => n + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((n, r) => n + (r.treasury ?? 0), 0);
const prisonersOf = w => Object.values(w.warLedger?.prisoners ?? {}).reduce((n, p) => n + Object.values(p.units).reduce((s, v) => s + v, 0), 0);
function armies() {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
  a.age = 30; b.age = 34; a.gold = 3000; b.gold = 3000; a.food = 100; b.food = 100;
  recruit(w, a.id, 'sword', 40); recruit(w, a.id, 'archer', 20); recruit(w, a.id, 'engineer', 12); recruit(w, a.id, 'spear', 30);
  recruit(w, b.id, 'spear', 30); recruit(w, b.id, 'archer', 15); recruit(w, b.id, 'levy', 20);
  b.regionId = a.regionId; declareWar(w, 'region-0', 'region-1');
  return {w, a, b};
}
// A siege of the enemy kingdom: the attacker stands in region-1 with a hostile garrison on its walls.
function besieged(garrison = {spear: 25, archer: 15, levy: 10}) {
  const {w, a, b} = armies(); a.regionId = 'region-1'; b.regionId = 'region-1'; b.soldiers = 0; b.army = {};
  const post = Object.values(w.geography.places).find(p => p.region === 'region-1' && p.type === 'fortress');
  (w.warLedger ??= {}).garrisons ??= {}; w.warLedger.garrisons[post.id] = {owner: b.id, units: {...garrison}}; w.warLedger.captives ??= {};
  w.regions['region-1'].fortification = 50; startSiege(w, a.id, 'region-1', 'standard'); w.sieges['region-1'].progress = 20;
  return {w, a, b, post};
}

test('storm: only the besieger, with a garrison on the walls; garrison and attackers are held in escrow and conserved', () => {
  const {w, a, b, post} = besieged();
  assert.match(stormBlock(w, b.id), /not besieging/);
  const men = soldiersOf(w), gold = goldOf(w), day = w.day;
  const rec = storm(w, a.id, SECRET);
  assert.equal(rec.kind, 'siege'); assert.equal(rec.state.terrainKind, 'siege'); assert.equal(a.soldiers, 0); assert.equal(Object.values(w.warLedger.garrisons[post.id].units).reduce((n, v) => n + v, 0), 0);
  assert.ok(rec.state.siege.gate.hp < 100, 'the siege has battered the gate'); assert.ok(rec.state.siege.ladders, 'engineers bring ladders');
  assert.match(stormBlock(w, a.id), /Already in the field/);
  const view = tacticalOverview(w, a.id).battle; assert.ok(view.siege.attacker); assert.ok(!JSON.stringify(view).includes(rec.state.seed));
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  let n = 0; while (!rec.settled && n++ < 40) tacticalAction(w, a.id, {action: 'orders', orders: aiOrders(rec.state, 0), turn: rec.state.turn}, SECRET);
  assert.ok(rec.settled); assert.equal(w.day, day); assert.equal(goldOf(w), gold);
  const r = rec.result, fallen = r.sides[0].fallen + r.sides[1].fallen;
  assert.equal(soldiersOf(w) + fallen + prisonersOf(w), men, 'every man is a survivor, fallen or a prisoner');
  assert.ok(['carried', 'repulsed', 'broken off'].includes(r.siege)); assert.match(r.title, /^Assault on /);
  if (r.siege === 'carried') { assert.equal(w.sieges['region-1'], undefined); assert.notEqual(w.regions['region-1'].owner, 'crown-1'); }
  else assert.equal(w.sieges['region-1'].assaults, 1);
  assert.equal(w.tactical.active['siege:region-1'], undefined);
});

test('headless NPC battles use the tactical engine, settle like any battle, and are bounded', () => {
  const {w, a, b} = armies(); const men = soldiersOf(w), gold = goldOf(w);
  const t = performance.now(); const r = fieldBattleHeadless(w, a.id, b.id, SECRET); const ms = performance.now() - t;
  assert.ok(r.turns <= 24 && ms < 2000, 'bounded: ' + r.turns + ' turns, ' + Math.round(ms) + 'ms');
  assert.equal(w.tactical.battles[r.id].state.status, 'resolved'); assert.ok(w.tactical.battles[r.id].headless);
  assert.equal(soldiersOf(w) + r.sides[0].fallen + r.sides[1].fallen + prisonersOf(w), men); assert.equal(goldOf(w), gold);
  assert.ok(w.strategyJournal.some(j => j.tactical === r.id)); assert.ok(w.chronicles.events.some(e => e.battle === r.id));
  assert.ok(a.military.battles.some(x => x.battleId === r.id) && b.military.battles.some(x => x.battleId === r.id), 'both commanders keep it in their record');
  assert.equal(w.tactical.active[a.id], undefined);
});

test('NPC military life: campaign through the tactical engine, mobilise, recruit, sue for peace, stand down; never players', () => {
  const {w, a, b} = armies(); const vassal = w.actors['npc-0-1']; vassal.age = 28; vassal.gold = 500; recruit(w, vassal.id, 'levy', 10); vassal.regionId = a.regionId;
  (w.fealty ??= {})[vassal.id] = {lord: a.id, loyalty: 80}; (w.fealty)[a.id] = {lord: 'crown-0', loyalty: 70};
  assert.ok(autonomousLord(w, a)); w.accounts = {x: {actorId: b.id}}; assert.ok(!autonomousLord(w, b), 'a player is never moved by the NPC tick');
  const st = npcWarTick(w, SECRET); assert.equal(npcWarTick(w, SECRET), st, 'once a day');
  assert.ok(!st.log.some(e => e.event === 'battle'), 'no battle against a player army');
  w.accounts = {}; w.day++; npcWarTick(w, SECRET);
  const fought = st.log.find(e => e.event === 'battle'); assert.ok(fought, JSON.stringify(st.log));
  assert.ok(w.tactical.battles[fought.battle]?.headless); assert.ok(st.perf.battles >= 1 && st.perf.maxBattleMs < 2000);
  // Peace: a month without war and the levies go home.
  const {w: p, a: lord} = armies(); delete p.treaties['region-0:region-1']; lord.army.levy = 10; lord.soldiers += 10; lord.recruitOrigins[lord.regionId] = (lord.recruitOrigins[lord.regionId] ?? 0) + 10; p.regions[lord.regionId].mobilizedPopulation += 10;
  npcWarTick(p, SECRET); p.day += 31; npcWarTick(p, SECRET);
  assert.ok(npcWarState(p).log.some(e => e.event === 'demobilised' && e.actor === lord.id), JSON.stringify(npcWarState(p).log));
});

test('standing orders: set before battle, carried into it, followed by untouched formations; no turn passes', () => {
  const {w, a, b} = armies();
  tacticalAction(w, a.id, {action: 'standing-defaults', standing: {posture: 'defend', withdrawAt: 60, pursue: false}}, SECRET);
  assert.deepEqual(a.military.standingOrders, {posture: 'defend', withdrawAt: 60, pursue: false});
  const rec = engage(w, a.id, b.id, SECRET);
  assert.ok(rec.state.units.filter(u => u.side === 0).every(u => u.standing.posture === 'defend' && u.standing.pursue === false));
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  const unit = rec.state.units.find(u => u.side === 0 && u.type === 'archers'), turn = rec.state.turn;
  assert.equal(tacticalAction(w, a.id, {action: 'standing', unit: unit.id, posture: 'skirmish', withdrawAt: 30}, SECRET).posture, 'skirmish');
  assert.equal(rec.state.turn, turn); assert.throws(() => tacticalAction(w, a.id, {action: 'standing', unit: rec.state.units.find(u => u.side === 1).id, posture: 'hold'}, SECRET));
  assert.equal(tacticalOverview(w, a.id).battle.units.find(u => u.id === unit.id).standing.posture, 'skirmish');
});

test('leaving mid-battle does not cancel it: the battle stays in escrow and is settled at the turn of the day', () => {
  const {w, a, b} = armies(); const rec = engage(w, a.id, b.id, SECRET);
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, SECRET);
  tacticalAction(w, a.id, {action: 'orders', orders: [], turn: rec.state.turn}, SECRET);
  // the player is gone: no session, no orders; nothing about the battle depends on a connection
  w.sessions = {}; assert.ok(w.tactical.active[a.id]); assert.equal(rec.settled, false);
  w.day += 1; tick(w, SECRET); assert.ok(rec.settled); assert.equal(w.tactical.active[a.id], undefined);
});

test('documented item records: battles by outcome, single combats won and lost, wielders and line of keepers; legends apart', () => {
  const item = {id: 'b', type: 'arming_sword', history: [{owner: 'smith', event: 'crafted', day: 1}, {owner: 'p1', event: 'inherited', day: 2}, {owner: 'p2', event: 'inherited', day: 40}], legends: [{id: 'l', claim: 'it sings', status: 'unverified'}]};
  appendItemEvent(item, {id: 'x1', itemId: 'b', event: 'battle', battleId: 'tb-1', wielder: 'p1', day: 5, outcome: 'victory'});
  appendItemEvent(item, {id: 'x2', itemId: 'b', event: 'battle', battleId: 'tb-2', wielder: 'p2', day: 50, outcome: 'defeat'});
  appendItemEvent(item, {id: 'x3', itemId: 'b', event: 'heroic-deed', source: 'personal-combat', battleId: 'tb-1', wielder: 'p1', opponent: 'z', day: 5, deed: 'Bested Z in single combat'});
  appendItemEvent(item, {id: 'x4', itemId: 'b', event: 'personal-defeat', source: 'personal-combat', battleId: 'tb-2', wielder: 'p2', opponent: 'q', day: 50});
  const r = combatRecord(item);
  assert.deepEqual([r.battles, r.victories, r.defeats, r.bestedInSingleCombat, r.lostSingleCombats, r.generations, r.legends], [2, 1, 1, 1, 1, 2, 1]);
  assert.deepEqual(r.wielders.map(x => [x.id, x.battles, x.victories]), [['p1', 1, 1], ['p2', 1, 0]]);
  assert.deepEqual(r.line.map(l => l.event), ['crafted', 'inherited', 'inherited']);
  assert.match(itemEpithet(item), /3 generations/); assert.ok(!/sings/.test(itemEpithet(item)), 'an epithet states only documented fact');
});

test('battlefield deaths stay on the two guarded call sites; storms and headless battles add none of their own', () => {
  const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['tactical/engine.js', 'tactical/npc-war.js', 'tactical/heirlooms.js']) assert.ok(!/(?<![\w.]|function )death\(w\s*,/.test(src(f)) && !/\.alive\s*=\s*false/.test(src(f)), f);
  assert.equal((src('tactical/encounter.js').match(/(?:hostileDeath|(?<![\w.]|function )death)\(w\s*,/g) ?? []).length, 2, 'the single-combat and fell-with-formation sites only (the Right of Absence guard wraps both)');
});
