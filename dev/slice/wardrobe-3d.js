// ROUND 161: Full-Body Rotatable 3D Knight Wardrobe Preview (Dev Only, PROVISIONAL)
// Reads authoritative /wardrobe when signed in (never invents/grants items client-side), renders
// real Gothic knight + draped heraldic surcoat + arming sword / bearded axe + heater / round shield +
// caparisoned destrier mount, and honestly marks unmodeled slots as "No 3D mesh yet".
import {heraldryToClothStyle} from './character-appearance.js';
import {item3dStatus, summarizeWardrobe3dCoverage} from './wardrobe-3d-catalog.js';

const $ = id => document.getElementById(id);
const token = localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';

const SLOT_ORDER = [
  ['head', 'Head'], ['torso', 'Body'], ['shoulders', 'Shoulders'], ['arms', 'Arms'],
  ['hands', 'Hands'], ['legs', 'Legs'], ['feet', 'Feet'], ['cloak', 'Surcoat / Cloak'],
  ['main', 'Main Hand'], ['off', 'Off Hand'], ['accessory', 'Accessory'], ['mount', 'Mount'],
];

const HOUSE_PRESETS = {
  delmont:   {house: 'delmont',   field: 'argent', other: 'sable',  division: 'fess',      charge: 'crescent', colours: {field: '#e3dccb', other: '#1b1c20'}},
  mccray:    {house: 'mccray',    field: 'purpure',other: 'or',     division: 'chevron',   charge: 'lion',     colours: {field: '#5e3570', other: '#d4a93a'}},
  halvar:    {house: 'halvar',    field: 'azure',  other: 'argent', division: 'per-pale',  charge: 'eagle',    colours: {field: '#2b4f8c', other: '#cfd8e0'}},
  stevenson: {house: 'stevenson', field: 'vert',   other: 'or',     division: 'per-bend',  charge: 'stag',     colours: {field: '#2f6b3a', other: '#b89452'}},
  humphreys: {house: 'humphreys', field: 'gules',  other: 'or',     division: 'quarterly', charge: 'lion',     colours: {field: '#9c2b2e', other: '#d4a93a'}},
  yamamah:   {house: 'yamamah',   field: 'or',     other: 'azure',  division: 'per-fess',  charge: 'star',     colours: {field: '#c98e2b', other: '#1d7e8a'}},
};

const FIXTURE_WORN = {
  head: {type: 'great_helm', name: 'Great helm'},
  torso: {type: 'coat_of_plates', name: 'Coat of plates'},
  shoulders: {type: 'steel_spaulders', name: 'Steel spaulders'},
  arms: {type: 'vambraces', name: 'Vambraces'},
  hands: {type: 'gauntlets', name: 'Gauntlets'},
  legs: {type: 'mail_chausses', name: 'Mail chausses'},
  feet: {type: 'riding_boots', name: 'Riding boots'},
  cloak: {type: 'heraldic_surcoat', name: 'Heraldic surcoat'},
  main: {type: 'arming_sword', name: 'Arming sword'},
  off: {type: 'heater_shield', name: 'Heater shield'},
  mount: {type: 'destrier', name: 'Destrier'},
};

