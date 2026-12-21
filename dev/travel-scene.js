// DEV-ONLY spike of the immersive travel view (lane #25, Stage 0). Served only when IMMERSIVE_DEV=yes and never
// on Railway (server.js). It draws ONLY what GET /travel/scene says: canonical heights around the party, the true
// road, the server's hour and the region's weather. The party is a plain capsule (no GLB: none has passed the
// model3d gate). Presentation scale (owner decision 1): one map unit is drawn as STAGE metres, heights are
// compressed by RELIEF, and between polls the capsule advances along the real road at the rate the server's own
// motion segment implies, then snaps to the server on every poll. No state is invented and nothing is sent back.
import {loadThree} from '/dev/three-loader.js';

let STAGE = 200; const RELIEF = .12, POLL_MS = 15000, ROAD_COLOURS = {highway: 0x9c8a6a, road: 0x8f7d5e, trail: 0x7a6a4f, track: 0x6d5f47};
const $ = id => document.getElementById(id);
const note = text => { $('note').hidden = false; $('note').textContent = text; };
const token = localStorage.getItem('token');
const toCanon = ([lng, lat]) => [lng / .12 + 150, 100 - lat / .12];
const stats = globalThis.__travelStats = {tier: null, fps: null, frames: 0, renderer: null, triangles: 0, calls: 0, scene: null};

async function fetchScene() {
  const r = await fetch('/travel/scene', {headers: {Authorization: 'Bearer ' + token}, cache: 'no-store'});
  if (!r.ok) throw Error('scene ' + r.status);
  return {scene: await r.json(), at: Date.now()};
}

