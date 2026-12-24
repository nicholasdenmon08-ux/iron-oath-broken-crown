// ROUND 167: Playable Reusable 3D Walkable Settlement Street across All Six Kingdoms (Dev Only, PROVISIONAL)
// Showcases Fernfieldton (Westmark city) + Ashford, Northreach, Valewood, Dunmere, and Yamamah using
// data-driven kingdom palettes (`kingdom-scene-themes.js`), Merlin's verified CC0 townspeople packs,
// CC0 MegaKit/Poly Haven street props, and authoritative building/door interactions (`settlement-walk-interactions.js`).
import {KINGDOM_3D_THEMES, resolveKingdomTheme} from './kingdom-scene-themes.js';
import {buildWalkableSettlementStreet, presentInteriorInteractions} from './settlement-walk-interactions.js';

const $ = id => document.getElementById(id);

function makeBuildingFixture(theme) {
  return {
    place: {id: theme.id, name: theme.settlement, type: theme.kind},
    buildings: [
      {id: 'hall', kind: 'hall', name: `${theme.settlement} Guildhall`},
      {id: 'smithy', kind: 'smithy', name: `${theme.settlement} Smithy`},
      {id: 'chapel', kind: 'chapel', name: `${theme.settlement} Chapel`},
      {id: 'stable', kind: 'stable', name: `${theme.settlement} Stables`},
    ],
    tavern: {id: 'tavern', name: theme.id === 'westmark_fernfieldton' ? 'The Salt & Lantern Tavern' : `${theme.settlement} Tavern`},
    library: {id: 'library', name: theme.id === 'westmark_fernfieldton' ? 'Rowanwickstead Library' : `${theme.settlement} Archives`},
    people: [
      {id: 'npc-smith', name: 'Edda Ironhand', present: true, occupation: 'smith', schedule: {building: 'smithy', activity: 'forging'}},
      {id: 'npc-priest', name: 'Brother Tomas', present: true, occupation: 'clergy', schedule: {building: 'chapel', activity: 'vespers'}},
      {id: 'npc-inn', name: 'Bram Cooper', present: true, occupation: 'innkeeper', schedule: {building: 'tavern', activity: 'tending hearth'}},
      {id: 'npc-scholar', name: 'Archivist Alda', present: true, occupation: 'scholar', schedule: {building: 'library', activity: 'cataloguing rolls'}},
    ],
  };
}

function makeBannerTex(THREE, bg, band, trim) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, 128, 256);
  c.fillStyle = band; c.fillRect(0, 96, 128, 54);
  c.fillStyle = trim; c.fillRect(0, 0, 128, 14); c.fillRect(0, 242, 128, 14);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

