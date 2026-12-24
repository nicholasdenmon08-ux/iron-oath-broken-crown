// ROUND 160: Playable 3D 10v10 Company Skirmish Replay (Dev Only, PROVISIONAL)
// Reuses Clive's authoritative `tests/fixtures/company-10v10.json` (`replayVersion: 1`, `kind: 'skirmish'`),
// verified rigged CC0 G6 warriors + Gothic commander knights, kite shields, steel-blue atmosphere,
// and engine-neutral timeline playback (NEVER computes damage or outcomes client-side).
import {buildCompanySkirmishPlan, sampleCompanySkirmishAt} from './company-combat-replay.js';
import {heraldryToClothStyle} from './character-appearance.js';

const $ = id => document.getElementById(id);

function makeBannerTex(field = '#e8e4d8', other = '#23201d', charge = 'crescent') {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = field; c.fillRect(0, 0, 128, 256);
  c.fillStyle = other; c.fillRect(0, 102, 128, 48);
  c.fillStyle = '#cba964'; c.fillRect(0, 0, 128, 12); c.fillRect(0, 244, 128, 12);
  if (charge === 'none') return cv;
  c.fillStyle = charge === 'star' ? '#f0d88a' : '#c7a14d';
  if (charge === 'star') {
    c.beginPath();
    for (let k = 0; k < 16; k++) {
      const r = k % 2 ? 12 : 28, a = k * Math.PI / 8 - Math.PI / 2;
      c.lineTo(64 + Math.cos(a) * r, 54 + Math.sin(a) * r);
    }
    c.closePath(); c.fill();
  } else {
    c.beginPath(); c.arc(64, 54, 24, 0, Math.PI * 2); c.fill();
    c.fillStyle = field; c.beginPath(); c.arc(73, 49, 19, 0, Math.PI * 2); c.fill();
  }
  return cv;
}

function makeLabelCanvas(name, hpPct, status, sideColor) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 72;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, 256, 72);
  c.fillStyle = 'rgba(10,15,24,0.80)';
  c.beginPath(); c.roundRect(14, 6, 228, 56, 10); c.fill();
  c.strokeStyle = sideColor; c.lineWidth = 2;
  c.beginPath(); c.roundRect(15, 7, 226, 54, 9); c.stroke();
  c.fillStyle = '#efe6d2'; c.font = '600 18px Georgia, serif'; c.textAlign = 'center';
  c.fillText(name.slice(0, 22), 128, 28, 210);
  // HP bar
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(30, 40, 196, 10);
  const barCol = status === 'down' ? '#82282a' : status === 'surrendered' ? '#c8cfd8' : status === 'retreated' ? '#7a8ea4' : (hpPct > 0.5 ? '#59a468' : hpPct > 0.25 ? '#d4a93a' : '#c94338');
  c.fillStyle = barCol; c.fillRect(30, 40, Math.max(0, Math.round(196 * hpPct)), 10);
  return cv;
}

