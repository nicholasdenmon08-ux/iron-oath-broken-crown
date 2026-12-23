// Deterministic tactical field battle: pure functions, no world access, no clock, no Math.random.
// Ported from Rowan's prototype (branch rowan-tactical-battlefield, 785942f and 6c4768a): grid, terrain move
// costs, facing and rear attacks, brace against horse, mounted charge, archer ammunition and woods line of
// sight, bounded command aura, one-use rally, morale shock, simultaneous resolution and AI standing orders.
// Extended for the live game (tactical/encounter.js owns the world side): terrain from the real place,
// deployment with a held reserve, battle formations, reinforcements arriving from real nearby forces, routing
// flight and pursuit, side-wide retreat and surrender, captures, explicit personal combat between named
// people, and fog over hidden enemy formations. The seed is server-only; clients see tacticalView(), never it.
// Round 2 (phase3-tactical): fords and a bridge as decisive river chokepoints with a crossing deadline, siege
// assaults on walls and a gate (rams, ladders, towers, breach), supply, per-formation standing orders (posture,
// withdraw at a loss threshold, pursue or not), path-aware AI that defends crossings, and kit descriptors so
// every troop type and commander is drawn distinctly.
export const WIDTH = 18, HEIGHT = 12, MAX_TURNS = 24, DEPLOY_DEPTH = 4, RIVER_DEADLINE = 10, WALL_X = WIDTH - 5;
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
const ORDER_KINDS = ['hold', 'move', 'attack', 'brace', 'rest', 'withdraw', 'rally', 'reform', 'charge', 'form', 'commit', 'assault'];
const SIDE_ORDERS = ['retreat', 'surrender'];
const IMPASSABLE = new Set(['river', 'water']);
const SLOW = new Set(['hill', 'woods', 'rough', 'ford', 'marsh', 'breach']);
const WALLS = new Set(['wall', 'tower']);
export const CROSSINGS = new Set(['ford', 'bridge']);
export const POSTURES = ['auto', 'hold', 'defend', 'advance', 'skirmish'];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => y * WIDTH + x;
const valid = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
export const active = u => u.count > 0 && !u.routed && !u.withdrawn && !u.offField;
const onField = u => u.count > 0 && !u.withdrawn && !u.offField;
const mounted = u => ['cavalry', 'lightCavalry'].includes(u.type);
const ranged = u => ['archers', 'crossbow'].includes(u.type);
const foot = u => !mounted(u) && !ranged(u);
const check = (c, m) => { if (!c) throw Error(m); };
export function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
export const inZone = (side, x) => side === 0 ? x < DEPLOY_DEPTH : x >= WIDTH - DEPLOY_DEPTH;
// A siege garrison deploys on its walls and in the town behind them.
const zoneOf = (s, side) => s?.siege && side === 1 ? [WALL_X, WIDTH - 1] : side === 0 ? [0, DEPLOY_DEPTH - 1] : [WIDTH - DEPLOY_DEPTH, WIDTH - 1];
const inZoneOf = (s, side, x) => { const [a, b] = zoneOf(s, side); return x >= a && x <= b; };
export const riverX = y => 9 + Math.round(Math.sin(y * .7));
const edgeX = side => side === 0 ? 0 : WIDTH - 1;

// Terrain follows the real place's landform (geography.js terrain): mountains give ridges and broken ground,
// forest gives woodland, a river place a river with two fords, coast a shoreline, farmland hedged fields.
export function terrain(seed = 'field', kind = 'plains') {
  return Array.from({length: WIDTH * HEIGHT}, (_, i) => {
    const x = i % WIDTH, y = Math.floor(i / WIDTH), n = hash(seed + ':' + x + ':' + y), m = hash(seed + ':m:' + Math.floor(x / 3) + ':' + Math.floor(y / 3));
    // River: two fords and one bridge are the only crossings, so they decide the battle.
    if (kind === 'river') { const river = riverX(y); if (x === river) return [2, 9].includes(y) ? 'ford' : y === 5 ? 'bridge' : 'river'; if (Math.abs(x - river) === 1 && n > .7 && ![2, 5, 9].includes(y)) return 'marsh'; }
    // Siege: a curtain wall with two towers and one gate in front of the garrison's town.
    if (kind === 'siege') { if (x === WALL_X) return y === 6 ? 'gate' : [2, 9].includes(y) ? 'tower' : 'wall'; if (x > WALL_X) return n > .82 ? 'rough' : 'plain'; return x === WALL_X - 1 ? 'plain' : n > .86 ? 'rough' : m > .8 && n > .5 && x < DEPLOY_DEPTH ? 'woods' : 'plain'; }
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
// Walls and towers carry only the garrison; a gate is shut until it is broken, then it is a breach.
const passable = (s, x, y, side = null) => { if (!valid(x, y)) return false; const t = s.terrain[key(x, y)]; if (IMPASSABLE.has(t)) return false; if (WALLS.has(t)) return side === 1 && !!s.siege; if (t === 'gate') return !(s.siege?.gate?.hp > 0); return true; };
const moveCost = (s, t) => (SLOW.has(t) ? 2 : 1) + (s.weather === 'rain' && ['rough', 'ford', 'marsh'].includes(t) ? 1 : 0);
// Which bank of the river a cell is on (0 west, 1 east), or null on the river line itself.
export const bankOf = (s, x, y) => s.terrainKind !== 'river' ? null : x < riverX(y) ? 0 : x > riverX(y) ? 1 : null;
const occupiedBy = (s, x, y, except) => s.units.some(u => u !== except && onField(u) && u.x === x && u.y === y);
function freeCell(s, side, prefer, test = (x) => inZoneOf(s, side, x)) {
  const cells = [];
  for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) if (test(x) && passable(s, x, y, side) && !occupiedBy(s, x, y)) cells.push({x, y});
  cells.sort((a, b) => dist(a, prefer) - dist(b, prefer) || a.y - b.y || a.x - b.x);
  return cells[0] ?? null;
}

// sides: two arrays of groups {id, name, type, sourceType, owner, count, morale, experience, commander, officer, arrives,
// standing, kit}. `arrives` marks reinforcements from nearby real forces: they join at their own edge on that turn.
// siege: {gateHp 1–100, ladders} makes side 1 a garrison behind a wall. supply: [0–100, 0–100], each side's
// provisions (low supply starts men tired and hungry, and very low supply drains morale every turn).
export function createBattle({seed = 'field', terrainKind = 'plains', sides, weather = 'clear', battleId = null, place = null, siege = null, supply = null}) {
  check(Array.isArray(sides) && sides.length === 2, 'two sides required');
  if (siege) terrainKind = 'siege';
  const s = {version: 4, battleId, seed: String(seed), place, terrainKind, weather: ['clear', 'rain', 'snow', 'fog'].includes(weather) ? weather : 'clear',
    terrain: terrain(seed, terrainKind), turn: 1, status: 'deployment', deployed: [false, false], winner: null, outcome: null, units: [], log: [],
    supply: [0, 1].map(i => clamp(Math.round(Number.isFinite(supply?.[i]) ? supply[i] : 100), 0, 100))};
  if (siege) s.siege = {gate: {x: WALL_X, y: 6, hp: clamp(Math.round(Number.isFinite(siege.gateHp) ? siege.gateHp : 100), 1, 100), max: 100}, ladders: !!siege.ladders, breached: false};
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
      const u = {id: g.id, name: String(g.name ?? g.type).slice(0, 80), side, type: g.type, sourceType: g.sourceType ?? g.type, owner: g.owner ?? null, standing: normalStanding(g.standing), kit: g.kit ? structuredClone(g.kit) : null,
        x: -1, y: -1, count: g.count, initial: g.count, fallen: 0, captured: 0, morale: clamp(Number.isFinite(g.morale) ? g.morale : 75, 0, 100), fatigue: 0,
        experience: clamp(Number.isFinite(g.experience) ? g.experience : 0, 0, 100), routed: false, withdrawn: false, offField: late, reserve: false, arrives: late ? g.arrives : null,
        stance: 'hold', formation: 'line', facing: side ? [-1, 0] : [1, 0], ammo: ranged(g) ? 8 : 0,
        commander: g.commander ? structuredClone(g.commander) : null, officer: g.officer ? structuredClone(g.officer) : null, rallyUsed: false};
      const want = s.supply[side]; if (want < 40) { u.fatigue = clamp(Math.round((40 - want) / 2), 0, 40); u.morale = clamp(u.morale - Math.round((40 - want) / 3), 10, 100); }
      if (g.mixed) u.mixed = structuredClone(g.mixed); if (g.company) u.company = {name: g.company.name ?? null, cohesion: clamp(g.company.cohesion ?? 0, 0, 100)};
      s.units.push(u);
      if (!late) { const want = {x: side ? WIDTH - 2 - Math.floor(placed / 6) : 1 + Math.floor(placed / 6), y: 1 + (placed % 6) * 2}; const c = freeCell(s, side, want); check(c, 'no room to deploy'); u.x = c.x; u.y = c.y; placed++; }
    }
    check(placed > 0, 'a side needs formations on the field');
  }
  return s;
}

