// Isometric settlement scene: painted terrain, buildings, walls, vegetation and the real people present,
// with engine lighting, shadows, weather and seasons. Gameplay is unchanged: the same walk graph, doors,
// selections and server calls as before (settlement-client.js supplies select/goTo handlers).
import {rng} from './settlement-art.js?v=3';
import {ROLE, professionIds, canvas, shade, paintBuilding, paintStall, paintWell, paintWallRun, paintTree, paintFigure, paintBoat, paintTent} from './iso-painter.js?v=7';
import {HW, HH, ZU} from './iso-layout.js?v=5';
import {dressingFor} from './wall-dressing.js?v=3';
import {frameFor, returnCell, bearsArms} from './town-selection.js?v=2';
import {bakedBuilding, bakedStall, bakedWell, bakedTree, bakedProp, bakedMeta, bakedTextureKey, bakedGround, bakedGroundKey, bakedWall, bakedTower, bakedTiles, bakedTileKey, TILE_KINDS} from './baked-kit.js?v=4';

const SUN = {spring: 42, summer: 56, autumn: 34, winter: 22}; // sun elevation (degrees) by season
const GRADE = {clear: [null, 0], rain: ['#7a8aa2', .16], storm: ['#4a5670', .26], fog: ['#c8ccd0', .22], snow: ['#dfe8f2', .1], drought: ['#ffcf80', .1]};
const SEASON_GRADE = {spring: ['#fff6e0', .03], summer: ['#ffe8b8', .05], autumn: ['#ffb060', .07], winter: ['#b8cce6', .08]};
const WIND = {storm: 4, rain: 1.8, snow: 1.2, fog: .4, drought: 1, clear: .8};

function hull(pts) { pts = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = []; for (const p of pts) { while (lo.length > 1 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); } for (const p of pts.reverse()) { while (up.length > 1 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); } return lo.slice(0, -1).concat(up.slice(0, -1)); }
const fillPoly = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); };

function cropColour(crop, season) {
  if (!['spring', 'summer', 'autumn', 'winter'].includes(season)) season = 'summer';
  const grain = {spring: '#7e9e4a', summer: '#d2b456', autumn: '#ae9460', winter: '#8e8064'}, grass = {spring: '#6e9446', summer: '#7e9a4c', autumn: '#8a8c4e', winter: '#8e9480'};
  if (/wheat|barley|oats|rye/.test(crop)) return [grain[season], 'rows'];
  if (/orchard|grove|coppice|osier/.test(crop)) return [grass[season], 'trees'];
  if (/saffron|herb/.test(crop)) return [season === 'autumn' ? '#8a6aa0' : '#7a8a4a', 'rows'];
  if (/reed/.test(crop)) return [season === 'winter' ? '#9a8e6a' : '#8a9058', 'reeds'];
  return [grass[season], 'meadow'];
}

