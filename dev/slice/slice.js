// Immersive-travel vertical slice (lane #27), DEV ONLY and PROVISIONAL. The Castle Delmont gate -> Juniperwatercross
// road as one playable view of the player's OWN journey, built on lane #26's benchmark environment and lane #25's
// travel-scene contract.
//
// Server truth: the route, the party's position and progress (followed on the real road, eased only, never ahead),
// the pace (spatial compression from presentation.stageMetresPerUnit), mounted or on foot (journey.mode), the hour,
// phase and weather, and the people in `nearby` plus the caller's own road encounter (/exploration).
// Presentation: the stage, seeded decor, the light look, the cameras, and placed ACQUIRED geometry (Kenney Castle
// Kit, Quaternius village, knight and horse, CC0) from the dev-only /dev/slice/model route (PROVISIONAL, unapproved).
// The page sends nothing except what the player chooses (approach / ignore through /road-encounter). Closing it
// changes nothing: the journey runs on the server either way (Right of Absence).
//
// Query: ?tier=high|standard|mobile  &view=2d (layered fallback)  &camera=third|first  &station=S1..S6 (captures)
//        &freeze=1 (one snapshot)  &build=<commit>  &uncapped=1 (headless headroom)
import {loadThree} from '/dev/three-loader.js';
import * as C from '/dev/slice/slice-core.js';
import {startFallback} from '/dev/slice/fallback.js';