async function main() {
  if (!token) return note('Sign in on the main page first; this dev page reuses that session.');
  let snap = await fetchScene(); stats.scene = snap.scene;
  if (!snap.scene.travelling) { $('where').textContent = 'Not travelling'; return note('Start a journey in the game, then reload: the travel view only shows your own journey.'); }
  const loaded = await loadThree({addons: ['sky']}); stats.tier = loaded.tier;
  if (loaded.tier !== 'three') return note('3D view unavailable here (' + loaded.reason + '); the diorama fallback is a later stage. Your journey continues on the atlas.');
  const THREE = loaded.THREE, {Sky} = loaded.addons.sky;
  const canvas = $('view'), renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  stats.renderer = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 1, 6000);
  const sky = new Sky(); sky.scale.setScalar(5000); scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2), hemi = new THREE.HemisphereLight(0xcfd8e0, 0x4a4030, .8); scene.add(sun, hemi);
  const party = new THREE.Mesh(new THREE.CapsuleGeometry(.6, 1.1, 6, 12), new THREE.MeshStandardMaterial({color: 0xb0453a, roughness: .7}));
  scene.add(party);
  let stage = null; // {cx, cy, height(x,y), group}

  // Canonical grid -> a sampler in stage metres (bilinear over the server's samples, small seeded detail on top).
  function buildStage(s) {
    STAGE = s.presentation?.stageMetresPerUnit ?? 200; // presentation pace: a natural walk on screen (travel-scene.js)
    const g = s.ground, j = s.journey, cx = j.x, cy = j.y;
    const at = (x, y) => { const u = Math.max(0, Math.min(g.cols - 1.001, (x - g.origin[0]) / g.step)), v = Math.max(0, Math.min(g.rows - 1.001, (y - g.origin[1]) / g.step)); const i = Math.floor(u), k = Math.floor(v), fu = u - i, fv = v - k, e = (a, b) => g.elevation[b * g.cols + a]; return (e(i, k) * (1 - fu) + e(i + 1, k) * fu) * (1 - fv) + (e(i, k + 1) * (1 - fu) + e(i + 1, k + 1) * fu) * fv; };
    const base = at(cx, cy), detail = (x, y) => Math.sin(x * 2.1 + Math.cos(y * 1.7) * 2) * .6 + Math.sin(y * 3.3 - x * .7) * .4;
    const height = (wx, wz) => { const x = cx + wx / STAGE, y = cy + wz / STAGE; return (at(x, y) - base) * RELIEF + detail(wx / 40, wz / 40); };
    const size = (g.cols - 1) * g.step * STAGE * .98, seg = 96, geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, colours = [];
    const tint = {water: [.25, .38, .42], coast: [.62, .58, .42], mountains: [.52, .5, .46], highlands: [.45, .47, .34], forest: [.22, .36, .2], drylands: [.6, .53, .36], plains: [.38, .48, .26]}[g.terrain] ?? [.4, .46, .3];
    for (let i = 0; i < pos.count; i++) { const h = height(pos.getX(i), pos.getZ(i)); pos.setY(i, h); const n = .9 + .1 * Math.sin(pos.getX(i) * .05) * Math.cos(pos.getZ(i) * .04); colours.push(tint[0] * n, tint[1] * n, tint[2] * n); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3)); geo.computeVertexNormals();
    const group = new THREE.Group(); group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true, roughness: .95})));
    // Road ribbon along the true road, 6 m wide, laid on the same heights.
    const pts = []; for (let k = 1; k < j.road.length; k++) { const [a, b] = [j.road[k - 1], j.road[k]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * STAGE / 8)); for (let t = 0; t < n; t++) pts.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]); }
    if (j.road.length) pts.push(j.road.at(-1));
    const verts = [], idx = [];
    pts.forEach((p, k) => { const q = pts[Math.min(k + 1, pts.length - 1)], r = pts[Math.max(k - 1, 0)], dx = q[0] - r[0], dy = q[1] - r[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * 3, nz = dx / l * 3, wx = (p[0] - cx) * STAGE, wz = (p[1] - cy) * STAGE;
      for (const s of [-1, 1]) verts.push(wx + nx * s, height(wx + nx * s, wz + nz * s) + .25, wz + nz * s);
      if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k); });
    const road = new THREE.BufferGeometry(); road.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); road.setIndex(idx); road.computeVertexNormals();
    group.add(new THREE.Mesh(road, new THREE.MeshStandardMaterial({color: ROAD_COLOURS[j.roadClass] ?? 0x8f7d5e, roughness: 1, side: THREE.DoubleSide})));
    if (stage) { scene.remove(stage.group); stage.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
    scene.add(group); stage = {cx, cy, height, group, road: pts};
  }

  // Light and weather from the server's hour and the region's weather (no client clock decides the phase).
  function applyLight(s) {
    const h = s.light.hour + .5, elev = Math.sin((h - 6) / 12 * Math.PI) * 62, az = 90 + (h - 6) / 12 * 180;
    const dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(az));
    const u = sky.material.uniforms; u.sunPosition.value.copy(dir); u.turbidity.value = 6; u.rayleigh.value = s.light.phase === 'evening' || s.light.phase === 'dawn' ? 3 : 1.5;
    sun.position.copy(dir).multiplyScalar(500); sun.intensity = Math.max(.05, Math.sin(Math.max(0, elev) * Math.PI / 180) * 2.4);
    renderer.toneMappingExposure = s.light.phase === 'night' ? .25 : .55;
    const w = s.weather.condition, murky = {rain: 650, storm: 380, fog: 220, snow: 420}[w];
    scene.fog = murky ? new THREE.Fog(w === 'snow' ? 0xd8dde2 : 0x8a9096, 40, murky) : new THREE.Fog(0xb9c6cf, 600, 2400);
  }

  // Where the party is now: the last server position, advanced along the real road at the server's own leg rate.
  function partyNow() {
    const s = snap.scene, j = s.journey; let wx = (j.x - stage.cx) * STAGE, wz = (j.y - stage.cy) * STAGE;
    const m = j.motion; if (!m || !(m.t1 > m.t0)) return {wx, wz, heading: j.heading};
    const seg = m.segment.map(toCanon); let len = 0; for (let k = 1; k < seg.length; k++) len += Math.hypot(seg[k][0] - seg[k - 1][0], seg[k][1] - seg[k - 1][1]);
    const elapsed = Math.min(Date.now() - snap.at, m.t1 - (s.serverNow ?? snap.at)), go = Math.max(0, elapsed) * len / (m.t1 - m.t0) * STAGE;
    const r = stage.road; let best = 0, bd = Infinity; r.forEach((p, k) => { const d = Math.hypot((p[0] - stage.cx) * STAGE - wx, (p[1] - stage.cy) * STAGE - wz); if (d < bd) { bd = d; best = k; } });
    let left = go, heading = j.heading;
    for (let k = best; k < r.length - 1 && left > 0; k++) { const ax = (r[k][0] - stage.cx) * STAGE, az = (r[k][1] - stage.cy) * STAGE, bx = (r[k + 1][0] - stage.cx) * STAGE, bz = (r[k + 1][1] - stage.cy) * STAGE, d = Math.hypot(bx - wx, bz - wz); heading = Math.atan2(bz - az, bx - ax) * 180 / Math.PI; if (d >= left) { wx += (bx - wx) * left / d; wz += (bz - wz) * left / d; left = 0; } else { wx = bx; wz = bz; left -= d; } }
    return {wx, wz, heading};
  }

  function refreshStrip() { const s = snap.scene, j = s.journey; $('where').textContent = (j.regionName ?? '') + (j.destinationName ? ' → ' + j.destinationName : ''); $('progress').textContent = 'Progress ' + (j.progress * 100).toFixed(1) + '% (server) · ' + s.light.phase + ' · ' + s.weather.condition + ' · ' + (j.roadClass ?? 'road'); }
  buildStage(snap.scene); applyLight(snap.scene); refreshStrip();
  setInterval(async () => { try { const next = await fetchScene(); if (!next.scene.travelling) { note('Journey ended.'); return; } snap = next; stats.scene = next.scene; const j = next.scene.journey; const sc = next.scene.presentation?.stageMetresPerUnit ?? 200; if (Math.hypot(j.x - stage.cx, j.y - stage.cy) > 1.5 || Math.abs(sc / STAGE - 1) > .25) buildStage(next.scene); applyLight(next.scene); refreshStrip(); } catch {} }, POLL_MS);

  const camPos = new THREE.Vector3(), look = new THREE.Vector3(); let running = !document.hidden, frames = 0, since = performance.now(), first = true;
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) requestAnimationFrame(frame); });
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  function frame(t) {
    if (!running) return;
    const p = partyNow(), y = stage.height(p.wx, p.wz), a = p.heading * Math.PI / 180;
    const pres = snap.scene.presentation, bob = pres?.moving ? Math.abs(Math.sin(t / 1000 * Math.PI * 1.8 * (pres.animationRate || 1))) * .08 : 0; // stand-in gait cadence
    party.position.set(p.wx, y + 1.15 + bob, p.wz);
    const want = new THREE.Vector3(p.wx - Math.cos(a) * 16, 0, p.wz - Math.sin(a) * 16); want.y = Math.max(stage.height(want.x, want.z), y) + 6.5;
    if (first) { camPos.copy(want); first = false; } else camPos.lerp(want, .06);
    camera.position.copy(camPos); look.set(p.wx, y + 1.6, p.wz); camera.lookAt(look);
    renderer.render(scene, camera);
    frames++; stats.frames++; if (t - since >= 2000) { stats.fps = Math.round(frames * 1000 / (t - since) * 10) / 10; frames = 0; since = t; stats.triangles = renderer.info.render.triangles; stats.calls = renderer.info.render.calls; $('stats').textContent = stats.fps + ' fps · ' + stats.triangles + ' tris · ' + stats.calls + ' calls'; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
main().catch(e => note('Travel scene failed: ' + e.message));
