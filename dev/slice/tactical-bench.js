// TACTICAL-FORMATIONS-80 (DEV ONLY, PROVISIONAL): Private 3D tactical formations benchmark
// rendering archer lines, cavalry wedges/columns, pikemen blocks, shield lines, skirmishers,
// and siege crews using verified CC0/G6 Delmont rigs with rank-thinning casualty preview.
import {syncTacticalViewToFormations} from './tactical-formations.js';
import {buildTurnReplayTimeline} from './tactical-combat-fx.js';
import {benchmarkCrowdScales} from './tactical-crowd-bench.js';
import {createAudioMixerState, createBrowserBattleAudio, planBattleAudioEvents} from './tactical-audio.js';
import {applyFilmGrade, gradePaletteFor, initialGradeMode, isArmorMaterial} from './tactical-film-grade.js';
import {applyModularEquipmentToRig, applyRiderPoseToRig, applyCinematicMaterials, configureCinematicLighting} from './asset-integration.js';

const $ = id => document.getElementById(id);
let stepTick = 0;

function sampleBattleView(strengthPct) {
  const scale = n => Math.max(1, Math.round(n * strengthPct / 100));
  return {
    turn: stepTick, side: 'attacker', width: 14, height: 10,
    commanders: [{id: 'delmont', side: 'attacker', name: 'Lord Delmont', mounted: true, weaponName: 'Longsword', armour: ['Mail Hauberk']}],
    units: [
      {id: 'u1', name: 'Delmont Archers', side: 'attacker', type: 'archers', formation: 'line', x: 1 + stepTick * 0.4, y: 1, facing: [1, 0], count: scale(60), initial: 60, morale: 85},
      {id: 'u2', name: 'Westmark Knights', side: 'attacker', type: 'cavalry', formation: 'wedge', x: 2 + stepTick * 0.7, y: 3, facing: [1, 0], count: scale(30), initial: 30, morale: 90},
      {id: 'u3', name: 'Delmont Pikemen', side: 'attacker', type: 'spearmen', formation: 'line', x: 2 + stepTick * 0.3, y: 5, facing: [1, 0], count: scale(80), initial: 80, morale: 82},
      {id: 'u4', name: 'Shield Infantry', side: 'attacker', type: 'infantry', formation: 'shieldwall', x: 3 + stepTick * 0.2, y: 7, facing: [1, 0], count: scale(90), initial: 90, morale: 88},
      {id: 'u5', name: 'March Skirmishers', side: 'attacker', type: 'lightCavalry', formation: 'loose', x: 1 + stepTick * 0.6, y: 9, facing: [1, 0], count: scale(24), initial: 24, morale: 75},
      {id: 'u6', name: 'Siege Engineers', side: 'attacker', type: 'engineer', formation: 'line', x: 4 + stepTick * 0.2, y: 4, facing: [1, 0], count: scale(20), initial: 20, morale: 80},
    ],
  };
}

