// Woodland: it hides, it slows, it spoils close order, and it can always be crossed. Hiding is not shelter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattle, deploy, aiDeployment, resolveTurn, reachable, attackTargets, tacticalView, concealed, aiOrders, validateOrders, GROUND_RULES, terrain, pathField, WIDTH, HEIGHT} from '../tactical/engine.js';

const g = (id, type, x, y, extra = {}) => ({id, name: id, type, count: 60, x, y, ...extra});
// Two hosts placed by hand on open ground, with woods painted where a test needs them.
function field(a, b, woods = []) {
  let s = createBattle({seed: 'woods', sides: [a, b]}); s = deploy(s, 0, aiDeployment(s, 0)); s = deploy(s, 1, aiDeployment(s, 1));
  s.terrain = s.terrain.map(() => 'plain'); for (const [x, y] of woods) s.terrain[y * WIDTH + x] = 'woods';
  for (const u of [...a, ...b]) Object.assign(s.units.find(v => v.id === u.id), {x: u.x, y: u.y, offField: false, reserve: false, formation: u.formation ?? 'line', stance: u.stance ?? 'hold', facing: u.facing ?? [a.includes(u) ? 1 : -1, 0]});
  return s;
}
const get = (s, id) => s.units.find(u => u.id === id), hold = [];

test('a formation in the woods is unseen, untargetable and gives nothing away until someone comes near', () => {
  const s = field([g('a', 'archers', 4, 5), g('h', 'cavalry', 4, 8)], [g('b', 'infantry', 8, 5), g('c', 'infantry', 8, 7)], [[8, 5]]), b = get(s, 'b');
  assert.ok(concealed(s, b)); assert.ok(!concealed(s, get(s, 'c'))); assert.deepEqual(attackTargets(s, 'a').includes('b'), false); assert.throws(() => validateOrders(s, 0, [{unit: 'a', kind: 'attack', target: 'b'}]), /obscured/);
  const v = tacticalView(s, 0); assert.ok(!v.units.some(u => u.id === 'b')); assert.equal(v.hiddenEnemy, 1); assert.ok(!JSON.stringify(v).includes('"b"')); assert.equal(tacticalView(s, 1).units.find(u => u.id === 'b').hidden, true);
  const h = get(s, 'h'); h.x = 5; h.y = 5; assert.ok(concealed(s, b)); assert.ok(reachable(s, 'h').some(p => p.x === 8 && p.y === 5), 'no telltale gap in the ground');
  h.x = 6; h.y = 5; assert.ok(!concealed(s, b)); assert.ok(tacticalView(s, 0).units.some(u => u.id === 'b'));
  h.x = 5; h.y = 5; h.type = 'lightCavalry'; assert.ok(!concealed(s, b), 'light horse scout further');
});

test('an ambush hits harder, robs the enemy of their brace, and gives the ambusher away', () => {
  const make = woods => field([g('a', 'archers', 5, 5)], [g('b', 'infantry', 8, 5, {stance: 'brace', formation: 'shieldwall'})], woods ? [[5, 5]] : []), blow = s => { const r = resolveTurn(s, s.turn, [{unit: 'a', kind: 'attack', target: 'b'}], [{unit: 'b', kind: 'brace'}]); return {r, lost: 60 - get(r, 'b').count, log: r.log.at(-1).events.join()}; };
  const open = blow(make(false)), hid = blow(make(true)); assert.match(hid.log, /sprang an ambush/); assert.doesNotMatch(open.log, /ambush/); assert.ok(hid.lost > open.lost * 1.5, hid.lost + ' against ' + open.lost); assert.ok(get(hid.r, 'b').morale < get(open.r, 'b').morale);
  assert.ok(!concealed(hid.r, get(hid.r, 'a'))); assert.ok(attackTargets(hid.r, 'a').length); assert.doesNotMatch(blow(hid.r).log, /ambush/, 'only once from the same hiding');
});

test('woods hide but do not shelter hand to hand; they break close order and hamper horse; slopes and walls are solid', () => {
  const loss = (type, formation, woods, from = 'infantry') => { const s = field([g('a', from, 7, 5)], [g('b', type, 8, 5, {formation})], woods ? [[8, 5]] : []); return 60 - get(resolveTurn(s, s.turn, [{unit: 'a', kind: 'attack', target: 'b'}], hold), 'b').count; };
  assert.equal(loss('infantry', 'line', true), loss('infantry', 'line', false)); assert.ok(loss('infantry', 'shieldwall', true) > loss('infantry', 'shieldwall', false)); assert.ok(loss('infantry', 'line', true, 'cavalry') < loss('infantry', 'line', false, 'cavalry'));
  assert.ok(GROUND_RULES.woods.conceals && !GROUND_RULES.woods.solid && GROUND_RULES.woods.passable); assert.ok(GROUND_RULES.wall.solid && !GROUND_RULES.wall.conceals);
  const s = field([g('h', 'cavalry', 4, 5)], [g('b', 'infantry', 8, 5)], [[7, 5]]); assert.throws(() => validateOrders(s, 0, [{unit: 'h', kind: 'charge', x: 7, y: 5, target: 'b'}]), /charge unavailable/);
});

test('a forest is never a barrier: every wooded field can be crossed, slowly', () => {
  for (let i = 0; i < 40; i++) { const s = field([g('a', 'infantry', 0, 5)], [g('b', 'infantry', 17, 5)]); s.terrain = terrain('forest-' + i, 'forest'); const d = pathField(s, 0, [{x: WIDTH - 1, y: 5}]); assert.ok(d.every(Number.isFinite)); assert.ok(d[5 * WIDTH] >= WIDTH - 1); assert.ok(d[5 * WIDTH] <= 2 * (WIDTH + HEIGHT)); }
});

test('the computer plays by the same rule: it does not strike or make for what it cannot see, but it searches', () => {
  const woods = [[8, 5], [12, 2]], s = field([g('a', 'archers', 5, 5)], [g('b', 'infantry', 8, 5)], woods), moved = structuredClone(s); Object.assign(get(moved, 'b'), {x: 12, y: 2});
  assert.deepEqual(aiOrders(s, 0), aiOrders(moved, 0), 'the same orders wherever the hidden men are'); assert.notEqual(aiOrders(s, 0)[0].kind, 'attack');
  let t = s, n = 0; while (t.status === 'active' && concealed(t, get(t, 'b')) && n++ < 12) t = resolveTurn(t, t.turn, aiOrders(t, 0), hold); assert.ok(n < 12, 'found by searching');
});

test('two computer-led hosts in a forest always find each other: no battle ends with nobody hurt', () => {
  const u = (id, type, count, c) => ({id, name: id, type, count, commander: c ? {id: c, name: c, leadership: 50} : null});
  for (let i = 0; i < 60; i++) { // forest-1, 27 and 49 dithered at the edge of the woods until nightfall before each side remembered where it had looked
    let s = createBattle({seed: 'forest' + i, terrainKind: 'forest', sides: [[u('a1', 'infantry', 30, 'A'), u('a2', 'levy', 25)], [u('b1', 'spearmen', 40, 'B'), u('b2', 'levy', 30)]]}); s = deploy(s, 0, aiDeployment(s, 0)); s = deploy(s, 1, aiDeployment(s, 1));
    let n = 0; while (s.status === 'active' && n++ < 40) { assert.ok(!('looked' in tacticalView(s, 0))); s = resolveTurn(s, s.turn, aiOrders(s, 0), aiOrders(s, 1)); } assert.ok(s.units.some(v => v.fallen + v.captured > 0), 'forest' + i);
  }
});
