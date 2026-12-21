// Lane 34b: Westmark curtain-wall presentation (wall-dressing.js). Deterministic layout checks: walls, towers and
// houses do not intersect, both gates are open and aligned with a road, corners and gate joins are capped, the
// layout itself (locations, footprints, doors, hit shapes, fingerprint) is unchanged, saved worlds load the same
// dressing, nothing new is interactive, and the dressing stays within its time and object budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {groundFingerprint} from '../baked-kit.js';
import {wallDressing, dressingFor, dressingReport, SETBACK, TOWER_R, FLANK, TOWER_GAP, GATE_ZONE} from '../wall-dressing.js';
import {openStore} from '../persistence.js';

const PLACE = 'region-5-p0-c0-f0-city';
const layoutOf = (w, place = PLACE, actor) => {
  const me = actor ?? Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === w.geography.places[place].region);
  const v = settlementView(w, me.id, place); return {v, L: isoLayout(v, settlementMap(v))};
};
const world = seedWorld(600), {v, L} = layoutOf(world), D = wallDressing(L);
const AX = {n: 0, s: 0, w: 1, e: 1};

test('Westmark: the dressing exists for its curtain wall and keeps every run the baked sprites were made for', () => {
  assert.ok(D, 'curtain wall dressed');
  assert.deepEqual(L.walls.gates, [[37, 48, 'x'], [72, 25, 'y']]);
  assert.equal(D.runs.length, L.walls.runs.length);
  for (const r of D.runs) { const o = L.walls.runs[r.i]; assert.deepEqual(r.rel, [+(o.b[0] - o.a[0]).toFixed(3), +(o.b[1] - o.a[1]).toFixed(3)], 'same run shape'); assert.equal(r.gate, !!o.gate); }
});

test('wall, tower and house footprints do not intersect; the keep and the house by the Rusty Hare stand clear', () => {
  const rep = dressingReport(L, D);
  assert.deepEqual(rep.issues, []);
  const [c0, r0, c1, r1] = L.walls.rect, inner = [c0 - SETBACK + .4, r0 - SETBACK + .4, c1 + SETBACK - .4, r1 + SETBACK - .4];
  for (const b of L.buildings) assert.ok(b.tx >= inner[0] && b.ty >= inner[1] && b.tx + b.tw <= inner[2] && b.ty + b.th <= inner[3], b.kind + ' ' + b.id + ' inside the inner face');
  const keep = L.buildings.find(b => b.kind === 'keep');
  assert.ok(keep.ty - (r0 - SETBACK + .4) >= 3, 'keep has at least 3 tiles to the north curtain');
  // the house at [68,13] used to be under the east tower at [72,14.27]
  const h = L.buildings.find(b => b.tx === 68 && b.ty === 13);
  for (const t of D.towers) assert.ok(Math.hypot(Math.max(h.tx - t.at[0], 0, t.at[0] - h.tx - h.tw), Math.max(h.ty - t.at[1], 0, t.at[1] - h.ty - h.th)) >= TOWER_R, 'tower clear of ' + h.id);
});

test('both gates: the arch is clear of towers, each gate join is capped, and a road runs through the gate centre', () => {
  assert.equal(D.gates.length, 2);
  for (const g of D.gates) {
    const ax = AX[g.side], run = D.runs[g.run];
    assert.deepEqual(g.centre, [(run.a[0] + run.b[0]) / 2, (run.a[1] + run.b[1]) / 2], 'centre of the gate run');
    const archLo = g.lo + .3, archHi = g.hi - .3;
    for (const t of D.towers) if (Math.abs(t.at[1 - ax] - g.centre[1 - ax]) < .01) assert.ok(t.at[ax] + TOWER_R <= archLo + 1e-6 || t.at[ax] - TOWER_R >= archHi - 1e-6, 'tower ' + t.at + ' clear of the arch');
    for (const joint of [g.lo, g.hi]) assert.ok(D.towers.some(t => Math.abs(t.at[1 - ax] - g.centre[1 - ax]) < .01 && Math.abs(t.at[ax] - joint) <= TOWER_R - .2), 'joint ' + joint + ' capped');
    const a = D.approaches.find(p => p.side === g.side);
    assert.ok(a.lane && (L.roadAt(...a.lane) || L.plazaAt(...a.lane)), 'approach starts on a lane');
    assert.ok(a.path.some(p => p[0] === g.centre[0] && p[1] === g.centre[1]), 'approach passes the gate centre');
    const out = a.path.at(-1); assert.ok((out[1 - ax] - g.centre[1 - ax]) * g.out[1 - ax] >= 4, 'and leads out past the wall');
    for (const p of a.path.slice(0, 2)) assert.ok(L.walls.inside(Math.floor(p[0]), Math.floor(p[1])), 'inside spur stays inside');
  }
  assert.equal(L.trees.filter(D.hideTree).length > 0, true, 'trees cleared from an approach');
  assert.ok(L.trees.filter(D.hideTree).length <= 12, 'only the approach is cleared');
});