async function boot() {
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, manifest] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch('/dev/slice/models').then(r => r.json()),
  ]);
  const byId = new Map((manifest.models ?? []).map(m => [m.id, m]));
  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x364758);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
  camera.position.set(25, 34, 72);
  camera.lookAt(25, 0, 45);
  const hemi = new THREE.HemisphereLight(0x7d97b5, 0x1d2530, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xd4e1f0, 1.12);
  sun.position.set(40, 60, 40); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x698db5, 0.65);
  rim.position.set(-45, 28, -30); scene.add(rim);
  const groundMat = new THREE.MeshStandardMaterial({color: 0x3c463e, roughness: 0.94, metalness: 0.04});
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(40, 0, 45); scene.add(ground);

  // TACTICAL-FILM-GRADE-102: warm fire accents (siege braziers) & low-cost atmospheric mist planes
  const fireLights = [];
  const fireGroup = new THREE.Group(); scene.add(fireGroup);
  const brazierCoords = [[42, 40], [36, 48], [18, 22]];
  const flameGeo = new THREE.ConeGeometry(0.45, 1.3, 6);
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff8a30});
  const bowlGeo = new THREE.CylinderGeometry(0.55, 0.35, 0.6, 8);
  const bowlMat = new THREE.MeshStandardMaterial({color: 0x2a2f36, metalness: 0.72, roughness: 0.45});
  for (const [fx, fz] of brazierCoords) {
    const bowl = new THREE.Mesh(bowlGeo, bowlMat); bowl.position.set(fx, 0.3, fz); fireGroup.add(bowl);
    const flame = new THREE.Mesh(flameGeo, flameMat); flame.position.set(fx, 1.15, fz); fireGroup.add(flame);
    const fl = new THREE.PointLight(0xe87a30, 18, 36, 1.6); fl.position.set(fx, 2.2, fz);
    scene.add(fl); fireLights.push(fl);
  }
  const mistGroup = new THREE.Group(); scene.add(mistGroup);
  const mistGeo = new THREE.PlaneGeometry(70, 18);
  const mistCoords = [[12, 5, 14], [38, 6, 20], [58, 5, 34], [22, 4, 30], [48, 6, 48], [10, 5, 56], [36, 5, 62], [60, 6, 62], [28, 7, 10]];
  for (const [mx, my, mz] of mistCoords) {
    const mat = new THREE.MeshBasicMaterial({color: 0x6f849a, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide});
    const m = new THREE.Mesh(mistGeo, mat); m.position.set(mx, my, mz); mistGroup.add(m);
  }

  let gradeMode = initialGradeMode(location.search);
  const armorMaterials = [];
  const root = new THREE.Group(); scene.add(root);
  const ringGroup = new THREE.Group(); scene.add(ringGroup);
  // Single instanced draw call for all pooled parabolic arrows (zero per-frame mesh allocation)
  const arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.95, 5);
  arrowGeo.rotateX(Math.PI / 2);
  const arrowMat = new THREE.MeshStandardMaterial({color: 0xe6c47a, roughness: 0.6});
  const arrowInst = new THREE.InstancedMesh(arrowGeo, arrowMat, 96);
  arrowInst.count = 0;
  scene.add(arrowInst);
  const dummy = new THREE.Object3D();
  let activeReplay = null, replayStartMs = 0;

  const loader = new GLTFLoader();
  const cache = new Map();
  const getGltf = async id => {
    const rec = byId.get(id); if (!rec) return null;
    if (!cache.has(id)) cache.set(id, await loader.loadAsync(rec.url));
    return cache.get(id);
  };

  function refreshGrade() {
    const tier = $('tier').value;
    const p = applyFilmGrade(gradeMode, {THREE, scene, renderer, groundMat, hemi, sun, rim, fireLights, mistGroup, armorMaterials}, {reducedIntensity: mixer.reducedIntensity, tier});
    fireGroup.visible = p.fireIntensity > 0;
    document.body.dataset.grade = p.mode;
    if ($('gradeBadge')) $('gradeBadge').textContent = p.label;
    if ($('gradeBtn')) {
      $('gradeBtn').textContent = 'Film Grade: ' + (gradeMode === 'neutral' ? 'Neutral' : 'Steel-Blue');
      $('gradeBtn').setAttribute('aria-pressed', String(gradeMode !== 'neutral'));
    }
    return p;
  }

  async function rebuild() {
    const tier = $('tier').value;
    const scaleTotal = Number($('scale')?.value ?? 100);
    const pct = Number($('strength').value);
    $('pct').textContent = pct + '%';
    const crowdReport = benchmarkCrowdScales({tier, scales: [scaleTotal]}).results[0];
    const plan = syncTacticalViewToFormations(sampleBattleView(pct), {tier, cellSize: 10, cameraPos: {x: camera.position.x, z: camera.position.z}, availableById: byId, context: 'private-dev'});
    configureCinematicLighting(THREE, renderer, scene, {tier, zone: 'exterior'});
    $('counts').textContent = `${scaleTotal} authoritative troops (${crowdReport.instancedBakedVat.renderedSoldiers} instanced 1.0x soldiers, ${crowdReport.instancedBakedVat.ranks}x${crowdReport.instancedBakedVat.files} ranks)`;
    $('perf').textContent = `Instanced VAT: ${crowdReport.instancedBakedVat.drawCalls} draw calls vs Skinned: ${crowdReport.skinnedPerSoldier.drawCalls} · Est tris: ${crowdReport.instancedBakedVat.estimatedTris.toLocaleString()}`;

    root.clear();
    ringGroup.clear();
    armorMaterials.length = 0;
    const pal = gradePaletteFor(gradeMode, mixer.reducedIntensity);
    for (const f of plan.formations) {
      // Crisp readable tactical base ring (never obscured by environment grade)
      const isSiege = f.type === 'engineer', isSelected = f.unitId === 'u2';
      const ringGeo = new THREE.RingGeometry(isSelected ? 4.8 : 4.2, isSelected ? 5.4 : 4.65, 32);
      const ringCol = isSelected ? pal.selectionOutline : isSiege ? pal.siegeRing : pal.allyRing;
      const ringMat = new THREE.MeshBasicMaterial({color: ringCol, transparent: true, opacity: isSelected ? 0.92 : 0.68, side: THREE.DoubleSide});
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      const avgX = f.soldiers.reduce((a, s) => a + s.x, 0) / Math.max(1, f.soldiers.length);
      const avgZ = f.soldiers.reduce((a, s) => a + s.z, 0) / Math.max(1, f.soldiers.length);
      ring.position.set(avgX, 0.06, avgZ);
      ringGroup.add(ring);

      for (const s of f.soldiers) {
        const g = await getGltf(s.modelId);
        if (g) {
          const m = cloneSkeleton(g.scene);
          applyModularEquipmentToRig(m, null, {gait: s.mountModelId ? 'mounted' : 'idle'});
          applyCinematicMaterials(m, {kind: 'character', tier});
          m.traverse(obj => {
            if (obj.isMesh && obj.material && isArmorMaterial(obj.name, obj.material.name)) {
              armorMaterials.push(obj.material);
            }
          });
          if (s.mountModelId) {
            const pose = applyRiderPoseToRig(m, {mounted: true});
            m.position.set(s.x, pose.seatOffsetY, s.z);
          } else {
            m.position.set(s.x, 0, s.z);
          }
          m.rotation.y = s.yaw;
          root.add(m);
        }
        if (s.mountModelId) {
          const hg = await getGltf(s.mountModelId);
          if (hg) {
            const hm = cloneSkeleton(hg.scene);
            applyCinematicMaterials(hm, {kind: 'mount', tier});
            hm.scale.setScalar(0.65); hm.position.set(s.x, 0, s.z); hm.rotation.y = s.yaw;
            root.add(hm);
          }
        }
      }
      for (const ex of f.extras) {
        const eg = await getGltf(ex.modelId);
        if (eg) {
          const em = ex.role === 'commander' ? cloneSkeleton(eg.scene) : eg.scene.clone(true);
          if (ex.role === 'commander') {
            applyModularEquipmentToRig(em, null, {gait: ex.mountModelId ? 'mounted' : 'idle'});
            applyCinematicMaterials(em, {kind: 'character', tier});
            const pose = ex.mountModelId ? applyRiderPoseToRig(em, {mounted: true}) : {seatOffsetY: 0};
            em.position.set(ex.x, pose.seatOffsetY, ex.z);
          } else {
            applyCinematicMaterials(em, {kind: 'prop', tier});
            em.position.set(ex.x, 0, ex.z);
          }
          em.rotation.y = ex.yaw;
          root.add(em);
        }
        if (ex.mountModelId) {
          const hg = await getGltf(ex.mountModelId);
          if (hg) {
            const hm = cloneSkeleton(hg.scene);
            applyCinematicMaterials(hm, {kind: 'mount', tier});
            hm.scale.setScalar(0.65); hm.position.set(ex.x, 0, ex.z); hm.rotation.y = ex.yaw;
            root.add(hm);
          }
        }
      }
    }
    refreshGrade();
  }

  const mixer = createAudioMixerState();
  const audio = createBrowserBattleAudio(mixer);
  const unlockOnce = () => { audio.unlock().catch(() => {}); };
  addEventListener('pointerdown', unlockOnce, {once: true});
  addEventListener('keydown', unlockOnce, {once: true});

  if ($('volMusic')) $('volMusic').oninput = e => { mixer.musicVolume = Number(e.target.value) / 100; };
  if ($('volSfx')) $('volSfx').oninput = e => { mixer.effectsVolume = Number(e.target.value) / 100; };
  if ($('volVoice')) $('volVoice').oninput = e => { mixer.voiceVolume = Number(e.target.value) / 100; };
  if ($('muteBtn')) $('muteBtn').onclick = () => { mixer.muted = !mixer.muted; audio.syncMute(); $('muteBtn').textContent = 'Mute: ' + (mixer.muted ? 'On' : 'Off'); };
  if ($('reducedBtn')) $('reducedBtn').onclick = () => { mixer.reducedIntensity = !mixer.reducedIntensity; $('reducedBtn').textContent = 'Reduced Intensity: ' + (mixer.reducedIntensity ? 'On' : 'Off'); refreshGrade(); };
  if ($('gradeBtn')) $('gradeBtn').onclick = () => { gradeMode = gradeMode === 'neutral' ? 'film' : 'neutral'; rebuild(); };
  globalThis.__tbDebug = {
    setGrade: mode => { gradeMode = mode; return rebuild(); },
    getGrade: () => gradeMode,
    getStats: () => ({tier: $('tier').value, grade: gradeMode, reduced: mixer.reducedIntensity, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fireLights: fireLights.length, mistVisible: mistGroup.children.filter(m => m.visible).length, armorMats: armorMaterials.length}),
  };

  $('tier').onchange = rebuild;
  if ($('scale')) $('scale').onchange = rebuild;
  $('strength').oninput = rebuild;
  $('advanceBtn').onclick = () => { stepTick = (stepTick + 1) % 6; rebuild(); };
  $('volleyBtn').onclick = async () => {
    await audio.unlock().catch(() => {});
    const tier = $('tier').value;
    const before = sampleBattleView(Number($('strength').value));
    const after = structuredClone(before);
    after.turn = before.turn + 1;
    // Authoritative resolved-turn benchmark fixture: Archer volley on Shield Infantry + Cavalry charge
    after.units[1].x += 1.5;
    after.units[3].count = Math.max(1, after.units[3].count - 6);
    after.log = [{turn: before.turn, events: ['Delmont Archers loosed on Shield Infantry', 'Westmark Knights charged Shield Infantry', 'Shield Infantry lost 6'], actions: []}];
    activeReplay = buildTurnReplayTimeline(before, after, {tier, cellSize: 10});
    const audioPlan = planBattleAudioEvents(activeReplay, {cameraPos: {x: camera.position.x, z: camera.position.z}, tier, mixer});
    $('perf').textContent = `AV sync: ${activeReplay.projectilePool.activeSpawned} arrows · ${audioPlan.voicesUsed}/${audioPlan.maxVoices} pooled voices (limiter on)`;
    replayStartMs = performance.now();
  };
  await rebuild();

  const loop = () => {
    requestAnimationFrame(loop);
    if (gradeMode !== 'neutral' && !mixer.reducedIntensity) {
      const pulse = 1 + Math.sin(performance.now() * 0.009) * 0.12 + Math.cos(performance.now() * 0.023) * 0.05;
      fireLights.forEach((fl, i) => { fl.intensity = (18 * (i % 2 === 0 ? 1 : 0.85)) * pulse; });
    }
    if (activeReplay?._pool) {
      const elapsed = performance.now() - replayStartMs;
      const flying = activeReplay._pool.step(elapsed);
      let idx = 0;
      for (const p of activeReplay._pool.slots) {
        if (!p.active || elapsed < p.startMs) continue;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(-p.pitch, p.yaw, 0);
        dummy.updateMatrix();
        arrowInst.setMatrixAt(idx++, dummy.matrix);
      }
      arrowInst.count = idx;
      arrowInst.instanceMatrix.needsUpdate = true;
      if (elapsed > activeReplay.durationMs) { activeReplay = null; arrowInst.count = 0; }
      else if (flying > 0) $('perf').textContent = `Volley in flight: ${flying} pooled arrows (1 instanced draw call)`;
    }
    renderer.render(scene, camera);
  };
  loop();
}
boot().catch(e => { $('counts').textContent = 'Benchmark error: ' + e.message; });