// Terrain painted once per place, season and weather; shadows from every structure baked in.
// Pre-rendered soft round sprites (cached per colour) for stamping tonal patches, snow and distant woods.
const SPRITES = new Map();
function softSprite() { return (hex, tone = 1) => { const key = hex + '@' + tone; if (!SPRITES.has(key)) { const c = canvas(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, shade(hex, tone)); g.addColorStop(1, shade(hex, tone, 0)); x.fillStyle = g; x.fillRect(0, 0, 128, 128); SPRITES.set(key, c); } return SPRITES.get(key); }; }
function treeBlob() { if (!SPRITES.has('tree')) { const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(64 * .35, 64 * .3, 2, 32, 32, 32); g.addColorStop(0, shade('#5a7a44', 1.05)); g.addColorStop(1, shade('#2a3e26', .9)); x.fillStyle = g; x.beginPath(); x.arc(32, 32, 31, 0, 7); x.fill(); SPRITES.set('tree', c); } return SPRITES.get('tree'); }
// Round 4 ground treatment for baked tiles: warm macro tones (straw, damp olive, earth) instead of the regional spring
// greens, and phase-shifted copies of the same seamless tile through soft iso masks, so the 8-cell repeat stops reading.
const MACRO = ['#a39456', '#4c5530', '#8c7c48', '#6a6638', '#b0a06a'];
function softMask() { if (!SPRITES.has('mask')) { const c = canvas(128, 64), x = c.getContext('2d'); x.scale(1, .5); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.55, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); SPRITES.set('mask', c); } return SPRITES.get('mask'); }
function breakRepeat(ctx, img, GS, W, H, R) {
  if (typeof DOMMatrix === 'undefined' || !img?.width) return 0;
  const t = canvas(8, 8), tx = t.getContext('2d'), p = tx.createPattern(img, 'repeat'); if (!p?.setTransform) return 0;
  const shifts = [[173, 61], [-229, 97], [311, -143]], mask = softMask(), n = Math.round(Math.min(420, Math.max(30, W * H / 170000))), m = new DOMMatrix();
  for (let i = 0; i < n; i++) {
    const r = 140 + R() * 260, x = R() * W, y = R() * H, w = Math.ceil(2 * r * GS), h = Math.ceil(r * GS), [ox, oy] = shifts[i % 3];
    if (t.width < w || t.height < h) { t.width = Math.max(t.width, w); t.height = Math.max(t.height, h); }
    tx.globalCompositeOperation = 'source-over'; tx.setTransform(1, 0, 0, 1, 0, 0); tx.clearRect(0, 0, w, h);
    m.a = GS; m.d = GS; m.e = (ox - (x - r)) * GS; m.f = (oy - (y - r / 2)) * GS; p.setTransform(m); tx.fillStyle = p; tx.fillRect(0, 0, w, h);
    tx.globalCompositeOperation = 'destination-in'; tx.drawImage(mask, 0, 0, w, h);
    ctx.drawImage(t, 0, 0, w, h, x - r, y - r / 2, 2 * r, r);
  }
  return n;
}
// Round 5 density: yards. Each house claims the free grass beside and behind it (up to two cells deep, never its
// front, a lane, the square, another footprint, a garden or a door approach) as its own yard: trodden earth inside a
// dry-stone wall (wattle outside Westmark), with woodpiles, hay and carts in it. Presentation only: the walk graph,
// collision and ownership are unchanged, and the result depends only on the layout (deterministic per place).
export function yardsOf(L) {
  if (L.__yards) return L.__yards;
  const inMap = (c, r) => c >= 0 && r >= 0 && c < L.cols && r < L.rows, taken = new Set(), K = (c, r) => c + ',' + r;
  for (const b of L.buildings) for (let r = b.ty; r < b.ty + b.th; r++) for (let c = b.tx; c < b.tx + b.tw; c++) taken.add(K(c, r));
  for (const g of L.gardens) for (let r = g.r; r < g.r + g.h; r++) for (let c = g.c; c < g.c + g.w; c++) taken.add(K(c, r));
  for (const b of L.buildings) { const [dc, dr] = b.door; for (let r = dr - 1; r <= dr + 1; r++) for (let c = dc - 1; c <= dc + 1; c++) taken.add(K(c, r)); }
  const free = (c, r) => inMap(c, r) && !taken.has(K(c, r)) && !L.roadAt(c, r) && !L.plazaAt(c, r) && !(L.walls && !L.walls.inside(c, r));
  const yards = [];
  for (const b of L.buildings.filter(b => b.kind === 'house').sort((a, z) => a.id < z.id ? -1 : 1)) {
    const R = rng('yard:' + b.id), cells = [], depth = R() < .7 ? 2 : 1;
    for (let r = b.ty - depth; r < b.ty + b.th; r++) for (let c = b.tx - depth; c < b.tx + b.tw + depth; c++) {
      const beside = c < b.tx || c >= b.tx + b.tw, behind = r < b.ty; if (!beside && !behind) continue;
      if (free(c, r)) cells.push([c, r]);
    }
    if (cells.length < 3) continue;
    for (const [c, r] of cells) taken.add(K(c, r));
    yards.push({house: b.id, cells, set: new Set(cells.map(([c, r]) => K(c, r))), foot: b});
  }
  return (L.__yards = yards);
}
function paintYards(ctx, L, P, st, R) {
  const westmark = L.style.kingdom === 'Westmark', winter = L.season === 'winter';
  for (const y of yardsOf(L)) {
    for (const [c, r] of y.cells) { ctx.fillStyle = shade(winter ? '#8a8478' : '#6c5e44', .92 + R() * .14, .55); fillPoly(ctx, [P(c, r), P(c + 1, r), P(c + 1, r + 1), P(c, r + 1)]); }
    const b = y.foot, inFoot = (c, r) => c >= b.tx && c < b.tx + b.tw && r >= b.ty && r < b.ty + b.th, edges = [];
    for (const [c, r] of y.cells) for (const [dc, dr, a, z] of [[0, -1, [0, 0], [1, 0]], [1, 0, [1, 0], [1, 1]], [0, 1, [1, 1], [0, 1]], [-1, 0, [0, 1], [0, 0]]]) {
      const nc = c + dc, nr = r + dr; if (y.set.has(nc + ',' + nr) || inFoot(nc, nr)) continue;
      edges.push([P(c + a[0], r + a[1]), P(c + z[0], r + z[1])]);
    }
    for (const [p0, p1] of edges) {
      const n = Math.max(2, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (westmark ? 5 : 7)));
      if (westmark) { ctx.strokeStyle = 'rgba(30,28,24,.45)'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p0[0] + 2, p0[1] + 1); ctx.lineTo(p1[0] + 2, p1[1] + 1); ctx.stroke(); ctx.lineCap = 'butt'; // the wall's foot in shadow
        for (let j = 0; j <= n; j++) { const x = p0[0] + (p1[0] - p0[0]) * j / n, yy = p0[1] + (p1[1] - p0[1]) * j / n; for (const [dy, k] of [[-2, .72], [-6, .92], [-10, 1.1]]) { ctx.fillStyle = shade(winter && dy === -10 ? '#e8ecee' : '#8c8a84', k * (.86 + R() * .26)); ctx.beginPath(); ctx.ellipse(x + (R() - .5) * 2, yy + dy, 4 + R() * 1.6, 2.7 + R() * .7, 0, 0, 7); ctx.fill(); } } } // dry-stone wall, three courses
      else { ctx.strokeStyle = shade(st.timber[0], 1.15); ctx.lineWidth = 2; for (const dy of [-4, -8]) { ctx.beginPath(); ctx.moveTo(p0[0], p0[1] + dy); ctx.lineTo(p1[0], p1[1] + dy); ctx.stroke(); } for (let j = 0; j <= n; j++) { const x = p0[0] + (p1[0] - p0[0]) * j / n, yy = p0[1] + (p1[1] - p0[1]) * j / n; ctx.fillStyle = shade(st.timber[0], .8); ctx.fillRect(x - 1, yy - 11, 2, 11); } }
    }
  }
}
export function paintGround(L, GS, {weather = 'clear', casters = [], separateShadows = false, tiles = null, contacts = [], doors = []} = {}) {
  const st = L.style, pal = (st.ground[L.season] ?? st.ground.summer).map(h => h), R = rng('ground:' + L.season + ':' + st.kingdom);
  const G = {t0: performance.now()}, gm = k => { ctx.getImageData(0, 0, 1, 1); /* flushing each stage measured faster than one deferred raster at upload */ G[k] = Math.round(performance.now() - G.t0); }; globalThis.__ioGroundBreakdown = G;
  const c = canvas(L.width * GS, L.height * GS), ctx = c.getContext('2d'); ctx.scale(GS, GS); gm('alloc');
  const W = L.width, H = L.height, P = (cc, rr) => L.toWorld(cc, rr);
  ctx.fillStyle = shade(pal[0], 1); ctx.fillRect(0, 0, W, H);
  // baked seamless ground tiles (tools/blender/ground_tiles.py), when loaded: repeating patterns in world space
  const pat = k => tiles?.[k] ? ctx.createPattern(tiles[k], 'repeat') : null, grassPat = pat('grass'), lanePat = pat('lane'), plazaPat = pat('plaza'), gardenPat = pat('garden');
  if (grassPat) { ctx.fillStyle = grassPat; ctx.fillRect(0, 0, W, H); G.variants = breakRepeat(ctx, tiles.grass, GS, W, H, R); }
  // Tonal patches: stamped from pre-rendered soft sprites (same look as per-patch gradients, a fraction of the cost)
  const blob = softSprite(), stamp = (x, y, rx, ry, hex, alpha, tone = 1) => { ctx.globalAlpha = alpha; ctx.drawImage(blob(hex, tone), x - rx, y - ry, rx * 2, ry * 2); };
  if (grassPat) for (let i = 0; i < 900; i++) { const x = R() * W, y = R() * H, rad = 120 + R() * 420; stamp(x, y, rad, rad * .5, MACRO[i % MACRO.length], .06 + R() * .08); } // macro: dry straw crowns, damp olive hollows
  else for (let i = 0; i < 1800; i++) { const x = R() * W, y = R() * H, rad = 50 + R() * 200, col = pal[1 + (i % 2)]; stamp(x, y, rad, rad * .5, col, .32, [.95, .975, 1, 1.025, 1.05][Math.floor(R() * 5)]); }
  ctx.globalAlpha = 1;
  gm('patches');
  // Grass strokes, batched into one path per colour and width (thousands of stroke calls become a few dozen)
  const strokes = grassPat ? 0 : Math.min(60000, W * H / 260), paths = new Map(); // the baked grass tile has its own tufts
  for (let i = 0; i < strokes; i++) { const x = R() * W, y = R() * H, tone = Math.floor(R() * 6), wide = R() < .5 ? 1 : 2, k = (i % 3) + ':' + tone + ':' + wide; let p = paths.get(k); if (!p) paths.set(k, p = {col: shade(pal[i % 3], .8 + tone / 5 * .45, .55), w: wide === 1 ? 1.25 : 1.75, path: new Path2D()}); p.path.moveTo(x, y); p.path.lineTo(x + (R() - .5) * 3, y - 3 - R() * 4); }
  for (const p of paths.values()) { ctx.strokeStyle = p.col; ctx.lineWidth = p.w; ctx.stroke(p.path); }
  gm('strokes');
  // distant woodland beyond the countryside ring: atmospheric depth instead of a hard map edge
  const k = L.ring, inRing = (x, y) => { const [cc, rr] = L.toCell(x, y); return cc >= -k && rr >= -k && cc < L.cols + k && rr < L.rows + k; };
  for (let i = 0; i < 2600; i++) { const x = R() * W, y = R() * H; if (inRing(x, y)) continue; const rad = 14 + R() * 20; ctx.globalAlpha = 1; ctx.drawImage(treeBlob(), x - rad, y - rad, rad * 2, rad * 2); }
  gm('woodland');
  // farmland
  for (const f of L.fields) {
    const pts = [P(f.c, f.r), P(f.c + f.w, f.r), P(f.c + f.w, f.r + f.h), P(f.c, f.r + f.h)], [col, kind] = cropColour(f.crop, L.season), r = rng('f:' + f.c + ':' + f.r);
    ctx.fillStyle = shade(col, .95 + r() * .1); fillPoly(ctx, pts);
    ctx.save(); ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip();
    if (kind === 'rows') { const n = (f.rows === 'x' ? f.h : f.w) * 3; for (let j = 0; j <= n; j++) { const t = j / n; const [a, b] = f.rows === 'x' ? [P(f.c, f.r + f.h * t), P(f.c + f.w, f.r + f.h * t)] : [P(f.c + f.w * t, f.r), P(f.c + f.w * t, f.r + f.h)]; ctx.strokeStyle = shade(col, .72, .7); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); } }
    else if (kind === 'trees') { for (let y = 0; y < f.h; y += 1.2) for (let x = 0; x < f.w; x += 1.2) { const [px, py] = P(f.c + x + .6, f.r + y + .6); const g = ctx.createRadialGradient(px - 4, py - 6, 1, px, py - 4, 10); g.addColorStop(0, shade(L.season === 'autumn' ? '#c88a3a' : '#7aa04a', 1.1)); g.addColorStop(1, shade('#3e5e2e', .9)); ctx.fillStyle = 'rgba(20,24,30,.25)'; ctx.beginPath(); ctx.ellipse(px + 8, py + 1, 9, 4, 0, 0, 7); ctx.fill(); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py - 5, 8, 0, 7); ctx.fill(); } }
    else if (kind === 'reeds') { for (let j = 0; j < f.w * f.h * 14; j++) { const [px, py] = P(f.c + r() * f.w, f.r + r() * f.h); ctx.strokeStyle = shade('#8a8a50', .8 + r() * .4, .8); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (r() - .5) * 3, py - 7 - r() * 5); ctx.stroke(); } }
    else for (let j = 0; j < f.w * f.h * 5; j++) { const [px, py] = P(f.c + r() * f.w, f.r + r() * f.h); ctx.fillStyle = L.season === 'winter' ? 'rgba(240,240,236,.3)' : ['rgba(240,230,120,.7)', 'rgba(250,250,240,.6)', 'rgba(200,120,180,.55)'][j % 3]; ctx.fillRect(px, py, 1.6, 1.6); }
    if (f.pasture) for (let j = 0; j < f.w * f.h / 3; j++) { const [px, py] = P(f.c + .6 + r() * (f.w - 1.2), f.r + .6 + r() * (f.h - 1.2)); const horse = f.stock === 'horses'; ctx.fillStyle = 'rgba(20,24,30,.3)'; ctx.beginPath(); ctx.ellipse(px + 3, py + 2, horse ? 7 : 5, 2.4, 0, 0, 7); ctx.fill(); ctx.fillStyle = horse ? ['#6a4a2e', '#3e2e22', '#a08060'][j % 3] : ['#ece6d6', '#e0d8c4', '#5a4e44'][j % 7 ? j % 2 : 2]; ctx.beginPath(); ctx.ellipse(px, py - (horse ? 6 : 3), horse ? 6 : 4.4, horse ? 3.2 : 3, 0, 0, 7); ctx.fill(); if (horse) { ctx.fillRect(px + 4, py - 12, 2.4, 6); ctx.fillRect(px - 5, py - 4, 1.4, 5); ctx.fillRect(px + 4, py - 4, 1.4, 5); } }
    ctx.restore();
    if (f.hedge) { const arid = st.climate === 'arid'; for (let e = 0; e < 4; e++) { const [a, b] = [pts[e], pts[(e + 1) % 4]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7); for (let j = 0; j <= n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n; if (arid) { ctx.fillStyle = shade(st.plaster[0], .9); ctx.fillRect(x - 3, y - 4, 6, 4); } else { const g = ctx.createRadialGradient(x - 2, y - 4, 1, x, y - 2, 6); g.addColorStop(0, shade('#5a7a3a', 1.05)); g.addColorStop(1, shade('#2e4424', .9)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 2, 5 + r() * 2, 0, 7); ctx.fill(); } } } }
  }
  // (the olive ease for grass, woodland and fields now comes from the camera grade's desaturation: one GPU pass instead
  // of a full-canvas 'saturation' composite, which pushed the ground canvas off the fast path)
  gm('fields');
  // river or coast along the southern countryside
  let bridgeAt = null;
  if (L.river) {
    const pts = []; for (let cc = -k - 2; cc <= L.cols + k + 2; cc += .5) pts.push(P(cc, L.river.band + 1.6 * Math.sin(cc / 7 + 1.3) + .7 * Math.sin(cc / 3.1)));
    const stroke = (w, col, a = 1) => { ctx.strokeStyle = shade(col, 1, a); ctx.lineWidth = w; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
    if (L.river.kind === 'coast') { ctx.fillStyle = shade(st.water, .95); ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
      // round 5: depth (shallows over sand near the shore, deep slate-blue offshore), wet sand, foam and shore rocks
      const y0 = Math.min(...pts.map(p => p[1])), dg = ctx.createLinearGradient(0, y0, 0, H); dg.addColorStop(0, 'rgba(120,150,150,0)'); dg.addColorStop(.25, 'rgba(30,48,62,.25)'); dg.addColorStop(1, 'rgba(14,26,40,.6)');
      ctx.save(); ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.clip(); ctx.fillStyle = dg; ctx.fillRect(0, y0, W, H - y0); ctx.restore();
      stroke(90, '#8fa89c', .28); stroke(44, '#a8b8a4', .3); stroke(30, '#8a7a5a'); stroke(20, '#b8a87e'); stroke(8, '#eef2f0', .75);
      for (let i = 0; i < 90; i++) { const [x, y] = pts[Math.floor(R() * pts.length)], rr = 3 + R() * 7; ctx.fillStyle = shade('#6e6c66', .75 + R() * .4); ctx.beginPath(); ctx.ellipse(x - 20 + R() * 40, y - 10 + R() * 14, rr * 1.4, rr * .8, 0, 0, 7); ctx.fill(); } }
    else { stroke(L.river.width * 36 + 26, '#6a5a40'); stroke(L.river.width * 36 + 10, '#5e7048', .7); stroke(L.river.width * 36, st.water); stroke(L.river.width * 18, '#6a8e96', .45); for (let i = 0; i < 260; i++) { const [x, y] = pts[Math.floor(R() * pts.length)]; ctx.strokeStyle = 'rgba(220,236,240,.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x - 6 + R() * 12, y - 12 + R() * 24); ctx.lineTo(x + 6 + R() * 12, y - 12 + R() * 24 + 3); ctx.stroke(); } }
  }
  gm('river');
  // quays and mill races down to the water (ports and river mills)
  // round 5: a granite quay along the shore at the harbour (ashlar apron, dark edge with weed, bollards), the timber pier runs on from it
  for (const q of (L.quays ?? []).filter(q => q.kind === 'harbour' && L.river)) {
    const band = L.river.band, c0 = q.c - 5, c1 = q.c + q.w + 5, r0 = band - 2.6, r1 = band + .9, poly = [P(c0, r0), P(c1, r0), P(c1, r1), P(c0, r1)];
    ctx.fillStyle = shade(st.stone?.[0] ?? '#8a8780', 1.02); fillPoly(ctx, poly);
    ctx.strokeStyle = 'rgba(50,48,44,.45)'; ctx.lineWidth = 1; for (let rr = r0 + .5; rr < r1; rr += .5) { ctx.beginPath(); ctx.moveTo(...P(c0, rr)); ctx.lineTo(...P(c1, rr)); ctx.stroke(); }
    for (let rr = r0; rr < r1; rr += .5) for (let cc = c0 + ((rr * 2) % 2 ? .5 : 0); cc < c1; cc += 1) { ctx.beginPath(); ctx.moveTo(...P(cc, rr)); ctx.lineTo(...P(cc, rr + .5)); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(20,24,22,.75)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(...P(c0, r1)); ctx.lineTo(...P(c1, r1)); ctx.stroke(); // the quay face in shadow
    ctx.strokeStyle = 'rgba(46,64,40,.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(...P(c0, r1 + .12)); ctx.lineTo(...P(c1, r1 + .12)); ctx.stroke();  // weed line
    for (let cc = c0 + 1; cc < c1; cc += 2.5) { const [x, y] = P(cc, r1 - .3); ctx.fillStyle = '#2a2826'; ctx.beginPath(); ctx.ellipse(x, y - 3, 3.5, 2, 0, 0, 7); ctx.fill(); ctx.fillRect(x - 3.5, y - 9, 7, 6); ctx.beginPath(); ctx.ellipse(x, y - 9, 3.5, 2, 0, 0, 7); ctx.fillStyle = '#4a4642'; ctx.fill(); }
  }
  for (const q of L.quays ?? []) { const pts = [P(q.c, q.r0), P(q.c + q.w, q.r0), P(q.c + q.w, q.r1), P(q.c, q.r1)]; ctx.fillStyle = shade(q.kind === 'mill' ? st.water : st.timber[0], q.kind === 'mill' ? .9 : 1.35); fillPoly(ctx, pts);
    if (q.kind !== 'mill') { ctx.strokeStyle = shade(st.timber[0], .8, .8); ctx.lineWidth = 1.2; for (let rr = q.r0; rr < q.r1; rr += .35) { ctx.beginPath(); ctx.moveTo(...P(q.c, rr)); ctx.lineTo(...P(q.c + q.w, rr)); ctx.stroke(); } for (const cc of [q.c, q.c + q.w]) for (let rr = q.r0 + 1; rr < q.r1; rr += 2) { const [x, y] = P(cc, rr); ctx.fillStyle = shade(st.timber[0], .7); ctx.fillRect(x - 2, y - 6, 4, 8); } } }
  // roads out of the gates, then town lanes, then the market cobbles
  const road = (from, to, seed) => { const r = rng('road:' + seed), n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1])), pts = []; for (let j = 0; j <= n; j++) { const t = j / n, w = Math.sin(t * Math.PI) * 1.6 * Math.sin(t * 6 + r() * 6); pts.push(P(from[0] + (to[0] - from[0]) * t + (from[1] === to[1] ? 0 : w), from[1] + (to[1] - from[1]) * t + (from[1] === to[1] ? w : 0))); } return pts; };
  const lanes = [];
  if (L.walls) {
    const [c0, r0, c1, r1] = L.walls.rect;
    const GD = dressingFor(L)?.gates; // lane 34b: start at the centre of the gate run as drawn (set back), not the gate cell's corner
    for (const [gx, gy, axis] of L.walls.gates) { const g = GD?.find(g => (g.side === 's' || g.side === 'n') === (axis === 'x')), o = g ? g.centre : axis === 'x' ? [gx + .5, gy] : [gx, gy + .5]; lanes.push(axis === 'x' ? road(o, [o[0] + (gx % 3) - 1, L.rows + k], 'gs') : road(o, [L.cols + k, o[1] + (gy % 3) - 1], 'ge')); }
    if (L.river) { const g = L.walls.gates.find(g => g[2] === 'x'); if (g) bridgeAt = [g[0] + .5, L.river.band + 1.6 * Math.sin((g[0] + .5) / 7 + 1.3) + .7 * Math.sin((g[0] + .5) / 3.1)]; }
  }
  for (const pts of lanes) { for (const [w, col, a] of [[44, st.road[1], lanePat ? .45 : .9], [32, st.road[0], 1]]) { ctx.strokeStyle = lanePat && w === 32 ? lanePat : shade(col, 1, a); ctx.lineWidth = w; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); } }
  const cells = []; for (let rr = 0; rr < L.rows; rr++) for (let cc = 0; cc < L.cols; cc++) if (L.roadAt(cc, rr)) cells.push([cc, rr]);
  const laneSet = new Set(cells.map(([cc, rr]) => cc + ',' + rr)), wob = (cc, rr) => { const r = rng('lane:' + cc + ':' + rr); return P(cc + .5 + (r() - .5) * .18, rr + .5 + (r() - .5) * .18); };
  // round 4: trodden aprons at doors and worn verges either side of the lanes (mud and straw), so lanes sit in the ground
  if (lanePat) { for (const [dc, dr] of doors) { const [x, y] = P(dc + .5, dr + .5); stamp(x, y - 6, 52, 26, '#6a5e46', .5); stamp(x, y - 10, 34, 17, '#5a5040', .35); } ctx.globalAlpha = 1; }
  for (const [w, col, a] of [...(lanePat ? [[60, '#7a6c46', .26], [49, '#584e36', .3]] : []), [40, st.road[1], lanePat ? .4 : .7], [30, st.road[0], 1]]) { ctx.strokeStyle = lanePat && w === 30 ? lanePat : shade(col, 1, a); ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath();
    for (const [cc, rr] of cells) { const p0 = wob(cc, rr); let joined = false; for (const [dc, dr] of [[1, 0], [0, 1]]) if (laneSet.has((cc + dc) + ',' + (rr + dr))) { ctx.moveTo(...p0); ctx.lineTo(...wob(cc + dc, rr + dr)); joined = true; } if (!joined) { ctx.moveTo(...p0); ctx.lineTo(p0[0] + .1, p0[1]); } }
    ctx.stroke(); }
  if (!lanePat) for (const [cc, rr] of cells) { const r = rng('rut:' + cc + ':' + rr), [x, y] = P(cc + .5, rr + .5); for (let j = 0; j < 5; j++) { ctx.fillStyle = shade(st.road[1], .8 + r() * .3, .5); ctx.fillRect(x - 20 + r() * 40, y - 8 + r() * 16, 2 + r() * 3, 1.4); } }
  for (let rr = 0; rr < L.rows; rr++) for (let cc = 0; cc < L.cols; cc++) if (L.plazaAt(cc, rr)) { const r = rng('cob:' + cc + ':' + rr), [x, y] = P(cc + .5, rr + .5); ctx.fillStyle = plazaPat ?? shade(st.cobble[0], .95); ctx.beginPath(); ctx.moveTo(x, y - HH - 1); ctx.lineTo(x + HW + 1, y); ctx.lineTo(x, y + HH + 1); ctx.lineTo(x - HW - 1, y); ctx.fill(); if (!plazaPat) for (let j = 0; j < 22; j++) { ctx.fillStyle = shade(st.cobble[j % 2], .82 + r() * .32); ctx.beginPath(); ctx.ellipse(x - 26 + r() * 52, y - 12 + r() * 24, 3 + r() * 2, 1.8 + r(), 0, 0, 7); ctx.fill(); } }
  // round 4: granite kerbs round the flagged square (a gutter where it meets a lane, a muddy verge against grass)
  if (plazaPat) {
    const isP = (c, r) => c >= 0 && r >= 0 && c < L.cols && r < L.rows && L.plazaAt(c, r), grassEdge = new Path2D(), laneEdge = new Path2D(), ticks = new Path2D();
    for (let rr = 0; rr < L.rows; rr++) for (let cc = 0; cc < L.cols; cc++) if (isP(cc, rr)) for (const [dc, dr, a, b] of [[0, -1, [0, 0], [1, 0]], [1, 0, [1, 0], [1, 1]], [0, 1, [1, 1], [0, 1]], [-1, 0, [0, 1], [0, 0]]]) {
      if (isP(cc + dc, rr + dr)) continue;
      const p0 = P(cc + a[0], rr + a[1]), p1 = P(cc + b[0], rr + b[1]), path = L.roadAt(cc + dc, rr + dr) ? laneEdge : grassEdge; path.moveTo(...p0); path.lineTo(...p1);
      for (let j = 1; j < 4; j++) { const x = p0[0] + (p1[0] - p0[0]) * j / 4, y = p0[1] + (p1[1] - p0[1]) * j / 4; ticks.moveTo(x, y - 2.4); ticks.lineTo(x, y + 2.4); }
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(70,60,40,.35)'; ctx.lineWidth = 16; ctx.stroke(grassEdge);       // worn verge
    ctx.strokeStyle = 'rgba(40,36,30,.45)'; ctx.lineWidth = 8; ctx.stroke(grassEdge); ctx.stroke(laneEdge);  // gutter shadow
    ctx.strokeStyle = shade('#a39d90', 1); ctx.lineWidth = 4.5; ctx.stroke(grassEdge); ctx.lineWidth = 3; ctx.stroke(laneEdge);   // kerb stones
    ctx.strokeStyle = 'rgba(52,48,42,.7)'; ctx.lineWidth = 1; ctx.stroke(ticks);              // joints between kerb stones
    ctx.lineCap = 'butt';
  }
  if (bridgeAt) { const [x, y] = P(...bridgeAt); ctx.fillStyle = shade(st.stone[0], .8); ctx.fillRect(x - 26, y - 46, 52, 92); ctx.fillStyle = shade(st.road[0], 1); ctx.fillRect(x - 18, y - 46, 36, 92); ctx.fillStyle = shade(st.stone[0], 1.1); ctx.fillRect(x - 26, y - 46, 6, 92); ctx.fillStyle = shade(st.stone[0], .7); ctx.fillRect(x + 20, y - 46, 6, 92); }
  gm('roads');
  // gardens
  for (const g of L.gardens) {
    const r = rng('gd:' + g.c + ':' + g.r), pts = [P(g.c, g.r), P(g.c + g.w, g.r), P(g.c + g.w, g.r + g.h), P(g.c, g.r + g.h)];
    ctx.fillStyle = gardenPat ?? shade('#5a4632', L.season === 'winter' ? 1.2 : 1); fillPoly(ctx, pts);
    for (let y = .3; y < g.h; y += .45) for (let x = .25; x < g.w; x += .35) { const [px, py] = P(g.c + x, g.r + y); ctx.fillStyle = L.season === 'winter' ? 'rgba(230,232,228,.5)' : g.kind === 'flowers' ? ['#d85a6a', '#e8c84a', '#f2f0e6', '#9a6ad0'][Math.floor(r() * 4)] : shade(g.kind === 'herbs' ? '#6a8a5a' : '#4e7a34', .9 + r() * .3); ctx.beginPath(); ctx.arc(px, py - 2, g.kind === 'flowers' ? 2 : 3, 0, 7); ctx.fill(); }
    ctx.strokeStyle = shade(st.timber[0], 1.1); ctx.lineWidth = 1.4; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y - 4) : ctx.moveTo(x, y - 4)); ctx.closePath(); ctx.stroke();
  }
  paintYards(ctx, L, P, st, R);
  gm('gardens');
  // weather on the ground: wet roads and puddles, or snow cover
  if (weather === 'rain' || weather === 'storm') for (const [cc, rr] of cells) { const r = rng('pd:' + cc + ':' + rr); if (r() < .25) { const [x, y] = P(cc + .3 + r() * .4, rr + .3 + r() * .4); ctx.fillStyle = 'rgba(120,140,160,.55)'; ctx.beginPath(); ctx.ellipse(x, y, 8 + r() * 8, 3 + r() * 3, 0, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(220,230,240,.4)'; ctx.fillRect(x - 3, y - 1, 6, 1); } }
  if (L.season === 'winter' || weather === 'snow') { for (let i = 0; i < 2600; i++) { const x = R() * W, y = R() * H, rad = 30 + R() * 120; stamp(x, y, rad, rad, '#f6f8fa', .5); } ctx.globalAlpha = 1; }
  gm('weather');
  // engine-cast shadows: one layer, so overlaps never double-darken
  const SS = GS / 3, sh = canvas(Math.ceil(L.width * SS), Math.ceil(L.height * SS)), sx = sh.getContext('2d'); sx.scale(SS, SS); sx.fillStyle = '#000'; // soft shadows lose nothing at 1/3 resolution
  const reach = 1 / Math.tan(SUN[L.season] * Math.PI / 180) / 1.5; // cells of shadow per metre of height, cast to the north-east (screen right)
  for (const b of contacts) { const g = .28; fillPoly(sx, [P(b.x0 - g, b.y0 - g), P(b.x1 + g, b.y0 - g), P(b.x1 + g, b.y1 + g), P(b.x0 - g, b.y1 + g)]); } // contact shadow: every building sits in the ground
  for (const cst of casters) {
    if (cst.kind === 'box') { const {x0, y0, x1, y1, h} = cst, d = reach * h / Math.SQRT2; const base = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; fillPoly(sx, hull([...base, ...base.map(([a, b]) => [a + d, b - d])].map(([a, b]) => P(a, b)))); }
    else { const [x, y] = P(cst.c, cst.r), len = reach * cst.h * 45; sx.beginPath(); sx.ellipse(x + len * .55, y, len * .55 + 10, 10 + cst.h * 1.4, 0, 0, 7); sx.fill(); }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = L.season === 'winter' ? .2 : .3; ctx.globalCompositeOperation = 'multiply'; const bl = canvas(sh.width, sh.height), bx = bl.getContext('2d'); bx.filter = 'blur(' + Math.max(1, 7 * SS) + 'px)'; bx.drawImage(sh, 0, 0); ctx.imageSmoothingQuality = 'high'; if (separateShadows) c.shadow = bl; else ctx.drawImage(bl, 0, 0, c.width, c.height); ctx.globalAlpha = 1; // a baked town floor covers the painted ground, so its shadows go on top ctx.globalCompositeOperation = 'source-over';
  gm('shadows');
  return c;
}

function paintProp(kind, st, res) {
  const c = canvas(48 * res, 40 * res), ctx = c.getContext('2d'); ctx.scale(res, res); const bx = 24, by = 34, r = rng('prop:' + kind);
  if (kind === 'barrel' || kind === 'bucket') { const w = kind === 'barrel' ? 8 : 5, h = kind === 'barrel' ? 14 : 7; const g = ctx.createLinearGradient(bx - w, 0, bx + w, 0); g.addColorStop(0, shade('#8a6038', 1.15)); g.addColorStop(1, shade('#5a3e22', .8)); ctx.fillStyle = g; ctx.fillRect(bx - w, by - h, w * 2, h); ctx.fillStyle = '#3a3a3a'; ctx.fillRect(bx - w, by - h * .8, w * 2, 1.4); ctx.fillRect(bx - w, by - h * .25, w * 2, 1.4); ctx.fillStyle = shade('#8a6038', 1.2); ctx.beginPath(); ctx.ellipse(bx, by - h, w, w * .45, 0, 0, 7); ctx.fill(); }
  else if (kind === 'cart') { ctx.fillStyle = shade(st.timber[0], 1.1); ctx.fillRect(bx - 16, by - 16, 26, 8); ctx.fillStyle = shade(st.timber[0], .7); ctx.fillRect(bx + 10, by - 16, 6, 8); ctx.strokeStyle = '#2a2018'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx - 8, by - 5, 5, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(bx - 16, by - 12); ctx.lineTo(bx - 24, by - 6); ctx.stroke(); ctx.fillStyle = '#c8a860'; ctx.beginPath(); ctx.ellipse(bx - 3, by - 17, 9, 3, 0, 0, 7); ctx.fill(); }
  else if (kind === 'logs') { for (let k = 0; k < 6; k++) { const x = bx - 10 + (k % 3) * 7 + (k > 2 ? 3.5 : 0), y = by - 4 - (k > 2 ? 6 : 0); ctx.fillStyle = shade('#7a5a3a', 1); ctx.fillRect(x - 3, y - 3, 14, 6); ctx.fillStyle = '#c8a878'; ctx.beginPath(); ctx.arc(x - 3, y, 3, 0, 7); ctx.fill(); } }
  else if (kind === 'fence') { ctx.fillStyle = shade(st.timber[0], 1); for (const x of [-10, 0, 10]) ctx.fillRect(bx + x - 1, by - 10 + x * .5, 2, 10); ctx.fillRect(bx - 11, by - 8 - 5, 22, 1.6); ctx.save(); ctx.translate(bx, by - 7); ctx.rotate(.46); ctx.fillRect(-12, -3, 24, 1.6); ctx.fillRect(-12, 1, 24, 1.6); ctx.restore(); }
  else if (kind === 'sign' || kind === 'target') { ctx.fillStyle = shade(st.timber[0], 1); ctx.fillRect(bx - 1, by - 16, 2, 16); ctx.fillStyle = kind === 'target' ? '#d8c8a0' : shade(st.timber[0], 1.3); ctx.fillRect(bx - 7, by - 18, 14, 7); if (kind === 'target') { ctx.fillStyle = '#a83a2a'; ctx.beginPath(); ctx.arc(bx, by - 14.5, 2.4, 0, 7); ctx.fill(); } }
  else { const greens = kind === 'flowers' ? ['#4e6e34', '#6a8a44', '#90b060'] : ['#355a2c', '#4a7036', '#6e9450']; for (let k = 0; k < (kind === 'bush' ? 9 : 6); k++) { const x = bx - 9 + r() * 18, y = by - 4 - r() * 8, rad = 4 + r() * 3; const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, rad); g.addColorStop(0, shade(greens[2], 1.05)); g.addColorStop(1, shade(greens[0], .9)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); } if (kind === 'flowers') for (let k = 0; k < 10; k++) { ctx.fillStyle = ['#d85a6a', '#f0e070', '#f4f2ea'][k % 3]; ctx.fillRect(bx - 9 + r() * 18, by - 12 + r() * 8, 2, 2); } }
  return {canvas: c, anchor: [bx, by], res};
}

// Gameplay mass of a building, from the layout alone (art never changes hit areas or shadows).
export function massOf(b) {
  const d = b.design, ins = .35, x0 = ins, y0 = ins + (b.kind === 'house' ? .4 : 0), x1 = b.tw - ins, y1 = b.th - ins;
  const span = (d.ridge === 'x' ? y1 - y0 : x1 - x0) * 1.5, roof = d.roof === 'flat' ? .6 : d.roof === 'dome' ? span * .5 : span / 2 * d.pitch;
  return {x0, y0, x1, y1, h: d.storeys * d.storeyH + roof};
}
export function buildIsoTown(s, env) {
  const {PH, L, map, view, me, present, encounter, stage, select, cameraRig, weather, chimneySmoke, hearthFire, walkPath, res, groundScale, memory, onEncounterTap} = env;
  const placeKey = view.place.id + ':' + L.season, cond = env.condition ?? 'clear';
  s.__objects = new Map(); s.__follow = null;
  const cache = env.cache;
  // Texture budget: art belonging to one settlement (buildings, stalls, walls) is kept for the current and the
  // previous place only; shared library art (trees, props, boats, tents) stays. Browsing many settlements
  // therefore holds a bounded number of canvases instead of accumulating them.
  const owners = cache.owners ??= new Map(), recent = cache.recent ??= [];
  if (recent.at(-1) !== view.place.id) { recent.push(view.place.id); if (recent.length > 2) recent.shift(); }
  for (const [key, owner] of owners) if (!recent.includes(owner)) { owners.delete(key); cache.delete(key); if (s.textures.exists(key)) s.textures.remove(key); }
  const PLACE_ART = /^iso-(b|stall|ground):/; // wall textures are shared by shape across a kingdom
  // Family art: approved variants building:<Kingdom>:<kind>:<n> serve every settlement of that kingdom; each
  // building picks one deterministically from its design seed, so replacing art never moves or re-identifies it.
  const familyVariant = (prefix, seed, [tw, th] = []) => { const v = Object.keys(env.overrides ?? {}).filter(k => k.startsWith(prefix + ':') && /:\d+$/.test(k) && env.overrides[k].footprint?.[0] === tw && env.overrides[k].footprint?.[1] === th).sort(); return v.length ? v[seed % v.length] : prefix + ':0'; };
  // Scene events outlive a restart in Phaser: every listener is removed again when the scene shuts down.
  // Handlers stop as soon as the scene shuts down (Phaser can still emit one update while a scene fades out).
  let alive = true; s.events.once('shutdown', () => { alive = false; }); s.events.once('destroy', () => { alive = false; });
  const on = (ev, fn) => { const g = (...a) => { if (alive) fn(...a); }; s.events.on(ev, g); s.events.once('shutdown', () => s.events.off(ev, g)); };
  const statics = []; // static images for viewport culling
  // Every component has a stable asset key. An approved Merlin asset for that key (preloaded as 'ov:<key>')
  // replaces the engine painting; gameplay geometry (footprints, hit areas, shadows) never comes from art.
  const used = globalThis.__ioAssetKeys = new Set(); globalThis.__ioIsoScene = s; // for playtest diagnostics
  const texture = (key, make, assetKey) => {
    if (Array.isArray(assetKey)) assetKey = assetKey.find(k => env.overrides?.[k] && s.textures.exists('ov:' + k)) ?? assetKey[0];
    if (assetKey) used.add(assetKey);
    const ov = assetKey && env.overrides?.[assetKey];
    if (ov && s.textures.exists('ov:' + assetKey)) { const src = s.textures.get('ov:' + assetKey).getSourceImage(); return {canvas: {width: src.width, height: src.height}, anchor: ov.anchor.map(v => v / (ov.res ?? 2)), res: ov.res ?? 2, key: 'ov:' + assetKey, override: true, smoke: [], forge: null}; }
    if (!cache.has(key)) { const out = make(); if (s.textures.exists(key)) s.textures.remove(key); s.textures.addCanvas(key, out.canvas); cache.set(key, out); }
    else if (!s.textures.exists(key)) s.textures.addCanvas(key, cache.get(key).canvas); // painted earlier (pre-paint or a previous visit): upload only
    if (PLACE_ART.test(key)) owners.set(key, view.place.id);
    return cache.get(key);
  };
  const place = (key, meta, x, y, depth) => track(s.add.image(x, y, meta.key ?? key).setOrigin(meta.anchor[0] * meta.res / meta.canvas.width, meta.anchor[1] * meta.res / meta.canvas.height).setScale(1 / meta.res).setDepth(depth));
  function track(img) { statics.push(img); return img; }
  // Baked kit sprites (tools/blender/kit.py; pending Rowan/Merlin review) replace the canvas painting where the
  // sprite actually loaded; an approved Merlin override still wins, and the painter stays the fallback.
  const BK = env.baked ?? null, KD = L.style.kingdom, bakedStats = globalThis.__ioBaked = {sprites: 0, painted: 0, shadows: 0};
  const approved = keys => [].concat(keys).some(k => env.overrides?.[k] && s.textures.exists('ov:' + k));
  const MOBILE = (env.res ?? 1.5) <= 1; // phones draw the 1x bake
  const bk = (sprite, keys = []) => { if (!sprite || approved(keys)) return null; const mob = s.textures.exists(bakedTextureKey(sprite, MOBILE)) ? MOBILE : s.textures.exists(bakedTextureKey(sprite, !MOBILE)) ? !MOBILE : null; if (mob === null) return null; used.add(sprite.key); bakedStats.sprites++; return bakedMeta(sprite, mob); }; // the other resolution if that is what loaded (e.g. a window resized across the phone breakpoint)
  // Baked cast shadows: their own sprite on the ground (under every object), replacing the engine's caster for that piece.
  const castShadow = (m, x, y, scale = 1) => { if (!m?.shadow || !s.textures.exists(m.shadow.key)) return false; track(s.add.image(x, y, m.shadow.key).setOrigin(m.shadow.anchor[0] / m.shadow.size[0], m.shadow.anchor[1] / m.shadow.size[1]).setScale(scale).setDepth(-5e5).setAlpha(.82)); bakedStats.shadows = (bakedStats.shadows ?? 0) + 1; return true; };
  const casters = [], smokes = [], labels = [], contacts = [], crests = [];
  // Round 5 visible state (present visits only: from afar prosperity is intelligence and is null). The region's real
  // prosperity (settlement-view.js prosperity(): food against demand, unrest, infrastructure) sets how busy the streets
  // and yards are; a struggling town is thinner and some yards stand empty.
  const prosperityNow = view.region?.prosperity ?? null, PROSPER = {thriving: {crowd: 1.2, yard: 1.3}, steady: {crowd: 1, yard: 1}, struggling: {crowd: .6, yard: .4}}[prosperityNow] ?? {crowd: 1, yard: 1};
  bakedStats.prosperity = prosperityNow;
  const T = {t0: performance.now()}, mark = k => { T[k] = Math.round(performance.now() - T.t0); }; globalThis.__ioPaintBreakdown = T;
  // buildings and market stalls
  for (const b of L.buildings) {
    const [x, y] = L.toWorld(b.tx, b.ty);
    if (b.kind === 'market') {
      const spots = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) spots.push([b.tx + 1 + i * 2.6, b.ty + 1 + j * 3.4]);
      spots.forEach(([cx, cy], i) => { const m = bk(bakedStall(BK, KD, i, L.season, cond), 'stall:' + L.style.kingdom + ':' + view.place.id + ':' + i) || texture('iso-stall:' + view.place.id + ':' + i, () => paintStall(view.place.id + ':' + i, L.style, {res}), 'stall:' + L.style.kingdom + ':' + view.place.id + ':' + i); const [sx, sy] = L.toWorld(cx, cy); castShadow(m, sx, sy); const stallImg = place('iso-stall:' + view.place.id + ':' + i, m, sx, sy, L.depth(cx + 1.6, cy + 1.1));
        if (b.interactive && m.hit) { // round 5: tap a stall to trade there (the market's real buy/sell actions); the avatar walks to its front
          stallImg.setInteractive({hitArea: new PH.Geom.Polygon(m.hit.flat()), hitAreaCallback: PH.Geom.Polygon.Contains, useHandCursor: true});
          stallImg.on('pointerup', () => { if (rig.dragging || s.__personPress) return; select('building', b); env.goTo?.([Math.round(cx + .8), Math.min(map.rows - 1, Math.round(cy + 2))]); }); stallImg.__stall = i;
        }
        if (m.baked) { const r = rng('wares:' + view.place.id + ':' + i); for (const [dc, dr] of [[-.25, .75], [1.75, .2]]) if (r() < .8) { const pm = bk(bakedProp(BK, KD, ['barrel', 'bucket', 'barrel', 'haystack', 'logs'][Math.floor(r() * 5)])); if (pm) place(pm.key, pm, ...L.toWorld(cx + dc, cy + dr), L.depth(cx + dc + .5, cy + dr + .5)).setScale(.6 / pm.res); } } // round 5: wares stacked beside each stall
        casters.push({kind: 'box', x0: cx, y0: cy, x1: cx + 1.6, y1: cy + 1.1, h: 2.2}); });
    } else if (b.kind === 'well') {
      const m = bk(bakedWell(BK, KD, L.season, cond), 'well:' + L.style.kingdom) || texture('iso-well:' + L.style.kingdom, () => paintWell(L.style, {res}), 'well:' + L.style.kingdom); place('iso-well:' + L.style.kingdom, m, ...L.toWorld(b.tx + (b.tw - 2.2) / 2, b.ty + (b.th - 2.2) / 2), L.depth(b.tx + b.tw, b.ty + b.th));
      if (!castShadow(m, ...L.toWorld(b.tx + (b.tw - 2.2) / 2, b.ty + (b.th - 2.2) / 2))) casters.push({kind: 'tree', c: b.tx + b.tw / 2, r: b.ty + b.th / 2, h: 3});
    } else {
      const keys = ['building:' + L.style.kingdom + ':' + view.place.id + ':' + b.id, familyVariant('building:' + L.style.kingdom + ':' + b.kind, b.design.seed, [b.tw, b.th])];
      const key = 'iso-b:' + placeKey + ':' + b.id, baked = bk(bakedBuilding(BK, KD, b, L.season, cond), keys), m = baked || texture(key, () => paintBuilding(b, L.style, {res, season: L.season}), keys);
      if (!baked) bakedStats.painted++;
      const img = place(key, m, x, y, b.depth), mass = m.mass ?? massOf(b);
      if (baked && b.kind === 'house') { // lived-in clutter (reference pass): a barrel, log pile, bucket or cart against the front and the east wall, inside the footprint, never on the walk graph
        const r = rng('clutter:' + b.id);
        for (const [c, rr] of [[b.tx + .6, b.ty + b.th - .12], [b.tx + b.tw - .12, b.ty + b.th * .45]]) if (r() < .72) { const pm = bk(bakedProp(BK, KD, ['barrel', 'logs', 'bucket', 'barrel', 'logs', 'cart', 'barrel'][Math.floor(r() * 7)])); if (pm) place(pm.key, pm, ...L.toWorld(c, rr), b.depth + 1).setScale(.85 / pm.res); }
      }
      if (baked && b.kind === 'house' && rng('shrub:' + b.id)() < .6) { const sb = bk(bakedProp(BK, KD, 'bush')); if (sb) { const c = b.tx + b.tw - .25, r = b.ty + b.th - .25; place(sb.key, sb, ...L.toWorld(c, r), b.depth + 1).setScale(.8 / sb.res); } } // a shrub at the front corner
      if (!castShadow(m, x, y)) casters.push({kind: 'box', x0: b.tx + mass.x0, y0: b.ty + mass.y0, x1: b.tx + mass.x1, y1: b.ty + mass.y1, h: mass.h * .78});
      contacts.push({x0: b.tx + mass.x0, y0: b.ty + mass.y0, x1: b.tx + mass.x1, y1: b.ty + mass.y1});
      for (const [px, py] of m.smoke) if (['house', 'tavern', 'smithy', 'hall'].includes(b.kind) && rng('smoke:' + b.id)() < (b.kind === 'house' ? .55 : 1)) smokes.push([x - m.anchor[0] + px, y - m.anchor[1] + py]);
      if (m.forge) hearthFire(s, x - m.anchor[0] + m.forge[0], y - m.anchor[1] + m.forge[1]).setDepth?.(b.depth + 1);
      if (b.interactive) {
        const left = x - m.anchor[0], top = y - m.anchor[1], local = ([wx, wy]) => [(wx - left) * m.res, (wy - top) * m.res];
        const hit = m.hit ?? hull([[mass.x0, mass.y0], [mass.x1, mass.y0], [mass.x1, mass.y1], [mass.x0, mass.y1]].flatMap(([c, r]) => [L.toWorld(b.tx + c, b.ty + r, 0), L.toWorld(b.tx + c, b.ty + r, mass.h)])).map(local); // baked: the sprite's own silhouette
        img.setInteractive({hitArea: new PH.Geom.Polygon(hit.flat()), hitAreaCallback: PH.Geom.Polygon.Contains, useHandCursor: true});
        img.footprint = b; s.__objects.set(b.id, img);
        img.on('pointerup', () => { if (rig.dragging || s.__personPress) return; select('building', b); env.goTo?.(b.door); });
        labels.push(label(L.toWorld(b.tx + b.tw / 2, b.ty + b.th / 2, mass.h * .9), b.name + (env.enterable?.has(b.kind) && env.me ? '  \u25b8 enter' : ''))); // walk-in buildings say so
        if (bearsArms(b) && view.place?.arms) crests.push([labels.at(-1), s.add.image(0, 0, sealTexture(view.place.arms)).setOrigin(1, 1).setDepth(9e6)]); // lane 34d: the lord's arms on the seat
      }
    }
    if (b.kind === 'market' && b.interactive) {
      const zone = s.add.zone(...L.toWorld(b.tx + b.tw / 2, b.ty + b.th / 2), (b.tw + b.th) * HW * .8, (b.tw + b.th) * HH * .8).setInteractive({useHandCursor: true}).setDepth(1);
      zone.footprint = b; s.__objects.set(b.id, zone); zone.on('pointerup', () => { if (rig.dragging || s.__personPress) return; select('building', b); env.goTo?.(b.door); });
      labels.push(label(L.toWorld(b.tx + b.tw / 2, b.ty + b.th / 2, 3.6), b.name));
    }
  }
  // yard life (round 5): a woodpile, hay, a cart or barrels in each yard, deterministic per house
  if (bakedStats.sprites > 0) for (const y of yardsOf(L)) {
    const r = rng('yardlife:' + y.house), n = Math.round(Math.min(y.cells.length >> 1, 1 + Math.floor(r() * 3)) * PROSPER.yard), used = new Set();
    for (let i = 0; i < n; i++) { const k = Math.floor(r() * y.cells.length); if (used.has(k)) continue; used.add(k); const [c, rr] = y.cells[k], pm = bk(bakedProp(BK, KD, ['logs', 'haystack', 'cart', 'barrel', 'logs', 'bucket', 'bush'][Math.floor(r() * 7)])); if (pm) place(pm.key, pm, ...L.toWorld(c + .5, rr + .5), L.depth(c + 1, rr + 1)).setScale((.75 + r() * .2) / pm.res); }
  }
  mark('buildings');
  // defences
  if (L.walls) {
    // Runs of the same shape share one texture (painted at the origin, placed at the run's start); the
    // footprint box, shadow and depth are offset by the run's position, so nothing moves.
    const shift = (b, [c, r]) => ({x0: b.x0 + c, y0: b.y0 + r, x1: b.x1 + c, y1: b.y1 + r});
    const W0 = L.walls;
    // lane 34b (wall-dressing.js): runs drawn on the set-back line, towers capping corners, gate joins and the layout's
    // towers slid off houses; each tower sorts in front of the runs it caps. Without a dressing, the layout as before.
    const D = dressingFor(L), runsAt = D ? D.runs.map(r => ({...W0.runs[r.i], a: r.a, b: r.b})) : W0.runs, towersAt = D ? D.towers.map(t => ({at: t.at, depthSum: t.depthSum})) : W0.towers.map(t => ({at: t}));
    for (const run of runsAt) {
      const rel = [+(run.b[0] - run.a[0]).toFixed(3), +(run.b[1] - run.a[1]).toFixed(3)];
      const wk = 'wall:' + L.style.kingdom + ':' + L.walls.kind + ':' + (run.gate ? 'gate' : 'run'), bw = !L.walls.low && L.walls.kind === 'curtain' ? bk(bakedWall(BK, KD, rel, run.gate, L.season, cond), wk) : null;
      const key = 'iso-wall:' + L.style.kingdom + ':' + L.walls.kind + ':' + rel + ':' + run.gate, m = bw || texture(key, () => paintWallRun([0, 0], rel, L.style, {res, gate: run.gate, low: L.walls.low}), wk);
      const box = shift(m.box, run.a), at = L.toWorld(run.a[0], run.a[1]); place(key, m, ...at, L.depth(box.x1, box.y1)); if (!castShadow(bw, ...at)) casters.push({kind: 'box', ...box, h: m.height});
    }
    for (const T of towersAt) { const t = T.at; const tk = 'wall:' + L.style.kingdom + ':tower', bt = !L.walls.low && L.walls.kind === 'curtain' ? bk(bakedTower(BK, KD, L.season, cond), tk) : null, key = 'iso-tower:' + L.style.kingdom, m = bt || texture(key, () => paintWallRun([0, 0], [0, 0], L.style, {res, tower: true}), tk); const box = shift(m.box, t), at = L.toWorld(t[0], t[1]); place(key, m, ...at, Math.max(L.depth(box.x1, box.y1), T.depthSum != null ? L.depth(T.depthSum, 0) : -Infinity) + 1); if (!castShadow(bt, ...at)) casters.push({kind: 'box', ...box, h: m.height + 2}); }
  }
  if (L.walls) { const D = dressingFor(L); if (D) {
    const st = L.style, g = s.add.graphics().setDepth(-8.9e5); // not tracked: the culler needs getBounds, which Graphics lack
    const quad = (p, q, w) => { const dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, ox = -dy / n * w / 2, oy = dx / n * w / 2; return [L.toWorld(p[0] + ox, p[1] + oy), L.toWorld(q[0] + ox, q[1] + oy), L.toWorld(q[0] - ox, q[1] - oy), L.toWorld(p[0] - ox, p[1] - oy)]; };
    const fill = (pts, col, a) => { g.fillStyle(parseInt(col.slice(1, 7), 16), a); g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.closePath(); g.fillPath(); };
    const diamond = (p, w) => [L.toWorld(p[0] - w / 2, p[1]), L.toWorld(p[0], p[1] - w / 2), L.toWorld(p[0] + w / 2, p[1]), L.toWorld(p[0], p[1] + w / 2)];
    for (const [w, col, a] of [[1.15, st.road?.[1] ?? '#6a5a40', .55], [.85, st.road?.[0] ?? '#8a7a5a', .95]]) for (const ap of D.approaches) { for (let i = 0; i < ap.path.length - 1; i++) fill(quad(ap.path[i], ap.path[i + 1], w), col, i === ap.path.length - 2 ? a * .7 : a); for (const p of ap.path.slice(0, -1)) fill(diamond(p, w), col, a); }
    // (lane 34b follow-up) the town hall's window banners and roof flag were dropped: they did not read at town scale.
  } }
  mark('walls');
  // moored boats and a real siege camp
  for (const b of L.boats ?? []) { const key = 'iso-boat:' + L.style.kingdom + ':' + b.variant, m = texture(key, () => paintBoat(b.variant, L.style, {res}), 'boat:' + L.style.kingdom + ':' + b.variant); const img = place(key, m, b.world[0], b.world[1], b.depth); s.tweens.add({targets: img, y: img.y + 2, duration: 1600 + b.variant * 300, yoyo: true, repeat: -1, ease: 'Sine.inOut'});
    // round 5: its reflection, a flipped and squashed copy on the water that rocks with the swell
    const rf = s.add.image(b.world[0], b.world[1], m.key ?? key).setOrigin(img.originX, img.originY).setScale(1 / m.res, -.55 / m.res).setDepth(-3.9e5).setAlpha(.28).setTint(0x8aa0b0); s.tweens.add({targets: rf, scaleY: -.48 / m.res, alpha: .2, duration: 1600 + b.variant * 300, yoyo: true, repeat: -1, ease: 'Sine.inOut'}); }
  // Round 5: living water (river, coast, harbour). The ground canvas holds the water's colour, depth and shore; over it,
  // light glints that swell and fade and, on the coast, slow swell lines rolling toward the shore. One small shared
  // texture, additive, a fixed count (fewer on phones): cheap on phones, no masks or shaders. Coloured by the light set.
  const water = [];
  if (L.river) {
    const band = L.river.band, coast = L.river.kind === 'coast', K = 14, rowAt = c => band + 1.6 * Math.sin(c / 7 + 1.3) + .7 * Math.sin(c / 3.1);
    const LITW = BK?.lightSet ?? (view.life?.phase === 'night' ? 'night' : 'day'), tint = {day: 0xf4fbff, evening: 0xffd08a, night: 0xa8c0ff, overcast: 0xd8e0e4}[LITW] ?? 0xf4fbff;
    if (!s.textures.exists('io-glint')) { const c = canvas(32, 6), x = c.getContext('2d'), g = x.createRadialGradient(16, 3, 0, 16, 3, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.scale(1, 6 / 32); x.fillStyle = g; x.fillRect(0, 0, 32, 32); s.textures.addCanvas('io-glint', c); }
    const R = rng('water:' + view.place.id), n = Math.round((MOBILE ? 46 : 110) * (LITW === 'night' ? .5 : LITW === 'overcast' ? .6 : 1));
    for (let i = 0; i < n; i++) {
      const c = -K + R() * (L.cols + 2 * K), r = coast ? rowAt(c) + .8 + R() * (L.rows + K - rowAt(c)) : rowAt(c) + (R() - .5) * L.river.width * .8;
      const [x, y] = L.toWorld(c, r), g = s.add.image(x, y, 'io-glint').setDepth(-3.8e5).setBlendMode(PH.BlendModes.ADD).setTint(tint).setAlpha(0).setScale(.6 + R() * 1.1, .8);
      s.tweens.add({targets: g, alpha: {from: 0, to: (LITW === 'overcast' ? .3 : .6) + R() * .3}, x: x + (coast ? 6 : 14) * (R() + .5), duration: 1300 + R() * 1800, delay: R() * 3000, yoyo: true, repeat: -1, repeatDelay: R() * 1500, ease: 'Sine.inOut'}); water.push(g);
    }
    if (coast) for (let i = 0; i < (MOBILE ? 4 : 8); i++) { // swell lines: long soft crests rolling in and fading at the shore
      const c = -K + R() * (L.cols + 2 * K), r = rowAt(c) + 3 + R() * 6, [x, y] = L.toWorld(c, r), w = s.add.image(x, y, 'io-glint').setDepth(-3.8e5).setBlendMode(PH.BlendModes.ADD).setTint(tint).setAlpha(0).setScale(9 + R() * 6, 1.4).setRotation(-.46);
      const [sx, sy] = L.toWorld(c, rowAt(c) + 1); s.tweens.add({targets: w, x: sx, y: sy, alpha: {from: .0, to: .22}, duration: 7000 + R() * 5000, delay: R() * 6000, repeat: -1, ease: 'Sine.in'}); water.push(w);
    }
  }
  bakedStats.water = water.length;
  if (L.camp) {
    for (const t of L.camp.tents) { const key = 'iso-tent:' + L.style.kingdom + ':' + t.variant, m = texture(key, () => paintTent(t.variant, L.style, {res}), 'tent:' + L.style.kingdom + ':' + t.variant); place(key, m, t.world[0], t.world[1], t.depth); casters.push({kind: 'tree', c: t.c, r: t.r, h: 2}); }
    labels.push(label([L.camp.banner[0], L.camp.banner[1] - 40], 'Siege camp of ' + L.camp.besieger + (L.camp.progress ? ' (' + L.camp.progress + '%)' : '')));
  }
  mark('boatsCamp');
  // vegetation and props
  const sway = WIND[cond] ?? .8, trees = [];
  const hideTree = dressingFor(L)?.hideTree;
  for (const t of L.trees) { if (hideTree?.(t)) continue; const key = 'iso-tree:' + L.style.kingdom + ':' + t.species + ':' + t.variant + ':' + L.season + ':' + (cond === 'snow'), ak = 'tree:' + L.style.kingdom + ':' + t.species + ':' + t.variant + ':' + L.season, bt = bk(bakedTree(BK, KD, t, L.season, cond), ak), m = bt || texture(key, () => paintTree(t.species, t.variant, L.season, {res, snow: cond === 'snow' || L.season === 'winter'}), ak); const img = place(key, m, t.world[0], t.world[1], t.depth).setScale(t.scale * (bt ? .85 : 1) / m.res); trees.push(img); if (!castShadow(m, t.world[0], t.world[1], t.scale * .85)) casters.push({kind: 'tree', c: t.c + .5, r: t.r + .5, h: m.height * t.scale * .8}); }
  on('update', (time) => { for (let i = 0; i < trees.length; i++) { const t = trees[i]; if (t.visible) t.angle = Math.sin(time / (900 + (i % 7) * 130) + i) * sway * .5; } });
  for (const p of L.props) { const key = 'iso-prop:' + L.style.kingdom + ':' + p.kind, m = bk(bakedProp(BK, KD, p.kind), 'prop:' + L.style.kingdom + ':' + p.kind) || texture(key, () => paintProp(p.kind, L.style, res), 'prop:' + L.style.kingdom + ':' + p.kind); place(key, m, p.world[0], p.world[1], p.depth); }
  // terrain (painted after casters are known so shadows can be baked in)
  // Baked town floor (flagship only, exact layout fingerprint): drawn over the painted countryside, under every shadow.
  const floor = bakedGround(BK, L, view.place.id, L.season, cond), floorMob = floor && (s.textures.exists(bakedGroundKey(floor, MOBILE)) ? MOBILE : !MOBILE), floorKey = floor && bakedGroundKey(floor, floorMob), hasFloor = !!(floor && s.textures.exists(floorKey) && !approved(['ground:' + view.place.id]));
  if (hasFloor) { const lay = floor.layer, f = floorMob ? lay.mobile : lay, k2 = f.res / lay.res; track(s.add.image(...L.toWorld(floor.rect[0], floor.rect[1]), floorKey).setOrigin(lay.anchor[0] / lay.size[0], lay.anchor[1] / lay.size[1]).setScale(1 / f.res).setDepth(-9e5)); bakedStats.floor = floor.place + ':' + floor.season + (k2 < 1 ? '@half' : ''); }
  const tl = !approved(['ground:' + view.place.id]) && bakedTiles(BK, KD, L.season, cond), tiles = tl && TILE_KINDS.every(k => s.textures.exists(bakedTileKey(tl, k))) ? Object.fromEntries(TILE_KINDS.map(k => [k, s.textures.get(bakedTileKey(tl, k)).getSourceImage()])) : null;
  if (tiles) bakedStats.tiles = tl.kingdom + ':' + tl.season;
  const gkey = 'iso-ground:' + placeKey + ':' + cond + (hasFloor ? ':floor' : '') + (tiles ? ':tiles' : '');
  for (const k of [...cache.keys()]) if (k.startsWith('iso-ground:' + view.place.id + ':') && k !== gkey) { cache.delete(k); owners.delete(k); if (s.textures.exists(k)) s.textures.remove(k); if (s.textures.exists(k + ':shadow')) s.textures.remove(k + ':shadow'); owners.delete(k + ':shadow'); } // same place, older weather
  mark('trees');
  // Progressive terrain: a regional base colour shows at once; the painted terrain (with baked shadows) replaces
  // it a moment later, so the town is never a blank canvas while the ground paints.
  const showGround = () => { if (!s.textures.exists(gkey)) s.textures.addCanvas(gkey, cache.get(gkey).canvas); owners.set(gkey, view.place.id);
    const sh = cache.get(gkey).canvas.shadow; if (sh) { const sk = gkey + ':shadow'; if (!s.textures.exists(sk)) s.textures.addCanvas(sk, sh); owners.set(sk, view.place.id); s.add.image(0, 0, sk).setOrigin(0).setScale(L.width / sh.width).setDepth(-8e5).setAlpha(L.season === 'winter' ? .2 : .3); }
    return s.add.image(0, 0, gkey).setOrigin(0).setScale(1 / groundScale).setDepth(-1e6); };
  if (cache.has(gkey)) showGround();
  else {
    const base = s.add.rectangle(0, 0, L.width, L.height, parseInt(((L.style.ground[L.season] ?? L.style.ground.summer)[0]).slice(1), 16)).setOrigin(0).setDepth(-1e6);
    s.time.delayedCall(30, () => { if (!alive) return; const t = performance.now(); cache.set(gkey, {canvas: paintGround(L, groundScale, {weather: cond, casters, separateShadows: hasFloor, tiles, contacts: tiles ? contacts : [], doors: L.buildings.filter(b => b.kind !== 'well' && b.kind !== 'market').map(b => b.door)})}); showGround(); base.destroy(); T.groundAsync = Math.round(performance.now() - t); });
  }
  mark('ground');
  for (const [x, y] of smokes) chimneySmoke(s, x, y).setDepth?.(5e6);
  // people: only characters actually present
  if (!s.textures.exists('io-shadow')) { const c = canvas(32, 16), x = c.getContext('2d'); const g = x.createRadialGradient(16, 8, 1, 16, 8, 15); g.addColorStop(0, 'rgba(10,12,20,.45)'); g.addColorStop(1, 'rgba(10,12,20,0)'); x.fillStyle = g; x.scale(1, .5); x.fillRect(0, 0, 32, 32); s.textures.addCanvas('io-shadow', c); }
  const figures = [];
  const addFigure = (p, cell, self = false) => {
    let key = 'iso-fig:' + p.id + ':' + L.style.kingdom + (self ? ':me' : '');
    const doll = self && env.appearance && env.paperdoll; if (doll) key += ':' + env.appearanceKey; // your figure wears what the server says you wear
    // lane #46 / rc-58: the approved knight for guards and soldiers only (never a civilian); arms = the guard livery.
    // env.knightGuard is set only when the approved sprites loaded; otherwise the guard keeps its painted figure.
    const kg = !doll && ROLE(p) === 'guard' ? env.knightGuard : null; if (kg) key += ':k2d';
    const fa = env.figureArt; // lane #54: no stick figures: knight bust / approved portrait / role marker (never paintFigure, never bakeTownStrip)
    if (fa) key = 'iso-fig54:' + p.id + ':' + (self ? 'me' : 'p') + ':' + (env.portraits?.get?.(p.id) ? 'img' : 'x') + (self && env.appearanceKey ? ':' + env.appearanceKey : '');
    const m = texture(key, () => { if (fa) return {...fa.bake(p, {res: Math.max(2, res * 1.5), look: self ? env.appearance : null, w: 52, h: 70}), anchor: [0, 0]}; const f = (kg && kg({house: null, colours: {field: L.style.clothing.guard.tabard, other: L.style.clothing.guard.trim}, division: 'plain', charge: 'none'}, {res: Math.max(1.5, res)})) || (doll ? env.paperdoll.bakeTownStrip(env.appearance, {res: Math.max(1.5, res), self}) : paintFigure(p, L.style, {res: Math.max(1.5, res), self})); return {...f, anchor: [0, 0]}; });
    const tex = s.textures.get(key); if (!tex.has('1')) for (let f = 0; f < m.frames; f++) tex.add(String(f), 0, f * m.frameWidth, 0, m.frameWidth, m.frameHeight);
    const [x, y] = L.toWorld(cell[0] + .5, cell[1] + .5);
    // round 5: persistent people read at game zoom: a touch larger than decorative passers-by (who stay at 1x) and on a
    // firmer contact shadow, so the people you can talk to stand out without labels
    const spr = s.add.sprite(x, y, key, '0').setOrigin(.5, 1).setScale((self ? 1.2 : 1.15) / m.res).setDepth(y);
    spr.__shadow = s.add.image(x + 4, y, 'io-shadow').setDepth(y - 1).setScale(1.1);
    const pad = m.frameWidth * .35; // generous target: people are small and moving, especially on phones
    spr.setInteractive({hitArea: new PH.Geom.Rectangle(-pad, -pad * .5, m.frameWidth + 2 * pad, m.frameHeight + pad), hitAreaCallback: PH.Geom.Rectangle.Contains, useHandCursor: true});
    figures.push(spr); return spr;
  };
  on('update', () => { for (const f of figures) if (f.active) f.__shadow.setPosition(f.x + 4, f.y); });
  const isoWalker = (spr, cells, {speed = 1.2, loop = true, onArrive} = {}) => {
    let i = 0, dir = 1, tween = null, stopped = false, anim = null, paused = false;
    const go = on => { if (on && !anim) anim = s.time.addEvent({delay: 150, loop: true, callback: () => spr.active && spr.setFrame(String((+spr.frame.name + 1) % 4))}); if (!on && anim) { anim.remove(); anim = null; spr.setFrame('0'); } };
    const step = () => {
      if (stopped || paused || !spr.active) return;
      if (cells.length < 2) { onArrive?.(); return; }
      const n = i + dir;
      if (n >= cells.length || n < 0) { go(false); if (!loop) { onArrive?.(); return; } dir = -dir; s.time.delayedCall(900 + rng('pause:' + i)() * 2200, step); return; }
      const [x, y] = L.toWorld(cells[n][0] + .5, cells[n][1] + .5); spr.setFlipX(x < spr.x); go(true);
      tween = s.tweens.add({targets: spr, x, y, duration: 1000 / speed, onUpdate: () => spr.setDepth(spr.y), onComplete: () => { i = n; step(); }});
    };
    step();
    return {stop() { stopped = true; tween?.stop(); go(false); },
      pause() { if (paused) return; paused = true; if (tween?.isPlaying()) tween.pause(); go(false); },
      resume() { if (!paused || stopped) return; paused = false; if (tween && tween.isPaused()) { go(true); tween.resume(); } else step(); },
      cell: () => cells[i]};
  };
  const doors = L.buildings.filter(b => b.kind !== 'well').map(b => [b.door[0], Math.min(map.rows - 1, b.door[1])]);
  const stallCells = L.buildings.filter(b => b.kind === 'market').flatMap(b => [[b.tx + 2, b.ty + 3], [b.tx + 6, b.ty + 3], [b.tx + 4, b.ty + 5]]);
  const byId = new Map(L.buildings.map(b => [b.id, b]));
  // Round 5: the schedule decides where a named person is and how they move there. Merchants keep their stall (pacing a
  // step or two), workers stay at their workshop's door, people at home or at prayer linger by that door, soldiers on
  // watch patrol the lanes under the walls between towers; only people out and about walk across town.
  const lanes = map.paths ?? [], near = (cell, k, r) => { const c = lanes.filter(([x, y]) => Math.abs(x - cell[0]) + Math.abs(y - cell[1]) <= k && (x !== cell[0] || y !== cell[1])); return c.length ? c[Math.floor(r() * c.length)] : null; };
  const patrol = []; if (L.walls?.towers?.length) for (const t of L.walls.towers) { let best = null, bd = 1e9; for (const [x, y] of lanes) { const d = Math.abs(x - t[0]) + Math.abs(y - t[1]); if (d < bd) { bd = d; best = [x, y]; } } if (best && bd <= 8 && !patrol.some(q => q[0] === best[0] && q[1] === best[1])) patrol.push(best); }
  const placed = bakedStats.placed = {stall: 0, work: 0, home: 0, patrol: 0, about: 0};
  present.slice(0, 40).forEach((p, idx) => {
    const r = rng('walk:' + p.id + ':' + view.day), role = professionIds(p).join(' ');
    const pool = /merchant|trader/.test(role) && stallCells.length ? stallCells : doors;
    const sc = p.schedule, at = sc?.building && byId.get(sc.building), door = at && at.kind !== 'well' ? [at.door[0], Math.min(map.rows - 1, at.door[1])] : null;
    let a, z, mode;
    if (/soldier|swordsman|guard/.test(role) && patrol.length > 1 && (!at || ['keep', 'barracks', 'market', 'gate', 'hall'].includes(at.kind))) { const i = Math.floor(r() * patrol.length); a = patrol[i]; z = patrol[(i + 1) % patrol.length]; mode = 'patrol'; }
    else if (at?.kind === 'market' && stallCells.length) { a = stallCells[Math.floor(r() * stallCells.length)]; z = near(a, 2, r) ?? a; mode = 'stall'; }
    else if (door) { a = door; z = near(door, 2, r) ?? door; mode = at.kind === 'house' ? 'home' : 'work'; }
    else { a = pool[Math.floor(r() * pool.length)]; z = pool[Math.floor(r() * pool.length)]; mode = 'about'; }
    placed[mode]++;
    const cells = walkPath(map, a, z) ?? [a];
    const spr = addFigure(p, cells[0]); s.__objects.set(p.id, spr);
    const walk = spr.__walk = isoWalker(spr, cells, {speed: .9 + r() * .7});
    spr.__name = p.name;
    spr.__person = p; // picked by the scene-level person picker below (generous, drift-tolerant, wins over buildings)
    spr.__schedule = p.schedule ?? null; spr.__placement = mode;
  });
  // Decorative townsfolk (round 4; presentation only, HD towns): the named people present are few, so the streets of a
  // town with many households read empty. A handful of anonymous passers-by, scaled to the households the town plan
  // draws, the named resident count and the hour, walk between doors. They are never interactive, never in s.__objects (the picker and selection only see named
  // people) and carry no identity: no name, no portrait, no schedule, no simulation meaning. Adults only.
  const decor = [];
  if (bakedStats.sprites > 0 && doors.length > 1 && walkPath) {
    const phase = view.life?.phase, quiet = phase === 'night' ? .15 : phase === 'dawn' || phase === 'evening' ? .55 : 1;
    const homes = L.buildings.filter(b => b.kind === 'house').length; // the households the town plan draws (named residents are only its notable people)
    const n = Math.round(Math.min(MOBILE ? 14 : 30, Math.max(4, (view.residents ?? 0) * .35, homes * .6)) * quiet * PROSPER.crowd);
    const roles = [['farmer'], [], ['fisher'], ['merchant'], [], ['labourer'], ['carpenter'], []];
    for (let i = 0; i < n; i++) {
      const r = rng('decor:' + view.place.id + ':' + i + ':' + view.day), v = i % 10, fig = {id: 'decor:' + L.style.kingdom + ':' + v, age: 20 + (v * 7) % 38, professions: roles[v % roles.length]};
      const a = doors[Math.floor(r() * doors.length)], z = doors[Math.floor(r() * doors.length)], cells = walkPath(map, a, z);
      if (!cells || cells.length < 3) continue;
      const key = (env.figureArt ? 'iso-fig54:' : 'iso-fig:') + fig.id, m = texture(key, () => env.figureArt ? ({...env.figureArt.bake(fig, {res: Math.max(2, res * 1.5), w: 40, h: 54}), anchor: [0, 0]}) : ({...paintFigure(fig, L.style, {res: Math.max(1.5, res)}), anchor: [0, 0]}));
      const tex = s.textures.get(key); if (tex?.has && !tex.has('1')) for (let f = 0; f < m.frames; f++) tex.add(String(f), 0, f * m.frameWidth, 0, m.frameWidth, m.frameHeight);
      const start = Math.floor(r() * (cells.length - 1)), [x, y] = L.toWorld(cells[start][0] + .5, cells[start][1] + .5);
      const spr = s.add.sprite(x, y, key, '0').setOrigin(.5, 1).setScale(1 / m.res).setDepth(y); spr.__decor = true;
      spr.__shadow = s.add.image(x + 4, y, 'io-shadow').setDepth(y - 1).setScale(.9);
      isoWalker(spr, cells.slice(start), {speed: .6 + r() * .5}); decor.push(spr);
    }
    on('update', () => { for (const f of decor) if (f.active) f.__shadow.setPosition(f.x + 4, f.y); });
  }
  bakedStats.decor = decor.length;
  // Ownership: the lord's banners at the hall or keep door and on the gates, in a colour derived from who holds the
  // place now (place.owner, else the region's ruler), so a change of lord changes the banners. Gently waving.
  const holder = view.place?.owner ?? view.region?.ruler ?? null, banners = [];
  if (holder && bakedStats.sprites > 0) {
    let h = 0; for (const ch of holder) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const field = ['#2a4a6a', '#7a2a2a', '#2a5a3a', '#5a3a6a', '#8a6a2a', '#1e3a4e'][h % 6], charge = ['#e8e0cc', '#d8b048', '#e8e0cc'][(h >> 3) % 3], key = 'io-banner:' + field + charge;
    if (!s.textures.exists(key)) { const c = canvas(28, 96), x = c.getContext('2d'); x.fillStyle = '#3a2e22'; x.fillRect(2, 0, 3, 96); x.fillStyle = '#c8a050'; x.beginPath(); x.arc(3.5, 2, 2.6, 0, 7); x.fill(); x.fillStyle = field; x.beginPath(); x.moveTo(5, 6); x.lineTo(26, 6); x.lineTo(26, 44); x.lineTo(15.5, 38); x.lineTo(5, 44); x.closePath(); x.fill(); x.fillStyle = charge; x.fillRect(5, 15, 21, 4); x.beginPath(); x.arc(15.5, 27, 5, 0, 7); x.fill(); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(19, 6, 7, 38); s.textures.addCanvas(key, c); }
    const plant = (c, r) => { const [x, y] = L.toWorld(c, r), f = s.add.image(x, y, key).setOrigin(.1, 1).setDepth(L.depth(c + .2, r + .2)); s.tweens.add({targets: f, scaleX: .86, duration: 900 + banners.length * 70, yoyo: true, repeat: -1, ease: 'Sine.inOut'}); banners.push(f); };
    for (const b of L.buildings.filter(b => b.kind === 'hall' || b.kind === 'keep')) { plant(b.door[0] - 1.2, b.door[1] - .1); plant(b.door[0] + 1.9, b.door[1] - .1); }
    for (const [gc, gr] of L.walls?.gates ?? []) { plant(gc - 1.6, gr + .2); plant(gc + 2.2, gr + .2); }
  }
  bakedStats.banners = banners.length; bakedStats.holder = holder;
  // Damage: a real siege camp outside (view.encampment) leaves fire damage inside the walls: scorched ground and smoke
  // over a few houses nearest the besiegers. No siege, no damage.
  let damaged = 0;
  if (L.camp && bakedStats.sprites > 0) {
    const [cx, cy] = L.camp.banner, houses = L.buildings.filter(b => b.kind === 'house').map(b => ({b, d: Math.hypot(...L.toWorld(b.tx + b.tw / 2, b.ty + b.th / 2).map((v, i) => v - [cx, cy][i]))})).sort((a, z) => a.d - z.d).slice(0, 3);
    for (const {b} of houses) { const [x, y] = L.toWorld(b.tx + b.tw / 2, b.ty + b.th / 2, 4); chimneySmoke(s, x, y)?.setDepth?.(5e6); chimneySmoke(s, x + 8, y + 4)?.setDepth?.(5e6); damaged++; }
  }
  bakedStats.damaged = damaged;
  let avatar = null, avatarWalk = null, avatarCell = null;
  if (me) {
    const back = env.returnTo && map.buildings.find(b => b.id === env.returnTo || (b.placeId && b.placeId === env.returnTo));
    avatarCell = (back && returnCell(map, back)) ?? [...map.spawn]; avatar = addFigure(me, avatarCell, true); // lane 34d: stepping out, you stand at its door
    if (encounter) {
      const side = map.blocked[avatarCell[1]]?.[avatarCell[0] + 1] ? -1 : 1, who = addFigure({id: encounter.contact}, [avatarCell[0] + side, avatarCell[1]]).setFlipX(true);
      s.__objects.set(encounter.contact, who); labels.push(label([who.x, who.y - 52], '!'));
      who.on('pointerup', () => onEncounterTap?.());
    }
  }
  env.goTo = (cell, then) => {
    if (!avatar) return then?.();
    const path = walkPath(map, avatarCell, cell); if (!path) return then?.();
    avatarWalk?.stop(); avatarWalk = isoWalker(avatar, path, {speed: 3, loop: false, onArrive: () => then?.()}); avatarCell = cell;
  };
  // camera
  const cam = s.cameras.main;
  const rig = cameraRig(s, stage, {width: L.width, height: L.height, minZoom: Math.max(.18, Math.min(cam.width / L.width, cam.height / L.height)), maxZoom: 2.4, onKey: e => {
    if (!avatar) return false;
    const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1]}[e.key];
    if (d) { const c = [avatarCell[0] + d[0], avatarCell[1] + d[1]]; if (c[0] >= 0 && c[1] >= 0 && c[0] < map.cols && c[1] < map.rows && !map.blocked[c[1]][c[0]]) { env.goTo(c); cam.pan(...L.toWorld(c[0] + .5, c[1] + .5), 180); } return true; }
    if (e.key === 'Enter') { const b = map.buildings.filter(b => b.interactive).sort((x, y) => dist(x.door, avatarCell) - dist(y.door, avatarCell))[0]; if (b && dist(b.door, avatarCell) <= 3) select('building', b, false, {keyboard: true}); return true; }
    return false;
  }});
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  // Person picker (2026-12-20 owner feedback + technology audit §3): on press, the nearest named person within
  // ~30 screen px of the finger stops walking; on release they are selected unless the finger really dragged
  // (18 px, not the camera's 6 px, so a phone tap that drifts still counts). A person beats the building behind.
  let pressed = null;
  s.input.on('pointerdown', ptr => {
    const z = s.cameras.main.zoom || 1, r = Math.max(14, 30 / z), near = [];
    for (const o of s.__objects.values()) if (o.__walk && o.active && o.visible) { const d = Math.hypot(o.x - ptr.worldX, (o.y - 14 - ptr.worldY) / 1.6); if (d < r) near.push([d, o]); }
    near.sort((a, b) => a[0] - b[0]);
    // Two named people under the finger: ask which one was meant instead of guessing (audit §4: guessing the
    // nearest picked the wrong neighbour about one tap in six in crowds).
    const close = near.filter(([d]) => d <= Math.max(near[0]?.[0] * 1.6, 6 / z)).map(([, o]) => o);
    pressed = close.length ? close : null; s.__personPress = !!pressed; for (const o of close) o.__walk.pause();
  });
  s.input.on('pointerup', ptr => {
    const list = pressed; pressed = null; if (!list) return;
    const tap = Math.hypot(ptr.upX - ptr.downX, ptr.upY - ptr.downY) < 18;
    if (tap && list.length === 1) select('person', list[0].__person);
    else if (tap) { select('choose', {id: 'choose', people: list.slice(0, 5).map(o => o.__person)}); s.time.delayedCall(6000, () => { for (const o of list) if (s.__follow !== o) o.__walk.resume(); }); }
    else for (const o of list) if (s.__follow !== o) o.__walk.resume();
    setTimeout(() => { s.__personPress = false; }, 0);
  });
  s.input.on('pointerup', (p, over) => { if (s.__personPress || rig.dragging || over.length || !avatar) return; const c = L.toCell(p.worldX, p.worldY); if (c[0] >= 0 && c[1] >= 0 && c[0] < map.cols && c[1] < map.rows && !map.blocked[c[1]][c[0]]) env.goTo(c); });
  const saved = memory.place === view.place.id ? memory : null;
  if (saved) { cam.setZoom(rig.clampZoom(saved.zoom)); cam.centerOn(saved.x, saved.y); }
  else { cam.setZoom(rig.clampZoom(cam.width / (cam.width < 700 ? 1000 : 2400))); cam.centerOn(...(avatar ? [avatar.x, avatar.y - 40] : L.toWorld(map.centre[0], map.centre[1]))); }
  on('update', () => { memory.place = view.place.id; memory.zoom = cam.zoom; memory.x = cam.midPoint.x; memory.y = cam.midPoint.y; });
  // viewport culling: off-screen static art is neither drawn nor animated
  // Driven by the scene's own update (timers do not reliably survive a scene restart) and only when the
  // camera actually moved; an unsized view (before layout) shows everything rather than nothing.
  let lastView = '';
  const cull = () => {
    const v = cam.worldView, sig = [Math.round(v.x), Math.round(v.y), Math.round(v.width), Math.round(v.height)].join();
    if (sig === lastView) return; lastView = sig;
    const m = 420 / cam.zoom, open = !(v.width > 0 && v.height > 0);
    for (const img of statics) { const b = img.__b ??= img.getBounds(); img.setVisible(open || (b.right > v.x - m && b.x < v.right + m && b.bottom > v.y - m && b.y < v.bottom + m)); }
  };
  on('update', cull); globalThis.__ioCull = () => { lastView = ''; cull(); };
  // selection outline
  const sel = s.add.graphics().setDepth(8.5e6);
  const tag = s.add.text(0, 0, '', {fontFamily: 'Georgia, serif', fontSize: '40px', color: '#ffe8b0', stroke: '#1a120a', strokeThickness: 10}).setOrigin(.5, 1).setScale(.3).setDepth(8.6e6).setVisible(false);
  on('io-select', (target, fromList) => {
    s.__follow?.__walk?.resume(); // whoever was selected before goes about their business
    sel.clear(); s.__follow = null; tag.setVisible(false); const obj = s.__objects.get(target.id); if (!obj) return;
    obj.__walk?.pause(); if (obj.__name) tag.setText(obj.__name).setVisible(true);
    if (obj.footprint) { // lane 34d: a dark halo under the gold line and a door marker, both a constant size on screen; the
      // camera moves only on a phone when the building is not already in the safe part of the view (frameFor)
      const b = obj.footprint, z = cam.zoom || 1, F = frameFor(L, b, cam.worldView, {coarse: !!env.coarse && !fromList && !target.stay}), pts = F.outline.map(([x, y]) => ({x, y}));
      sel.fillStyle(0xffe08a, .14).fillPoints(pts, true); sel.lineStyle(8 / z, 0x140c06, .7).strokePoints(pts, true); sel.lineStyle(3.5 / z, 0xffe08a, 1).strokePoints(pts, true);
      if (F.door && b.kind !== 'market') { const [dx, dy] = F.door, r = 9 / z; sel.fillStyle(0x140c06, .75).fillCircle(dx, dy, r + 3 / z); sel.fillStyle(0xffe08a, 1).fillCircle(dx, dy, r); sel.fillStyle(0x140c06, 1).fillTriangle(dx - 5 / z, dy - 3 / z, dx + 5 / z, dy - 3 / z, dx, dy + 5 / z); }
      if (fromList) cam.pan(...L.toWorld(b.tx + b.tw / 2, b.ty + b.th / 2), 360, 'Sine.easeInOut'); else if (F.pan) cam.pan(...F.pan, 360, 'Sine.easeInOut'); }
    else { s.__follow = obj; if (fromList) cam.pan(obj.x, obj.y, 360, 'Sine.easeInOut'); }
  });
  on('io-approach', id => { const o = s.__objects.get(id), c = o?.__walk?.cell?.(); if (!c || !env.goTo) return; const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [c[0] + dx, c[1] + dy]).find(([x, y]) => !map.blocked[y]?.[x]); if (near) env.goTo(near, () => o.setFlipX(o.x > (avatar?.x ?? o.x))); });
  on('update', () => { if (s.__follow?.active) { const z = s.cameras.main.zoom || 1; tag.setScale(16 / (40 * z)).setPosition(s.__follow.x, s.__follow.y - 30 - 14 / z); } /* constant ~16px on screen at any zoom */ if (s.__follow?.active) { sel.clear(); sel.lineStyle(2 / cam.zoom, 0xffe08a, 1); sel.strokeEllipse(s.__follow.x, s.__follow.y, 30, 14); } });
  // light and weather from the server's weather object
  const [gc, ga] = GRADE[cond] ?? GRADE.clear, [sc, sa] = SEASON_GRADE[L.season] ?? SEASON_GRADE.spring;
  const grade = gc ? s.add.rectangle(0, 0, 10, 10, parseInt(gc.slice(1), 16), ga).setDepth(8e6) : null;
  const tone = s.add.rectangle(0, 0, 10, 10, parseInt(sc.slice(1), 16), sa).setDepth(8.1e6);
  const style = L.style.light, sun = s.add.rectangle(0, 0, 10, 10, parseInt(style.grade.slice(1), 16), cond === 'clear' || cond === 'drought' ? style.strength : 0).setDepth(8.2e6);
  if (grade) grade.setBlendMode(cond === 'fog' || cond === 'snow' ? PH.BlendModes.SCREEN : PH.BlendModes.MULTIPLY);
  tone.setBlendMode(PH.BlendModes.MULTIPLY); sun.setBlendMode(PH.BlendModes.SCREEN);
  // Cinematic vignette for the HD baked flagship (presentation only; it carries no simulation meaning): edges sink toward
  // warm umber like the reference renders' lens falloff. Kingdoms still on painted art keep their current look.
  let vignette = null;
  if (bakedStats.sprites > 0) { if (!s.textures.exists('io-vignette')) { const c = canvas(256, 160), x = c.getContext('2d'), g = x.createRadialGradient(128, 80, 40, 128, 80, 150); g.addColorStop(0, 'rgba(20,14,8,0)'); g.addColorStop(.6, 'rgba(20,14,8,.12)'); g.addColorStop(1, 'rgba(14,10,6,.62)'); x.fillStyle = g; x.fillRect(0, 0, 256, 160); s.textures.addCanvas('io-vignette', c); } vignette = s.add.image(0, 0, 'io-vignette').setDepth(8.3e6).setOrigin(.5); }
  // Atmosphere for the HD flagship (round 4; presentation only): aerial perspective (a warm haze toward the top of the
  // view, i.e. the far side of the town, stronger when zoomed out) and, under a clear sky, a few slow cloud shadows
  // drifting over roofs and lanes. Five textured quads at most: cheap on phones.
  let haze = null; const clouds = [];
  // Round 5: sky and horizon at the far (top) edge of the world, coloured by the active light set (the server's hour
  // and weather): a gradient sky, a distant ridge of hills (or the sea's horizon for ports) and, at night, a few stars.
  // Three textured quads; trees on the edge of the countryside stand against it.
  const LIT = BK?.lightSet ?? (view.life?.phase === 'night' ? 'night' : 'day');
  if (bakedStats.sprites > 0) {
    const SKY = {day: ['#93aec4', '#d9ddd4', '#76847e'], evening: ['#3e4c6c', '#efb47a', '#54464c'], night: ['#060c18', '#1c2840', '#0e1420'], overcast: ['#858d93', '#c2c6c4', '#737a7a']}[LIT] ?? ['#93aec4', '#d9ddd4', '#76847e'];
    const skyKey = 'io-sky:' + LIT, ridgeKey = 'io-ridge:' + LIT + ':' + (L.river?.kind === 'coast'), Hs = Math.max(260, Math.min(760, L.oy + 120));
    if (!s.textures.exists(skyKey)) { const c = canvas(4, 256), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, SKY[0]); g.addColorStop(.62, SKY[1]); g.addColorStop(.8, shade(SKY[1], 1, .55)); g.addColorStop(1, shade(SKY[1], 1, 0)); x.fillStyle = g; x.fillRect(0, 0, 4, 256); s.textures.addCanvas(skyKey, c); }
    if (!s.textures.exists(ridgeKey)) {
      const c = canvas(512, 96), x = c.getContext('2d'), r = rng(ridgeKey), sea = L.river?.kind === 'coast';
      if (sea) { x.fillStyle = shade(SKY[2], 1.1, .9); x.fillRect(0, 60, 512, 36); x.fillStyle = shade(SKY[1], 1.1, .35); x.fillRect(0, 60, 512, 2); } // the sea's horizon
      for (const [base, amp, tone, a] of [[50, 26, 1.12, .55], [66, 18, 1, .85]]) { x.fillStyle = shade(SKY[2], tone, a); x.beginPath(); x.moveTo(0, 96); const p1 = r() * 6, p2 = r() * 6; for (let i = 0; i <= 512; i += 8) x.lineTo(i, base - amp * (.5 + .3 * Math.sin(i / 512 * Math.PI * 2 * 2 + p1) + .2 * Math.sin(i / 512 * Math.PI * 2 * 5 + p2)) * (sea ? .35 : 1)); x.lineTo(512, 96); x.closePath(); x.fill(); } // two seamless ridges (whole periods across the tile)
      s.textures.addCanvas(ridgeKey, c);
    }
    s.add.image(0, 0, skyKey).setOrigin(0).setDisplaySize(L.width, Hs).setDepth(-4.2e5);
    s.add.tileSprite(0, Hs * .5, L.width, 96, ridgeKey).setOrigin(0).setTileScale(2.4, 1).setDisplaySize(L.width, Hs * .2).setDepth(-4.1e5).setAlpha(LIT === 'night' ? .9 : .7);
    if (LIT === 'night') { if (!s.textures.exists('io-stars')) { const c = canvas(512, 128), x = c.getContext('2d'), r = rng('stars'); for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(230,236,255,' + (.3 + r() * .6).toFixed(2) + ')'; x.fillRect(r() * 512, r() * 128, r() < .15 ? 2 : 1, r() < .15 ? 2 : 1); } s.textures.addCanvas('io-stars', c); } s.add.tileSprite(0, 0, L.width, 128, 'io-stars').setOrigin(0).setDisplaySize(L.width, Hs * .45).setDepth(-4.15e5); }
    bakedStats.sky = LIT;
  }
  if (bakedStats.sprites > 0) {
    const HZ = {day: '228,214,186', evening: '236,190,140', night: '40,52,80', overcast: '196,200,200'}[LIT] ?? '228,214,186';
    if (!s.textures.exists('io-haze:' + LIT)) { const c = canvas(4, 256), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(' + HZ + ',.9)'); g.addColorStop(.25, 'rgba(' + HZ + ',.45)'); g.addColorStop(.6, 'rgba(' + HZ + ',0)'); g.addColorStop(1, 'rgba(' + HZ + ',0)'); x.fillStyle = g; x.fillRect(0, 0, 4, 256); s.textures.addCanvas('io-haze:' + LIT, c); }
    haze = s.add.image(0, 0, 'io-haze:' + LIT).setDepth(7.95e6).setOrigin(.5);
    if (cond === 'clear' || cond === 'drought') {
      if (!s.textures.exists('io-cloud')) { const c = canvas(256, 128), x = c.getContext('2d'), r = rng('cloud'); x.scale(1, .5); for (let i = 0; i < 9; i++) { const cx = 60 + r() * 136, cy = 70 + r() * 116, rad = 34 + r() * 40, g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, 'rgba(24,20,12,.5)'); g.addColorStop(1, 'rgba(24,20,12,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); } s.textures.addCanvas('io-cloud', c); }
      for (let i = 0; i < (MOBILE ? 2 : 4); i++) { const r = rng('cloud:' + view.place.id + ':' + i), img = s.add.image(r() * L.width, L.height * (.15 + r() * .7), 'io-cloud').setDepth(7.9e6).setAlpha(.55).setScale(6 + r() * 5); clouds.push(img); s.tweens.add({targets: img, x: img.x + L.width * (.35 + r() * .3), y: img.y - L.height * .1, duration: 140000 + r() * 90000, yoyo: true, repeat: -1, ease: 'Sine.inOut'}); }
    }
  }
  // Colour grade and light of the hour (reference pass: the approved Merlin references use low golden or overcast light,
  // warm highlights against cool shadow, slightly muted colour, and lantern glow at dusk). One colour-matrix pass on the
  // camera, one screen-space sun wash and, from evening to dawn, an additive lantern glow at each door. HD towns only.
  let graded = null, lanterns = 0, sunwash = null;
  if (bakedStats.sprites > 0) {
    const phase = view.life?.phase ?? 'midday', dusk = phase === 'dawn' || phase === 'evening', night = phase === 'night', wet = ['rain', 'storm', 'fog', 'snow'].includes(cond);
    const litSet = BK?.lightSet ?? 'day'; bakedStats.lightSet = litSet;
    try {
      const cm = cam.filters?.internal?.addColorMatrix?.();
      if (cm?.colorMatrix) {
        // round 5: when the sprites themselves were baked under this light (BK.lightSet), the grade only finishes it
        const M = cm.colorMatrix; M.saturate(night ? (litSet === 'night' ? -.15 : -.35) : wet ? (litSet === 'overcast' ? -.12 : -.3) : dusk ? -.1 : -.2);
        M.multiply(night ? (litSet === 'night' ? [.8, 0, 0, 0, 0, 0, .84, 0, 0, 0, 0, 0, .96, 0, .01, 0, 0, 0, 1, 0] : [.48, 0, 0, 0, 0, 0, .56, 0, 0, 0, 0, 0, .8, 0, .02, 0, 0, 0, 1, 0])
          : dusk ? (litSet === 'evening' ? [1.02, 0, 0, 0, 0, 0, .98, 0, 0, 0, 0, 0, .94, 0, .02, 0, 0, 0, 1, 0] : [1.07, 0, 0, 0, 0, 0, .96, 0, 0, 0, 0, 0, .84, 0, .03, 0, 0, 0, 1, 0])
          : [1.05, 0, 0, 0, -.012, 0, 1.0, 0, 0, -.004, 0, 0, .9, 0, .03, 0, 0, 0, 1, 0], true);  // warm gain in the highlights, a cool lift in the shadows
        M.contrast(night ? .12 : dusk ? .1 : .08, true); graded = phase; s.events.once('shutdown', () => { try { cam.filters.internal.remove(cm); } catch {} });
      }
    } catch (e) { graded = null; }
    if (!s.textures.exists('io-sunwash')) { const c = canvas(256, 160), x = c.getContext('2d'), g = x.createRadialGradient(0, 170, 10, 0, 170, 300); g.addColorStop(0, 'rgba(255,186,110,1)'); g.addColorStop(.45, 'rgba(255,186,110,.35)'); g.addColorStop(1, 'rgba(255,186,110,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 160); s.textures.addCanvas('io-sunwash', c); }
    if (!night && !wet) sunwash = s.add.image(0, 0, 'io-sunwash').setDepth(8.25e6).setOrigin(.5).setBlendMode(PH.BlendModes.SCREEN).setAlpha(dusk ? (litSet === 'evening' ? .14 : .28) : .18); // low sun from the south-west (lower left)
    if (dusk || night || cond === 'storm') {
      if (!s.textures.exists('io-glow')) { const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(.25, 'rgba(255,170,80,.55)'); g.addColorStop(1, 'rgba(255,140,50,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); s.textures.addCanvas('io-glow', c); }
      for (const b of L.buildings) {
        if (b.kind === 'well' || b.kind === 'market' || (b.kind === 'house' && rng('lamp:' + b.id)() < .35)) continue; // not every cottage keeps a light burning
        const k = (b.kind === 'house' ? 1 : 1.5) * (night ? 1.7 : 1), [x, y] = L.toWorld(b.door[0] + .5, b.door[1] - .05, 2.1), g = s.add.image(x, y, 'io-glow').setDepth(7.85e6).setBlendMode(PH.BlendModes.ADD).setScale(k).setAlpha(night ? .95 : .6); lanterns++;
        if (night) s.add.image(...L.toWorld(b.door[0] + .5, b.door[1] + .3), 'io-glow').setDepth(7.84e6).setBlendMode(PH.BlendModes.ADD).setScale(k * 1.8, k * .9).setAlpha(.4); // the pool of light it throws on the ground
        if (b.kind === 'tavern' || b.kind === 'smithy') s.tweens.add({targets: g, alpha: g.alpha * .75, duration: 380 + rng('flick:' + b.id)() * 300, yoyo: true, repeat: -1});
      }
    }
  }
  bakedStats.grade = graded; bakedStats.lanterns = lanterns;
  bakedStats.atmosphere = haze ? 'haze' + (clouds.length ? '+' + clouds.length + ' clouds' : '') : null;
  const cover = () => { if (!tone.geom) return; const w = cam.width / cam.zoom + 8, h = cam.height / cam.zoom + 8; for (const r of [grade, tone, sun]) r?.setPosition(cam.midPoint.x, cam.midPoint.y).setSize(w, h).setOrigin(.5); vignette?.setPosition(cam.midPoint.x, cam.midPoint.y).setDisplaySize(w, h); sunwash?.setPosition(cam.midPoint.x, cam.midPoint.y).setDisplaySize(w, h); haze?.setPosition(cam.midPoint.x, cam.midPoint.y).setDisplaySize(w, h).setAlpha(Math.min(.6, Math.max(.14, .78 - cam.zoom * .62))); };
  on('update', cover);
  if (cond === 'fog') { const c = canvas(256, 256), x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, 'rgba(230,234,238,.55)'); g.addColorStop(1, 'rgba(230,234,238,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); if (!s.textures.exists('io-fog')) s.textures.addCanvas('io-fog', c); // fewer, broader banks: the same veil with a fraction of the overdraw (26 stacked layers stalled low-end GPUs)
  for (let i = 0; i < 9; i++) { const r = rng('fog' + i), f = s.add.image((i % 3 + .2 + r() * .6) * L.width / 3, PAD(L) + (Math.floor(i / 3) + .2 + r() * .6) * (L.height - PAD(L)) / 3, 'io-fog').setScale(7 + r() * 3, 3.5 + r() * 1.5).setDepth(7.9e6).setAlpha(.85); s.tweens.add({targets: f, x: f.x + 400 + r() * 400, duration: 40000 + r() * 30000, yoyo: true, repeat: -1, ease: 'Sine.inOut'}); } }
  if (cond === 'storm') s.time.addEvent({delay: 7000, loop: true, callback: () => { if (Math.random() < .5) cam.flash(140, 225, 232, 255, false); }});
  const precip = cond === 'snow' || (L.season === 'winter' && cond !== 'clear' && cond !== 'drought') ? 'snow' : cond === 'rain' || cond === 'storm' ? 'rain' : null;
  weather(s, precip);
  // labels: fixed screen size at any zoom, always above the light layers
  function label([x, y], text) { return s.add.text(x, y, text, {fontFamily: 'Georgia, "Iowan Old Style", serif', fontSize: '34px', color: '#fff3d6', backgroundColor: 'rgba(24,16,8,0.62)', padding: {x: 14, y: 6}, stroke: '#140c06', strokeThickness: 4}).setOrigin(.5, 1).setDepth(9e6).setResolution(2); }
  on('update', () => { const k = Math.min(1.3, .5 / cam.zoom); for (const t of labels) t.setScale(k); for (const [t, c] of crests) c.setScale(k * t.height / 56).setPosition(t.x - t.displayWidth / 2 - 4 * k, t.y).setVisible(t.visible); });
  // the lord's arms as a small heater shield (heraldryOf colours and division), one texture per coat
  function sealTexture(arms) {
    const F = arms.colours?.field ?? '#6b5a44', O = arms.colours?.other ?? '#e8e4d8', d = arms.division ?? 'plain', key = 'io-seal:' + F + O + d;
    if (s.textures.exists(key)) return key;
    const c = canvas(48, 56), x = c.getContext('2d'), P = () => { x.beginPath(); x.moveTo(4, 4); x.lineTo(44, 4); x.lineTo(44, 30); x.quadraticCurveTo(44, 44, 24, 52); x.quadraticCurveTo(4, 44, 4, 30); x.closePath(); };
    P(); x.fillStyle = F; x.fill(); x.save(); P(); x.clip(); x.fillStyle = O; x.strokeStyle = O;
    const R = (a, b, w, h) => x.fillRect(a, b, w, h), T = pts => { x.beginPath(); x.moveTo(...pts[0]); for (const p of pts.slice(1)) x.lineTo(...p); x.closePath(); x.fill(); };
    ({'per-pale': () => R(24, 0, 24, 56), 'per-fess': () => R(0, 26, 48, 30), 'per-bend': () => T([[4, 4], [44, 52], [4, 52]]), quarterly: () => { R(24, 0, 24, 26); R(0, 26, 24, 30); }, chevron: () => T([[4, 42], [24, 20], [44, 42], [44, 30], [24, 8], [4, 30]]),
      fess: () => R(0, 20, 48, 12), pale: () => R(19, 0, 10, 56), cross: () => { R(20, 0, 8, 56); R(0, 18, 48, 8); }, saltire: () => { x.lineWidth = 7; x.beginPath(); x.moveTo(4, 4); x.lineTo(44, 52); x.moveTo(44, 4); x.lineTo(4, 52); x.stroke(); }})[d]?.();
    x.restore(); P(); x.lineWidth = 3; x.strokeStyle = '#2b2117'; x.stroke();
    s.textures.addCanvas(key, c); return key;
  }
  s.cameras.main.fadeIn(280, 0, 0, 0);
  return {rig, avatar, figures, labels};
}
const PAD = L => L.oy - 40;

// Paint a settlement's art into the shared cache before its scene starts, in small time slices (the page stays
// responsive), nearest the centre first. Keys match buildIsoTown's, so the scene then only uploads textures.
export async function prepaintTown(env, onProgress = () => {}) {
  const {L, view, res, cache} = env, placeKey = view.place.id + ':' + L.season, cond = env.condition ?? 'clear', jobs = [], BK = env.baked ?? null, KD = L.style.kingdom; // baked sprites need no painting (the scene paints on demand if one fails to load)
  const [cx, cy] = [L.cols / 2, L.rows / 2], near = b => Math.hypot(b.tx + b.tw / 2 - cx, b.ty + b.th / 2 - cy);
  for (const b of [...L.buildings].sort((a, b) => (b.interactive - a.interactive) || near(a) - near(b))) {
    if (b.kind === 'market') for (let i = 0; i < 6; i++) { if (!bakedStall(BK, KD, i, L.season, cond)) jobs.push(['iso-stall:' + view.place.id + ':' + i, () => paintStall(view.place.id + ':' + i, L.style, {res})]); }
    else if (b.kind === 'well') { if (!bakedWell(BK, KD, L.season, cond)) jobs.push(['iso-well:' + L.style.kingdom, () => paintWell(L.style, {res})]); }
    else if (!bakedBuilding(BK, KD, b, L.season, cond)) jobs.push(['iso-b:' + placeKey + ':' + b.id, () => paintBuilding(b, L.style, {res, season: L.season})]);
  }
  if (L.walls) {
    for (const run of L.walls.runs) { const rel = [+(run.b[0] - run.a[0]).toFixed(3), +(run.b[1] - run.a[1]).toFixed(3)]; jobs.push(['iso-wall:' + L.style.kingdom + ':' + L.walls.kind + ':' + rel + ':' + run.gate, () => paintWallRun([0, 0], rel, L.style, {res, gate: run.gate, low: L.walls.low})]); }
    if (L.walls.towers.length) jobs.push(['iso-tower:' + L.style.kingdom, () => paintWallRun([0, 0], [0, 0], L.style, {res, tower: true})]);
  }
  for (const t of L.trees) if (!bakedTree(BK, KD, t, L.season, cond)) jobs.push(['iso-tree:' + L.style.kingdom + ':' + t.species + ':' + t.variant + ':' + L.season + ':' + (cond === 'snow'), () => paintTree(t.species, t.variant, L.season, {res, snow: cond === 'snow' || L.season === 'winter'})]);
  const todo = [...new Map(jobs).entries()].filter(([k]) => !cache.has(k));
  let slice = performance.now(), done = 0;
  for (const [key, make] of todo) {
    if (env.abort?.()) return done; // superseded by another settlement
    cache.set(key, make()); done++;
    if (performance.now() - slice > 24) { onProgress(done, todo.length); await new Promise(r => setTimeout(r, 0)); slice = performance.now(); }
  }
  onProgress(todo.length, todo.length);
  return todo.length;
}
