// Deterministic tactical field battle: pure functions, no world access, no clock, no Math.random.
// Ported from Rowan's prototype (branch rowan-tactical-battlefield, 785942f and 6c4768a): grid, terrain move
// costs, facing and rear attacks, brace against horse, mounted charge, archer ammunition and woods line of
// sight, bounded command aura, one-use rally, morale shock, simultaneous resolution and AI standing orders.
// Extended for the live game (tactical/encounter.js owns the world side): terrain from the real place,
// deployment with a held reserve, battle formations, reinforcements arriving from real nearby forces, routing
// flight and pursuit, side-wide retreat and surrender, captures, explicit personal combat between named
// people, and fog over hidden enemy formations. The seed is server-only; clients see tacticalView(), never it.
export const WIDTH = 18, HEIGHT = 12, MAX_TURNS = 24, DEPLOY_DEPTH = 4;
export const TYPES = {
  levy: {speed: 2, power: 1, range: 1, armor: 1},
  infantry: {speed: 2, power: 1.2, range: 1, armor: 1.25},
  spearmen: {speed: 2, power: 1.1, range: 1, armor: 1.15},
  archers: {speed: 2, power: .8, range: 5, armor: .75},
  cavalry: {speed: 4, power: 1.6, range: 1, armor: 1.1},
  lightCavalry: {speed: 5, power: 1.3, range: 1, armor: .9},
  crossbow: {speed: 2, power: 1.15, range: 4, armor: .85},
  guard: {speed: 2, power: 1.4, range: 1, armor: 1.4},
  engineer: {speed: 2, power: .65, range: 1, armor: .85},
};
// Battle formations. att multiplies damage dealt, def multiplies damage taken, missile multiplies arrow damage taken.
export const FORMATIONS = {
  line: {att: 1, def: 1, missile: 1, types: Object.keys(TYPES)},
  shieldwall: {att: .8, def: .7, missile: .75, still: true, types: ['levy', 'infantry', 'spearmen', 'guard']},
  wedge: {att: 1.25, def: 1.2, missile: 1.1, types: ['infantry', 'cavalry', 'lightCavalry', 'guard']},
  loose: {att: .9, def: 1.1, missile: .6, types: ['archers', 'crossbow', 'levy', 'lightCavalry', 'engineer']},
};
const ORDER_KINDS = ['hold', 'move', 'attack', 'brace', 'rest', 'withdraw', 'rally', 'reform', 'charge', 'form', 'commit'];
const SIDE_ORDERS = ['retreat', 'surrender'];
const IMPASSABLE = new Set(['river', 'water']);
const SLOW = new Set(['hill', 'woods', 'rough', 'ford', 'marsh']);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => y * WIDTH + x;
const valid = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
export const active = u => u.count > 0 && !u.routed && !u.withdrawn && !u.offField;
const onField = u => u.count > 0 && !u.withdrawn && !u.offField;
const mounted = u => ['cavalry', 'lightCavalry'].includes(u.type);
const ranged = u => ['archers', 'crossbow'].includes(u.type);
const check = (c, m) => { if (!c) throw Error(m); };
export function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
export const inZone = (side, x) => side === 0 ? x < DEPLOY_DEPTH : x >= WIDTH - DEPLOY_DEPTH;
const edgeX = side => side === 0 ? 0 : WIDTH - 1;

// Terrain follows the real place's landform (geography.js terrain): mountains give ridges and broken ground,
// forest gives woodland, a river place a river with two fords, coast a shoreline, farmland hedged fields.
export function terrain(seed = 'field', kind = 'plains') {
  return Array.from({length: WIDTH * HEIGHT}, (_, i) => {
    const x = i % WIDTH, y = Math.floor(i / WIDTH), n = hash(seed + ':' + x + ':' + y), m = hash(seed + ':m:' + Math.floor(x / 3) + ':' + Math.floor(y / 3));
    if (kind === 'river') { const river = 9 + Math.round(Math.sin(y * .7)); if (x === river) return [3, 8].includes(y) ? 'ford' : 'river'; if (Math.abs(x - river) === 1 && n > .7) return 'marsh'; }
    if (kind === 'coast' && y <= (n > .5 ? 1 : 0)) return 'water';
    const middle = x >= DEPLOY_DEPTH && x < WIDTH - DEPLOY_DEPTH;
    if (kind === 'mountains') return m > .55 && n > .2 ? 'hill' : n > .78 ? 'rough' : middle && m < .12 ? 'woods' : 'plain';
    if (kind === 'forest') return (m > .4 && n > .25) || n > .9 ? 'woods' : n < .08 ? 'rough' : 'plain';
    if (kind === 'farmland') return y % 4 === 3 && n > .35 && middle ? 'rough' : m > .85 && n > .5 ? 'woods' : 'plain';
    if (kind === 'coast') return n > .9 ? 'rough' : m > .8 && n > .4 ? 'hill' : 'plain';
    // plains and river banks: Rowan's original mix of a hill line, a wood and scattered rough ground
    return x > 2 && x < 7 && y < 5 && n > .33 ? 'hill' : x > 10 && y > 6 && n > .25 ? 'woods' : n > .85 ? 'rough' : 'plain';
  });
}
const passable = (s, x, y) => valid(x, y) && !IMPASSABLE.has(s.terrain[key(x, y)]);
const occupiedBy = (s, x, y, except) => s.units.some(u => u !== except && onField(u) && u.x === x && u.y === y);
function freeCell(s, side, prefer, test = (x) => inZone(side, x)) {
  const cells = [];
  for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) if (test(x) && passable(s, x, y) && !occupiedBy(s, x, y)) cells.push({x, y});
  cells.sort((a, b) => dist(a, prefer) - dist(b, prefer) || a.y - b.y || a.x - b.x);
  return cells[0] ?? null;
}