test('no gaps: runs on each side are contiguous and every corner is capped by a tower', () => {
  for (const side of ['n', 's', 'w', 'e']) {
    const ax = AX[side], rs = D.runs.filter(r => r.side === side).sort((p, q) => p.a[ax] - q.a[ax]);
    for (let i = 1; i < rs.length; i++) assert.ok(Math.abs(rs[i].a[ax] - rs[i - 1].b[ax]) < 1e-9, side + ' run ' + i + ' meets the last');
    for (const end of [rs[0].a, rs.at(-1).b]) assert.ok(D.towers.some(t => Math.hypot(t.at[0] - end[0], t.at[1] - end[1]) <= TOWER_R - .2), side + ' end ' + end + ' capped');
  }
  for (const t of D.towers) assert.ok(Number.isFinite(t.depthSum) && t.depthSum >= t.at[0] + t.at[1], 'towers sort in front of the runs they cap');
  assert.equal(FLANK < TOWER_R, true);
});

test('presentation only: the layout, footprints, doors, ids and ground fingerprint are unchanged', () => {
  const snap = JSON.stringify({b: L.buildings.map(b => [b.id, b.kind, b.tx, b.ty, b.tw, b.th, b.door]), w: [L.walls.rect, L.walls.gates, L.walls.runs, L.walls.towers]}), fpr = groundFingerprint(L);
  wallDressing(L); dressingFor(L); dressingReport(L);
  assert.equal(JSON.stringify({b: L.buildings.map(b => [b.id, b.kind, b.tx, b.ty, b.tw, b.th, b.door]), w: [L.walls.rect, L.walls.gates, L.walls.runs, L.walls.towers]}), snap);
  assert.equal(groundFingerprint(L), fpr);
  assert.equal(dressingFor(L), dressingFor(L), 'memoised per layout');
  // the client adds only non-interactive drawing for the dressing; buildings keep their own hit shapes
  const src = readFileSync(new URL('../iso-town.js', import.meta.url), 'utf8'), block = src.slice(src.indexOf("if (L.walls) { const D = dressingFor(L)"), src.indexOf("mark('walls');", src.indexOf("if (L.walls) { const D = dressingFor(L)")));
  assert.ok(block.length > 200); assert.doesNotMatch(block, /setInteractive|__objects|goTo|select\(/);
  assert.match(src, /img\.setInteractive\(\{hitArea: new PH\.Geom\.Polygon\(hit\.flat\(\)\)/, 'building hit shapes as before');
});

test('no unauthorised access: the dressing is identical for a visitor from afar and for a resident, and grants nothing', () => {
  const far = Object.values(world.actors).find(a => a.alive && a.age >= 25 && a.regionId !== world.geography.places[PLACE].region);
  const {v: vf, L: Lf} = layoutOf(world, PLACE, far);
  assert.equal(vf.access, 'remote'); assert.notEqual(v.access, 'remote');
  const pick = d => JSON.stringify({t: d.towers, r: d.runs, a: d.approaches, g: d.gates});
  assert.equal(pick(wallDressing(Lf)), pick(D));
  assert.deepEqual(Object.keys(D).sort(), ['approaches', 'civic', 'dropped', 'gates', 'hideTree', 'merged', 'moved', 'runs', 'setback', 'towers']);
  assert.equal(D.civic.hall, L.buildings.find(b => b.kind === 'hall').id, 'civic dressing names an existing building only');
});

test('saved-state load: a world saved and reloaded gives the same layout and dressing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-dress-')), st = openStore(join(dir, 'w.db'));
  try {
    st.save(world); const back = st.load(), {L: L2} = layoutOf(back);
    assert.equal(groundFingerprint(L2), groundFingerprint(L));
    const pick = d => JSON.stringify({t: d.towers, r: d.runs, a: d.approaches, g: d.gates});
    assert.equal(pick(wallDressing(L2)), pick(D));
  } finally { st.close(); rmSync(dir, {recursive: true, force: true}); }
});

