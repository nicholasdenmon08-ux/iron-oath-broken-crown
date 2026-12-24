// Tilemap for a settlement scene (graphics-011). Pure and deterministic: turns the authoritative settlement
// view (GET /settlement) and its town plan into tile layers drawn from two CC0 tilesheets by Kenney
// (assets/kenney/tiny-town.png and tiny-dungeon.png, 16 px tiles, 12 columns). The Phaser client renders
// these layers; tests check them in Node. Nothing here invents people or places.
import {WORLD, layoutSettlement, rng} from './settlement-art.js?v=3';
import {professionIds} from './figure-art.js?v=3'; // lane #63: the player's own actor carries an object map

export const TILE = 16;
export const COLS = Math.floor(WORLD.width / TILE), ROWS = Math.floor(WORLD.height / TILE);
export const SHEETS = {town: '/assets/kenney/tiny-town.png', dungeon: '/assets/kenney/tiny-dungeon.png'};

// Tiny Town indices.
const T = {
  grass: 0, grassTuft: 1, grassFlower: 2, path: 43,
  dirt: [12, 13, 14, 24, 25, 26, 36, 37, 38],
  treeTop: 4, treeFoot: 16, autumnTop: 3, autumnFoot: 15, shrub: 28, autumnShrub: 27, bush: 5, mushrooms: 29,
  fence: [80, 81, 82], sign: 83, cart: 57, well: [92, 104], barrel: 130, bucket: 131, logs: 106, hive: 94, target: 95,
  roof: {grey: [[48, 49, 50], [60, 61, 62], 51, 63], red: [[52, 53, 54], [64, 65, 66], 55, 67]},
  wall: {wood: [[72, 73, 75], [84, 85, 86, 87]], stone: [[76, 77, 79], [88, 89, 90, 91]]},
  castle: {top: [96, 97, 98, 108, 109, 110, 120, 121, 122], battlement: [99, 100, 101, 102], gate: 111, arch: 113, window: 125, wall: 126},
};
// Tiny Dungeon indices: people (never monsters), interior furnishings, equipment icons.
export const PEOPLE_FRAMES = [85, 86, 87, 88, 96, 97, 98, 99, 100, 111, 112, 84];
const ROLE_FRAMES = [[/knight|soldier|guard|captain|marshal|squire|lord|lady/i, [96, 97, 87]], [/scholar|clergy|priest|seer|sorcer|witch|wizard|monk/i, [84, 111, 100]], [/explorer|hunter|ranger|sailor/i, [112, 88]]];
export const D = {floor: 0, floorAlt: [0, 0], wall: 40, wallTop: 28, door: 45, banner: 29, table: 72, stool: 73, shelf: 63, shelfTall: 75, barrel: 66, chest: 89, keg: 82, anvil: 74, hearth: [4, 5, 16, 17]};
export const ITEM_ICONS = {combat: ['dungeon', 104], shield: ['dungeon', 102], potion: ['dungeon', 114], book: ['dungeon', 63], tool: ['town', 129], farm: ['town', 116], key: ['town', 117], keepsake: ['town', 93], riding: ['town', 57], chest: ['dungeon', 89]};

const STYLE = {
  house: ['red', 'wood'], tavern: ['red', 'wood'], library: ['grey', 'stone'], hall: ['grey', 'stone'], chapel: ['grey', 'stone'],
  smithy: ['grey', 'stone'], barracks: ['grey', 'stone'], stable: ['red', 'wood'], stall: ['red', 'wood'],
};

export function frameFor(person) {
  const r = rng('frame:' + person?.id), role = ROLE_FRAMES.find(([re]) => professionIds(person).concat(person?.rank ?? []).some(p => re.test(p)));
  const pool = role ? role[1] : PEOPLE_FRAMES;
  return pool[Math.floor(r() * pool.length)];
}
// A distinct tint per identity so figures that share a body sprite are still told apart. The portrait,
// not the sprite, is the identity art; tints only help find the same person again in the street.
export function tintFor(id) { const r = rng('tint:' + id); const c = () => 205 + Math.floor(r() * 50); return (c() << 16) | (c() << 8) | c(); }