// sides: two arrays of groups {id, name, type, sourceType, owner, count, morale, experience, commander, officer, arrives}.
// `arrives` marks reinforcements from nearby real forces: they join at their own edge on that turn.
export function createBattle({seed = 'field', terrainKind = 'plains', sides, weather = 'clear', battleId = null, place = null}) {
  check(Array.isArray(sides) && sides.length === 2, 'two sides required');
  const s = {version: 3, battleId, seed: String(seed), place, terrainKind, weather: ['clear', 'rain', 'snow', 'fog'].includes(weather) ? weather : 'clear',
    terrain: terrain(seed, terrainKind), turn: 1, status: 'deployment', deployed: [false, false], winner: null, outcome: null, units: [], log: []};
  const ids = new Set();
  for (let side = 0; side < 2; side++) {
    const groups = sides[side];
    check(Array.isArray(groups) && groups.length > 0 && groups.length <= 12, '1–12 formations per side');
    check(groups.filter(g => g.commander).length <= 1, 'one commander per side');
    let placed = 0;
    for (const g of groups) {
      check(typeof g.id === 'string' && g.id.length > 0 && !ids.has(g.id) && Object.hasOwn(TYPES, g.type) && Number.isSafeInteger(g.count) && g.count > 0 && g.count <= 100000, 'invalid formation');
      ids.add(g.id);
      const late = Number.isSafeInteger(g.arrives) && g.arrives > 1;
      const u = {id: g.id, name: String(g.name ?? g.type).slice(0, 80), side, type: g.type, sourceType: g.sourceType ?? g.type, owner: g.owner ?? null,
        x: -1, y: -1, count: g.count, initial: g.count, fallen: 0, captured: 0, morale: clamp(Number.isFinite(g.morale) ? g.morale : 75, 0, 100), fatigue: 0,
        experience: clamp(Number.isFinite(g.experience) ? g.experience : 0, 0, 100), routed: false, withdrawn: false, offField: late, reserve: false, arrives: late ? g.arrives : null,
        stance: 'hold', formation: 'line', facing: side ? [-1, 0] : [1, 0], ammo: ranged(g) ? 8 : 0,
        commander: g.commander ? structuredClone(g.commander) : null, officer: g.officer ? structuredClone(g.officer) : null, rallyUsed: false};
      s.units.push(u);
      if (!late) { const want = {x: side ? WIDTH - 2 - Math.floor(placed / 6) : 1 + Math.floor(placed / 6), y: 1 + (placed % 6) * 2}; const c = freeCell(s, side, want); check(c, 'no room to deploy'); u.x = c.x; u.y = c.y; placed++; }
    }
    check(placed > 0, 'a side needs formations on the field');
  }
  return s;
}

