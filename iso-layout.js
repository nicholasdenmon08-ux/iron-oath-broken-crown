// Isometric settlement layout: pure and deterministic (same place, same layout across visits and restarts).
// It projects the existing settlement plan (settlement-map.js: buildings, lanes, walk graph) into a 2:1
// isometric world and adds what the art needs: one distinct design per finished building, defensive walls
// for towns, gardens, farmland, a river where the canonical terrain has one, and engine-cast shadows.
// Nothing here invents people or activity; it only describes places and structures.
import {rng} from './settlement-art.js?v=3';
import {STYLES, styleFor, pick, PROJECTION} from './regional-styles.js?v=1';

export const HW = PROJECTION.tileWidth / 2, HH = PROJECTION.tileHeight / 2, ZU = PROJECTION.pixelsPerMetreVertical;
export const PAD_TOP = 420; // room above the top corner for tall roofs and towers

const ROAD = new Set([43]), PLAZA = new Set([12, 13, 14, 24, 25, 26, 36, 37, 38]);
const PROPS = {5: 'bush', 27: 'shrub', 28: 'shrub', 29: 'flowers', 57: 'cart', 106: 'logs', 130: 'barrel', 131: 'bucket', 95: 'target'}; // fences and signposts await proper art (they read as noise at this scale)
import {settlementProfile} from './settlement-profile.js?v=1';

export const RING = 14; // countryside drawn around the settlement plan (fields, woodland, river); the walk graph is unchanged
export function projector(cols, rows, ring = RING) {
  const C = cols + 2 * ring, R = rows + 2 * ring, ox = R * HW, oy = PAD_TOP;
  const toWorld = (c, r, z = 0) => [ox + (c - r) * HW, oy + (c + r + 2 * ring) * HH - z * ZU]; // plan cells; (c - r) is ring-invariant
  return {
    ring, ox, oy, width: (C + R) * HW, height: (C + R) * HH + PAD_TOP, toWorld,
    toCell: (x, y) => { const X = (x - ox) / HW, Y = (y - oy) / HH - 2 * ring; return [Math.floor((X + Y) / 2), Math.floor((Y - X) / 2)]; },
    depth: (c, r) => oy + (c + r + 2 * ring) * HH,
  };
}

// Distinct finished designs: modular parts, combined per building and re-rolled until no two match.
function designFor(b, style, r) {
  const big = b.tw * b.th, civic = ['hall', 'keep', 'chapel', 'library', 'tavern'].includes(b.kind);
  const material = b.kind === 'chapel' || b.kind === 'library' || b.kind === 'keep' ? (style.walls.mudbrick ? 'sandstone' : 'stone')
    : b.kind === 'hall' ? (style.walls.mudbrick ? 'sandstone' : r() < .6 ? 'stone' : pick(style.walls, r()))
    : b.kind === 'smithy' ? (style.walls.mudbrick ? 'mudbrick' : 'stone') : pick(style.walls, r());
  const roofKind = style.roofs.flat ? (b.kind === 'chapel' || b.kind === 'library' || (b.kind === 'hall' && r() < .5) ? 'dome' : 'flat')
    : b.kind === 'chapel' ? 'gable' : r() < .3 && big > 20 ? 'hip' : 'gable';
  const roofMat = roofKind === 'flat' || roofKind === 'dome' ? 'flat' : b.kind === 'chapel' || b.kind === 'library' ? (style.roofs.slate ? 'slate' : pick(style.roofs, r())) : pick(style.roofs, r());
  const palette = k => style[k] ?? style.thatch;
  const choose = arr => arr[Math.floor(r() * arr.length)];
  const storeys = b.kind === 'chapel' ? 2 : b.kind === 'hall' || b.kind === 'keep' ? 3 : b.kind === 'tavern' ? 2 + (r() < .4 ? 1 : 0) : b.kind === 'library' ? 2 : b.kind === 'smithy' || b.kind === 'stable' ? 1 : 1 + (r() < (big > 18 ? .6 : .3) ? 1 : 0);
  return {
    kind: b.kind, material, storeys, storeyH: +(2.7 + r() * .5).toFixed(2),
    ridge: b.tw >= b.th ? (r() < .82 ? 'x' : 'y') : (r() < .82 ? 'y' : 'x'), roof: roofKind, roofMat, roofColour: choose(palette(roofMat === 'flat' ? 'plaster' : roofMat)),
    pitch: +(roofMat === 'thatch' || roofMat === 'reed' ? 1.0 + r() * .25 : b.kind === 'chapel' ? 1.25 : style.climate === 'cold' ? 1.05 + r() * .2 : .65 + r() * .3).toFixed(2),
    plaster: choose(style.plaster), timber: choose(style.timber), stone: choose(style.stone), trim: choose(style.trims),
    pattern: ['panels', 'braced', 'close-studded', 'herringbone'][Math.floor(r() * 4)], stoneGround: material === 'timber' && r() < .35,
    jetty: material === 'timber' && storeys > 1 && r() < .55, chimneys: b.kind === 'well' ? 0 : civic ? 2 : r() < .75 ? 1 : 2, chimneyAt: +r().toFixed(2),
    annex: !civic && b.kind === 'house' && !style.roofs.flat && r() < .45 ? (r() < .5 ? 'lean-to' : 'woodstore') : null, dormers: roofKind === 'gable' && storeys < 3 && r() < .35 ? 1 + Math.floor(r() * 2) : 0,
    windowStep: +(1.1 + r() * .7).toFixed(2), shutters: r() < .6, flowerBoxes: r() < (b.kind === 'house' ? .4 : .2), lantern: b.kind === 'tavern' || r() < .15,
    tower: b.kind === 'chapel' ? 'spire' : b.kind === 'hall' || b.kind === 'keep' ? (r() < .5 ? 'crenellated' : 'pyramid') : null,
    sign: {tavern: 'tankard', smithy: 'anvil', library: 'book', stable: 'horseshoe'}[b.kind] ?? null,
    weathering: +r().toFixed(2), seed: Math.floor(r() * 1e9),
  };
}
export const designSignature = d => JSON.stringify({...d, seed: undefined, weathering: undefined});