// Building footprint in tiles: (tx, ty) is the top-left; the door sits on the bottom row.
export function footprint(b) {
  const tw = Math.max(b.kind === 'well' ? 1 : 3, Math.round(b.w / TILE)), th = Math.max(b.kind === 'well' ? 2 : 3, Math.round(b.h / TILE));
  const tx = Math.round(b.x / TILE - tw / 2), ty = Math.round(b.y / TILE) - th;
  return {tx, ty, tw, th, door: [tx + Math.floor(tw / 2), ty + th]};
}

function buildingTiles(b, f, r) {
  const out = [], put = (x, y, i) => out.push([f.tx + x, f.ty + y, i]);
  const {tw, th} = f;
  if (b.kind === 'well') { put(0, 0, T.well[0]); put(0, 1, T.well[1]); return out; }
  if (b.kind === 'market') { // an open square of packed earth with carts, barrels and a sign
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) put(x, y, T.dirt[(y === 0 ? 0 : y === th - 1 ? 6 : 3) + (x === 0 ? 0 : x === tw - 1 ? 2 : 1)]);
    return out;
  }
  if (b.kind === 'keep') {
    const c = T.castle, mid = Math.floor(tw / 2); // a curtain-wall facade: battlements, masonry, gatehouse
    for (let x = 0; x < tw; x++) put(x, 0, c.battlement[x === 0 ? 0 : x === tw - 1 ? 3 : 1 + (x % 2)]);
    for (let y = 1; y < th; y++) for (let x = 0; x < tw; x++) put(x, y, x === mid && y === th - 1 ? c.gate : x === mid && y === th - 2 ? c.arch : (x + y) % 4 === 1 && y < th - 1 ? c.window : c.wall);
    return out;
  }
  const [roofKind, wallKind] = STYLE[b.kind] ?? STYLE.house, roof = T.roof[roofKind], wall = T.wall[wallKind];
  const wallRows = th >= 4 ? 2 : 1, roofRows = th - wallRows, mid = Math.floor(tw / 2), gable = tw >= 5 || b.kind === 'chapel' || b.kind === 'house';
  for (let y = 0; y < roofRows; y++) for (let x = 0; x < tw; x++) {
    const row = y === roofRows - 1 ? roof[1] : roof[0], g = gable && x === mid && y >= roofRows - 2;
    put(x, y, g ? (y === roofRows - 1 ? roof[3] : roof[2]) : row[x === 0 ? 0 : x === tw - 1 ? 2 : 1]);
  }
  if (wallRows === 2) for (let x = 0; x < tw; x++) put(x, roofRows, wall[0][x === 0 ? 0 : x === tw - 1 ? 2 : 1]);
  const doors = b.kind === 'tavern' || b.kind === 'hall' || b.kind === 'stable' ? [wall[1][2], wall[1][3]] : [wall[1][1]];
  const start = mid - (doors.length > 1 ? 1 : 0);
  for (let x = 0; x < tw; x++) put(x, th - 1, x >= start && x < start + doors.length ? doors[x - start] : (x % 2 === 0 || r() < .3) ? wall[1][0] : wall[0][1]);
  return out;
}

