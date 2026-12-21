// Curtain-wall presentation (lane 34b): where the wall sprites, towers, gate approaches and civic dressing are drawn.
// Pure and deterministic; derived only from the layout (iso-layout.js). It never changes L: locations, routes,
// footprints, doors, the walk graph, collision, hit shapes and the ground fingerprint stay exactly as they were.
//
//  - setback: each side of the curtain is drawn SETBACK tiles further out, keeping every run's length (so the
//    baked run sprites still match their manifest shape); the corner towers cover the corner joints.
//  - towers: corners, a flanking pair on every gate (just outside the gate run, so the arch stays clear and the
//    taller gate run's height step is capped), and the layout's intermediate towers, slid along the wall off
//    houses (dropped when no clear spot is near). A layout tower in a gate's area (within GATE_ZONE tiles of a
//    flanker) is merged into that flanker, so each gate reads as one gatehouse between exactly two towers. No two
//    drawn towers stand closer than TOWER_GAP tiles, the width of the tower sprite on screen, so none overlaps
//    another. Each tower sorts in front of the runs it caps. Only drawing changes: L.walls.towers (the world's
//    towers, which the watch patrols) is never touched.
//  - gate approaches: a short paved spur from the nearest inside lane cell through the centre of the gate run and
//    out past the walls, plus trees cleared from the approach so the arch can be seen.
//  - civic: names the town hall only (no hall dressing is drawn; the window banners and roof flag were dropped).
// TOWER_GAP: the baked tower sprite is 123 world px wide and a tile along a run moves 32 px across the screen, so
// towers closer than 123 / 32 = 3.84 tiles overlap on screen.
export const SETBACK = .5, TOWER_R = 1.2, FLANK = .95, FLANK_SLIDE = 1.5, TOWER_GAP = 3.9, GATE_ZONE = 2.5, WALL_HALF = .4, CLEAR = .1;
export const MIN_TOWER_GAP = TOWER_GAP;

const sideOf = (run, [c0, r0, c1, r1]) => run.a[1] === run.b[1] ? (run.a[1] === r0 ? 'n' : 's') : (run.a[0] === c0 ? 'w' : 'e');
const OUT = {n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0]};
const AXIS = {n: 0, s: 0, w: 1, e: 1};
const add = (p, d, k = 1) => [p[0] + d[0] * k, p[1] + d[1] * k];

// distance from point to an axis-aligned rectangle (0 when inside)
const rectDist = ([c, r], x0, y0, x1, y1) => Math.hypot(Math.max(x0 - c, 0, c - x1), Math.max(y0 - r, 0, r - y1));
const footprints = L => L.buildings.map(b => [b.tx, b.ty, b.tx + b.tw, b.ty + b.th, b]);