// Deployment: the side places its formations in its own zone and may hold up to half of them in reserve.
export function validateDeployment(s, side, placements) {
  check(s.status === 'deployment' && [0, 1].includes(side) && !s.deployed[side] && Array.isArray(placements) && placements.length <= 12, 'deployment unavailable');
  const mine = s.units.filter(u => u.side === side && !u.arrives), seen = new Set(), cells = new Set();
  for (const p of placements) {
    check(p && typeof p === 'object' && typeof p.unit === 'string' && !seen.has(p.unit), 'duplicate or invalid placement'); seen.add(p.unit);
    check(mine.some(u => u.id === p.unit), 'formation unavailable');
    if (p.reserve === true) continue;
    check(valid(p.x, p.y) && inZone(side, p.x) && passable(s, p.x, p.y), 'place formations inside your deployment zone, on open ground');
    check(!cells.has(key(p.x, p.y)), 'two formations cannot share ground'); cells.add(key(p.x, p.y));
  }
  const reserves = placements.filter(p => p.reserve === true).length;
  check(reserves <= Math.floor(mine.length / 2), 'at most half your formations may stand in reserve');
  check(reserves < mine.length, 'keep at least one formation on the field');
  return true;
}
export function deploy(state, side, placements) {
  validateDeployment(state, side, placements);
  const s = structuredClone(state), byId = new Map(placements.map(p => [p.unit, p]));
  // Clear the side's ground first so formations may swap places.
  const mine = s.units.filter(u => u.side === side && !u.arrives);
  for (const u of mine) { const p = byId.get(u.id); if (p) { u.x = -1; u.y = -1; } }
  for (const u of mine) { const p = byId.get(u.id); if (!p) continue; if (p.reserve === true) { u.reserve = true; u.offField = true; } else { u.reserve = false; u.offField = false; u.x = p.x; u.y = p.y; } }
  // Anyone left on a now-occupied cell (unlisted formations) moves to the nearest free cell of the zone.
  for (const u of mine) if (!u.offField && s.units.some(v => v !== u && onField(v) && v.x === u.x && v.y === u.y)) { const c = freeCell(s, side, u); u.x = c.x; u.y = c.y; }
  s.deployed[side] = true;
  if (s.deployed[0] && s.deployed[1]) s.status = 'active';
  return s;
}
// AI deployment: archers forward, cavalry on the wings, the weakest foot (levy first) held in reserve when the
// host is large enough to spare it.
export function aiDeployment(s, side) {
  const mine = s.units.filter(u => u.side === side && !u.arrives).sort((a, b) => a.id.localeCompare(b.id));
  const out = [], used = new Set(), front = side ? WIDTH - DEPLOY_DEPTH : DEPLOY_DEPTH - 1, back = side ? WIDTH - 2 : 1;
  const reserve = mine.length >= 4 ? [...mine].sort((a, b) => (a.type === 'levy' ? 0 : 1) - (b.type === 'levy' ? 0 : 1) || a.count - b.count || a.id.localeCompare(b.id))[0] : null;
  let wing = 0, line = 0;
  for (const u of mine) {
    if (u === reserve) { out.push({unit: u.id, reserve: true}); continue; }
    const want = ranged(u) ? {x: front, y: 3 + (line++ % 6)} : mounted(u) ? {x: back, y: wing++ % 2 ? HEIGHT - 2 : 1} : {x: side ? front + 1 : front - 1, y: 2 + (line++ % 8)};
    let best = null;
    for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) if (inZone(side, x) && passable(s, x, y) && !used.has(key(x, y)) && (!best || dist({x, y}, want) < dist(best, want))) best = {x, y};
    used.add(key(best.x, best.y)); out.push({unit: u.id, x: best.x, y: best.y});
  }
  return out;
}

export function reachable(s, id) {
  const u = s.units.find(x => x.id === id); if (!u || !active(u)) return [];
  const budget = Math.max(1, TYPES[u.type].speed - (u.fatigue >= 70 ? 1 : 0) - (s.weather === 'snow' ? 1 : 0));
  const occupied = new Set(s.units.filter(v => onField(v) && v.id !== id).map(v => key(v.x, v.y)));
  const found = new Map([[key(u.x, u.y), 0]]), queue = [[u.x, u.y, 0]];
  while (queue.length) {
    const [x, y, c] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (!valid(nx, ny)) continue;
      const k = key(nx, ny), t = s.terrain[k]; if (IMPASSABLE.has(t) || occupied.has(k)) continue;
      const next = c + (SLOW.has(t) ? 2 : 1) + (s.weather === 'rain' && ['rough', 'ford', 'marsh'].includes(t) ? 1 : 0);
      if (next <= budget && next < (found.get(k) ?? Infinity)) { found.set(k, next); queue.push([nx, ny, next]); }
    }
  }
  return [...found].filter(([k]) => k !== key(u.x, u.y)).map(([k, cost]) => ({x: k % WIDTH, y: Math.floor(k / WIDTH), cost}));
}
function range(s, u) { return ranged(u) && ['rain', 'fog'].includes(s.weather) ? 3 : TYPES[u.type].range; }
function face(u, t) { const dx = t.x - u.x, dy = t.y - u.y; return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; }
function lineOfSight(s, u, t) {
  if (!ranged(u)) return true;
  const steps = Math.max(Math.abs(u.x - t.x), Math.abs(u.y - t.y));
  for (let n = 1; n < steps; n++) { const x = Math.round(u.x + (t.x - u.x) * n / steps), y = Math.round(u.y + (t.y - u.y) * n / steps); if (s.terrain[key(x, y)] === 'woods') return false; }
  return true;
}
function canAttack(s, u, t) { return onField(t) && dist(u, t) <= (ranged(u) && u.ammo === 0 ? 1 : range(s, u)) && lineOfSight(s, u, t); }
export function attackTargets(s, id) { const u = s.units.find(v => v.id === id); return !u || !active(u) ? [] : s.units.filter(t => active(t) && t.side !== u.side && canAttack(s, u, t)).map(t => t.id); }
function rallyTargets(s, u) { return s.units.filter(t => t.side === u.side && t.id !== u.id && onField(t) && t.routed && dist(u, t) <= 3 && t.count > t.initial * .2); }
export function rallyOptions(s, id) { const u = s.units.find(v => v.id === id); return u && active(u) && u.commander && !u.rallyUsed ? rallyTargets(s, u).map(t => t.id) : []; }
export function commitCells(s, side) { const out = []; const x = edgeX(side); for (let y = 0; y < HEIGHT; y++) if (passable(s, x, y) && !occupiedBy(s, x, y)) out.push({x, y}); return out; }
// Leadership: a commander within three cells lifts a formation's blows, bounded; earned deeds add a little.
function commanderAura(s, u) { const c = s.units.find(v => v.side === u.side && v.commander && active(v) && dist(v, u) <= 3); return c ? 1 + Math.min(.14, (c.commander.leadership ?? 50) * .001 + Math.min(8, c.commander.heroicDeeds ?? 0) * .005) : 1; }
const formationOf = u => FORMATIONS[u.formation] ?? FORMATIONS.line;