// The scene's layers and objects for one settlement.
export function settlementMap(view) {
  const plan = layoutSettlement(view), r = rng('tiles:' + view.place.id);
  const autumn = /autumn|fall/i.test(view.region?.season ?? ''), winter = /winter/i.test(view.region?.season ?? '');
  const ground = Array.from({length: ROWS}, () => Array.from({length: COLS}, () => { const k = r(); return k < .06 ? T.grassTuft : k < .085 && !winter ? T.grassFlower : T.grass; }));
  const blocked = Array.from({length: ROWS}, () => new Array(COLS).fill(0));
  const inside = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
  // Plaza at the centre, then roads from it to every public building.
  const [cx, cy] = plan.centre.map(v => Math.round(v / TILE)), pw = 9, ph = 5;
  if (plan.buildings[0]?.kind !== 'market') for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const gx = cx - 4 + x, gy = cy - 2 + y; if (inside(gx, gy)) ground[gy][gx] = T.dirt[(y === 0 ? 0 : y === ph - 1 ? 6 : 3) + (x === 0 ? 0 : x === pw - 1 ? 2 : 1)]; }
  const paths = new Set();
  const road = (x0, y0, x1, y1) => { // L-shaped lanes read better on a tile grid than diagonals
    const lay = (x, y) => { if (inside(x, y) && !T.dirt.includes(ground[y][x])) { ground[y][x] = T.path; paths.add(x + ',' + y); } };
    const sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
    for (let x = x0; x !== x1 + sx && sx; x += sx) { lay(x, y0); lay(x, y0 + 1); }
    for (let y = y0; y !== y1 + sy && sy; y += sy) { lay(x1, y); lay(x1 + 1, y); }
  };
  const buildings = plan.buildings.map(b => ({...b, ...footprint(b)}));
  for (const b of buildings) if (b.kind !== 'house' || b.placeId) road(cx, cy, b.door[0], b.door[1]);
  for (const b of buildings.filter(b => b.kind === 'house' && !b.placeId)) { // dwellings join the nearest lane
    let best = null, d = Infinity; for (const k of paths) { const [x, y] = k.split(',').map(Number), e = Math.abs(x - b.door[0]) + Math.abs(y - b.door[1]); if (e < d) { d = e; best = [x, y]; } }
    if (best && d < 18) road(best[0], best[1], b.door[0], b.door[1]);
  }
  const deco = Array.from({length: ROWS}, () => new Array(COLS).fill(-1));
  for (const b of buildings) {
    for (const [x, y, i] of buildingTiles(b, b, r)) if (inside(x, y)) { deco[y][x] = i; if (b.kind !== 'market') blocked[y][x] = 1; }
    if (b.kind === 'market') { const items = [T.cart, T.barrel, T.barrel, T.bucket, T.logs, T.sign]; items.forEach((i, k) => { const x = b.tx + 1 + (k * 2) % Math.max(1, b.tw - 2), y = b.ty + 1 + Math.floor(k * 2 / Math.max(1, b.tw - 2)); if (inside(x, y) && y < b.ty + b.th - 1) { deco[y][x] = i; blocked[y][x] = 1; } }); }
    if (b.kind === 'tavern' && inside(b.tx - 1, b.ty + b.th - 1)) deco[b.ty + b.th - 1][b.tx - 1] = T.barrel;
    if (b.kind === 'barracks' && inside(b.tx + b.tw, b.ty + b.th - 1)) deco[b.ty + b.th - 1][b.tx + b.tw] = T.target;
    if (b.kind === 'house' && !b.placeId && r() < .35) { const y = b.ty + b.th; for (let x = b.tx - 1; x <= b.tx + b.tw; x++) if (inside(x, y) && !paths.has(x + ',' + y) && deco[y][x] < 0 && (x < b.door[0] - 1 || x > b.door[0] + 1)) deco[y][x] = T.fence[x === b.tx - 1 ? 0 : x === b.tx + b.tw ? 2 : 1]; }
  }
  // Trees are sprites (they overlap people), kept off lanes and buildings.
  const trees = [];
  for (const t of plan.trees) {
    const x = Math.round(t.x / TILE), y = Math.round(t.y / TILE);
    if (!inside(x, y) || !inside(x, y - 1) || blocked[y][x] || paths.has(x + ',' + y) || deco[y][x] >= 0) continue;
    const tall = t.s > .95, top = autumn ? T.autumnTop : T.treeTop, foot = autumn ? T.autumnFoot : T.treeFoot;
    trees.push(tall ? {x, y, frames: [top, foot]} : {x, y, frames: [autumn ? T.autumnShrub : r() < .3 ? T.bush : T.shrub]});
    blocked[y][x] = 1;
  }
  for (let i = 0; i < 260 && trees.length < 90; i++) { // woodland around the edge of town
    const edge = r() < .5, x = edge ? (r() < .5 ? Math.floor(r() * 6) : COLS - 1 - Math.floor(r() * 6)) : Math.floor(r() * COLS), y = edge ? 1 + Math.floor(r() * (ROWS - 1)) : (r() < .5 ? 1 + Math.floor(r() * 4) : ROWS - 1 - Math.floor(r() * 4));
    if (blocked[y][x] || blocked[y - 1]?.[x] || paths.has(x + ',' + y) || deco[y][x] >= 0) continue;
    const top = autumn ? T.autumnTop : T.treeTop, foot = autumn ? T.autumnFoot : T.treeFoot;
    trees.push(r() < .6 ? {x, y, frames: [top, foot]} : {x, y, frames: [autumn ? T.autumnShrub : T.shrub]}); blocked[y][x] = 1;
  }
  trees.sort((a, b) => a.y - b.y);
  for (let i = 0; i < 18; i++) { const x = Math.floor(r() * COLS), y = Math.floor(r() * ROWS); if (!blocked[y][x] && !paths.has(x + ',' + y) && deco[y][x] < 0 && T.grass === ground[y][x]) deco[y][x] = r() < .5 ? T.mushrooms : T.bush; }
  // Where the player stands on arrival: the open lane or square cell nearest the centre.
  let spawn = [cx, cy + 1], best = Infinity;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!blocked[y][x] && (paths.has(x + ',' + y) || T.dirt.includes(ground[y][x]))) { const d = Math.abs(x - cx) + Math.abs(y - cy); if (d < best) { best = d; spawn = [x, y]; } }
  return {cols: COLS, rows: ROWS, tile: TILE, ground, deco, blocked, trees, buildings, centre: [cx, cy], spawn, paths: [...paths].map(k => k.split(',').map(Number)), plan, season: winter ? 'winter' : autumn ? 'autumn' : 'green'};
}