function drawCharge(c, shape, cx, cy, r, fg, bg) {
  if (shape === 'none') return;
  c.save(); c.fillStyle = fg;
  if (shape === 'star') {
    c.beginPath();
    for (let k = 0; k < 16; k++) { const rr = k % 2 ? r * 0.44 : r * 1.04, a = k * Math.PI / 8 - Math.PI / 2; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    c.closePath(); c.fill();
  } else if (shape === 'eagle') {
    c.beginPath();
    c.moveTo(cx, cy - r * 0.85); c.lineTo(cx + r * 0.24, cy - r * 0.42); c.lineTo(cx + r * 0.98, cy - r * 0.52);
    c.lineTo(cx + r * 0.72, cy + r * 0.15); c.lineTo(cx + r * 0.25, cy + r * 0.08); c.lineTo(cx + r * 0.42, cy + r * 0.84);
    c.lineTo(cx, cy + r * 0.52); c.lineTo(cx - r * 0.42, cy + r * 0.84); c.lineTo(cx - r * 0.25, cy + r * 0.08);
    c.lineTo(cx - r * 0.72, cy + r * 0.15); c.lineTo(cx - r * 0.98, cy - r * 0.52); c.lineTo(cx - r * 0.24, cy - r * 0.42);
    c.closePath(); c.fill();
  } else if (shape === 'stag') {
    c.beginPath(); c.arc(cx, cy + r * 0.22, r * 0.34, 0, Math.PI * 2); c.fill();
    c.strokeStyle = fg; c.lineWidth = r * 0.16; c.lineCap = 'round';
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(cx + s * r * 0.18, cy - r * 0.02); c.quadraticCurveTo(cx + s * r * 0.78, cy - r * 0.35, cx + s * r * 0.64, cy - r * 0.88); c.stroke();
    }
  } else if (shape === 'lion') {
    c.beginPath();
    c.moveTo(cx - r * 0.48, cy + r * 0.75); c.lineTo(cx - r * 0.62, cy - r * 0.15); c.lineTo(cx - r * 0.15, cy - r * 0.82);
    c.lineTo(cx + r * 0.45, cy - r * 0.65); c.lineTo(cx + r * 0.72, cy - r * 0.12); c.lineTo(cx + r * 0.28, cy + r * 0.20);
    c.lineTo(cx + r * 0.58, cy + r * 0.78); c.lineTo(cx + r * 0.05, cy + r * 0.48); c.closePath(); c.fill();
  } else {
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = bg; c.beginPath(); c.arc(cx + r * 0.40, cy - r * 0.10, r * 0.84, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function makeSurcoatTex(THREE, style) {
  const W = 512, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = style.field; c.fillRect(0, 0, W, H);
  c.fillStyle = style.band;
  if (style.division === 'per-pale') c.fillRect(W * 0.5, 0, W * 0.5, H);
  else if (style.division === 'per-fess') c.fillRect(0, H * 0.5, W, H * 0.5);
  else if (style.division === 'quarterly') { c.fillRect(W * 0.5, 0, W * 0.5, H * 0.5); c.fillRect(0, H * 0.5, W * 0.5, H * 0.5); }
  else if (style.division === 'chevron') {
    c.beginPath(); c.moveTo(0, H * 0.68); c.lineTo(W * 0.5, H * 0.42); c.lineTo(W, H * 0.68);
    c.lineTo(W, H * 0.80); c.lineTo(W * 0.5, H * 0.54); c.lineTo(0, H * 0.80); c.closePath(); c.fill();
  } else if (style.division === 'per-bend') {
    c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, H); c.closePath(); c.fill();
  } else c.fillRect(0, H * 0.58, W, H * 0.13);
  for (let y = 0; y < H; y += 2) { c.fillStyle = 'rgba(96,80,52,0.04)'; c.fillRect(0, y, W, 1); }
  drawCharge(c, style.shape, W * 0.5, H * 0.22, 72, style.charge, style.field);
  c.fillStyle = style.trim; c.fillRect(0, H * 0.965, W, H * 0.035);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

async function boot() {
  const [THREE, {GLTFLoader}] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
  ]);
  const loader = new GLTFLoader();
  const loadOpt = async url => { try { return await loader.loadAsync(url); } catch { return null; } };

  // Fetch authoritative /wardrobe if signed in (read-only on load)
  let authData = null;
  if (token) {
    try {
      const r = await fetch('/wardrobe', {headers: {Authorization: 'Bearer ' + token}});
      if (r.ok) authData = await r.json();
    } catch {}
  }

  const [knightGltf, horseGltf, kiteGltf, roundGltf, axeGltf] = await Promise.all([
    loadOpt('/dev/slice/benchmark-asset/delmont_knight_realistic.glb'),
    loadOpt('/dev/slice/benchmark-asset/delmont_horse_realistic.glb'),
    loadOpt('/dev/slice/delmont-prop/kite_shield_lod1400.glb'),
    loadOpt('/dev/slice/delmont-prop/mk_shield_wooden.glb'),
    loadOpt('/dev/slice/delmont-prop/mk_axe_bronze.glb'),
  ]);

  const canvas = $('view'), host = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 80);

  // Studio Gothic armory lighting (steel-blue key, warm hearth rim, crisp ground bounce)
  scene.add(new THREE.HemisphereLight(0x88acd4, 0x26201c, 0.95));
  const key = new THREE.DirectionalLight(0xf2f4f8, 1.85);
  key.position.set(3.2, 5.2, 4.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); scene.add(key);
  const warm = new THREE.PointLight(0xffa452, 26, 12, 1.5); warm.position.set(-2.6, 2.2, 2.0); scene.add(warm);
  const rim = new THREE.DirectionalLight(0x7ca6d8, 1.05); rim.position.set(-3.0, 3.6, -4.2); scene.add(rim);

  // Carved Castle Delmont stone dais turntable
  const turntable = new THREE.Group(); scene.add(turntable);
  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.72, 0.24, 32),
    new THREE.MeshStandardMaterial({color: 0x454b54, roughness: 0.88, metalness: 0.05}),
  );
  dais.position.y = -0.12; dais.receiveShadow = true; turntable.add(dais);
  const brassRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.56, 0.025, 10, 48),
    new THREE.MeshStandardMaterial({color: 0xb59148, roughness: 0.42, metalness: 0.78}),
  );
  brassRing.rotation.x = Math.PI / 2; brassRing.position.y = 0.0; turntable.add(brassRing);

  // Prepare knight rig + real modular equipment sockets
  let knightRoot = null, bones = {}, tabardMeshes = [], horseRoot = null, saddleAnchor = null;
  let swordMesh = null, axeMesh = null, heaterMesh = null, roundMesh = null;
  const shieldMats = [], horseCaparisonMats = [], horseCoatMats = [];
  let knightFootY = 0, horseGroundY = 0;

  if (knightGltf) {
    knightRoot = knightGltf.scene;
    const kb = new THREE.Box3().setFromObject(knightRoot);
    knightRoot.scale.multiplyScalar(1.86 / Math.max(0.1, kb.getSize(new THREE.Vector3()).y));
    knightRoot.traverse(o => {
      if (o.isBone && !bones[o.name]) bones[o.name] = {bone: o, rest: o.quaternion.clone()};
      if (!o.isMesh) return;
      if (/icosphere/i.test(o.name)) { o.visible = false; return; }
      o.castShadow = true; o.receiveShadow = true;
      const isCloth = /tabard|cloth|surcoat/i.test(o.name + ' ' + (o.material?.name ?? ''));
      const mt = o.material.clone();
      if (isCloth) { mt.roughness = 0.93; mt.metalness = 0.02; tabardMeshes.push(o); }
      else { mt.roughness = 0.44; mt.metalness = 0.56; }
      o.material = mt;
    });
    for (const s of ['L', 'R']) {
      bones['leg_upper_' + s]?.bone.scale.setScalar(1.14);
      bones['foot_' + s]?.bone.scale.setScalar(1 / 1.14);
    }
    knightRoot.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(knightRoot);
    knightFootY = -b2.min.y;
    knightRoot.position.y = knightFootY;
    turntable.add(knightRoot);

    // Relaxed heroic arm posture
    const setBone = (name, rx, ry, rz) => {
      const e = bones[name]; if (!e) return;
      e.bone.quaternion.copy(e.rest).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')));
    };
    setBone('arm_upper_L', -0.06, 0, 0.16); setBone('arm_upper_R', -0.10, 0, -0.18);
    setBone('arm_lower_L', -0.18, 0, 0);    setBone('arm_lower_R', -0.22, 0, 0);

    // Socket 1: Forged Arming Sword on palm_R
    const handR = bones.palm_R?.bone;
    if (handR) {
      const steel = new THREE.MeshStandardMaterial({color: 0xb2bac4, metalness: 0.78, roughness: 0.34});
      const iron = new THREE.MeshStandardMaterial({color: 0x3b4048, metalness: 0.7, roughness: 0.46});
      const grip = new THREE.MeshStandardMaterial({color: 0x3c2214, roughness: 0.88});
      const pom = new THREE.MeshStandardMaterial({color: 0xc29c4e, metalness: 0.78, roughness: 0.36});
      swordMesh = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.82, 0.048), steel); blade.position.y = 0.50; swordMesh.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.12, 4), steel); tip.position.y = 0.96; tip.rotation.y = Math.PI * 0.25; tip.scale.set(0.28, 1, 0.9); swordMesh.add(tip);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.21), iron); guard.position.y = 0.095; swordMesh.add(guard);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.16, 10), grip); swordMesh.add(handle);
      const pm = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), pom); pm.position.y = -0.098; swordMesh.add(pm);
      swordMesh.rotation.set(1.15, 0, 0); swordMesh.position.set(0.02, 0.06, 0.04);
      handR.add(swordMesh);

      if (axeGltf) {
        axeMesh = axeGltf.scene.clone(true);
        const ab = new THREE.Box3().setFromObject(axeMesh);
        axeMesh.scale.multiplyScalar(0.88 / Math.max(0.1, ab.getSize(new THREE.Vector3()).y));
        axeMesh.rotation.set(1.15, Math.PI * 0.5, 0); axeMesh.position.set(0.02, 0.04, 0.04);
        axeMesh.visible = false;
        handR.add(axeMesh);
      }
    }

    // Socket 2: Heater Shield & Round Shield on arm_lower_L
    const armL = bones.arm_lower_L?.bone;
    if (armL && kiteGltf) {
      heaterMesh = kiteGltf.scene.clone(true);
      const sb = new THREE.Box3().setFromObject(heaterMesh), sh = Math.max(0.1, sb.getSize(new THREE.Vector3()).y);
      heaterMesh.scale.multiplyScalar(0.84 / sh);
      heaterMesh.traverse(m => { if (m.isMesh && m.material) { const mt = m.material.clone(); m.material = mt; shieldMats.push(mt); } });
      heaterMesh.position.set(0.10, 0.08, 0.08); heaterMesh.rotation.set(0, 0.9, 0);
      armL.add(heaterMesh);
    }
    if (armL && roundGltf) {
      roundMesh = roundGltf.scene.clone(true);
      const rb = new THREE.Box3().setFromObject(roundMesh), rh = Math.max(0.1, rb.getSize(new THREE.Vector3()).y);
      roundMesh.scale.multiplyScalar(0.68 / rh);
      roundMesh.position.set(0.12, 0.06, 0.08); roundMesh.rotation.set(0, Math.PI * 0.5, 0);
      roundMesh.visible = false;
      armL.add(roundMesh);
    }
  }

  if (horseGltf) {
    horseRoot = horseGltf.scene;
    horseRoot.traverse(o => {
      if (o.name === 'SaddleSeat') saddleAnchor = o;
      if (o.isMesh && o.material) {
        const mt = o.material.clone();
        const tag = `${o.name} ${mt.name ?? ''}`;
        if (/caparison|trim/i.test(tag)) { mt.roughness = 0.90; mt.metalness = 0.02; horseCaparisonMats.push({mt, isTrim: /trim/i.test(tag)}); }
        else if (/coat/i.test(mt.name ?? '')) { mt.roughness = 0.62; horseCoatMats.push(mt); }
        o.material = mt; o.castShadow = true; o.receiveShadow = true;
      }
    });
    const hb0 = new THREE.Box3().setFromObject(horseRoot);
    horseRoot.scale.multiplyScalar(1.96 / Math.max(0.1, hb0.getSize(new THREE.Vector3()).y));
    const hb = new THREE.Box3().setFromObject(horseRoot);
    horseGroundY = -hb.min.y;
    horseRoot.position.set(0, horseGroundY, 0);
    horseRoot.visible = false;
    turntable.add(horseRoot);
  }

  // Wardrobe state (authoritative when signed in, fixture otherwise)
  const baseWorn = authData?.appearance?.worn ? structuredClone(authData.appearance.worn) : structuredClone(FIXTURE_WORN);
  const baseHeraldry = authData?.appearance?.heraldry ?? HOUSE_PRESETS.delmont;
  let state = {
    worn: structuredClone(baseWorn),
    heraldry: structuredClone(baseHeraldry),
    mountedPreview: false,
    previewDirty: false,
  };

  const applyVisualState = () => {
    const style = heraldryToClothStyle({heraldry: state.heraldry}, state.heraldry.house, state.heraldry.house);
    const hasSurcoat = state.worn.cloak?.type === 'heraldic_surcoat';
    const surTex = makeSurcoatTex(THREE, style);
    for (const tm of tabardMeshes) {
      tm.visible = hasSurcoat;
      tm.material.map?.dispose?.();
      tm.material.map = surTex;
      tm.material.color.set('#ffffff');
      tm.material.needsUpdate = true;
    }
    const shCol = new THREE.Color(style.field).lerp(new THREE.Color('#ffffff'), 0.25);
    for (const sm of shieldMats) { sm.color.copy(shCol); sm.needsUpdate = true; }
    for (const hc of horseCaparisonMats) { hc.mt.color.set(hc.isTrim ? style.band : style.field); hc.mt.needsUpdate = true; }
    for (const cm of horseCoatMats) { cm.color.set(style.coatColor); cm.needsUpdate = true; }

    const mainType = state.worn.main?.type ?? '';
    const offType = state.worn.off?.type ?? '';
    if (swordMesh) swordMesh.visible = mainType === 'arming_sword' && !state.mountedPreview;
    if (axeMesh) axeMesh.visible = mainType === 'bearded_axe' && !state.mountedPreview;
    if (heaterMesh) heaterMesh.visible = offType === 'heater_shield';
    if (roundMesh) roundMesh.visible = offType === 'round_shield';

    if (horseRoot && knightRoot) {
      horseRoot.visible = state.mountedPreview;
      if (state.mountedPreview) {
        horseRoot.updateMatrixWorld(true);
        const seat = new THREE.Vector3();
        if (saddleAnchor) saddleAnchor.getWorldPosition(seat); else seat.set(0, 1.48, 0);
        turntable.worldToLocal(seat);
        knightRoot.position.set(0, seat.y - 0.72, 0.04);
      } else {
        knightRoot.position.set(0, knightFootY, 0);
      }
    }

    // Update honest coverage UI
    const cov = summarizeWardrobe3dCoverage(state.worn);
    $('charTitle').textContent = authData?.appearance?.name ?? `House ${style.houseKey[0].toUpperCase() + style.houseKey.slice(1)} Knight`;
    $('authMeta').textContent = authData
      ? `Authoritative /wardrobe · Weight ${authData.weight}/${authData.limit} · ${cov.modeledCount}/${cov.totalEquipped} equipped rendered in 3D`
      : `Isolated fixture · ${cov.modeledCount}/${cov.totalEquipped} equipped rendered in 3D (sign in for live /wardrobe)`;
    $('goldChip').textContent = authData ? `${authData.gold} gold` : 'Dev Fixture';
    $('modeBadge').textContent = state.previewDirty ? 'Preview — Not Equipped' : 'Equipped';
    $('modeBadge').className = 'wChip' + (state.previewDirty ? ' preview' : '');

    const list = $('slotList'); list.replaceChildren();
    const postWardrobe = async body => {
      if (!token) return;
      const r = await fetch('/wardrobe', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify(body)});
      if (!r.ok) { const e = await r.json().catch(() => ({})); $('stageNote').textContent = 'Wardrobe refused: ' + (e.error || ('HTTP ' + r.status)); return; }
      const fresh = await fetch('/wardrobe', {headers: {Authorization: 'Bearer ' + token}}).then(x => x.ok ? x.json() : null);
      if (fresh) {
        authData = fresh;
        state.worn = structuredClone(fresh.appearance?.worn ?? {});
        if (fresh.appearance?.heraldry) state.heraldry = structuredClone(fresh.appearance.heraldry);
        state.previewDirty = false;
        $('stageNote').textContent = 'Equipment updated via authoritative /wardrobe';
        applyVisualState();
      }
    };
    for (const [slot, label] of SLOT_ORDER) {
      const it = state.worn[slot] ?? null;
      const info = it ? item3dStatus(it.type) : null;
      const row = document.createElement('div'); row.className = 'wSlot';
      row.innerHTML = `<div><b>${label}</b><small>${it ? (it.name ?? it.type) : 'Empty'}</small></div>` +
        (it ? `<span class="${info.status === 'modeled' ? 'meshok' : 'nomesh'}">${info.status === 'modeled' ? '3D Mesh' : 'No 3D mesh yet'}</span>` : '<small>—</small>');
      // When signed in and inspecting authoritative equipped state, clicking an equipped slot removes it via POST /wardrobe;
      // clicking an empty slot equips the first owned item for that slot via POST /wardrobe!
      if (authData && !state.previewDirty) {
        row.title = it ? `Remove ${it.name} (POST /wardrobe)` : `Equip owned item in ${label} slot (POST /wardrobe)`;
        row.onclick = () => {
          if (it) postWardrobe({action: 'remove', slot});
          else {
            const ownedForSlot = (authData.owned ?? []).find(o => o.slot === slot && !o.worn);
            if (ownedForSlot) postWardrobe({action: 'wear', item: ownedForSlot.id});
            else $('stageNote').textContent = `No unworn owned item for ${label} (buy at settlement market).`;
          }
        };
      }
      list.append(row);
    }

    const box = $('unmodeledNotice');
    if (cov.unmodeledCount > 0) {
      box.style.display = 'block';
      box.innerHTML = `<b>No 3D mesh yet (${cov.unmodeledCount}):</b> ${cov.unmodeled.map(u => u.name).join(', ')}. Kept honest — no placeholder geometry substituted.`;
    } else {
      box.style.display = 'none';
    }
    return cov;
  };

  // Controls
  $('houseSel').onchange = e => { state.heraldry = structuredClone(HOUSE_PRESETS[e.target.value] ?? HOUSE_PRESETS.delmont); state.previewDirty = true; applyVisualState(); };
  $('mainSel').onchange = e => { const t = e.target.value; if (t) state.worn.main = {type: t, name: e.target.selectedOptions[0].text.split(' (')[0]}; else delete state.worn.main; state.previewDirty = true; applyVisualState(); };
  $('offSel').onchange = e => { const t = e.target.value; if (t) state.worn.off = {type: t, name: e.target.selectedOptions[0].text.split(' (')[0]}; else delete state.worn.off; state.previewDirty = true; applyVisualState(); };
  $('cloakSel').onchange = e => { const t = e.target.value; if (t) state.worn.cloak = {type: t, name: e.target.selectedOptions[0].text.split(' (')[0]}; else delete state.worn.cloak; state.previewDirty = true; applyVisualState(); };
  $('headSel').onchange = e => { const t = e.target.value; if (t) state.worn.head = {type: t, name: e.target.selectedOptions[0].text.split(' (')[0]}; else delete state.worn.head; state.previewDirty = true; applyVisualState(); };
  $('resetAuthBtn').onclick = () => { state.worn = structuredClone(baseWorn); state.heraldry = structuredClone(baseHeraldry); state.previewDirty = false; applyVisualState(); };

  let camPreset = 'full', rotY = 0.28, autoSpin = false, zoom = 0;
  const CAM_PRESETS = {
    full:    {pos: [0, 1.32, 3.65], target: [0, 1.02, 0]},
    closeup: {pos: [0.32, 1.56, 1.72], target: [0, 1.34, 0]},
    arms:    {pos: [0.65, 1.15, 2.25], target: [0.05, 0.98, 0]},
    rear:    {pos: [0, 1.35, -3.65], target: [0, 1.02, 0]},
    mounted: {pos: [2.4, 1.95, 3.95], target: [0, 1.35, 0]},
  };
  const setCam = p => {
    camPreset = p;
    for (const b of document.querySelectorAll('[data-cam]')) b.classList.toggle('active', b.dataset.cam === p);
  };
  for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => setCam(b.dataset.cam);
  $('mountToggle').onclick = () => {
    state.mountedPreview = !state.mountedPreview;
    $('mountToggle').classList.toggle('active', state.mountedPreview);
    applyVisualState();
  };
  $('spinToggle').onclick = () => { autoSpin = !autoSpin; $('spinToggle').classList.toggle('active', autoSpin); };

  let drag = false, lx = 0;
  canvas.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', e => { if (!drag) return; rotY += (e.clientX - lx) * 0.01; lx = e.clientX; });
  canvas.addEventListener('wheel', e => { zoom = Math.max(-1.0, Math.min(2.2, zoom + e.deltaY * 0.004)); }, {passive: true});
  addEventListener('resize', () => {
    const w = host.clientWidth, h = Math.max(1, host.clientHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
  });

  applyVisualState();

  const renderFrame = () => {
    turntable.rotation.y = rotY;
    const cp = CAM_PRESETS[state.mountedPreview && camPreset === 'full' ? 'mounted' : camPreset] ?? CAM_PRESETS.full;
    const zScale = 1 + zoom * 0.25;
    camera.position.set(cp.pos[0] * zScale, cp.pos[1], cp.pos[2] * zScale);
    camera.lookAt(cp.target[0], cp.target[1], cp.target[2]);
    renderer.render(scene, camera);
  };

  let manual = false, frames = 0, lastPerf = performance.now(), fps = 0;
  globalThis.__wardrobe3dDebug = {
    setManual: v => { manual = !!v; },
    setCam: p => { setCam(p); renderFrame(); },
    setRotY: y => { rotY = y; renderFrame(); },
    setMounted: v => { state.mountedPreview = !!v; $('mountToggle').classList.toggle('active', state.mountedPreview); applyVisualState(); renderFrame(); },
    setHouse: k => { $('houseSel').value = k; $('houseSel').dispatchEvent(new Event('change')); renderFrame(); },
    setSlot: (selId, val) => { $(selId).value = val; $(selId).dispatchEvent(new Event('change')); renderFrame(); },
    getState: () => ({
      signedIn: !!authData,
      mountedPreview: state.mountedPreview,
      previewDirty: state.previewDirty,
      coverage: summarizeWardrobe3dCoverage(state.worn),
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      fps,
    }),
  };

  renderFrame();
  function loop() {
    requestAnimationFrame(loop);
    if (manual) return;
    if (autoSpin) rotY += 0.012;
    renderFrame();
    frames++;
    if (performance.now() - lastPerf > 1000) {
      fps = frames;
      $('perfNote').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  loop();
}
boot().catch(e => { $('stageNote').textContent = 'Wardrobe 3D error: ' + e.message; });