export function validateOrders(s, side, orders) {
  check(s.status === 'active' && [0, 1].includes(side) && Array.isArray(orders) && orders.length <= 12, 'invalid turn');
  if (orders.some(o => SIDE_ORDERS.includes(o?.kind))) { check(orders.length === 1, 'a retreat or surrender is the only order that turn'); return true; }
  const seen = new Set();
  for (const o of orders) {
    check(o && typeof o === 'object' && typeof o.unit === 'string' && !seen.has(o.unit), 'duplicate or invalid order'); seen.add(o.unit);
    check(ORDER_KINDS.includes(o.kind), 'unknown order');
    const u = s.units.find(v => v.id === o.unit);
    if (o.kind === 'commit') { check(u && u.side === side && u.reserve && u.offField && u.count > 0, 'no reserve to commit'); check(valid(o.x, o.y) && o.x === edgeX(side) && passable(s, o.x, o.y) && !occupiedBy(s, o.x, o.y), 'reserves enter at your own edge on open ground'); continue; }
    check(u && u.side === side && active(u), 'formation unavailable');
    if (o.kind === 'charge') { const t = s.units.find(v => v.id === o.target); check(mounted(u) && u.fatigue < 70 && t && t.side !== u.side && active(t) && dist(u, t) >= 2 && dist(o, t) === 1 && reachable(s, u.id).some(p => p.x === o.x && p.y === o.y) && ['plain', 'hill'].includes(s.terrain[key(o.x, o.y)]), 'charge unavailable'); }
    if (o.kind === 'move') { check(!formationOf(u).still, 'a shield wall cannot march: re-form first'); check(reachable(s, u.id).some(p => p.x === o.x && p.y === o.y), 'destination unreachable'); }
    if (o.kind === 'attack') { const t = s.units.find(v => v.id === o.target); check(t && active(t) && t.side !== u.side && canAttack(s, u, t), 'target out of range or obscured'); }
    if (o.kind === 'brace') check(!ranged(u) && !mounted(u), 'formation cannot brace');
    if (o.kind === 'rally') check(rallyOptions(s, u.id).includes(o.target), 'rally unavailable');
    if (o.kind === 'reform') check(Array.isArray(o.facing) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(f => f[0] === o.facing[0] && f[1] === o.facing[1]), 'invalid facing');
    if (o.kind === 'form') check(Object.hasOwn(FORMATIONS, o.formation) && FORMATIONS[o.formation].types.includes(u.type), 'that formation does not suit these troops');
    if (o.kind === 'withdraw') check(u.side === 0 ? u.x <= 1 : u.x >= WIDTH - 2, 'withdraw at own edge');
  }
  return true;
}

const strength = (s, side) => s.units.filter(u => u.side === side && (active(u) || (u.reserve && u.offField && u.count > 0))).reduce((n, u) => n + u.count, 0);
function capture(u, n, events, why) { n = Math.min(u.count, Math.max(0, n)); if (!n) return 0; u.count -= n; u.captured += n; events.push(u.name + ': ' + n + ' taken prisoner' + (why ? ' ' + why : '')); return n; }
// End of battle: the loser's broken formations still on the field are run down, more surely by horsemen;
// reinforcements that never arrived simply turn back. The winner's routed men rejoin.
function finish(s, winner, outcome, events, actions) {
  s.status = 'resolved'; s.winner = winner; s.outcome = outcome;
  const chasers = side => s.units.some(u => u.side === side && active(u) && mounted(u));
  for (const u of s.units) {
    if (u.offField && u.arrives && u.count > 0) { u.withdrawn = true; continue; }
    if (u.count <= 0 || u.withdrawn) continue;
    if (winner !== null && u.side !== winner && u.routed && !u.offField) { const rate = chasers(winner) ? .5 : .3; capture(u, Math.round(u.count * rate), events, 'in the pursuit'); }
    if (u.side === winner) u.routed = false;
  }
  const initial = side => s.units.filter(u => u.side === side).reduce((n, u) => n + u.initial, 0);
  if (winner !== null) { const c = s.units.find(u => u.side === winner && u.commander); if (c && initial(winner) <= initial(1 - winner) * .7) actions.push({kind: 'victory-against-odds', commander: c.commander.id, ratio: Math.round(100 * initial(winner) / Math.max(1, initial(1 - winner))) / 100}); }
}

