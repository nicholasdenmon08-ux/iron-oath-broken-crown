// Tactical engine: Rowan's prototype tests (rowan-tactical-battlefield, tactical-field and tactical-depth),
// ported to the deployment phase, plus formations, reserves, reinforcements, retreat, surrender, personal
// combat and fog.
import test from 'node:test'; import assert from 'node:assert/strict';
import {createBattle, deploy, aiDeployment, reachable, resolveTurn, aiOrders, report, validateOrders, attackTargets, rallyOptions, tacticalView, terrain, WIDTH, HEIGHT, MAX_TURNS} from '../tactical/engine.js';
const start = s => deploy(deploy(s, 0, []), 1, []);
const fixture = () => start(createBattle({seed: 'Ashford', sides: [[{id: 'a', type: 'infantry', count: 60}, {id: 'b', type: 'archers', count: 35}, {id: 'c', type: 'cavalry', count: 20}], [{id: 'x', type: 'spearmen', count: 70}, {id: 'y', type: 'archers', count: 40}]]}));
const cmd = {id: 'captain', name: 'Test Captain', heroicDeeds: 10, leadership: 80};
const make = () => { const s = start(createBattle({battleId: 'field-1', sides: [[{id: 'a', name: 'Guard', type: 'cavalry', count: 40, commander: cmd}, {id: 'b', type: 'infantry', count: 40}, {id: 'c', type: 'archers', count: 40}], [{id: 'x', type: 'spearmen', count: 50}, {id: 'y', type: 'levy', count: 30}]]})); s.terrain = Array(WIDTH * HEIGHT).fill('plain'); return s; };
const locate = (s, id, x, y) => Object.assign(s.units.find(u => u.id === id), {x, y});
const conserved = s => { for (const r of report(s)) assert.equal(r.initial, r.survivors + r.fallen + r.captured); };