async function boot() {
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
  ]);
  const loader = new GLTFLoader();
  const loadOpt = async url => { try { return await loader.loadAsync(url); } catch { return null; } };

  const [barrelGltf, crateGltf, lanternGltf, doorGltf, firGltf, anvilGltf, tableGltf, knightGltf] = await Promise.all([
    loadOpt('/dev/slice/delmont-prop/ph_wine_barrel_01_1k.glb'),
    loadOpt('/dev/slice/delmont-prop/mk_crate_wooden.glb'),
    loadOpt('/dev/slice/benchmark-asset/lantern_iron_lod.glb'),
    loadOpt('/dev/slice/benchmark-asset/ph_castle_door_lod.glb'),
    loadOpt('/dev/slice/benchmark-asset/fir_sapling_lod1.glb'),
    loadOpt('/dev/slice/delmont-prop/mk_anvil.glb'),
    loadOpt('/dev/slice/delmont-prop/ph_WoodenTable_01_1k.glb'),
    loadOpt('/dev/slice/benchmark-asset/delmont_knight_realistic.glb'),
  ]);

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x6e859c);
  scene.fog = new THREE.FogExp2(0x6e859c, 0.011);
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 220);

  scene.add(new THREE.HemisphereLight(0xc2d4e8, 0x3a362e, 1.05));
  const sun = new THREE.DirectionalLight(0xf6efe2, 1.65);
  sun.position.set(22, 34, 18); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -35; sun.shadow.camera.right = 35; sun.shadow.camera.top = 35; sun.shadow.camera.bottom = -35;
  scene.add(sun);

  const stoneMat = new THREE.MeshStandardMaterial({color: 0xa2a7a4, roughness: 0.90, metalness: 0.02});
  const plasterMat = new THREE.MeshStandardMaterial({color: 0xebe6da, roughness: 0.92, metalness: 0.0});
  const timberMat = new THREE.MeshStandardMaterial({color: 0x4a3828, roughness: 0.86, metalness: 0.02});
  const roofMat = new THREE.MeshStandardMaterial({color: 0x49525e, roughness: 0.85, metalness: 0.04});
  const streetMat = new THREE.MeshStandardMaterial({color: 0x9c968a, roughness: 0.94, metalness: 0.0});
  const groundMat = new THREE.MeshStandardMaterial({color: 0x627850, roughness: 0.96, metalness: 0.0});
  const bannerMat = new THREE.MeshStandardMaterial({map: makeBannerTex(THREE, '#f2f0ea', '#2a4a6a', '#7a2a2a'), roughness: 0.92, side: THREE.DoubleSide});

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), groundMat); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 62), streetMat); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.03, 0); road.receiveShadow = true; scene.add(road);
  const crossRoad = new THREE.Mesh(new THREE.PlaneGeometry(44, 6.2), streetMat); crossRoad.rotation.x = -Math.PI / 2; crossRoad.position.set(0, 0.035, -4); crossRoad.receiveShadow = true; scene.add(crossRoad);

  // Six recognizable medieval timber-and-stone street buildings flanking the square
  const streetGroup = new THREE.Group(); scene.add(streetGroup);
  const BUILDINGS = [
    {kind: 'hall',    x: 0,    z: -21, w: 13.5, h: 7.4, d: 9.5,  ry: 0,             gable: true},
    {kind: 'smithy',  x: -11.5,z: -10, w: 7.5,  h: 4.8, d: 7.2,  ry: Math.PI / 2,   gable: true},
    {kind: 'stable',  x: 11.5, z: -10, w: 8.2,  h: 4.5, d: 6.8,  ry: -Math.PI / 2,  gable: true},
    {kind: 'library', x: -11.5,z: 5.5, w: 8.8,  h: 6.2, d: 7.8,  ry: Math.PI / 2,   gable: true},
    {kind: 'tavern',  x: 11.5, z: 5.5, w: 9.2,  h: 6.0, d: 8.0,  ry: -Math.PI / 2,  gable: true},
    {kind: 'chapel',  x: -11.5,z: 16.5,w: 7.4,  h: 6.8, d: 8.8,  ry: Math.PI / 2,   gable: true},
  ];
  const doorPositions = new Map();
  for (const b of BUILDINGS) {
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = b.ry;
    // Stone plinth + timber-framed upper story + steep medieval roof
    const base = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h * 0.48, b.d), stoneMat);
    base.position.y = b.h * 0.24; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.35, b.h * 0.52, b.d + 0.35), plasterMat);
    upper.position.y = b.h * 0.74; upper.castShadow = true; upper.receiveShadow = true; g.add(upper);
    // Timber framing beams
    for (const bx of [-b.w * 0.48, 0, b.w * 0.48]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, b.h * 0.54, b.d + 0.42), timberMat);
      post.position.set(bx, b.h * 0.74, 0); g.add(post);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(b.w, b.d) * 0.76, b.h * 0.55, 4), roofMat);
    roof.position.y = b.h + b.h * 0.27; roof.rotation.y = Math.PI * 0.25; roof.castShadow = true; g.add(roof);
    // Real Poly Haven arched oak door on front face!
    if (doorGltf) {
      const dr = doorGltf.scene.clone(true);
      const dh = Math.max(0.1, new THREE.Box3().setFromObject(dr).getSize(new THREE.Vector3()).y);
      dr.scale.multiplyScalar(2.6 / dh);
      const db = new THREE.Box3().setFromObject(dr);
      dr.position.set(0, -db.min.y, b.d * 0.5 + 0.08);
      g.add(dr);
    }
    // House banner hanging beside entrance
    const bn = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.2), bannerMat);
    bn.position.set(b.w * 0.32, b.h * 0.62, b.d * 0.5 + 0.24); g.add(bn);
    // Warm doorway lantern light
    const pt = new THREE.PointLight(0xffb45c, 16, 14, 1.5); pt.position.set(0, 3.1, b.d * 0.5 + 0.9); g.add(pt);
    streetGroup.add(g);

    const doorWorld = new THREE.Vector3(0, 0, b.d * 0.5 + 1.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.ry).add(new THREE.Vector3(b.x, 0, b.z));
    doorPositions.set(b.kind, doorWorld);
  }

  // Street props (barrels, market crates, smithy exterior anvil, tavern table, pine treeline)
  const placeProp = (gltf, pts, targetH) => {
    if (!gltf) return;
    const src = gltf.scene; src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src), sc = targetH / Math.max(0.1, box.getSize(new THREE.Vector3()).y);
    for (const p of pts) {
      const m = src.clone(true); m.scale.multiplyScalar(sc * (p.s ?? 1));
      const b2 = new THREE.Box3().setFromObject(m);
      m.position.set(p.x, -b2.min.y, p.z); m.rotation.y = p.ry ?? 0;
      m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      streetGroup.add(m);
    }
  };
  placeProp(barrelGltf, [{x: 6.2, z: 3.2}, {x: 6.9, z: 3.8}, {x: -6.2, z: -7.6}], 1.0);
  placeProp(crateGltf, [{x: 6.4, z: -7.5, ry: 0.4}, {x: -6.4, z: 7.4, ry: -0.3}], 0.85);
  placeProp(anvilGltf, [{x: -6.4, z: -10.2, ry: 0.5}], 0.78);
  placeProp(tableGltf, [{x: 6.6, z: 6.4, ry: 0}], 0.78);
  placeProp(lanternGltf, [{x: -4.8, z: -14}, {x: 4.8, z: -14}, {x: -4.8, z: 2}, {x: 4.8, z: 2}, {x: -4.8, z: 14}, {x: 4.8, z: 14}], 0.65);
  placeProp(firGltf, [
    {x: -22, z: -22, s: 1.1}, {x: 22, z: -22, s: 1.0}, {x: -24, z: -2, s: 1.2}, {x: 24, z: 0, s: 1.05},
    {x: -22, z: 20, s: 1.15}, {x: 22, z: 18, s: 1.0}, {x: 0, z: -34, s: 1.25},
  ], 9.2);

  // Player knight walking down the settlement street
  let playerObj = null;
  const player = {x: 0, z: 10, yaw: Math.PI};
  if (knightGltf) {
    playerObj = knightGltf.scene;
    const kb = new THREE.Box3().setFromObject(playerObj);
    playerObj.scale.multiplyScalar(1.86 / Math.max(0.1, kb.getSize(new THREE.Vector3()).y));
    const kb2 = new THREE.Box3().setFromObject(playerObj);
    playerObj.position.set(player.x, -kb2.min.y, player.z);
    playerObj.rotation.y = player.yaw;
    scene.add(playerObj);
  }

  // Dynamic kingdom townspeople spawned from Merlin's verified CC0 handoff-townspeople-2026-12-24/!
  const npcGroup = new THREE.Group(); scene.add(npcGroup);
  const mixers = [];
  const tpCache = new Map();
  let currentStreet = null;

  const showDoorPanel = kind => {
    if (!currentStreet) return;
    const door = currentStreet.doors.find(d => d.kind === kind) ?? currentStreet.doors[0];
    if (!door) return;
    const sampleInt = presentInteriorInteractions({
      building: {id: door.buildingId, kind: door.kind, name: door.name},
      place: currentStreet.place,
      occupants: door.occupants,
      actions: door.kind === 'smithy'
        ? [{id: 'repair:blade', label: 'Have the smith repair your arming sword (5 gold)', route: '/craft-item', body: {action: 'repair'}}]
        : door.kind === 'chapel'
          ? [{id: 'alms', label: 'Give alms to the parish (3 gold)', route: '/settlement-interior', body: {action: 'alms'}}]
          : door.kind === 'tavern'
            ? [{id: 'talk', label: 'Speak with patrons & gather rumours', route: '/tavern-conversation', body: {}}]
            : door.kind === 'library'
              ? [{id: 'study', label: 'Read chronicles in the archives', route: '/library', body: {}}]
              : [{id: 'court', label: 'Inspect household & settlement ledger', route: '/settlement-interior', body: {}}],
    }, {actorGold: 25});
    $('doorName').textContent = `${door.name} (${door.occupancyLabel})`;
    $('doorMeta').textContent = door.occupants.length
      ? `Inside: ${door.occupants.map(o => `${o.name} (${o.activity ?? o.role ?? 'present'})`).join(', ')}`
      : (sampleInt.emptyGuidance || 'Quiet right now.');
    const box = $('doorActions'); box.replaceChildren();
    for (const c of sampleInt.controls) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'stActBtn'; btn.disabled = !c.allowed;
      btn.textContent = c.allowed ? `${c.label} → ${c.route}` : `${c.label} (${c.reason})`;
      btn.onclick = () => { $('doorMeta').textContent = `Authoritative route ready: ${c.method} ${c.route} (${door.name})`; };
      box.append(btn);
    }
  };

  async function applyTheme(themeKey) {
    const theme = resolveKingdomTheme(themeKey);
    currentStreet = buildWalkableSettlementStreet(makeBuildingFixture(theme));
    $('townTitle').textContent = `${theme.settlement} · ${theme.kingdom}`;
    stoneMat.color.setHex(theme.stoneHex);
    groundMat.color.setHex(theme.meadowHex);
    streetMat.color.setHex(theme.highwayHex);
    timberMat.color.setHex(theme.timberHex);
    plasterMat.color.setHex(theme.kingdom === 'Yamamah' ? 0xdcc092 : (theme.kingdom === 'Northreach' ? 0x6f685f : 0xebe6da));
    roofMat.color.setHex(theme.kingdom === 'Ashford' ? 0x8d432e : (theme.kingdom === 'Yamamah' ? 0xc8a978 : 0x454e5a));
    bannerMat.map?.dispose?.();
    bannerMat.map = makeBannerTex(THREE, theme.banner.bg, theme.banner.band, theme.banner.trim);
    bannerMat.needsUpdate = true;

    // Populate verified CC0 kingdom townspeople along the street!
    npcGroup.clear(); mixers.length = 0;
    const spots = [
      {x: -5.4, z: -8.8, ry: 1.2}, {x: 5.5, z: 4.5, ry: -1.4},
      {x: -5.2, z: 5.2, ry: 1.5},  {x: 3.4, z: -13.5, ry: -0.4},
    ];
    for (let i = 0; i < spots.length; i++) {
      const file = theme.townspeoplePack[i % theme.townspeoplePack.length];
      if (!tpCache.has(file)) tpCache.set(file, await loadOpt('/dev/slice/townsperson/' + encodeURIComponent(file)));
      const g = tpCache.get(file); if (!g) continue;
      const o = cloneSkeleton(g.scene);
      const b = new THREE.Box3().setFromObject(o);
      o.scale.multiplyScalar(1.75 / Math.max(0.1, b.getSize(new THREE.Vector3()).y));
      const b2 = new THREE.Box3().setFromObject(o);
      o.position.set(spots[i].x, -b2.min.y, spots[i].z); o.rotation.y = spots[i].ry;
      o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
      const clip = g.animations?.find(c => /Idle_Loop|Idle_Talking/i.test(c.name)) ?? g.animations?.[0];
      if (clip) { const mx = new THREE.AnimationMixer(o); mx.clipAction(clip).play(); mixers.push(mx); }
      npcGroup.add(o);
    }
    showDoorPanel('hall');
    return theme;
  }

  let focus = 'street', manual = false;
  const setFocus = f => {
    focus = f;
    for (const b of document.querySelectorAll('[data-focus]')) b.classList.toggle('active', b.dataset.focus === f);
    if (f !== 'street') showDoorPanel(f);
  };
  for (const b of document.querySelectorAll('[data-focus]')) b.onclick = () => setFocus(b.dataset.focus);
  $('themeSel').onchange = e => applyTheme(e.target.value);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  const renderAt = dt => {
    for (const mx of mixers) mx.update(dt);
    if (focus === 'street') {
      camera.position.set(3.2, 4.2, 22.0);
      camera.lookAt(0, 2.4, -12.0);
    } else {
      const dp = doorPositions.get(focus) ?? new THREE.Vector3(0, 0, -14);
      camera.position.set(dp.x * 0.25, 2.8, dp.z + 6.5);
      camera.lookAt(dp.x, 1.9, dp.z);
    }
    renderer.render(scene, camera);
  };

  await applyTheme(new URLSearchParams(location.search).get('theme') || 'westmark_fernfieldton');
  renderAt(0.016);

  let frames = 0, lastPerf = performance.now(), fps = 0;
  const clock = new THREE.Clock();
  globalThis.__settlementStreetDebug = {
    setManual: v => { manual = !!v; },
    setTheme: async k => { $('themeSel').value = k; await applyTheme(k); renderAt(0.016); return currentStreet; },
    setFocus: f => { setFocus(f); renderAt(0.016); },
    getStats: () => ({
      settlement: currentStreet?.place?.name,
      kingdom: currentStreet?.theme?.kingdom,
      doors: currentStreet?.doorCount ?? 0,
      townspeopleRendered: npcGroup.children.length,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      fps,
    }),
  };

  function loop() {
    requestAnimationFrame(loop);
    if (manual) return;
    renderAt(Math.min(0.05, clock.getDelta()));
    frames++;
    if (performance.now() - lastPerf > 1000) {
      fps = frames;
      $('perfLabel').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  loop();
}
boot().catch(e => { $('townTitle').textContent = 'Settlement street error: ' + e.message; });
