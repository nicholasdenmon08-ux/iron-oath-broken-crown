// KNIGHT REALISM & CINEMATIC WORLD BENCHMARK — ROUND 144 (DEV ONLY, PROVISIONAL)
// - delmont_knight_realistic.glb (rigged, normal-baked Gothic fluted steel plate Delmont knight)
// - delmont_horse_realistic.glb  (CC0 anatomical horse + draped heraldic caparison, curved reins, SaddleSeat)
// - delmont_gatehouse.glb        (29.5k-tri Gothic Castle Delmont gatehouse, twin drum towers)
// - delmont_royal_bridge.glb     (beveled stone-paved arched bridge + GLSL animated river)
// - delmont_gothic_hall.glb      (batched 14-draw vaulted Gothic hall matching ref 011 w/ seated knights)
// - Poly Haven CC0 vegetation LODs (fir_sapling, shrub_01, dead_tree_trunk_02, rock_moss_set_01, pine_roots, boulder_01)
// - Bone-driven standing / mounted / seated knight poses + terrain elevation + curved dirt lane + mist planes
// - Safe read-only wiring to /state, /wardrobe, /settlement, and /tavern-conversation when signed in

const $ = id => document.getElementById(id);
const BENCH_BASE = '/dev/slice/benchmark-asset/';
const LOD_BASE = '/dev/slice/polyhaven-lod/';
const MODEL_BASE = '/dev/slice/models';
const token = localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';

const MOODS = [
  {id: 'night', label: 'Night Steel-Blue', zenith: 0x0b1526, horizon: 0x2a415e, fog: 0x1a2c42, fogDensity: 0.0092, sun: 0x94b8e2, sunInt: 1.22, sunPos: [-24, 30, 18], hemiSky: 0x5276a0, hemiGround: 0x141a24, hemiInt: 0.96, rim: 0x79a6d8, rimInt: 1.0, fireMult: 1.48, exp: 1.14},
  {id: 'dusk',  label: 'Dusk',             zenith: 0x1c2e47, horizon: 0xc28a62, fog: 0x5c616e, fogDensity: 0.0082, sun: 0xf0be86, sunInt: 1.45, sunPos: [30, 16, 22],  hemiSky: 0x7f96b3, hemiGround: 0x26221e, hemiInt: 0.85, rim: 0x5c7ea8, rimInt: 0.65, fireMult: 1.2, exp: 1.05},
  {id: 'day',   label: 'Day Overcast',     zenith: 0x3b5878, horizon: 0x9aaec0, fog: 0x8b9dad, fogDensity: 0.0066, sun: 0xedf2f7, sunInt: 1.65, sunPos: [26, 38, 24],  hemiSky: 0xcad8e8, hemiGround: 0x3a4034, hemiInt: 1.05, rim: 0x8fb0d4, rimInt: 0.45, fireMult: 0.55, exp: 0.96},
  {id: 'dawn',  label: 'Dawn Mist',        zenith: 0x2d4868, horizon: 0xdba982, fog: 0x7e8592, fogDensity: 0.0105, sun: 0xf2cfa2, sunInt: 1.35, sunPos: [-28, 14, -18], hemiSky: 0x9cb4d0, hemiGround: 0x282622, hemiInt: 0.92, rim: 0x7898c0, rimInt: 0.6, fireMult: 0.95, exp: 1.02},
];

let moodIdx = 0;
let activeCam = 'approach';
let activeZone = 'exterior';
let mounted = false;
let yawOffset = 0, pitch = 0.22, zoomDelta = 0;
const player = {x: 0, z: 22.0, yaw: Math.PI};
const horse = {x: -2.4, z: 21.0, yaw: Math.PI};
const keys = {w: false, s: false, a: false, d: false, shift: false};
const authState = {signedIn: false, playerName: 'Ser Rowan of Delmont', settlement: null, wardrobe: null};

function toast(msg) {
  const el = $('statusToast');
  if (el) el.textContent = msg;
}

// Deterministic terrain elevation: flat along royal highway & castle courtyard, gentle hills in woods, channel at z in [30.2, 41.8]
function terrainHeight(x, z) {
  if (z > 30.2 && z < 41.8) return -1.55;
  const distRoad = Math.max(0, Math.abs(x) - 4.8);
  const roadFade = Math.min(1, distRoad / 9.0);
  const castleFlat = z < 8.5 ? Math.max(0, Math.min(1, (Math.abs(x) - 18) / 14)) : 1.0;
  const riverFade = Math.min(1, Math.max(0, Math.abs(z - 36) - 6.0) / 5.5);
  const hills =
    Math.sin(x * 0.085 + 0.6) * Math.cos(z * 0.065) * 1.65 +
    Math.sin(x * 0.04 - z * 0.045) * 1.1 +
    Math.max(0, Math.abs(x) - 14) * 0.045;
  return -0.02 + Math.max(-0.25, hills) * roadFade * castleFlat * riverFade;
}

async function fetchAuthContext() {
  const chip = $('authChip');
  if (!token) {
    if (chip) chip.textContent = 'Guest preview (read-only)';
    return;
  }
  const hdr = {headers: {Authorization: 'Bearer ' + token}};
  const get = async url => { try { const r = await fetch(url, hdr); return r.ok ? await r.json() : null; } catch { return null; } };
  const [st, wd, sm] = await Promise.all([get('/state'), get('/wardrobe'), get('/settlement')]);
  authState.signedIn = !!st;
  if (st?.me?.name) authState.playerName = st.me.name;
  authState.wardrobe = wd;
  authState.settlement = sm;
  if (chip) {
    const eq = wd?.equipped ? Object.keys(wd.equipped).length : 0;
    const pop = sm?.population ?? sm?.settlement?.population;
    chip.textContent = st
      ? `${authState.playerName}${eq ? ` · ${eq} equipped` : ''}${pop ? ` · Delmont pop ${pop}` : ''}`
      : 'Preview (fixture)';
  }
}

