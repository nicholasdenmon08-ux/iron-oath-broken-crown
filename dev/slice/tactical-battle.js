// ROUND 165: Playable 3D Lane B Tactical Battlefield Visualization (Dev Only, PROVISIONAL)
// Renders Merlin/Claude's verified `battle-plains.json` (18x12 grid @ 12m cells, 8 formations,
// cavalry, infantry, archers, spearmen, commanders, banners, sculpted hills/woods/rough terrain).
import {battleTerrainHeight, formationLocalSlots, sampleBattleReplayAt, terrainKindAtCell} from './battle-replay-player.js';

const $ = id => document.getElementById(id);

function makeStandardTex(THREE, field = '#e8e4d8', other = '#23201d', charge = 'crescent') {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = field; c.fillRect(0, 0, 128, 256);
  c.fillStyle = other;
  if (charge === 'boar') { c.beginPath(); c.moveTo(0, 0); c.lineTo(128, 0); c.lineTo(128, 256); c.closePath(); c.fill(); }
  else c.fillRect(0, 102, 128, 48);
  c.fillStyle = '#cba964'; c.fillRect(0, 0, 128, 12); c.fillRect(0, 244, 128, 12);
  c.fillStyle = charge === 'boar' ? '#e8d28a' : '#c7a14d';
  c.beginPath(); c.arc(64, 54, 24, 0, Math.PI * 2); c.fill();
  if (charge !== 'boar') { c.fillStyle = field; c.beginPath(); c.arc(73, 49, 19, 0, Math.PI * 2); c.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makeUnitBadge(name, count, initial, morale, formation, fieldHex, routed) {
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 84;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, 320, 84);
  c.fillStyle = routed ? 'rgba(92,24,26,0.88)' : 'rgba(11,17,26,0.84)';
  c.beginPath(); c.roundRect(10, 6, 300, 70, 10); c.fill();
  c.strokeStyle = fieldHex; c.lineWidth = 2.5;
  c.beginPath(); c.roundRect(11, 7, 298, 68, 9); c.stroke();
  c.fillStyle = '#efe6d2'; c.font = '700 18px Georgia, serif'; c.textAlign = 'center';
  c.fillText(name.slice(0, 26), 160, 28, 280);
  c.fillStyle = '#b9c6d6'; c.font = '600 14px system-ui, sans-serif';
  c.fillText(`${count}/${initial} men · ${routed ? 'ROUTED' : formation} · morale ${morale}`, 160, 48, 280);
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(26, 58, 268, 9);
  const pct = Math.max(0, Math.min(1, count / Math.max(1, initial)));
  c.fillStyle = routed ? '#c94338' : (pct > 0.6 ? '#5ca86c' : pct > 0.3 ? '#d4a93a' : '#c94338');
  c.fillRect(26, 58, Math.round(268 * pct), 9);
  return cv;
}

async function boot() {
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, replay, modelsResp] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch('/dev/slice/battle-plains.json').then(r => { if (!r.ok) throw Error('Battle replay HTTP ' + r.status); return r.json(); }),
    fetch('/dev/slice/models').then(r => r.ok ? r.json() : {models: []}).catch(() => ({models: []})),
  ]);

  const byId = new Map((modelsResp.models ?? []).map(m => [m.id, m]));
  const loader = new GLTFLoader();
  const loadOpt = async url => { try { return await loader.loadAsync(url); } catch { return null; } };
  const loadModel = id => { const r = byId.get(id); return r ? loadOpt(r.url) : Promise.resolve(null); };

  const [guardGltf, soldierGltf, horseGltf, firGltf, boulderGltf, shieldGltf] = await Promise.all([
    loadModel('slice:g6-walk:g6_male_guard_heavy'),
    loadModel('slice:g6-walk:g6_male_soldier_medium'),
    loadModel('slice:quaternius-horse:quaternius_horse').then(g => g ?? loadOpt('/dev/slice/benchmark-asset/delmont_horse_realistic.glb')),
    loadOpt('/dev/slice/benchmark-asset/fir_sapling_lod1.glb'),
    loadOpt('/dev/slice/benchmark-asset/boulder_01_lod1.glb'),
    loadOpt('/dev/slice/delmont-prop/kite_shield_lod1400.glb'),
  ]);

  const cell = Number(replay.grid?.cellMetres ?? 12);
  const W = (replay.grid?.width ?? 18) * cell, H = (replay.grid?.height ?? 12) * cell;

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a526e);
  scene.fog = new THREE.FogExp2(0x3a526e, 0.0022);
  const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.2, 520);

  // Steel-blue cinematic battle sky & sun
  scene.add(new THREE.HemisphereLight(0x9ab8dc, 0x2a3228, 1.15));
  const sun = new THREE.DirectionalLight(0xeef3fa, 1.68);
  sun.position.set(W * 0.7, 85, H * 0.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -120; sun.shadow.camera.right = 120; sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
  sun.shadow.camera.far = 260;
  scene.add(sun);
  const rimLight = new THREE.DirectionalLight(0x7ca2cc, 0.70);
  rimLight.position.set(-40, 45, H + 40);
  scene.add(rimLight);

  // Sculpted 18x12 battlefield terrain (plain, hill, rough, woods)
  const gGeo = new THREE.PlaneGeometry(W + 60, H + 60, 72, 48);
  gGeo.rotateX(-Math.PI / 2);
  gGeo.translate(W * 0.5, 0, H * 0.5);
  const gp = gGeo.attributes.position, gc = new Float32Array(gp.count * 3), col = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i);
    const y = battleTerrainHeight(replay, x, z);
    gp.setY(i, y);
    const kind = terrainKindAtCell(replay, x / cell, z / cell);
    if (kind === 'hill') col.setHex(0x526045);
    else if (kind === 'rough') col.setHex(0x5b5548);
    else if (kind === 'woods') col.setHex(0x2d4029);
    else col.setHex(0x3f5036);
    gc.set([col.r, col.g, col.b], i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.94, metalness: 0.02}));
  terrain.receiveShadow = true; scene.add(terrain);

  // Instanced woods & rough boulders directly from authoritative `grid.terrain`
  const treePts = [], rockPts = [];
  for (let cy = 0; cy < replay.grid.height; cy++) {
    for (let cx = 0; cx < replay.grid.width; cx++) {
      const k = terrainKindAtCell(replay, cx, cy);
      if (k === 'woods') {
        for (let i = 0; i < 4; i++) {
          const wx = (cx + 0.18 + ((i * 0.37 + cy * 0.13) % 0.64)) * cell;
          const wz = (cy + 0.18 + ((i * 0.53 + cx * 0.19) % 0.64)) * cell;
          treePts.push({x: wx, y: battleTerrainHeight(replay, wx, wz), z: wz, ry: (cx + cy + i) * 1.4, s: 0.8 + (i % 3) * 0.22});
        }
      } else if (k === 'rough') {
        for (let i = 0; i < 2; i++) {
          const wx = (cx + 0.25 + i * 0.45) * cell, wz = (cy + 0.3 + ((cx + i) % 2) * 0.35) * cell;
          rockPts.push({x: wx, y: battleTerrainHeight(replay, wx, wz), z: wz, ry: (cx * 3 + i) * 1.1, s: 0.7 + i * 0.4});
        }
      }
    }
  }
  const instProps = (gltf, pts, targetH) => {
    if (!gltf || !pts.length) return;
    const src = gltf.scene; src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src), sc = targetH / Math.max(0.1, box.getSize(new THREE.Vector3()).y);
    const dum = new THREE.Object3D();
    src.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(0, -box.min.y, 0);
      const im = new THREE.InstancedMesh(g, o.material, pts.length); im.receiveShadow = true;
      pts.forEach((p, idx) => { dum.position.set(p.x, p.y, p.z); dum.rotation.set(0, p.ry, 0); dum.scale.setScalar(sc * p.s); dum.updateMatrix(); im.setMatrixAt(idx, dum.matrix); });
      im.instanceMatrix.needsUpdate = true; scene.add(im);
    });
  };
  instProps(firGltf, treePts, 8.2);
  instProps(boulderGltf, rockPts, 1.5);

  // Side HUD swatches
  const s0Arms = replay.sides[0]?.arms?.colours ?? {field: '#e8e4d8', other: '#23201d'};
  const s1Arms = replay.sides[1]?.arms?.colours ?? {field: '#a3272a', other: '#d4a93a'};
  $('a0Name').textContent = 'House ' + (replay.sides[0]?.house?.[0].toUpperCase() + replay.sides[0]?.house?.slice(1) ?? 'Delmont');
  $('a1Name').textContent = 'House ' + (replay.sides[1]?.house?.[0].toUpperCase() + replay.sides[1]?.house?.slice(1) ?? 'Harle');
  $('sw0').style.background = `linear-gradient(135deg, ${s0Arms.field} 55%, ${s0Arms.other} 55%)`;
  $('sw1').style.background = `linear-gradient(135deg, ${s1Arms.field} 55%, ${s1Arms.other} 55%)`;

  // Spawn all 8 formations (articulated soldiers, cavalry mounts, commanders & fluttering house banners)
  const poleMat = new THREE.MeshStandardMaterial({color: 0x2d3036, metalness: 0.65, roughness: 0.5});
  const units3d = new Map();
  const mixers = [];

  for (const meta of replay.units) {
    const fieldHex = meta.look?.heraldry?.colours?.field ?? (meta.side === 0 ? s0Arms.field : s1Arms.field);
    const otherHex = meta.look?.heraldry?.colours?.other ?? (meta.side === 0 ? s0Arms.other : s1Arms.other);
    const charge = meta.look?.heraldry?.charge ?? (meta.side === 0 ? 'crescent' : 'boar');
    const maxVis = Math.max(3, Math.min(12, Number(meta.figures ?? Math.ceil(meta.initial / 6))));
    const group = new THREE.Group(); group.name = 'unit_' + meta.id;
    const members = [];

    const srcSoldier = (meta.type === 'archers' || meta.type === 'crossbow') ? (soldierGltf ?? guardGltf) : (guardGltf ?? soldierGltf);
    for (let k = 0; k < maxVis; k++) {
      const mWrap = new THREE.Group();
      if (meta.mounted && horseGltf) {
        const h = cloneSkeleton(horseGltf.scene);
        const hb = new THREE.Box3().setFromObject(h);
        h.scale.multiplyScalar(1.92 / Math.max(0.1, hb.getSize(new THREE.Vector3()).y));
        const hb2 = new THREE.Box3().setFromObject(h);
        h.position.y = -hb2.min.y;
        h.traverse(o => {
          if (o.isMesh && o.material) {
            const mt = o.material.clone();
            if (/caparison|trim/i.test(o.name + ' ' + mt.name)) mt.color.set(/trim/i.test(o.name + ' ' + mt.name) ? otherHex : fieldHex);
            o.material = mt; o.castShadow = true;
          }
        });
        mWrap.add(h);
      }
      if (srcSoldier) {
        const s = cloneSkeleton(srcSoldier.scene);
        const sb = new THREE.Box3().setFromObject(s);
        s.scale.multiplyScalar(1.78 / Math.max(0.1, sb.getSize(new THREE.Vector3()).y));
        const sb2 = new THREE.Box3().setFromObject(s);
        s.position.y = meta.mounted ? (1.18 - sb2.min.y) : -sb2.min.y;
        const fCol = new THREE.Color(fieldHex);
        s.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = true; o.frustumCulled = false;
          if (o.material) { const mt = o.material.clone(); mt.color.lerp(fCol, 0.35); o.material = mt; }
        });
        mWrap.add(s);
        if (srcSoldier.animations?.length) {
          const mx = new THREE.AnimationMixer(s);
          const walkC = srcSoldier.animations.find(c => /walk/i.test(c.name)) ?? srcSoldier.animations[0];
          mx.clipAction(walkC).play();
          mixers.push({mx, unitId: meta.id});
        }
      }
      if (shieldGltf && !meta.mounted && meta.type !== 'archers') {
        const sh = shieldGltf.scene.clone(true);
        const sb = new THREE.Box3().setFromObject(sh);
        sh.scale.multiplyScalar(0.74 / Math.max(0.1, sb.getSize(new THREE.Vector3()).y));
        sh.traverse(o => { if (o.isMesh && o.material) { const mt = o.material.clone(); mt.color.set(fieldHex); o.material = mt; } });
        sh.position.set(0.32, 1.0, 0.22); sh.rotation.y = 0.4;
        mWrap.add(sh);
      }
      group.add(mWrap);
      members.push(mWrap);
    }

    // Formation base outline + tall fluttering House Banner (+ commander pennant if commander present!)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.75, 32),
      new THREE.MeshBasicMaterial({color: new THREE.Color(fieldHex), transparent: true, opacity: 0.65, side: THREE.DoubleSide}),
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; group.add(ring);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, meta.commander ? 5.6 : 4.2, 8), poleMat);
    pole.position.set(0.6, meta.commander ? 2.8 : 2.1, 1.2); group.add(pole);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(meta.commander ? 1.4 : 1.0, meta.commander ? 2.6 : 1.9),
      new THREE.MeshStandardMaterial({map: makeStandardTex(THREE, fieldHex, otherHex, charge), roughness: 0.9, side: THREE.DoubleSide}),
    );
    banner.position.set(0.6, meta.commander ? 4.3 : 3.2, 1.2); group.add(banner);

    const badgeCv = makeUnitBadge(meta.name, meta.initial, meta.initial, 80, 'line', fieldHex, false);
    const badgeTex = new THREE.CanvasTexture(badgeCv); badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({map: badgeTex, transparent: true, opacity: 0.9, depthTest: false}));
    badge.scale.set(7.4, 1.95, 1); badge.position.set(0, meta.commander ? 6.6 : 5.2, 0); badge.renderOrder = 25;
    group.add(badge);

    scene.add(group);
    units3d.set(meta.id, {meta, group, members, banner, badgeTex, fieldHex, lastKey: ''});
  }

  // Pooled arrow volley instanced mesh
  const arrowGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.15, 5); arrowGeo.rotateX(Math.PI / 2);
  const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({color: 0xf0d68a}), 60);
  arrows.count = 0; scene.add(arrows);
  const dum = new THREE.Object3D();

  let camMode = 'overview', playing = true, manual = false, tTurn = 0;
  const maxTurn = replay.turns.length - 1;
  const scrub = $('scrub'); scrub.max = String(maxTurn * 100);
  const setCam = m => {
    camMode = m;
    for (const b of document.querySelectorAll('[data-cam]')) b.classList.toggle('active', b.dataset.cam === m);
  };
  for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => setCam(b.dataset.cam);
  $('playBtn').onclick = () => { playing = !playing; $('playBtn').textContent = playing ? 'Pause' : 'Play'; $('playBtn').classList.toggle('active', playing); };
  $('restartBtn').onclick = () => { tTurn = 0; playing = true; $('playBtn').textContent = 'Pause'; };
  scrub.addEventListener('input', () => { tTurn = Number(scrub.value) / 100; applySample(sampleBattleReplayAt(replay, tTurn), 1 / 30); });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  let lastSample = null;
  function applySample(sample, dt) {
    lastSample = sample;
    const tSec = tTurn * 2.2;
    const movingMap = new Map();
    for (const u of sample.units) {
      const rec = units3d.get(u.id); if (!rec) continue;
      rec.group.visible = u.visible;
      movingMap.set(u.id, u.moving);
      if (!u.visible) continue;
      rec.group.position.set(u.x, u.y, u.z);
      rec.group.rotation.y = u.yaw;
      rec.banner.rotation.y = Math.sin(tSec * 3.2 + u.side) * 0.22;
      const slots = formationLocalSlots(u.type, u.formation, rec.members.length, u.id);
      rec.members.forEach((m, idx) => {
        m.visible = idx < u.visCount;
        if (m.visible && slots[idx]) m.position.set(slots[idx].lx, 0, slots[idx].lz);
      });
      const key = `${u.count}:${u.morale}:${u.formation}:${u.routed}`;
      if (key !== rec.lastKey) {
        rec.lastKey = key;
        rec.badgeTex.image = makeUnitBadge(u.name, u.count, u.initial, u.morale, u.formation, rec.fieldHex, u.routed);
        rec.badgeTex.needsUpdate = true;
      }
    }

    // Visual arrow arcs whenever authoritative turn events record a volley
    const archers = sample.units.filter(u => u.visible && (u.type === 'archers' || u.type === 'crossbow'));
    if (sample.volleys.length && archers.length) {
      let n = 0;
      const phase = (tTurn % 1);
      for (const a of archers) {
        const foe = sample.units.find(f => f.visible && f.side !== a.side);
        if (!foe) continue;
        for (let k = 0; k < 24 && n < 60; k++, n++) {
          const p = (phase + k * 0.035) % 1;
          const ax = a.x + (foe.x - a.x) * p + Math.sin(k * 7) * 2.5;
          const az = a.z + (foe.z - a.z) * p + Math.cos(k * 5) * 2.5;
          const ay = 2.0 + Math.sin(p * Math.PI) * 14.0;
          dum.position.set(ax, ay, az);
          dum.rotation.set((p - 0.5) * 0.9, Math.atan2(foe.x - a.x, foe.z - a.z), 0);
          dum.scale.setScalar(1); dum.updateMatrix();
          arrows.setMatrixAt(n, dum.matrix);
        }
      }
      arrows.count = n; arrows.instanceMatrix.needsUpdate = true;
    } else arrows.count = 0;

    // HUD
    $('a0Meta').textContent = `${sample.sideTotals[0].alive} / ${sample.sideTotals[0].initial} men`;
    $('a1Meta').textContent = `${sample.sideTotals[1].alive} / ${sample.sideTotals[1].initial} men`;
    $('turnLabel').textContent = sample.finished
      ? `Resolved Turn ${sample.outcome.turns} · Winner: House ${replay.sides[sample.outcome.winner]?.house ?? sample.outcome.winner} (${sample.outcome.outcome})`
      : `Battle of Delmont Field · Turn ${sample.turn} / ${sample.totalTurns}`;
    $('evLines').innerHTML = (sample.events.length ? sample.events.slice(0, 6) : ['Formations advancing across Delmont Field.'])
      .map(e => `<div>• ${e}</div>`).join('');
    scrub.value = String(Math.round(tTurn * 100));

    // Camera
    const vis = sample.units.filter(u => u.visible);
    const cx = vis.length ? vis.reduce((s, u) => s + u.x, 0) / vis.length : W * 0.5;
    const cz = vis.length ? vis.reduce((s, u) => s + u.z, 0) / vis.length : H * 0.5;
    if (camMode === 'overview') {
      camera.position.set(cx, 54, cz + 72);
      camera.lookAt(cx, 1.5, cz);
    } else if (camMode === 'frontline') {
      camera.position.set(cx - 26, 10.5, cz + 28);
      camera.lookAt(cx, 2.2, cz);
    } else {
      const cav = vis.find(u => u.mounted) ?? vis[0];
      if (cav) { camera.position.set(cav.x - 16, cav.y + 6.5, cav.z + 18); camera.lookAt(cav.x, cav.y + 1.8, cav.z); }
    }

    for (const m of mixers) m.mx.update(movingMap.get(m.unitId) ? dt : dt * 0.2);
    renderer.render(scene, camera);
  }

  let frames = 0, lastPerf = performance.now(), fps = 0;
  const clock = new THREE.Clock();
  applySample(sampleBattleReplayAt(replay, 0), 1 / 30);

  globalThis.__tacticalBattleDebug = {
    replay,
    setManual: v => { manual = !!v; },
    setPlaying: v => { playing = !!v; },
    setCam,
    setTurn: t => { tTurn = Math.max(0, Math.min(maxTurn, t)); applySample(sampleBattleReplayAt(replay, tTurn), 1 / 30); },
    getSample: () => lastSample,
    getStats: () => ({units: units3d.size, turns: replay.turns.length, tTurn, camMode, fps, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, outcome: replay.outcome}),
  };

  function loop() {
    requestAnimationFrame(loop);
    if (manual) return;
    const dt = Math.min(0.05, clock.getDelta());
    if (playing) { tTurn = Math.min(maxTurn, tTurn + dt * 0.65); }
    applySample(sampleBattleReplayAt(replay, tTurn), dt);
    frames++;
    if (performance.now() - lastPerf > 1000) {
      fps = frames;
      $('perfLabel').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  loop();
}
boot().catch(e => { $('turnLabel').textContent = 'Battle replay error: ' + e.message; });
