// Cinematic benchmark environment (lane #26), DEV ONLY and PROVISIONAL. Builds on lane #25's travel view:
// /dev/three-loader.js (vendored three.js r187) and GET /travel/scene, read exactly as #25's dev page reads it.
//
// What is server truth here: the party's position, heading and progress, the road polyline and its class,
// canonical ground heights, the hour, phase and clock, the region's weather, and anything in `nearby`.
// The two corridor places (Castle Delmont, Juniperwatercross) come from GET /dev/benchmark/corridor, which
// gives only their public atlas positions and names.
// What is presentation: the stage scale (#25's STAGE/RELIEF), seeded decor (hedges, trees, field strips,
// micro-relief <= 0.8 m), the castle and town MASSING PROXIES (own primitives, no third-party asset), the
// mannequin (own primitives; no GLB has passed the model3d gate), the sun curve, the look per light set and the
// camera stations. Nothing is sent to the server, and the client never moves the party.
//
// Query: ?tier=high|standard  &station=S1..S6  &corridor=<id>  &freeze=1 (one server snapshot, no polling)
//        &build=<commit> (stamped on screen)
import {loadThree} from '/dev/three-loader.js';
import * as C from '/dev/benchmark/bench-core.js';

const q = new URLSearchParams(location.search), $ = id => document.getElementById(id);
const TIER = C.tierOf(q.get('tier') ?? 'high'), CORRIDOR = q.get('corridor') ?? C.DEFAULT_CORRIDOR, FREEZE = q.get('freeze') === '1', BUILD = q.get('build') ?? 'local';
// Phone QA (fixture worlds only): the serve script prints a URL whose #t=<token> fragment signs the phone in to the
// disposable local fixture account. A fragment never reaches the server or its logs; it is stored and removed at once.
if (location.hash.startsWith('#t=')) { localStorage.setItem('token', decodeURIComponent(location.hash.slice(3))); history.replaceState(null, '', location.pathname + location.search); }
const token = localStorage.getItem('token');
const note = t => { $('note').hidden = false; $('note').textContent = t; };
const api = async path => { const r = await fetch(path, {headers: token ? {Authorization: 'Bearer ' + token} : {}, cache: 'no-store'}); if (!r.ok) throw Error(path.split('?')[0] + ' ' + r.status); return r.json(); };
const bench = globalThis.__bench = {version: C.BENCH_VERSION, provisional: C.PROVISIONAL, ready: null, error: null};

bench.ready = main().catch(e => { bench.error = String(e?.message ?? e); note('Benchmark failed: ' + bench.error); throw e; });

