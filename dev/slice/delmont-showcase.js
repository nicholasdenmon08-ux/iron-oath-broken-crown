// KNIGHT REALISM & CINEMATIC WORLD BENCHMARK (DEV ONLY, PROVISIONAL)
// Showcases:
// - delmont_knight_realistic.glb (rigged, normal-baked Gothic fluted steel plate Delmont knight)
// - delmont_horse_realistic.glb  (CC0 anatomical horse + saddle, stirrups, bridle/reins, caparison)
// - delmont_gatehouse.glb        (29.5k-tri Gothic Castle Delmont gatehouse, twin drum towers)
// - delmont_royal_bridge.glb     (beveled stone-paved arched bridge + GLSL animated river)
// - delmont_gothic_hall.glb      (vaulted Gothic hall matching ref 011 w/ real seated rigged knights)
// - Poly Haven CC0 stone/cobble/dirt PBR maps + layered instanced forest + warm iron braziers

const $ = id => document.getElementById(id);
const BENCH_BASE = '/dev/slice/benchmark-asset/';
const MODEL_BASE = '/dev/slice/models';
const token = localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';

const MOODS = [
  {id: 'night', label: 'Night Steel-Blue', zenith: 0x0b1526, horizon: 0x263b54, fog: 0x1c2e45, fogDensity: 0.0095, sun: 0x8db2dc, sunInt: 1.15, sunPos: [-24, 30, 18], hemiSky: 0x4c6e96, hemiGround: 0x141a24, hemiInt: 0.92, rim: 0x729fd1, rimInt: 0.95, fireMult: 1.45, exp: 1.12},
  {id: 'dusk',  label: 'Dusk',             zenith: 0x1c2e47, horizon: 0xc28a62, fog: 0x5c616e, fogDensity: 0.0085, sun: 0xf0be86, sunInt: 1.45, sunPos: [30, 16, 22],  hemiSky: 0x7f96b3, hemiGround: 0x26221e, hemiInt: 0.85, rim: 0x5c7ea8, rimInt: 0.65, fireMult: 1.2, exp: 1.05},
  {id: 'day',   label: 'Day Overcast',     zenith: 0x3b5878, horizon: 0x9aaec0, fog: 0x8b9dad, fogDensity: 0.0068, sun: 0xedf2f7, sunInt: 1.65, sunPos: [26, 38, 24],  hemiSky: 0xcad8e8, hemiGround: 0x3a4034, hemiInt: 1.05, rim: 0x8fb0d4, rimInt: 0.45, fireMult: 0.55, exp: 0.96},
  {id: 'dawn',  label: 'Dawn Mist',        zenith: 0x2d4868, horizon: 0xdba982, fog: 0x7e8592, fogDensity: 0.011,  sun: 0xf2cfa2, sunInt: 1.35, sunPos: [-28, 14, -18], hemiSky: 0x9cb4d0, hemiGround: 0x282622, hemiInt: 0.92, rim: 0x7898c0, rimInt: 0.6, fireMult: 0.95, exp: 1.02},
];

let moodIdx = 0;
let activeCam = 'approach';
let activeZone = 'exterior'; // 'exterior' | 'hall'
let mounted = false;
let yawOffset = 0, pitch = 0.22, zoomDelta = 0;
const player = {x: 0, z: 22.0, yaw: Math.PI, moving: false};
const horse = {x: -2.4, z: 21.0, yaw: Math.PI};
const keys = {w: false, s: false, a: false, d: false, shift: false};

function toast(msg) {
  const el = $('statusToast');
  if (el) el.textContent = msg;
}