// Shortest walk on the tile grid (4-neighbour BFS). People keep to the lanes when a lane route exists.
export function walkPath(map, from, to) {
  const lanes = new Set(map.paths.map(([x, y]) => y * map.cols + x));
  return bfs(map, from, to, k => lanes.has(k)) ?? bfs(map, from, to, () => true);
}
function bfs(map, from, to, allowed) {
  const C = map.cols, key = (x, y) => y * C + x, start = key(...from), goal = key(...to), prev = new Int32Array(C * map.rows).fill(-2), queue = [start];
  prev[start] = -1;
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h]; if (k === goal) break;
    const x = k % C, y = (k - x) / C;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= C || ny >= map.rows) continue;
      const n = key(nx, ny);
      if (prev[n] !== -2 || (n !== goal && (map.blocked[ny][nx] || !allowed(n)))) continue;
      prev[n] = k; queue.push(n);
    }
  }
  if (prev[goal] === -2) return null;
  const out = []; for (let k = goal; k !== -1; k = prev[k]) out.push([k % C, Math.floor(k / C)]);
  return out.reverse();
}

// Tavern or library interior: a room of 20 x 12 tiles from the dungeon sheet, with seats for patrons.
// The Grand Library's seat ({grand: true}) is a wider hall of three rooms: reading room, scriptorium, archive.
export function interiorMap(kind, id, opts = {}) {
  if (kind === 'library' && opts.grand) return grandLibraryInterior(id);
  if (BUILDING_ROOMS[kind]) return buildingInterior(kind, id);
  const W = 20, H = 12, r = rng('interior:' + id), floor = [], deco = [], seats = [];
  for (let y = 0; y < H; y++) { floor.push([]); deco.push([]); for (let x = 0; x < W; x++) { const wall = y < 2 || x === 0 || x === W - 1; floor[y].push(wall ? (y === 0 ? D.wallTop : D.wall) : r() < .1 ? D.floorAlt[Math.floor(r() * 2)] : D.floor); deco[y].push(-1); } }
  deco[H - 1][Math.floor(W / 2)] = D.door;
  if (kind === 'library') {
    for (let x = 2; x < W - 2; x += 2) deco[1][x] = D.shelfTall;
    for (const [x, y] of [[4, 5], [9, 5], [14, 5], [6, 8], [12, 8]]) { deco[y][x] = D.table; seats.push([x - 1, y], [x + 1, y]); }
  } else {
    deco[1][3] = D.banner; deco[1][W - 4] = D.banner;
    for (let x = 6; x < 14; x++) deco[2][x] = x === 6 || x === 13 ? D.keg : D.table; // the bar
    for (const [x, y] of [[4, 6], [10, 6], [16, 6], [6, 9], [14, 9]]) { deco[y][x] = D.table; seats.push([x - 1, y], [x + 1, y], [x, y + 1]); }
    deco[3][1] = D.barrel; deco[4][1] = D.barrel; deco[H - 2][W - 2] = D.chest;
  }
  return {cols: W, rows: H, floor, deco, seats, hearth: kind === 'library' ? null : [Math.floor(W / 2), 1], door: [Math.floor(W / 2), H - 1]};
}