async function main() {
  if (!TIER) throw Error('tier not built in this round: ' + q.get('tier') + ' (built: high, standard)');
  if (!token) throw Error('sign in on the main page first; this dev page reuses that session');
  const [scene, corridor] = await Promise.all([api('/travel/scene'), api('/dev/benchmark/corridor?id=' + encodeURIComponent(CORRIDOR))]);
  if (!scene.travelling) throw Error('not travelling: start a journey on the corridor, then reload (the view shows only your own journey)');
  const loaded = await loadThree({addons: ['sky']});
  if (loaded.tier !== 'three') throw Error('3D unavailable here (' + loaded.reason + ')');
  const THREE = loaded.THREE, {Sky} = loaded.addons.sky, {mergeGeometries} = await import('/vendor/three/addons/utils/BufferGeometryUtils.js');
  const S = TIER.settings, CELL = 1600 / TIER.settings.terrainSegments, look0 = () => C.LOOKS[set] ?? C.LOOKS.day;
  let snap = scene, set = C.lightSet(scene.light.phase, scene.weather.condition);

  // ---------- frame of reference: stage metres around the corridor midpoint (stable for stations) ----------
  const anchor = [(corridor.castle.x + corridor.town.x) / 2, (corridor.castle.y + corridor.town.y) / 2];
  const castle = C.toStage([corridor.castle.x, corridor.castle.y], anchor), town = C.toStage([corridor.town.x, corridor.town.y], anchor);
  const roadAll = scene.journey.road.map(p => C.toStage(p, anchor));
  const road = C.corridorRoad(roadAll, castle, town), roadLen = C.polyLength(road);
  const onCorridor = C.nearestOnPoly(road, C.toStage([scene.journey.x, scene.journey.y], anchor)).d < 30;
  const R = 34; // castle half-size (proxy)

  // ---------- ground: canonical heights (bilinear over the server's samples) + seeded decor relief ----------
  const g = scene.ground;
  const canon = (x, y) => { const u = Math.max(0, Math.min(g.cols - 1.001, (x - g.origin[0]) / g.step)), v = Math.max(0, Math.min(g.rows - 1.001, (y - g.origin[1]) / g.step)), i = Math.floor(u), k = Math.floor(v), fu = u - i, fv = v - k, e = (a, b) => g.elevation[b * g.cols + a]; return (e(i, k) * (1 - fu) + e(i + 1, k) * fu) * (1 - fv) + (e(i, k + 1) * (1 - fu) + e(i + 1, k + 1) * fu) * fv; };
  const base = canon(anchor[0], anchor[1]);
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const micro = (x, z) => .45 * Math.sin(x * .021 + Math.cos(z * .017) * 2.1) + .25 * Math.sin(z * .043 - x * .011) + .1 * Math.sin(x * .13 + z * .11);
  function height(x, z) {
    const h = (canon(anchor[0] + x / C.STAGE, anchor[1] + z / C.STAGE) - base) * C.RELIEF;
    const dRoad = C.nearestOnPoly(road, [x, z]).d, dCastle = Math.hypot(x - castle[0], z - castle[1]);
    return h + micro(x, z) * C.roadReliefFade(dRoad, CELL) * smooth(R + 4, R + 24, dCastle);
  }
  const castleBase = height(castle[0], castle[1]);

  // ---------- renderer and tier ----------
  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: !S.grade && S.msaa > 0, powerPreference: 'high-performance', preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, S.dpr));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = S.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.toneMapping = S.grade ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.info.autoReset = false;
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .3, S.far * 2);
  let texBytes = 0; // texture memory estimate (engineering gate): our textures + shadow map + render targets

  // ---------- procedural textures (own work) ----------
  const texList = []; // uploaded one per frame behind the veil (startup hitch fix)
  function canvasTex(size, draw, {srgb = true, repeat = 1} = {}) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size, C.rng('tex:' + draw.name + size));
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; texBytes += size * size * 4 * 1.33; texList.push(t); return t;
  }
  const T = S.texture;
  function stone(x, n, r) { x.fillStyle = '#8b8d8a'; x.fillRect(0, 0, n, n); const rows = 16; for (let j = 0; j < rows; j++) { let cx = -r() * 40; const hgt = n / rows; while (cx < n) { const w = n / 6 * (.6 + r() * .8), v = 118 + r() * 46 | 0, t = r() * 10 - 5; x.fillStyle = `rgb(${v + t},${v + t + 2},${v - 2})`; x.fillRect(cx + 2, j * hgt + 2, w - 4, hgt - 4); if (r() < .25) { x.fillStyle = 'rgba(70,90,50,.18)'; x.fillRect(cx + 2, j * hgt + hgt * .5, w * r(), hgt * .5 - 2); } cx += w; } } for (let i = 0; i < n * 8; i++) { x.fillStyle = `rgba(0,0,0,${r() * .08})`; x.fillRect(r() * n, r() * n, 2, 2); } const gr = x.createLinearGradient(0, n, 0, n * .55); gr.addColorStop(0, 'rgba(40,45,30,.28)'); gr.addColorStop(1, 'rgba(40,45,30,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); }
  function limewash(x, n, r) { x.fillStyle = '#e9e5da'; x.fillRect(0, 0, n, n); for (let i = 0; i < n * 3; i++) { const v = 200 + r() * 40 | 0; x.fillStyle = `rgba(${v},${v - 4},${v - 12},.25)`; x.fillRect(r() * n, r() * n, 3 + r() * 8, 3 + r() * 8); } const gr = x.createLinearGradient(0, n, 0, n * .7); gr.addColorStop(0, 'rgba(90,80,60,.45)'); gr.addColorStop(1, 'rgba(90,80,60,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); }
  function slate(x, n, r) { x.fillStyle = '#3d434c'; x.fillRect(0, 0, n, n); const rows = 20, h = n / rows; for (let j = 0; j < rows; j++) for (let cx = (j % 2) * h * .6; cx < n; cx += h * 1.2) { const v = 52 + r() * 26 | 0; x.fillStyle = `rgb(${v - 4},${v},${v + 8})`; x.fillRect(cx + 1, j * h + 1, h * 1.2 - 2, h - 1); } }
  function oak(x, n, r) { x.fillStyle = '#4a3624'; x.fillRect(0, 0, n, n); for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${30 + r() * 30},${20 + r() * 18},${10 + r() * 10},.5)`; x.beginPath(); const y = r() * n; x.moveTo(0, y); x.bezierCurveTo(n * .3, y + r() * 6 - 3, n * .6, y + r() * 6 - 3, n, y + r() * 4 - 2); x.stroke(); } for (let k = 1; k < 6; k++) { x.fillStyle = 'rgba(15,10,5,.6)'; x.fillRect(k * n / 6, 0, 2, n); } }
  function roadTex(x, n, r) { x.fillStyle = '#7c6a50'; x.fillRect(0, 0, n, n); for (let i = 0; i < n * 6; i++) { const v = 90 + r() * 60 | 0; x.fillStyle = `rgba(${v},${v - 12},${v - 30},.5)`; x.fillRect(r() * n, r() * n, 2 + r() * 4, 2 + r() * 4); } for (const u of [.3, .7]) { const gr = x.createLinearGradient((u - .09) * n, 0, (u + .09) * n, 0); gr.addColorStop(0, 'rgba(40,30,20,0)'); gr.addColorStop(.5, 'rgba(40,30,20,.45)'); gr.addColorStop(1, 'rgba(40,30,20,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); } const cr = x.createLinearGradient(.42 * n, 0, .58 * n, 0); cr.addColorStop(0, 'rgba(80,100,50,0)'); cr.addColorStop(.5, 'rgba(80,100,50,.55)'); cr.addColorStop(1, 'rgba(80,100,50,0)'); x.fillStyle = cr; x.fillRect(0, 0, n, n); for (const e of [0, 1]) { const gr = x.createLinearGradient(e * n, 0, (e ? .88 : .12) * n, 0); gr.addColorStop(0, 'rgba(70,95,45,.9)'); gr.addColorStop(1, 'rgba(70,95,45,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); } }
  function grassDetail(x, n, r) { x.fillStyle = '#b4b4b4'; x.fillRect(0, 0, n, n); for (let i = 0; i < n * 10; i++) { const v = 130 + r() * 125 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(r() * n, r() * n, 1 + r() * 2, 2 + r() * 5); } }
  const texStone = canvasTex(T, stone), texWash = canvasTex(T / 2, limewash), texSlate = canvasTex(T / 2, slate), texOak = canvasTex(T / 2, oak), texRoad = canvasTex(T, roadTex), texGrass = canvasTex(T, grassDetail, {srgb: false});
  const M = {
    stone: new THREE.MeshStandardMaterial({map: texStone, bumpMap: texStone, bumpScale: 1.2, roughness: .92}),
    wash: new THREE.MeshStandardMaterial({map: texWash, roughness: .95}),
    slate: new THREE.MeshStandardMaterial({map: texSlate, bumpMap: texSlate, bumpScale: .8, roughness: .7}),
    oak: new THREE.MeshStandardMaterial({map: texOak, roughness: .85}),
    road: new THREE.MeshStandardMaterial({map: texRoad, roughness: .97, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
    ground: new THREE.MeshStandardMaterial({vertexColors: true, map: texGrass, roughness: .96}),
    leaf: new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .9, flatShading: true}),
    bark: new THREE.MeshStandardMaterial({color: 0x4b3b2c, roughness: 1}),
    clay: new THREE.MeshStandardMaterial({color: 0x9c8f80, roughness: .75}),
    other: new THREE.MeshStandardMaterial({color: 0x6f7c8a, roughness: .8}),
  };
  const add = (geo, mat, {cast = true, recv = true} = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; world.add(m); return m; };

  // World-space UVs for merged architecture (metres / scale), chosen per face normal.
  function worldUV(geo, scale = 4) {
    geo = geo.index ? geo.toNonIndexed() : geo; geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); const [u, v] = ay > .7 ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[2 * i] = u / scale; uv[2 * i + 1] = v / scale; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
  }
  const box = (w, h, d, x, y, z, ry = 0) => { const b = new THREE.BoxGeometry(w, h, d); b.rotateY(ry); b.translate(x, y + h / 2, z); return b; };
  const drum = (r, h, x, y, z, seg = 20) => { const c = new THREE.CylinderGeometry(r, r * 1.04, h, seg); c.translate(x, y + h / 2, z); return c; };
  function gable(w, d, h, x, y, z, ry) { // a pitched roof over w (ridge along d)
    const s = new THREE.Shape(); s.moveTo(-w / 2 - .4, 0); s.lineTo(0, h); s.lineTo(w / 2 + .4, 0); s.lineTo(-w / 2 - .4, 0);
    const e = new THREE.ExtrudeGeometry(s, {depth: d + .6, bevelEnabled: false}); e.translate(0, 0, -(d + .6) / 2); e.rotateY(ry); e.translate(x, y, z); return e;
  }
  const merged = (list, scale) => mergeGeometries(list.map(g0 => worldUV(g0, scale)), false);

  // ---------- terrain + horizon skirt ----------
  const size = 1600, seg = S.terrainSegments, tg = new THREE.PlaneGeometry(size, size, seg, seg); tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position, cols = new Float32Array(tp.count * 3), roadDir = C.pointAlong(road, roadLen / 2).dir, fr = C.rng('fields:' + corridor.id);
  const strips = Array.from({length: 120}, () => [[.30, .42, .17], [.36, .45, .2], [.42, .44, .22], [.33, .38, .19], [.45, .43, .27]][fr() * 5 | 0]);
  const uvT = new Float32Array(tp.count * 2);
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i); tp.setY(i, height(x, z));
    const along = x * roadDir[0] + z * roadDir[1], across = -x * roadDir[1] + z * roadDir[0], strip = strips[(Math.floor((along + 2000) / 38) + 7 * Math.floor((across + 2000) / 160)) % strips.length];
    const dR = C.nearestOnPoly(road, [x, z]).d, verge = 1 - smooth(3, 9, dR), n = .9 + .1 * Math.sin(x * .07) * Math.cos(z * .05);
    for (let k = 0; k < 3; k++) cols[3 * i + k] = (strip[k] * (1 - verge * .5) + [.36, .3, .2][k] * verge * .5) * n;
    uvT[2 * i] = x / 6; uvT[2 * i + 1] = z / 6;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uvT, 2)); tg.computeVertexNormals();
  add(tg, M.ground, {cast: false});
  const skirt = new THREE.RingGeometry(size * .7, S.far * 1.6, 48, 1); skirt.rotateX(-Math.PI / 2); skirt.translate(0, -1.5, 0);
  add(skirt, new THREE.MeshStandardMaterial({color: 0x56603c, roughness: 1}), {cast: false});

  // ---------- road ribbon on the true polyline (the whole server road, the corridor part included) ----------
  {
    const pts = []; for (let k = 1; k < roadAll.length; k++) { const a = roadAll[k - 1], b = roadAll[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let t = 0; t < n; t++) pts.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]); } pts.push(roadAll.at(-1));
    const keep = pts.filter(p => Math.abs(p[0]) < size / 2 && Math.abs(p[1]) < size / 2), v = [], uv = [], idx = []; let run = 0;
    keep.forEach((p, k) => { const nx = keep[Math.min(k + 1, keep.length - 1)], pv = keep[Math.max(k - 1, 0)], dx = nx[0] - pv[0], dz = nx[1] - pv[1], l = Math.hypot(dx, dz) || 1, sx = -dz / l * 2.6, sz = dx / l * 2.6; if (k) run += Math.hypot(p[0] - keep[k - 1][0], p[1] - keep[k - 1][1]);
      for (const s of [-1, 1]) { v.push(p[0] + sx * s, height(p[0] + sx * s, p[1] + sz * s) + .1, p[1] + sz * s); uv.push(s < 0 ? 0 : 1, run / 5); }
      if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k); });
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals();
    add(rg, M.road, {cast: false});
  }

  // ---------- Castle Delmont: MASSING PROXY (own primitives; the cinematic master is gap G1) ----------
  let passageLight;
  {
    const gd = C.pointAlong(road, R + 2).dir, group = new THREE.Group(), y0 = castleBase - 1.5, W = 9 + 1.5, parts = [], wood = [];
    const wallRun = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0); parts.push(box(L, W, 2.6, (x0 + x1) / 2, y0, (z0 + z1) / 2, ry)); for (let s = 1.2; s < L - 1; s += 2.2) { const t = s / L; parts.push(box(1.1, 1.1, .7, x0 + (x1 - x0) * t, y0 + W, z0 + (z1 - z0) * t + 0, ry)); } };
    wallRun(R, 5.6, R, R); wallRun(R, -R, R, -5.6); wallRun(-R, -R, -R, R); wallRun(-R, R, R, R); wallRun(-R, -R, R, -R);
    for (const [x, z] of [[R, R], [R, -R], [-R, R], [-R, -R]]) { parts.push(drum(4.4, 13.5, x, y0, z)); for (let a = 0; a < 12; a++) parts.push(box(1, 1.1, .8, x + Math.cos(a / 12 * Math.PI * 2) * 4.1, y0 + 13.5, z + Math.sin(a / 12 * Math.PI * 2) * 4.1, -a / 12 * Math.PI * 2)); }
    for (const s of [-1, 1]) { parts.push(drum(3.9, 15, R + 2.2, y0, s * 5.6)); parts.push(box(7.5, 12, 1.6, R - .3, y0, s * 2.8)); }
    parts.push(box(7.5, 6.5, 4, R - .3, y0 + 1.5 + 5, 0)); // lintel over the 4 m passage, 5 m clear
    for (let k = -1; k <= 1; k++) parts.push(box(1, 1.1, .8, R + 3.2, y0 + 13, k * 1.6, Math.PI / 2));
    parts.push(box(15, 25, 15, -R * .38, y0, 0)); for (const [dx, dz] of [[7.5, 7.5], [7.5, -7.5], [-7.5, 7.5], [-7.5, -7.5]]) parts.push(drum(1.8, 28, -R * .38 + dx, y0, dz, 12));
    for (const s of [-1, 1]) wood.push(box(.25, 4.6, 2.1, R + 3.2, y0 + 1.5, s * 1.9, s * 1.2)); // gate leaves, opened against the walls
    group.add(Object.assign(new THREE.Mesh(merged(parts, 3), M.stone), {castShadow: true, receiveShadow: true}), Object.assign(new THREE.Mesh(merged(wood, 2), M.oak), {castShadow: true, receiveShadow: true}));
    const court = new THREE.PlaneGeometry(2 * R - 3, 2 * R - 3); court.rotateX(-Math.PI / 2); court.translate(0, castleBase + .05, 0); group.add(Object.assign(new THREE.Mesh(worldUV(court, 5), M.road), {receiveShadow: true}));
    passageLight = new THREE.PointLight(0xffd9b0, 0, 16, 2); passageLight.position.set(R - .3, y0 + 1.5 + 2.8, 0); group.add(passageLight); // bounce from the sunlit road into the passage (light only)
    group.position.set(castle[0], 0, castle[1]); group.rotation.y = Math.atan2(-gd[1], gd[0]); world.add(group);
  }

  // ---------- Juniperwatercross outskirts: MASSING PROXIES (gap G2) ----------
  {
    const r = C.rng('town:' + corridor.town.id), walls = [], roofs = [], placed = [];
    for (let tries = 0; placed.length < 16 && tries < 400; tries++) {
      const a = r() * Math.PI * 2, d = 28 + r() * 120, x = town[0] + Math.cos(a) * d, z = town[1] + Math.sin(a) * d, nr = C.nearestOnPoly(roadAll, [x, z]);
      if (nr.d < 9 || nr.d > 70 || placed.some(p => Math.hypot(p[0] - x, p[1] - z) < 14) || Math.hypot(x - castle[0], z - castle[1]) < R + 40) continue;
      placed.push([x, z]); const w = 5 + r() * 3, dd = 7 + r() * 6, h = 3 + r() * 2.5, ry = Math.atan2(-nr.dir[1], nr.dir[0]), y = height(x, z) - .5;
      walls.push(box(dd, h + .5, w, x, y, z, ry)); roofs.push(gable(w, dd, 2.4 + r() * 1.4, 0, 0, 0, 0).rotateY(ry + Math.PI / 2).translate(x, y + h + .5, z));
      if (r() < .5) walls.push(box(.9, 1.6, .9, x + Math.cos(-ry) * dd * .3, y + h + 1.6, z + Math.sin(-ry) * dd * .3)); // chimney
    }
    const away = [town[0] - (road.at(-2)?.[0] ?? town[0]), town[1] - (road.at(-2)?.[1] ?? town[1])], al = Math.hypot(...away) || 1, tx = town[0] + away[0] / al * 70, tz = town[1] + away[1] / al * 70, ty = height(tx, tz) - .5;
    walls.push(box(6.5, 24, 6.5, tx, ty, tz)); roofs.push(new THREE.ConeGeometry(5.2, 9, 4).rotateY(Math.PI / 4).translate(tx, ty + 24 + 4.5, tz));
    add(merged(walls, 3), M.wash); add(merged(roofs, 2.5), M.slate);
  }

  // ---------- hedgerows and trees (seeded decor, instanced) ----------
  const decoR = C.rng('decor:' + corridor.id), zones = [[castle, R + 18], [town, 150]], free = (x, z) => zones.every(([p, rad]) => Math.hypot(x - p[0], z - p[1]) > rad);
  {
    const hedge = [], trees = [];
    for (let s = R + 14; s < roadLen - 10; s += 2.6) { const {p, dir} = C.pointAlong(road, s); for (const side of [-1, 1]) { if (decoR() > S.hedge || decoR() < .08) continue; const off = 6.5 + decoR() * .8, x = p[0] - dir[1] * off * side, z = p[1] + dir[0] * off * side; if (!free(x, z)) continue; hedge.push([x, z, Math.atan2(-dir[1], dir[0]), .8 + decoR() * .5]); if (decoR() < .07) trees.push([x + -dir[1] * side * 1.5, z + dir[0] * side * 1.5, 'broad']); } }
    const N = Math.round(520 * S.trees);
    for (let i = 0, t = 0; i < N && t < N * 6; t++) { const x = (decoR() - .5) * size * .95, z = (decoR() - .5) * size * .95; if (!free(x, z) || C.nearestOnPoly(road, [x, z]).d < 16 || C.nearestOnPoly(roadAll, [x, z]).d < 12) continue; const cl = Math.sin(x * .008 + 1.3) * Math.cos(z * .011) > .15; if (!cl && decoR() > .25) continue; trees.push([x, z, decoR() < .3 ? 'pine' : 'broad']); i++; }
    const hg = new THREE.IcosahedronGeometry(1, 1), hm = new THREE.InstancedMesh(hg, M.leaf, hedge.length), o = new THREE.Object3D(), col = new THREE.Color();
    hedge.forEach(([x, z, ry, s], i) => { o.position.set(x, height(x, z) + .7 * s, z); o.rotation.set(0, ry, 0); o.scale.set(1.9, 1.25 * s, 1.15); o.updateMatrix(); hm.setMatrixAt(i, o.matrix); hm.setColorAt(i, col.setRGB(.17 + decoR() * .05, .27 + decoR() * .06, .11)); });
    hm.castShadow = hm.receiveShadow = true; world.add(hm);
    const crown = new THREE.IcosahedronGeometry(1, 1), cone = new THREE.ConeGeometry(1, 1, 7), trunk = new THREE.CylinderGeometry(.18, .3, 1, 6);
    const broad = trees.filter(t => t[2] === 'broad'), pine = trees.filter(t => t[2] === 'pine');
    const cm = new THREE.InstancedMesh(crown, M.leaf, broad.length), pm = new THREE.InstancedMesh(cone, M.leaf, pine.length), km = new THREE.InstancedMesh(trunk, M.bark, trees.length);
    trees.forEach(([x, z, kind], i) => { const y = height(x, z), h = kind === 'pine' ? 9 + decoR() * 8 : 7 + decoR() * 7; o.rotation.set(0, decoR() * 6.3, 0); o.position.set(x, y + h * .2, z); o.scale.set(1, h * .4, 1); o.updateMatrix(); km.setMatrixAt(i, o.matrix); });
    broad.forEach(([x, z], i) => { const y = height(x, z), s = 2.8 + decoR() * 2.4; o.position.set(x, y + s * 1.15 + 2.2, z); o.rotation.set(decoR(), decoR() * 6.3, decoR()); o.scale.set(s, s * (.85 + decoR() * .3), s * (.9 + decoR() * .2)); o.updateMatrix(); cm.setMatrixAt(i, o.matrix); cm.setColorAt(i, col.setRGB(.2 + decoR() * .08, .3 + decoR() * .08, .12 + decoR() * .04)); });
    pine.forEach(([x, z], i) => { const y = height(x, z), h = 8 + decoR() * 8; o.position.set(x, y + h * .5 + 1.5, z); o.rotation.set(0, decoR() * 6.3, 0); o.scale.set(h * .22, h, h * .22); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); pm.setColorAt(i, col.setRGB(.12, .2 + decoR() * .05, .13)); });
    for (const m of [cm, pm, km]) { m.castShadow = m.receiveShadow = true; world.add(m); }
    bench.decor = {hedgeClumps: hedge.length, trees: trees.length};
  }

  // ---------- the party: MANNEQUIN PROXY (own primitives) and nearby movers (server `nearby` only) ----------
  const party = new THREE.Group();
  {
    const parts = [new THREE.CapsuleGeometry(.2, .5, 4, 10).translate(0, 1.2, 0), new THREE.SphereGeometry(.12, 12, 10).translate(0, 1.67, 0)];
    for (const s of [-1, 1]) { parts.push(new THREE.CapsuleGeometry(.08, .75, 4, 8).rotateZ(s * .35).translate(s * .1 - .05 * s, .5, 0)); parts.push(new THREE.CapsuleGeometry(.055, .55, 4, 8).rotateZ(-s * .25).translate(s * .1 + .08 * s, .3, 0).translate(0, .95, 0)); }
    const body = new THREE.Mesh(mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)), M.clay); body.castShadow = body.receiveShadow = true; body.rotation.y = Math.PI / 2; party.add(body);
  }
  world.add(party);
  const others = new THREE.Group(); world.add(others);
  function placeParty() {
    const j = snap.journey, [x, z] = C.toStage([j.x, j.y], anchor);
    party.position.set(x, height(x, z), z); party.rotation.y = -j.heading * Math.PI / 180;
    others.clear();
    for (const n of [...(snap.nearby?.items ?? []), ...(snap.nearby?.people ?? [])]) { if (!Number.isFinite(n.x)) continue; const [ox, oz] = C.toStage([n.x, n.y], anchor); const m = new THREE.Mesh(new THREE.CapsuleGeometry(.3, 1.1, 4, 8), M.other); m.position.set(ox, height(ox, oz) + .85, oz); others.add(m); }
    return [x, z];
  }
  let partyAt = placeParty();

  // ---------- sky, sun, fill, fog ----------
  const sky = new Sky(); sky.scale.setScalar(S.far * 1.8); world.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 2), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); world.add(sun, sun.target, hemi);
  const bounce = new THREE.DirectionalLight(0xffffff, 0); world.add(bounce, bounce.target); // opposite the sun, no shadows
  const partyKey = new THREE.PointLight(0xfff0e0, 0, 8, 2), partyRim = new THREE.PointLight(0xffffff, 0, 8, 2); world.add(partyKey, partyRim);
  sun.castShadow = true; sun.shadow.mapSize.set(S.shadow, S.shadow); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04; texBytes += S.shadow * S.shadow * 4;
  let sunInfo;
  function applyLight() {
    set = C.lightSet(snap.light.phase, snap.weather.condition); const L = look0(), hour = C.fractionalHour(snap);
    sunInfo = C.sunAt(hour, snap.weather.season ?? 'spring'); const d = new THREE.Vector3(...sunInfo.dir);
    const u = sky.material.uniforms; u.sunPosition.value.copy(d); u.turbidity.value = L.turbidity; u.rayleigh.value = L.rayleigh; u.cloudCoverage && (u.cloudCoverage.value = L.clouds); u.cloudDensity && (u.cloudDensity.value = set === 'overcast' ? .9 : .4);
    const lift = Math.max(0, Math.sin(Math.max(0, sunInfo.elevation) * Math.PI / 180));
    sun.color.setHex(L.sun); sun.intensity = L.sunLux * (set === 'overcast' ? 1 : Math.min(1, .25 + lift * 2.2)); sun.userData.dir = d;
    hemi.color.setHex(L.sky); hemi.groundColor.setHex(L.ground); hemi.intensity = L.fill;
    bounce.color.setHex(L.ground).lerp(new THREE.Color(L.sun), .35); bounce.intensity = L.bounce ?? 0; bounce.userData.dir = new THREE.Vector3(-d.x, 0, -d.z).normalize().setY(.35).normalize();
    partyKey.intensity = L.partyKey ?? 0; partyRim.color.setHex(L.sun); partyRim.intensity = L.partyRim ?? 0; if (passageLight) passageLight.intensity = L.passage ?? 0;
    world.fog = new THREE.FogExp2(L.fog, L.fogDensity); renderer.toneMappingExposure = L.exposure;
    if (grade) Object.assign(grade.material.uniforms, {exposure: {value: L.exposure}, warm: {value: L.warm}, cool: {value: L.cool}, sat: {value: L.sat}});
  }
  function focusShadow(p) { const d = sun.userData.dir; sun.target.position.set(p[0], height(p[0], p[1]), p[1]); sun.position.copy(sun.target.position).addScaledVector(d, 600); const c = sun.shadow.camera, h = S.shadowBox / 2; Object.assign(c, {left: -h, right: h, top: h, bottom: -h, near: 10, far: 1400}); c.updateProjectionMatrix(); bounce.target.position.copy(sun.target.position); bounce.position.copy(sun.target.position).addScaledVector(bounce.userData.dir, 300); }

  // ---------- High tier: own grade pass (exposure, ACES as three's, split-tone, saturation, vignette, sRGB) ----------
  let rt = null, grade = null; const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  if (S.grade) {
    rt = new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: S.msaa});
    grade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({depthTest: false, depthWrite: false,
      uniforms: {tDiffuse: {value: rt.texture}, exposure: {value: 1}, warm: {value: 0}, cool: {value: 0}, sat: {value: 1}},
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure, warm, cool, sat; varying vec2 vUv;
        vec3 fit(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
        vec3 aces(vec3 c){ const mat3 I = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
          const mat3 O = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
          c *= exposure / 0.6; return clamp(O * fit(I * c), 0., 1.); }
        vec3 oetf(vec3 c){ return mix(pow(c, vec3(1./2.4))*1.055-0.055, c*12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
        void main(){ vec3 c = aces(texture2D(tDiffuse, vUv).rgb); float l = dot(c, vec3(.2126,.7152,.0722));
          c *= vec3(1.) + vec3(warm, warm*.45, -warm*.5) * smoothstep(.35, 1., l) + vec3(-cool*.5, -cool*.15, cool) * (1. - smoothstep(0., .4, l)); // multiplicative: black stays black
          c = mix(vec3(l), c, sat); vec2 d = vUv - .5; c *= 1. - .22 * pow(length(d) * 1.3, 2.4);
          gl_FragColor = vec4(oetf(clamp(c, 0., 1.)), 1.); }`}));
    postScene.add(grade);
  }
  applyLight();

  // ---------- size, stations, loop ----------
  let rtBytes = 0;
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (rt) { const pr = renderer.getPixelRatio(); rt.setSize(Math.round(w * pr), Math.round(h * pr)); rtBytes = w * pr * h * pr * 8 * Math.max(1, S.msaa); } }
  addEventListener('resize', resize); resize();
  let station = null, fly = null;
  const st = () => C.stations({road, castle, town, party: partyAt, castleRadius: R});
  function setCamera(pos, h, look, lookH, fov) { camera.position.set(pos[0], height(pos[0], pos[1]) + h, pos[1]); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(look[0], height(look[0], look[1]) + lookH, look[1]); }
  bench.setStation = async id => { const s = st()[id]; if (!s) throw Error('unknown station ' + id); station = id; fly = null; viewN = 0; setCamera(s.pos, s.h, s.look, s.lookH, s.fov); focusShadow(id === 'S2' ? C.pointAlong(road, roadLen * .3).p : id === 'S1' ? C.pointAlong(road, R + 25).p : partyAt); stamp(); await frames(4); return {id, name: s.name, pos: s.pos}; };
  bench.overlay = () => $('stats').textContent;
  const frames = n => new Promise(r => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  // Startup (round 3 hitch fix): everything expensive happens behind the veil, so no visible frame carries it.
  // frames = the first 180 VISIBLE frame times (round 2's first visible frame was 0.84-1.28 s on High).
  const startup = bench.startup = {method: 'veil; one texture upload per frame; compileAsync; hidden warm renders', textures: texList.length, textureUploadMs: null, compileAsyncMs: null, parallelCompile: !!gl.getExtension('KHR_parallel_shader_compile'), warmFrames: [], toVeilLiftMs: null, frames: []};
  const HEADLESS = q.get('uncapped') === '1';
  let last = 0, viewN = 0, recording = null, infoSum = {calls: 0, triangles: 0, n: 0};
  // The stamp never shows an instantaneous fps: only the measured fly-through, plus what the current view draws.
  function statsLine() {
    const m = bench.lastMeasure, view = `view: ${renderer.info.render.calls} calls \u00b7 ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris \u00b7 ~${memMB().toFixed(0)} MB tex`;
    if (!m) return `frame time: not measured yet (only the measured fly-through is shown here) \u00b7 ${view} \u00b7 ${gpu}`;
    return `fly-through ${TIER.name}, measured over ${m.frames} frames: median ${m.medianMs.toFixed(1)} ms \u00b7 p95 ${m.p95Ms.toFixed(1)} ms \u00b7 ${m.overBudgetPct.toFixed(0)}% over ${m.budgetMs.toFixed(1)} ms \u00b7 ${m.pass ? 'PASS' : 'FAIL'} (engineering only)${HEADLESS ? ' \u00b7 headless, vsync off: headroom, not a device frame rate' : ''} \u00b7 ${view} \u00b7 ${gpu}`;
  }
  function render() {
    renderer.info.reset();
    if (rt) { renderer.setRenderTarget(rt); renderer.render(world, camera); renderer.setRenderTarget(null); renderer.render(postScene, postCam); } else renderer.render(world, camera);
  }
  const _v = new THREE.Vector3();
  function placePartyLights() { _v.subVectors(camera.position, party.position).setY(0); if (_v.lengthSq() < 1e-6) _v.set(1, 0, 0); _v.normalize(); partyKey.position.copy(party.position).addScaledVector(_v, 2.5).setY(party.position.y + 1.6); partyRim.position.copy(party.position).addScaledVector(_v, -2).setY(party.position.y + 2.2); }
  function frame(t) {
    placePartyLights();
    if (fly) { const k = Math.min(1, (t - fly.t0) / fly.ms), s = R + 8 + (roadLen - R - 40) * k, a = C.pointAlong(road, s), b = C.pointAlong(road, s + 14); setCamera([a.p[0] - a.dir[1] * 2, a.p[1] + a.dir[0] * 2], 5, b.p, 1.5, 60); if ((t | 0) % 4 === 0) focusShadow(b.p); if (k >= 1) fly.done(); }
    render();
    if (last) { const dt = t - last; if (startup.frames.length < 180) startup.frames.push(Math.round(dt * 10) / 10); if (recording) { recording.push(dt); infoSum.calls += renderer.info.render.calls; infoSum.triangles += renderer.info.render.triangles; infoSum.n++; } }
    last = t;
    if (++viewN % 30 === 2) $('stats').textContent = statsLine();
    requestAnimationFrame(frame);
  }
  const memMB = () => (texBytes + rtBytes) / 1048576;
  // Engineering measurement: a fixed fly-through along the corridor (castle -> town), frame times from rAF.
  bench.measure = (ms = 10000) => new Promise(done => { recording = []; infoSum = {calls: 0, triangles: 0, n: 0}; fly = {t0: performance.now(), ms, done: () => { fly = null; const s = C.frameStats(recording, TIER.fps); recording = null; done(bench.lastMeasure = {...s, avgCalls: Math.round(infoSum.calls / (infoSum.n || 1)), avgTriangles: Math.round(infoSum.triangles / (infoSum.n || 1)), textureMBEstimate: Math.round(memMB() * 10) / 10, budget: TIER.budget, gpu, dpr: renderer.getPixelRatio(), size: [innerWidth, innerHeight], headless: HEADLESS}); if (station) bench.setStation(station); }}; });
  function stamp() {
    const j = snap.journey, hour = C.fractionalHour(snap);
    $('what').textContent = `Lane #26 cinematic benchmark \u00b7 ${corridor.label} \u00b7 tier ${TIER.name} (WebGL2) \u00b7 ${station ? station + ' ' + C.STATION_NAMES[station] : 'free'}`;
    $('truth').textContent = `server: day ${snap.day} \u00b7 ${hour.toFixed(2)} h ${snap.light.phase} \u00b7 ${snap.weather.condition}/${snap.weather.season} \u00b7 light set ${set} \u00b7 sun ${sunInfo.elevation.toFixed(1)}\u00b0 \u00b7 progress ${(j.progress * 100).toFixed(1)}% \u2192 ${j.destinationName ?? '?'} \u00b7 ${j.roadClass ?? 'road'}${onCorridor ? '' : ' \u00b7 PARTY NOT ON CORRIDOR'} \u00b7 stage ${C.STAGE} m/unit (server presentation ${snap.presentation?.stageMetresPerUnit ?? '\u2014'}, ${snap.presentation?.gait ?? '\u2014'}) \u00b7 proxies: castle/town massing, mannequin \u00b7 ${FREEZE ? 'frozen snapshot' : 'live'} \u00b7 build ${BUILD}`;
  }
  Object.assign(bench, {info: () => ({tier: TIER.name, corridor: corridor.id, onCorridor, roadLen: Math.round(roadLen), set, hour: C.fractionalHour(snap), phase: snap.light.phase, condition: snap.weather.condition, season: snap.weather.season, sun: sunInfo, progress: snap.journey.progress, day: snap.day, destination: snap.journey.destinationName, gpu, decor: bench.decor, stations: st()}), frames});
  if (!FREEZE) setInterval(async () => { try { const next = await api('/travel/scene'); if (!next.travelling) return note('Journey ended.'); snap = next; partyAt = placeParty(); applyLight(); stamp(); } catch {} }, 15000);
  // ---------- warm-up behind the veil ----------
  focusShadow(partyAt); { const s0 = st()[q.get('station') ?? 'S3'] ?? st().S3; setCamera(s0.pos, s0.h, s0.look, s0.lookH, s0.fov); }
  { let t0 = performance.now(); for (const t of texList) { renderer.initTexture(t); await frames(1); } startup.textureUploadMs = Math.round(performance.now() - t0);
    t0 = performance.now(); await renderer.compileAsync(world, camera); if (rt) { renderer.initRenderTarget(rt); await renderer.compileAsync(postScene, postCam); } startup.compileAsyncMs = Math.round(performance.now() - t0);
    for (let i = 0; i < 3; i++) { const a = performance.now(); render(); await frames(1); startup.warmFrames.push(Math.round(performance.now() - a)); } // shadow map, MSAA target, first draws: hidden
    startup.toVeilLiftMs = Math.round(performance.now()); $('veil').hidden = true; }
  stamp(); requestAnimationFrame(frame);
  await bench.setStation(q.get('station') ?? 'S3');
  // Phone QA without developer tools: ?measure=1 runs the fixed fly-through once and keeps the result on screen.
  if (q.get('measure') === '1') { await frames(60); await bench.measure(10000); $('stats').textContent = statsLine(); }
  return bench.info();
}