// Standing orders a formation (or its officer) follows whenever it has no explicit order that turn:
// posture auto (the side's general plan), hold (stand and strike what comes in reach), defend (keep within two
// cells of its post and meet enemies who approach it), advance (seek the enemy), skirmish (missiles and light
// horse: shoot, and step back from close combat); withdraw at a share of the formation lost (10–90%, or never);
// pursue broken enemies or let them go.
export function normalStanding(st) {
  const posture = POSTURES.includes(st?.posture) ? st.posture : 'auto';
  const withdrawAt = Number.isFinite(st?.withdrawAt) && st.withdrawAt >= 10 && st.withdrawAt <= 90 ? Math.round(st.withdrawAt) : null;
  return {posture, withdrawAt, pursue: st?.pursue !== false};
}
export function setStanding(state, side, unitId, standing) {
  const u = state.units.find(v => v.id === unitId);
  check(['deployment', 'active'].includes(state.status) && u && u.side === side && u.count > 0 && !u.withdrawn, 'formation unavailable');
  check(standing && typeof standing === 'object' && (standing.posture === undefined || POSTURES.includes(standing.posture)) && (standing.withdrawAt === undefined || standing.withdrawAt === null || (Number.isFinite(standing.withdrawAt) && standing.withdrawAt >= 10 && standing.withdrawAt <= 90)), 'invalid standing orders');
  const s = structuredClone(state), v = s.units.find(x => x.id === unitId);
  v.standing = normalStanding({...v.standing, ...standing}); v.post = v.offField ? null : {x: v.x, y: v.y};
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
    check(valid(p.x, p.y) && inZoneOf(s, side, p.x) && passable(s, p.x, p.y, side), 'place formations inside your deployment zone, on open ground');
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
  for (const u of mine) u.post = u.offField ? null : {x: u.x, y: u.y};
  s.deployed[side] = true;
  if (s.deployed[0] && s.deployed[1]) s.status = 'active';
  return s;
}
// AI deployment: archers forward, cavalry on the wings, the weakest foot (levy first) held in reserve when the
// host is large enough to spare it.
export function aiDeployment(s, side) {
  const mine = s.units.filter(u => u.side === side && !u.arrives).sort((a, b) => a.id.localeCompare(b.id));
  if (s.siege && side === 1) return garrisonDeployment(s, mine);
  if (s.siege && side === 0) return assaultDeployment(s, mine);
  const out = [], used = new Set(), front = side ? WIDTH - DEPLOY_DEPTH : DEPLOY_DEPTH - 1, back = side ? WIDTH - 2 : 1;
  const reserve = mine.length >= 4 ? [...mine].sort((a, b) => (a.type === 'levy' ? 0 : 1) - (b.type === 'levy' ? 0 : 1) || a.count - b.count || a.id.localeCompare(b.id))[0] : null;
  let wing = 0, line = 0;
  for (const u of mine) {
    if (u === reserve) { out.push({unit: u.id, reserve: true}); continue; }
    const want = ranged(u) ? {x: front, y: 3 + (line++ % 6)} : mounted(u) ? {x: back, y: wing++ % 2 ? HEIGHT - 2 : 1} : {x: side ? front + 1 : front - 1, y: 2 + (line++ % 8)};
    let best = null;
    for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) if (inZone(side, x) && passable(s, x, y, side) && !used.has(key(x, y)) && (!best || dist({x, y}, want) < dist(best, want))) best = {x, y};
    used.add(key(best.x, best.y)); out.push({unit: u.id, x: best.x, y: best.y});
  }
  return out;
}
const nearestFree = (s, side, used, want, test) => { let best = null; for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) if (test(x, y) && passable(s, x, y, side) && !used.has(key(x, y)) && (!best || dist({x, y}, want) < dist(best, want))) best = {x, y}; return best; };
// The garrison: missiles on the towers and the wall, the best foot behind the gate, the rest on the wall.
function garrisonDeployment(s, mine) {
  const out = [], used = new Set(), g = s.siege.gate, order = [...mine].sort((a, b) => (ranged(b) - ranged(a)) || TYPES[b.type].armor - TYPES[a.type].armor || b.count - a.count || a.id.localeCompare(b.id));
  const posts = [{x: WALL_X, y: 2}, {x: WALL_X, y: 9}, {x: WALL_X, y: 5}, {x: WALL_X, y: 7}, {x: WALL_X, y: 4}, {x: WALL_X, y: 8}, {x: WALL_X, y: 3}, {x: WALL_X, y: 10}];
  let behind = false;
  for (const u of order) {
    let want = ranged(u) ? posts.find(p => !used.has(key(p.x, p.y))) : null;
    if (!want && !behind && foot(u)) { want = {x: g.x + 1, y: g.y}; behind = true; }
    want ??= mounted(u) ? {x: WIDTH - 2, y: 6} : posts.find(p => !used.has(key(p.x, p.y))) ?? {x: WIDTH - 2, y: 6};
    const c = nearestFree(s, 1, used, want, x => inZoneOf(s, 1, x)); if (!c) continue;
    used.add(key(c.x, c.y)); out.push({unit: u.id, x: c.x, y: c.y});
  }
  return out;
}
// The assault: the ram (engineers, else the stoutest foot) faces the gate, missiles in a line, the rest ready.
function assaultDeployment(s, mine) {
  const out = [], used = new Set(), ram = mine.find(u => u.type === 'engineer') ?? [...mine].filter(foot).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))[0];
  let line = 0;
  for (const u of mine) {
    const want = u === ram ? {x: DEPLOY_DEPTH - 1, y: s.siege.gate.y} : ranged(u) ? {x: DEPLOY_DEPTH - 1, y: 2 + (line++ % 8)} : {x: DEPLOY_DEPTH - 2, y: 3 + (line++ % 6)};
    const c = nearestFree(s, 0, used, want, x => inZoneOf(s, 0, x)); if (!c) continue;
    used.add(key(c.x, c.y)); out.push({unit: u.id, x: c.x, y: c.y});
  }
  return out;
}