// The Grand Library of Nicholi De'mon: 30 x 14 tiles. Partition walls with open arches split three rooms;
// zones carry the room ids that the library panel uses (reading, scriptorium, archive).
function grandLibraryInterior(id) {
  const W = 30, H = 14, r = rng('interior:' + id), floor = [], deco = [];
  for (let y = 0; y < H; y++) { floor.push([]); deco.push([]); for (let x = 0; x < W; x++) { const wall = y < 2 || x === 0 || x === W - 1; floor[y].push(wall ? (y === 0 ? D.wallTop : D.wall) : r() < .08 ? D.floorAlt[Math.floor(r() * 2)] : D.floor); deco[y].push(-1); } }
  for (const px of [10, 20]) for (let y = 2; y < H - 1; y++) if (y !== 7 && y !== 8) floor[y][px] = D.wall; // partitions with an arch
  const door = [15, H - 1]; deco[door[1]][door[0]] = D.door;
  const seats = {reading: [], scriptorium: [], archive: []};
  // reading room: tall cases on the north wall, four reading tables
  for (let x = 2; x <= 8; x += 2) deco[1][x] = D.shelfTall;
  for (const [x, y] of [[3, 4], [7, 4], [3, 10], [7, 10]]) { deco[y][x] = D.table; seats.reading.push([x - 1, y], [x + 1, y]); }
  deco[1][5] = D.banner;
  // scriptorium: copying desks with stools, an ink chest
  for (const [x, y] of [[12, 4], [16, 4], [12, 9], [16, 9], [18, 6]]) { deco[y][x] = D.table; deco[y + 1][x] = D.stool; seats.scriptorium.push([x, y + 1]); }
  deco[2][19] = D.chest; deco[1][15] = D.banner;
  // archive: ranks of cases, a strongbox for the records
  for (let x = 21; x <= 28; x++) deco[1][x] = x % 2 ? D.shelfTall : D.shelf;
  for (const y of [4, 7, 10]) for (let x = 22; x <= 27; x++) if (x !== 24) deco[y][x] = D.shelf;
  deco[12][28] = D.chest;
  seats.archive.push([24, 5], [24, 8], [24, 11]);
  const zones = [{id: 'reading', label: 'Reading room', x: 1, y: 2, w: 9, h: 11}, {id: 'scriptorium', label: 'Scriptorium', x: 11, y: 2, w: 9, h: 11}, {id: 'archive', label: 'Archive', x: 21, y: 2, w: 8, h: 11}];
  return {cols: W, rows: H, floor, deco, seats: seats.reading, roomSeats: seats, zones, hearth: null, door, grand: true};
}