function octagon(c0, r0, c1, r1, cut) { return [[c0 + cut, r0], [c1 - cut, r0], [c1, r0 + cut], [c1, r1 - cut], [c1 - cut, r1], [c0 + cut, r1], [c0, r1 - cut], [c0, r0 + cut]]; }
const inside = (poly, c, r) => { let k = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > r) !== (yj > r) && c < (xj - xi) * (r - yi) / (yj - yi) + xi) k = !k; } return k; };

export function isoLayout(view, map) {
  const style = styleFor(view.region), P = projector(map.cols, map.rows), seed = view.place.id;
  const profile = view.profile ?? settlementProfile(view.place) ?? settlementProfile({...view.place, type: 'village'});
  const SEASONS = ['spring', 'summer', 'autumn', 'winter'], season = [view.region?.season, map.season].find(x => SEASONS.includes(x)) ?? 'spring'; // the server's season (the tile map only knew 'green')
  const occupied = map.blocked.map(row => row.map(() => false)); // buildings only (trees give way to fields)
  for (const b of map.buildings) for (let r = b.ty - 1; r <= b.ty + b.th; r++) for (let c = b.tx - 1; c <= b.tx + b.tw; c++) if (occupied[r]) occupied[r][c] = true;
  const roadAt = (c, r) => ROAD.has(map.ground[r]?.[c]); const plazaAt = (c, r) => PLAZA.has(map.deco[r]?.[c]);
  // Buildings: every finished building gets its own design; collisions are re-rolled.
  const seen = new Set();
  const buildings = map.buildings.map(b => {
    let d, k = 0; do { d = designFor(b, style, rng('design:' + seed + ':' + b.id + ':' + k)); k++; } while (b.kind !== 'market' && b.kind !== 'well' && seen.has(designSignature(d)) && k < 40);
    seen.add(designSignature(d));
    const [x, y] = P.toWorld(b.tx, b.ty);
    return {...b, design: d, world: [x, y], depth: P.depth(b.tx + b.tw, b.ty + b.th)};
  });
  // Town defences: an octagonal curtain around every building with a margin, gatehouses on the lanes out.
  let walls = null;
  if (profile.walls && buildings.length) {
    const m = profile.walls === 'curtain' ? 3 : 2, c0 = Math.max(2, Math.min(...buildings.map(b => b.tx)) - m), r0 = Math.max(2, Math.min(...buildings.map(b => b.ty)) - m);
    const c1 = Math.min(map.cols - 3, Math.max(...buildings.map(b => b.tx + b.tw)) + m), r1 = Math.min(map.rows - 3, Math.max(...buildings.map(b => b.ty + b.th)) + m + 2);
    const poly = octagon(c0, r0, c1, r1, 0); // rectangular curtain: every run is axis-aligned and depth-sorts cleanly
    const gates = profile.walls === 'curtain' ? [[Math.round((c0 + c1) / 2), r1, 'x'], [c1, Math.round((r0 + r1) / 2), 'y']] : [[Math.round((c0 + c1) / 2), r1, 'x']];
    const runs = [], towers = [[c0, r0], [c1, r0], [c1, r1], [c0, r1]], isGate = (x, y) => gates.some(([gx, gy]) => Math.abs(gx - x) < 1.6 && Math.abs(gy - y) < 1.6);
    for (const [ax, ay, bx, by] of [[c0, r0, c1, r0], [c1, r0, c1, r1], [c0, r1, c1, r1], [c0, r0, c0, r1]]) {
      const len = Math.abs(bx - ax) + Math.abs(by - ay), n = Math.max(1, Math.round(len / 3)), dx = (bx - ax) / n, dy = (by - ay) / n;
      for (let k = 0; k < n; k++) { const a = [ax + dx * k, ay + dy * k], b = [ax + dx * (k + 1), ay + dy * (k + 1)], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; runs.push({a, b, gate: isGate(...mid)}); if (k && k % 4 === 0 && profile.walls === 'curtain') towers.push(a); }
    }
    for (const run of runs) run.gate = false; // each gate takes the run nearest to it
    for (const [gx, gy] of gates) { let best = null, bd = 1e9; for (const run of runs) { const d = Math.hypot((run.a[0] + run.b[0]) / 2 - gx, (run.a[1] + run.b[1]) / 2 - gy); if (d < bd) { bd = d; best = run; } } if (best) best.gate = true; }
    // curtain: full defences; enclosure (manor) and precinct (monastery): a low wall, gate posts, no towers
    walls = {kind: profile.walls, low: profile.walls !== 'curtain', poly, gates, runs, towers: profile.walls === 'curtain' ? towers : [], rect: [c0, r0, c1, r1], style: style.defences, inside: (c, r) => inside(poly, c + .5, r + .5)};
  }
  // Gardens behind houses (north side), farmland outside the walls, river on canonical river terrain.
  const gardens = [], fields = [], props = [];
  for (const b of buildings.filter(b => b.kind === 'house')) {
    const r = rng('garden:' + seed + ':' + b.id); const gr = b.ty - 2;
    if (gr >= 1 && r() < .75) gardens.push({c: b.tx + 1, r: gr, w: Math.max(2, b.tw - 2), h: 2, kind: r() < .5 ? 'vegetables' : r() < .5 ? 'herbs' : 'flowers'});
  }
  const crops = style.crops, K = RING, lo = -K, hiC = map.cols + K, hiR = map.rows + K;
  const river = profile.water ? {kind: profile.water === 'sea' ? 'coast' : 'river', band: map.rows + Math.round(K * .45), width: profile.water === 'sea' ? K : 3} : null;
  const wet = (c, r) => river && r >= river.band - 1;
  const busy = (c, r) => (c >= 0 && r >= 0 && c < map.cols && r < map.rows) && (occupied[r][c] || roadAt(c, r) || plazaAt(c, r));
  for (let r0 = lo + 1; r0 < hiR - 5; r0 += 6) for (let c0 = lo + 1; c0 < hiC - 7; c0 += 8) {
    const R = rng('field:' + seed + ':' + c0 + ':' + r0), w = 6 + Math.floor(R() * 2), h = 4 + Math.floor(R() * 2);
    let ok = true; for (let r = r0; r < r0 + h && ok; r++) for (let c = c0; c < c0 + w; c++) if (busy(c, r) || walls?.inside(c, r) || wet(c, r) || (!walls && c >= 0 && r >= 0 && c < map.cols && r < map.rows && Math.hypot(c - map.centre[0], r - map.centre[1]) < 16)) { ok = false; break; }
    if (!ok || R() < .22) continue;
    if (R() > profile.fields) continue; // estates and villages are ringed by farmland; castles stand in open country
    const pasture = profile.countryside?.pasture && R() < .35; // only where the province really raises horses or wool
    fields.push({c: c0, r: r0, w, h, crop: pasture ? 'meadow' : crops[Math.floor(R() * crops.length)], pasture, stock: pasture ? (profile.countryside.horses && (!profile.countryside.sheep || R() < .5) ? 'horses' : 'sheep') : null, rows: R() < .5 ? 'x' : 'y', hedge: pasture || R() < .6});
  }
  const inField = (c, r) => fields.some(f => c >= f.c - 1 && c <= f.c + f.w && r >= f.r - 1 && r <= f.r + f.h);
  const treeCells = map.trees.map(t => [t.x, t.y]);
  for (let r = lo; r < hiR; r++) for (let c = lo; c < hiC; c++) { // woodland in the countryside ring, clumped by a hashed density field
    if (c >= 0 && r >= 0 && c < map.cols && r < map.rows) continue;
    const R = rng('wood:' + seed + ':' + (c >> 2) + ':' + (r >> 2)), dense = R(), q = rng('t:' + seed + ':' + c + ':' + r)();
    if (q < (dense > .6 ? .32 : .03) * profile.woods) treeCells.push([c, r]);
  }
  const trees = treeCells.filter(([c, r]) => !inField(c, r) && !(walls && walls.inside(c, r)) && !wet(c, r) && !busy(c, r)).map(([c, r]) => {
    const R = rng('tree:' + seed + ':' + c + ':' + r); const species = pick(style.vegetation, R());
    return {c, r, species, variant: Math.floor(R() * 6), scale: +(0.85 + R() * .4).toFixed(2), world: P.toWorld(c + .5, r + .5), depth: P.depth(c + 1, r + 1)};
  });
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) { const k = PROPS[map.deco[r][c]]; if (k) props.push({c, r, kind: k, world: P.toWorld(c + .5, r + .5), depth: P.depth(c + 1, r + 1)}); }
  // Ports: a timber quay from the harbour down to the water and moored fishing boats (decorative, non-authoritative;
  // the province's canonical fish or coast). Mills: the wheel faces the river.
  const quays = [], boats = [];
  if (river) for (const b of buildings.filter(b => b.kind === 'harbour' || (b.kind === 'mill' && river.kind === 'river'))) {
    const c = b.tx + Math.floor(b.tw / 2) - 1, r0 = b.ty + b.th, r1 = river.band + (b.kind === 'harbour' ? 3 : 0);
    quays.push({c, r0, r1, w: b.kind === 'harbour' ? 3 : 2, kind: b.kind});
    if (b.kind === 'harbour' && profile.countryside?.fishing) { const R = rng('boats:' + seed); for (let k = 0; k < 3; k++) boats.push({c: c + (k % 2 ? 4 : -3) + R() * 1.5, r: river.band + 1.5 + k * 1.6, variant: Math.floor(R() * 4), world: P.toWorld(c + (k % 2 ? 4 : -3), river.band + 1.5 + k * 1.6), depth: P.depth(c + 5, river.band + 3 + k * 1.6)}); }
  }
  // A real siege camp (from the simulation, observed viewers only): tents in rows outside the main gate.
  let camp = null;
  if (view.encampment && walls) {
    const [c0, , c1, r1] = walls.rect, R = rng('camp:' + seed), tents = [];
    for (let k = 0; k < 12; k++) { const c = c0 + 2 + (k % 6) * 3 + R(), r = r1 + 5 + Math.floor(k / 6) * 3 + R(); tents.push({c, r, variant: Math.floor(R() * 3), world: P.toWorld(c, r), depth: P.depth(c + 2, r + 2)}); }
    camp = {...view.encampment, tents, banner: P.toWorld((c0 + c1) / 2, r1 + 4)};
  }
  return {style, profile, season, ...P, cols: map.cols, rows: map.rows, buildings, walls, gardens, fields, trees, props, river, quays, boats, camp, roadAt, plazaAt};
}

export const STYLE_KEYS = Object.keys(STYLES);