export function wallDressing(L) {
  const W = L.walls;
  if (!W || W.kind !== 'curtain' || W.low) return null;
  const rect = W.rect, [c0, r0, c1, r1] = rect, S = SETBACK;
  const shiftP = (p, side) => add(p, OUT[side], S);
  const runs = W.runs.map((run, i) => { const side = sideOf(run, rect); return {i, side, gate: !!run.gate, a: shiftP(run.a, side), b: shiftP(run.b, side), rel: [+(run.b[0] - run.a[0]).toFixed(3), +(run.b[1] - run.a[1]).toFixed(3)]}; });
  const lineOf = side => side === 'n' ? r0 - S : side === 's' ? r1 + S : side === 'w' ? c0 - S : c1 + S;
  const span = side => AXIS[side] === 0 ? [c0 - S, c1 + S] : [r0 - S, r1 + S];
  const pointOn = (side, t) => AXIS[side] === 0 ? [t, lineOf(side)] : [lineOf(side), t];
  const along = (side, p) => p[AXIS[side]];
  const fp = footprints(L);
  const gates = runs.filter(r => r.gate).map(g => {
    const axis = AXIS[g.side], lo = Math.min(g.a[axis], g.b[axis]), hi = Math.max(g.a[axis], g.b[axis]);
    return {run: g.i, side: g.side, lo, hi, centre: pointOn(g.side, (lo + hi) / 2), out: OUT[g.side]};
  });
  const corners = [[c0 - S, r0 - S], [c1 + S, r0 - S], [c1 + S, r1 + S], [c0 - S, r1 + S]].map(p => ({at: p, role: 'corner'}));
  const clearOfHouses = p => fp.every(([x0, y0, x1, y1]) => rectDist(p, x0, y0, x1, y1) >= TOWER_R + CLEAR);
  // a corner or flanker is never drawn on a house (some forts have a house over the wall line): a flanker slides
  // away from its gate, up to FLANK_SLIDE tiles, and is otherwise skipped; a corner tower on a house is skipped
  const dropped = [];
  const flankers = gates.flatMap(g => [[g.lo - FLANK, -1], [g.hi + FLANK, 1]].map(([t0, dir]) => {
    for (let k = 0; k * .25 <= FLANK_SLIDE + 1e-9; k++) { const p = pointOn(g.side, t0 + dir * k * .25); if (clearOfHouses(p)) return {at: p, role: 'gate', side: g.side}; }
    dropped.push(pointOn(g.side, t0)); return null;
  }).filter(Boolean));
  const fixed = [...corners.filter(c => clearOfHouses(c.at) || (dropped.push(c.at), false)), ...flankers];
  const inGateZone = (side, t) => gates.some(g => g.side === side && t > g.lo - FLANK - GATE_ZONE - 1e-6 && t < g.hi + FLANK + GATE_ZONE + 1e-6);
  const clearOfGates = (side, t) => gates.every(g => g.side !== side || t < g.lo - FLANK - TOWER_GAP + 1e-6 || t > g.hi + FLANK + TOWER_GAP - 1e-6);
  const spaced = (p, list) => list.every(o => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) >= TOWER_GAP - 1e-6);
  const towers = [...fixed], moved = [], merged = [];
  const cornerSet = new Set([[c0, r0], [c1, r0], [c1, r1], [c0, r1]].map(p => p.join(',')));
  for (const t of W.towers) {
    if (cornerSet.has(t.join(','))) continue;
    const side = t[1] === r0 ? 'n' : t[1] === r1 ? 's' : t[0] === c0 ? 'w' : 'e', t0 = along(side, t), [lo, hi] = span(side);
    if (inGateZone(side, t0)) { merged.push(t); continue; } // the gate's flankers stand for it
    let best = null;
    for (let k = 0; k <= 16 && !best; k++) for (const d of k ? [k * .25, -k * .25] : [0]) {
      const tt = t0 + d, p = pointOn(side, tt);
      if (tt < lo + TOWER_GAP || tt > hi - TOWER_GAP || inGateZone(side, tt) || !clearOfGates(side, tt) || !clearOfHouses(p) || !spaced(p, towers)) continue;
      best = {at: p, role: 'wall', side, from: t}; break;
    }
    if (best) { towers.push(best); if (best.at[AXIS[side]] !== t0) moved.push({from: t, to: best.at}); } else dropped.push(t);
  }
  // each tower sorts in front of every run it touches (the run sprite sorts by its far corner)
  for (const t of towers) {
    let sum = t.at[0] + t.at[1] + 2 * TOWER_R * .5;
    for (const r of runs) {
      const ax = AXIS[r.side], lo = Math.min(r.a[ax], r.b[ax]) - TOWER_R, hi = Math.max(r.a[ax], r.b[ax]) + TOWER_R, off = Math.abs(t.at[1 - ax] - r.a[1 - ax]);
      if (off <= TOWER_R && t.at[ax] >= lo && t.at[ax] <= hi) sum = Math.max(sum, Math.max(r.a[0], r.b[0]) + Math.max(r.a[1], r.b[1]) + WALL_HALF + .01);
    }
    t.depthSum = sum;
  }
  // approaches: nearest inside road/plaza cell from the gate (BFS over inside cells), then a spur out past the walls
  const isWay = (c, r) => L.roadAt(c, r) || L.plazaAt(c, r);
  const inFp = (c, r) => fp.some(([x0, y0, x1, y1]) => c >= x0 && c < x1 && r >= y0 && r < y1);
  const approaches = gates.map(g => {
    const gc = W.runs[g.run], ax = AXIS[g.side], mid = (Math.min(gc.a[ax], gc.b[ax]) + Math.max(gc.a[ax], gc.b[ax])) / 2;
    const start = ax === 0 ? [Math.floor(mid), g.side === 's' ? r1 - 1 : r0] : [g.side === 'e' ? c1 - 1 : c0, Math.floor(mid)];
    const seen = new Set([start.join(',')]), q = [[...start, null]]; let hit = null;
    for (let i = 0; i < q.length && !hit; i++) { const [c, r] = q[i]; if (isWay(c, r)) { hit = q[i]; break; } for (const [dc, dr] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) { const n = [c + dc, r + dr]; if (seen.has(n.join(',')) || !W.inside(...n) || inFp(...n)) continue; seen.add(n.join(',')); q.push([...n, i]); } if (q.length > 4000) break; }
    const cells = []; for (let k = hit; k; k = k[2] == null ? null : q[k[2]]) cells.unshift([k[0], k[1]]);
    const lane = cells.length ? cells[cells.length - 1] : null, lc = lane && [lane[0] + .5, lane[1] + .5];
    const gateIn = add(g.centre, g.out, -(S + .6)), gateOut = add(g.centre, g.out, 1.2), far = add(g.centre, g.out, 4.5);
    // path: the lane cell's centre, an axis-aligned bend, just inside the gate, the gate's centre, out past the walls
    const bend = lc && (ax === 0 ? [gateIn[0], lc[1]] : [lc[0], gateIn[1]]);
    const path = [...(lc ? [lc, bend] : []), gateIn, g.centre, gateOut, far];
    return {side: g.side, centre: g.centre, lane, laneSteps: cells.length, path, width: .85};
  });
  // trees standing in a gate's approach (outside, up to 6 tiles out, 2.6 tiles either side of the centre) are not drawn
  const hideTree = t => gates.some(g => { const ax = AXIS[g.side], c = [t.c + .5, t.r + .5], across = Math.abs(c[ax] - g.centre[ax]), out = (c[1 - ax] - g.centre[1 - ax]) * g.out[1 - ax]; return across <= 2.6 && out >= -.2 && out <= 6.5; });
  const hall = L.buildings.find(b => b.kind === 'hall') ?? null;
  return {setback: S, runs, towers, moved, dropped, merged, gates, approaches, hideTree, civic: hall ? {hall: hall.id, colours: L.style.heraldry ?? null} : null};
}