async function openInteraction() {
  const dlg = $('npcDialog');
  if (!dlg) return;
  const isHall = activeZone === 'hall';
  $('npcName').textContent = isHall ? 'Castellan of Delmont' : 'Gatehouse Sergeant';
  $('npcRole').textContent = isHall ? 'Great Hall Dais · Live contract check' : 'Royal Road Approach · Castle Delmont';
  let body = isHall
    ? '“The hearth burns against the mist, my lord. The council chairs are set beneath the lancets.”'
    : '“The stone highway is clear south across the arched bridge. Press M to mount your destrier.”';
  if (authState.signedIn) {
    try {
      const r = await fetch('/tavern-conversation', {headers: {Authorization: 'Bearer ' + token}});
      if (r.ok) {
        const data = await r.json();
        const line = data?.greeting || data?.dialogue || data?.lines?.[0]?.text;
        if (line) body = `“${line}”`;
      }
    } catch { /* fall back to local canon line */ }
    if (authState.settlement?.name) body += ` (${authState.settlement.name} household connected.)`;
  } else {
    body += ' [Read-only preview — sign in to connect live /state, /wardrobe & /settlement.]';
  }
  $('npcBody').textContent = body;
  dlg.classList.add('open');
}

// Snapshot rest bone quaternions and apply deterministic standing | mounted | seated poses
function captureRigPose(root) {
  const bones = {};
  root.traverse(o => {
    if (o.isBone && !bones[o.name]) bones[o.name] = {bone: o, rest: o.quaternion.clone()};
  });
  return bones;
}

function applyKnightPose(THREE, bones, mode) {
  if (!bones) return;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const setBone = (name, rx, ry, rz) => {
    const entry = bones[name];
    if (!entry) return;
    e.set(rx, ry, rz, 'XYZ');
    q.setFromEuler(e);
    entry.bone.quaternion.copy(entry.rest).multiply(q);
  };
  // Reset all bones to rest first
  for (const name of Object.keys(bones)) bones[name].bone.quaternion.copy(bones[name].rest);
  if (mode === 'mounted') {
    // Straddle warhorse barrel: thighs down/outward, lower legs reaching toward stirrups, arms holding reins
    setBone('leg_upper_L', -0.58, 0.0,  0.54);
    setBone('leg_upper_R', -0.58, 0.0, -0.54);
    setBone('leg_lower_L',  0.72, 0.0,  0.0);
    setBone('leg_lower_R',  0.72, 0.0,  0.0);
    setBone('torso',        0.06, 0.0,  0.0);
    setBone('arm_upper_L', -0.44, 0.0,  0.14);
    setBone('arm_upper_R', -0.44, 0.0, -0.14);
    setBone('arm_lower_L', -0.78, 0.0,  0.0);
    setBone('arm_lower_R', -0.78, 0.0,  0.0);
  } else if (mode === 'seated') {
    // Seated cleanly in high-back Gothic chair: thighs horizontal forward, shins straight down, hands resting near lap
    setBone('leg_upper_L', -1.48, 0.0,  0.14);
    setBone('leg_upper_R', -1.48, 0.0, -0.14);
    setBone('leg_lower_L',  1.45, 0.0,  0.0);
    setBone('leg_lower_R',  1.45, 0.0,  0.0);
    setBone('torso',       -0.06, 0.0,  0.0);
    setBone('arm_upper_L', -0.32, 0.0,  0.12);
    setBone('arm_upper_R', -0.32, 0.0, -0.12);
    setBone('arm_lower_L', -0.92, 0.0,  0.0);
    setBone('arm_lower_R', -0.92, 0.0,  0.0);
  }
}