async function boot() {
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, replayResp, modelsResp] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch('/dev/slice/company-10v10.json').then(r => { if (!r.ok) throw Error('Replay HTTP ' + r.status); return r.json(); }),
    fetch('/dev/slice/models').then(r => r.ok ? r.json() : {models: []}).catch(() => ({models: []})),
  ]);

  const plan = buildCompanySkirmishPlan(replayResp, {actStepMs: 220, actDurationMs: 460, roundGapMs: 420});
  const byId = new Map((modelsResp.models ?? []).map(m => [m.id, m]));
  const loader = new GLTFLoader();
  const loadOpt = async url => { try { return await loader.loadAsync(url); } catch { return null; } };
  const loadModel = id => { const r = byId.get(id); return r ? loadOpt(r.url) : Promise.resolve(null); };

  const [guardGltf, soldierGltf, knightGltf, shieldGltf, firGltf] = await Promise.all([
    loadModel('slice:g6-walk:g6_male_guard_heavy'),
    loadModel('slice:g6-walk:g6_male_soldier_medium'),
    loadOpt('/dev/slice/benchmark-asset/delmont_knight_realistic.glb'),
    loadOpt('/dev/slice/delmont-prop/kite_shield_lod1400.glb'),
    loadOpt('/dev/slice/benchmark-asset/fir_sapling_lod1.glb'),
  ]);

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b2b3f);
  scene.fog = new THREE.FogExp2(0x1b2b3f, 0.014);
  const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 220);

  // Steel-blue atmospheric lighting + warm battlefield fire accents
  const hemi = new THREE.HemisphereLight(0x88acd4, 0x222922, 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xe4ecf8, 1.55);
  sun.position.set(18, 30, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -22; sun.shadow.camera.right = 22; sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x7ca2cc, 0.72); rim.position.set(-18, 14, -20); scene.add(rim);

  // Sculpted meadow clearing + dirt skirmish ground
  const groundGeo = new THREE.PlaneGeometry(120, 120, 48, 48); groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position, gc = new Float32Array(gp.count * 3), tmpC = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), r = Math.hypot(x, z);
    const hill = Math.max(0, (r - 14) * 0.08) * (0.6 + 0.4 * Math.sin(x * 0.12) * Math.cos(z * 0.12));
    gp.setY(i, hill);
    const mud = Math.max(0, 1 - r / 13);
    tmpC.setHex(0x364430).lerp(new THREE.Color(0x4b4335), mud * 0.78);
    gc.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3)); groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.94, metalness: 0.02}));
  ground.receiveShadow = true; scene.add(ground);

  // Pine treeline perimeter & warm camp braziers
  if (firGltf) {
    const src = firGltf.scene; src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    const sc = 7.8 / Math.max(0.1, box.getSize(new THREE.Vector3()).y);
    const pts = [];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2, rad = 19 + (i % 4) * 4.5;
      pts.push({x: Math.cos(a) * rad, z: Math.sin(a) * rad, ry: i * 1.7, s: sc * (0.85 + (i % 5) * 0.1)});
    }
    const dum = new THREE.Object3D();
    src.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(0, -box.min.y, 0);
      const im = new THREE.InstancedMesh(g, o.material, pts.length);
      im.receiveShadow = true;
      pts.forEach((p, idx) => { dum.position.set(p.x, 0, p.z); dum.rotation.set(0, p.ry, 0); dum.scale.setScalar(p.s); dum.updateMatrix(); im.setMatrixAt(idx, dum.matrix); });
      im.instanceMatrix.needsUpdate = true; scene.add(im);
    });
  }
  const brazierMat = new THREE.MeshStandardMaterial({color: 0x262a30, metalness: 0.72, roughness: 0.48});
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff9438});
  for (const [bx, bz] of [[-9.5, -6.5], [9.5, -6.5], [-9.5, 6.5], [9.5, 6.5]]) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.22, 0.45, 8), brazierMat); bowl.position.set(bx, 0.65, bz); scene.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 7), flameMat); flame.position.set(bx, 1.08, bz); scene.add(flame);
    const pt = new THREE.PointLight(0xff8c34, 22, 20, 1.5); pt.position.set(bx, 1.5, bz); scene.add(pt);
  }

  // Side colour metadata from Clive's authoritative fixture
  const sideColours = [0, 1].map(side => {
    const cmd = plan.fighters.find(f => f.side === side && f.place === 0) ?? plan.fighters.find(f => f.side === side);
    return {
      field: cmd?.look?.heraldry?.colours?.field ?? (side === 0 ? '#e8e4d8' : '#2b4f8c'),
      other: cmd?.look?.heraldry?.colours?.other ?? (side === 0 ? '#23201d' : '#d4a93a'),
      charge: cmd?.look?.heraldry?.charge ?? (side === 0 ? 'crescent' : 'star'),
    };
  });
  $('s0Name').textContent = plan.sides[0]?.name ?? 'Side 0';
  $('s1Name').textContent = plan.sides[1]?.name ?? 'Side 1';
  $('sw0').style.background = `linear-gradient(135deg, ${sideColours[0].field} 55%, ${sideColours[0].other} 55%)`;
  $('sw1').style.background = `linear-gradient(135deg, ${sideColours[1].field} 55%, ${sideColours[1].other} 55%)`;

  // Spawn 20 individual articulated combatants!
  const actors = new Map();
  const mixers = [];
  const sparkPool = [];
  const sparkGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({color: 0xffd27a, transparent: true, opacity: 0}));
    m.visible = false; scene.add(m); sparkPool.push(m);
  }

  for (const f of plan.fighters) {
    const isCmd = f.rank === 'commander' || f.place === 0;
    const style = heraldryToClothStyle(f.look, f.id, f.name);
    const fieldHex = f.look?.heraldry?.colours?.field ?? sideColours[f.side].field;
    const otherHex = f.look?.heraldry?.colours?.other ?? sideColours[f.side].other;
    const holder = new THREE.Group(); holder.name = 'fighter_' + f.id;

    // Select real rigged model: Gothic realistic knight for commanders, G6 heavy guard for front rank, G6 medium soldier for rear rank
    const srcGltf = (isCmd && knightGltf) ? knightGltf : ((f.place % 2 === 0 ? guardGltf : soldierGltf) ?? guardGltf ?? soldierGltf ?? knightGltf);
    let rig = null, mixer = null, actions = {};
    if (srcGltf) {
      rig = cloneSkeleton(srcGltf.scene);
      const targetH = isCmd ? 1.88 : (f.rank === 'veteran' ? 1.80 : 1.74);
      const b0 = new THREE.Box3().setFromObject(rig);
      rig.scale.multiplyScalar(targetH / Math.max(0.1, b0.getSize(new THREE.Vector3()).y));
      const b1 = new THREE.Box3().setFromObject(rig);
      rig.position.y = -b1.min.y;
      const fieldCol = new THREE.Color(fieldHex), otherCol = new THREE.Color(otherHex);
      rig.traverse(o => {
        if (!o.isMesh) return;
        if (/icosphere/i.test(o.name)) { o.visible = false; return; }
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        if (o.material) {
          const mt = o.material.clone();
          const tag = `${o.name} ${mt.name ?? ''}`.toLowerCase();
          if (/tabard|cloth|surcoat|tunic|cape|cloak|shirt|fabric/.test(tag)) {
            mt.color.copy(fieldCol); mt.roughness = 0.90; mt.metalness = 0.02;
          } else if (/shield|crest|trim|plume/.test(tag)) {
            mt.color.copy(otherCol); mt.roughness = 0.65;
          } else if (!/skin|face|hair|eye/.test(tag)) {
            mt.color.lerp(fieldCol, 0.24);
            mt.roughness = Math.max(0.42, mt.roughness ?? 0.55);
            mt.metalness = Math.min(0.65, mt.metalness ?? 0.45);
          }
          o.material = mt;
        }
      });
      holder.add(rig);

      if (srcGltf.animations?.length) {
        mixer = new THREE.AnimationMixer(rig);
        mixers.push(mixer);
        const findClip = re => srcGltf.animations.find(c => re.test(c.name));
        const idleC = findClip(/(^|[_|])idle$/i) ?? findClip(/idle/i) ?? srcGltf.animations[0];
        const walkC = findClip(/walk/i) ?? findClip(/run/i) ?? idleC;
        const atkC  = findClip(/attack|slash|swing|punch/i) ?? walkC;
        const defC  = findClip(/pray|block|guard|interact/i) ?? idleC;
        actions = {
          idle: mixer.clipAction(idleC),
          walk: mixer.clipAction(walkC),
          attack: mixer.clipAction(atkC),
          defend: mixer.clipAction(defC),
        };
        actions.idle.play();
      }
    }

    // Heraldic base ring (clean side readability even in wide tactical view)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(isCmd ? 0.54 : 0.40, isCmd ? 0.68 : 0.50, 24),
      new THREE.MeshBasicMaterial({color: isCmd ? 0xd8b468 : new THREE.Color(fieldHex), transparent: true, opacity: isCmd ? 0.95 : 0.72, side: THREE.DoubleSide}),
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; holder.add(ring);

    // Heraldic shield & steel weapon silhouette for clear combat readability
    if (f.look?.worn?.off && shieldGltf) {
      const sh = shieldGltf.scene.clone(true);
      const sb = new THREE.Box3().setFromObject(sh);
      sh.scale.multiplyScalar(0.76 / Math.max(0.1, sb.getSize(new THREE.Vector3()).y));
      sh.traverse(m => { if (m.isMesh && m.material) { const mt = m.material.clone(); mt.color.set(fieldHex).lerp(new THREE.Color(otherHex), 0.25); m.material = mt; } });
      sh.position.set(0.36, 1.02, 0.22); sh.rotation.y = 0.55;
      holder.add(sh);
    }

    // Tall fluttering house banner behind each commander!
    let bannerCloth = null;
    if (isCmd) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 3.3, 8), brazierMat);
      pole.position.set(-0.48, 1.65, -0.35); holder.add(pole);
      const bTex = new THREE.CanvasTexture(makeBannerTex(fieldHex, otherHex, style.shape)); bTex.colorSpace = THREE.SRGBColorSpace;
      bannerCloth = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 1.55, 6, 4), new THREE.MeshStandardMaterial({map: bTex, roughness: 0.92, side: THREE.DoubleSide}));
      bannerCloth.position.set(-0.48, 2.48, -0.35); holder.add(bannerCloth);
    }

    // Compact overhead label/HP sprite (always shown on commanders + wounded/active fighters)
    const lblCv = makeLabelCanvas(isCmd ? f.name : `${f.name.split(' ')[0]}`, 1, 'fighting', fieldHex);
    const lblTex = new THREE.CanvasTexture(lblCv); lblTex.colorSpace = THREE.SRGBColorSpace;
    const lblSprite = new THREE.Sprite(new THREE.SpriteMaterial({map: lblTex, transparent: true, opacity: isCmd ? 0.94 : 0.72, depthTest: false}));
    lblSprite.scale.set(isCmd ? 1.95 : 1.25, isCmd ? 0.55 : 0.35, 1);
    lblSprite.position.set(0, isCmd ? 2.38 : 2.15, 0);
    lblSprite.renderOrder = 25;
    holder.add(lblSprite);

    scene.add(holder);
    actors.set(f.id, {
      f, holder, rig, ring, bannerCloth, lblSprite, lblTex,
      actions, activeClip: 'idle', lastHp: f.maxHp, lastStatus: 'fighting', fieldHex, isCmd,
    });
  }

  // Camera modes & orbit drag
  let camMode = 'tactical', orbitYaw = 0.42, orbitPitch = 0.48, orbitDist = 17.5;
  let playing = true, playMs = 0, manual = false;
  const scrub = $('scrub'); scrub.max = String(Math.round(plan.totalMs));
  const setCam = mode => {
    camMode = mode;
    for (const b of document.querySelectorAll('[data-cam]')) b.classList.toggle('active', b.dataset.cam === mode);
  };
  for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => setCam(b.dataset.cam);
  $('playBtn').onclick = () => { playing = !playing; $('playBtn').textContent = playing ? 'Pause' : 'Play'; $('playBtn').classList.toggle('active', playing); };
  $('restartBtn').onclick = () => { playMs = 0; playing = true; $('playBtn').textContent = 'Pause'; };
  scrub.addEventListener('input', () => { playMs = Number(scrub.value); applySample(sampleCompanySkirmishAt(plan, playMs), 0.016); });
  $('exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], {type: 'application/json'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'company-10v10-timeline.json'; a.click();
  };
  let drag = false, lx = 0, ly = 0;
  $('view').addEventListener('pointerdown', e => { drag = true; lx = e.clientX; ly = e.clientY; });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', e => { if (!drag) return; orbitYaw -= (e.clientX - lx) * 0.007; orbitPitch = Math.max(0.12, Math.min(1.15, orbitPitch + (e.clientY - ly) * 0.005)); lx = e.clientX; ly = e.clientY; });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  const switchClip = (a, next) => {
    if (!a.actions[next] || a.activeClip === next) return;
    a.actions[a.activeClip]?.fadeOut(0.14);
    a.actions[next].reset().fadeIn(0.14).play();
    a.activeClip = next;
  };

  let lastSample = null;
  function applySample(sample, dt) {
    lastSample = sample;
    const tSec = sample.timeMs / 1000;
    for (const sf of sample.fighters) {
      const a = actors.get(sf.id); if (!a) continue;
      a.holder.position.set(sf.x, 0, sf.z);
      a.holder.rotation.y = sf.yaw;
      // Pose silhouette & animation state (strictly mirrors authoritative status & cue!)
      if (a.rig) {
        if (sf.status === 'down') {
          a.rig.rotation.x = -Math.PI * 0.46; a.rig.position.y = 0.22;
          switchClip(a, 'idle');
        } else if (sf.status === 'surrendered') {
          a.rig.rotation.x = 0.18; a.rig.position.y = -0.35;
          switchClip(a, 'defend');
        } else {
          a.rig.rotation.x = 0; a.rig.position.y = 0;
          if (sf.pose === 'sword_strike' || sf.pose === 'heavy_cleave') {
            a.rig.rotation.x = 0.16; switchClip(a, 'attack');
          } else if (sf.pose === 'hit_recoil' || sf.pose === 'wound_stagger') {
            a.rig.rotation.x = -0.18; switchClip(a, 'defend');
          } else if (sf.pose === 'shield_brace' || sf.pose === 'blade_parry') {
            a.rig.rotation.x = 0.06; switchClip(a, 'defend');
          } else if (sf.speed > 0.4 || sf.status === 'retreated') {
            switchClip(a, 'walk');
          } else {
            switchClip(a, 'idle');
          }
        }
      }
      if (a.bannerCloth) a.bannerCloth.rotation.y = Math.sin(tSec * 3.8 + sf.side) * 0.18;
      if (sf.hp !== a.lastHp || sf.status !== a.lastStatus) {
        a.lastHp = sf.hp; a.lastStatus = sf.status;
        const cv = makeLabelCanvas(a.isCmd ? sf.name : sf.name.split(' ')[0], Math.max(0, sf.hp / Math.max(1, sf.maxHp)), sf.status, a.fieldHex);
        a.lblTex.image = cv; a.lblTex.needsUpdate = true;
      }
    }

    // Active blow / parry / block spark cues
    for (let i = 0; i < sparkPool.length; i++) {
      const sp = sparkPool[i], cue = sample.activeCues[i];
      if (!cue || !cue.target) { sp.visible = false; continue; }
      const tgtId = cue.counterBlowToAttacker ? cue.by : cue.target;
      const targetA = actors.get(tgtId);
      if (!targetA) { sp.visible = false; continue; }
      const u = Math.max(0, Math.min(1, (sample.timeMs - cue.startMs) / Math.max(1, cue.durationMs)));
      sp.visible = true;
      sp.position.set(targetA.holder.position.x, 1.25 + Math.sin(u * Math.PI) * 0.45, targetA.holder.position.z);
      sp.scale.setScalar(0.8 + Math.sin(u * Math.PI) * 1.9);
      sp.material.color.set(cue.accent);
      sp.material.opacity = Math.sin(u * Math.PI) * 0.92;
    }

    // Update HUD
    const s0 = sample.sideStats[0], s1 = sample.sideStats[1];
    $('s0Meta').textContent = `${s0.fighting} fighting · ${s0.down} down · ${s0.surrendered} yield · morale ${s0.avgMorale} · ${plan.orders[s0.order] ?? s0.order}`;
    $('s1Meta').textContent = `${s1.fighting} fighting · ${s1.down} down · ${s1.surrendered} yield · morale ${s1.avgMorale} · ${plan.orders[s1.order] ?? s1.order}`;
    $('roundLabel').textContent = sample.finished
      ? `Resolved in ${plan.outcome.rounds} rounds · Winner: ${plan.sides[plan.outcome.winner]?.name ?? 'Draw'}`
      : `10v10 Skirmish · Round ${sample.round} / ${sample.totalRounds}`;
    $('orderLabel').textContent = `Northwatch: ${plan.orders[s0.order] ?? s0.order}  |  Southmere: ${plan.orders[s1.order] ?? s1.order}`;
    scrub.value = String(Math.round(sample.timeMs));

    if (sample.activeCues.length) {
      $('logLines').innerHTML = sample.activeCues.slice(-5).map(c => {
        const who = actors.get(c.by)?.f?.name?.split(' ').slice(0, 2).join(' ') ?? c.by;
        const tgt = c.target ? (actors.get(c.target)?.f?.name?.split(' ').slice(0, 2).join(' ') ?? c.target) : '';
        const extra = c.counterBlowToAttacker ? ` <b>PARRIED (-${c.damage} to attacker)</b>` : (c.damage > 0 ? ` <b>-${c.damage} HP</b>` : '');
        return `<div>• ${who}: ${c.action}${tgt ? ' → ' + tgt : ''} (${c.result})${extra}</div>`;
      }).join('');
    }

    // Update camera
    if (camMode === 'tactical') {
      camera.position.set(Math.sin(orbitYaw) * orbitDist, Math.max(4.5, Math.sin(orbitPitch) * orbitDist + 3.2), Math.cos(orbitYaw) * orbitDist);
      camera.lookAt(0, 1.0, 0);
    } else if (camMode === 'ground') {
      const a = 0.65 + tSec * 0.08;
      camera.position.set(Math.sin(a) * 9.8, 2.35, Math.cos(a) * 9.8);
      camera.lookAt(0, 1.25, 0);
    } else {
      const c0 = actors.get(plan.sides[0]?.commander)?.holder.position ?? new THREE.Vector3(0, 0, -2);
      const c1 = actors.get(plan.sides[1]?.commander)?.holder.position ?? new THREE.Vector3(0, 0, 2);
      const mid = c0.clone().add(c1).multiplyScalar(0.5);
      camera.position.set(mid.x + 6.2, 2.6, mid.z + 3.8);
      camera.lookAt(mid.x, 1.35, mid.z);
    }
    for (const m of mixers) m.update(dt);
    renderer.render(scene, camera);
  }

  let frames = 0, lastPerf = performance.now(), fps = 0;
  const clock = new THREE.Clock();
  applySample(sampleCompanySkirmishAt(plan, 0), 0.016);

  globalThis.__companySkirmishDebug = {
    plan,
    setManual: v => { manual = !!v; },
    setPlaying: v => { playing = !!v; },
    setCam,
    setTimeMs: ms => { playMs = Math.max(0, Math.min(plan.totalMs, ms)); applySample(sampleCompanySkirmishAt(plan, playMs), 1 / 30); },
    getSample: () => lastSample,
    getStats: () => ({
      fighters: actors.size,
      rounds: plan.rounds.length,
      totalMs: plan.totalMs,
      playMs,
      camMode,
      fps,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      outcome: plan.outcome,
    }),
  };

  function loop() {
    requestAnimationFrame(loop);
    if (manual) return;
    const dt = Math.min(0.05, clock.getDelta());
    if (playing) {
      playMs += dt * 1000;
      if (playMs > plan.totalMs) playMs = plan.totalMs;
    }
    applySample(sampleCompanySkirmishAt(plan, playMs), dt);
    frames++;
    if (performance.now() - lastPerf > 1000) {
      fps = frames;
      $('perfLabel').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  loop();
}
boot().catch(e => { $('roundLabel').textContent = 'Replay error: ' + e.message; });