// Deterministic checks used by the tests and logged by the client in development.
export function dressingReport(L, D = wallDressing(L)) {
  if (!D) return null;
  const fp = footprints(L), issues = [];
  for (const t of D.towers) for (const [x0, y0, x1, y1, b] of fp) if (rectDist(t.at, x0, y0, x1, y1) < TOWER_R) issues.push('tower over ' + b.kind + ' ' + b.id);
  for (const r of D.runs) { const ax = AXIS[r.side], lo = Math.min(r.a[ax], r.b[ax]), hi = Math.max(r.a[ax], r.b[ax]), line = r.a[1 - ax];
    for (const [x0, y0, x1, y1, b] of fp) { const [a0, a1, b0, b1] = ax === 0 ? [x0, x1, y0, y1] : [y0, y1, x0, x1]; if (a1 > lo && a0 < hi && b1 > line - WALL_HALF && b0 < line + WALL_HALF) issues.push('run ' + r.i + ' over ' + b.kind + ' ' + b.id); } }
  return {towers: D.towers.length, moved: D.moved?.length ?? 0, dropped: D.dropped?.length ?? 0, merged: D.merged?.length ?? 0, issues};
}

// one dressing per layout object (the client builds a layout per view; the dressing costs ~1-2 ms)
const memo = new WeakMap();
export const dressingFor = L => { if (!L || typeof L !== 'object') return null; if (!memo.has(L)) memo.set(L, wallDressing(L)); return memo.get(L); };