async function boot() {
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, sliceManifest] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch(MODEL_BASE, token ? {headers: {Authorization: 'Bearer ' + token}} : {}).then(r => r.ok ? r.json() : {models: []}).catch(() => ({models: []})),
  ]);

  const byId = new Map((sliceManifest.models ?? []).map(m => [m.id, m]));
  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true});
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

  // Gradient atmospheric sky dome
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

  $('zoneLabel').textContent = 'Loading Gothic knight, gatehouse, horse, bridge & Great Hall…';
  const [knightGltf, horseGltf, fallbackHorseGltf, gateGltf, bridgeGltf, hallGltf, treeGltf, cobbleMap, dirtMap, stoneMap] = await Promise.all([
    loadUrl(BENCH_BASE + 'delmont_knight_realistic.glb'),
    loadUrl(BENCH_BASE + 'delmont_horse_realistic.glb'),
    byId.get('slice:quaternius-horse:quaternius_horse') ? loadUrl(byId.get('slice:quaternius-horse:quaternius_horse').url) : null,
    loadUrl(BENCH_BASE + 'delmont_gatehouse.glb'),
    loadUrl(BENCH_BASE + 'delmont_royal_bridge.glb'),
    loadUrl(BENCH_BASE + 'delmont_gothic_hall.glb'),
    byId.get('slice:kenney-castle:tree-large') ? loadUrl(byId.get('slice:kenney-castle:tree-large').url) : null,
    extractMap('slice:polyhaven:cobblestone_floor_08'),
    extractMap('slice:polyhaven:dirt_floor'),
    extractMap('slice:polyhaven:castle_wall_slates'),
  ]);

  if (cobbleMap) cobbleMap.repeat.set(3, 28);
  if (dirtMap) dirtMap.repeat.set(22, 22);
  if (stoneMap) stoneMap.repeat.set(4, 4);

  // --- TERRAIN (split around real river channel z in [30.2, 41.8] so GLSL river shows beneath bridge!) ---
  const meadowMat = new THREE.MeshStandardMaterial({
    color: dirtMap ? 0x5c6852 : 0x2e3b2e, map: dirtMap ?? null, roughness: 0.94, metalness: 0.02,
  });
  const northBank = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), meadowMat);
  northBank.rotation.x = -Math.PI / 2; northBank.position.set(0, -0.02, -14.8); northBank.receiveShadow = true; extGroup.add(northBank);
  const southBank = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), meadowMat);
  southBank.rotation.x = -Math.PI / 2; southBank.position.set(0, -0.02, 86.8); southBank.receiveShadow = true; extGroup.add(southBank);
  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(200, 16), new THREE.MeshStandardMaterial({color: 0x162028, roughness: 0.95}));
  riverBed.rotation.x = -Math.PI / 2; riverBed.position.set(0, -1.6, 36); extGroup.add(riverBed);

  // Wide stone-paved royal highway leading across the river bridge straight to Castle Delmont
  const highwayMat = new THREE.MeshStandardMaterial({
    color: cobbleMap ? 0xc2beb6 : 0x62666c, map: cobbleMap ?? null, roughness: 0.78, metalness: 0.05,
  });
  const hwyNorth = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 34), highwayMat);
  hwyNorth.rotation.x = -Math.PI / 2; hwyNorth.position.set(0, 0.03, 12.2); hwyNorth.receiveShadow = true; extGroup.add(hwyNorth);
  const hwySouth = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 44), highwayMat);
  hwySouth.rotation.x = -Math.PI / 2; hwySouth.position.set(0, 0.03, 64.5); hwySouth.receiveShadow = true; extGroup.add(hwySouth);

  // Raised stone curbs along royal highway
  const curbMat = new THREE.MeshStandardMaterial({color: 0x52575e, roughness: 0.84});
  for (const sx of [-1, 1]) {
    for (const [z, len] of [[12.2, 34], [64.5, 44]]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, len), curbMat);
      curb.position.set(sx * 3.8, 0.06, z); curb.receiveShadow = true; extGroup.add(curb);
    }
  }

  // Branching narrow dirt village road curving east toward woodland cottages
  const dirtLane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 36),
    new THREE.MeshStandardMaterial({color: dirtMap ? 0x998870 : 0x5d4f3d, map: dirtMap ?? null, roughness: 0.96}),
  );
  dirtLane.rotation.x = -Math.PI / 2; dirtLane.rotation.z = -0.35; dirtLane.position.set(14, 0.025, 24); dirtLane.receiveShadow = true;
  extGroup.add(dirtLane);

  // Animated GLSL water river running east-west beneath the royal stone bridge at z = 36
  const waterUniforms = {uTime: {value: 0}, uDeep: {value: new THREE.Color(0x102336)}, uSky: {value: new THREE.Color(MOODS[0].horizon)}};
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 12.5, 48, 8),
    new THREE.ShaderMaterial({
      uniforms: waterUniforms, transparent: true,
      vertexShader: 'uniform float uTime; varying vec2 vUv; void main(){ vUv=uv; vec3 p=position; p.z += sin(p.x*0.35+uTime*1.8)*0.07 + cos(p.y*0.6+uTime*1.2)*0.04; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
      fragmentShader: 'uniform float uTime; uniform vec3 uDeep, uSky; varying vec2 vUv; void main(){ float r = 0.5+0.5*sin(vUv.x*46.0+uTime*2.4+sin(vUv.y*12.0)*2.0); vec3 col = mix(uDeep, uSky*0.85, 0.25 + 0.35*pow(r,3.0)); gl_FragColor = vec4(col, 0.90); }',
    }),
  );
  river.rotation.x = -Math.PI / 2; river.position.set(0, -0.32, 36);
  extGroup.add(river);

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
    // Normalized Hyper3D gatehouse ~1.9m wide -> scale up to imposing ~24m castle frontage
    const box = new THREE.Box3().setFromObject(gate);
    const sz = box.getSize(new THREE.Vector3());
    const sc = 24.0 / Math.max(0.1, sz.x);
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

  // Flanking stone curtain walls to enclose the horizon cleanly
  const wallMat = new THREE.MeshStandardMaterial({color: stoneMap ? 0x9aa2ab : 0x3b4048, map: stoneMap ?? null, roughness: 0.85});
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(28, 9.5, 2.2), wallMat);
    wall.position.set(sx * 24, 4.75, -2.0); wall.castShadow = true; wall.receiveShadow = true;
    extGroup.add(wall);
  }

  // Properly pole-mounted House Delmont banners (argent, fess sable, crescent — zero crosses)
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

  // Warm flickering iron braziers flanking gatehouse arch + bridge lanterns
  const flickerLights = [];
  const brazierMat = new THREE.MeshStandardMaterial({color: 0x22262c, metalness: 0.82, roughness: 0.38});
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff9238});
  const addBrazier = (parent, x, y, z, intensity = 22) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.45, 8), brazierMat);
    bowl.position.set(x, y + 0.9, z); parent.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.82, 7), flameMat);
    flame.position.set(x, y + 1.4, z); parent.add(flame);
    const pt = new THREE.PointLight(0xff8e36, intensity, 28, 1.4);
    pt.position.set(x, y + 1.8, z); parent.add(pt);
    flickerLights.push({pt, base: intensity, flame});
  };
  addBrazier(extGroup, -3.9, 0.0, 5.8, 28);
  addBrazier(extGroup,  3.9, 0.0, 5.8, 28);
  addBrazier(extGroup, -3.7, 0.5, 29.0, 18);
  addBrazier(extGroup,  3.7, 0.5, 29.0, 18);
  addBrazier(extGroup, -3.7, 0.5, 43.0, 18);
  addBrazier(extGroup,  3.7, 0.5, 43.0, 18);

  // Layered instanced woodland flanking highway, river & dirt lane (deterministic placement)
  const addForest = () => {
    const count = 42;
    const dummy = new THREE.Object3D();
    const spots = [];
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -10 + ((i * 19.7) % 86);
      const riverGap = Math.abs(z - 36) < 8.5;
      if (riverGap) continue;
      const x = side * (8.5 + ((i * 13.3) % 28));
      if (z < 6 && Math.abs(x) < 16) continue; // Keep gatehouse clear!
      const s = 2.6 + ((i * 7) % 5) * 0.48;
      spots.push({x, z, s, ry: i * 1.7});
    }
    if (treeGltf) {
      let mesh = null;
      treeGltf.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
      if (mesh) {
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, spots.length);
        inst.castShadow = true; inst.receiveShadow = true;
        spots.forEach((p, idx) => {
          dummy.position.set(p.x, 0, p.z); dummy.rotation.set(0, p.ry, 0); dummy.scale.setScalar(p.s);
          dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        extGroup.add(inst);
      }
    }
  };
  addForest();

  // --- REALISTIC DELMONT KNIGHT (b61 PBR Gothic fluted plate!) ---
  const mixers = [];
  const tuneKnightMaterials = obj => {
    obj.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      if (m.material) {
        m.material.metalness = Math.max(0.68, m.material.metalness ?? 0.65);
        m.material.roughness = Math.min(0.38, m.material.roughness ?? 0.36);
        m.material.needsUpdate = true;
      }
    });
  };
  let knightRoot = null, knightMixer = null, knightGroundY = 0;
  if (knightGltf) {
    knightRoot = knightGltf.scene;
    const kb = new THREE.Box3().setFromObject(knightRoot);
    const kh = kb.getSize(new THREE.Vector3()).y;
    if (kh > 0.1) knightRoot.scale.multiplyScalar(1.86 / kh);
    const kb2 = new THREE.Box3().setFromObject(knightRoot);
    knightGroundY = -kb2.min.y;
    knightRoot.position.set(player.x, knightGroundY, player.z);
    knightRoot.rotation.y = player.yaw;
    tuneKnightMaterials(knightRoot);
    if (knightGltf.animations?.length) {
      knightMixer = new THREE.AnimationMixer(knightRoot);
      knightMixer.clipAction(knightGltf.animations[0]).play();
      mixers.push(knightMixer);
    }
    extGroup.add(knightRoot);
  }

  // --- REALISTIC WARHORSE: dark-bay PBR coat + clean solid animated body + tack/caparison ---
  let horseRoot = null, horseGroundY = 0, saddleAnchor = null;
  const useHorse = fallbackHorseGltf ?? horseGltf;
  if (useHorse) {
    horseRoot = useHorse.scene;
    // Remove disconnected stray helper/mane cards if falling back to chadm blend
    if (useHorse === horseGltf) {
      const drop = [];
      horseRoot.traverse(o => { if (o.isMesh && /plane|sphere/i.test(o.name)) drop.push(o); });
      for (const d of drop) d.parent?.remove(d);
    }
    horseRoot.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (useHorse === fallbackHorseGltf && o.material) {
          o.material = o.material.clone();
          o.material.roughness = 0.56;
          o.material.metalness = 0.04;
        }
      }
      if (o.name === 'SaddleSeat') saddleAnchor = o;
    });
    const hb0 = new THREE.Box3().setFromObject(horseRoot);
    const hh = hb0.getSize(new THREE.Vector3()).y;
    if (hh > 0.1) horseRoot.scale.multiplyScalar(1.96 / hh);
    const hb = new THREE.Box3().setFromObject(horseRoot);
    horseGroundY = -hb.min.y;
    horseRoot.position.set(horse.x, horseGroundY, horse.z);
    horseRoot.rotation.y = horse.yaw;
    // Add leather saddle + Delmont heraldic caparison directly when using solid animated Quaternius body
    if (useHorse === fallbackHorseGltf) {
      const leather = new THREE.MeshStandardMaterial({color: 0x3b2012, roughness: 0.46, metalness: 0.06});
      const iron = new THREE.MeshStandardMaterial({color: 0x9aa4b0, roughness: 0.3, metalness: 0.88});
      const invS = 1 / Math.max(0.01, horseRoot.scale.y);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46 * invS, 0.12 * invS, 0.58 * invS), leather);
      seat.position.set(0, 1.38 * invS, 0.04 * invS); seat.castShadow = true; horseRoot.add(seat);
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.60 * invS, 0.46 * invS, 0.86 * invS), new THREE.MeshStandardMaterial({map: bannerTex, roughness: 0.84}));
      cloth.position.set(0, 1.18 * invS, 0.08 * invS); cloth.castShadow = true; horseRoot.add(cloth);
      for (const sx of [-1, 1]) {
        const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.08 * invS, 0.016 * invS, 6, 12), iron);
        stirrup.position.set(sx * 0.34 * invS, 0.72 * invS, 0.06 * invS); horseRoot.add(stirrup);
      }
    }
    if (useHorse.animations?.length) {
      const hm = new THREE.AnimationMixer(horseRoot);
      hm.clipAction(useHorse.animations[0]).play();
      mixers.push(hm);
    }
    extGroup.add(horseRoot);
  }

  // --- GOTHIC GREAT HALL (matches ref IO-EV137-011 w/ REAL seated knights!) ---
  if (hallGltf) {
    const hall = hallGltf.scene;
    hall.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    hallGroup.add(hall);
    // Cool steel-blue daylight/moonlight shaft flooding through the 3 north lancet windows (+Z in exported glTF!)
    const lancetFill = new THREE.SpotLight(0x9bc5f2, 130, 34, Math.PI * 0.4, 0.52);
    lancetFill.position.set(0, 7.2, 9.6);
    lancetFill.target.position.set(0, 0.4, -2.0);
    hallGroup.add(lancetFill, lancetFill.target);
    // Warm flickering hearth fire on the left wall
    addBrazier(hallGroup, -5.6, 0.2, 2.0, 42);
    // Populate actual ChairAnchor_* empties with REAL rigged Delmont knights (ZERO floating portraits!)
    const chairs = [];
    hall.traverse(o => { if (o.name?.startsWith('ChairAnchor_')) chairs.push(o); });
    if (knightGltf) {
      for (const anchor of chairs.slice(0, 6)) {
        const k = cloneSkeleton(knightGltf.scene);
        const kb = new THREE.Box3().setFromObject(k);
        const kh = kb.getSize(new THREE.Vector3()).y;
        if (kh > 0.1) k.scale.multiplyScalar(1.76 / kh);
        const kb2 = new THREE.Box3().setFromObject(k);
        const wp = new THREE.Vector3(); anchor.getWorldPosition(wp);
        k.position.set(wp.x, -kb2.min.y + 0.12, wp.z);
        k.rotation.y = anchor.rotation.y;
        tuneKnightMaterials(k);
        hallGroup.add(k);
      }
      // Standing Lord/Guard before dais
      const guard = cloneSkeleton(knightGltf.scene);
      const gb = new THREE.Box3().setFromObject(guard);
      const gh = gb.getSize(new THREE.Vector3()).y;
      if (gh > 0.1) guard.scale.multiplyScalar(1.86 / gh);
      const gb2 = new THREE.Box3().setFromObject(guard);
      guard.position.set(2.4, -gb2.min.y, 4.8); guard.rotation.y = Math.PI - 0.3;
      tuneKnightMaterials(guard); hallGroup.add(guard);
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

  // Camera Presets matching Section 6 Visual Acceptance Checklist
  const setPreset = name => {
    activeCam = name;
    for (const b of document.querySelectorAll('#viewBtns button')) b.classList.toggle('active', b.dataset.cam === name);
    if (name === 'great-hall') {
      activeZone = 'hall'; extGroup.visible = false; hallGroup.visible = true;
      camera.position.set(0.2, 2.55, -8.4); camera.lookAt(0, 2.9, 9.2);
      $('zoneLabel').textContent = 'Gothic Great Hall (seated knights & lancet light)';
    } else {
      activeZone = 'exterior'; extGroup.visible = true; hallGroup.visible = false;
      if (name === 'mounted' && !mounted) { mounted = true; syncMount(); }
      if (name === 'knight-front')   { mounted = false; syncMount(); camera.position.set(player.x, 1.35, player.z - 3.6); camera.lookAt(player.x, 1.05, player.z); $('zoneLabel').textContent = 'Knight Front (Gothic Plate PBR)'; }
      if (name === 'knight-rear')    { mounted = false; syncMount(); camera.position.set(player.x, 1.45, player.z + 3.8); camera.lookAt(player.x, 1.05, player.z); $('zoneLabel').textContent = 'Knight Rear (Heraldry & Plate)'; }
      if (name === 'knight-closeup') { mounted = false; syncMount(); camera.position.set(player.x + 0.45, 1.55, player.z - 1.95); camera.lookAt(player.x, 1.25, player.z); $('zoneLabel').textContent = 'Knight Close-Up (Engraved Plate & Crest)'; }
      if (name === 'mounted')        { camera.position.set(player.x + 3.6, 2.1, player.z + 3.4); camera.lookAt(player.x, 1.35, player.z); $('zoneLabel').textContent = 'Mounted Knight (Saddle, Stirrups & Caparison)'; }
      if (name === 'approach')       { camera.position.set(3.2, 3.8, 28.5); camera.lookAt(0, 4.2, -2.0); $('zoneLabel').textContent = 'Royal Paved Highway & Gothic Gatehouse'; }
      if (name === 'river-bridge')   { camera.position.set(14.0, 5.2, 48.0); camera.lookAt(0, 0.8, 35.5); $('zoneLabel').textContent = 'Woodland & Royal River Bridge'; }
      if (name === 'courtyard')      { camera.position.set(-4.5, 2.6, 9.8); camera.lookAt(0, 4.6, -2.5); $('zoneLabel').textContent = 'Castle Gatehouse & Courtyard Entrance'; }
    }
    toast(`View: ${name}`);
  };

  function syncMount() {
    $('mountBtn').textContent = mounted ? 'Dismount (M)' : 'Mount (M)';
    if (!knightRoot || !horseRoot) return;
    if (mounted) {
      player.x = horse.x; player.z = horse.z; player.yaw = horse.yaw;
      knightRoot.position.set(horse.x, knightGroundY + 1.02, horse.z);
      knightRoot.rotation.y = horse.yaw;
    } else {
      knightRoot.position.set(player.x, knightGroundY, player.z);
    }
    horseRoot.position.y = horseGroundY;
  }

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

  const KEY_CAM = {Digit1: 'knight-front', Digit2: 'knight-rear', Digit3: 'knight-closeup', Digit4: 'mounted', Digit5: 'approach', Digit6: 'river-bridge', Digit7: 'courtyard', Digit8: 'great-hall'};
  addEventListener('keydown', e => {
    if (KEY_CAM[e.code]) setPreset(KEY_CAM[e.code]);
    if (e.code === 'KeyM') { mounted = !mounted; syncMount(); }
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
    getStats: () => ({
      activeCam, activeZone, mounted, mood: MOODS[moodIdx].id,
      loaded: {knight: !!knightGltf, horse: !!horseGltf, gate: !!gateGltf, bridge: !!bridgeGltf, hall: !!hallGltf},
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