export function resolveTurn(state, turn, ordersA, ordersB) {
  check(state.status === 'active', 'battle is not under way'); check(turn === state.turn, 'stale turn');
  validateOrders(state, 0, ordersA); validateOrders(state, 1, ordersB);
  const s = structuredClone(state), events = [], actions = [], sideOrder = [ordersA, ordersB].map(os => os.find(o => SIDE_ORDERS.includes(o.kind))?.kind ?? null);
  const done = () => { s.log.push({turn, events, actions}); s.turn++; return s; };
  // Surrender: every man of the side still in the fight is taken; both surrendering is a mutual stand-down.
  if (sideOrder.includes('surrender')) {
    if (sideOrder[0] === 'surrender' && sideOrder[1] === 'surrender') { events.push('Both hosts laid down their arms and parted'); finish(s, null, 'stand-down', events, actions); return done(); }
    const side = sideOrder[0] === 'surrender' ? 0 : 1;
    for (const u of s.units.filter(u => u.side === side && u.count > 0 && !u.withdrawn && !(u.arrives && u.offField))) capture(u, u.count, events, 'in surrender');
    for (const u of s.units.filter(u => u.side === side && u.commander)) actions.push({kind: 'surrendered', commander: u.commander.id});
    events.push((side === 0 ? 'The first host' : 'The second host') + ' surrendered');
    finish(s, 1 - side, 'surrender', events, actions); return done();
  }
  // Retreat: the whole host leaves the field; formations in contact lose men to the pursuit.
  if (sideOrder.includes('retreat')) {
    for (const side of [0, 1]) {
      if (sideOrder[side] !== 'retreat') continue;
      for (const u of s.units.filter(u => u.side === side && onField(u))) {
        const horse = s.units.some(e => e.side !== side && active(e) && mounted(e) && dist(e, u) <= 2), near = s.units.some(e => e.side !== side && active(e) && dist(e, u) <= 1);
        if (horse || near) capture(u, Math.max(1, Math.round(u.count * (horse ? .15 : .1))), events, 'covering the retreat');
        if (u.count > 0) u.withdrawn = true;
      }
      for (const u of s.units.filter(u => u.side === side && u.offField && u.count > 0)) u.withdrawn = true;
      events.push((side === 0 ? 'The first host' : 'The second host') + ' sounded the retreat');
    }
    const both = sideOrder[0] === 'retreat' && sideOrder[1] === 'retreat';
    const winner = both ? null : sideOrder[0] === 'retreat' ? 1 : 0;
    finish(s, winner !== null && strength(s, winner) > 0 ? winner : null, 'retreat', events, actions); return done();
  }
  // Reinforcements from nearby forces reach their own edge.
  for (const u of s.units.filter(u => u.offField && u.arrives && u.arrives <= turn && u.count > 0 && !u.withdrawn)) {
    const c = freeCell(s, u.side, {x: edgeX(u.side), y: Math.floor(HEIGHT / 2)}, x => x === edgeX(u.side) || x === (u.side ? WIDTH - 2 : 1));
    if (!c) continue; u.x = c.x; u.y = c.y; u.offField = false; u.arrives = null; events.push(u.name + ' arrived to reinforce');
  }
  const orders = new Map([...ordersA, ...ordersB].map(o => [o.unit, o])), moves = new Map();
  for (const u of s.units.filter(u => u.reserve && u.offField && u.count > 0)) {
    const o = orders.get(u.id); if (o?.kind !== 'commit') continue;
    if (occupiedBy(s, o.x, o.y)) { events.push(u.name + ' could not enter: the ground was taken'); continue; }
    u.x = o.x; u.y = o.y; u.offField = false; u.reserve = false; u.stance = 'commit'; events.push(u.name + ' committed from reserve');
  }
  for (const u of s.units.filter(active)) {
    const o = orders.get(u.id) ?? {kind: 'hold'}; if (o.kind === 'commit') continue; u.stance = o.kind;
    if (o.kind === 'move' || o.kind === 'charge') { const k = key(o.x, o.y); moves.set(k, [...(moves.get(k) ?? []), u]); }
    else if (o.kind === 'withdraw') { u.withdrawn = true; events.push(u.name + ' withdrew'); }
    else if (o.kind === 'reform') { u.facing = [...o.facing]; u.fatigue = Math.max(0, u.fatigue - 5); }
    else if (o.kind === 'form') { u.formation = o.formation; u.fatigue = Math.max(0, u.fatigue - 3); events.push(u.name + ' formed ' + (o.formation === 'line' ? 'a line' : o.formation === 'loose' ? 'loose order' : 'a ' + o.formation)); }
    else if (o.kind === 'rally') { const t = s.units.find(v => v.id === o.target); if (!t.routed) continue; t.routed = false; t.morale = Math.max(t.morale, 30 + Math.min(15, u.commander.heroicDeeds ?? 0)); u.rallyUsed = true; events.push(u.commander.name + ' rallied ' + t.name); actions.push({kind: 'participation', commander: u.commander.id, formation: u.id}, {kind: 'heroic-rally', commander: u.commander.id, target: t.id}); }
    else if (o.kind === 'rest') { u.fatigue = Math.max(0, u.fatigue - 18); u.morale = Math.min(100, u.morale + 3); }
    else if (o.kind === 'hold' || o.kind === 'brace') u.fatigue = Math.max(0, u.fatigue - 5);
  }
  const moved = new Set();
  for (const [k, us] of moves) {
    if (occupiedBy(s, k % WIDTH, Math.floor(k / WIDTH))) { events.push('Contested ground: formations held'); continue; }
    // Two formations making for the same ground: the swifter, then the steadier, then the luckier takes it.
    const u = [...us].sort((a, b) => TYPES[b.type].speed - TYPES[a.type].speed || b.morale - a.morale || hash(s.seed + ':ground:' + turn + ':' + a.id) - hash(s.seed + ':ground:' + turn + ':' + b.id))[0];
    if (us.length > 1) events.push(u.name + ' took the contested ground');
    const destination = {x: k % WIDTH, y: Math.floor(k / WIDTH)};
    u.facing = face(u, destination); u.x = destination.x; u.y = destination.y; u.fatigue = clamp(u.fatigue + 8, 0, 100); moved.add(u.id);
    if (u.formation === 'shieldwall' || (u.formation === 'loose' && !ranged(u))) u.formation = 'line';
  }
  const damage = new Map(), combatFacing = new Map(s.units.map(u => [u.id, [...u.facing]])), melee = [];
  for (const u of s.units.filter(active)) {
    const o = orders.get(u.id); if (o?.kind !== 'attack' && !(o?.kind === 'charge' && moved.has(u.id))) continue;
    const t = s.units.find(v => v.id === o.target); if (!active(t) || !canAttack(s, u, t)) { events.push(u.name + ' lost its target'); continue; }
    const direction = face(t, u), front = direction[0] * combatFacing.get(t.id)[0] + direction[1] * combatFacing.get(t.id)[1], flank = front < 0 ? 1.35 : front === 0 ? 1.15 : 1;
    u.facing = face(u, t); const shot = ranged(u) && dist(u, t) > 1; if (ranged(u) && u.ammo > 0) u.ammo--;
    if (u.commander) actions.push({kind: 'participation', commander: u.commander.id, formation: u.id});
    if (t.commander) actions.push({kind: 'participation', commander: t.commander.id, formation: t.id});
    const ground = s.terrain[key(t.x, t.y)], cover = ground === 'woods' && ranged(u) ? .55 : ground === 'hill' ? .85 : ground === 'marsh' ? 1.1 : 1;
    const counter = mounted(u) && t.type === 'spearmen' && t.stance === 'brace' && front > 0 ? .42 : 1;
    const guard = t.stance === 'brace' && front > 0 ? .65 : 1, tired = 1 - u.fatigue / 150, spirit = .5 + u.morale / 150;
    const charge = o.kind === 'charge' ? (t.type === 'spearmen' && t.stance === 'brace' && front > 0 ? .65 : 1.35) : 1;
    const shape = formationOf(u).att * (front > 0 ? (shot ? formationOf(t).missile : formationOf(t).def) : 1);
    const loss = Math.max(1, Math.round(u.count * .15 * TYPES[u.type].power / TYPES[t.type].armor * cover * counter * guard * tired * spirit * flank * charge * shape * commanderAura(s, u) * (1 + u.experience / 200) * (.85 + .3 * hash(s.seed + ':' + turn + ':' + u.id + ':' + t.id))));
    damage.set(t.id, (damage.get(t.id) ?? 0) + loss); u.fatigue = clamp(u.fatigue + 12, 0, 100);
    events.push(u.name + (o.kind === 'charge' ? ' charged ' : shot ? ' loosed on ' : ' engaged ') + t.name);
    if (!shot) melee.push([u, t]);
  }
  // Personal combat: when formations led by named people meet hand to hand, those people may cross blades.
  // This is the only source of personal kills and defeats (Rowan's rule: never credit kills from formation losses).
  const fought = new Set();
  for (const [u, t] of melee) {
    const a = u.commander ?? u.officer, b = t.commander ?? t.officer; if (!a || !b || fought.has(a.id) || fought.has(b.id)) continue;
    if (hash(s.seed + ':duel:' + turn + ':' + a.id + ':' + b.id) > .35) continue;
    fought.add(a.id); fought.add(b.id);
    const skill = p => 50 + (p.leadership ?? 50) * .3 + Math.min(10, p.heroicDeeds ?? 0) * 2 + (p.mounted ? 8 : 0) + (p.protection ?? 0);
    const roll = hash(s.seed + ':duel-roll:' + turn + ':' + a.id + ':' + b.id), aWins = roll < skill(a) / (skill(a) + skill(b));
    const [winner, loser, wu] = aWins ? [a, b, u] : [b, a, t], severity = Math.round(15 + 70 * hash(s.seed + ':duel-wound:' + turn + ':' + loser.id));
    actions.push({kind: 'personal-combat', winner: winner.id, loser: loser.id, severity, weapon: winner.weapon ?? null, formation: wu.id, turn});
    events.push(winner.name + ' bested ' + loser.name + ' in single combat');
  }
  const newRouts = [];
  for (const u of s.units) {
    const n = Math.min(u.count, damage.get(u.id) ?? 0); if (!n) continue;
    // A steady commander nearby blunts the shock of losses (leadership 50: x0.8, 90: x0.64).
    const lead = s.units.find(v => v.side === u.side && v.commander && active(v) && dist(v, u) <= 3)?.commander, steady = lead ? 1 - (lead.leadership ?? 50) / 250 : 1;
    u.count -= n; u.fallen += n; u.morale = clamp(u.morale - Math.ceil(75 * steady * n / Math.max(1, u.count + n)), 0, 100); events.push(u.name + ' lost ' + n);
    if (u.count > 0 && !u.routed && (u.morale <= 28 || u.count <= u.initial * .25)) { u.routed = true; newRouts.push(u); events.push(u.name + ' broke formation'); }
  }
  for (const r of newRouts) for (const u of s.units.filter(v => v.side === r.side && active(v) && dist(v, r) <= 2)) u.morale = Math.max(0, u.morale - (r.commander ? 12 : 5));
  // Leadership steadies nearby formations (more for an abler commander).
  for (const u of s.units.filter(active)) { const c = s.units.find(v => v.side === u.side && v.commander && active(v) && dist(v, u) <= 3); if (c && u.morale < 90) u.morale = Math.min(90, u.morale + 1 + Math.round((c.commander.leadership ?? 50) / 30)); }
  // Army cohesion: once a host has lost a third of its men (fallen, taken, broken or fled), every formation
  // still standing feels it, and worse past half. This is what turns attrition into a rout before nightfall.
  for (const side of [0, 1]) {
    const us = s.units.filter(u => u.side === side && !(u.arrives && u.offField)), initial = us.reduce((n, u) => n + u.initial, 0);
    const gone = us.reduce((n, u) => n + u.fallen + u.captured + (u.routed || (u.withdrawn && !u.offField) ? u.count : 0), 0) / Math.max(1, initial);
    const lost = s.units.some(u => u.side === side && u.commander && !active(u) && !u.offField);
    const drain = (gone >= .5 ? 8 : gone >= .33 ? 4 : 0) + (lost ? 3 : 0);
    if (drain) for (const u of s.units.filter(u => u.side === side && active(u))) { u.morale = Math.max(0, u.morale - drain); if (u.morale <= 28) { u.routed = true; events.push(u.name + ' lost heart and broke'); } }
  }
  // Broken formations flee toward their own edge; those caught by an adjacent enemy lose men as prisoners.
  for (const u of s.units.filter(u => onField(u) && u.routed && !newRouts.includes(u))) {
    if (s.units.some(e => e.side !== u.side && active(e) && dist(e, u) <= 1)) capture(u, Math.max(1, Math.round(u.count * .1)), events, 'as they fled');
    if (u.count <= 0) continue;
    const home = edgeX(u.side);
    if (u.x === home) { u.withdrawn = true; events.push(u.name + ' fled the field'); continue; }
    for (let step = 0; step < 2; step++) { const nx = u.x + (u.side ? 1 : -1); if (passable(s, nx, u.y) && !occupiedBy(s, nx, u.y, u)) u.x = nx; }
  }
  // A side whose field formations are all gone commits its reserves at once.
  for (const side of [0, 1]) if (!s.units.some(u => u.side === side && active(u))) for (const u of s.units.filter(u => u.side === side && u.reserve && u.offField && u.count > 0)) { const c = commitCells(s, side)[0]; if (!c) break; u.x = c.x; u.y = c.y; u.offField = false; u.reserve = false; events.push(u.name + ' marched up from reserve'); }
  const str = [strength(s, 0), strength(s, 1)];
  if (str.includes(0)) finish(s, str[0] === str[1] ? null : str[0] > 0 ? 0 : 1, 'field', events, actions);
  else if (turn >= MAX_TURNS) {
    // At nightfall a host that still clearly outnumbers the other holds the field; otherwise both draw off.
    const hold = str[0] >= str[1] * 1.25 ? 0 : str[1] >= str[0] * 1.25 ? 1 : null;
    events.push(hold === null ? 'Night fell on an undecided field; both hosts drew off' : 'Night fell; ' + (hold === 0 ? 'the first' : 'the second') + ' host held the field');
    if (hold !== null) for (const u of s.units.filter(u => u.side !== hold && (onField(u) || u.offField) && u.count > 0 && !u.routed)) u.withdrawn = true;
    for (const u of s.units.filter(u => u.side === hold && u.offField)) u.withdrawn = true;
    if (hold === null) for (const u of s.units) if (onField(u) || u.offField) u.withdrawn = true;
    finish(s, hold, 'nightfall', events, actions);
  }
  return done();
}

