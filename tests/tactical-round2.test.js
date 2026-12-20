// Tactical round 2 engine rules: fords and a bridge as decisive chokepoints with a crossing deadline, siege
// assaults (gate, rams, ladders, towers, breach), supply, per-formation standing orders and path-aware AI.
import test from 'node:test'; import assert from 'node:assert/strict';
import {createBattle, deploy, aiDeployment, reachable, resolveTurn, aiOrders, report, validateOrders, tacticalView, terrain, setStanding, standingOrders, bankOf, riverX, pathField,
  WIDTH, HEIGHT, MAX_TURNS, RIVER_DEADLINE, WALL_X} from '../tactical/engine.js';
const start = s => deploy(deploy(s, 0, []), 1, []);
const locate = (s, id, x, y) => Object.assign(s.units.find(u => u.id === id), {x, y});
const unit = (s, id) => s.units.find(u => u.id === id);
const conserved = s => { for (const r of report(s)) assert.equal(r.initial, r.survivors + r.fallen + r.captured); };
const play = s => { s = deploy(deploy(s, 0, aiDeployment(s, 0)), 1, aiDeployment(s, 1)); while (s.status === 'active') s = resolveTurn(s, s.turn, aiOrders(s, 0), aiOrders(s, 1)); return s; };
const host = (p, n, mix = {infantry: .4, spearmen: .25, archers: .25, cavalry: .1}) => Object.entries(mix).map(([type, f], i) => ({id: p + type, type, count: Math.max(1, Math.round(n * f)), commander: i === 0 ? {id: p + 'c', name: p + 'c', leadership: 50} : null}));
const siegeOf = (gateHp = 100, ladders = false, n = 120) => createBattle({seed: 'walls', siege: {gateHp, ladders}, sides: [host('a-', n, {infantry: .4, engineer: .15, archers: .25, spearmen: .2}), host('d-', 60, {archers: .35, spearmen: .4, levy: .25})]});

test('a river has exactly two fords and one bridge; only they cross it, and banks are known', () => {
  const t = terrain('Seed', 'river');
  assert.equal(t.filter(c => c === 'ford').length, 2); assert.equal(t.filter(c => c === 'bridge').length, 1);
  for (let y = 0; y < HEIGHT; y++) assert.ok(['river', 'ford', 'bridge'].includes(t[y * WIDTH + riverX(y)]));
  const s = start(createBattle({seed: 'Seed', terrainKind: 'river', sides: [[{id: 'a', type: 'infantry', count: 40}], [{id: 'x', type: 'infantry', count: 40}]]}));
  assert.equal(bankOf(s, 0, 5), 0); assert.equal(bankOf(s, WIDTH - 1, 5), 1); assert.equal(bankOf(s, riverX(5), 5), null);
  const d = pathField(s, 0, [{x: WIDTH - 1, y: 5}]);
  assert.ok(Number.isFinite(d[5 * WIDTH]), 'the far bank is reachable only by a crossing');
  for (let y = 0; y < HEIGHT; y++) if (t[y * WIDTH + riverX(y)] === 'river') assert.equal(d[y * WIDTH + riverX(y)], Infinity);
});

test('men fighting in a ford are hit harder and strike weaker; a bridge cannot be flanked', () => {
  const make = ground => { const s = start(createBattle({seed: 'ford', sides: [[{id: 'a', type: 'infantry', count: 60}], [{id: 'x', type: 'infantry', count: 60}]]})); s.terrain = Array(WIDTH * HEIGHT).fill('plain'); locate(s, 'a', 5, 5); locate(s, 'x', 6, 5); unit(s, 'x').facing = [-1, 0]; s.terrain[5 * WIDTH + 5] = ground; return s; };
  const fight = s => resolveTurn(s, 1, [{unit: 'a', kind: 'attack', target: 'x'}], [{unit: 'x', kind: 'attack', target: 'a'}]);
  const dry = fight(make('plain')), wet = fight(make('ford'));
  assert.ok(unit(wet, 'a').count < unit(dry, 'a').count, 'the side in the water loses more');
  assert.ok(unit(wet, 'x').count > unit(dry, 'x').count, 'and strikes weaker blows');
  const flank = make('plain'); unit(flank, 'x').facing = [1, 0]; const onBridge = make('plain'); onBridge.terrain[5 * WIDTH + 6] = 'bridge'; unit(onBridge, 'x').facing = [1, 0];
  const hit = s => unit(resolveTurn(s, 1, [{unit: 'a', kind: 'attack', target: 'x'}], []), 'x').count;
  assert.ok(hit(onBridge) > hit(flank), 'a rear blow on a bridge is no worse than a frontal one');
});