const q = new URLSearchParams(location.search), $ = id => document.getElementById(id);
const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches;
// Round 2: device-class hints pick the tier (a phone is Mobile, never High); ?tier= still wins.
const TIER_PICK = C.chooseTier({query: location.search, coarse, ua: navigator.userAgent, mobileHint: navigator.userAgentData?.mobile ?? null, memory: navigator.deviceMemory ?? null, cores: navigator.hardwareConcurrency ?? null});
const TIER_NAME = TIER_PICK.name;
const CORRIDOR = q.get('corridor') ?? C.DEFAULT_CORRIDOR, FREEZE = q.get('freeze') === '1', BUILD = q.get('build') ?? 'local', HEADLESS = q.get('uncapped') === '1';
if (location.hash.startsWith('#t=')) { localStorage.setItem('token', decodeURIComponent(location.hash.slice(3))); history.replaceState(null, '', location.pathname + location.search); }
const token = localStorage.getItem('token');
// Round 4 (#27d): Mobile (or a narrow window) gets the one-line stamp (slice.css body.compact).
const compact = () => document.body.classList.toggle('compact', TIER_NAME === 'mobile' || innerWidth <= 640); compact(); addEventListener('resize', compact);
const note = t => { $('note').hidden = false; $('note').textContent = t; };
const api = async (path, body) => { const r = await fetch(path, {method: body ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'}); const d = await r.json().catch(() => null); if (!r.ok) throw Error(d?.error ?? path.split('?')[0] + ' ' + r.status); return d; };
let T0 = 0;
const slice = globalThis.__slice = {version: C.SLICE_VERSION, provisional: C.PROVISIONAL, ready: null, error: null, log: []};

// ---------- shared state: the server snapshot, people, and the player's choices ----------
const S = {snap: null, receivedAt: 0, exploration: null, people: [], dismissed: new Set(), dialogue: null, ended: false, camera: q.get('camera') === 'first' ? 'first' : 'third', models: new Map()};
async function refresh() {
  const [scene, ex] = await Promise.all([api('/travel/scene'), api('/exploration').catch(() => null)]);
  S.receivedAt = Date.now(); S.exploration = ex;
  // Round 4 (#27d): on arrival the scene no longer reports anyone on the road, so the last travelling snapshot's
  // `nearby` is dropped (round 3 kept it: the panel still offered "Traveller: Sir Thomas Humphreys" in town), and a
  // dialogue from the road is cleared. Only the caller's own pending encounter (/exploration) can remain.
  const was = S.ended;
  if (!scene.travelling) { if (S.snap && !S.ended) S.snap = {...S.snap, presentation: {...S.snap.presentation, moving: false}, journey: {...S.snap.journey, motion: undefined, progress: 1}}; S.ended = !!S.snap;
    if (S.snap) S.snap = {...S.snap, nearby: null};
    if (S.ended && !was) { S.arrivedAt = Date.now(); if (S.dialogue && Date.now() - (S.dialogue.at ?? 0) > 2000) S.dialogue = null; }
    // Round 3 (#27c): after arrival the scene carries no weather, and round 2 kept the last travelling day's sky (a
    // storm over a dry day's dialogue). The player's own /state gives today's day and the weather of the region they
    // are in now: the same region and day the road-encounter dialogue reads.
    if (S.snap) { const st = await api('/state').catch(() => null), wx = st?.region?.weather ?? st?.weather; if (wx?.condition) S.snap = {...S.snap, day: st.day ?? S.snap.day, weather: {...S.snap.weather, condition: wx.condition, season: wx.season ?? S.snap.weather.season}, journey: {...S.snap.journey, region: st.region?.id ?? S.snap.journey.region}, weatherSource: 'state'}; } }
  else { S.snap = {...scene, weatherSource: 'scene'}; S.ended = false; S.residents = []; }
  // Round 5 (#27d): arrived in the town, the square shows who the game's own settlement view lists as present there
  // (C.squarePeople: present NPC adults only, nobody invented). The page asks only after arrival at the town end.
  if (S.ended && S.townPlace) { const view = await api('/settlement?place=' + encodeURIComponent(S.townPlace)).catch(() => null); S.residents = C.squarePeople(view, S.squareMax ?? 6); S.residentsAccess = view?.access ?? null; }
  S.people = [...C.visiblePeople(S.snap, ex), ...(S.ended ? S.residents ?? [] : [])].filter(p => !S.dismissed.has(p.key));
  if (S.dialogue && !S.dialogue.pending && C.dialogueStale(S.dialogue, S.people, Date.now())) S.dialogue = null;
  slice.onRefresh?.();
}
async function choose(person, choice) {
  // Round 4 (#27d): one choice at a time (a second tap while the request is out does nothing), a "…" card while the game
  // answers, and the card remembers who spoke and when (C.dialogueStale clears it later). The routes are unchanged.
  if (S.busy) return S.dialogue; S.busy = person.key;
  const a = C.actionFor(person, choice), base = {who: person.label, key: person.key, kind: person.kind, choice};
  try {
    if (!a.route) { S.dialogue = {...base, lines: [a.note], at: Date.now()}; if (choice === 'ignore') S.dismissed.add(person.key); }
    else {
      S.dialogue = {...base, lines: ['\u2026'], at: Date.now(), pending: true}; renderPanel();
      try { const out = await api(a.route, a.body), res = out?.result ?? out; S.dialogue = {...base, lines: res?.dialogue?.length ? res.dialogue : [choice === 'ignore' ? 'You go on your way.' : 'They have nothing to say.'], at: Date.now()}; }
      catch (e) { S.dialogue = {...base, lines: ['The game refused: ' + e.message], at: Date.now()}; }
      if (person.kind !== 'resident') S.dismissed.add(person.key); await refresh().catch(() => {}); // round 5: a resident stays in the square
    }
  } finally { S.busy = null; }
  S.people = S.people.filter(p => !S.dismissed.has(p.key)); S.focus = null; renderPanel(); slice.onRefresh?.(); slice.onDialogue?.(S.dialogue);
  slice.log.push({choice, key: person.key, route: a.route});
  return S.dialogue;
}
slice.choose = (key, choice) => { const p = S.people.find(x => x.key === key); if (!p) throw Error('not visible: ' + key); return choose(p, choice); };
slice.people = () => S.people.map(p => ({key: p.key, kind: p.kind, label: p.label}));
// Round 5 (#27d): the comparison view for same-camera desktop/phone captures: only the PROVISIONAL label stays.
slice.clean = (on = true) => { document.body.classList.toggle('clean', !!on); return document.body.classList.contains('clean'); };
slice.refresh = async () => { await refresh(); renderPanel(); return {day: S.snap?.day ?? null, region: S.snap?.journey?.region ?? null, condition: S.snap?.weather?.condition ?? null, source: S.snap?.weatherSource ?? null}; };

// The people panel: everyone the server lets this player see, each with Approach / Ignore.
// Round 4 (#27d): the heading says when the journey has ended; the person tapped in the 3D view (S.focus) or the one who
// stopped you is marked; buttons are disabled while a choice is out; the dialogue card can be closed (x or Escape).
function renderPanel() {
  const box = $('people'); box.replaceChildren();
  const h = document.createElement('b'); h.textContent = C.panelHeading({people: S.people, ended: S.ended, destination: S.snap?.journey?.destinationName}); box.append(h);
  S.people.forEach((p, i) => {
    const row = document.createElement('div'); row.className = 'person' + (p.kind === 'encounter' ? ' stopped' : '') + (S.focus === p.key ? ' focus' : ''); row.dataset.key = p.key;
    const t = document.createElement('span'); t.textContent = p.label + (p.kind === 'encounter' ? ' \u2014 has stopped you' : ''); row.append(t);
    for (const c of ['approach', 'ignore']) { const b = document.createElement('button'); b.type = 'button'; b.textContent = c === 'approach' ? 'Approach' + (i === 0 && !coarse ? ' (E)' : '') : 'Ignore'; b.disabled = !!S.busy; b.onclick = () => choose(p, c); row.append(b); }
    box.append(row);
  });
  if (S.dialogue) { const d = document.createElement('div'); d.className = 'dialogue' + (S.dialogue.pending ? ' pending' : ''); const w = document.createElement('i'); w.textContent = S.dialogue.who; d.append(w);
    if (!S.dialogue.pending) { const x = document.createElement('button'); x.type = 'button'; x.className = 'close'; x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Close'); x.onclick = closeDialogue; d.append(x); }
    for (const l of S.dialogue.lines) { const p = document.createElement('p'); p.textContent = l; d.append(p); } box.append(d); }
}
function closeDialogue() { S.dialogue = null; renderPanel(); slice.onDialogue?.(null); }
slice.closeDialogue = closeDialogue;
function toggleCamera() { S.camera = C.nextCameraMode(S.camera); $('cam').textContent = S.camera === 'first' ? 'Third person (V)' : 'First person (V)'; slice.onCamera?.(); }
slice.toggleCamera = () => { toggleCamera(); return S.camera; };

slice.ready = main().catch(e => { slice.error = String(e?.message ?? e); note('Slice failed: ' + slice.error); throw e; });

async function main() {
  if (!token) throw Error('sign in on the main page first; this dev page reuses that session');
  // round 2: three.js loads in parallel with the scene data (it was fetched only after them); timings are reported
  T0 = performance.now(); const threeP = q.get('view') === '2d' ? null : loadThree({addons: ['sky', 'gltf']}); slice.timings = {};
  const [corridor, models] = await Promise.all([api('/dev/benchmark/corridor?id=' + encodeURIComponent(CORRIDOR)), api('/dev/slice/models').catch(e => ({models: [], refused: [String(e.message)]}))]);
  S.models = new Map(models.models.map(m => [m.id, m])); slice.models = {count: models.models.length, refused: models.refused ?? [], assetRoot: models.assetRoot};
  await refresh(); slice.timings.sceneData = Math.round(performance.now() - T0);
  if (!S.snap) throw Error('not travelling: start a journey on the corridor, then reload (the view shows only your own journey)');
  const credits = [...new Set(models.models.filter(m => m.credit).map(m => m.credit))];
  $('credits').textContent = (credits.length ? 'Credits: ' + credits.join(' \u00b7 ') + ' \u00b7 ' : '') + 'CC0: Kenney Castle Kit; Quaternius village; System G6 crowd; Poly Haven ground' + ([...S.models.keys()].some(k => /knight/.test(k)) ? ', knight' : '') + ([...S.models.keys()].some(k => /horse/.test(k)) ? ', horse' : '');
  renderPanel();
  if (!FREEZE) setInterval(() => refresh().then(renderPanel).catch(() => {}), 15000);
  addEventListener('keydown', e => { if (e.key === 'v' || e.key === 'V') toggleCamera(); if ((e.key === 'e' || e.key === 'E') && S.people[0]) choose(S.people.find(p => p.key === S.focus) ?? S.people[0], 'approach'); if (e.key === 'Escape' && S.dialogue && !S.dialogue.pending) closeDialogue(); });
  $('cam').onclick = toggleCamera;
  const loaded = threeP ? await threeP : {tier: 'diorama', reason: 'requested'}; slice.timings.three = Math.round(performance.now() - T0);
  const v = C.viewFor(loaded, location.search); slice.view = v.view;
  if (v.view === '2d') {
    $('veil').hidden = true; $('cam').hidden = true;
    const fb = startFallback($('view'), {S, C, corridor, reason: v.reason, stamp: (a, b) => { $('what').textContent = a; $('truth').textContent = b; }, build: BUILD});
    slice.onRefresh = fb.onRefresh; slice.info = fb.info; return slice.info();
  }
  return build3d(loaded, corridor);
}

async function build3d(loaded, corridor) {
  const THREE = loaded.THREE, {Sky} = loaded.addons.sky, {GLTFLoader} = loaded.addons.gltf;
  const [{mergeGeometries}, SkeletonUtils] = await Promise.all([import('/vendor/three/addons/utils/BufferGeometryUtils.js'), import('/vendor/three/addons/utils/SkeletonUtils.js')]);
  // Round 2: static kit pieces (castle, town) are merged per material and attribute layout into one mesh each,
  // so draw calls stop scaling with the number of placed pieces (Mobile was 258 calls against a 120 budget).
  function mergeStatic(group) {
    group.updateMatrixWorld(true); const inv = group.matrixWorld.clone().invert(), buckets = new Map(), olds = [];
    group.traverse(m => { if (!m.isMesh || m.isSkinnedMesh || Array.isArray(m.material)) return;
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld.clone().premultiply(inv)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (m.matrixWorld.determinant() < 0 && g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; } }
      const mt = m.material, look = mt.map || mt.onBeforeCompile?.length ? mt.uuid : [mt.type, mt.color?.getHexString(), mt.emissive?.getHexString(), mt.roughness, mt.metalness, mt.side, mt.transparent, mt.opacity, mt.vertexColors].join(); // equal-looking flat materials share a bucket
      const key = look + '|' + Object.keys(g.attributes).sort().join(',') + '|' + !!g.index; (buckets.get(key) ?? buckets.set(key, {mat: m.material, list: []}).get(key)).list.push(g); olds.push(m); });
    if (!olds.length) return {before: 0, after: 0};
    const merged = []; for (const {mat, list} of buckets.values()) { const g = mergeGeometries(list, false); if (!g) return {before: olds.length, after: olds.length, failed: true}; merged.push(new THREE.Mesh(g, mat)); }
    for (const m of olds) m.parent.remove(m); for (const c of [...group.children]) group.remove(c);
    for (const m of merged) { m.castShadow = m.receiveShadow = true; group.add(m); }
    return {before: olds.length, after: merged.length};
  }
  const tier = C.sliceTierOf(TIER_NAME) ?? C.sliceTierOf('standard'), T = tier.settings;
  const snap0 = S.snap, STAGE = C.stageScale(snap0);
  // ---------- frame: stage metres around the corridor midpoint, at the server's presentation scale ----------
  const anchor = [(corridor.castle.x + corridor.town.x) / 2, (corridor.castle.y + corridor.town.y) / 2], st = p => C.toStage(p, anchor, STAGE);
  const castle = st([corridor.castle.x, corridor.castle.y]), town = st([corridor.town.x, corridor.town.y]);
  const roadAll = snap0.journey.road.map(st), road0 = C.corridorRoad(roadAll, castle, town), L0 = C.polyLength(road0);
  const onCorridor = C.nearestOnPoly(road0, st([snap0.journey.x, snap0.journey.y])).d < 30, route = onCorridor ? road0 : roadAll, routeLen = C.polyLength(route);
  const R = 4.5 * C.TILE + 1, size = Math.min(4200, Math.max(1600, L0 + 900)), seg = Math.min(480, Math.round(T.terrainSegments * size / 1600)), CELL = size / seg;
  const g = snap0.ground;
  const canon = (x, y) => { const u = Math.max(0, Math.min(g.cols - 1.001, (x - g.origin[0]) / g.step)), v = Math.max(0, Math.min(g.rows - 1.001, (y - g.origin[1]) / g.step)), i = Math.floor(u), k = Math.floor(v), fu = u - i, fv = v - k, e = (a, b) => g.elevation[b * g.cols + a]; return (e(i, k) * (1 - fu) + e(i + 1, k) * fu) * (1 - fv) + (e(i, k + 1) * (1 - fu) + e(i + 1, k + 1) * fu) * fv; };
  const base = canon(anchor[0], anchor[1]), smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const micro = (x, z) => .45 * Math.sin(x * .021 + Math.cos(z * .017) * 2.1) + .25 * Math.sin(z * .043 - x * .011) + .1 * Math.sin(x * .13 + z * .11);
  const dRoad0 = C.roadDistance(road0), dRoadAll = C.roadDistance(roadAll); // round 2: bucketed, exact within 48 m
  const castleFlat = (canon(corridor.castle.x, corridor.castle.y) - base) * C.RELIEF;
  function height(x, z) {
    const h = (canon(anchor[0] + x / STAGE, anchor[1] + z / STAGE) - base) * C.RELIEF, k = smooth(R + 4, R + 40, Math.hypot(x - castle[0], z - castle[1]));
    return h * k + castleFlat * (1 - k) + micro(x, z) * C.roadReliefFade(dRoad0(x, z), CELL) * k;
  }
  // ---------- renderer ----------
  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: !T.grade && T.msaa > 0, powerPreference: 'high-performance', preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, T.dpr)); renderer.shadowMap.enabled = false; // enabled after the first frame (round 2) renderer.shadowMap.type = T.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.toneMapping = T.grade ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .1, T.far * 2.5);
  const texList = [];
  function canvasTex(n, draw, {srgb = true} = {}) { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d'), n, C.rng('tex:' + draw.name + n)); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; texList.push(t); return t; }
  function roadTex(x, n, r) { x.fillStyle = '#7c6a50'; x.fillRect(0, 0, n, n); for (let i = 0; i < n * 6; i++) { const v = 90 + r() * 60 | 0; x.fillStyle = `rgba(${v},${v - 12},${v - 30},.5)`; x.fillRect(r() * n, r() * n, 2 + r() * 4, 2 + r() * 4); } for (const u of [.3, .7]) { const gr = x.createLinearGradient((u - .09) * n, 0, (u + .09) * n, 0); gr.addColorStop(0, 'rgba(40,30,20,0)'); gr.addColorStop(.5, 'rgba(40,30,20,.45)'); gr.addColorStop(1, 'rgba(40,30,20,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); } for (const e of [0, 1]) { const gr = x.createLinearGradient(e * n, 0, (e ? .88 : .12) * n, 0); gr.addColorStop(0, 'rgba(70,95,45,.9)'); gr.addColorStop(1, 'rgba(70,95,45,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); } }
  function grassDetail(x, n, r) { x.fillStyle = '#b4b4b4'; x.fillRect(0, 0, n, n); for (let i = 0; i < n * 10; i++) { const v = 130 + r() * 125 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(r() * n, r() * n, 1 + r() * 2, 2 + r() * 5); } }
  const M = {
    road: new THREE.MeshStandardMaterial({map: canvasTex(T.texture, roadTex), roughness: .97, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
    ground: new THREE.MeshStandardMaterial({vertexColors: true, map: canvasTex(T.texture, grassDetail, {srgb: false}), roughness: .96}),
    leaf: new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .9, flatShading: true}), bark: new THREE.MeshStandardMaterial({color: 0x4b3b2c, roughness: 1}),
    stone: new THREE.MeshStandardMaterial({color: 0x8d8a84, roughness: .9}),
  };
  const shadows = o => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
  // ---------- terrain and road (as #26, at this stage scale) ----------
  let roadMesh = null; let roadKeep = [], squareFrame = null; // round 5: the ribbon's centre line (town cobble overlay); the square's axes
  {
    const tg = new THREE.PlaneGeometry(size, size, seg, seg); tg.rotateX(-Math.PI / 2);
    const tp = tg.attributes.position, cols = new Float32Array(tp.count * 3), uvT = new Float32Array(tp.count * 2), roadDir = C.pointAlong(road0, L0 / 2).dir, fr = C.rng('fields:' + corridor.id);
    const strips = Array.from({length: 120}, () => [[.30, .42, .17], [.36, .45, .2], [.42, .44, .22], [.33, .38, .19], [.45, .43, .27]][fr() * 5 | 0]);
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), z = tp.getZ(i); tp.setY(i, height(x, z));
      const along = x * roadDir[0] + z * roadDir[1], across = -x * roadDir[1] + z * roadDir[0], si = (Math.floor((along + 5000) / 38) + 7 * Math.floor((across + 5000) / 160)) % strips.length, strip = strips[(si + strips.length) % strips.length];
      const dR = dRoad0(x, z), verge = 1 - smooth(3, 9, dR), inCastle = 1 - smooth(R - 6, R + 2, Math.hypot(x - castle[0], z - castle[1])), n = .9 + .1 * Math.sin(x * .07) * Math.cos(z * .05), earth = C.townEarth(Math.hypot(x - town[0], z - town[1]));
      for (let k = 0; k < 3; k++) cols[3 * i + k] = (((strip[k] * (1 - verge * .5) + [.36, .3, .2][k] * verge * .5) * (1 - earth) + [.37, .31, .22][k] * earth) * (1 - inCastle) + [.42, .38, .3][k] * inCastle) * n;
      uvT[2 * i] = x / 6; uvT[2 * i + 1] = z / 6;
    }
    tg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uvT, 2)); tg.computeVertexNormals();
    const ground = new THREE.Mesh(tg, M.ground); ground.receiveShadow = true; world.add(ground);
    const skirt = new THREE.RingGeometry(size * .7, T.far * 2, 48, 1); skirt.rotateX(-Math.PI / 2); skirt.translate(0, -1.5, 0); world.add(new THREE.Mesh(skirt, new THREE.MeshStandardMaterial({color: 0x56603c, roughness: 1})));
    const pts = []; for (let k = 1; k < roadAll.length; k++) { const a = roadAll[k - 1], b = roadAll[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let t = 0; t < n; t++) pts.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]); } pts.push(roadAll.at(-1));
    // Round 2: UVs in metres (the materials set their own tiling) and two groups: cobbles near the gate, dirt beyond.
    const gd0 = C.pointAlong(road0, R + 2).dir, gate0 = [castle[0] + gd0[0] * 4.5 * C.TILE, castle[1] + gd0[1] * 4.5 * C.TILE];
    const keep = pts.filter(p => Math.abs(p[0]) < size / 2 && Math.abs(p[1]) < size / 2), v = [], uv = [], idx = [], idxC = []; let run = 0;
    keep.forEach((p, k) => { const nx = keep[Math.min(k + 1, keep.length - 1)], pv = keep[Math.max(k - 1, 0)], dx = nx[0] - pv[0], dz = nx[1] - pv[1], l = Math.hypot(dx, dz) || 1, sx = -dz / l * 2.6, sz = dx / l * 2.6; if (k) run += Math.hypot(p[0] - keep[k - 1][0], p[1] - keep[k - 1][1]);
      for (const s of [-1, 1]) { v.push(p[0] + sx * s, height(p[0] + sx * s, p[1] + sz * s) + .1, p[1] + sz * s); uv.push(s < 0 ? 0 : 5.2, run); }
      if (k) (C.surfaceAt(Math.hypot(p[0] - gate0[0], p[1] - gate0[1])) === 'cobble' ? idxC : idx).push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k); });
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex([...idxC, ...idx]); rg.computeVertexNormals();
    rg.addGroup(0, idxC.length, 0); rg.addGroup(idxC.length, idx.length, 1); M.road.map.repeat.set(1 / 5.2, 1 / 5);
    roadMesh = new THREE.Mesh(rg, [M.road, M.road]); roadMesh.receiveShadow = true; world.add(roadMesh);
    slice.road = {cobbleQuads: idxC.length / 6, dirtQuads: idx.length / 6, surface: 'canvas'};
    roadKeep = keep;
  }
  // ---------- round 2: a cheap first frame (terrain, road, flat light, fog) before models, shadows and MSAA ----------
  {
    const L = C.LOOKS[C.lightSet(snap0.light.phase, snap0.weather.condition)] ?? C.LOOKS.day, tmp = new THREE.HemisphereLight(L.sky, L.ground, 2.4);
    const sp = C.serverPoint(snap0, C.serverNow(snap0, S.receivedAt, Date.now())), a = C.pointAlong(route, C.nearestOnPoly(route, st([sp.x, sp.y])).at);
    const c = C.cameraFor(S.camera, a.p, a.dir, {mounted: snap0.journey.mode === 'mounted'});
    const W0 = C.skyFor(snap0.light.phase, snap0.weather.condition, TIER_NAME);
    world.add(tmp); world.background = new THREE.Color(W0.mode === 'flat' ? W0.horizon : L.fog); world.fog = new THREE.FogExp2(W0.mode === 'flat' ? W0.fog : L.fog, W0.mode === 'flat' ? W0.fogDensity : L.fogDensity);
    renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = c.fov; camera.updateProjectionMatrix();
    camera.position.set(c.pos[0], height(c.pos[0], c.pos[1]) + c.h, c.pos[1]); camera.lookAt(c.look[0], height(c.look[0], c.look[1]) + c.lookH, c.look[1]);
    renderer.render(world, camera); world.remove(tmp); world.background = null;
    slice.firstFrameMs = Math.round(performance.now()); slice.timings.firstFrame = Math.round(performance.now() - T0); $('veil').classList.add('thin');
  }
  // ---------- acquired models (dev route; verified server side; PROVISIONAL) ----------
  const gltf = new GLTFLoader(), cache = new Map(), missing = new Set();
  const model = id => { if (!S.models.has(id)) { missing.add(id); return Promise.resolve(null); } if (!cache.has(id)) cache.set(id, gltf.loadAsync(S.models.get(id).url).catch(e => { missing.add(id); slice.log.push('model ' + id + ': ' + e.message); return null; })); return cache.get(id); };
  const instance = async (id, skinned = false) => { const m = await model(id); if (!m) return null; const o = skinned ? SkeletonUtils.clone(m.scene) : m.scene.clone(true); o.userData.clips = m.animations; return o; };
  // Round 2: a neutral stone grade on the castle kit (not its flags): after the palette texture is sampled, the colour
  // is pulled towards a cool grey of the same lightness (C.stoneGrade, same constants) and roughened. Kit palette kept.
  const gradedMats = new Map();
  // Round 4 (#27d): Poly Haven stone (C.CASTLE_STONE) mapped triplanar over the graded kit where the palette is plaster
  // (C.stoneWeight, same formula). Mobile takes the 512 px carrier. Without the carrier the round 2 grade stays.
  const stoneTex = await (async () => {
    const o = await instance(TIER_NAME === 'mobile' ? C.CASTLE_STONE.mobileSet : C.CASTLE_STONE.set); let src = null; o?.traverse(m => { if (m.isMesh && !src) src = m.material; }); if (!src?.map) return null;
    const arm = src.roughnessMap ?? src.aoMap; for (const t of [src.map, src.normalMap, arm].filter(Boolean)) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; texList.push(t); }
    return src.normalMap && arm ? {map: src.map, normal: src.normalMap, arm} : null; })();
  slice.stone = stoneTex ? (TIER_NAME === 'mobile' ? 'polyhaven castle_wall_slates 512 triplanar' : 'polyhaven castle_wall_slates 1k triplanar') : 'grade only (stone carrier unavailable)';
  const CS = C.CASTLE_STONE, f3 = v => v.toFixed(3), stoneUniforms = stoneTex ? {tStone: {value: stoneTex.map}, tStoneN: {value: stoneTex.normal}, tStoneArm: {value: stoneTex.arm}} : null;
  // The plaster test runs on the sampled palette colour before anything else; the stone keeps its own colour (the
  // round 2 grey grade is applied only to what is not stone).
  const stoneGlsl = !stoneUniforms ? '' : `
        vec3 sn0 = normalize(vSN), sbw = pow(abs(sn0), vec3(4.)); sbw /= sbw.x + sbw.y + sbw.z; vec3 suv = vSW / ${f3(CS.tile)};
        { vec3 p = pow(max(diffuseColor.rgb, vec3(0.)), vec3(1. / 2.2)); float mx = max(p.r, max(p.g, p.b)), sat = mx > 0. ? (mx - min(p.r, min(p.g, p.b))) / mx : 0.;
          wS = smoothstep(.05, .15, p.r - p.b) * (1. - smoothstep(.6, .75, sat)) * smoothstep(.25, .4, mx);
          vec3 sc = texture2D(tStone, suv.zy).rgb * sbw.x + texture2D(tStone, suv.xz).rgb * sbw.y + texture2D(tStone, suv.xy).rgb * sbw.z;
          sc = mix(vec3(dot(sc, vec3(.2126, .7152, .0722))), sc, ${f3(CS.sat)});
          sArm = texture2D(tStoneArm, suv.zy) * sbw.x + texture2D(tStoneArm, suv.xz) * sbw.y + texture2D(tStoneArm, suv.xy) * sbw.z;
          float k = clamp(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)) / ${f3(CS.ref)}, ${f3(CS.shade[0])}, ${f3(CS.shade[1])});
          diffuseColor.rgb = mix(diffuseColor.rgb, sc * vec3(${CS.tint.map(f3).join(', ')}) * k * mix(1., sArm.r, .8), wS); }`;
  function stoneGrade(o) {
    o.traverse(m => { if (!m.isMesh) return; m.material = gradedMats.get(m.material.uuid) ?? (() => {
      const g = m.material.clone(); g.roughness = Math.max(g.roughness ?? 1, .92); g.metalness = 0;
      g.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float wS = 0.; vec4 sArm = vec4(1.);${stoneGlsl}
        { float l = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l * .97, l * .99, l * 1.04), ${C.STONE_GRADE.toFixed(3)} * (1. - wS)); }`);
        if (!stoneUniforms) return;
        Object.assign(sh.uniforms, stoneUniforms);
        sh.vertexShader = 'varying vec3 vSW; varying vec3 vSN;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
          vSW = (modelMatrix * vec4(transformed, 1.)).xyz; vSN = normalize(mat3(modelMatrix) * objectNormal);`);
        sh.fragmentShader = 'uniform sampler2D tStone, tStoneN, tStoneArm; varying vec3 vSW; varying vec3 vSN;\n' + sh.fragmentShader
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n          roughnessFactor = mix(roughnessFactor, clamp(sArm.g, .55, 1.), wS);')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 tx = (texture2D(tStoneN, suv.zy).xyz * 2. - 1.) * ${f3(CS.normal)}, ty = (texture2D(tStoneN, suv.xz).xyz * 2. - 1.) * ${f3(CS.normal)}, tz = (texture2D(tStoneN, suv.xy).xyz * 2. - 1.) * ${f3(CS.normal)};
            vec3 wN = normalize(vec3(tx.xy + sn0.zy, sn0.x).zyx * sbw.x + vec3(ty.xy + sn0.xz, sn0.y).xzy * sbw.y + vec3(tz.xy + sn0.xy, sn0.z) * sbw.z);
            normal = normalize(mix(normal, (viewMatrix * vec4(wN, 0.)).xyz, wS)); }`); };
      g.customProgramCacheKey = () => stoneUniforms ? 'stone-pbr' : 'stone-grade'; gradedMats.set(m.material.uuid, g); return g; })(); });
  }
  // Castle Delmont: Kenney Castle Kit pieces placed by C.castleLayout (nothing modelled). Local +x = out of the gate.
  const gd = C.pointAlong(road0, R + 2).dir, castleGroup = new THREE.Group(); castleGroup.position.set(castle[0], castleFlat - .3, castle[1]); castleGroup.rotation.y = Math.atan2(-gd[1], gd[0]); world.add(castleGroup);
  const layout = C.castleLayout(), byPiece = new Map(await Promise.all([...new Set(layout.map(p => p.piece))].map(async p => [p, await instance('slice:kenney-castle:' + p)])));
  const castleProxy = [...byPiece.values()].some(v => !v);
  if (castleProxy) { const b = new THREE.Mesh(new THREE.BoxGeometry(2 * R, 10, 2 * R), M.stone); b.position.y = 5; castleGroup.add(b); }
  // Round 5 (#27d, Rowan): the kit's palette flags are replaced by House Delmont's stored arms (C.DELMONT_ARMS, argent a
  // fess sable, a crescent), painted by C.bannerPlan on a canvas: the long wall banner keeps the kit piece's size and
  // place (0.63 x 2.17 tiles on its +x face, a swallowtail foot); a tower flag becomes a pole and a cloth of the kit
  // flag's extent. No kit flag mesh is drawn.
  const armsTex = (w, h, tail) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), P = C.bannerPlan(C.DELMONT_ARMS, w, h);
    g.fillStyle = P.field; g.fillRect(0, 0, w, h); if (P.fess) { g.fillStyle = P.fess.colour; g.fillRect(0, P.fess.y, w, P.fess.h); }
    if (P.charge?.kind === 'crescent') { const {cx, cy, r} = P.charge; g.fillStyle = P.charge.colour; g.beginPath(); g.arc(cx, cy, r, .3 * Math.PI, 1.7 * Math.PI, true); g.arc(cx + r * .35, cy, r * .75, 1.7 * Math.PI, .3 * Math.PI, false); g.closePath(); g.fill(); }
    if (tail) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(w * .22, h); g.lineTo(w / 2, h - P.tail); g.lineTo(w * .78, h); g.closePath(); g.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texList.push(t); return new THREE.MeshStandardMaterial({map: t, roughness: .92, metalness: 0, side: THREE.DoubleSide, alphaTest: .5}); };
  const armsBanner = armsTex(128, 440, true), armsFlag = armsTex(160, 120, false), poleMat = new THREE.MeshStandardMaterial({color: 0x4a3b2c, roughness: .8});
  function heraldicFlag(piece) { const g = new THREE.Group();
    if (piece === 'flag-banner-long') { const m = new THREE.Mesh(new THREE.PlaneGeometry(.63, 2.17), armsBanner); m.rotation.y = Math.PI / 2; m.position.set(.042, 1.085, 0); g.add(m); }
    else { const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .035, .87, 8), poleMat); pole.position.y = .435; g.add(pole);
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(.38, .285), armsFlag); cl.position.set(0, .7, -.19); cl.rotation.y = Math.PI / 2; g.add(cl); }
    g.userData.heraldry = 'delmont'; return g; }
  let flagsReplaced = 0;
  if (!castleProxy) for (const p of layout) { const flag = /flag/.test(p.piece), o = flag ? heraldicFlag(p.piece) : byPiece.get(p.piece).clone(true); o.scale.setScalar(C.TILE * p.s); o.position.set(p.x, p.y, p.z); o.rotation.y = p.ry; if (!flag) stoneGrade(o); else flagsReplaced++; castleGroup.add(o); }
  slice.heraldry = {house: C.DELMONT_ARMS.house, division: C.DELMONT_ARMS.division, charge: C.DELMONT_ARMS.charge, colours: C.DELMONT_ARMS.colours, flagsReplaced};
  shadows(castleGroup); slice.merged = {castle: mergeStatic(castleGroup)};
  const gate = [castle[0] + gd[0] * 4.5 * C.TILE, castle[1] + gd[1] * 4.5 * C.TILE];
  const passageLight = new THREE.PointLight(0xffd9b0, 0, 16, 2); passageLight.position.set(gate[0], castleFlat + 3, gate[1]); world.add(passageLight);
  // Juniperwatercross outskirts: Quaternius village buildings set back along the last stretch of road, props at the verge.
  const townGroup = new THREE.Group(); world.add(townGroup); let townCount = 0;
  {
    const r = C.rng('town:' + corridor.town.id), VS = 3.2, spots = [], face = (x, z, p) => Math.atan2(p[0] - x, p[1] - z);
    for (let i = 0; i < T.townRoad; i++) { const s = L0 - 12 - i * 26 - r() * 8; if (s < R + 60) break; const {p, dir} = C.pointAlong(road0, s), side = i % 2 ? 1 : -1, off = 17 + r() * 10, x = p[0] - dir[1] * off * side, z = p[1] + dir[0] * off * side; spots.push({x, z, face: face(x, z, p), piece: C.TOWN_PIECES[i % C.TOWN_PIECES.length]}); }
    for (let i = 0; i < 10; i++) { const a = r() * Math.PI * 2, d = C.TOWN_SQUARE.radius + 10 + r() * 34, // round 5: framing the compact square (was 24-94 m)
       x = town[0] + Math.cos(a) * d, z = town[1] + Math.sin(a) * d; spots.push({x, z, face: face(x, z, town), piece: C.TOWN_PIECES[(i + 3) % C.TOWN_PIECES.length]}); }
    for (let i = 0; i < T.townProps; i++) { const s = L0 - 8 - r() * 160; const {p, dir} = C.pointAlong(road0, s), side = r() < .5 ? 1 : -1, off = 5 + r() * 3; spots.push({x: p[0] - dir[1] * off * side, z: p[1] + dir[0] * off * side, face: r() * 6.3, piece: C.TOWN_PROPS[i % C.TOWN_PROPS.length], prop: true}); }
    const placed = [];
    for (const s of spots) {
      if (!s.prop && (placed.some(p => Math.hypot(p[0] - s.x, p[1] - s.z) < 18) || dRoadAll(s.x, s.z) < 11)) continue;
      const o = await instance('slice:quaternius-village:' + s.piece); if (!o) continue;
      o.scale.setScalar(VS); o.position.set(s.x, height(s.x, s.z) - .15, s.z); o.rotation.y = s.face; townGroup.add(o); if (!s.prop) placed.push([s.x, s.z]); townCount++;
    }
    shadows(townGroup); slice.merged.town = mergeStatic(townGroup);
  }
  // ---------- round 2: Poly Haven CC0 PBR ground on the road (cobbles at the gate approach, dirt beyond) ----------
  if (T.groundPbr) {
    const surface = async (k) => {
      const o = await instance(C.GROUND_MATERIALS[k].set); let src = null; o?.traverse(m => { if (m.isMesh && !src) src = m.material; }); if (!src?.map) return null;
      const rep = 1 / C.GROUND_MATERIALS[k].tile, maps = [src.map, src.normalMap, src.aoMap, src.roughnessMap].filter(Boolean);
      for (const t of maps) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; texList.push(t); }
      return new THREE.MeshStandardMaterial({map: src.map, normalMap: src.normalMap, normalScale: new THREE.Vector2(.9, .9), aoMap: src.aoMap, roughnessMap: src.roughnessMap, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
    };
    const [cob, dirt] = await Promise.all([surface('cobble'), surface('dirt')]);
    if (cob || dirt) { roadMesh.material = [cob ?? M.road, dirt ?? M.road]; slice.road.surface = (cob ? 'polyhaven cobble' : 'canvas') + ' + ' + (dirt ? 'polyhaven dirt' : 'canvas'); }
  }
  // ---------- round 4 (#27d): the road runs into a cobbled town square whose edge fades into trodden earth ----------
  // Round 5: compact (sized from its anchors, C.TOWN_SQUARE) and seamless: the road ribbon stays dirt and a cobble
  // overlay on its last C.TOWN_SQUARE.cobbleReach metres fades in toward the square (C.townCobble), the same alpha fade
  // as the square's edge, so dirt, cobbles and the square are one contiguous ground with no material edge.
  {
    const TS = C.TOWN_SQUARE, cobMat = [roadMesh.material].flat()[0], geo = new THREE.CircleGeometry(TS.radius, 48, 0, Math.PI * 2); geo.rotateX(-Math.PI / 2);
    const pa = geo.attributes.position, fade = new Float32Array(pa.count), uvP = new Float32Array(pa.count * 2), jr = C.rng('square:' + corridor.town.id);
    for (let i = 0; i < pa.count; i++) { let x = pa.getX(i), z = pa.getZ(i); const d = Math.hypot(x, z); if (d > TS.radius - .01) { const k = .86 + jr() * .14; x *= k; z *= k; } // a ragged edge
      const wx = town[0] + x, wz = town[1] + z; pa.setXYZ(i, wx, height(wx, wz) + .06, wz); fade[i] = C.townSquareFade(Math.hypot(x, z)); uvP[2 * i] = wx; uvP[2 * i + 1] = wz; } // metres, as the road ribbon
    geo.setAttribute('aFade', new THREE.BufferAttribute(fade, 1)); geo.setAttribute('uv', new THREE.BufferAttribute(uvP, 2)); geo.computeVertexNormals();
    const mat = cobMat.clone(); mat.transparent = true; mat.depthWrite = false; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1;
    mat.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aFade; varying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFade = aFade;');
      sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a *= vFade;'); };
    mat.customProgramCacheKey = () => 'town-square';
    const sq = new THREE.Mesh(geo, mat); sq.receiveShadow = true; sq.renderOrder = 1; world.add(sq);
    // the cobble overlay on the road's town end: the ribbon's own centre line, a little wider than the dirt, metre UVs
    // in world space (as the square, so the two cobble fields line up), alpha C.townCobble(distance to the town point)
    const ov = [], ouv = [], oa = [], oi = []; let n = 0;
    roadKeep.forEach((p, k) => { const dT = Math.hypot(p[0] - town[0], p[1] - town[1]); if (dT > TS.cobbleReach + 3) return;
      const nx = roadKeep[Math.min(k + 1, roadKeep.length - 1)], pv = roadKeep[Math.max(k - 1, 0)], dx = nx[0] - pv[0], dz = nx[1] - pv[1], l = Math.hypot(dx, dz) || 1, w = 2.6;
      for (const sgn of [-1, 1]) { const x = p[0] - dz / l * w * sgn, z = p[1] + dx / l * w * sgn; ov.push(x, height(x, z) + .12, z); ouv.push(x, z); oa.push(C.townCobble(dT)); }
      if (n) oi.push(2 * n - 2, 2 * n - 1, 2 * n, 2 * n - 1, 2 * n + 1, 2 * n); n++; });
    if (n > 1) { const og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.Float32BufferAttribute(ov, 3)); og.setAttribute('uv', new THREE.Float32BufferAttribute(ouv, 2)); og.setAttribute('aFade', new THREE.Float32BufferAttribute(oa, 1)); og.setIndex(oi); og.computeVertexNormals();
      const om = new THREE.Mesh(og, mat); om.receiveShadow = true; om.renderOrder = 1; world.add(om); }
    // the square is a destination: the well at its far side and two market stands flanking it (Quaternius village, CC0)
    const ed = C.pointAlong(road0, L0 - 1).dir, put = async ({piece, along, across}) => { const x = town[0] + ed[0] * along - ed[1] * across, z = town[1] + ed[1] * along + ed[0] * across, o = await instance('slice:quaternius-village:' + piece);
      if (!o) return 0; o.scale.setScalar(3.2); o.position.set(x, height(x, z) - .1, z); o.rotation.y = piece === 'well' ? Math.atan2(-ed[0], -ed[1]) : across > 0 ? Math.atan2(ed[1], -ed[0]) : Math.atan2(-ed[1], ed[0]); shadows(o); world.add(o); return 1; };
    let anchors = 0; for (const a of TS.anchors) anchors += await put(a);
    squareFrame = {ed}; slice.townSquare = {radius: Math.round(TS.radius * 10) / 10, surface: cobMat === M.road ? 'canvas' : 'polyhaven cobble', anchors, overlayQuads: Math.max(0, n - 1)};
  }
  // ---------- hedgerows and trees (seeded decor, as #26) ----------
  const decoR = C.rng('decor:' + corridor.id), zones = [[castle, R + 18], [town, 140]], free = (x, z) => zones.every(([p, rad]) => Math.hypot(x - p[0], z - p[1]) > rad);
  {
    const hedge = [], trees = [], o = new THREE.Object3D(), col = new THREE.Color();
    for (let s = R + 14; s < L0 - 10; s += 2.6) { const {p, dir} = C.pointAlong(road0, s); for (const side of [-1, 1]) { if (decoR() > T.hedge || decoR() < .08) continue; const off = 6.5 + decoR() * .8, x = p[0] - dir[1] * off * side, z = p[1] + dir[0] * off * side; if (!free(x, z)) continue; hedge.push([x, z, Math.atan2(-dir[1], dir[0]), .8 + decoR() * .5]); if (decoR() < .07) trees.push([x + -dir[1] * side * 1.5, z + dir[0] * side * 1.5, 'broad']); } }
    const N = Math.round(520 * T.trees * size / 1600);
    for (let i = 0, t = 0; i < N && t < N * 6; t++) { const x = (decoR() - .5) * size * .95, z = (decoR() - .5) * size * .95; if (!free(x, z) || dRoadAll(x, z) < 14) continue; const cl = Math.sin(x * .008 + 1.3) * Math.cos(z * .011) > .15; if (!cl && decoR() > .25) continue; trees.push([x, z, decoR() < .3 ? 'pine' : 'broad']); i++; }
    const hm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M.leaf, hedge.length);
    hedge.forEach(([x, z, ry, s], i) => { o.position.set(x, height(x, z) + .7 * s, z); o.rotation.set(0, ry, 0); o.scale.set(1.9, 1.25 * s, 1.15); o.updateMatrix(); hm.setMatrixAt(i, o.matrix); hm.setColorAt(i, col.setRGB(.17 + decoR() * .05, .27 + decoR() * .06, .11)); });
    const broad = trees.filter(t => t[2] === 'broad'), pine = trees.filter(t => t[2] === 'pine');
    const cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M.leaf, broad.length), pm = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), M.leaf, pine.length), km = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .3, 1, 6), M.bark, trees.length);
    trees.forEach(([x, z, kind], i) => { const y = height(x, z), h = kind === 'pine' ? 9 + decoR() * 8 : 7 + decoR() * 7; o.rotation.set(0, decoR() * 6.3, 0); o.position.set(x, y + h * .2, z); o.scale.set(1, h * .4, 1); o.updateMatrix(); km.setMatrixAt(i, o.matrix); });
    broad.forEach(([x, z], i) => { const y = height(x, z), s = 2.8 + decoR() * 2.4; o.position.set(x, y + s * 1.15 + 2.2, z); o.rotation.set(decoR(), decoR() * 6.3, decoR()); o.scale.set(s, s * (.85 + decoR() * .3), s * (.9 + decoR() * .2)); o.updateMatrix(); cm.setMatrixAt(i, o.matrix); cm.setColorAt(i, col.setRGB(.2 + decoR() * .08, .3 + decoR() * .08, .12 + decoR() * .04)); });
    pine.forEach(([x, z], i) => { const y = height(x, z), h = 8 + decoR() * 8; o.position.set(x, y + h * .5 + 1.5, z); o.rotation.set(0, decoR() * 6.3, 0); o.scale.set(h * .22, h, h * .22); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); pm.setColorAt(i, col.setRGB(.12, .2 + decoR() * .05, .13)); });
    for (const m of [hm, cm, pm, km]) { m.castShadow = m.receiveShadow = true; world.add(m); }
    slice.decor = {hedgeClumps: hedge.length, trees: trees.length};
  }
  // ---------- characters: the acquired knight (and horse) when delivered; a labelled mannequin until then ----------
  const ids = [...S.models.keys()], KNIGHT = ids.find(k => /knight/.test(k) && !/helmet|sword|shield|weapon|pad|club|katana/.test(k)), HORSE = ids.find(k => /horse/.test(k));
  function mannequin(tint) {
    const grp = new THREE.Group(), mat = new THREE.MeshStandardMaterial({color: tint, roughness: .75}), limb = (r, l, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 8), mat); m.position.y = -l / 2 - r; p.add(m); grp.add(p); return p; };
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .5, 4, 10), mat); torso.position.y = 1.2; grp.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 10), mat); head.position.y = 1.67; grp.add(head);
    grp.userData.limbs = {legL: limb(.08, .75, -.1, .95), legR: limb(.08, .75, .1, .95), armL: limb(.055, .55, -.28, 1.45), armR: limb(.055, .55, .28, 1.45)};
    return shadows(grp);
  }
  function horseProxy() {
    const grp = new THREE.Group(), mat = new THREE.MeshStandardMaterial({color: 0x5a4030, roughness: .8});
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.42, 1.3, 4, 10), mat); body.rotation.x = Math.PI / 2; body.position.y = 1.35; grp.add(body);
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .7, 4, 8), mat); neck.position.set(0, 1.85, .95); neck.rotation.x = .7; grp.add(neck);
    const legs = []; for (const [x, z] of [[.22, .6], [-.22, .6], [.22, -.6], [-.22, -.6]]) { const p = new THREE.Group(); p.position.set(x, 1.05, z); const m = new THREE.Mesh(new THREE.CapsuleGeometry(.08, .85, 4, 6), mat); m.position.y = -.5; p.add(m); grp.add(p); legs.push(p); }
    grp.userData.legs = legs; return shadows(grp);
  }
  // An animated figure: the GLB with its clips (walk / run / idle by name), or the mannequin with a procedural swing.
  // Both face +z in the party's frame.
  async function figure(id, tint, height = 1.8) {
    const o = id ? await instance(id, true) : null;
    if (!o) return {root: mannequin(tint), mixer: null, actions: {}, natural: {walk: 1.4, run: 3.6}, glb: null};
    const mixer = new THREE.AnimationMixer(o), actions = {}, find = re => o.userData.clips.find(c => re.test(c.name));
    // round 5: the relaxed idle first (G6 loadout bodies also carry combat idles), and the two-hand stance when present
    for (const [k, re] of [['idle', /(^|[_|])idle$/i], ['walk', /walk/i], ['run', /run/i], ['ride', /sit|ride/i], ['stance', C.GRIP.twoHand.stance]]) { const c = find(re); if (c) actions[k] = mixer.clipAction(c); }
    if (!actions.idle) { const c = find(/idle/i); if (c) actions.idle = mixer.clipAction(c); }
    o.traverse(m => { const q = C.GRIP.relaxed[m.name]; if (q && m.parent?.isBone) { m.userData.gripAuthored = m.quaternion.clone(); m.userData.gripRelaxed = new THREE.Quaternion(...q); m.quaternion.copy(m.userData.gripRelaxed); } }); // round 5: relaxed carry
    o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; } });
    const box = new THREE.Box3().setFromObject(o), h = box.max.y - box.min.y; if (h > 0) o.scale.multiplyScalar(height / h);
    // System G6 has idle and run but no walk: a walker plays the run clip slowed to the true pace (no foot slide).
    const natural = {walk: 1.4, run: 3.8}; if (!actions.walk && actions.run) { actions.walk = actions.run; natural.walk = natural.run; }
    // Round 4 (#27d): a body carrying the retargeted UAL walk plays it at true pace: the clip's own measured ground speed
    // (body heights per second, scripts/slice/g6-walk.py) times the drawn height, so the feet do not slide.
    const wc = o.userData.clips.find(c => C.WALK_CLIP.name.test(c.name)); if (wc) { actions.walk = mixer.clipAction(wc); natural.walk = C.WALK_CLIP.heightsPerSecond * height; }
    const root = new THREE.Group(); root.add(o); return {root, mixer, actions, natural, glb: id, clips: o.userData.clips.map(c => c.name), walkClip: wc?.name ?? null};
  }
  function play(f, gait, speed, t) {
    if (f.mixer) {
      const want = gait === 'run' || gait === 'canter' ? 'run' : gait === 'walk' ? 'walk' : gait === 'ride' ? 'ride' : 'idle', a = f.actions[want] ?? f.actions.idle;
      if (a && f.current !== a) { a.reset().fadeIn(.25).play(); f.current?.fadeOut(.25); f.current = a; }
      if (a) a.timeScale = want === 'walk' || want === 'run' ? C.clipRate(speed, f.natural[want]) : 1;
      return;
    }
    const L = f.root.userData.limbs; if (!L) return;
    const amp = gait === 'run' ? .9 : gait === 'walk' ? .5 : gait === 'ride' ? 0 : 0, w = t * (gait === 'run' ? 9 : 6) * Math.max(.4, C.clipRate(speed, gait === 'run' ? 3.6 : 1.4));
    if (gait === 'ride') { L.legL.rotation.x = L.legR.rotation.x = -1.2; L.legL.rotation.z = -.35; L.legR.rotation.z = .35; return; }
    L.legL.rotation.x = Math.sin(w) * amp; L.legR.rotation.x = -Math.sin(w) * amp; L.armL.rotation.x = -Math.sin(w) * amp * .7; L.armR.rotation.x = Math.sin(w) * amp * .7;
  }
  const mounted = S.snap.journey.mode === 'mounted';
  const hero = await figure(KNIGHT, 0xa89a88), party = new THREE.Group(); party.add(hero.root); world.add(party);
  // Equipment on the shared knight skeleton (lane #28: bone-attached nodes with extras.io_slot): one visible per slot.
  // Round 4 (#27d): G6 sockets name their slots helmet / weapon_R, the knight's head / weapon_r: one vocabulary here.
  // A helmet may be taken off (the cycle includes "none"); a weapon slot shows exactly one. The Helmet and Weapon
  // buttons act on the preview figure while one is shown, else on the player's own figure.
  const SLOT = sl => ({helmet: 'head', weapon_R: 'weapon_r', weapon_L: 'weapon_l'})[sl] ?? sl, OPTIONAL = new Set(['head']);
  const gearOf = root => { const g = {}; root.traverse(o => { const sl = o.userData?.io_slot; if (sl) (g[SLOT(sl)] ??= []).push(o); }); return g; };
  function swapGear(g, slot, name) { const list = g?.[slot]; if (!list) return null; const opts = [...list.map(o => o.name), ...(OPTIONAL.has(slot) ? [null] : [])], cur = list.find(o => o.visible)?.name ?? null;
    const pick = name !== undefined ? name : opts[(opts.indexOf(cur) + 1) % opts.length]; for (const o of list) o.visible = o.name === pick || slot === 'shoulders'; return pick; }
  let preview = null, lineup = null; // the preset previews (declared here: the gear buttons read them)
  const gear = gearOf(hero.root);
  // Round 5 (#27d): C.loadoutRule decides what a G6 figure can hold in its current gait: the two-handed sword only in
  // G6's two-hand stance (shield put away), otherwise the one-handed fallback; the grips follow (relaxed or authored).
  function applyLoadout(f) { if (!f?.gear) return null; const g = f.gear, cur = g.weapon_r?.find(o => o.visible)?.name ?? null;
    const rule = C.loadoutRule({weaponR: cur, gait: f.gait === 'walk' ? 'walk' : 'idle', stance: !!f.actions?.stance});
    if (g.weapon_r && rule.weaponR !== cur) swapGear(g, 'weapon_r', rule.weaponR);
    for (const o of g.weapon_l ?? []) o.visible = rule.offHand && o === g.weapon_l[0];
    f.root.traverse(m => { if (m.userData.gripRelaxed) m.quaternion.copy(rule.grip === 'authored' ? m.userData.gripAuthored : m.userData.gripRelaxed); });
    const want = rule.clip === 'stance' ? f.actions.stance : f.actions[rule.clip] ?? f.actions.idle;
    if (f.mixer && want && f.current !== want) { want.reset().fadeIn(.2).play(); f.current?.fadeOut(.2); f.current = want; if (rule.clip === 'walk') want.timeScale = 1; }
    f.loadout = {weaponR: rule.weaponR, offHand: rule.offHand, clip: f.current?.getClip().name ?? null, grip: rule.grip, note: rule.note}; return f.loadout; }
  slice.gear = (slot, name) => { const g = preview?.gear ?? gear; let pick = swapGear(g, SLOT(slot), name);
    if (preview) { const l = applyLoadout(preview); if (name === undefined && SLOT(slot) === 'weapon_r' && l?.weaponR !== pick) pick = l.weaponR; }
    stamp?.(); return pick; };
  slice.loadout = () => preview?.loadout ?? null;
  slice.gearState = () => Object.fromEntries(Object.entries(preview?.gear ?? gear).map(([k, l]) => [k, l.filter(o => o.visible).map(o => o.name)]));
  const gearButtons = () => { const g = preview?.gear ?? gear; $('gear').hidden = !(g.head || g.weapon_r); };
  $('helm').onclick = () => slice.gear('head'); $('weapon').onclick = () => slice.gear('weapon_r'); gearButtons();
  // A rider sits: the walk clips have no seated pose, so the thighs and shins are bent after each mixer update.
  const bones = {}; hero.root.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const qa = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0);
  const seat = () => { for (const sd of ['L', 'R']) { bones['UpperLeg.' + sd]?.quaternion.multiply(qa.setFromAxisAngle(ax, C.RIDER_POSE.thigh)); bones['LowerLeg.' + sd]?.quaternion.multiply(qa.setFromAxisAngle(ax, C.RIDER_POSE.shin)); } };
  let horse = null;
  if (mounted) {
    const ho = HORSE ? await instance(HORSE, true) : null;
    if (ho) { const box = new THREE.Box3().setFromObject(ho), h = box.max.y - box.min.y; if (h > 0) ho.scale.multiplyScalar(2.3 / h); const mixer = new THREE.AnimationMixer(ho), c = ho.userData.clips; horse = {root: ho, mixer, clips: {walk: c.find(x => /walk/i.test(x.name)), run: c.find(x => /run|gallop/i.test(x.name)), idle: c.find(x => /idle/i.test(x.name))}}; shadows(ho); }
    else horse = {root: horseProxy(), mixer: null};
    party.add(horse.root); hero.root.position.y = horse.mixer ? C.RIDER_POSE.seat : 1.15;
  }
  // People: one figure per entry the server lets this player see (nearby + own encounter). Nothing else is drawn.
  const others = new THREE.Group(); world.add(others); const figures = new Map();
  let drawnAt = 0, targetAt = 0, facing = 1, gaitNow = {gait: 'idle', speed: 0};
  let crowdCapped = 0;
  async function syncPeople() {
    const keep = new Set(); crowdCapped = 0;
    for (const p of S.people) {
      keep.add(p.key); if (figures.has(p.key)) continue;
      if (figures.size >= T.crowd) { crowdCapped++; continue; } // tier cap: the rest stay in the people panel
      // Round 2: a System G6 crowd body chosen from the person's role or party (C.crowdPreset: never realm or ancestry)
      const cp = C.crowdPreset(p), wid = C.walkBodyId(cp.id), body = S.models.has(wid) ? wid : S.models.has(cp.id) ? cp.id : KNIGHT; // round 4: the walk-retargeted body first
      const f = await figure(body, p.kind === 'encounter' ? 0x6f7c8a : p.kind === 'caravan' ? 0x8a7a5a : 0x7a6f8a, body === KNIGHT ? 1.8 : 1.72); f.person = p; f.preset = body === wid || body === cp.id ? cp.gender + ' ' + cp.preset + (body === wid ? ' (UAL walk)' : '') : body ? 'knight (G6 crowd model unavailable)' : 'mannequin'; figures.set(p.key, f); others.add(f.root);
      // a traveller, not a duplicate of the player: unarmed, one of the kit's helmets or none, by a stable hash of the entry
      if (body === KNIGHT) { let h = 0; for (const c of p.key) h = (h * 31 + c.charCodeAt(0)) >>> 0; const heads = []; f.root.traverse(o => { if (o.userData?.io_slot === 'weapon_r') o.visible = false; if (o.userData?.io_slot === 'head') heads.push(o); }); heads.forEach((o, i) => { o.visible = i === h % (heads.length + 1); }); }
    }
    if (S.dialogue?.key && figures.has(S.dialogue.key)) keep.add(S.dialogue.key); // round 4: the speaker stays while the card is open
    for (const [k, f] of figures) if (!keep.has(k)) { others.remove(f.root); figures.delete(k); }
    placePeople();
  }
  function placePeople() {
    for (const f of figures.values()) {
      const p = f.person; let x, z;
      if (p.kind === 'encounter') { const a = C.pointAlong(route, Math.min(routeLen, drawnAt + 7 * facing)); x = a.p[0] - a.dir[1] * 2.2; z = a.p[1] + a.dir[0] * 2.2; f.root.rotation.y = Math.atan2(-a.dir[0] * facing, -a.dir[1] * facing); }
      else if (p.kind === 'resident') { if (!squareFrame) { f.root.visible = false; continue; } const [al, ac] = C.SQUARE_SLOTS[p.slot % C.SQUARE_SLOTS.length], ed = squareFrame.ed; x = town[0] + ed[0] * al - ed[1] * ac; z = town[1] + ed[1] * al + ed[0] * ac;
        const wl = C.TOWN_SQUARE.anchors[0], wx = town[0] + ed[0] * wl.along, wz = town[1] + ed[1] * wl.along; f.root.rotation.y = Math.atan2(wx - x, wz - z) + (p.slot % 2 ? .5 : -.5); f.speed = 0; f.moving = false; } // facing the well, a little apart
      else {
        const m = C.moverPoint(p, C.serverNow(S.snap, S.receivedAt, Date.now())); [x, z] = st([m.x, m.y]);
        const prev = f.last ?? [x, z], dx = x - prev[0], dz = z - prev[1]; f.last = [x, z];
        if (Math.hypot(dx, dz) > 1e-4) { f.root.rotation.y = Math.atan2(dx, dz); f.moving = true; } else if (Number.isFinite(p.heading) && !f.moving) f.root.rotation.y = Math.PI / 2 - p.heading * Math.PI / 180;
        f.speed = p.motion ? Math.hypot(dx, dz) / Math.max(1e-3, f.dt ?? .016) : 0;
      }
      f.root.position.set(x, height(x, z), z); f.root.visible = Math.abs(x) < size / 2 && Math.abs(z) < size / 2;
    }
  }
  // ---------- sky, sun, fill, fog (round 4 looks) ----------
  const sky = new Sky(); sky.scale.setScalar(T.far * 2.2); world.add(sky);
  // Round 3 (#27c): under rain, storm, snow and fog the physical sky is hidden and this flat two-tone dome (C.skyFor)
  // follows the camera; its horizon is the fog colour. `flash` brightens it for a lightning stroke (storm, High only).
  const dome = new THREE.Mesh(new THREE.SphereGeometry(T.far * 2, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {zenith: {value: new THREE.Color()}, horizon: {value: new THREE.Color()}, flash: {value: 0}},
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 zenith, horizon; uniform float flash; varying vec3 vP; void main(){ vec3 c = mix(horizon, zenith, smoothstep(-.02, .55, vP.y)); gl_FragColor = vec4(c + flash * vec3(.55, .58, .66) * smoothstep(-.05, .4, vP.y), 1.); }'}));
  dome.renderOrder = -1; dome.frustumCulled = false; dome.visible = false; world.add(dome);
  let W = C.skyFor('day', 'clear', TIER_NAME);
  const sun = new THREE.DirectionalLight(0xffffff, 2), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1), bounce = new THREE.DirectionalLight(0xffffff, 0); world.add(sun, sun.target, hemi, bounce, bounce.target);
  const partyKey = new THREE.PointLight(0xfff0e0, 0, 9, 2), partyRim = new THREE.PointLight(0xffffff, 0, 9, 2); world.add(partyKey, partyRim);
  sun.castShadow = T.shadow > 0; if (T.shadow > 0) sun.shadow.mapSize.set(T.shadow, T.shadow); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
  let set, sunInfo, rt = null, grade = null; const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  if (T.grade) {
    rt = new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: T.msaa});
    grade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({depthTest: false, depthWrite: false, uniforms: {tDiffuse: {value: rt.texture}, exposure: {value: 1}, warm: {value: 0}, cool: {value: 0}, sat: {value: 1}},
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure, warm, cool, sat; varying vec2 vUv;
        vec3 fit(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
        vec3 aces(vec3 c){ const mat3 I = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
          const mat3 O = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602)); c *= exposure / 0.6; return clamp(O * fit(I * c), 0., 1.); }
        vec3 oetf(vec3 c){ return mix(pow(c, vec3(1./2.4))*1.055-0.055, c*12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
        void main(){ vec3 c = aces(texture2D(tDiffuse, vUv).rgb); float l = dot(c, vec3(.2126,.7152,.0722));
          c *= vec3(1.) + vec3(warm, warm*.45, -warm*.5) * smoothstep(.35, 1., l) + vec3(-cool*.5, -cool*.15, cool) * (1. - smoothstep(0., .4, l));
          c = mix(vec3(l), c, sat); vec2 d = vUv - .5; c *= 1. - .16 * pow(length(d) * 1.3, 2.4); gl_FragColor = vec4(oetf(clamp(c, 0., 1.)), 1.); }`}));
    postScene.add(grade);
  }
  // ---------- round 2: precipitation from the server's weather (C.precipitationFor: tier-scaled, off on Mobile) ----------
  // One draw call: line streaks whose seeds live in a box that wraps around the camera; the fall, the wind and the
  // wrap are computed in the vertex shader, so the CPU does nothing per drop.
  let precip = null;
  function buildPrecip() {
    const want = C.precipitationFor(S.snap.weather.condition, tier);
    if ((precip?.kind ?? null) === (want?.kind ?? null)) return;
    if (precip) { world.remove(precip.mesh); precip.mesh.geometry.dispose(); precip.mesh.material.dispose(); precip = null; }
    if (!want) return;
    const n = want.drops, seed = new Float32Array(n * 6), end = new Float32Array(n * 2), r = C.rng('precip:' + want.kind);
    for (let i = 0; i < n; i++) { const x = r(), y = r(), z = r(); seed.set([x, y, z, x, y, z], i * 6); end[2 * i + 1] = 1; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(seed, 3)); geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const mat = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {uTime: {value: 0}, uCam: {value: new THREE.Vector3()}, uBox: {value: new THREE.Vector3(...want.box)},
      uFall: {value: new THREE.Vector3(want.wind[0], -want.speed, want.wind[1])}, uLen: {value: want.length}, uColour: {value: new THREE.Color(want.colour)}, uOpacity: {value: want.opacity}},
      vertexShader: `attribute float aEnd; uniform float uTime, uLen; uniform vec3 uCam, uBox, uFall; varying float vA;
        void main(){ vec3 d = uFall * uTime, p = uCam - uBox * .5 + mod(position * uBox + d - uCam, uBox);
          p -= normalize(uFall) * uLen * aEnd;
          vA = (1. - smoothstep(uBox.x * .2, uBox.x * .5, length(p.xz - uCam.xz))) * (1. - .7 * aEnd);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform vec3 uColour; uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(uColour, uOpacity * vA); }`});
    const mesh = new THREE.LineSegments(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; world.add(mesh);
    precip = {kind: want.kind, drops: n, mesh, mat};
  }
  let inPassage = false;
  function applyLight() {
    const snap = S.snap; set = C.lightSet(snap.light.phase, snap.weather.condition); const L = C.LOOKS[set] ?? C.LOOKS.day, hour = C.fractionalHour(snap);
    sunInfo = C.sunAt(hour, snap.weather.season ?? 'spring'); const d = new THREE.Vector3(...sunInfo.dir);
    const u = sky.material.uniforms; u.sunPosition.value.copy(d); u.turbidity.value = L.turbidity; u.rayleigh.value = L.rayleigh;
    const lift = Math.max(0, Math.sin(Math.max(0, sunInfo.elevation) * Math.PI / 180));
    sun.color.setHex(L.sun); W = C.skyFor(snap.light.phase, snap.weather.condition, TIER_NAME); sky.visible = W.mode === 'physical'; dome.visible = !sky.visible;
    if (dome.visible) { dome.material.uniforms.zenith.value.setHex(W.zenith); dome.material.uniforms.horizon.value.setHex(W.horizon); }
    sun.intensity = L.sunLux * (set === 'overcast' ? 1 : Math.min(1, .25 + lift * 2.2)) * W.sun; sun.userData.dir = d;
    hemi.color.setHex(L.sky); hemi.groundColor.setHex(L.ground); hemi.intensity = L.fill;
    bounce.color.setHex(L.ground).lerp(new THREE.Color(L.sun), .35); bounce.intensity = (L.bounce ?? 0) + (W.mode === 'flat' ? .5 * W.light : 0); bounce.userData.dir = new THREE.Vector3(-d.x, 0, -d.z).normalize().setY(.35).normalize(); // round 4: wet skies get a soft bounce (Rowan: the phone storm was near black)
    partyKey.intensity = L.partyKey; partyRim.color.setHex(L.sun); partyRim.intensity = L.partyRim; passageLight.intensity = L.passage;
    world.fog = W.mode === 'flat' ? new THREE.FogExp2(W.fog, W.fogDensity) : new THREE.FogExp2(L.fog, L.fogDensity); world.background = W.mode === 'flat' ? new THREE.Color(W.horizon) : null; applyExposure();
    if (grade) Object.assign(grade.material.uniforms, {warm: {value: L.warm}, cool: {value: L.cool}, sat: {value: L.sat}});
    buildPrecip(); if (precip) precip.mat.uniforms.uOpacity.value = C.PRECIP[precip.kind].opacity * (set === 'night' ? .45 : 1);
  }
  function applyExposure() { const e = C.exposureFor(set, inPassage) * (W.exposure ?? 1); renderer.toneMappingExposure = e; if (grade) grade.material.uniforms.exposure.value = e; const q = C.passageLights(C.LOOKS[set] ?? C.LOOKS.day, inPassage); partyKey.intensity = q.partyKey * W.light; partyRim.intensity = q.partyRim * W.light; hemi.intensity = q.fill * W.light; hemi.userData.base = hemi.intensity; }
  function focusShadow(p) { const d = sun.userData.dir; sun.target.position.set(p[0], height(p[0], p[1]), p[1]); sun.position.copy(sun.target.position).addScaledVector(d, 600); const c = sun.shadow.camera, h = T.shadowBox / 2; Object.assign(c, {left: -h, right: h, top: h, bottom: -h, near: 10, far: 1400}); c.updateProjectionMatrix(); bounce.target.position.copy(sun.target.position); bounce.position.copy(sun.target.position).addScaledVector(bounce.userData.dir, 300); }
  applyLight();
  // ---------- the path follower: the drawn party eases towards the server's point on the real road ----------
  const arcOf = snap => { const sp = C.serverPoint(snap, C.serverNow(snap, S.receivedAt, Date.now())); return C.nearestOnPoly(route, st([sp.x, sp.y])).at; };
  drawnAt = targetAt = arcOf(S.snap);
  const toTownEnd = snap0.journey.to === corridor.town.id || snap0.journey.destinationName === corridor.town.name; facing = onCorridor ? (toTownEnd ? 1 : -1) : 1;
  if (toTownEnd && onCorridor) { S.townPlace = corridor.town.id; S.squareMax = Math.min(6, T.crowd); if (S.ended) { await refresh().catch(() => {}); } }
  slice.onRefresh = () => { applyLight(); stamp(); syncPeople(); };
  // ---------- camera ----------
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(); let station = null, camInit = false, stationOffset = null; // figure stations (S3, S4, S6) travel with the party
  function setCamera(c, now = false) {
    const p = new THREE.Vector3(c.pos[0], height(c.pos[0], c.pos[1]) + c.h, c.pos[1]), l = new THREE.Vector3(c.look[0], height(c.look[0], c.look[1]) + c.lookH, c.look[1]);
    if (now || !camInit) { camPos.copy(p); camLook.copy(l); camInit = true; } else { camPos.lerp(p, .12); camLook.lerp(l, .18); }
    camera.position.copy(camPos); camera.fov = c.fov; camera.updateProjectionMatrix(); camera.lookAt(camLook);
    const was = inPassage; inPassage = Math.hypot(camera.position.x - gate[0], camera.position.z - gate[1]) < 6; if (was !== inPassage) applyExposure();
  }
  slice.onCamera = () => { camInit = false; stamp(); };
  // Round 3 (#27c): a station that frames a target (S1 the gate mouth, S5 the castle front, S4 and S6 the party) is
  // fitted to the current aspect (C.fitShot): wider FOV first, then straight back, so a portrait phone keeps the gate.
  let fitted = null;
  // Round 4 (#27d): the overlays that cover the view (stamp, people panel, HUD) shrink the frame a station must fit in.
  const overlays = () => C.overlayInsets(['stamp', 'people', 'hud', 'banner'].map($).filter(e => e && !e.hidden && e.getClientRects().length && getComputedStyle(e).display !== 'none' && (e.id !== 'banner' || e.classList.contains('on'))).map(e => e.getBoundingClientRect()), innerWidth, innerHeight);
  const fitStation = (id, s) => { const pp = [party.position.x, party.position.z], pd = [Math.sin(party.rotation.y), Math.cos(party.rotation.y)];
    const corners = C.stationTarget(id, {castle, gateDir: gd, party: pp, partyDir: pd, mounted, base: castleFlat - .3, partyBase: height(pp[0], pp[1])});
    const f = C.fitShot(s, {aspect: camera.aspect, corners, ground: height, insets: overlays()}); fitted = f.fit ? {id, ...f.fit} : null; return f; };
  slice.setStation = async id => { const s0 = C.riderStation(C.stations({road: route, castle, town, party: [party.position.x, party.position.z], castleRadius: R})[id], id, mounted, [party.position.x, party.position.z]); if (!s0) throw Error('unknown station ' + id); const s = fitStation(id, s0); station = id; stationOffset = ['S3', 'S4', 'S6'].includes(id) ? {...s, pos: [s.pos[0] - party.position.x, s.pos[1] - party.position.z], look: [s.look[0] - party.position.x, s.look[1] - party.position.z]} : null; hero.root.visible = true; setCamera(s, true); focusShadow(id === 'S1' ? C.pointAlong(route, R + 25).p : [party.position.x, party.position.z]); stamp(); await frames(4); return {id, name: s.name, fit: fitted}; };
  slice.freeCamera = () => { station = null; stationOffset = null; camInit = false; stamp(); };
  // round 2 (captures): a fixed close view of the i-th drawn person, 3 m off their shoulder; null when nobody is drawn
  // Round 5 (#27d): a look over the town square from the road's end toward the well (the residents, the anchors, the
  // cobble overlay meeting the road). Presentation only.
  slice.viewSquare = async () => { if (!squareFrame) return null; const ed = squareFrame.ed, cx = town[0] - ed[0] * 15 - ed[1] * 4, cz = town[1] - ed[1] * 15 + ed[0] * 4;
    station = 'square'; stationOffset = null; camera.position.set(cx, height(cx, cz) + 4.2, cz); camera.fov = 50; camera.updateProjectionMatrix(); camera.lookAt(town[0] + ed[0] * 3, height(town[0], town[1]) + 1.2, town[1] + ed[1] * 3);
    focusShadow([town[0], town[1]]); stamp(); await frames(6); return {square: slice.townSquare, residents: (S.residents ?? []).map(p => p.label), drawn: [...figures.values()].filter(f => f.person.kind === 'resident' && f.root.visible).length}; };
  slice.viewPerson = async (i = 0) => { const f = [...figures.values()][i]; if (!f) return null; const p = f.root.position; station = 'person'; stationOffset = null;
    camera.position.set(p.x + 2.2, p.y + 1.7, p.z + 2.2); camera.fov = 45; camera.updateProjectionMatrix(); camera.lookAt(p.x, p.y + 1.1, p.z); stamp(); await frames(4); return {key: f.person.key, preset: f.preset}; };
  // Round 3 (#27c, item 4): a close look at one System G6 crowd preset (default the armoured guard_heavy), DEV ONLY and
  // PROVISIONAL. It is a model preview placed beside the road, not a person: nothing is sent to the server, it has no
  // name and never enters the people panel, and the stamp says so. Live-world figures still come only from the server.
  // Round 4 (#27d): preset 'loadout' is the equipment-swap figure (g6_<sex>_loadout: heavy guard, helmet, shield and two
  // right-hand weapons on their io_slot sockets); gait 'walk' cycles the retargeted walk IN PLACE, side-on.
  const presetId = (preset, gender) => { if (preset === 'loadout') return `slice:g6-walk:g6_${gender}_loadout`; const id0 = `slice:g6-crowd:g6_${gender}_${preset}`; return S.models.has(C.walkBodyId(id0)) ? C.walkBodyId(id0) : id0; };
  function previewSpot(k = 9, off = 3.2) { const a = C.pointAlong(route, Math.max(0, Math.min(routeLen, drawnAt + k * facing))), side = [-a.dir[1], a.dir[0]]; return {a, side, x: a.p[0] + side[0] * off, z: a.p[1] + side[1] * off}; }
  slice.previewPreset = async (preset = 'guard_heavy', gender = 'male', gait = 'idle') => {
    const id = presetId(preset, gender); if (!(C.CROWD_PRESETS.includes(preset) || preset === 'loadout') || !S.models.has(id)) return null;
    clearPreviews();
    preview = await figure(id, 0x888888, 1.8); preview.preset = gender + ' ' + preset + (gait === 'walk' ? ' walk cycle in place' : ''); world.add(preview.root);
    preview.gear = gearOf(preview.root); if (preview.gear.weapon_r) swapGear(preview.gear, 'weapon_r', preview.gear.weapon_r.find(o => o.name === C.GRIP.twoHand.fallback)?.name ?? preview.gear.weapon_r[0].name); gearButtons();
    const {a, side, x, z} = previewSpot();
    preview.root.position.set(x, height(x, z), z); preview.root.rotation.y = Math.atan2(-side[0], -side[1]) + (gait === 'walk' ? Math.PI / 2 : .45); preview.gait = gait; play(preview, gait, gait === 'walk' ? preview.natural.walk : 0, 0); applyLoadout(preview); focusShadow([x, z]);
    const cx = x - side[0] * 2.6 + a.dir[0] * -.9 * facing, cz = z - side[1] * 2.6 + a.dir[1] * -.9 * facing;
    station = 'preset'; stationOffset = null; camera.position.set(cx, height(cx, cz) + 1.55, cz); camera.fov = 34; camera.updateProjectionMatrix(); camera.lookAt(x, height(x, z) + 1.05, z);
    partyKey.position.set(cx, height(cx, cz) + 2.2, cz); stamp(); await frames(6); return {preset: preview.preset, glb: preview.glb, clips: preview.clips, walkClip: preview.walkClip ?? null, natural: preview.natural, gear: slice.gearState(), loadout: preview.loadout ?? null};
  };
  // Rank and silhouette: presets side by side (models, not people), idle, one fixed camera fitted to all of them at any
  // aspect, each labelled PROVISIONAL PRESET PREVIEW. Nothing enters the panel or the server.
  slice.previewLineup = async (presets = ['villager_a', 'soldier_medium', 'guard_heavy'], gender = 'male') => {
    clearPreviews(); const {a, side, x, z} = previewSpot(10, 4), figs = [];
    // round 5 (Rowan: the lineup read in reverse): `along` is the camera's screen-right (the camera looks along +side),
    // so the first preset stands on the left of the frame whichever way the road runs
    const along = [-side[1], side[0]];
    for (const [i, pr] of presets.entries()) { const id = presetId(pr, gender); if (!S.models.has(id)) continue; const f = await figure(id, 0x888888, 1.8), k = (i - (presets.length - 1) / 2) * 1.25, px = x + along[0] * k, pz = z + along[1] * k;
      f.root.position.set(px, height(px, pz), pz); f.root.rotation.y = Math.atan2(-side[0], -side[1]); play(f, 'idle', 0, 0); f.preset = pr; f.label = document.createElement('div'); f.label.className = 'ptag'; f.label.textContent = pr.replace('_', ' '); document.body.append(f.label); world.add(f.root); figs.push(f); }
    if (!figs.length) return null;
    $('bannerTitle').textContent = 'PROVISIONAL PRESET PREVIEW'; $('bannerSub').textContent = 'models, not people in the world \u00b7 ' + gender + ' \u00b7 ' + tier.name; $('banner').classList.add('on', 'top'); placeBanner(); // round 5: shown and placed BEFORE the fit, so the shot keeps clear of it
    lineup = {figs}; const base = Math.min(...figs.map(f => f.root.position.y)), corners = C.boxCorners([x, z], along, (presets.length - 1) / 2 * 1.25 + .55, .4, base, base + 1.95);
    const s0 = {pos: [x - side[0] * 6, z - side[1] * 6], h: 1.5, look: [x, z], lookH: 1.0, fov: 30}, s = C.fitShot(s0, {aspect: camera.aspect, corners, ground: height, insets: overlays()});
    station = 'lineup'; stationOffset = null; setCamera(s, true); partyKey.position.set(x - side[0] * 3, base + 2.4, z - side[1] * 3); focusShadow([x, z]);
    stamp(); await frames(8); return {presets: figs.map(f => f.preset), glb: figs.map(f => f.glb), tier: tier.name, fit: s.fit};
  };
  function clearPreviews() { if (preview) world.remove(preview.root); preview = null; if (lineup) { for (const f of lineup.figs) { world.remove(f.root); f.label.remove(); } lineup = null; $('banner').classList.remove('on', 'top'); $('banner').style.top = ''; } gearButtons(); }
  // round 5 (Rowan: the lineup banner overlapped the stamp): a top banner sits just below the stamp, whatever its height
  function placeBanner() { const b = $('banner'); b.style.top = b.classList.contains('top') ? Math.round($('stamp').getBoundingClientRect().bottom + 8) + 'px' : ''; }
  // Round 4 (#27d): a close look at a person the server shows WALKING on the road (the retargeted walk clip at true
  // pace), the camera travelling beside them. Null when nobody drawn is walking (captures then use the preview walk).
  let walker = null;
  slice.viewWalker = async () => { const f = [...figures.values()].find(x => x.moving && (x.speed ?? 0) > .2 && x.root.visible); if (!f) return null; walker = f; station = 'walker'; stationOffset = null; stamp(); await frames(30);
    return {key: f.person.key, preset: f.preset, speed: Math.round((f.speed ?? 0) * 100) / 100, clip: f.current?.getClip().name ?? null, walkClip: f.walkClip ?? null, natural: f.natural.walk}; };
  slice.clearPreview = () => { clearPreviews(); slice.freeCamera(); };
  // ---------- loop ----------
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (rt) { const pr = renderer.getPixelRatio(); rt.setSize(Math.round(w * pr), Math.round(h * pr)); } if (station && C.STATION_IDS.includes(station)) slice.setStation(station); }
  addEventListener('resize', resize); resize();
  const frames = n => new Promise(r => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  function render() { renderer.info.reset(); if (rt) { renderer.setRenderTarget(rt); renderer.render(world, camera); renderer.setRenderTarget(null); renderer.render(postScene, postCam); } else renderer.render(world, camera); }
  const _v = new THREE.Vector3(), clock = new THREE.Clock(), times = [];
  let last = 0, n = 0;
  function step(t, dt) {
    // The server says the journey is over: the walk ends at once at the destination (never held for an animation).
    if (!S.ended) targetAt = arcOf(S.snap); else if (!S.endedSnapped) { targetAt = drawnAt = C.nearestOnPoly(route, toTownEnd ? town : gate).at; S.endedSnapped = true; } // round 4: a castle-bound party ends AT THE GATE
    const gap = targetAt - drawnAt; gaitNow = C.gaitFor(S.snap, Math.abs(gap), mounted); if (S.ended && Math.abs(gap) < .05) gaitNow = {gait: 'idle', speed: 0};
    drawnAt = C.follow(drawnAt, targetAt, gaitNow.speed, dt); if (Math.abs(gap) > .05) facing = Math.sign(gap);
    const a = C.pointAlong(route, drawnAt), dir = [a.dir[0] * facing, a.dir[1] * facing];
    party.position.set(a.p[0], height(a.p[0], a.p[1]), a.p[1]); party.rotation.y = Math.atan2(dir[0], dir[1]);
    play(hero, mounted ? 'ride' : gaitNow.gait, gaitNow.speed, t); hero.mixer?.update(dt); if (mounted && hero.mixer) seat();
    if (horse?.mixer) { const c = gaitNow.gait === 'canter' ? horse.clips.run : gaitNow.speed > 0 ? horse.clips.walk : horse.clips.idle; if (c && horse.cur !== c) { horse.mixer.stopAllAction(); horse.mixer.clipAction(c).play(); horse.cur = c; } horse.mixer.update(dt * Math.max(.3, C.clipRate(gaitNow.speed, gaitNow.gait === 'canter' ? 6 : 2.1))); }
    else if (horse) { const w = t * 7 * Math.max(.4, gaitNow.speed / 2.1), amp = gaitNow.speed > 0 ? .45 : 0; horse.root.userData.legs.forEach((l, i) => { l.rotation.x = Math.sin(w + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * amp; }); }
    if (preview?.mixer) preview.mixer.update(dt); if (lineup) for (const f of lineup.figs) f.mixer?.update(dt);
    for (const f of figures.values()) f.dt = dt;
    placePeople();
    for (const f of figures.values()) { const sp = f.speed ?? 0; play(f, sp > .2 ? (sp > 3 ? 'run' : 'walk') : 'idle', sp, t); f.mixer?.update(dt); }
    if (station === 'walker' && walker) { const f = walker, d = [Math.sin(f.root.rotation.y), Math.cos(f.root.rotation.y)], sd = [d[1], -d[0]], p = f.root.position;
      setCamera({pos: [p.x + sd[0] * 3.4 + d[0] * 1.2, p.z + sd[1] * 3.4 + d[1] * 1.2], h: 1.35, look: [p.x + d[0] * .4, p.z + d[1] * .4], lookH: .95, fov: 38}, true); partyKey.position.set(p.x + sd[0] * 2.5, p.y + 2.2, p.z + sd[1] * 2.5); }
    if (station && stationOffset) { const o = stationOffset, px = party.position.x, pz = party.position.z; setCamera({...o, pos: [px + o.pos[0], pz + o.pos[1]], look: [px + o.look[0], pz + o.look[1]]}, true); }
    moment(a.p);
    const talk = !station && S.camera === 'third' ? talkShot() : null; if (talk) setCamera(talk);
    else if (!station && gateCam && S.camera === 'third') setCamera(gateCam);
    if (!station && !talk && !gateCam) { setCamera(C.cameraFor(S.camera, a.p, dir, {mounted})); hero.root.visible = S.camera !== 'first'; if (horse) horse.root.visible = true; if (n % 30 === 0) focusShadow(a.p); }
    else if (!station) { hero.root.visible = true; if (n % 30 === 0) focusShadow(a.p); }
    placeTag(); if (lineup) placeBanner();
    _v.subVectors(camera.position, party.position).setY(0); if (_v.lengthSq() < 1e-6) _v.set(1, 0, 0); _v.normalize();
    if (precip) { precip.mat.uniforms.uTime.value = t; precip.mat.uniforms.uCam.value.copy(camera.position); }
    sky.position.copy(camera.position); // round 5: the physical sky follows the camera (on Mobile, far 1000, the town end was outside it: a black sky)
    if (dome.visible) { dome.position.copy(camera.position); const fl = W.lightning && !FREEZE ? C.lightningFlash(t, corridor.id.length) : 0; dome.material.uniforms.flash.value = fl; hemi.intensity = (hemi.userData.base ?? hemi.intensity) * (1 + 2.5 * fl); slice.lastFlash = fl > 0 ? t : slice.lastFlash; }
    if (station !== 'preset') partyKey.position.copy(party.position).addScaledVector(_v, 2.5).setY(party.position.y + 1.8); partyRim.position.copy(party.position).addScaledVector(_v, -2.2).setY(party.position.y + 2.6);
  }
  // ---------- round 4 (#27d): moments and interaction ----------
  // Arrival: a title card, and (third person, free camera) a held framing of the gate (castle-bound) or the square.
  // Triggered by the server's own state: the journey has ended, or the drawn party is within GATE_MOMENT.near of the
  // gate on its way in. Presentation only; nothing is sent.
  let momentShown = null, gateCam = null, momentUntil = 0;
  function banner(title, sub, ms = C.GATE_MOMENT.hold) { $('bannerTitle').textContent = title; $('bannerSub').textContent = sub; $('banner').classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => $('banner').classList.remove('on'), ms); }
  function momentCamera(at) {
    if (at === 'gate') { const out = [gate[0] + gd[0] * 26, gate[1] + gd[1] * 26], side = [-gd[1], gd[0]]; const pos = [out[0] + side[0] * 7, out[1] + side[1] * 7];
      return C.fitShot({pos, h: 3.2, look: [gate[0], gate[1]], lookH: 6, fov: 50}, {aspect: camera.aspect, corners: C.stationTarget('S5', {castle, gateDir: gd, base: castleFlat - .3}), ground: height, insets: overlays()}); }
    const pp = [party.position.x, party.position.z], d = [Math.sin(party.rotation.y), Math.cos(party.rotation.y)];
    return {pos: [pp[0] - d[0] * 9 + d[1] * 5, pp[1] - d[1] * 9 - d[0] * 5], h: 4, look: [town[0], town[1]], lookH: 2, fov: 55};
  }
  function moment(p) {
    const nearGate = !toTownEnd && Math.hypot(p[0] - gate[0], p[1] - gate[1]) < C.GATE_MOMENT.near, which = S.ended ? (toTownEnd ? 'town' : 'gate') : nearGate ? 'gate' : null;
    if (which && momentShown !== which) { momentShown = which; const m = C.arrivalMoment({toTown: which === 'town', castleName: corridor.castle.name ?? 'Castle Delmont', townName: corridor.town.name ?? 'Juniperwatercross'}); banner(m.title, m.sub); momentUntil = performance.now() + C.GATE_MOMENT.hold; slice.moment = {...m, at: which, t: Date.now()}; }
    gateCam = momentShown && performance.now() < momentUntil && !S.dialogue ? momentCamera(momentShown) : null;
  }
  slice.showMoment = () => { momentShown = null; momentUntil = 0; return slice.moment ?? null; };
  // The two-shot while a dialogue card is open: the party and the speaker side by side, seen across the road.
  function talkShot() {
    const f = S.dialogue?.key ? figures.get(S.dialogue.key) : null; if (!f || !f.root.visible) return null;
    const a = party.position, b = f.root.position, m = [(a.x + b.x) / 2, (a.z + b.z) / 2], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, side = [-dz / l, dx / l];
    if (l > C.TALK_SHOT_MAX) return null; // final capture: a traveller far down the road gave a two-shot of hedges; keep the chase camera
    const back = Math.max(4.5, l * 1.1 + 2), base = {pos: [m[0] + side[0] * back, m[1] + side[1] * back], h: 1.75, look: m, lookH: 1.15, fov: 42};
    const yb = Math.min(a.y, b.y), corners = C.boxCorners(m, [dx / l, dz / l], l / 2 + .6, .6, yb, yb + 1.95);
    return C.fitShot(base, {aspect: camera.aspect, corners, ground: height, insets: overlays()});
  }
  slice.onDialogue = () => stamp();
  // A name tag over the person in focus (tapped in the 3D view) or, failing that, the one who stopped you.
  const tagV = new THREE.Vector3();
  function placeTag() {
    if (lineup) for (const f of lineup.figs) { tagV.copy(f.root.position).setY(f.root.position.y + 2.0).project(camera); f.label.style.left = ((tagV.x + 1) / 2 * innerWidth) + 'px'; f.label.style.top = ((1 - tagV.y) / 2 * innerHeight) + 'px'; }
    const key = S.focus ?? S.dialogue?.key ?? S.people.find(p => p.kind === 'encounter')?.key, f = key ? figures.get(key) : null, el = $('tag');
    if (!f || !f.root.visible) { el.hidden = true; return; }
    tagV.copy(f.root.position).setY(f.root.position.y + 2.05).project(camera);
    if (tagV.z > 1 || Math.abs(tagV.x) > 1 || Math.abs(tagV.y) > 1) { el.hidden = true; return; }
    el.hidden = false; el.textContent = f.person.label; el.style.left = ((tagV.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - tagV.y) / 2 * innerHeight) + 'px';
  }
  // Tap or click a figure: it is marked in the panel and gets the tag; Approach / E then speaks to them. Nothing is sent.
  {
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return; down = null;
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
      let hit = null; for (const [k, f] of figures) { const box = new THREE.Box3().setFromObject(f.root).expandByScalar(.35); if (ray.ray.intersectsBox(box)) { const d = box.getCenter(tagV).distanceTo(camera.position); if (!hit || d < hit.d) hit = {k, d}; } }
      S.focus = hit && S.people.some(p => p.key === hit.k) ? hit.k : null; renderPanel(); slice.log.push({focus: S.focus}); });
  }
  slice.focus = key => { S.focus = S.people.some(p => p.key === key) ? key : null; renderPanel(); return S.focus; };
  function frame(t) {
    const dt = Math.min(.1, clock.getDelta()); step(t / 1000, dt); render();
    if (last) { times.push(t - last); if (times.length > 600) times.shift(); }
    last = t; if (++n % 30 === 2) $('stats').textContent = statsLine();
    requestAnimationFrame(frame);
  }
  function statsLine() {
    const m = times.length >= 120 ? C.frameStats(times, tier.fps) : null, view = `${renderer.info.render.calls} calls \u00b7 ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`;
    return (m ? `measured over the last ${m.frames} frames: median ${m.medianMs.toFixed(1)} ms \u00b7 p95 ${m.p95Ms.toFixed(1)} ms (${tier.name}, budget ${m.budgetMs.toFixed(1)} ms)${HEADLESS ? ' \u00b7 headless, vsync off: headroom only' : ''}` : 'frame time: measuring\u2026') + ` \u00b7 ${view} \u00b7 ${gpu}`;
  }
  function stamp() {
    const snap = S.snap, j = snap.journey, hour = C.fractionalHour(snap), p = snap.presentation ?? {};
    $('short').hidden = false; $('short').textContent = `\u00b7 ${station ?? (S.camera === 'first' ? 'first person' : 'third person')} \u00b7 ${tier.name}${S.ended ? ' \u00b7 arrived' : ''}`;
    $('what').textContent = `Lane #27 vertical slice \u00b7 ${corridor.label} \u00b7 ${tier.name} [${TIER_PICK.reason}] (WebGL2) \u00b7 ${gateCam && !station ? 'ARRIVAL MOMENT (' + momentShown + ') \u00b7 ' : ''}${S.dialogue?.key && !station && figures.has(S.dialogue.key) && S.camera === 'third' ? 'dialogue two-shot \u00b7 ' : ''}${station === 'lineup' && lineup ? 'PROVISIONAL PRESET PREVIEW: G6 lineup ' + lineup.figs.map(f => f.preset).join(' / ') + ' (models, not people in the world)' : station === 'preset' && preview ? 'PROVISIONAL PRESET PREVIEW: G6 ' + preview.preset + ' (a model, not a person in the world)' + (preview.gear?.head || preview.gear?.weapon_r ? ' \u00b7 gear ' + Object.values(slice.gearState()).flat().filter(n => /helmet|wep_/.test(n)).join(', ') : '') + (preview.loadout?.note ? ' \u00b7 ' + preview.loadout.note : '') : station ? station + ' ' + (C.STATION_NAMES[station] ?? 'close view') + (fitted?.id === station && (fitted.back > 0 || fitted.fov > 0) ? ` (fitted to ${fitted.aspect}: fov ${fitted.fov.toFixed(0)}\u00b0, back ${fitted.back} m)` : '') : S.camera === 'first' ? 'first person' : 'third person'} \u00b7 ${mounted ? 'mounted' : 'on foot'}`;
    $('truth').textContent = `server: day ${snap.day} \u00b7 ${hour.toFixed(2)} h ${snap.light.phase} \u00b7 ${snap.weather.condition}/${snap.weather.season}${snap.weatherSource === 'state' ? ' (today, from /state)' : ''} \u00b7 sky ${W.mode === 'flat' ? W.condition + ' dome' : 'physical'} \u00b7 light ${set} \u00b7 sun ${sunInfo.elevation.toFixed(1)}\u00b0 \u00b7 progress ${(j.progress * 100).toFixed(1)}% \u2192 ${j.destinationName ?? '?'}${S.ended ? ' (journey ended)' : ''} \u00b7 pace ${p.moving ? (p.walkSpeed * (p.animationRate || 1)).toFixed(2) + ' m/s' : 'resting'} \u00b7 stage ${STAGE.toFixed(0)} m/unit${onCorridor ? '' : ' \u00b7 NOT ON CORRIDOR'} \u00b7 castle ${castleProxy ? 'PROXY (kit models unavailable)' : 'Kenney kit'} \u00b7 town ${townCount} Quaternius pieces \u00b7 figure ${hero.glb ? 'GLB' : 'MANNEQUIN placeholder'} \u00b7 crowd ${figures.size}${crowdCapped ? ' (+' + crowdCapped + ' in panel only)' : ''} \u00b7 ${precip ? precip.kind + ' ' + precip.drops + ' streaks' : 'no precipitation drawn'} \u00b7 road ${slice.road?.surface ?? '?'}${mounted ? ' \u00b7 horse ' + (horse.mixer ? 'GLB' : 'PROXY placeholder') : ''} \u00b7 ${FREEZE ? 'frozen snapshot' : 'live'} \u00b7 build ${BUILD}`;
  }
  // ---------- warm-up behind the veil (as #26 round 3) ----------
  await syncPeople(); focusShadow([party.position.x, party.position.z]);
  step(performance.now() / 1000, 0); setCamera(C.cameraFor(S.camera, [party.position.x, party.position.z], C.pointAlong(route, drawnAt).dir.map(d => d * facing), {mounted}), true);
  // round 2: the shadow map is switched on only now (the first frame went out without it); Mobile keeps it off
  if (T.shadow > 0) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; world.traverse(o => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; }); }
  for (const t of texList) { renderer.initTexture(t); await frames(1); }
  await renderer.compileAsync(world, camera); if (rt) { renderer.initRenderTarget(rt); await renderer.compileAsync(postScene, postCam); }
  for (let i = 0; i < 3; i++) { render(); await frames(1); }
  $('veil').hidden = true; stamp(); requestAnimationFrame(frame); slice.timings.ready = Math.round(performance.now() - T0);
  if (q.get('station')) await slice.setStation(q.get('station'));
  slice.info = () => ({view: '3d', tier: tier.name, stage: STAGE, mounted, camera: S.camera, station, onCorridor, routeLen: Math.round(routeLen), drawnAt: Math.round(drawnAt * 10) / 10, targetAt: Math.round(targetAt * 10) / 10, gait: gaitNow.gait, speed: gaitNow.speed,
    set, phase: S.snap.light.phase, condition: S.snap.weather.condition, sky: {mode: W.mode, condition: W.condition, fogDensity: W.fogDensity ?? null, lightning: W.lightning}, scene: {day: S.snap.day, region: S.snap.journey?.region ?? null, condition: S.snap.weather.condition, source: S.snap.weatherSource ?? 'scene'}, fit: fitted, aspect: Math.round(camera.aspect * 1000) / 1000, hour: C.fractionalHour(S.snap), progress: S.snap.journey.progress, ended: S.ended, castleProxy, townCount, figure: hero.glb ?? 'mannequin', clips: hero.clips ?? null, horse: horse ? (horse.mixer ? 'glb' : 'proxy') : null,
    people: slice.people(), figures: figures.size, crowd: [...figures.values()].map(f => f.preset), crowdCapped, tierReason: TIER_PICK.reason, precipitation: precip ? {kind: precip.kind, drops: precip.drops} : null, road: slice.road, stoneGraded: gradedMats.size, stone: slice.stone, heraldry: slice.heraldry, townSquare: slice.townSquare, residents: (S.residents ?? []).map(p => p.label), residentsAccess: S.residentsAccess ?? null, loadout: preview?.loadout ?? null, firstFrameMs: slice.firstFrameMs, merged: slice.merged, timings: slice.timings, shadows: renderer.shadowMap.enabled, missingModels: [...missing], inPassage, gpu, decor: slice.decor, cameraPos: camera.position.toArray().map(v => Math.round(v * 10) / 10), partyPos: party.position.toArray().map(v => Math.round(v * 10) / 10)});
  slice.measure = async (n0 = 300) => { times.length = 0; await frames(n0); return {...C.frameStats(times, tier.fps), headless: HEADLESS, gpu, tier: tier.name}; };
  slice.frames = frames;
  // Demonstration of the catch-up gait: the drawn party is set back along the road (presentation only; the server's
  // position is untouched) and runs, or canters, until it is level with the server again.
  slice.catchUpDemo = (m = 25) => { drawnAt = Math.max(0, drawnAt - m * facing); return {drawnAt, targetAt}; };
  return slice.info();
}