export function reachable(s, id) {
  const u = s.units.find(x => x.id === id); if (!u || !active(u)) return [];
  const budget = Math.max(1, TYPES[u.type].speed - (u.fatigue >= 70 ? 1 : 0) - (s.weather === 'snow' ? 1 : 0));
  const occupied = new Set(s.units.filter(v => onField(v) && v.id !== id && !(v.side !== u.side && concealed(s, v))).map(v => key(v.x, v.y)));
  const found = new Map([[key(u.x, u.y), 0]]), queue = [[u.x, u.y, 0]];
  while (queue.length) {
    const [x, y, c] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (!valid(nx, ny)) continue;
      const k = key(nx, ny), t = s.terrain[k]; if (occupied.has(k)) continue;
      // Escalade: attacking foot with ladders may climb onto an undefended stretch of wall from beside it, and
      // that is their whole move. The garrison has no stair down the outside of its own wall.
      if (s.siege && WALLS.has(t) && u.side === 0) { if (c === 0 && s.siege.ladders && foot(u) && u.type !== 'engineer' && !found.has(k)) { found.set(k, budget); } continue; }
      if (s.siege && WALLS.has(s.terrain[key(x, y)]) && nx < WALL_X) continue;
      if (!passable(s, nx, ny, u.side)) continue;
      const next = c + moveCost(s, t);
      if (next <= budget && next < (found.get(k) ?? Infinity)) { found.set(k, next); queue.push([nx, ny, next]); }
    }
  }
  return [...found].filter(([k]) => k !== key(u.x, u.y)).map(([k, cost]) => ({x: k % WIDTH, y: Math.floor(k / WIDTH), cost}));
}
const onWall = (s, u) => !!s.siege && WALLS.has(s.terrain[key(u.x, u.y)]);
function range(s, u) { return (ranged(u) && ['rain', 'fog'].includes(s.weather) ? 3 : TYPES[u.type].range) + (ranged(u) && onWall(s, u) ? 1 : 0); }
function face(u, t) { const dx = t.x - u.x, dy = t.y - u.y; return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; }
function lineOfSight(s, u, t) {
  if (!ranged(u)) return true;
  const steps = Math.max(Math.abs(u.x - t.x), Math.abs(u.y - t.y));
  for (let n = 1; n < steps; n++) { const x = Math.round(u.x + (t.x - u.x) * n / steps), y = Math.round(u.y + (t.y - u.y) * n / steps), g = s.terrain[key(x, y)]; if (g === 'woods' || WALLS.has(g) || (g === 'gate' && s.siege?.gate?.hp > 0)) return false; }
  return true;
}
// What the ground does for the men on it, for the rules here and for whoever draws them (docs/tactical-field-battle.md). To CONCEAL is not
// to COVER: woods hide a formation until someone comes near or it strikes, and spoil a bowman's aim, but stop no blow hand to hand.
// Walls, towers and slopes are solid: they shelter men whom everyone can see.
export const GROUND_RULES = Object.freeze({woods: {passable: true, slow: true, conceals: true, solid: false, breaksFormation: true, noCharge: true}, hill: {passable: true, slow: true, conceals: false, solid: true},
  wall: {passable: 'garrison and ladders', conceals: false, solid: true}, tower: {passable: 'garrison and ladders', conceals: false, solid: true}, ford: {passable: true, slow: true, exposed: true}, bridge: {passable: true, narrow: true, exposed: true}, rough: {passable: true, slow: true}, marsh: {passable: true, slow: true}, breach: {passable: true, slow: true, narrow: true}, river: {passable: false}, water: {passable: false}});
const inWoods = (s, u) => s.terrain[key(u.x, u.y)] === 'woods';
// Hidden from the other side: in the woods, no enemy within two cells (three for light horse, who scout), and no blow struck last turn.
export const concealed = (s, u) => onField(u) && !u.routed && inWoods(s, u) && !((u.shown ?? -9) >= s.turn - 1) && !s.units.some(e => e.side !== u.side && onField(e) && dist(e, u) <= (e.type === 'lightCavalry' ? 3 : 2));
const shapeOf = (s, u) => inWoods(s, u) && ['shieldwall', 'wedge'].includes(u.formation) ? FORMATIONS.line : formationOf(u); // no close order among trees
function canAttack(s, u, t) { return onField(t) && !concealed(s, t) && dist(u, t) <= (ranged(u) && u.ammo === 0 ? 1 : range(s, u)) && lineOfSight(s, u, t); }
export function attackTargets(s, id) { const u = s.units.find(v => v.id === id); return !u || !active(u) ? [] : s.units.filter(t => active(t) && t.side !== u.side && canAttack(s, u, t)).map(t => t.id); }
function rallyTargets(s, u) { return s.units.filter(t => t.side === u.side && t.id !== u.id && onField(t) && t.routed && dist(u, t) <= 3 && t.count > t.initial * .2); }
export function rallyOptions(s, id) { const u = s.units.find(v => v.id === id); return u && active(u) && u.commander && !u.rallyUsed ? rallyTargets(s, u).map(t => t.id) : []; }
export function commitCells(s, side) { const out = []; const x = edgeX(side); for (let y = 0; y < HEIGHT; y++) if (passable(s, x, y, side) && !occupiedBy(s, x, y)) out.push({x, y}); return out; }
// Formations that can put their weight against the gate this turn (foot beside it, outside the wall).
export function canAssaultGate(s, u) { const g = s.siege?.gate; return !!g && g.hp > 0 && u.side === 0 && active(u) && foot(u) && dist(u, g) === 1 && u.x < WALL_X; }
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
    if (o.kind === 'commit') { check(u && u.side === side && u.reserve && u.offField && u.count > 0, 'no reserve to commit'); check(valid(o.x, o.y) && o.x === edgeX(side) && passable(s, o.x, o.y, side) && !occupiedBy(s, o.x, o.y), 'reserves enter at your own edge on open ground'); continue; }
    check(u && u.side === side && active(u), 'formation unavailable');
    if (o.kind === 'charge') { const t = s.units.find(v => v.id === o.target); check(mounted(u) && u.fatigue < 70 && t && t.side !== u.side && active(t) && dist(u, t) >= 2 && dist(o, t) === 1 && reachable(s, u.id).some(p => p.x === o.x && p.y === o.y) && ['plain', 'hill'].includes(s.terrain[key(o.x, o.y)]), 'charge unavailable'); }
    if (o.kind === 'move') { check(!formationOf(u).still, 'a shield wall cannot march: re-form first'); check(reachable(s, u.id).some(p => p.x === o.x && p.y === o.y), 'destination unreachable'); }
    if (o.kind === 'attack') { const t = s.units.find(v => v.id === o.target); check(t && active(t) && t.side !== u.side && canAttack(s, u, t), 'target out of range or obscured'); }
    if (o.kind === 'brace') check(!ranged(u) && !mounted(u), 'formation cannot brace');
    if (o.kind === 'assault') check(canAssaultGate(s, u), 'only foot beside an unbroken gate can assault it');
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
  // Pursuit follows the victor's standing orders: horse that may pursue run down the most, foot fewer, and a
  // victor who forbade pursuit takes only the stragglers.
  const pursuers = side => s.units.filter(u => u.side === side && active(u) && u.standing?.pursue !== false);
  const rateOf = side => { const p = pursuers(side); return p.some(mounted) ? .5 : p.length ? .3 : .1; };
  for (const u of s.units) {
    if (u.offField && u.arrives && u.count > 0) { u.withdrawn = true; continue; }
    if (u.count <= 0 || u.withdrawn) continue;
    if (winner !== null && u.side !== winner && u.routed && !u.offField) capture(u, Math.round(u.count * rateOf(winner)), events, 'in the pursuit');
    if (u.side === winner) u.routed = false;
  }
  const initial = side => s.units.filter(u => u.side === side).reduce((n, u) => n + u.initial, 0);
  if (winner !== null) { const c = s.units.find(u => u.side === winner && u.commander); if (c && initial(winner) <= initial(1 - winner) * .7) actions.push({kind: 'victory-against-odds', commander: c.commander.id, ratio: Math.round(100 * initial(winner) / Math.max(1, initial(1 - winner))) / 100}); }
}