// The town's own buildings (settlement-interiors.js): a room per kind with its furnishings, places to sit or
// stand ("seats") and working stations for the people whose calling belongs there (the smith at the anvil, the
// priest at the altar, the sergeant by the weapon racks). Deterministic per building.
const SWORD = 104, SHIELD = 102;
const BUILDING_ROOMS = {
  smithy: {w: 16, h: 11, hearth: [3, 1], build(put, seats, st) {
    put(3, 1, null); for (const [x, y] of [[5, 4], [9, 4]]) { put(x, y, D.anvil); st.push([x, y + 1]); }
    for (let x = 8; x < 14; x += 2) put(x, 1, SWORD); put(13, 1, SHIELD);
    put(1, 3, D.barrel); put(1, 4, D.barrel); put(14, 3, D.keg); put(14, 8, D.chest); put(12, 6, D.table);
    seats.push([11, 6], [13, 6], [6, 8], [10, 8]);
  }},
  chapel: {w: 14, h: 14, hearth: null, build(put, seats, st) {
    put(7, 2, D.table); put(6, 1, D.banner); put(8, 1, D.banner); st.push([7, 3]);
    for (const y of [6, 8, 10]) for (const x of [3, 4, 9, 10]) { put(x, y, D.stool); seats.push([x, y + 1]); }
    put(1, 2, D.chest); put(12, 2, D.shelfTall);
  }},
  barracks: {w: 18, h: 11, hearth: [9, 1], build(put, seats, st) {
    for (let x = 2; x < 7; x += 2) put(x, 1, SWORD); for (let x = 12; x < 17; x += 2) put(x, 1, SHIELD);
    for (const x of [2, 5, 12, 15]) { put(x, 8, D.chest); seats.push([x, 7]); }
    for (let x = 6; x < 12; x++) put(x, 5, D.table); for (const x of [6, 8, 10]) { seats.push([x, 4], [x + 1, 6]); }
    st.push([3, 3], [14, 3], [9, 3]);
  }},
  keep: {w: 18, h: 12, hearth: [3, 1], build(put, seats, st) {
    put(9, 2, D.chest); put(7, 1, D.banner); put(11, 1, D.banner); st.push([8, 3], [10, 3]);
    for (let x = 4; x < 14; x++) put(x, 6, D.table); for (let x = 4; x < 14; x += 2) seats.push([x, 5], [x + 1, 7]);
    for (let x = 14; x < 17; x++) put(x, 1, x % 2 ? SWORD : SHIELD); st.push([15, 3]);
  }},
  hall: {w: 18, h: 12, hearth: [15, 1], build(put, seats, st) {
    put(9, 2, D.table); put(8, 1, D.banner); put(10, 1, D.banner); st.push([9, 3]);
    for (let x = 3; x < 15; x++) put(x, 7, D.table); for (let x = 3; x < 15; x += 2) seats.push([x, 6], [x + 1, 8]);
    put(1, 3, D.shelfTall); put(16, 9, D.chest);
  }},
  house: {w: 12, h: 9, hearth: [2, 1], build(put, seats, st) {
    put(6, 4, D.table); put(5, 4, D.stool); put(7, 4, D.stool); seats.push([5, 5], [7, 5], [6, 3]);
    put(9, 2, D.chest); put(10, 2, D.shelf); put(1, 6, D.barrel); st.push([3, 3]);
    seats.push([9, 6], [3, 6]);
  }},
  stable: {w: 16, h: 10, hearth: null, build(put, seats, st) {
    for (const x of [3, 6, 9, 12]) { put(x, 3, D.barrel); put(x, 5, D.chest); }
    put(1, 2, D.keg); put(14, 2, D.keg); st.push([4, 4], [10, 4]); seats.push([2, 7], [7, 7], [12, 7]);
  }},
};
function buildingInterior(kind, id) {
  const R = BUILDING_ROOMS[kind], W = R.w, H = R.h, r = rng('interior:' + id), floor = [], deco = [], seats = [], stations = [];
  for (let y = 0; y < H; y++) { floor.push([]); deco.push([]); for (let x = 0; x < W; x++) { const wall = y < 2 || x === 0 || x === W - 1; floor[y].push(wall ? (y === 0 ? D.wallTop : D.wall) : r() < .1 ? D.floorAlt[Math.floor(r() * 2)] : D.floor); deco[y].push(-1); } }
  const door = [Math.floor(W / 2), H - 1]; deco[door[1]][door[0]] = D.door;
  const put = (x, y, i) => { if (i != null && y >= 0 && y < H && x > 0 && x < W - 1) deco[y][x] = i; };
  R.build(put, seats, stations);
  return {cols: W, rows: H, floor, deco, seats, stations, hearth: R.hearth, door, kind};
}