test('deterministic map; distinct real formation counts', () => { assert.deepEqual(fixture(), fixture()); assert.equal(report(fixture())[0].initial, 115); });
test('reject enemy orders, duplicate, stale revision, impossible move, and distant shot', () => { const s = fixture(); for (const orders of [[{unit: 'x', kind: 'hold'}], [{unit: 'a', kind: 'hold'}, {unit: 'a', kind: 'rest'}], [{unit: 'a', kind: 'move', x: 99, y: 99}], [{unit: 'b', kind: 'attack', target: 'x'}]]) assert.throws(() => validateOrders(s, 0, orders)); assert.throws(() => resolveTurn(s, 2, [], [])); });
test('legal movement cannot cross river cells', () => { const s = fixture(); assert.ok(reachable(s, 'a').length); for (const p of reachable(s, 'a')) assert.ok(!['river', 'water'].includes(s.terrain[p.y * WIDTH + p.x])); const p = reachable(s, 'a')[0], before = s.units[0].x; const next = resolveTurn(s, 1, [{unit: 'a', kind: 'move', ...p}], []); assert.equal(next.units[0].x, p.x); assert.equal(s.units[0].x, before); });
test('simultaneous attacks, conservation and immutable input', () => { const s = fixture(); locate(s, 'a', 2, 1); locate(s, 'x', 3, 1); const next = resolveTurn(s, 1, [{unit: 'a', kind: 'attack', target: 'x'}], [{unit: 'x', kind: 'attack', target: 'a'}]); assert.ok(next.units[0].count < 60); assert.ok(next.units.find(u => u.id === 'x').count < 70); assert.equal(s.units[0].count, 60); conserved(next); });
test('brace protects spears against cavalry', () => { const s = make(); locate(s, 'a', 2, 4); locate(s, 'x', 3, 4); s.units.find(u => u.id === 'x').facing = [-1, 0]; const o = [{unit: 'a', kind: 'attack', target: 'x'}]; const a = resolveTurn(s, 1, o, []), b = resolveTurn(s, 1, o, [{unit: 'x', kind: 'brace'}]); assert.ok(b.units.find(u => u.id === 'x').count > a.units.find(u => u.id === 'x').count); });
test('AI battle terminates, replay is identical and men are conserved', () => { const play = () => { let s = createBattle({seed: 'Ashford', sides: fixture().units.reduce((acc, u) => (acc[u.side].push({id: u.id, type: u.type, count: u.initial}), acc), [[], []])}); s = deploy(deploy(s, 0, aiDeployment(s, 0)), 1, aiDeployment(s, 1)); while (s.status === 'active') s = resolveTurn(s, s.turn, aiOrders(s, 0), aiOrders(s, 1)); return s; }; const a = play(); assert.deepEqual(a, play()); assert.ok(a.turn <= MAX_TURNS + 1); conserved(a); assert.throws(() => resolveTurn(a, a.turn, [], [])); });
test('withdrawal only at home edge and survivors preserved', () => { const s = fixture(); for (const u of s.units.filter(u => u.side === 0)) u.x = 0; const n = resolveTurn(s, 1, s.units.filter(u => u.side === 0).map(u => ({unit: u.id, kind: 'withdraw'})), []); assert.equal(n.winner, 1); assert.equal(report(n)[0].survivors, 115); });
test('woods obscure shots, ammunition is consumed, exhausted arrows cannot fire at range', () => { const s = make(); locate(s, 'c', 4, 4); locate(s, 'x', 7, 4); assert.ok(attackTargets(s, 'c').includes('x')); s.terrain[4 * WIDTH + 5] = 'woods'; assert.ok(!attackTargets(s, 'c').includes('x')); s.terrain[4 * WIDTH + 5] = 'plain'; const n = resolveTurn(s, 1, [{unit: 'c', kind: 'attack', target: 'x'}], []); assert.equal(n.units.find(u => u.id === 'c').ammo, 7); s.units.find(u => u.id === 'c').ammo = 0; assert.throws(() => validateOrders(s, 0, [{unit: 'c', kind: 'attack', target: 'x'}])); });
test('rear attack beats frontal attack', () => { const s = make(); locate(s, 'a', 3, 5); locate(s, 'x', 4, 5); const o = [{unit: 'a', kind: 'attack', target: 'x'}]; s.units.find(u => u.id === 'x').facing = [-1, 0]; const front = resolveTurn(s, 1, o, []); s.units.find(u => u.id === 'x').facing = [1, 0]; const back = resolveTurn(s, 1, o, []); assert.ok(back.units.find(u => u.id === 'x').count < front.units.find(u => u.id === 'x').count); });
test('mounted charge moves and attacks, impossible charge rejected', () => { const s = make(); locate(s, 'a', 3, 5); locate(s, 'x', 6, 5); const o = {unit: 'a', kind: 'charge', x: 5, y: 5, target: 'x'}; const n = resolveTurn(s, 1, [o], []); assert.equal(n.units[0].x, 5); assert.ok(n.units.find(u => u.id === 'x').count < 50); assert.throws(() => validateOrders(s, 0, [{...o, x: 99}])); });
test('heroic commander rallies nearby broken formation only once', () => { const s = make(); locate(s, 'a', 4, 4); locate(s, 'b', 5, 4); const b = s.units.find(u => u.id === 'b'); b.routed = true; b.morale = 12; assert.deepEqual(rallyOptions(s, 'a'), ['b']); const n = resolveTurn(s, 1, [{unit: 'a', kind: 'rally', target: 'b'}], []); assert.equal(n.units.find(u => u.id === 'b').routed, false); assert.ok(n.units.find(u => u.id === 'b').morale >= 40); assert.ok(n.log[0].actions.some(x => x.kind === 'heroic-rally')); assert.deepEqual(rallyOptions(n, 'a'), []); });