export function resolveTurn(state, turn, ordersA, ordersB) {
  check(state.status === 'active', 'battle is not under way'); check(turn === state.turn, 'stale turn');
  validateOrders(state, 0, ordersA); validateOrders(state, 1, ordersB);
  const s = structuredClone(state), events = [], actions = [], sideOrder = [ordersA, ordersB].map(os => os.find(o => SIDE_ORDERS.includes(o.kind))?.kind ?? null);
  const done = () => { s.log.push({turn, events, actions}); s.turn++; look(s); return s; };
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
  const lurking = new Set(s.units.filter(u => active(u) && concealed(s, u)).map(u => u.id));
  const orders = new Map([...ordersA, ...ordersB].map(o => [o.unit, o])), moves = new Map(), rams = [];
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
    else if (o.kind === 'assault') rams.push(u);
  }
  const moved = new Set(), climbs = [];
  for (const [k, us] of moves) {
    if (occupiedBy(s, k % WIDTH, Math.floor(k / WIDTH))) { events.push('Contested ground: formations held'); continue; }
    // Two formations making for the same ground: the swifter, then the steadier, then the luckier takes it.
    const u = [...us].sort((a, b) => TYPES[b.type].speed - TYPES[a.type].speed || b.morale - a.morale || hash(s.seed + ':ground:' + turn + ':' + a.id) - hash(s.seed + ':ground:' + turn + ':' + b.id))[0];
    if (us.length > 1) events.push(u.name + ' took the contested ground');
    const destination = {x: k % WIDTH, y: Math.floor(k / WIDTH)};
    if (s.siege && u.side === 0 && WALLS.has(s.terrain[k]) && !WALLS.has(s.terrain[key(u.x, u.y)])) climbs.push([u, s.units.some(d => d.side === 1 && active(d) && dist(d, destination) <= 1)]);
    u.facing = face(u, destination); u.x = destination.x; u.y = destination.y; u.fatigue = clamp(u.fatigue + 8, 0, 100); moved.add(u.id);
    if (u.formation === 'shieldwall' || (u.formation === 'loose' && !ranged(u))) u.formation = 'line';
  }
  const damage = new Map(), combatFacing = new Map(s.units.map(u => [u.id, [...u.facing]])), melee = [];
  // Ladders: men who go up a wall lose some on the climb, many more where defenders stand beside the top.
  for (const [u, held] of climbs) { damage.set(u.id, (damage.get(u.id) ?? 0) + Math.max(1, Math.ceil(u.count * (held ? .14 : .05)))); u.fatigue = clamp(u.fatigue + 10, 0, 100); events.push(u.name + ' went up the ladders' + (held ? ' under the defenders\' blows' : '')); }
  // The gate: rams (engineers) batter it hard, other foot with axes and fire more slowly. Men at the gate
  // suffer from the wall above them whenever the garrison still mans it nearby.
  for (const u of rams) {
    const g = s.siege.gate; if (!canAssaultGate(s, u)) { events.push(u.name + ' could not reach the gate'); continue; }
    const blow = Math.max(1, Math.round((u.type === 'engineer' ? 4 + u.count * .3 : u.count * .06 * TYPES[u.type].power) * (1 - u.fatigue / 150) * (.85 + .3 * hash(s.seed + ':ram:' + turn + ':' + u.id))));
    g.hp = Math.max(0, g.hp - blow); u.fatigue = clamp(u.fatigue + 12, 0, 100); u.facing = face(u, g);
    events.push(u.name + (u.type === 'engineer' ? ' rammed the gate' : ' hacked at the gate'));
    if (u.commander) actions.push({kind: 'participation', commander: u.commander.id, formation: u.id});
    const above = s.units.some(d => d.side === 1 && active(d) && onWall(s, d) && dist(d, g) <= 2);
    if (above) damage.set(u.id, (damage.get(u.id) ?? 0) + Math.max(1, Math.ceil(u.count * .04)));
    if (g.hp === 0) { s.terrain[key(g.x, g.y)] = 'breach'; s.siege.breached = true; events.push('The gate gave way: the wall is breached'); actions.push({kind: 'gate-broken', formation: u.id, commander: u.commander?.id ?? null, turn}); }
  }
  for (const u of s.units.filter(active)) {
    const o = orders.get(u.id); if (o?.kind !== 'attack' && !(o?.kind === 'charge' && moved.has(u.id))) continue;
    const t = s.units.find(v => v.id === o.target); if (!active(t) || !canAttack(s, u, t)) { events.push(u.name + ' lost its target'); continue; }
    // An ambush: struck from woods the enemy had not seen into, before they can turn or brace.
    const ambush = lurking.has(u.id) && !moved.has(u.id) && !lurking.has(t.id);
    const direction = face(t, u), front = direction[0] * combatFacing.get(t.id)[0] + direction[1] * combatFacing.get(t.id)[1], narrow = ['bridge', 'wall', 'tower', 'breach'].includes(s.terrain[key(t.x, t.y)]), flank = narrow ? 1 : front < 0 ? 1.35 : front === 0 || ambush ? 1.15 : 1;
    u.facing = face(u, t); const shot = ranged(u) && dist(u, t) > 1; if (ranged(u) && u.ammo > 0) u.ammo--;
    if (u.commander) actions.push({kind: 'participation', commander: u.commander.id, formation: u.id});
    if (t.commander) actions.push({kind: 'participation', commander: t.commander.id, formation: t.id});
    const ground = s.terrain[key(t.x, t.y)], from = s.terrain[key(u.x, u.y)];
    // Ground: woods hide from missiles, hills and walls shelter, towers most; men in a ford or on a bridge fight
    // badly and are hit hard, and a blow struck down a slope carries more weight.
    const cover = (ground === 'woods' && ranged(u) ? .55 : ground === 'hill' ? .85 : ground === 'marsh' ? 1.1 : ground === 'ford' ? 1.35 : ground === 'tower' ? .45 : ground === 'wall' ? (shot ? .5 : .6) : 1)
      * (from === 'ford' ? .75 : from === 'bridge' ? .9 : 1) * (from === 'hill' && ground !== 'hill' && !shot ? 1.1 : 1);
    const counter = mounted(u) && t.type === 'spearmen' && t.stance === 'brace' && front > 0 ? .42 : 1;
    const guard = t.stance === 'brace' && front > 0 && !ambush ? .65 : 1, thicket = mounted(u) && (from === 'woods' || ground === 'woods') ? .75 : 1, tired = 1 - u.fatigue / 150, spirit = .5 + u.morale / 150;
    const charge = o.kind === 'charge' ? (t.type === 'spearmen' && t.stance === 'brace' && front > 0 ? .65 : 1.35) : 1;
    const shape = shapeOf(s, u).att * (front > 0 && !ambush ? (shot ? shapeOf(s, t).missile : shapeOf(s, t).def) : 1) * thicket * (ambush ? 1.2 : 1);
    const loss = Math.max(1, Math.round(u.count * .15 * TYPES[u.type].power / TYPES[t.type].armor * cover * counter * guard * tired * spirit * flank * charge * shape * commanderAura(s, u) * (1 + u.experience / 200) * (.85 + .3 * hash(s.seed + ':' + turn + ':' + u.id + ':' + t.id))));
    damage.set(t.id, (damage.get(t.id) ?? 0) + loss); u.fatigue = clamp(u.fatigue + 12, 0, 100);
    events.push(u.name + (ambush ? ' sprang an ambush on ' : o.kind === 'charge' ? ' charged ' : shot ? ' loosed on ' : ' engaged ') + t.name);
    u.shown = turn; if (ambush) t.morale = Math.max(0, t.morale - 6);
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
    const lead = s.units.find(v => v.side === u.side && v.commander && active(v) && dist(v, u) <= 3)?.commander, steady = (lead ? 1 - (lead.leadership ?? 50) / 250 : 1) * (u.officer ? 1 - (u.officer.leadership ?? 50) / 500 : 1) * (1 - (u.company?.cohesion ?? 0) / 400); // a company that has stood together before
    u.count -= n; u.fallen += n; u.morale = clamp(u.morale - Math.ceil(75 * steady * n / Math.max(1, u.count + n)), 0, 100); events.push(u.name + ' lost ' + n);
    if (u.count > 0 && !u.routed && (u.morale <= 28 || u.count <= u.initial * .25)) { u.routed = true; newRouts.push(u); events.push(u.name + ' broke formation'); }
  }
  for (const r of newRouts) for (const u of s.units.filter(v => v.side === r.side && active(v) && dist(v, r) <= 2)) u.morale = Math.max(0, u.morale - (r.commander ? 12 : 5));
  // Leadership steadies nearby formations (more for an abler commander).
  for (const u of s.units.filter(active)) { const c = s.units.find(v => v.side === u.side && v.commander && active(v) && dist(v, u) <= 3); if (c && u.morale < 90) u.morale = Math.min(90, u.morale + 1 + Math.round((c.commander.leadership ?? 50) / 30)); }
  // Hunger: a host whose supply has failed loses heart a little every turn it stands in the field.
  for (const side of [0, 1]) if ((s.supply?.[side] ?? 100) < 20) for (const u of s.units.filter(u => u.side === side && active(u))) u.morale = Math.max(0, u.morale - 1);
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
    if (s.units.some(e => e.side !== u.side && active(e) && dist(e, u) <= 1 && e.standing?.pursue !== false)) capture(u, Math.max(1, Math.round(u.count * .1)), events, 'as they fled');
    if (u.count <= 0) continue;
    const home = edgeX(u.side);
    if (u.x === home) { u.withdrawn = true; events.push(u.name + ' fled the field'); continue; }
    for (let step = 0; step < 2; step++) { const nx = u.x + (u.side ? 1 : -1); if (passable(s, nx, u.y) && !occupiedBy(s, nx, u.y, u)) u.x = nx; }
  }
  // A side whose field formations are all gone commits its reserves at once.
  for (const side of [0, 1]) if (!s.units.some(u => u.side === side && active(u))) for (const u of s.units.filter(u => u.side === side && u.reserve && u.offField && u.count > 0)) { const c = commitCells(s, side)[0]; if (!c) break; u.x = c.x; u.y = c.y; u.offField = false; u.reserve = false; events.push(u.name + ' marched up from reserve'); }
  const str = [strength(s, 0), strength(s, 1)];
  const across = side => s.units.some(u => u.side === side && active(u) && (bankOf(s, u.x, u.y) === 1 - side || CROSSINGS.has(s.terrain[key(u.x, u.y)])));
  const inside = () => s.units.some(u => u.side === 0 && active(u) && u.x >= WALL_X);
  if (s.terrainKind === 'river' && (across(0) || across(1))) { s.contested = turn; s.firstContest ??= turn; }
  if (str.includes(0)) finish(s, str[0] === str[1] ? null : str[0] > 0 ? 0 : 1, 'field', events, actions);
  else if (s.terrainKind === 'river' && turn >= RIVER_DEADLINE && turn - (s.contested ?? 0) >= 3) {
    // The crossing deadline: when for three turns no one has held or contested a crossing, the hosts will not
    // meet today. If a crossing was fought for and abandoned, the side that kept it holds the river (a clearly
    // larger host holds the field regardless); if no one ever tried, the hosts simply drew off (a stand-off).
    const tried = s.contested !== undefined, hold = str[0] >= str[1] * 1.25 ? 0 : str[1] >= str[0] * 1.25 ? 1 : tried ? 1 : null;
    events.push(hold === null ? 'Neither host would try the crossings; both drew off' : 'The crossings held; ' + (hold === 0 ? 'the first' : 'the second') + ' host kept the river');
    if (hold === null) { for (const u of s.units) if ((onField(u) || u.offField) && u.count > 0 && !u.routed) u.withdrawn = true; finish(s, null, 'stand-off', events, actions); }
    else {
    for (const u of s.units.filter(u => u.side !== hold && (onField(u) || u.offField) && u.count > 0 && !u.routed)) u.withdrawn = true;
    for (const u of s.units.filter(u => u.side === hold && u.offField)) u.withdrawn = true;
    finish(s, hold, 'crossing-held', events, actions); }
  } else if (s.siege && turn >= MAX_TURNS) {
    // A storm that has not carried the wall by nightfall has failed; men inside the walls at dusk have taken it.
    const won = inside() ? 0 : 1;
    events.push(won === 0 ? 'At dusk the attackers held the wall and the town' : 'Night fell and the assault was beaten off');
    for (const u of s.units.filter(u => u.side !== won && (onField(u) || u.offField) && u.count > 0 && !u.routed)) u.withdrawn = true;
    for (const u of s.units.filter(u => u.side === won && u.offField)) u.withdrawn = true;
    finish(s, won, won === 0 ? 'stormed' : 'repulsed', events, actions);
  } else if (turn >= MAX_TURNS) {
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

// Path distance over the ground (formations ignored) from every cell to the goal cells, by one side's movement
// rules: rivers, closed gates and (for attackers) walls block; slow ground costs two. A bucket queue keeps it
// linear in the 216 cells, so the AI can afford one field per enemy formation every turn.
export function pathField(s, side, goals) {
  const d = new Array(WIDTH * HEIGHT).fill(Infinity), buckets = [[]];
  for (const g of goals) { const k = key(g.x, g.y); d[k] = 0; buckets[0].push(k); }
  for (let c = 0; c < buckets.length; c++) for (let i = 0; i < (buckets[c]?.length ?? 0); i++) {
    const b = buckets[c][i]; if (d[b] !== c) continue;
    const bx = b % WIDTH, by = Math.floor(b / WIDTH), step = c === 0 ? 1 : moveCost(s, s.terrain[b]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ax = bx + dx, ay = by + dy; if (!passable(s, ax, ay, side)) continue;
      if (s.siege && WALLS.has(s.terrain[key(ax, ay)]) && bx < WALL_X) continue; // no stair down the outside of the wall
      const k = key(ax, ay), n = c + step; if (n < d[k]) { d[k] = n; (buckets[n] ??= []).push(k); }
    }
  }
  return d;
}
function aiContext(s, side) {
  const enemies = s.units.filter(u => u.side !== side && active(u) && !concealed(s, u)), fields = new Map(), used = new Set();
  const field = goals => { const k = goals.map(g => g.x + ',' + g.y).join(';'); if (!fields.has(k)) fields.set(k, pathField(s, side, goals)); return fields.get(k); };
  const own = strength(s, side), foe = strength(s, 1 - side);
  const crossed = sd => s.units.some(u => u.side === sd && active(u) && bankOf(s, u.x, u.y) === 1 - sd);
  let plan = 'field';
  if (s.siege) plan = side === 0 ? 'storm' : 'garrison';
  // A host forces the river only when it clearly outnumbers the other: no captain forces a ford at even odds.
  if (s.terrainKind === 'river' && !crossed(1 - side)) plan = own >= foe * (side === 0 ? 1.1 : 1.4) ? 'force' : 'hold-crossings';
  const ram = s.siege && side === 0 ? (s.units.filter(u => u.side === 0 && active(u) && u.type === 'engineer').sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))[0]
    ?? s.units.filter(u => u.side === 0 && active(u) && foot(u)).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))[0]) : null;
  return {side, enemies, field, used, plan, ram, own, foe};
}
const reserveCell = (ctx, p) => { ctx.used.add(key(p.x, p.y)); return p; };
// One step along a path field: the reachable cell nearest the goal (then cheapest), only if it gains ground.
function stepToward(s, u, ctx, d, {stop = 0, bank = null} = {}) {
  const here = d[key(u.x, u.y)];
  const p = reachable(s, u.id).filter(p => !ctx.used.has(key(p.x, p.y)) && d[key(p.x, p.y)] >= stop && (bank === null || bankOf(s, p.x, p.y) === bank)).sort((a, b) => d[key(a.x, a.y)] - d[key(b.x, b.y)] || a.cost - b.cost || a.y - b.y || a.x - b.x)[0];
  if (p && d[key(p.x, p.y)] < here) { reserveCell(ctx, p); return {unit: u.id, kind: 'move', x: p.x, y: p.y}; }
  return null;
}
function nearestEnemy(s, u, ctx, pool = ctx.enemies) {
  let best = null, bd = Infinity;
  for (const e of pool) { const dd = ctx.field([e])[key(u.x, u.y)]; const m = Number.isFinite(dd) ? dd : 1000 + dist(u, e); if (m < bd || (m === bd && e.id.localeCompare(best.id) < 0)) { best = e; bd = m; } }
  return best;
}
function strike(s, u, ctx) {
  const ts = ctx.enemies.filter(t => canAttack(s, u, t)); if (!ts.length) return null;
  // Prefer the enemy already broken in spirit, then the nearest, then the smallest.
  const t = ts.sort((a, b) => dist(u, a) - dist(u, b) || a.morale - b.morale || a.count - b.count || a.id.localeCompare(b.id))[0];
  return {unit: u.id, kind: 'attack', target: t.id};
}
function braceOrHold(s, u, ctx) { return u.type === 'spearmen' && ctx.enemies.some(e => mounted(e) && dist(e, u) <= 4) ? {unit: u.id, kind: 'brace'} : u.fatigue >= 60 ? {unit: u.id, kind: 'rest'} : {unit: u.id, kind: 'hold'}; }
function withdrawing(s, u, ctx) {
  const w = u.standing?.withdrawAt; if (!w || (u.initial - u.count) * 100 < w * u.initial) return null;
  if (u.side === 0 ? u.x <= 1 : u.x >= WIDTH - 2) return {unit: u.id, kind: 'withdraw'};
  const home = []; for (let y = 0; y < HEIGHT; y++) home.push({x: edgeX(u.side), y});
  return stepToward(s, u, ctx, ctx.field(home.filter(c => passable(s, c.x, c.y, u.side)))) ?? {unit: u.id, kind: 'hold'};
}
// No enemy in sight, though there are some: search the woods this host has not looked into lately, then the enemy's end of the field.
// Nobody is told where they are; s.looked is only what this side has seen for itself (never sent to a client).
const STALE = 8;
function beatWoods(s, u, ctx) {
  if (u.fatigue >= 75) return {unit: u.id, kind: 'rest'};
  const goals = [], seen = s.looked?.[ctx.side] ?? {};
  for (let k = 0; k < s.terrain.length; k++) if (s.terrain[k] === 'woods' && !(s.turn - (seen[k] ?? -99) < STALE)) goals.push({x: k % WIDTH, y: Math.floor(k / WIDTH)});
  if (!goals.length) for (let y = 0; y < HEIGHT; y++) if (passable(s, edgeX(1 - ctx.side), y, ctx.side)) goals.push({x: edgeX(1 - ctx.side), y});
  return (goals.length && stepToward(s, u, ctx, ctx.field(goals))) || braceOrHold(s, u, ctx);
}
function look(s) { s.looked ??= [{}, {}]; for (let k = 0; k < s.terrain.length; k++) if (s.terrain[k] === 'woods') for (const side of [0, 1]) if (s.units.some(u => u.side === side && active(u) && dist(u, {x: k % WIDTH, y: Math.floor(k / WIDTH)}) <= 2)) s.looked[side][k] = s.turn; }
// The open-field plan (Rowan's rules, now with real paths round rivers, woods and walls).
function advance(s, u, ctx) {
  // Rowan's rule, kept because it concentrates blows: engage the nearest enemy, or close with it along a real path.
  const t = [...ctx.enemies].sort((a, b) => dist(u, a) - dist(u, b) || a.id.localeCompare(b.id))[0]; if (!t) return beatWoods(s, u, ctx);
  if (canAttack(s, u, t)) return {unit: u.id, kind: 'attack', target: t.id};
  if (u.fatigue >= 75) return {unit: u.id, kind: 'rest'};
  if (u.type === 'spearmen' && ctx.enemies.some(e => mounted(e) && dist(e, u) <= 4)) return {unit: u.id, kind: 'brace'};
  if (mounted(u) && u.formation !== 'wedge' && dist(u, t) <= 7) return {unit: u.id, kind: 'form', formation: 'wedge'};
  const d = ctx.field([t]);
  if (Number.isFinite(d[key(u.x, u.y)])) return stepToward(s, u, ctx, d) ?? {unit: u.id, kind: 'hold'};
  const p = reachable(s, u.id).filter(p => !ctx.used.has(key(p.x, p.y))).sort((a, b) => dist(a, t) - dist(b, t) || a.cost - b.cost)[0];
  if (p && dist(p, t) < dist(u, t)) { reserveCell(ctx, p); return {unit: u.id, kind: 'move', x: p.x, y: p.y}; }
  return {unit: u.id, kind: 'hold'};
}
function skirmish(s, u, ctx) {
  const close = ctx.enemies.filter(e => !ranged(e) && dist(e, u) <= 1);
  if (close.length && (ranged(u) || u.type === 'lightCavalry')) {
    const p = reachable(s, u.id).filter(p => !ctx.used.has(key(p.x, p.y))).sort((a, b) => Math.min(...ctx.enemies.map(e => dist(e, b))) - Math.min(...ctx.enemies.map(e => dist(e, a))) || a.cost - b.cost)[0];
    if (p && Math.min(...ctx.enemies.map(e => dist(e, p))) > 1) { reserveCell(ctx, p); return {unit: u.id, kind: 'move', x: p.x, y: p.y}; }
  }
  const hit = strike(s, u, ctx); if (hit) return hit;
  const t = nearestEnemy(s, u, ctx); if (!t) return {unit: u.id, kind: 'hold'};
  return stepToward(s, u, ctx, ctx.field([t]), {stop: ranged(u) ? 2 : 1}) ?? {unit: u.id, kind: 'hold'};
}
function defendPost(s, u, ctx) {
  const hit = strike(s, u, ctx); if (hit) return hit;
  const post = u.post ?? {x: u.x, y: u.y}, threat = ctx.enemies.filter(e => dist(e, post) <= 4).sort((a, b) => dist(a, post) - dist(b, post) || a.id.localeCompare(b.id))[0];
  if (threat) { const d = ctx.field([threat]); const p = reachable(s, u.id).filter(p => !ctx.used.has(key(p.x, p.y)) && dist(p, post) <= 2).sort((a, b) => d[key(a.x, a.y)] - d[key(b.x, b.y)] || a.cost - b.cost)[0];
    if (p && d[key(p.x, p.y)] < d[key(u.x, u.y)]) { reserveCell(ctx, p); return {unit: u.id, kind: 'move', x: p.x, y: p.y}; } return braceOrHold(s, u, ctx); }
  if (u.x !== post.x || u.y !== post.y) return stepToward(s, u, ctx, ctx.field([post])) ?? braceOrHold(s, u, ctx);
  return braceOrHold(s, u, ctx);
}
// River defence: foot take the near-bank ground beside each crossing, missiles stand within range of a crossing,
// horse wait behind; anything that comes over is met at once.
function holdCrossings(s, u, ctx) {
  const hit = strike(s, u, ctx); if (hit) return hit;
  const intruder = ctx.enemies.find(e => bankOf(s, e.x, e.y) === ctx.side || CROSSINGS.has(s.terrain[key(e.x, e.y)]));
  if (intruder && dist(u, intruder) <= 4) return advance(s, u, ctx);
  if (mounted(u)) return braceOrHold(s, u, ctx);
  const crossings = []; for (let y = 0; y < HEIGHT; y++) { const x = riverX(y); if (CROSSINGS.has(s.terrain[key(x, y)])) crossings.push({x, y}); }
  const posts = [];
  for (const c of crossings) for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) {
    if (bankOf(s, x, y) !== ctx.side || !passable(s, x, y, ctx.side) || ctx.used.has(key(x, y))) continue;
    const r = dist({x, y}, c); if (ranged(u) ? r >= 2 && r <= range(s, u) - 1 : r === 1) posts.push({x, y, r});
  }
  if (!posts.length) return braceOrHold(s, u, ctx);
  const here = posts.find(p => p.x === u.x && p.y === u.y); if (here) { reserveCell(ctx, here); return braceOrHold(s, u, ctx); }
  const d = ctx.field(posts); return stepToward(s, u, ctx, d, {bank: ctx.side}) ?? braceOrHold(s, u, ctx);
}
// Forcing a river: each formation not yet over makes for the crossing that is cheapest to reach, least defended
// and least crowded by its own side, so the attack spreads and finds an unguarded ford if there is one.
function forceCrossing(s, u, ctx) {
  const t = [...ctx.enemies].sort((a, b) => dist(u, a) - dist(u, b) || a.id.localeCompare(b.id))[0];
  if (!t || bankOf(s, u.x, u.y) !== ctx.side) return advance(s, u, ctx);
  if (canAttack(s, u, t)) return {unit: u.id, kind: 'attack', target: t.id};
  if (u.fatigue >= 75) return {unit: u.id, kind: 'rest'};
  ctx.assigned ??= new Map();
  const options = [];
  for (let y = 0; y < HEIGHT; y++) { const x = riverX(y); if (!CROSSINGS.has(s.terrain[key(x, y)])) continue;
    const far = {x: x + (ctx.side === 0 ? 1 : -1), y}; if (!passable(s, far.x, far.y, ctx.side)) continue;
    const d = ctx.field([far]), reach = d[key(u.x, u.y)]; if (!Number.isFinite(reach)) continue;
    const guarded = ctx.enemies.filter(e => dist(e, {x, y}) <= 1).length;
    options.push({far, d, score: reach + guarded * 6 + (ctx.assigned.get(y) ?? 0) * 4 + (s.terrain[key(x, y)] === 'ford' ? 1 : 0), y}); }
  const best = options.sort((a, b) => a.score - b.score || a.y - b.y)[0]; if (!best) return advance(s, u, ctx);
  ctx.assigned.set(best.y, (ctx.assigned.get(best.y) ?? 0) + 1);
  return stepToward(s, u, ctx, best.d) ?? {unit: u.id, kind: 'hold'};
}
function storm(s, u, ctx) {
  const g = s.siege.gate, gateOpen = g.hp <= 0;
  if (gateOpen || (u !== ctx.ram && s.units.some(v => v.side === 0 && active(v) && v.x >= WALL_X && v.id !== u.id && dist(v, u) <= 3))) return advance(s, u, ctx);
  if (u === ctx.ram) { if (canAssaultGate(s, u)) return {unit: u.id, kind: 'assault'}; const at = {x: g.x - 1, y: g.y}; return stepToward(s, u, ctx, ctx.field([at])) ?? {unit: u.id, kind: 'hold'}; }
  const hit = strike(s, u, ctx);
  if (foot(u) && s.siege.ladders && u.type !== 'engineer') { const climb = reachable(s, u.id).find(p => WALLS.has(s.terrain[key(p.x, p.y)]) && !ctx.used.has(key(p.x, p.y))); if (climb && (!hit || u.count >= 30)) { reserveCell(ctx, climb); return {unit: u.id, kind: 'move', x: climb.x, y: climb.y}; } }
  if (hit) return hit;
  if (ranged(u)) { const onWalls = ctx.enemies.filter(e => onWall(s, e)); const t = onWalls.sort((a, b) => dist(u, a) - dist(u, b))[0]; if (t) return stepToward(s, u, ctx, ctx.field([t]), {stop: 2}) ?? {unit: u.id, kind: 'hold'}; return {unit: u.id, kind: 'hold'}; }
  // Foot close up to the foot of the wall beside the gate, ready to climb or to pour through the breach.
  const below = []; for (let y = 1; y < HEIGHT - 1; y++) below.push({x: WALL_X - 1, y});
  return stepToward(s, u, ctx, ctx.field(below.filter(c => passable(s, c.x, c.y, 0) && !(c.x === g.x - 1 && c.y === g.y)))) ?? {unit: u.id, kind: 'hold'};
}
function garrison(s, u, ctx) {
  const hit = strike(s, u, ctx); if (hit) return hit;
  const inside = ctx.enemies.filter(e => e.x >= WALL_X);
  if (inside.length && !onWall(s, u)) { const t = nearestEnemy(s, u, ctx, inside); return stepToward(s, u, ctx, ctx.field([t])) ?? braceOrHold(s, u, ctx); }
  const g = s.siege.gate;
  if (s.siege.breached && foot(u) && !onWall(s, u) && !s.units.some(v => v.side === 1 && v.id !== u.id && active(v) && v.x === g.x + 1 && v.y === g.y)) return stepToward(s, u, ctx, ctx.field([{x: g.x + 1, y: g.y}])) ?? braceOrHold(s, u, ctx);
  return braceOrHold(s, u, ctx);
}
function unitOrder(s, u, ctx) {
  const out = withdrawing(s, u, ctx); if (out) return out;
  const rally = rallyOptions(s, u.id)[0]; if (rally) return {unit: u.id, kind: 'rally', target: rally};
  const posture = u.standing?.posture ?? 'auto';
  if (posture === 'hold') return strike(s, u, ctx) ?? braceOrHold(s, u, ctx);
  if (posture === 'defend') return defendPost(s, u, ctx);
  if (posture === 'skirmish') return skirmish(s, u, ctx);
  if (posture === 'advance') return s.siege ? (ctx.side === 0 ? storm(s, u, ctx) : advance(s, u, ctx)) : advance(s, u, ctx);
  if (ctx.plan === 'storm') return storm(s, u, ctx);
  if (ctx.plan === 'garrison') return garrison(s, u, ctx);
  if (ctx.plan === 'hold-crossings') return holdCrossings(s, u, ctx);
  if (ctx.plan === 'force') return forceCrossing(s, u, ctx);
  return advance(s, u, ctx);
}

