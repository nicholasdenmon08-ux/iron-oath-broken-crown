// TACTICAL-FORMATIONS-80 (DEV ONLY, PROVISIONAL): Private 3D tactical formations benchmark
// rendering archer lines, cavalry wedges/columns, pikemen blocks, shield lines, skirmishers,
// and siege crews using verified CC0/G6 Delmont rigs with rank-thinning casualty preview.
import {syncTacticalViewToFormations} from './tactical-formations.js';
import {buildTurnReplayTimeline} from './tactical-combat-fx.js';
import {benchmarkCrowdScales} from './tactical-crowd-bench.js';
import {createAudioMixerState, createBrowserBattleAudio, planBattleAudioEvents} from './tactical-audio.js';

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
  scene.background = new THREE.Color(0x88a4be);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
  camera.position.set(25, 34, 72);
  camera.lookAt(25, 0, 45);
  scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x4b4234, 0.9));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.35);
  sun.position.set(40, 60, 40); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({color: 0x4f6140, roughness: 0.95}));
  ground.rotation.x = -Math.PI / 2; ground.position.set(40, 0, 45); scene.add(ground);

  const root = new THREE.Group(); scene.add(root);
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

  async function rebuild() {
    const tier = $('tier').value;
    const scaleTotal = Number($('scale')?.value ?? 100);
    const pct = Number($('strength').value);
    $('pct').textContent = pct + '%';
    const crowdReport = benchmarkCrowdScales({tier, scales: [scaleTotal]}).results[0];
    const plan = syncTacticalViewToFormations(sampleBattleView(pct), {tier, cellSize: 10, cameraPos: {x: camera.position.x, z: camera.position.z}});
    $('counts').textContent = `${scaleTotal} authoritative troops (${crowdReport.instancedBakedVat.renderedSoldiers} instanced 1.0x soldiers, ${crowdReport.instancedBakedVat.ranks}x${crowdReport.instancedBakedVat.files} ranks)`;
    $('perf').textContent = `Instanced VAT: ${crowdReport.instancedBakedVat.drawCalls} draw calls vs Skinned: ${crowdReport.skinnedPerSoldier.drawCalls} · Est tris: ${crowdReport.instancedBakedVat.estimatedTris.toLocaleString()}`;

    root.clear();
    for (const f of plan.formations) {
      for (const s of f.soldiers) {
        const g = await getGltf(s.modelId);
        if (g) {
          const m = cloneSkeleton(g.scene);
          m.position.set(s.x, s.mountModelId ? 1.15 : 0, s.z);
          m.rotation.y = s.yaw;
          root.add(m);
        }
        if (s.mountModelId) {
          const hg = await getGltf(s.mountModelId);
          if (hg) {
            const hm = cloneSkeleton(hg.scene);
            hm.scale.setScalar(0.65); hm.position.set(s.x, 0, s.z); hm.rotation.y = s.yaw;
            root.add(hm);
          }
        }
      }
      for (const ex of f.extras) {
        const eg = await getGltf(ex.modelId);
        if (eg) {
          const em = eg.scene.clone(true);
          em.position.set(ex.x, 0, ex.z); em.rotation.y = ex.yaw;
          root.add(em);
        }
      }
    }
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
  if ($('reducedBtn')) $('reducedBtn').onclick = () => { mixer.reducedIntensity = !mixer.reducedIntensity; $('reducedBtn').textContent = 'Reduced Intensity: ' + (mixer.reducedIntensity ? 'On' : 'Off'); };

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