export function aiOrders(s, side) {
  const enemies = s.units.filter(u => u.side !== side && active(u)), mine = s.units.filter(u => u.side === side && active(u)), used = new Set();
  const own = strength(s, side), foe = strength(s, 1 - side);
  if (s.turn >= 3 && own < foe * .12) return [{kind: 'surrender'}];
  if (s.turn >= 3 && own < foe * .45) return [{kind: 'retreat'}];
  const out = mine.map(u => {
    const t = [...enemies].sort((a, b) => dist(u, a) - dist(u, b) || a.id.localeCompare(b.id))[0];
    if (!t) return {unit: u.id, kind: 'hold'};
    const rally = rallyOptions(s, u.id)[0]; if (rally) return {unit: u.id, kind: 'rally', target: rally};
    if (canAttack(s, u, t)) return {unit: u.id, kind: 'attack', target: t.id};
    if (u.fatigue >= 75) return {unit: u.id, kind: 'rest'};
    if (u.type === 'spearmen' && enemies.some(e => mounted(e) && dist(e, u) <= 4)) return {unit: u.id, kind: 'brace'};
    if (mounted(u) && u.formation !== 'wedge' && dist(u, t) <= 7) return {unit: u.id, kind: 'form', formation: 'wedge'};
    const p = reachable(s, u.id).filter(p => !used.has(key(p.x, p.y))).sort((a, b) => dist(a, t) - dist(b, t) || a.cost - b.cost)[0];
    if (p && dist(p, t) < dist(u, t)) { used.add(key(p.x, p.y)); return {unit: u.id, kind: 'move', x: p.x, y: p.y}; }
    return {unit: u.id, kind: 'hold'};
  });
  const reserve = s.units.find(u => u.side === side && u.reserve && u.offField && u.count > 0);
  if (reserve && (s.turn >= 4 || s.units.some(u => u.side === side && u.routed))) { const c = commitCells(s, side)[0]; if (c) out.push({unit: reserve.id, kind: 'commit', x: c.x, y: c.y}); }
  return out;
}