test('river battles are decided at the crossings well before nightfall, and conserve every man', () => {
  let night = 0, turns = 0, n = 0, outcomes = {};
  for (const ratio of [1, 1.3, 2]) for (let i = 0; i < 6; i++) {
    const s = play(createBattle({seed: 'river-' + ratio + '-' + i, terrainKind: 'river', sides: [host('a-', Math.round(100 * ratio)), host('b-', 100)]}));
    conserved(s); n++; turns += s.turn - 1; if (s.outcome === 'nightfall') night++; outcomes[s.outcome] = (outcomes[s.outcome] ?? 0) + 1;
  }
  assert.ok(night / n <= .15, 'few river battles reach nightfall: ' + JSON.stringify(outcomes));
  assert.ok(turns / n < MAX_TURNS - 6, 'river battles end in about ' + Math.round(turns / n) + ' turns');
  assert.ok((outcomes['stand-off'] ?? 0) + (outcomes['crossing-held'] ?? 0) > 0, 'the crossing deadline decides some: ' + JSON.stringify(outcomes));
});

test('the crossing deadline: an uncontested river is a stand-off; a crossing fought for and abandoned is held', () => {
  let s = start(createBattle({seed: 'dead', terrainKind: 'river', sides: [[{id: 'a', type: 'infantry', count: 50}], [{id: 'x', type: 'infantry', count: 50}]]}));
  locate(s, 'a', 1, 5); locate(s, 'x', 16, 5);
  while (s.status === 'active') s = resolveTurn(s, s.turn, [], []);
  assert.equal(s.outcome, 'stand-off'); assert.equal(s.winner, null); assert.equal(s.turn - 1, RIVER_DEADLINE); conserved(s);
  let q = start(createBattle({seed: 'dead', terrainKind: 'river', sides: [[{id: 'a', type: 'infantry', count: 50}], [{id: 'x', type: 'infantry', count: 50}]]}));
  locate(q, 'a', riverX(5), 5); locate(q, 'x', 16, 5); q = resolveTurn(q, 1, [], []); locate(q, 'a', 1, 5);
  while (q.status === 'active') q = resolveTurn(q, q.turn, [], []);
  assert.equal(q.outcome, 'crossing-held'); assert.equal(q.winner, 1); conserved(q);
});

test('siege: walls bar the attackers, the garrison deploys on them and cannot climb down the outside', () => {
  const s = siegeOf();
  assert.equal(s.terrainKind, 'siege'); assert.equal(s.terrain[6 * WIDTH + WALL_X], 'gate'); assert.equal(s.terrain[2 * WIDTH + WALL_X], 'tower');
  assert.throws(() => deploy(s, 0, [{unit: 'a-infantry', x: WALL_X, y: 4}]), /deployment zone/);
  const g = deploy(s, 1, aiDeployment(s, 1));
  assert.ok(g.units.filter(u => u.side === 1).some(u => u.x === WALL_X && ['archers'].includes(u.type)), 'missiles man the wall');
  const t = deploy(g, 0, aiDeployment(g, 0)); const archer = t.units.find(u => u.side === 1 && u.x === WALL_X);
  assert.ok(reachable(t, archer.id).every(p => p.x >= WALL_X), 'no stair down the outside of the wall');
  const inf = locate(t, 'a-infantry', WALL_X - 1, 4); assert.ok(reachable(t, inf.id).every(p => p.x < WALL_X), 'no ladders: no way over');
  const shut = pathField(t, 0, [{x: WIDTH - 1, y: 6}]); assert.equal(shut[6 * WIDTH], Infinity, 'a shut gate closes the town');
});