test('budget: the dressing is cheap and adds a bounded number of drawn objects; other walled towns do not get worse overall', () => {
  const t0 = performance.now(); for (let i = 0; i < 20; i++) wallDressing(L); const ms = (performance.now() - t0) / 20;
  assert.ok(ms < 15, 'wallDressing ' + ms.toFixed(2) + ' ms per layout (budget 15)');
  assert.ok(D.towers.length <= L.walls.towers.length + 2 * L.walls.gates.length, 'towers ' + D.towers.length);
  assert.ok(D.approaches.reduce((n, a) => n + a.path.length, 0) <= 16, 'approach vertices');
  // every curtain-walled town of one region: fewer wall/tower/house intersections than the plain layout
  let before = 0, after = 0, n = 0;
  const me = Object.values(world.actors).find(a => a.alive && a.age >= 25);
  for (const id of Object.keys(world.geography.places).filter(id => /^region-[05]-/.test(id))) {
    let vv; try { vv = settlementView(world, me.id, id); } catch { continue; } if (!vv?.place) continue;
    const LL = isoLayout(vv, settlementMap(vv)); if (LL.walls?.kind !== 'curtain') continue; n++;
    const W = LL.walls, [c0, r0] = W.rect, side = r => r.a[1] === r.b[1] ? (r.a[1] === r0 ? 'n' : 's') : (r.a[0] === c0 ? 'w' : 'e');
    before += dressingReport(LL, {towers: W.towers.map(at => ({at})), runs: W.runs.map((r, i) => ({...r, i, side: side(r)}))}).issues.length;
    after += dressingReport(LL).issues.length;
  }
  assert.ok(n >= 20, 'walled towns checked: ' + n);
  assert.ok(after <= before * .5, 'intersections ' + before + ' -> ' + after);
});

// Regression (lane 34b capture): the client must shift BOTH ends of a run (else its shape no longer matches the baked
// sprite and every wall falls back to paint), and must not hand Graphics to the viewport culler (no getBounds).
const src0 = readFileSync(new URL('../iso-town.js', import.meta.url), 'utf8');
test('client: every set-back run still draws its baked sprite, every dressed tower is drawn, and nothing painted replaces them', async () => {
  const {buildIsoTown} = await import('../iso-town.js');
  const {bakedNeeds, bakedTextureKey} = await import('../baked-kit.js');
  const m = JSON.parse(readFileSync(new URL('../assets/baked/westmark/manifest.json', import.meta.url), 'utf8'));
  const map = settlementMap(v);
  const any = new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any, apply: () => any, set: () => true});
  globalThis.document ??= {createElement: () => ({width: 1, height: 1, getContext: () => any})};
  const have = new Set(bakedNeeds(m, L, 'clear').map(sp => bakedTextureKey(sp))), drawn = [], graphics = [];
  const image = (x, y, key) => { drawn.push(key); const p = new Proxy({}, {get: (t, k) => typeof k === 'string' && (k === 'on' || k.startsWith('set')) ? (() => p) : k in t ? t[k] : any, set: (t, k, val) => { t[k] = val; return true; }}); return p; };
  const add = new Proxy({}, {get: (t, k) => k === 'image' ? image : k === 'graphics' ? () => { const g = new Proxy({}, {get: (t, kk) => kk === 'getBounds' ? undefined : () => g}); graphics.push(g); return g; } : () => any});
  const textures = {exists: k => have.has(k), addCanvas: k => have.add(k), remove: k => have.delete(k), get: () => ({getSourceImage: () => ({width: 1, height: 1})})};
  const s = new Proxy({add, textures}, {get: (t, k) => t[k] ?? any, set: (t, k, val) => { t[k] = val; return true; }});
  buildIsoTown(s, {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: v, me: null, present: [], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any,
    chimneySmoke: () => any, hearthFire: () => any, walkPath: () => null, res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked: m, condition: 'clear'});
  assert.equal(drawn.filter(k => /^bk1?:baked:Westmark:wallrun:/.test(k)).length, D.runs.length, 'every run baked');
  assert.equal(drawn.filter(k => /^iso-wall:/.test(k)).length, 0, 'no painted fallback runs');
  assert.equal(drawn.filter(k => /^bk1?:baked:Westmark:walltower:/.test(k)).length, D.towers.length, 'every dressed tower drawn');
  assert.equal(graphics.length, 2, 'the approach spur and the selection ring only: no hall banners or roof flag are drawn');
  assert.doesNotMatch(src0, /fillCircle\(sx, sy|hallMass/, 'hall dressing removed');
  const src = src0;
  assert.doesNotMatch(src, /graphics\(\)[^;]*;\s*track\(/, 'Graphics are never tracked for culling');
});