async function boot() {
  fetchAuthContext();
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, sliceManifest] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch(MODEL_BASE, token ? {headers: {Authorization: 'Bearer ' + token}} : {}).then(r => r.ok ? r.json() : {models: []}).catch(() => ({models: []})),
  ]);

  const byId = new Map((sliceManifest.models ?? []).map(m => [m.id, m]));
  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MOODS[0].exp;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(MOODS[0].fog);
  scene.fog = new THREE.FogExp2(MOODS[0].fog, MOODS[0].fogDensity);

  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.08, 280);

  // Atmospheric gradient sky dome
  const skyUniforms = {
    uZenith: {value: new THREE.Color(MOODS[0].zenith)},
    uHorizon: {value: new THREE.Color(MOODS[0].horizon)},
  };
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(220, 28, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.0); }',
      fragmentShader: 'uniform vec3 uZenith, uHorizon; varying vec3 vW; void main(){ float h = clamp(normalize(vW).y * 1.4, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uZenith, pow(h, 0.62)), 1.0); }',
    }),
  ));

  const hemi = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGround, MOODS[0].hemiInt);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(MOODS[0].sun, MOODS[0].sunInt);
  sun.position.set(...MOODS[0].sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 140;
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(MOODS[0].rim, MOODS[0].rimInt);
  rim.position.set(22, 18, -28);
  scene.add(rim);

  const extGroup = new THREE.Group(); scene.add(extGroup);
  const hallGroup = new THREE.Group(); hallGroup.visible = false; scene.add(hallGroup);

  const loader = new GLTFLoader();
  if (token) loader.setRequestHeader({Authorization: 'Bearer ' + token});
  const loadUrl = async url => {
    try { return await loader.loadAsync(url); } catch (e) { console.warn('Asset skipped:', url, e?.message); return null; }
  };
  const extractMap = async id => {
    const rec = byId.get(id); if (!rec) return null;
    const g = await loadUrl(rec.url); if (!g) return null;
    let map = null;
    g.scene.traverse(o => { if (!map && o?.isMesh && o.material?.map) map = o.material.map; });
    if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return map;
  };

  $('zoneLabel').textContent = 'Loading Gothic knight, warhorse, Poly Haven forest & Great Hall…';
  const [
    knightGltf, horseGltf, fallbackHorseGltf, gateGltf, bridgeGltf, hallGltf,
    firGltf, shrubGltf, deadTrunkGltf, mossRockGltf, boulderGltf, rootsGltf,
    cobbleMap, dirtMap, stoneMap,
  ] = await Promise.all([
    loadUrl(BENCH_BASE + 'delmont_knight_realistic.glb'),
    loadUrl(BENCH_BASE + 'delmont_horse_realistic.glb'),
    byId.get('slice:quaternius-horse:quaternius_horse') ? loadUrl(byId.get('slice:quaternius-horse:quaternius_horse').url) : null,
    loadUrl(BENCH_BASE + 'delmont_gatehouse.glb'),
    loadUrl(BENCH_BASE + 'delmont_royal_bridge.glb'),
    loadUrl(BENCH_BASE + 'delmont_gothic_hall.glb'),
    loadUrl(LOD_BASE + 'fir_sapling_lod_phone.glb'),
    loadUrl(LOD_BASE + 'shrub_01_lod_phone.glb'),
    loadUrl(LOD_BASE + 'dead_tree_trunk_02_lod_phone.glb'),
    loadUrl(LOD_BASE + 'rock_moss_set_01_lod_phone.glb'),
    loadUrl(LOD_BASE + 'boulder_01_lod_phone.glb'),
    loadUrl(LOD_BASE + 'pine_roots_lod_phone.glb'),
    extractMap('slice:polyhaven:cobblestone_floor_08'),
    extractMap('slice:polyhaven:dirt_floor'),
    extractMap('slice:polyhaven:castle_wall_slates'),
  ]);

  if (cobbleMap) cobbleMap.repeat.set(3, 28);
  if (dirtMap) dirtMap.repeat.set(22, 22);
  if (stoneMap) stoneMap.repeat.set(4, 4);

  // --- SCULPTED TERRAIN (split around real river channel z in [30.2, 41.8]) ---
  const meadowMat = new THREE.MeshStandardMaterial({
    color: dirtMap ? 0x52624a : 0x2d3a2c, map: dirtMap ?? null, roughness: 0.95, metalness: 0.02,
  });
  const makeBank = (centerZ, depthZ) => {
    const geo = new THREE.PlaneGeometry(200, depthZ, 44, 22);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vz = pos.getZ(i) + centerZ;
      pos.setY(i, terrainHeight(vx, vz));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, meadowMat);
    mesh.position.set(0, 0, centerZ);
    mesh.receiveShadow = true;
    extGroup.add(mesh);
  };
  makeBank(-14.8, 90); // north bank ends at z = 30.2
  makeBank(86.8, 90);  // south bank starts at z = 41.8

  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(200, 16), new THREE.MeshStandardMaterial({color: 0x131d25, roughness: 0.96}));
  riverBed.rotation.x = -Math.PI / 2; riverBed.position.set(0, -1.58, 36); extGroup.add(riverBed);

  // Wide stone-paved royal highway crossing bridge straight to Castle Delmont
  const highwayMat = new THREE.MeshStandardMaterial({
    color: cobbleMap ? 0xc4bfb6 : 0x62666c, map: cobbleMap ?? null, roughness: 0.78, metalness: 0.05,
  });
  const hwyNorth = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 34), highwayMat);
  hwyNorth.rotation.x = -Math.PI / 2; hwyNorth.position.set(0, 0.03, 12.2); hwyNorth.receiveShadow = true; extGroup.add(hwyNorth);
  const hwySouth = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 44), highwayMat);
  hwySouth.rotation.x = -Math.PI / 2; hwySouth.position.set(0, 0.03, 64.5); hwySouth.receiveShadow = true; extGroup.add(hwySouth);

  // Raised stone curbs along royal highway (single InstancedMesh = 1 draw call!)
  const curbGeo = new THREE.BoxGeometry(0.45, 0.16, 1.0);
  const curbMat = new THREE.MeshStandardMaterial({color: 0x52575e, roughness: 0.84});
  const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, 4);
  const cd = new THREE.Object3D();
  let ci = 0;
  for (const sx of [-1, 1]) {
    for (const [z, len] of [[12.2, 34], [64.5, 44]]) {
      cd.position.set(sx * 3.8, 0.06, z); cd.scale.set(1, 1, len); cd.updateMatrix();
      curbInst.setMatrixAt(ci++, cd.matrix);
    }
  }
  curbInst.instanceMatrix.needsUpdate = true; curbInst.receiveShadow = true; extGroup.add(curbInst);

  // Curved terrain-hugging dirt village road ribbon branching eastward (NEVER overlaps riverbank!)
  const makeDirtRibbon = () => {
    const segs = 28, halfW = 1.65;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.6, 0, 20.5),
      new THREE.Vector3(10.5, 0, 18.2),
      new THREE.Vector3(18.5, 0, 14.5),
      new THREE.Vector3(27.5, 0, 12.8),
      new THREE.Vector3(38.0, 0, 14.2),
    ]);
    const pts = curve.getPoints(segs);
    const verts = [], uvs = [], indices = [];
    for (let i = 0; i <= segs; i++) {
      const p = pts[i];
      const tan = curve.getTangent(i / segs);
      const nx = -tan.z, nz = tan.x;
      const w = halfW * (i === 0 ? 1.15 : 1.0);
      for (const s of [-1, 1]) {
        const vx = p.x + nx * w * s, vz = p.z + nz * w * s;
        verts.push(vx, terrainHeight(vx, vz) + 0.055, vz);
        uvs.push(s > 0 ? 1 : 0, (i / segs) * 8);
      }
      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const laneMat = new THREE.MeshStandardMaterial({
      color: dirtMap ? 0x9b866a : 0x5c4c38, map: dirtMap ?? null, roughness: 0.96, side: THREE.DoubleSide,
    });
    const lane = new THREE.Mesh(g, laneMat);
    lane.receiveShadow = true;
    extGroup.add(lane);
  };
  makeDirtRibbon();

  // Animated GLSL water river running east-west beneath the royal stone bridge at z = 36
  const waterUniforms = {uTime: {value: 0}, uDeep: {value: new THREE.Color(0x0f2236)}, uSky: {value: new THREE.Color(MOODS[0].horizon)}};
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 12.6, 48, 8),
    new THREE.ShaderMaterial({
      uniforms: waterUniforms, transparent: true,
      vertexShader: 'uniform float uTime; varying vec2 vUv; void main(){ vUv=uv; vec3 p=position; p.z += sin(p.x*0.35+uTime*1.8)*0.07 + cos(p.y*0.6+uTime*1.2)*0.04; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
      fragmentShader: 'uniform float uTime; uniform vec3 uDeep, uSky; varying vec2 vUv; void main(){ float r = 0.5+0.5*sin(vUv.x*46.0+uTime*2.4+sin(vUv.y*12.0)*2.0); vec3 col = mix(uDeep, uSky*0.9, 0.25 + 0.36*pow(r,3.0)); gl_FragColor = vec4(col, 0.90); }',
    }),
  );
  river.rotation.x = -Math.PI / 2; river.position.set(0, -0.32, 36);
  extGroup.add(river);

  // Subtle drifting atmospheric mist planes across river & woodland flanks
  const mistCv = document.createElement('canvas'); mistCv.width = 256; mistCv.height = 128;
  const mctx = mistCv.getContext('2d');
  const mg = mctx.createRadialGradient(128, 64, 10, 128, 64, 124);
  mg.addColorStop(0, 'rgba(155,184,218,0.18)'); mg.addColorStop(1, 'rgba(155,184,218,0)');
  mctx.fillStyle = mg; mctx.fillRect(0, 0, 256, 128);
  const mistTex = new THREE.CanvasTexture(mistCv);
  const mistMat = new THREE.MeshBasicMaterial({map: mistTex, transparent: true, depthWrite: false, opacity: 0.45});
  const mistPlanes = [];
  for (const [mx, my, mz, mw, mh] of [[-14, 0.9, 36, 26, 6], [14, 0.9, 36, 26, 6], [-18, 1.4, 14, 24, 7], [20, 1.4, 12, 24, 7]]) {
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), mistMat);
    mp.position.set(mx, my, mz); mp.rotation.x = -Math.PI * 0.42; extGroup.add(mp); mistPlanes.push({mp, baseX: mx});
  }

  // --- ROYAL STONE ARCHED BRIDGE ---
  if (bridgeGltf) {
    const br = bridgeGltf.scene;
    br.position.set(0, 0.0, 36);
    br.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    extGroup.add(br);
  }

  // --- GOTHIC CASTLE DELMONT GATEHOUSE (29.5k-tri Hyper3D PBR!) ---
  if (gateGltf) {
    const gate = gateGltf.scene;
    const box = new THREE.Box3().setFromObject(gate);
    const sc = 24.0 / Math.max(0.1, box.getSize(new THREE.Vector3()).x);
    gate.scale.setScalar(sc);
    const nb = new THREE.Box3().setFromObject(gate);
    gate.position.set(0, -nb.min.y, -2.0);
    gate.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (o.material) {
          o.material.roughness = Math.max(0.62, o.material.roughness ?? 0.78);
          o.material.metalness = Math.min(0.12, o.material.metalness ?? 0.04);
        }
      }
    });
    extGroup.add(gate);
  }

  // Flanking stone curtain walls (1 InstancedMesh = 1 draw call)
  const wallMat = new THREE.MeshStandardMaterial({color: stoneMap ? 0x9aa2ab : 0x3b4048, map: stoneMap ?? null, roughness: 0.85});
  const wallInst = new THREE.InstancedMesh(new THREE.BoxGeometry(28, 9.5, 2.2), wallMat, 2);
  wallInst.castShadow = true; wallInst.receiveShadow = true;
  cd.scale.set(1, 1, 1);
  cd.position.set(-24, 4.75, -2.0); cd.updateMatrix(); wallInst.setMatrixAt(0, cd.matrix);
  cd.position.set( 24, 4.75, -2.0); cd.updateMatrix(); wallInst.setMatrixAt(1, cd.matrix);
  wallInst.instanceMatrix.needsUpdate = true; extGroup.add(wallInst);

  // Properly pole-mounted House Delmont banners (argent, fess sable, gold crescent — zero crosses)
  const makeBannerTex = () => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e6e0d2'; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#1b1d21'; ctx.fillRect(0, 96, 128, 56);
    ctx.fillStyle = '#82282a'; ctx.fillRect(0, 0, 128, 12); ctx.fillRect(0, 244, 128, 12);
    ctx.fillStyle = '#caa24e'; ctx.beginPath(); ctx.arc(64, 52, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e6e0d2'; ctx.beginPath(); ctx.arc(72, 46, 19, 0, Math.PI * 2); ctx.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const bannerTex = makeBannerTex();
  const poleMat = new THREE.MeshStandardMaterial({color: 0x262a30, metalness: 0.82, roughness: 0.38});
  const clothMat = new THREE.MeshStandardMaterial({map: bannerTex, roughness: 0.86, side: THREE.DoubleSide});
  for (const bx of [-4.6, 4.6]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7.6, 8), poleMat);
    pole.position.set(bx, 3.8, 5.2); pole.castShadow = true; extGroup.add(pole);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6), poleMat);
    bar.rotation.z = Math.PI / 2; bar.position.set(bx, 7.2, 5.2); extGroup.add(bar);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 3.2), clothMat);
    cloth.position.set(bx, 5.55, 5.24); cloth.castShadow = true; extGroup.add(cloth);
  }

  // Warm flickering iron braziers flanking gatehouse arch, bridge lanterns & Great Hall hearth
  const flickerLights = [];
  const brazierMat = new THREE.MeshStandardMaterial({color: 0x22262c, metalness: 0.82, roughness: 0.38});
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff9238});
  const addBrazier = (parent, x, y, z, intensity = 24) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.45, 8), brazierMat);
    bowl.position.set(x, y + 0.9, z); parent.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.82, 7), flameMat);
    flame.position.set(x, y + 1.4, z); parent.add(flame);
    const pt = new THREE.PointLight(0xff8e36, intensity, 28, 1.4);
    pt.position.set(x, y + 1.8, z); parent.add(pt);
    flickerLights.push({pt, base: intensity, flame});
  };
  addBrazier(extGroup, -3.9, 0.0, 5.8, 30);
  addBrazier(extGroup,  3.9, 0.0, 5.8, 30);
  addBrazier(extGroup, -3.7, 0.5, 29.0, 20);
  addBrazier(extGroup,  3.7, 0.5, 29.0, 20);
  addBrazier(extGroup, -3.7, 0.5, 43.0, 20);
  addBrazier(extGroup,  3.7, 0.5, 43.0, 20);

  // --- REAL POLY HAVEN CC0 VEGETATION & ROCKS (InstancedMesh, centered horizontally — ZERO cone pines!) ---
  const instanceGltf = (gltf, placements, {targetHeight = null, castShadow = true} = {}) => {
    if (!gltf || !placements.length) return 0;
    const src = gltf.scene;
    src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    const sz = box.getSize(new THREE.Vector3());
    const ctr = box.getCenter(new THREE.Vector3());
    const baseScale = targetHeight ? targetHeight / Math.max(0.05, sz.y) : 1.0;
    const dummy = new THREE.Object3D();
    let countMeshes = 0;
    src.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      // Center X/Z and ground min.y at 0 so every instance spawns exactly on (p.x, terrainHeight, p.z)!
      geo.translate(-ctr.x, -box.min.y, -ctr.z);
      const inst = new THREE.InstancedMesh(geo, o.material, placements.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      placements.forEach((p, idx) => {
        const s = baseScale * (p.s ?? 1);
        dummy.position.set(p.x, terrainHeight(p.x, p.z) + (p.dy ?? 0), p.z);
        dummy.rotation.set(0, p.ry ?? 0, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      extGroup.add(inst);
      countMeshes++;
    });
    return countMeshes;
  };

  // Deterministic forest flanking highway, river & dirt lane (keeping gatehouse door & bridge camera sightlines clear!)
  const firSpots = [
    {x: -11.8, z: 10.5, s: 1.05, ry: 0.4}, {x: -16.8, z: 14.2, s: 1.25, ry: 1.7}, {x: -11.2, z: 19.6, s: 0.92, ry: 2.5},
    {x: -14.8, z: 25.0, s: 1.18, ry: 0.9}, {x: -19.2, z: 21.5, s: 1.32, ry: 3.1}, {x: -11.2, z: 46.5, s: 1.15, ry: 4.2},
    {x: -16.5, z: 51.0, s: 1.28, ry: 5.0}, {x:  12.2, z:  9.2, s: 1.08, ry: 1.1}, {x:  16.4, z:  6.4, s: 1.28, ry: 2.2},
    {x:  13.2, z: 26.2, s: 0.96, ry: 3.7}, {x:  21.0, z: 22.8, s: 1.22, ry: 0.3}, {x:  25.5, z: 26.5, s: 1.30, ry: 4.5},
    {x:  20.5, z: 49.5, s: 1.20, ry: 1.9}, {x:  25.0, z: 45.5, s: 1.26, ry: 2.8},
    {x: -22.5, z: 10.8, s: 1.35, ry: 0.8}, {x:  29.0, z:  9.8, s: 1.32, ry: 3.3}, {x: -21.0, z: 46.8, s: 1.24, ry: 2.0},
  ];
  const shrubSpots = [
    {x: -6.2, z: 13.5, s: 1.0, ry: 0.5}, {x: -7.4, z: 22.2, s: 0.85, ry: 2.1}, {x: -6.8, z: 27.6, s: 1.15, ry: 4.0},
    {x:  6.4, z: 12.8, s: 0.95, ry: 1.2}, {x:  7.8, z: 24.4, s: 1.1, ry: 3.4},  {x:  6.2, z: 27.8, s: 0.9, ry: 5.1},
    {x: 11.4, z: 21.8, s: 1.05, ry: 2.6}, {x: 18.2, z: 18.4, s: 1.15, ry: 0.9}, {x: -7.2, z: 44.5, s: 1.0, ry: 1.8},
    {x:  7.5, z: 44.2, s: 1.12, ry: 3.9}, {x: 13.6, z: 44.0, s: 0.95, ry: 5.3}, {x: -12.0, z: 28.4, s: 1.2, ry: 0.2},
  ];
  const rockSpots = [
    {x: -5.8, z: 29.0, s: 1.1, ry: 0.7}, {x:  5.8, z: 29.2, s: 1.0, ry: 2.4}, {x: -9.8, z: 29.6, s: 1.35, ry: 1.5},
    {x:  9.8, z: 29.4, s: 1.3, ry: 3.8}, {x: -6.4, z: 42.6, s: 1.15, ry: 4.6}, {x:  6.6, z: 42.8, s: 1.2, ry: 0.3},
    {x: -14.2, z: 42.5, s: 1.4, ry: 2.9}, {x: 13.8, z: 42.6, s: 1.3, ry: 5.2}, {x: 14.5, z: 14.0, s: 0.85, ry: 1.1},
    {x: -8.6, z: 16.5, s: 0.92, ry: 3.2},
  ];
  const boulderSpots = [
    {x: -12.2, z: 29.2, s: 1.1, ry: 0.4}, {x: 11.8, z: 29.1, s: 1.05, ry: 2.0},
    {x: -11.4, z: 43.2, s: 1.2, ry: 3.5}, {x: 17.6, z: 43.0, s: 1.3, ry: 1.3},
  ];
  const trunkSpots = [
    {x: -13.5, z: 18.0, s: 1.0, ry: 0.8}, {x: 17.0, z: 22.0, s: 0.95, ry: 2.4}, {x: -15.0, z: 47.5, s: 1.05, ry: 4.1},
  ];
  const rootSpots = [
    {x: -8.4, z: 24.0, s: 1.0, ry: 1.2}, {x: 8.6, z: 16.2, s: 1.0, ry: 3.7}, {x: -9.0, z: 44.8, s: 1.0, ry: 5.0},
  ];

  instanceGltf(firGltf, firSpots, {targetHeight: 8.2, castShadow: true});
  instanceGltf(shrubGltf, shrubSpots, {targetHeight: 1.45, castShadow: false});
  instanceGltf(mossRockGltf, rockSpots, {targetHeight: 0.85, castShadow: true});
  instanceGltf(boulderGltf, boulderSpots, {targetHeight: 1.65, castShadow: true});
  instanceGltf(deadTrunkGltf, trunkSpots, {targetHeight: 2.1, castShadow: true});
  instanceGltf(rootsGltf, rootSpots, {targetHeight: 0.72, castShadow: false});

  // --- REALISTIC DELMONT KNIGHT (b61 PBR Gothic fluted plate + bone pose controller!) ---
  const mixers = [];
  const tuneKnightMaterials = obj => {
    obj.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      if (m.material) {
        m.material.metalness = Math.max(0.70, m.material.metalness ?? 0.65);
        m.material.roughness = Math.min(0.36, m.material.roughness ?? 0.36);
        m.material.needsUpdate = true;
      }
    });
  };

  // Measure standing ground offset from real foot bones (SkinnedMesh Box3.min.y can mis-read rest offset!)
  const computeFootGroundOffset = (root, bones, bootSole = 0.08) => {
    root.updateMatrixWorld(true);
    const fl = bones?.foot_L?.bone, fr = bones?.foot_R?.bone;
    if (fl || fr) {
      const p = new THREE.Vector3();
      const ys = [];
      if (fl) { fl.getWorldPosition(p); ys.push(p.y); }
      if (fr) { fr.getWorldPosition(p); ys.push(p.y); }
      const minFootY = Math.min(...ys);
      return root.position.y - minFootY + bootSole;
    }
    return -new THREE.Box3().setFromObject(root).min.y;
  };

  let knightRoot = null, knightMixer = null, knightAction = null, knightBones = null, knightGroundY = 0;
  if (knightGltf) {
    knightRoot = knightGltf.scene;
    const kb = new THREE.Box3().setFromObject(knightRoot);
    const kh = kb.getSize(new THREE.Vector3()).y;
    if (kh > 0.1) knightRoot.scale.multiplyScalar(1.86 / kh);
    tuneKnightMaterials(knightRoot);
    knightBones = captureRigPose(knightRoot);
    knightGroundY = computeFootGroundOffset(knightRoot, knightBones, 0.08);
    knightRoot.position.set(player.x, knightGroundY, player.z);
    knightRoot.rotation.y = player.yaw;
    if (knightGltf.animations?.length) {
      knightMixer = new THREE.AnimationMixer(knightRoot);
      knightAction = knightMixer.clipAction(knightGltf.animations[0]);
      knightAction.play();
      mixers.push(knightMixer);
    }
    extGroup.add(knightRoot);
  }

  // --- REALISTIC WARHORSE (fixed Blender export w/ draped heraldic caparison + curved reins + SaddleSeat!) ---
  let horseRoot = null, horseGroundY = 0, saddleAnchor = null;
  const useHorse = horseGltf ?? fallbackHorseGltf;
  if (useHorse) {
    horseRoot = useHorse.scene;
    horseRoot.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      if (o.name === 'SaddleSeat') saddleAnchor = o;
    });
    const hb0 = new THREE.Box3().setFromObject(horseRoot);
    const hh = hb0.getSize(new THREE.Vector3()).y;
    if (hh > 0.1) horseRoot.scale.multiplyScalar(1.96 / hh);
    const hb = new THREE.Box3().setFromObject(horseRoot);
    horseGroundY = -hb.min.y;
    horseRoot.position.set(horse.x, horseGroundY, horse.z);
    horseRoot.rotation.y = horse.yaw;
    if (useHorse.animations?.length) {
      const hm = new THREE.AnimationMixer(horseRoot);
      hm.clipAction(useHorse.animations[0]).play();
      mixers.push(hm);
    }
    extGroup.add(horseRoot);
  }

  // --- GOTHIC GREAT HALL (batched 14-draw GLB + properly seated knights on ChairAnchor_* + hearth/lancet light!) ---
  if (hallGltf) {
    const hall = hallGltf.scene;
    hall.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    hallGroup.add(hall);
    hall.updateMatrixWorld(true);
    // Cool steel-blue moonlight/daylight flooding north lancet windows (+Z in glTF!)
    const lancetFill = new THREE.SpotLight(0x9bc5f2, 138, 34, Math.PI * 0.42, 0.50);
    lancetFill.position.set(0, 7.2, 9.6);
    lancetFill.target.position.set(0, 0.4, -2.0);
    hallGroup.add(lancetFill, lancetFill.target);
    // Subtle warm chandelier pool & hearth glow
    const naveWarm = new THREE.PointLight(0xffb466, 26, 22, 1.5);
    naveWarm.position.set(0, 5.4, 2.0);
    hallGroup.add(naveWarm);
    addBrazier(hallGroup, -5.5, 0.2, 2.0, 44);
    // Populate ChairAnchor_* empties with REAL rigged Delmont knights in SEATED pose (facing INTO the hall!)
    const chairs = [];
    hall.traverse(o => { if (o.name?.startsWith('ChairAnchor_')) chairs.push(o); });
    if (knightGltf) {
      for (const anchor of chairs) {
        const k = cloneSkeleton(knightGltf.scene);
        const kb = new THREE.Box3().setFromObject(k);
        const kh = kb.getSize(new THREE.Vector3()).y;
        if (kh > 0.1) k.scale.multiplyScalar(1.76 / kh);
        tuneKnightMaterials(k);
        const seatBones = captureRigPose(k);
        applyKnightPose(THREE, seatBones, 'seated');
        const wp = new THREE.Vector3(); anchor.getWorldPosition(wp);
        const wq = new THREE.Quaternion(); anchor.getWorldQuaternion(wq);
        const we = new THREE.Euler().setFromQuaternion(wq, 'YXZ');
        // Flip facing so seated knights face forward from their chair cushions toward the nave/dais table!
        k.rotation.y = we.y + Math.PI;
        k.position.set(wp.x, wp.y + 0.08, wp.z);
        k.updateMatrixWorld(true);
        const pelv = seatBones.pelvis?.bone;
        if (pelv) {
          const pw = new THREE.Vector3(); pelv.getWorldPosition(pw);
          k.position.y += (wp.y + 0.14) - pw.y;
        }
        // Nudge slightly forward off chair backrest so torso clears oxblood panel cleanly
        k.position.x += Math.sin(k.rotation.y) * 0.12;
        k.position.z += Math.cos(k.rotation.y) * 0.12;
        hallGroup.add(k);
      }
      // Standing Captain cleanly grounded on the nave floor via foot bones (zero sinking / dais overlap!)
      const guard = cloneSkeleton(knightGltf.scene);
      const gb = new THREE.Box3().setFromObject(guard);
      const gh = gb.getSize(new THREE.Vector3()).y;
      if (gh > 0.1) guard.scale.multiplyScalar(1.86 / gh);
      tuneKnightMaterials(guard);
      const guardBones = captureRigPose(guard);
      guard.position.set(2.3, 0, 3.2);
      guard.position.y = computeFootGroundOffset(guard, guardBones, 0.08);
      guard.rotation.y = Math.PI - 0.35;
      hallGroup.add(guard);
    }
  }

  // Lighting mood switcher (default: Night Steel-Blue!)
  const applyMood = idx => {
    const m = MOODS[idx % MOODS.length];
    moodIdx = idx % MOODS.length;
    skyUniforms.uZenith.value.setHex(m.zenith);
    skyUniforms.uHorizon.value.setHex(m.horizon);
    waterUniforms.uSky.value.setHex(m.horizon);
    scene.background.setHex(m.fog);
    scene.fog.color.setHex(m.fog);
    scene.fog.density = m.fogDensity;
    hemi.color.setHex(m.hemiSky); hemi.groundColor.setHex(m.hemiGround); hemi.intensity = m.hemiInt;
    sun.color.setHex(m.sun); sun.intensity = m.sunInt; sun.position.set(...m.sunPos);
    rim.color.setHex(m.rim); rim.intensity = m.rimInt;
    renderer.toneMappingExposure = m.exp;
    for (const f of flickerLights) f.pt.intensity = f.base * m.fireMult;
    $('moodBtn').textContent = 'Light: ' + m.label;
  };
  applyMood(0);

  function syncMount() {
    $('mountBtn').textContent = mounted ? 'Dismount (M)' : 'Mount (M)';
    if (!knightRoot || !horseRoot) return;
    horseRoot.position.set(horse.x, horseGroundY + terrainHeight(horse.x, horse.z) + 0.02, horse.z);
    horseRoot.rotation.y = horse.yaw;
    horseRoot.updateMatrixWorld(true);
    if (mounted) {
      player.x = horse.x; player.z = horse.z; player.yaw = horse.yaw;
      if (knightAction) knightAction.paused = true;
      applyKnightPose(THREE, knightBones, 'mounted');
      const seatPos = new THREE.Vector3();
      if (saddleAnchor) saddleAnchor.getWorldPosition(seatPos);
      else seatPos.set(horse.x, horseGroundY + 1.46, horse.z);
      knightRoot.position.set(seatPos.x, seatPos.y, seatPos.z);
      knightRoot.rotation.y = horse.yaw;
      knightRoot.updateMatrixWorld(true);
      if (knightBones?.pelvis?.bone) {
        const pw = new THREE.Vector3(); knightBones.pelvis.bone.getWorldPosition(pw);
        knightRoot.position.x += seatPos.x - pw.x;
        knightRoot.position.y += (seatPos.y + 0.06) - pw.y;
        knightRoot.position.z += seatPos.z - pw.z;
      }
    } else {
      if (knightAction) knightAction.paused = false;
      applyKnightPose(THREE, knightBones, 'standing');
      knightRoot.position.set(player.x, knightGroundY + terrainHeight(player.x, player.z) + 0.03, player.z);
      knightRoot.rotation.y = player.yaw;
    }
  }

  // Camera Presets matching Visual Acceptance Checklist
  const setPreset = name => {
    activeCam = name;
    $('npcDialog')?.classList.remove('open');
    for (const b of document.querySelectorAll('#viewBtns button')) b.classList.toggle('active', b.dataset.cam === name);
    if (name === 'great-hall') {
      activeZone = 'hall'; extGroup.visible = false; hallGroup.visible = true;
      camera.position.set(0.2, 2.55, -8.2); camera.lookAt(0, 2.7, 9.2);
      $('zoneLabel').textContent = 'Gothic Great Hall (seated knights, dais & lancet light)';
    } else {
      activeZone = 'exterior'; extGroup.visible = true; hallGroup.visible = false;
      if (name === 'mounted') { mounted = true; syncMount(); }
      if (name === 'knight-front')   { mounted = false; syncMount(); camera.position.set(player.x, 1.38, player.z - 3.6); camera.lookAt(player.x, 1.08, player.z); $('zoneLabel').textContent = 'Knight Front (Gothic Plate PBR)'; }
      if (name === 'knight-rear')    { mounted = false; syncMount(); camera.position.set(player.x, 1.48, player.z + 3.8); camera.lookAt(player.x, 1.08, player.z); $('zoneLabel').textContent = 'Knight Rear (Heraldry & Plate)'; }
      if (name === 'knight-closeup') { mounted = false; syncMount(); camera.position.set(player.x + 0.45, 1.56, player.z - 1.95); camera.lookAt(player.x, 1.26, player.z); $('zoneLabel').textContent = 'Knight Close-Up (Engraved Plate & Crest)'; }
      if (name === 'mounted')        { camera.position.set(player.x + 3.7, 2.05, player.z + 2.8); camera.lookAt(player.x, 1.42, player.z); $('zoneLabel').textContent = 'Mounted Warhorse (Draped Caparison, Curved Reins & Seated Rider)'; }
      if (name === 'approach')       { syncMount(); camera.position.set(3.2, 3.8, 28.5); camera.lookAt(0, 4.2, -2.0); $('zoneLabel').textContent = 'Royal Paved Highway, Poly Haven Forest & Gatehouse'; }
      if (name === 'river-bridge')   { camera.position.set(12.2, 4.9, 45.2); camera.lookAt(0, 0.9, 35.2); $('zoneLabel').textContent = 'Woodland & Royal River Bridge'; }
      if (name === 'courtyard')      { camera.position.set(-4.5, 2.6, 9.8); camera.lookAt(0, 4.6, -2.5); $('zoneLabel').textContent = 'Castle Gatehouse & Courtyard Entrance'; }
    }
    toast(`View: ${name}`);
  };

  // Orbit drag + zoom + keyboard controls
  const canvas = $('view');
  let drag = false, lx = 0, ly = 0;
  canvas.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; ly = e.clientY; });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    yawOffset -= (e.clientX - lx) * 0.006; pitch = Math.max(0.05, Math.min(0.85, pitch + (e.clientY - ly) * 0.004));
    lx = e.clientX; ly = e.clientY;
    activeCam = 'free';
  });
  canvas.addEventListener('wheel', e => { zoomDelta = Math.max(-2, Math.min(18, zoomDelta + e.deltaY * 0.01)); }, {passive: true});

  for (const b of document.querySelectorAll('#viewBtns button')) b.onclick = () => setPreset(b.dataset.cam);
  $('mountBtn').onclick = () => { mounted = !mounted; syncMount(); };
  $('moodBtn').onclick = () => applyMood(moodIdx + 1);
  $('talkBtn').onclick = () => openInteraction();
  $('npcClose').onclick = () => $('npcDialog')?.classList.remove('open');

  const KEY_CAM = {Digit1: 'knight-front', Digit2: 'knight-rear', Digit3: 'knight-closeup', Digit4: 'mounted', Digit5: 'approach', Digit6: 'river-bridge', Digit7: 'courtyard', Digit8: 'great-hall'};
  addEventListener('keydown', e => {
    if (KEY_CAM[e.code]) setPreset(KEY_CAM[e.code]);
    if (e.code === 'KeyM') { mounted = !mounted; syncMount(); }
    if (e.code === 'KeyE') openInteraction();
    if (e.code === 'KeyW') { keys.w = true; activeCam = 'free'; }
    if (e.code === 'KeyS') { keys.s = true; activeCam = 'free'; }
    if (e.code === 'KeyA') { keys.a = true; activeCam = 'free'; }
    if (e.code === 'KeyD') { keys.d = true; activeCam = 'free'; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = true;
  });
  addEventListener('keyup', e => {
    if (e.code === 'KeyW') keys.w = false;
    if (e.code === 'KeyS') keys.s = false;
    if (e.code === 'KeyA') keys.a = false;
    if (e.code === 'KeyD') keys.d = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = false;
  });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  });

  globalThis.__showcaseDebug = {
    setPreset,
    setMood: i => applyMood(i),
    setMounted: v => { mounted = !!v; syncMount(); },
    openInteraction,
    getStats: () => ({
      activeCam, activeZone, mounted, mood: MOODS[moodIdx].id,
      signedIn: authState.signedIn,
      loaded: {
        knight: !!knightGltf, horse: !!horseGltf, gate: !!gateGltf, bridge: !!bridgeGltf, hall: !!hallGltf,
        polyhavenFir: !!firGltf, polyhavenShrub: !!shrubGltf, polyhavenRock: !!mossRockGltf,
        polyhavenBoulder: !!boulderGltf, polyhavenTrunk: !!deadTrunkGltf, polyhavenRoots: !!rootsGltf,
      },
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    }),
  };

  setPreset('approach');

  const clock = new THREE.Clock();
  let lastPerf = 0, frames = 0;
  function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    waterUniforms.uTime.value = t;
    const pulse = 1 + Math.sin(t * 7.2) * 0.1 + Math.cos(t * 17.5) * 0.05;
    for (const f of flickerLights) {
      f.pt.intensity = f.base * MOODS[moodIdx].fireMult * pulse;
      f.flame.scale.y = 0.9 + Math.sin(t * 11 + f.base) * 0.15;
    }
    for (let i = 0; i < mistPlanes.length; i++) {
      mistPlanes[i].mp.position.x = mistPlanes[i].baseX + Math.sin(t * 0.16 + i * 1.4) * 2.4;
    }
    if (activeZone === 'exterior') {
      const ix = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
      const iz = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
      if (ix || iz) {
        const sp = mounted ? (keys.shift ? 11 : 7.5) : (keys.shift ? 6.5 : 3.8);
        const len = Math.hypot(ix, iz);
        player.x += (ix / len) * sp * dt;
        player.z += (iz / len) * sp * dt;
        player.yaw = Math.atan2(ix, iz);
        if (mounted) { horse.x = player.x; horse.z = player.z; horse.yaw = player.yaw; }
        syncMount();
      }
      if (activeCam === 'free') {
        const d = (mounted ? 9.5 : 6.2) + zoomDelta;
        camera.position.lerp(new THREE.Vector3(player.x + Math.sin(yawOffset) * d, 1.8 + Math.sin(pitch) * d, player.z + Math.cos(yawOffset) * d), 0.12);
        camera.lookAt(player.x, 1.35, player.z);
      }
    }
    for (const m of mixers) m.update(dt);
    renderer.render(scene, camera);
    frames++;
    if (performance.now() - lastPerf > 1000) {
      $('perfLabel').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  loop();
}
boot().catch(e => { $('zoneLabel').textContent = 'Showcase error: ' + e.message; });