test('siege: the gate falls to rams and becomes a breach; ladders put foot on an empty wall at a cost', () => {
  let s = start(siegeOf(30, true)); const ram = locate(s, 'a-engineer', WALL_X - 1, 6);
  for (const u of s.units.filter(u => u.side === 1)) { u.x = WIDTH - 1; u.y = s.units.indexOf(u) % HEIGHT; }
  assert.throws(() => validateOrders(s, 0, [{unit: 'a-infantry', kind: 'assault'}]), /beside an unbroken gate/);
  let turns = 0; while (s.siege.gate.hp > 0 && turns++ < 10) s = resolveTurn(s, s.turn, [{unit: ram.id, kind: 'assault'}], []);
  assert.equal(s.terrain[6 * WIDTH + WALL_X], 'breach'); assert.ok(s.siege.breached); assert.ok(s.log.some(l => l.actions.some(a => a.kind === 'gate-broken')));
  assert.ok(Number.isFinite(pathField(s, 0, [{x: WIDTH - 1, y: 6}])[6 * WIDTH]), 'the breach opens the town');
  const climber = locate(s, 'a-infantry', WALL_X - 1, 3), before = climber.count;
  const up = reachable(s, climber.id).filter(p => p.x === WALL_X); assert.deepEqual(up.map(p => [p.x, p.y]), [[WALL_X, 3]], 'a ladder is the whole move, from beside the wall');
  const n = resolveTurn(s, s.turn, [{unit: climber.id, kind: 'move', x: WALL_X, y: 3}], []);
  assert.equal(unit(n, climber.id).x, WALL_X); assert.ok(unit(n, climber.id).count < before, 'the climb costs men'); conserved(n);
});

test('siege outcomes: a storm that never gets inside by night is repulsed; men inside at dusk take the town', () => {
  let s = start(siegeOf(100, false)); for (const u of s.units) { u.x = u.side ? WIDTH - 1 : 0; u.y = s.units.indexOf(u); }
  while (s.status === 'active') s = resolveTurn(s, s.turn, [], []);
  assert.equal(s.outcome, 'repulsed'); assert.equal(s.winner, 1); conserved(s);
  let t = start(siegeOf(100, false)); for (const u of t.units) { u.x = u.side ? WIDTH - 1 : 0; u.y = t.units.indexOf(u); } locate(t, 'a-infantry', WALL_X + 1, 0);
  while (t.status === 'active') t = resolveTurn(t, t.turn, [], []);
  assert.equal(t.outcome, 'stormed'); assert.equal(t.winner, 0); conserved(t);
  // Seeded AI: walls favour a garrison against 1.5 to 1; three to one carries them; every man is accounted for.
  const tally = (ratio, gateHp) => { let a = 0; for (let i = 0; i < 6; i++) { const r = play(createBattle({seed: 'sg' + ratio + gateHp + i, siege: {gateHp, ladders: true}, sides: [host('a-', 60 * ratio, {infantry: .35, engineer: .1, archers: .25, spearmen: .2, levy: .1}), host('d-', 60, {archers: .33, spearmen: .42, levy: .25})]})); conserved(r); if (r.winner === 0) a++; } return a; };
  assert.ok(tally(1.5, 100) <= 2, 'a garrison behind a sound gate holds against 1.5 to 1'); assert.ok(tally(3, 100) >= 5, 'three to one carries the walls');
});