// Lane 34b follow-up (Rowan, option a): one gatehouse composition per gate. A gate's area holds exactly its two flank
// towers; layout towers there are merged into them, and no two drawn towers overlap on screen. World towers
// (L.walls.towers, the watch patrol's targets) are untouched.
test('gates: at most 2 flank towers in each gate area and no drawn tower within TOWER_GAP tiles of another, here and in every walled town', () => {
  const check = (LL, DD, name) => {
    for (const g of DD.gates) {
      const ax = AX[g.side], near = DD.towers.filter(t => Math.abs(t.at[1 - ax] - g.centre[1 - ax]) < .01 && t.at[ax] > g.lo - FLANK - GATE_ZONE - .01 && t.at[ax] < g.hi + FLANK + GATE_ZONE + .01);
      assert.ok(near.length <= 2, name + ' gate ' + g.side + ': ' + near.length + ' towers in the gate area');
      assert.ok(near.every(t => t.role === 'gate'), name + ' gate ' + g.side + ': only its flankers');
    }
    for (let i = 0; i < DD.towers.length; i++) for (let j = i + 1; j < DD.towers.length; j++) {
      const a = DD.towers[i].at, b = DD.towers[j].at;
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= TOWER_GAP - 1e-6, name + ': towers ' + a + ' and ' + b + ' overlap');
    }
  };
  assert.ok(TOWER_GAP >= 123 / 32, 'gap covers the tower sprite width on screen');
  const before = JSON.stringify(L.walls.towers);
  check(L, D, 'Westmark');
  assert.equal(D.towers.filter(t => t.role === 'gate').length, 4);
  assert.ok(D.merged.length >= 1, 'the east gate-run tower is merged into its flanker');
  assert.equal(JSON.stringify(L.walls.towers), before, 'world towers untouched');
  // the patrol still targets every world tower (iso-town reads L.walls.towers for the watch, not the dressing)
  assert.match(src0, /const patrol = \[\]; if \(L\.walls\?\.towers\?\.length\) for \(const t of L\.walls\.towers\)/);
  let n = 0; const me = Object.values(world.actors).find(a => a.alive && a.age >= 25);
  for (const id of Object.keys(world.geography.places)) {
    let vv; try { vv = settlementView(world, me.id, id); } catch { continue; } if (!vv?.place) continue;
    const LL = isoLayout(vv, settlementMap(vv)), DD = wallDressing(LL); if (!DD) continue; n++;
    check(LL, DD, id);
  }
  assert.ok(n >= 100, 'walled towns checked: ' + n);
});

// Lane 34b follow-up: corner and gate-flank towers are never drawn on a house that already overlaps the wall line
// (Castle Elderwoodgate and Castle Windenhaven got one more overlap than the plain layout). Per town, never worse.
test('forts: no walled town has more wall/tower/house intersections than its plain layout', () => {
  const me = Object.values(world.actors).find(a => a.alive && a.age >= 25);
  let n = 0, before = 0, after = 0; const worse = [];
  for (const id of Object.keys(world.geography.places)) {
    let vv; try { vv = settlementView(world, me.id, id); } catch { continue; } if (!vv?.place) continue;
    const LL = isoLayout(vv, settlementMap(vv)), W = LL.walls; if (W?.kind !== 'curtain' || W.low) continue; n++;
    const towersBefore = JSON.stringify(W.towers);
    const [c0, r0] = W.rect, side = r => r.a[1] === r.b[1] ? (r.a[1] === r0 ? 'n' : 's') : (r.a[0] === c0 ? 'w' : 'e');
    const b = dressingReport(LL, {towers: W.towers.map(at => ({at})), runs: W.runs.map((r, i) => ({...r, i, side: side(r)}))}).issues.length, a = dressingReport(LL).issues.length;
    before += b; after += a; if (a > b) worse.push(id + ' ' + b + ' -> ' + a);
    assert.equal(JSON.stringify(W.towers), towersBefore, id + ': world towers untouched');
  }
  assert.equal(n, 384, 'every seeded walled town checked');
  assert.deepEqual(worse, [], 'no town worse than its plain layout');
  assert.ok(after < before, 'intersections ' + before + ' -> ' + after);
});