// Per side: initial = survivors + fallen + captured, always.
export function report(s) {
  return [0, 1].map(side => { const us = s.units.filter(u => u.side === side), sum = f => us.reduce((n, u) => n + f(u), 0);
    return {side, initial: sum(u => u.initial), survivors: sum(u => u.count), fallen: sum(u => u.fallen), captured: sum(u => u.captured), losses: sum(u => u.initial - u.count)}; });
}

// What one side may see: its own formations fully; enemy formations on open ground or in contact; never the
// enemy's reserve or approaching reinforcements, and never the seed.
export function tacticalView(s, side) {
  const mine = s.units.filter(u => u.side === side && onField(u));
  const near = (u, r) => mine.some(m => dist(m, u) <= r);
  const seen = u => u.side === side || s.status === 'resolved' || (onField(u) && (near(u, 2) || (s.weather !== 'fog' && s.terrain[key(u.x, u.y)] !== 'woods')));
  const units = s.units.filter(seen).map(u => {
    const v = {id: u.id, name: u.name, side: u.side, type: u.type, x: u.x, y: u.y, count: u.count, initial: u.side === side ? u.initial : undefined, routed: u.routed, withdrawn: u.withdrawn,
      offField: u.offField, reserve: u.side === side ? u.reserve : undefined, arrives: u.side === side ? u.arrives : undefined, formation: u.formation, stance: u.stance, facing: u.facing,
      morale: u.side === side ? Math.round(u.morale) : (u.morale < 35 ? 'wavering' : u.morale < 65 ? 'steady' : 'eager'), fatigue: u.side === side ? Math.round(u.fatigue) : undefined,
      ammo: u.side === side ? u.ammo : undefined, fallen: u.fallen, captured: u.captured, commander: u.commander ? publicCommander(u.commander) : null, officer: u.officer ? {id: u.officer.id, name: u.officer.name} : null};
    if (u.side === side && active(u) && s.status === 'active') { v.reach = reachable(s, u.id).map(p => [p.x, p.y]); v.targets = attackTargets(s, u.id); v.rally = rallyOptions(s, u.id); v.forms = Object.keys(FORMATIONS).filter(f => FORMATIONS[f].types.includes(u.type)); }
    return v;
  });
  const hiddenEnemy = s.units.filter(u => u.side !== side && !u.withdrawn && u.count > 0 && !seen(u)).length;
  return {battleId: s.battleId, place: s.place, terrainKind: s.terrainKind, weather: s.weather, width: WIDTH, height: HEIGHT, deployDepth: DEPLOY_DEPTH, terrain: s.terrain, turn: s.turn, maxTurns: MAX_TURNS,
    status: s.status, deployed: s.deployed[side], winner: s.winner === null ? null : s.winner === side ? 'you' : 'enemy', outcome: s.outcome, side, units, hiddenEnemy,
    commitCells: s.status === 'active' ? commitCells(s, side).map(c => [c.x, c.y]) : [], log: s.log.slice(-6).map(l => ({turn: l.turn, events: l.events.slice(0, 30)})),
    report: s.status === 'resolved' ? report(s) : null};
}
function publicCommander(c) { return {id: c.id, name: c.name, look: c.look ?? null, heraldry: c.heraldry ?? c.look?.heraldry ?? null, mounted: !!c.mounted, mount: c.mount ?? null, armour: c.armour ?? [], weapon: c.weaponName ?? null, distinctions: c.distinctions ?? [], heroicRank: c.heroicRank ?? 'unproven', heroicDeeds: c.heroicDeeds ?? 0, renowned: !!c.renownedItem}; }