export function aiOrders(s, side) {
  const ctx = aiContext(s, side), mine = s.units.filter(u => u.side === side && active(u));
  const {own, foe} = ctx;
  if (s.turn >= 3 && own < foe * .12) return [{kind: 'surrender'}];
  if (s.turn >= 3 && own < foe * (s.siege && side === 1 && !s.siege.breached ? .2 : .45)) return [{kind: 'retreat'}];
  // At a river, a captain breaks off a failing fight: the attacker once his edge in numbers is gone, the defender
  // once the enemy is over in strength on his bank and he is outnumbered.
  if (s.terrainKind === 'river' && s.turn >= 8 && s.contested !== undefined) {
    const over = s.units.filter(u => u.side !== side && active(u) && bankOf(s, u.x, u.y) === side).length;
    const lodged = s.units.some(u => u.side === side && active(u) && bankOf(s, u.x, u.y) === 1 - side);
    if (ctx.plan === 'force' && (own < foe * .95 || (s.turn - (s.firstContest ?? s.turn) >= 8 && !lodged && own < foe * 1.2))) return [{kind: 'retreat'}];
    if (ctx.plan !== 'force' && over >= 2 && own < foe * .85) return [{kind: 'retreat'}];
  }
  // Formations already at their post claim their ground first, so others route round them.
  for (const u of mine) ctx.used.add(key(u.x, u.y));
  const out = mine.map(u => { ctx.used.delete(key(u.x, u.y)); const o = unitOrder(s, u, ctx); if (o.kind !== 'move') ctx.used.add(key(u.x, u.y)); return o; });
  const reserve = s.units.find(u => u.side === side && u.reserve && u.offField && u.count > 0);
  if (reserve && (s.turn >= 4 || s.units.some(u => u.side === side && u.routed))) { const c = commitCells(s, side)[0]; if (c) out.push({unit: reserve.id, kind: 'commit', x: c.x, y: c.y}); }
  return out;
}
// Orders for a commander's formations that were given none this turn: each follows its own standing orders
// (its officer carries them out). Formations left on 'auto' simply hold, as before.
export function standingOrders(s, side, given = []) {
  if (s.status !== 'active') return [];
  const ctx = aiContext(s, side), told = new Set(given.map(o => o.unit));
  if (given.some(o => SIDE_ORDERS.includes(o?.kind))) return [];
  for (const o of given) if (o.kind === 'move' || o.kind === 'charge') ctx.used.add(key(o.x, o.y));
  const out = [];
  for (const u of s.units.filter(u => u.side === side && active(u) && !told.has(u.id))) {
    if ((u.standing?.posture ?? 'auto') === 'auto' && !u.standing?.withdrawAt) continue;
    const o = (u.standing?.posture ?? 'auto') === 'auto' ? withdrawing(s, u, ctx) : unitOrder(s, u, ctx);
    if (o && o.kind !== 'hold') out.push(o);
  }
  // Never offer an order the engine would refuse.
  return out.filter(o => { try { validateOrders(s, side, [o]); return true; } catch { return false; } });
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
  const seen = u => u.side === side || s.status === 'resolved' || (onField(u) && (near(u, 2) || (s.weather !== 'fog' && !inWoods(s, u)) || !concealed(s, u) && inWoods(s, u)));
  const units = s.units.filter(seen).map(u => {
    const v = {id: u.id, name: u.name, side: u.side, type: u.type, x: u.x, y: u.y, count: u.count, initial: u.side === side ? u.initial : undefined, routed: u.routed, withdrawn: u.withdrawn,
      offField: u.offField, reserve: u.side === side ? u.reserve : undefined, arrives: u.side === side ? u.arrives : undefined, formation: u.formation, stance: u.stance, facing: u.facing,
      morale: u.side === side ? Math.round(u.morale) : (u.morale < 35 ? 'wavering' : u.morale < 65 ? 'steady' : 'eager'), fatigue: u.side === side ? Math.round(u.fatigue) : undefined,
      ammo: u.side === side ? u.ammo : undefined, fallen: u.fallen, captured: u.captured, commander: u.commander ? publicCommander(u.commander) : null, officer: u.officer ? publicOfficer(u.officer) : null,
      kind: u.sourceType, kit: u.kit ?? null, veteran: u.experience >= 40, company: u.company?.name ?? null, cohesion: u.side === side ? u.company?.cohesion ?? 0 : undefined, hidden: u.side === side ? concealed(s, u) : undefined, standing: u.side === side ? u.standing ?? normalStanding() : undefined, mixed: u.side === side && u.mixed ? u.mixed : undefined};
    if (u.side === side && active(u) && s.status === 'active') { v.reach = reachable(s, u.id).map(p => [p.x, p.y]); v.targets = attackTargets(s, u.id); v.rally = rallyOptions(s, u.id); v.forms = Object.keys(FORMATIONS).filter(f => FORMATIONS[f].types.includes(u.type)); v.assault = canAssaultGate(s, u); }
    return v;
  });
  const hiddenEnemy = s.units.filter(u => u.side !== side && !u.withdrawn && u.count > 0 && !seen(u)).length;
  return {battleId: s.battleId, place: s.place, terrainKind: s.terrainKind, weather: s.weather, width: WIDTH, height: HEIGHT, deployDepth: DEPLOY_DEPTH, terrain: s.terrain, turn: s.turn, maxTurns: MAX_TURNS,
    status: s.status, deployed: s.deployed[side], winner: s.winner === null ? null : s.winner === side ? 'you' : 'enemy', outcome: s.outcome, side, units, hiddenEnemy,
    commitCells: s.status === 'active' ? commitCells(s, side).map(c => [c.x, c.y]) : [], log: s.log.slice(-6).map(l => ({turn: l.turn, events: l.events.slice(0, 30)})),
    report: s.status === 'resolved' ? report(s) : null, zone: zoneOf(s, side), supply: s.supply?.[side] ?? 100,
    siege: s.siege ? {gate: {x: s.siege.gate.x, y: s.siege.gate.y, hp: s.siege.gate.hp, max: s.siege.gate.max}, breached: s.siege.breached, ladders: s.siege.ladders, wallX: WALL_X, attacker: side === 0} : null,
    river: s.terrainKind === 'river' ? {deadline: RIVER_DEADLINE, crossings: Array.from({length: HEIGHT}, (_, y) => [riverX(y), y]).filter(([x, y]) => CROSSINGS.has(s.terrain[key(x, y)]))} : null};
}
function publicOfficer(o) { return {id: o.id, name: o.name, look: o.look ?? null, heraldry: o.heraldry ?? o.look?.heraldry ?? null, heroicRank: o.heroicRank ?? 'unproven', leadership: o.leadership ?? 50, weapon: o.weaponName ?? null, mounted: !!o.mounted}; }
function publicCommander(c) { return {id: c.id, name: c.name, look: c.look ?? null, heraldry: c.heraldry ?? c.look?.heraldry ?? null, mounted: !!c.mounted, mount: c.mount ?? null, armour: c.armour ?? [], weapon: c.weaponName ?? null, distinctions: c.distinctions ?? [], heroicRank: c.heroicRank ?? 'unproven', heroicDeeds: c.heroicDeeds ?? 0, renowned: !!c.renownedItem,
  record: c.record ?? null, storied: (c.gear ?? []).filter(g => g.notable).map(g => ({slot: g.slot, name: g.name, fame: g.fame, epithet: g.epithet ?? null}))}; }