test('standing orders: validated, followed by untouched formations; withdraw at losses; pursuit can be forbidden', () => {
  let s = start(createBattle({seed: 'so', sides: [[{id: 'a', type: 'infantry', count: 40}, {id: 'b', type: 'cavalry', count: 20}], [{id: 'x', type: 'infantry', count: 40}]]})); s.terrain = Array(WIDTH * HEIGHT).fill('plain');
  assert.throws(() => setStanding(s, 0, 'x', {posture: 'hold'})); assert.throws(() => setStanding(s, 0, 'a', {posture: 'charge'})); assert.throws(() => setStanding(s, 0, 'a', {withdrawAt: 5}));
  assert.deepEqual(standingOrders(s, 0), [], 'formations left on auto simply hold, as before');
  locate(s, 'a', 6, 5); locate(s, 'x', 7, 5);
  const t = setStanding(s, 0, 'a', {posture: 'hold'}); assert.equal(unit(s, 'a').standing.posture, 'auto', 'immutable input');
  assert.deepEqual(standingOrders(t, 0).map(o => [o.unit, o.kind, o.target]), [['a', 'attack', 'x']]);
  const w = setStanding(s, 0, 'a', {withdrawAt: 25}); unit(w, 'a').count = 28; locate(w, 'a', 4, 5);
  const o = standingOrders(w, 0)[0]; assert.equal(o.kind, 'move'); assert.ok(o.x < 4, 'falls back toward its own edge');
  const view = tacticalView(t, 1); assert.equal(view.units.find(u => u.id === 'a').standing, undefined, 'enemy standing orders are hidden');
  // Pursuit: the same rout, once chased and once let go.
  const rout = pursue => { let q = start(createBattle({seed: 'chase', sides: [[{id: 'h', type: 'cavalry', count: 40}], [{id: 'r', type: 'infantry', count: 40}]]})); if (!pursue) q = setStanding(q, 0, 'h', {pursue: false}); locate(q, 'h', 6, 5); locate(q, 'r', 8, 5); unit(q, 'r').routed = true; return resolveTurn(q, 1, [], []); };
  assert.ok(report(rout(true))[1].captured > report(rout(false))[1].captured); conserved(rout(false));
});

test('supply: a hungry host starts tired and low, and a starving one loses heart every turn', () => {
  const sides = [[{id: 'a', type: 'infantry', count: 40}], [{id: 'x', type: 'infantry', count: 40}]];
  const fed = createBattle({seed: 'food', sides}), hungry = createBattle({seed: 'food', sides, supply: [10, 100]});
  assert.ok(unit(hungry, 'a').fatigue > unit(fed, 'a').fatigue && unit(hungry, 'a').morale < unit(fed, 'a').morale);
  assert.equal(unit(hungry, 'x').morale, unit(fed, 'x').morale);
  let s = start(hungry); locate(s, 'a', 1, 1); locate(s, 'x', 16, 10); const m0 = unit(s, 'a').morale; s = resolveTurn(s, 1, [], []); s = resolveTurn(s, 2, [], []);
  assert.ok(unit(s, 'a').morale < m0 + 2, 'no recovery while starving'); assert.equal(tacticalView(s, 0).supply, 10);
});

test('the view carries what the screen needs and nothing hidden: siege, river, kit, own standing orders', () => {
  const s = deploy(deploy(siegeOf(60, true), 1, aiDeployment(siegeOf(60, true), 1)), 0, []);
  const v = tacticalView(s, 0); assert.equal(v.siege.gate.hp, 60); assert.equal(v.siege.attacker, true); assert.deepEqual(v.zone, [0, 3]);
  const d = tacticalView(s, 1); assert.deepEqual(d.zone, [WALL_X, WIDTH - 1]); assert.ok(!JSON.stringify(v).includes(s.seed));
  const r = tacticalView(start(createBattle({seed: 'rv', terrainKind: 'river', sides: [[{id: 'a', type: 'infantry', count: 9, kit: {tier: 'good'}}], [{id: 'x', type: 'archers', count: 9}]]})), 0);
  assert.equal(r.river.crossings.length, 3); assert.equal(r.units.find(u => u.id === 'a').kit.tier, 'good'); assert.equal(r.units.find(u => u.id === 'a').kind, 'infantry');
});