test('terrain follows the real landform', () => {
  const count = (kind, cell) => terrain('Seed', kind).filter(t => t === cell).length;
  assert.ok(count('forest', 'woods') > count('plains', 'woods'));
  assert.ok(count('mountains', 'hill') > count('farmland', 'hill'));
  assert.ok(count('river', 'river') > 0 && count('river', 'ford') === 2);
  assert.ok(count('coast', 'water') >= WIDTH);
});
test('deployment: own zone only, open ground, at most half in reserve; the battle starts when both have deployed', () => {
  const s = createBattle({seed: 'D', sides: [[{id: 'a', type: 'infantry', count: 30}, {id: 'b', type: 'archers', count: 20}, {id: 'c', type: 'cavalry', count: 10}, {id: 'd', type: 'levy', count: 15}], [{id: 'x', type: 'spearmen', count: 40}]]});
  s.terrain = Array(WIDTH * HEIGHT).fill('plain');
  assert.equal(s.status, 'deployment');
  assert.throws(() => deploy(s, 0, [{unit: 'a', x: 9, y: 3}]), /deployment zone/);
  assert.throws(() => deploy(s, 0, [{unit: 'x', x: 1, y: 3}]), /unavailable/);
  assert.throws(() => deploy(s, 0, [{unit: 'a', x: 1, y: 3}, {unit: 'b', x: 1, y: 3}]), /share/);
  assert.throws(() => deploy(s, 0, ['a', 'b', 'c'].map(unit => ({unit, reserve: true}))), /half/);
  assert.throws(() => validateOrders(s, 0, [{unit: 'a', kind: 'hold'}]));
  const d = deploy(s, 0, [{unit: 'a', x: 3, y: 5}, {unit: 'b', x: 2, y: 5}, {unit: 'c', x: 1, y: 1}, {unit: 'd', reserve: true}]);
  assert.equal(d.status, 'deployment'); assert.deepEqual([d.units[0].x, d.units[0].y], [3, 5]); assert.ok(d.units[3].offField && d.units[3].reserve);
  assert.throws(() => deploy(d, 0, []), /unavailable/);
  const live = deploy(d, 1, aiDeployment(d, 1)); assert.equal(live.status, 'active');
  assert.throws(() => validateOrders(live, 0, [{unit: 'd', kind: 'commit', x: 5, y: 5}]), /own edge/);
  const n = resolveTurn(live, 1, [{unit: 'd', kind: 'commit', x: 0, y: 6}], []);
  assert.ok(!n.units[3].offField); assert.deepEqual([n.units[3].x, n.units[3].y], [0, 6]);
});
test('formations: shield wall cannot march and resists, wedge hits harder; unsuited formations refused', () => {
  const s = make(); locate(s, 'b', 4, 4); locate(s, 'x', 5, 4); s.units.find(u => u.id === 'x').facing = [-1, 0];
  assert.throws(() => validateOrders(s, 0, [{unit: 'c', kind: 'form', formation: 'shieldwall'}]), /suit/);
  const walled = resolveTurn(s, 1, [{unit: 'b', kind: 'form', formation: 'shieldwall'}], []);
  assert.throws(() => validateOrders(walled, 0, [{unit: 'b', kind: 'move', x: 3, y: 4}]), /shield wall/);
  const o = [{unit: 'b', kind: 'attack', target: 'x'}];
  const plain = resolveTurn(s, 1, o, []), wall = s, wedge = structuredClone(s); s.units.find(u => u.id === 'x').formation = 'shieldwall'; wedge.units.find(u => u.id === 'b').formation = 'wedge';
  assert.ok(resolveTurn(wall, 1, o, []).units.find(u => u.id === 'x').count > plain.units.find(u => u.id === 'x').count);
  assert.ok(resolveTurn(wedge, 1, o, []).units.find(u => u.id === 'x').count < plain.units.find(u => u.id === 'x').count);
});
test('reinforcements arrive on their turn at their own edge, and stay hidden from the enemy until then', () => {
  const s = start(createBattle({seed: 'R', sides: [[{id: 'a', type: 'infantry', count: 30}, {id: 'r', type: 'cavalry', count: 12, arrives: 3, owner: 'ally'}], [{id: 'x', type: 'spearmen', count: 40}]]}));
  assert.ok(s.units[1].offField); assert.ok(!tacticalView(s, 1).units.some(u => u.id === 'r')); assert.equal(tacticalView(s, 0).units.find(u => u.id === 'r').arrives, 3);
  let n = resolveTurn(s, 1, [], []); assert.ok(n.units[1].offField);
  n = resolveTurn(n, 2, [], []); n = resolveTurn(n, 3, [], []);
  assert.ok(!n.units[1].offField); assert.ok(n.units[1].x <= 1); assert.ok(n.log.at(-1).events.some(e => /reinforce/.test(e)));
});
test('retreat leaves the field; men in contact with horse are lost to the pursuit; conserved', () => {
  const s = make(); locate(s, 'x', 6, 5); locate(s, 'a', 7, 5); locate(s, 'y', 15, 5);
  const n = resolveTurn(s, 1, [], [{kind: 'retreat'}]);
  assert.equal(n.status, 'resolved'); assert.equal(n.winner, 0); assert.equal(n.outcome, 'retreat');
  assert.ok(n.units.find(u => u.id === 'x').captured > 0); assert.equal(n.units.find(u => u.id === 'y').captured, 0);
  conserved(n); assert.throws(() => validateOrders(s, 1, [{kind: 'retreat'}, {unit: 'x', kind: 'hold'}]));
});
test('surrender gives every remaining man of the side as prisoners, not reinforcements that never came', () => {
  const s = start(createBattle({seed: 'S', sides: [[{id: 'a', type: 'infantry', count: 30, commander: cmd}], [{id: 'x', type: 'spearmen', count: 40}, {id: 'late', type: 'levy', count: 9, arrives: 5}]]}));
  const n = resolveTurn(s, 1, [], [{kind: 'surrender'}]);
  assert.equal(n.winner, 0); assert.equal(n.units.find(u => u.id === 'x').captured, 40); assert.equal(n.units.find(u => u.id === 'late').captured, 0); assert.ok(n.units.find(u => u.id === 'late').withdrawn);
  conserved(n);
});
test('personal combat between named leaders is recorded explicitly; formation losses never are kills', () => {
  let seen = null;
  for (let i = 0; i < 40 && !seen; i++) {
    const s = start(createBattle({seed: 'duel-' + i, sides: [[{id: 'a', type: 'cavalry', count: 40, commander: {...cmd, weapon: 'axe-1'}}], [{id: 'x', type: 'infantry', count: 40, officer: {id: 'sergeant', name: 'Officer', leadership: 40}}]]}));
    s.terrain = Array(WIDTH * HEIGHT).fill('plain'); locate(s, 'a', 6, 5); locate(s, 'x', 7, 5);
    const n = resolveTurn(s, 1, [{unit: 'a', kind: 'attack', target: 'x'}], [{unit: 'x', kind: 'attack', target: 'a'}]);
    seen = n.log[0].actions.find(a => a.kind === 'personal-combat');
    if (!seen) assert.ok(!n.log[0].actions.some(a => /kill/.test(a.kind)));
  }
  assert.ok(seen, 'some seed produces a duel'); assert.ok(['captain', 'sergeant'].includes(seen.winner)); assert.ok(seen.severity >= 15);
  if (seen.winner === 'captain') assert.equal(seen.weapon, 'axe-1');
});
test('fog of war: enemy in woods unseen at a distance; the seed is never exposed; enemy morale is coarse', () => {
  const s = make(); locate(s, 'y', 12, 8); s.terrain[8 * WIDTH + 12] = 'woods';
  const v = tacticalView(s, 0); assert.ok(!v.units.some(u => u.id === 'y')); assert.equal(v.hiddenEnemy, 1); assert.ok(!('seed' in v));
  assert.equal(typeof v.units.find(u => u.id === 'x').morale, 'string'); assert.equal(v.units.find(u => u.id === 'x').initial, undefined);
  locate(s, 'b', 11, 8); assert.ok(tacticalView(s, 0).units.some(u => u.id === 'y'));
});
test('routed formations flee to their edge and escape; at nightfall a clearly larger host holds the field, a close one draws', () => {
  const s = make(); const b = s.units.find(u => u.id === 'b'); locate(s, 'b', 4, 4); b.routed = true;
  let n = resolveTurn(s, 1, [], []); assert.equal(n.units.find(u => u.id === 'b').x, 2);
  n = resolveTurn(n, 2, [], []); n = resolveTurn(n, 3, [], []); assert.ok(n.units.find(u => u.id === 'b').withdrawn);
  let q = make(); for (const u of q.units) { u.x = u.side ? 16 : 1; } q.units.forEach((u, i) => { u.y = i * 2; });
  while (q.status === 'active') q = resolveTurn(q, q.turn, [], []);
  assert.equal(q.outcome, 'nightfall'); assert.equal(q.winner, 0, 'the clearly larger host (120 to 80) holds the field at night'); conserved(q);
  let e = start(createBattle({seed: 'even', sides: [[{id: 'a', type: 'infantry', count: 50}], [{id: 'x', type: 'infantry', count: 45}]]})); e.units[0].x = 1; e.units[1].x = 16;
  while (e.status === 'active') e = resolveTurn(e, e.turn, [], []);
  assert.equal(e.outcome, 'nightfall'); assert.equal(e.winner, null, 'a close match that never closes is a draw'); conserved(e);
});
