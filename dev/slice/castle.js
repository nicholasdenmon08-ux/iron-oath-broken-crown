// Pilot #10: Castle Delmont from the ground, DEV ONLY and PROVISIONAL. One location, one PROCEDURAL Blender model
// (tools/blender/pilot10_castle.py, built from the canonical settlement footprint: curtain, towers, gates, the keep and
// its door; served by the dev-only /dev/slice/pilot10/model route), walked approach -> gate -> courtyard -> great hall
// -> conversation -> out through the gate. Server truth: whether you are at Castle Delmont (/settlement), who is in
// the keep (/settlement-interior, the game's own interior view: going in is a read, it takes no time), the weather and
// day (/state), and every word of a conversation (/tavern-conversation: the game's access, consent, minors and
// once-a-day rules). Presentation: the model, the cameras, the sky. Nothing else is sent. Closing the page changes nothing.
// Query: ?tier=mobile|standard|high  &station=<id>  &build=<commit>
import {loadThree} from '/dev/three-loader.js';
import * as K from '/dev/slice/castle-core.js';
import * as C from '/dev/slice/slice-core.js';

const q = new URLSearchParams(location.search), $ = id => document.getElementById(id);
const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches;
const TIER = C.chooseTier({query: location.search, coarse, ua: navigator.userAgent, mobileHint: navigator.userAgentData?.mobile ?? null, memory: navigator.deviceMemory ?? null, cores: navigator.hardwareConcurrency ?? null}).name;
if (location.hash.startsWith('#t=')) { localStorage.setItem('token', decodeURIComponent(location.hash.slice(3))); history.replaceState(null, '', location.pathname + location.search); }
const token = localStorage.getItem('token');
const api = async (path, body) => { const r = await fetch(path, {method: body ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'}); const d = await r.json().catch(() => null); if (!r.ok) throw Error(d?.error ?? path.split('?')[0] + ' ' + r.status); return d; };
const pilot = globalThis.__pilot = {pilot: K.PILOT, provisional: K.PROVISIONAL, tier: TIER, log: [], timings: {}, ready: null, error: null};
document.body.classList.toggle('compact', TIER === 'mobile' || innerWidth <= 640);
const S = {step: 'approach', people: [], interior: null, dialogue: null, busy: false, settlement: null, state: null};
pilot.ready = main().catch(e => { pilot.error = String(e?.message ?? e); $('note').hidden = false; $('note').textContent = 'Pilot failed: ' + pilot.error; throw e; });

async function main() {
  if (!token) throw Error('sign in on the main page first; this dev page reuses that session');
  const T0 = performance.now(), threeP = loadThree({addons: ['gltf']});
  const [settlement, state, info, models] = await Promise.all([api('/settlement?place=' + K.PLACE), api('/state').catch(() => null), api('/dev/slice/pilot10/info'), api('/dev/slice/models').catch(() => ({models: []}))]);
  S.settlement = settlement; S.state = state; pilot.model = info; pilot.timings.data = Math.round(performance.now() - T0);
  if (!settlement?.viewer?.present) throw Error('you are not at ' + (settlement?.place?.name ?? 'Castle Delmont') + ': travel there in the game first (this page shows only where you are)');
  const loaded = await threeP; if (loaded.tier !== 'three') throw Error('3D unavailable here (' + loaded.reason + '); the game\u2019s own settlement view is the fallback');
  const THREE = loaded.THREE, {GLTFLoader} = loaded.addons.gltf; pilot.timings.three = Math.round(performance.now() - T0);
  const SkeletonUtils = await import('/vendor/three/addons/utils/SkeletonUtils.js');
  const canvas = $('view'), renderer = new THREE.WebGLRenderer({canvas, antialias: TIER !== 'mobile', powerPreference: 'high-performance', preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, TIER === 'mobile' ? 1.5 : 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = TIER !== 'mobile'; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .1, 3000);
  // ---- sky: a gradient dome on every tier (castle-core skyColours: the server's weather and phase, never black) ----
  const wx = state?.region?.weather ?? state?.weather ?? {}, phase = state?.light?.phase ?? state?.phase ?? 'day', SK = K.skyColours(wx.condition, phase);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 12), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, uniforms: {top: {value: new THREE.Color(SK.top)}, hor: {value: new THREE.Color(SK.horizon)}},
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 top, hor; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.6, 0., 1.); gl_FragColor = vec4(mix(hor, top, pow(h, .7)), 1.); }'}));
  world.add(dome); world.fog = new THREE.Fog(new THREE.Color(SK.fog), 140, 900);
  const hemi = new THREE.HemisphereLight(0xdfe8f2, 0x4a4030, 1.6 * SK.light), sun = new THREE.DirectionalLight(0xfff0d8, 2.6 * SK.light); sun.position.set(-60, 90, 70); sun.castShadow = TIER !== 'mobile';
  Object.assign(sun.shadow.camera, {left: -80, right: 80, top: 80, bottom: -80, far: 300}); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; world.add(hemi, sun, sun.target); sun.target.position.set(0, 0, -26);
  const outer = new THREE.Mesh(new THREE.CircleGeometry(1400, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({color: 0x4f5a34, roughness: 1})); outer.position.y = -.3; world.add(outer);
  // ---- the model and the CC0 carriers it is painted with (the GLB carries no images) ----
  const gltf = new GLTFLoader(), T1 = performance.now(), g = await gltf.loadAsync('/dev/slice/pilot10/model'); pilot.timings.model = Math.round(performance.now() - T1);
  const root = g.scene; world.add(root);
  const carrier = async id => { const m = models.models.find(x => x.id === id); if (!m) return null; const o = await gltf.loadAsync(m.url).catch(() => null); let mat = null; o?.scene.traverse(x => { if (x.isMesh && !mat) mat = x.material; }); return mat; };
  const stoneId = TIER === 'mobile' ? C.CASTLE_STONE.mobileSet : C.CASTLE_STONE.set;
  const [stone, cobble, dirt] = await Promise.all([carrier(stoneId), carrier('slice:polyhaven:cobblestone_floor_08'), carrier('slice:polyhaven:dirt_floor')]);
  const paint = {stone, flagstone: stone, cobble, dirt}; pilot.materials = Object.fromEntries(Object.entries(paint).map(([k, v]) => [k, !!v?.map]));
  // the Delmont arms on the banners (the GLB carries no images): C.bannerPlan(C.DELMONT_ARMS), argent and sable, fess, crescent
  const bannerTex = (() => { const w = 128, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), P0 = C.bannerPlan(C.DELMONT_ARMS, w, h);
    x.fillStyle = P0.field; x.fillRect(0, 0, w, h); if (P0.fess) { x.fillStyle = P0.fess.colour; x.fillRect(0, P0.fess.y, w, P0.fess.h); }
    if (P0.charge) { x.fillStyle = P0.charge.colour; x.beginPath(); x.arc(P0.charge.cx, P0.charge.cy, P0.charge.r, 0, Math.PI * 2); x.fill(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(P0.charge.cx + P0.charge.r * .38, P0.charge.cy - P0.charge.r * .12, P0.charge.r * .78, 0, Math.PI * 2); x.fill();
      x.globalCompositeOperation = 'destination-over'; x.fillStyle = P0.field; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; return t; })();
  pilot.heraldry = {house: C.DELMONT_ARMS.house, division: C.DELMONT_ARMS.division, charge: C.DELMONT_ARMS.charge};
  const anchors = {}, colliders = [];
  root.traverse(o => {
    if (/^ANCHOR_/.test(o.name)) { o.updateWorldMatrix(true, false); const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); anchors[o.name.slice(7)] = [p.x, p.y, p.z]; }
    if (/^COL_/.test(o.name)) { o.visible = false; colliders.push(o.name.slice(4)); }
    if (o.isMesh && o.visible) {
      o.castShadow = o.receiveShadow = TIER !== 'mobile';
      const src = paint[o.material?.name]; if (src?.map) { const m = o.material.clone(); for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) if (src[k]) { m[k] = src[k]; m[k].wrapS = m[k].wrapT = THREE.RepeatWrapping; } m.color.set(0xffffff); m.roughness = 1; if (o.material.name === 'flagstone') m.color.set(0xb8b0a4); o.material = m; }
      if (o.material?.name === 'delmont_banner') { o.material = new THREE.MeshStandardMaterial({map: bannerTex, roughness: .9, side: THREE.DoubleSide}); }
      if (o.material?.name === 'hearth_fire') { o.material.side = THREE.DoubleSide; if (o.material.name === 'hearth_fire') o.material.emissiveIntensity = 3; }
    } });
  pilot.anchors = Object.keys(anchors).sort(); pilot.colliders = colliders.length;
  // interior light: the hearth and the windows (the GLB carries no lights)
  if (anchors.hall_hearth) { const L = new THREE.PointLight(0xffa860, 40, 18, 1.6); L.position.set(anchors.hall_hearth[0] - 1.4, anchors.hall_hearth[1] + 1.2, anchors.hall_hearth[2]); world.add(L); }
  if (anchors.hall_dais) for (const dz of [0, 5, 10]) { const L = new THREE.PointLight(0xffe2c0, 22, 14, 1.4); L.position.set(anchors.hall_dais[0], anchors.hall_dais[1] + 6, anchors.hall_dais[2] + dz); world.add(L); }
  // ---- people in the hall: the interior view's occupants (K.hallPeople), System G6 bodies by C.crowdPreset ----
  const figGroup = new THREE.Group(); world.add(figGroup); const figures = new Map(), mixers = [];
  const byId = new Map(models.models.map(m => [m.id, m]));
  async function figure(person) {
    const cp = C.crowdPreset({...person, role: person.role ?? ''}), wid = C.walkBodyId(cp.id), id = byId.has(wid) ? wid : byId.has(cp.id) ? cp.id : null;
    let o = null; if (id) { const gl = await gltf.loadAsync(byId.get(id).url).catch(() => null); if (gl) { o = SkeletonUtils.clone(gl.scene); const idle = gl.animations.find(c => /(^|[_|])idle$/i.test(c.name)) ?? gl.animations.find(c => /idle/i.test(c.name)); if (idle) { const mx = new THREE.AnimationMixer(o); mx.clipAction(idle).play(); mixers.push(mx); } o.traverse(m => { if (m.userData?.io_slot === 'weapon_r') m.visible = false; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } }); const b = new THREE.Box3().setFromObject(o), h = b.max.y - b.min.y; if (h > 0) o.scale.multiplyScalar(1.74 / h); } }
    if (!o) { o = new THREE.Mesh(new THREE.CapsuleGeometry(.25, 1.2, 4, 8), new THREE.MeshStandardMaterial({color: 0x7a6f8a})); o.position.y = .85; const w = new THREE.Group(); w.add(o); o = w; }
    return {root: o, body: id ?? 'mannequin', preset: cp.gender + ' ' + cp.preset, figureSource: cp.figureSource};
  }
  async function syncHall() {
    for (const [k, f] of figures) if (!S.people.some(p => p.key === k)) { figGroup.remove(f.root); figures.delete(k); }
    for (const p of S.people) { if (figures.has(p.key) || !anchors.hall_dais) continue; const f = await figure(p); const [ax, ay, az] = anchors.hall_dais, [dx, dz] = K.HALL_SLOTS[p.slot % K.HALL_SLOTS.length];
      f.root.position.set(ax + dx, ay, az + dz); f.root.rotation.y = 0; figures.set(p.key, f); figGroup.add(f.root); }
    pilot.figures = [...figures.entries()].map(([k, f]) => ({key: k, body: f.body, preset: f.preset, figureSource: f.figureSource}));
  }
  // ---- cameras and the walk ----
  let camFrom = null, camTo = null, camT = 1;
  function goStation(id, now = false) { const s = K.stationFor(id, anchors); if (!s) throw Error('no station ' + id + ' (missing anchors)');
    const cur = {pos: camera.position.toArray(), look: camLook.toArray(), fov: camera.fov}; camFrom = now ? s : cur; camTo = s; camT = now ? 1 : 0; if (now) applyCam(s, 1); pilot.station = id; return s; }
  const camLook = new THREE.Vector3(); function applyCam(s, t) { const e = t * t * (3 - 2 * t), lerp = (a, b) => a.map((v, i) => v + (b[i] - v) * e);
    camera.position.fromArray(lerp(camFrom.pos, camTo.pos)); camLook.fromArray(lerp(camFrom.look, camTo.look)); camera.fov = camFrom.fov + (camTo.fov - camFrom.fov) * e; camera.updateProjectionMatrix(); camera.lookAt(camLook);
    const inside = !!camTo.interior && t > .5; world.fog.far = inside ? 2000 : 900; }
  async function advance(to) {
    const step = K.stepOf(to); if (!step) throw Error('unknown step ' + to);
    if (to === 'hall') { // the game's own interior view: refused if you are not there, and says who is inside
      try { S.interior = await api('/settlement-interior?place=' + K.PLACE + '&building=' + encodeURIComponent(K.KEEP)); }
      catch (e) { S.interior = null; S.dialogue = {who: 'The keep', lines: ['The game refused: ' + e.message]}; render(); return pilot.status(); }
      S.people = K.hallPeople(S.interior); await syncHall();
    } else if (S.step === 'hall') { S.people = []; S.dialogue = null; await syncHall(); }
    S.step = to; goStation(to); pilot.log.push({step: to, at: Date.now()}); render(); return pilot.status();
  }
  async function talk(person) {
    if (S.busy) return S.dialogue; S.busy = true; const a = C.actionFor(person, 'approach'); S.dialogue = {who: person.label, key: person.key, lines: ['\u2026'], pending: true}; render();
    try { const out = await api(a.route, a.body), res = out?.result ?? out; S.dialogue = {who: person.label, key: person.key, route: a.route, lines: res?.dialogue?.length ? res.dialogue : res?.lines?.length ? res.lines : [res?.text ?? res?.message ?? 'They have nothing to say.']}; }
    catch (e) { S.dialogue = {who: person.label, key: person.key, route: a.route, lines: ['The game refused: ' + e.message]}; }
    finally { S.busy = false; }
    pilot.log.push({talk: person.key, route: a.route}); const f = figures.get(person.key); if (f) { const p = f.root.position; camFrom = {pos: camera.position.toArray(), look: camLook.toArray(), fov: camera.fov}; camTo = {pos: [p.x + 1.2, p.y + 1.7, p.z + 3.2], look: [p.x, p.y + 1.45, p.z], fov: 38, interior: true}; camT = 0; }
    render(); return S.dialogue;
  }
  // ---- the panel: where you are, the way on, and (in the hall) who is there ----
  function render() {
    const box = $('people'); box.replaceChildren(); const st = K.stepOf(S.step);
    const h = document.createElement('b'); h.textContent = (S.settlement.place?.name ?? 'Castle Delmont') + ' \u2014 ' + st.label; box.append(h);
    if (S.step === 'hall') { const n = document.createElement('p'); n.textContent = S.people.length ? 'In the hall now (the game\u2019s interior view):' : 'Nobody is in the hall at this hour.' + (S.interior?.expected?.length ? ' ' + S.interior.expected.map(x => x.text ?? x.name ?? '').filter(Boolean).slice(0, 2).join(' ') : ''); box.append(n);
      for (const p of S.people) { const row = document.createElement('div'); row.className = 'person'; row.dataset.key = p.key; const t = document.createElement('span'); t.textContent = p.label; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Speak with'; b.disabled = S.busy; b.onclick = () => talk(p); row.append(t, b); box.append(row); } }
    if (S.dialogue) { const d = document.createElement('div'); d.className = 'dialogue' + (S.dialogue.pending ? ' pending' : ''); const w = document.createElement('i'); w.textContent = S.dialogue.who; d.append(w); for (const l of S.dialogue.lines) { const p = document.createElement('p'); p.textContent = l; d.append(p); } box.append(d); }
    const nav = document.createElement('div'); nav.className = 'person';
    if (st.next) { const b = document.createElement('button'); b.type = 'button'; b.id = 'go'; b.textContent = st.go; b.onclick = () => advance(st.next); nav.append(b); }
    else { const a = document.createElement('a'); a.href = '/'; a.id = 'back'; a.textContent = 'Return to the game (atlas)'; a.className = 'btn'; nav.append(a); const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Walk back in'; b.onclick = () => advance('gate'); nav.append(b); }
    box.append(nav); stamp();
  }
  function stamp() {
    $('what').textContent = `Pilot #10 \u00b7 Castle Delmont \u00b7 PROCEDURAL Blender model (not AI-reconstructed) \u00b7 ${TIER} \u00b7 ${pilot.station ?? ''}`;
    $('short').hidden = false; $('short').textContent = `\u00b7 ${S.step} \u00b7 ${TIER}`;
    $('truth').textContent = `server: day ${S.state?.day ?? '?'} \u00b7 ${wx.condition ?? '?'}/${wx.season ?? '?'} \u00b7 at ${S.settlement.place?.name} (${S.settlement.viewer?.present ? 'present' : 'away'}) \u00b7 sky ${SK.top}`;
  }
  // ---- loop ----
  const times = []; let last = performance.now(), frameWaiters = [];
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); } addEventListener('resize', resize); resize();
  function frame(t) { const dt = Math.min(.1, (t - last) / 1000); times.push(t - last); if (times.length > 600) times.shift(); last = t;
    if (camT < 1) { camT = Math.min(1, camT + dt / 1.4); applyCam(camTo, camT); } for (const m of mixers) m.update(dt);
    dome.position.copy(camera.position); renderer.info.reset(); renderer.render(world, camera); const w = frameWaiters; frameWaiters = []; w.forEach(r => r()); requestAnimationFrame(frame); }
  const frames = n => new Promise(r => { let k = 0; const tick = () => { if (++k >= n) r(); else frameWaiters.push(tick); }; frameWaiters.push(tick); });
  goStation(q.get('station') ?? 'approach', true); render(); requestAnimationFrame(frame); await frames(3);
  pilot.timings.firstFrame = Math.round(performance.now() - T0); $('veil').hidden = true;
  $('credits').textContent = 'Model: procedural (Iron Oath, pilot #10) \u00b7 textures CC0: Poly Haven castle_wall_slates, cobblestone_floor_08, dirt_floor \u00b7 figures CC0: System G6';
  // ---- the capture/test surface ----
  pilot.advance = advance; pilot.talk = key => { const p = S.people.find(x => x.key === key); if (!p) throw Error('not in the hall: ' + key); return talk(p); };
  pilot.people = () => S.people.map(p => ({key: p.key, label: p.label}));
  pilot.station = q.get('station') ?? 'approach'; pilot.view = async id => { goStation(id, true); await frames(20); return id; };
  pilot.clean = (on = true) => document.body.classList.toggle('clean', !!on);
  pilot.frames = frames;
  pilot.measure = async (n = 240) => { times.length = 0; await frames(n); return C.frameStats(times, 60); };
  pilot.status = () => ({step: S.step, station: pilot.station, people: S.people.length, interior: S.interior ? {building: S.interior.building, occupants: S.interior.occupants.length} : null, dialogue: S.dialogue, figures: pilot.figures ?? [], calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, sky: SK, weather: wx.condition ?? null, day: S.state?.day ?? null});
  return pilot.status();
}
