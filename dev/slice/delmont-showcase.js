// KNIGHT REALISM & CINEMATIC WORLD BENCHMARK — ROUND 146 (DEV ONLY, PROVISIONAL)
// - Separates cloth tabard (matte wool, metalness 0.02, roughness 0.92) from brushed steel plate (0.56 / 0.44)
// - Attaches real sword_g6.glb + Poly Haven CC0 kite_shield_lod1400.glb to knight bones
// - Uses full Poly Haven PBR triplets (diff/nor_gl/arm) on highway, dirt lane, curtain walls, bridge & Great Hall
// - Replaces modern white bridge cubes with decimated real iron lantern_iron_lod.glb + warm flames
// - Replaces primitive Great Hall chairs/tables/chandelier with licensed delmont52 Poly Haven furnishings
// - Populates distinct named NPCs (Lord Aldric, Steward Gareth, Lady Eleanor, Merchant Hal, Mistress Mara, Captain Breccan)
// - Forest depth using 2-tier distance LODs (near phone LOD + far decimated 2k-tri LOD1!)
// - Safe read-only wiring to /state, /wardrobe, /settlement & /tavern-conversation

const $ = id => document.getElementById(id);
const BENCH_BASE = '/dev/slice/benchmark-asset/';
const LOD_BASE = '/dev/slice/polyhaven-lod/';
const PROP_BASE = '/dev/slice/delmont-prop/';
const token = localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';

const MOODS = [
  {id: 'night', label: 'Night Steel-Blue', zenith: 0x0b1526, horizon: 0x2d4462, fog: 0x1a2d44, fogDensity: 0.0088, sun: 0x99bde6, sunInt: 1.25, sunPos: [-24, 30, 18], hemiSky: 0x587ca8, hemiGround: 0x181f28, hemiInt: 0.98, rim: 0x7aa8da, rimInt: 0.92, fireMult: 1.48, exp: 1.12},
  {id: 'dusk',  label: 'Dusk',             zenith: 0x1c2e47, horizon: 0xc28a62, fog: 0x5c616e, fogDensity: 0.0082, sun: 0xf0be86, sunInt: 1.45, sunPos: [30, 16, 22],  hemiSky: 0x7f96b3, hemiGround: 0x26221e, hemiInt: 0.85, rim: 0x5c7ea8, rimInt: 0.65, fireMult: 1.2, exp: 1.05},
  {id: 'day',   label: 'Day Overcast',     zenith: 0x3b5878, horizon: 0x9aaec0, fog: 0x8b9dad, fogDensity: 0.0066, sun: 0xedf2f7, sunInt: 1.65, sunPos: [26, 38, 24],  hemiSky: 0xcad8e8, hemiGround: 0x3a4034, hemiInt: 1.05, rim: 0x8fb0d4, rimInt: 0.45, fireMult: 0.55, exp: 0.96},
  {id: 'dawn',  label: 'Dawn Mist',        zenith: 0x2d4868, horizon: 0xdba982, fog: 0x7e8592, fogDensity: 0.0102, sun: 0xf2cfa2, sunInt: 1.35, sunPos: [-28, 14, -18], hemiSky: 0x9cb4d0, hemiGround: 0x282622, hemiInt: 0.92, rim: 0x7898c0, rimInt: 0.6, fireMult: 0.95, exp: 1.02},
];

let moodIdx = 0, activeCam = 'approach', activeZone = 'exterior', mounted = false;
let yawOffset = 0, pitch = 0.22, zoomDelta = 0;
const player = {x: 0, z: 22.0, yaw: Math.PI};
const horse = {x: -2.4, z: 21.0, yaw: Math.PI};
const keys = {w: false, s: false, a: false, d: false, shift: false};
const authState = {signedIn: false, playerName: 'Ser Rowan of Delmont', settlement: null, wardrobe: null};

function toast(msg) { const el = $('statusToast'); if (el) el.textContent = msg; }

function terrainHeight(x, z) {
  if (z > 30.2 && z < 41.8) return -1.55;
  const roadFade = Math.min(1, Math.max(0, Math.abs(x) - 4.8) / 9.0);
  const castleFlat = z < 8.5 ? Math.max(0, Math.min(1, (Math.abs(x) - 18) / 14)) : 1.0;
  const riverFade = Math.min(1, Math.max(0, Math.abs(z - 36) - 6.0) / 5.5);
  const hills = Math.sin(x * 0.085 + 0.6) * Math.cos(z * 0.065) * 1.65 + Math.sin(x * 0.04 - z * 0.045) * 1.1 + Math.max(0, Math.abs(x) - 14) * 0.05;
  return -0.02 + Math.max(-0.25, hills) * roadFade * castleFlat * riverFade;
}

async function fetchAuthContext() {
  const chip = $('authChip');
  if (!token) { if (chip) chip.textContent = 'Guest preview (read-only)'; return; }
  const hdr = {headers: {Authorization: 'Bearer ' + token}};
  const get = async url => { try { const r = await fetch(url, hdr); return r.ok ? await r.json() : null; } catch { return null; } };
  const [st, wd, sm] = await Promise.all([get('/state'), get('/wardrobe'), get('/settlement')]);
  authState.signedIn = !!st;
  if (st?.me?.name) authState.playerName = st.me.name;
  authState.wardrobe = wd; authState.settlement = sm;
  if (chip) {
    const eq = wd?.equipped ? Object.keys(wd.equipped).length : 0;
    const pop = sm?.population ?? sm?.settlement?.population;
    chip.textContent = st ? `${authState.playerName}${eq ? ` · ${eq} eq` : ''}${pop ? ` · pop ${pop}` : ''}` : 'Preview (fixture)';
  }
}

async function openInteraction(npcNameOverride) {
  const dlg = $('npcDialog'); if (!dlg) return;
  const isHall = activeZone === 'hall';
  $('npcName').textContent = npcNameOverride || (isHall ? 'Lord Aldric Delmont' : 'Captain Breccan');
  $('npcRole').textContent = isHall ? 'High Table · House Delmont Council (Great Hall)' : 'Royal Highway Gatehouse Watch';
  let body = isHall
    ? '“Welcome back beneath the lancets. Steward Gareth holds the ledgers and Lady Eleanor awaits word from the south bridge.”'
    : '“The iron gate stands barred till your command. Dismount with M and pass into the hall to address Lord Aldric.”';
  if (authState.signedIn) {
    try {
      const r = await fetch('/tavern-conversation', {headers: {Authorization: 'Bearer ' + token}});
      if (r.ok) {
        const data = await r.json();
        const line = data?.greeting || data?.dialogue || data?.lines?.[0]?.text;
        if (line) body = `“${line}”`;
      }
    } catch { /* retain fallback line */ }
    body += ` [Signed in as ${authState.playerName}]`;
  } else {
    body += ' [Read-only preview — sign in for live /state, /wardrobe & /settlement.]';
  }
  $('npcBody').textContent = body;
  dlg.classList.add('open');
}

let T3 = null; // THREE namespace, set once in boot()

function captureRigPose(root) {
  const bones = {};
  root.updateMatrixWorld(true);
  const rq = new T3.Quaternion(); root.getWorldQuaternion(rq);
  const rqInv = rq.clone().invert();
  root.traverse(o => {
    if (o.isBone && !bones[o.name]) {
      const wq = new T3.Quaternion(); o.getWorldQuaternion(wq);
      bones[o.name] = {bone: o, rest: o.quaternion.clone(), restRootQ: rqInv.clone().multiply(wq)};
    }
  });
  return bones;
}

function applyKnightPose(THREE, bones, mode) {
  if (!bones) return;
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const name of Object.keys(bones)) bones[name].bone.quaternion.copy(bones[name].rest);
  const setBone = (name, rx, ry, rz) => {
    const entry = bones[name]; if (!entry) return;
    e.set(rx, ry, rz, 'XYZ'); q.setFromEuler(e); entry.bone.quaternion.copy(entry.rest).multiply(q);
  };
  if (mode === 'relaxed') {
    setBone('arm_upper_L', -0.06, 0.0,  0.16);
    setBone('arm_upper_R', -0.10, 0.0, -0.18);
    setBone('arm_lower_L', -0.18, 0.0,  0.0);
    setBone('arm_lower_R', -0.22, 0.0,  0.0);
  } else if (mode === 'mounted') {
    // Legs are solved by two-bone IK into the horse's stirrup anchors (see mountedLegIK); upper body only here
    setBone('torso',        0.04, 0.0,  0.0);
    setBone('arm_upper_L', -0.42, 0.0,  0.16);
    setBone('arm_upper_R', -0.42, 0.0, -0.16);
    setBone('arm_lower_L', -0.78, 0.0,  0.0);
    setBone('arm_lower_R', -0.78, 0.0,  0.0);
  } else if (mode === 'seated') {
    setBone('leg_upper_L', -1.45, 0.0,  0.12);
    setBone('leg_upper_R', -1.45, 0.0, -0.12);
    setBone('leg_lower_L',  1.42, 0.0,  0.0);
    setBone('leg_lower_R',  1.42, 0.0,  0.0);
    setBone('torso',       -0.05, 0.0,  0.0);
    setBone('arm_upper_L', -0.30, 0.0,  0.14);
    setBone('arm_upper_R', -0.30, 0.0, -0.14);
    setBone('arm_lower_L', -0.82, 0.0,  0.0);
    setBone('arm_lower_R', -0.82, 0.0,  0.0);
  }
}

// Region-aware realistic PBR tuning: cloth tabard is MATTE WOOL, armor plate is brushed satin steel!
function tuneKnightMaterials(obj) {
  obj.traverse(m => {
    if (!m.isMesh) return;
    if (/icosphere/i.test(m.name)) { m.visible = false; return; }
    m.castShadow = true; m.receiveShadow = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const isCloth = /tabard|cloth|heraldry|surcoat/i.test(m.name + ' ' + (mats[0]?.name ?? ''));
    const tuned = mats.map(orig => {
      if (!orig) return orig;
      const mat = orig.clone();
      if (isCloth) {
        mat.metalness = 0.02;
        mat.roughness = 0.92;
        if (mat.envMapIntensity !== undefined) mat.envMapIntensity = 0.25;
      } else {
        // Satin-tempered Gothic plate steel — crisp bevel highlights, reduced mirror glare!
        mat.metalness = 0.52;
        mat.roughness = 0.48;
        if (mat.envMapIntensity !== undefined) mat.envMapIntensity = 0.62;
      }
      mat.needsUpdate = true;
      return mat;
    });
    m.material = Array.isArray(m.material) ? tuned : tuned[0];
  });
}

// ---------------------------------------------------------------------------------------------
// Two-bone leg IK (hip -> knee -> ankle) so the rider's boots rest in the stirrups with knees bent outward
// ---------------------------------------------------------------------------------------------
function aimBone(bone, childBone, targetPos) {
  const bp = new T3.Vector3(), cp = new T3.Vector3();
  bone.getWorldPosition(bp); childBone.getWorldPosition(cp);
  const cur = cp.sub(bp).normalize(), des = targetPos.clone().sub(bp).normalize();
  const dq = new T3.Quaternion().setFromUnitVectors(cur, des);
  const bq = new T3.Quaternion(); bone.getWorldQuaternion(bq);
  const pq = new T3.Quaternion(); bone.parent.getWorldQuaternion(pq);
  bone.quaternion.copy(pq.invert().multiply(dq.multiply(bq)));
  bone.updateMatrixWorld(true);
}

function solveLegIK(hip, knee, foot, target, pole) {
  const A = new T3.Vector3(), B = new T3.Vector3(), C = new T3.Vector3();
  hip.getWorldPosition(A); knee.getWorldPosition(B); foot.getWorldPosition(C);
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const AT = target.clone().sub(A);
  const dir = AT.clone().normalize();
  const d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(AT.length(), l1 + l2 - 1e-3));
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pv = pole.clone().sub(A);
  const perp = pv.sub(dir.clone().multiplyScalar(pv.dot(dir))).normalize();
  const kneeT = A.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  const ankleT = A.clone().addScaledVector(dir, d);
  aimBone(hip, knee, kneeT);
  aimBone(knee, foot, ankleT);
}

// ---------------------------------------------------------------------------------------------
// Procedural woven-wool heraldic textures (argent field, fess sable, gold crescent, gold embroidery, oxblood hem binding)
// ---------------------------------------------------------------------------------------------
function makeClothTextures() {
  const W = 512, H = 1024;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#e3dccb'; c.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2) { c.fillStyle = `rgba(96,80,52,${0.035 + ((y * 37) % 7) * 0.006})`; c.fillRect(0, y, W, 1); }
  for (let x = 0; x < W; x += 2) { c.fillStyle = `rgba(255,250,236,${0.03 + ((x * 29) % 5) * 0.008})`; c.fillRect(x, 0, 1, H); }
  for (let i = 0; i < 38; i++) { // soft age / road-dust stains, deterministic
    const gx = ((i * 97) % W), gy = ((i * 211) % H), r = 30 + (i * 13) % 60;
    const g = c.createRadialGradient(gx, gy, 2, gx, gy, r);
    g.addColorStop(0, 'rgba(110,92,62,0.07)'); g.addColorStop(1, 'rgba(110,92,62,0)');
    c.fillStyle = g; c.fillRect(gx - r, gy - r, r * 2, r * 2);
  }
  // fess sable (horizontal band) across belly/skirt
  c.fillStyle = '#1b1c20'; c.fillRect(0, H * 0.58, W, H * 0.13);
  for (let y = H * 0.58; y < H * 0.71; y += 3) { c.fillStyle = 'rgba(255,255,255,0.025)'; c.fillRect(0, y, W, 1); }
  // gold embroidered stitching either side of the fess
  c.strokeStyle = '#c7a14d'; c.lineWidth = 3; c.setLineDash([9, 5]);
  for (const fy of [H * 0.58 - 8, H * 0.71 + 8]) { c.beginPath(); c.moveTo(0, fy); c.lineTo(W, fy); c.stroke(); }
  // gold crescent over the chest (argent disc cut away) with embroidered outline
  const cx = W * 0.5, cy = H * 0.215, r = 72;
  c.setLineDash([]); c.fillStyle = '#c7a14d'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#e3dccb'; c.beginPath(); c.arc(cx + r * 0.40, cy - r * 0.10, r * 0.84, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#8f7030'; c.lineWidth = 2; c.setLineDash([5, 4]); c.beginPath(); c.arc(cx, cy, r + 9, 0, Math.PI * 2); c.stroke();
  // gold border stitching down both edges and an oxblood hem binding
  c.strokeStyle = '#c7a14d'; c.lineWidth = 3; c.setLineDash([9, 5]);
  for (const bx of [16, W - 16]) { c.beginPath(); c.moveTo(bx, 0); c.lineTo(bx, H * 0.965); c.stroke(); }
  c.setLineDash([]); c.fillStyle = '#6d2226'; c.fillRect(0, H * 0.965, W, H * 0.035);
  c.strokeStyle = '#c7a14d'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, H * 0.962); c.lineTo(W, H * 0.962); c.stroke();
  const map = new T3.CanvasTexture(cv); map.colorSpace = T3.SRGBColorSpace; map.anisotropy = 4;
  // woven bump
  const bv = document.createElement('canvas'); bv.width = 256; bv.height = 512;
  const b = bv.getContext('2d'); b.fillStyle = '#808080'; b.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 2) for (let x = ((y / 2) % 2) * 2; x < 256; x += 4) { b.fillStyle = '#9a9a9a'; b.fillRect(x, y, 2, 2); }
  for (let y = 0; y < 512; y += 4) { b.fillStyle = 'rgba(40,40,40,0.35)'; b.fillRect(0, y, 256, 1); }
  const bump = new T3.CanvasTexture(bv); bump.wrapS = bump.wrapT = T3.RepeatWrapping;
  return {map, bump};
}

// ---------------------------------------------------------------------------------------------
// Body-conformed, draped, split-hem skinned heraldic surcoat (hugs armor torso, wraps shoulders,
// splits into 4 leg-weighted panels below the belt so mounted/seated thighs never clip!)
// ---------------------------------------------------------------------------------------------
function buildDrapedTabard(root, bones) {
  const body = (() => { let b = null; root.traverse(o => { if (o.isSkinnedMesh && o.name === 'knight_body') b = o; }); return b; })();
  if (!body) return null;
  root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isSkinnedMesh && o.name === 'tabard') o.visible = false; });
  const bodyInv = body.matrixWorld.clone().invert();
  const P = n => bones[n].bone.getWorldPosition(new T3.Vector3()).applyMatrix4(bodyInv);
  const yTop = P('shoulder_L').y + 0.055, yBelt = P('torso').y + 0.035, yHip = P('pelvis').y - 0.01, yHem = P('leg_lower_L').y + 0.085;

  // Sample actual knight_body front/back armor depth profile along Y so cloth hugs breastplate & waist (zero floating board!)
  const bPos = body.geometry.attributes.position;
  const NBINS = 32;
  const zFrontBins = new Float32Array(NBINS).fill(0.12);
  const zBackBins = new Float32Array(NBINS).fill(-0.12);
  const xHalfBins = new Float32Array(NBINS).fill(0.16);
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i), vy = bPos.getY(i), vz = bPos.getZ(i);
    if (vy < yHem - 0.05 || vy > yTop + 0.04 || Math.abs(vx) > 0.21) continue;
    const bi = Math.max(0, Math.min(NBINS - 1, Math.floor(((vy - yHem) / Math.max(0.01, yTop - yHem)) * NBINS)));
    if (Math.abs(vx) < 0.175) {
      if (vz > zFrontBins[bi]) zFrontBins[bi] = vz;
      if (vz < zBackBins[bi]) zBackBins[bi] = vz;
    }
    if (Math.abs(vz) < 0.14 && Math.abs(vx) > xHalfBins[bi]) xHalfBins[bi] = Math.min(0.20, Math.abs(vx));
  }
  // Smooth bins vertically (3-tap box blur x 3) for organic cloth drape over plate flutes
  const smoothArr = arr => {
    for (let pass = 0; pass < 3; pass++) {
      const cp = Float32Array.from(arr);
      for (let i = 1; i < NBINS - 1; i++) arr[i] = cp[i - 1] * 0.25 + cp[i] * 0.5 + cp[i + 1] * 0.25;
    }
  };
  smoothArr(zFrontBins); smoothArr(zBackBins); smoothArr(xHalfBins);

  const sampleProfile = y => {
    const f = Math.max(0, Math.min(NBINS - 1.001, ((y - yHem) / Math.max(0.01, yTop - yHem)) * (NBINS - 1)));
    const i0 = Math.floor(f), t = f - i0;
    return {
      zf: zFrontBins[i0] * (1 - t) + zFrontBins[i0 + 1] * t,
      zb: zBackBins[i0] * (1 - t) + zBackBins[i0 + 1] * t,
      xh: xHalfBins[i0] * (1 - t) + xHalfBins[i0 + 1] * t,
    };
  };

  const boneIdx = n => body.skeleton.bones.findIndex(b => b.name === n);
  const iTorso = boneIdx('torso'), iPelvis = boneIdx('pelvis');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = t => t * t * (3 - 2 * t);
  const pos = [], uv = [], sIdx = [], sW = [], idx = [], swayMeta = [];
  const NV = 30, NU = 14;

  const addPanel = (ph, side) => {
    const iUp = boneIdx(side > 0 ? 'leg_upper_L' : 'leg_upper_R');
    const base = pos.length / 3;
    for (let r = 0; r <= NV; r++) {
      const t = r / NV;
      const y = yTop - t * (yTop - yHem);
      const prof = sampleProfile(y);
      const aboveBelt = y >= yBelt;
      const tt = clamp((yBelt - y) / Math.max(0.01, yBelt - yHem), 0, 1); // 0 at belt -> 1 at knee hem
      const ut = clamp((yTop - y) / Math.max(0.01, yTop - yBelt), 0, 1);  // 0 at shoulder -> 1 at belt
      // Tailored tabard silhouette: narrower at armholes so arms/pauldrons move cleanly, cinched at belt, flared A-line skirt
      const armholeScoop = Math.sin(clamp(ut * 1.15, 0, 1) * Math.PI) * 0.026;
      const Wy = aboveBelt
        ? (0.172 - armholeScoop + 0.012 * ut)
        : (0.184 + 0.072 * Math.pow(tt, 0.85));
      // Riding slit opens smoothly below hip so front/back panels part cleanly around saddle pommel & cantle!
      const slitT = clamp((yHip - y) / Math.max(0.01, yHip - yHem), 0, 1);
      const gap = slitT <= 0 ? 0 : 0.048 * Math.pow(slitT, 1.15);

      for (let c = 0; c <= NU; c++) {
        const s = c / NU;
        const xabs = gap + s * (Wy - gap);
        const waistPinch = 1 - 0.055 * Math.exp(-(((y - yBelt) / 0.045) ** 2));
        const x = side * xabs * waistPinch;
        // Wrap edges gently around torso curvature toward flanks so side profile closes cleanly against the cuirass!
        const edgeWrap = Math.pow(clamp(xabs / Math.max(0.12, Wy), 0, 1), 2.1) * (aboveBelt ? 0.052 : 0.038);
        const pleatAmp = aboveBelt ? (0.003 + 0.005 * ut) : (0.009 + 0.024 * tt);
        const pleat = pleatAmp * (0.6 * Math.sin(xabs * 62 * side + ph * 0.8) + 0.4 * Math.cos(xabs * 29 - y * 5.0));
        const baseArmorZ = ph > 0 ? prof.zf : prof.zb;
        // Skirt flares gently forward over thighs (+Z) and back behind cantle (-Z) to clear armor & saddle cleanly
        const skirtOut = aboveBelt ? 0.013 : (0.015 + 0.028 * Math.pow(tt, 1.05));
        const z = baseArmorZ + ph * (skirtOut + pleat - edgeWrap);
        let yy = y;
        // Rounded medieval collar scoop at neck
        if (t < 0.14 && xabs < 0.088) {
          yy -= 0.052 * (1 - (xabs / 0.088) ** 2) * (1 - t / 0.14);
        }
        pos.push(x, yy, z);
        uv.push(0.5 + 0.48 * (side * xabs) / Math.max(0.14, Wy), 1 - t);
        swayMeta.push(tt, ph, side * xabs);

        // Skin weights: torso above belt; rapid handoff to leg_upper_L/R below hip so mounted/seated thighs carry the front skirt ON TOP of legs!
        let wT = 0, wP = 0, wU = 0;
        if (aboveBelt) {
          const k = smooth(clamp((ut - 0.65) / 0.35, 0, 1));
          wP = 0.38 * k; wT = 1 - wP;
        } else if (ph > 0) {
          // Front skirt follows thigh bend strongly (86% leg_upper) so it drapes over bent knees on horseback & chairs!
          const lg = smooth(clamp(tt / 0.28, 0, 1));
          wU = 0.88 * lg;
          wP = (1 - wU) * 0.78;
          wT = 1 - wU - wP;
        } else {
          // Rear skirt stays mostly with pelvis/hips + moderate thigh follow so it drapes behind cantle/chair seat
          const lg = smooth(clamp(tt / 0.45, 0, 1));
          wU = 0.42 * lg;
          wP = 0.58 + 0.16 * (1 - lg);
          wT = Math.max(0, 1 - wU - wP);
        }
        sIdx.push(iTorso, iPelvis, iUp, 0);
        sW.push(wT, wP, wU, 0);
      }
    }
    for (let r = 0; r < NV; r++) for (let c = 0; c < NU; c++) {
      const a = base + r * (NU + 1) + c, b = a + 1, d = a + (NU + 1), e = d + 1;
      if ((ph > 0) === (side > 0)) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
    }
  };
  for (const ph of [1, -1]) for (const side of [1, -1]) addPanel(ph, side);

  // Over-shoulder tailored cloth straps bridging front & back panels across left & right shoulders (closes top gap!)
  const profTop = sampleProfile(yTop);
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    const NS = 8, NW = 5;
    for (let r = 0; r <= NS; r++) {
      const u = r / NS; // 0 front -> 1 back
      const z = profTop.zf * (1 - u) + profTop.zb * u;
      const archY = yTop + Math.sin(u * Math.PI) * 0.024;
      for (let c = 0; c <= NW; c++) {
        const xabs = 0.086 + (c / NW) * 0.082;
        pos.push(side * xabs, archY, z);
        uv.push(0.5 + 0.45 * side * (xabs / 0.172), 0.98 - u * 0.04);
        swayMeta.push(0, 1, side * xabs);
        sIdx.push(iTorso, iPelvis, 0, 0);
        sW.push(1, 0, 0, 0);
      }
    }
    for (let r = 0; r < NS; r++) for (let c = 0; c < NW; c++) {
      const a = base + r * (NW + 1) + c, b = a + 1, d = a + (NW + 1), e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }

  const geo = new T3.BufferGeometry();
  const basePos = Float32Array.from(pos);
  geo.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new T3.Uint16BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new T3.Float32BufferAttribute(sW, 4));
  geo.setIndex(idx); geo.computeVertexNormals();
  const tex = makeClothTextures();
  const mat = new T3.MeshPhysicalMaterial({
    map: tex.map, bumpMap: tex.bump, bumpScale: 1.2,
    roughness: 0.95, metalness: 0.0, sheen: 0.45, sheenRoughness: 0.88,
    sheenColor: new T3.Color(0xd8cdb2), side: T3.DoubleSide,
  });
  const cloth = new T3.SkinnedMesh(geo, mat);
  cloth.name = 'tabard_draped'; cloth.castShadow = true; cloth.receiveShadow = true; cloth.frustumCulled = false;
  cloth.userData.sway = {basePos, swayMeta};
  cloth.position.copy(body.position); cloth.quaternion.copy(body.quaternion); cloth.scale.copy(body.scale);
  body.parent.add(cloth);
  cloth.updateMatrixWorld(true);
  cloth.bind(body.skeleton, body.bindMatrix);

  // Fitted leather waist belt + forged antique-gold buckle sitting cleanly OUTSIDE all cloth pleats!
  const profBelt = sampleProfile(yBelt);
  const rzFront = profBelt.zf + 0.032, rzBack = Math.abs(profBelt.zb) + 0.030, rxBelt = 0.204;
  const N = 40, bp = [], bidx = [], bsi = [], bsw = [];
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI * 2;
    const sinT = Math.sin(th), rz = sinT >= 0 ? rzFront : rzBack;
    for (const [dy, dr] of [[0.022, 0], [-0.022, 0], [0.022, -0.013], [-0.022, -0.013]]) {
      bp.push(Math.cos(th) * (rxBelt + dr), yBelt + dy, sinT * (rz + dr));
      bsi.push(iTorso, iPelvis, 0, 0); bsw.push(0.55, 0.45, 0, 0);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = i * 4, b = a + 4;
    bidx.push(a, b, a + 1, a + 1, b, b + 1, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3, a, a + 2, b, b, a + 2, b + 2, a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
  }
  const bgeo = new T3.BufferGeometry();
  bgeo.setAttribute('position', new T3.Float32BufferAttribute(bp, 3));
  bgeo.setAttribute('skinIndex', new T3.Uint16BufferAttribute(bsi, 4));
  bgeo.setAttribute('skinWeight', new T3.Float32BufferAttribute(bsw, 4));
  bgeo.setIndex(bidx); bgeo.computeVertexNormals();
  const belt = new T3.SkinnedMesh(bgeo, new T3.MeshStandardMaterial({color: 0x382012, roughness: 0.62, metalness: 0.04, side: T3.DoubleSide}));
  belt.name = 'belt_leather'; belt.castShadow = true; belt.frustumCulled = false;
  belt.position.copy(body.position); belt.quaternion.copy(body.quaternion); belt.scale.copy(body.scale);
  body.parent.add(belt); belt.updateMatrixWorld(true); belt.bind(body.skeleton, body.bindMatrix);

  // Brass/gold belt buckle at center front waist
  if (bones?.torso?.bone) {
    const bk = new T3.Mesh(
      new T3.BoxGeometry(0.048, 0.052, 0.016),
      new T3.MeshStandardMaterial({color: 0xc29b48, metalness: 0.78, roughness: 0.36}),
    );
    mountOnBone(root, bones.torso.bone, bk, new T3.Vector3(0, yBelt, rzFront + 0.006), new T3.Quaternion(), 1);
  }
  return {cloth, belt, yTop, yBelt, yHem};
}

function updateClothSway(cloth, t, motionAmp = 0.004) {
  if (!cloth?.userData?.sway) return;
  const {basePos, swayMeta} = cloth.userData.sway;
  const attr = cloth.geometry.attributes.position;
  const arr = attr.array;
  for (let i = 0, n = swayMeta.length / 3; i < n; i++) {
    const tt = swayMeta[i * 3];
    if (tt <= 0.02) continue;
    const ph = swayMeta[i * 3 + 1], x = swayMeta[i * 3 + 2];
    const w = tt * tt * motionAmp;
    arr[i * 3 + 2] = basePos[i * 3 + 2] + Math.sin(t * 3.4 + x * 14.0 + ph) * w;
    arr[i * 3] = basePos[i * 3] + Math.cos(t * 2.6 + tt * 4.0) * (w * 0.45);
  }
  attr.needsUpdate = true;
}

// Mount a child object on a bone so that, in the knight's rest pose, it sits at the given root-frame transform
function mountOnBone(root, bone, obj, posRoot, quatRoot, scale = 1) {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const boneInRoot = rootInv.multiply(bone.matrixWorld.clone());
  const desired = new T3.Matrix4().compose(posRoot, quatRoot, new T3.Vector3(scale, scale, scale));
  boneInRoot.invert().multiply(desired).decompose(obj.position, obj.quaternion, obj.scale);
  bone.add(obj);
}
function restRootPos(root, bone) {
  root.updateMatrixWorld(true);
  return new T3.Vector3().setFromMatrixPosition(root.matrixWorld.clone().invert().multiply(bone.matrixWorld.clone()));
}

async function boot() {
  fetchAuthContext();
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
  ]);
  T3 = THREE;

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MOODS[0].exp;

  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(MOODS[0].fog);
  scene.fog = new THREE.FogExp2(MOODS[0].fog, MOODS[0].fogDensity);
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.08, 300);

  const skyUniforms = {uZenith: {value: new THREE.Color(MOODS[0].zenith)}, uHorizon: {value: new THREE.Color(MOODS[0].horizon)}};
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(240, 28, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.0); }',
      fragmentShader: 'uniform vec3 uZenith, uHorizon; varying vec3 vW; void main(){ float h = clamp(normalize(vW).y * 1.4, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uZenith, pow(h, 0.62)), 1.0); }',
    }),
  ));

  const hemi = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGround, MOODS[0].hemiInt); scene.add(hemi);
  const sun = new THREE.DirectionalLight(MOODS[0].sun, MOODS[0].sunInt);
  sun.position.set(...MOODS[0].sunPos); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 140;
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45; sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.bias = -0.0004; scene.add(sun);
  const rim = new THREE.DirectionalLight(MOODS[0].rim, MOODS[0].rimInt); rim.position.set(22, 18, -28); scene.add(rim);

  const extGroup = new THREE.Group(); scene.add(extGroup);
  const hallGroup = new THREE.Group(); hallGroup.visible = false; scene.add(hallGroup);

  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  if (token) { loader.setRequestHeader({Authorization: 'Bearer ' + token}); texLoader.setRequestHeader({Authorization: 'Bearer ' + token}); }
  const loadUrl = async url => { try { return await loader.loadAsync(url); } catch (e) { console.warn('Asset skipped:', url, e?.message); return null; } };
  const loadTex = async (file, rx = 1, ry = 1, srgb = false) => {
    try {
      const t = await texLoader.loadAsync(PROP_BASE + file);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    } catch { return null; }
  };

  $('zoneLabel').textContent = 'Loading medieval stone, knight weapons, Poly Haven furnishings & LOD forest…';
  const [
    knightGltf, horseGltf, gateGltf, bridgeGltf, hallGltf,
    swordGltf, shieldGltf, ironLanternGltf,
    chairGltf, table1Gltf, table2Gltf, benchGltf, chandelierGltf, barrelGltf, wineBarrelGltf,
    gobletGltf, candleGltf, jugGltf, bowlGltf, fernGltf, castleDoorGltf,
    npcMaleA, npcMaleB, npcFemaleA, npcFemaleB,
    firNear, firFar, shrubNear, shrubFar, mossRock, boulderFar, deadTrunk, roots,
    cobbleDiff, cobbleNor, cobbleArm,
    dirtDiff, dirtNor, dirtArm,
    slateDiff, slateNor, slateArm,
  ] = await Promise.all([
    loadUrl(BENCH_BASE + 'delmont_knight_realistic.glb'),
    loadUrl(BENCH_BASE + 'delmont_horse_realistic.glb'),
    loadUrl(BENCH_BASE + 'delmont_gatehouse.glb'),
    loadUrl(BENCH_BASE + 'delmont_royal_bridge.glb'),
    loadUrl(BENCH_BASE + 'delmont_gothic_hall.glb'),
    loadUrl(PROP_BASE + 'sword_g6.glb'),
    loadUrl(PROP_BASE + 'kite_shield_lod1400.glb'),
    loadUrl(BENCH_BASE + 'lantern_iron_lod.glb'),
    loadUrl(PROP_BASE + 'ph_WoodenChair_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_WoodenTable_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_WoodenTable_02_1k.glb'),
    loadUrl(PROP_BASE + 'ph_painted_wooden_bench_1k.glb'),
    loadUrl(PROP_BASE + 'ph_lantern_chandelier_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_Barrel_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_wine_barrel_01_1k.glb'),
    loadUrl(BENCH_BASE + 'ph_goblets_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_candleholder_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_metal_jug_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_wooden_bowl_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_fern_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_castle_door_lod.glb'),
    loadUrl(PROP_BASE + 'g6_male_villager_a.glb'),
    loadUrl(PROP_BASE + 'g6_male_villager_b.glb'),
    loadUrl(PROP_BASE + 'g6_female_villager_a.glb'),
    loadUrl(PROP_BASE + 'g6_female_villager_b.glb'),
    loadUrl(LOD_BASE + 'fir_sapling_lod_phone.glb'),
    loadUrl(BENCH_BASE + 'fir_sapling_lod1.glb'),
    loadUrl(LOD_BASE + 'shrub_01_lod_phone.glb'),
    loadUrl(BENCH_BASE + 'shrub_01_lod1.glb'),
    loadUrl(LOD_BASE + 'rock_moss_set_01_lod_phone.glb'),
    loadUrl(BENCH_BASE + 'boulder_01_lod1.glb'),
    loadUrl(LOD_BASE + 'dead_tree_trunk_02_lod_phone.glb'),
    loadUrl(LOD_BASE + 'pine_roots_lod_phone.glb'),
    loadTex('cobblestone_floor_08_diff_1k.jpg', 3, 22, true),
    loadTex('cobblestone_floor_08_nor_gl_1k.jpg', 3, 22),
    loadTex('cobblestone_floor_08_arm_1k.jpg', 3, 22),
    loadTex('dirt_floor_diff_1k.jpg', 24, 24, true),
    loadTex('dirt_floor_nor_gl_1k.jpg', 24, 24),
    loadTex('dirt_floor_arm_1k.jpg', 24, 24),
    loadTex('castle_wall_slates_diff_1k.jpg', 3, 2, true),
    loadTex('castle_wall_slates_nor_gl_1k.jpg', 3, 2),
    loadTex('castle_wall_slates_arm_1k.jpg', 3, 2),
  ]);

  // --- SCULPTED TERRAIN WITH FULL POLY HAVEN NORMAL + ROUGHNESS MAPS ---
  const meadowMat = new THREE.MeshStandardMaterial({
    color: dirtDiff ? 0x5c6a4e : 0x2d3a2c, map: dirtDiff, normalMap: dirtNor, normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: dirtArm, roughness: 0.96, metalness: 0.0,
  });
  const makeBank = (centerZ, depthZ) => {
    const geo = new THREE.PlaneGeometry(220, depthZ, 44, 22);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i) + centerZ));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, meadowMat); m.position.set(0, 0, centerZ); m.receiveShadow = true; extGroup.add(m);
  };
  makeBank(-14.8, 90);
  makeBank(86.8, 90);
  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(220, 16), new THREE.MeshStandardMaterial({color: 0x131d25, roughness: 0.96}));
  riverBed.rotation.x = -Math.PI / 2; riverBed.position.set(0, -1.58, 36); extGroup.add(riverBed);

  // Royal stone-paved highway w/ real normal-mapped cobblestones (matte dry stone — no wet mirror glare!)
  const highwayMat = new THREE.MeshStandardMaterial({
    color: cobbleDiff ? 0xbab4aa : 0x62666c, map: cobbleDiff, normalMap: cobbleNor, normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.93, metalness: 0.0,
  });
  for (const [z, len] of [[12.2, 34], [64.5, 44]]) {
    const hwy = new THREE.Mesh(new THREE.PlaneGeometry(7.2, len), highwayMat);
    hwy.rotation.x = -Math.PI / 2; hwy.position.set(0, 0.03, z); hwy.receiveShadow = true; extGroup.add(hwy);
  }
  const weatheredStoneMat = new THREE.MeshStandardMaterial({
    color: slateDiff ? 0x8a9098 : 0x454a52, map: slateDiff, normalMap: slateNor, normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: slateArm, roughness: 0.88, metalness: 0.02,
  });
  const hallStoneMat = weatheredStoneMat.clone();
  if (slateDiff) { hallStoneMat.map = slateDiff.clone(); hallStoneMat.map.repeat.set(6, 3); hallStoneMat.map.needsUpdate = true; }
  if (slateNor) { hallStoneMat.normalMap = slateNor.clone(); hallStoneMat.normalMap.repeat.set(6, 3); hallStoneMat.normalMap.needsUpdate = true; hallStoneMat.normalScale.set(0.65, 0.65); }
  if (slateArm) { hallStoneMat.roughnessMap = slateArm.clone(); hallStoneMat.roughnessMap.repeat.set(6, 3); hallStoneMat.roughnessMap.needsUpdate = true; }
  const curbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.16, 1.0), weatheredStoneMat, 4);
  const cd = new THREE.Object3D(); let ci = 0;
  for (const sx of [-1, 1]) for (const [z, len] of [[12.2, 34], [64.5, 44]]) {
    cd.position.set(sx * 3.8, 0.06, z); cd.scale.set(1, 1, len); cd.updateMatrix(); curbInst.setMatrixAt(ci++, cd.matrix);
  }
  curbInst.instanceMatrix.needsUpdate = true; curbInst.receiveShadow = true; extGroup.add(curbInst);

  // Curved terrain-hugging dirt village road ribbon
  const makeDirtRibbon = () => {
    const segs = 28, halfW = 1.65;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.6, 0, 20.5), new THREE.Vector3(10.5, 0, 18.2),
      new THREE.Vector3(18.5, 0, 14.5), new THREE.Vector3(27.5, 0, 12.8), new THREE.Vector3(38.0, 0, 14.2),
    ]);
    const pts = curve.getPoints(segs), verts = [], uvs = [], indices = [];
    for (let i = 0; i <= segs; i++) {
      const p = pts[i], tan = curve.getTangent(i / segs), nx = -tan.z, nz = tan.x;
      for (const s of [-1, 1]) {
        const vx = p.x + nx * halfW * s, vz = p.z + nz * halfW * s;
        verts.push(vx, terrainHeight(vx, vz) + 0.055, vz); uvs.push(s > 0 ? 1 : 0, (i / segs) * 8);
      }
      if (i < segs) { const b = i * 2; indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices); g.computeVertexNormals();
    const lane = new THREE.Mesh(g, new THREE.MeshStandardMaterial({color: 0x9b876e, map: dirtDiff, normalMap: dirtNor, roughness: 0.96, side: THREE.DoubleSide}));
    lane.receiveShadow = true; extGroup.add(lane);
  };
  makeDirtRibbon();

  // Animated GLSL river + mist
  const waterUniforms = {uTime: {value: 0}, uDeep: {value: new THREE.Color(0x0f2236)}, uSky: {value: new THREE.Color(MOODS[0].horizon)}};
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 12.6, 48, 8),
    new THREE.ShaderMaterial({
      uniforms: waterUniforms, transparent: true,
      vertexShader: 'uniform float uTime; varying vec2 vUv; void main(){ vUv=uv; vec3 p=position; p.z += sin(p.x*0.35+uTime*1.8)*0.07 + cos(p.y*0.6+uTime*1.2)*0.04; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
      fragmentShader: 'uniform float uTime; uniform vec3 uDeep, uSky; varying vec2 vUv; void main(){ float r = 0.5+0.5*sin(vUv.x*46.0+uTime*2.4+sin(vUv.y*12.0)*2.0); vec3 col = mix(uDeep, uSky*0.9, 0.25 + 0.36*pow(r,3.0)); gl_FragColor = vec4(col, 0.90); }',
    }),
  );
  river.rotation.x = -Math.PI / 2; river.position.set(0, -0.32, 36); extGroup.add(river);

  const mistCv = document.createElement('canvas'); mistCv.width = 256; mistCv.height = 128;
  const mctx = mistCv.getContext('2d');
  const mg = mctx.createRadialGradient(128, 64, 10, 128, 64, 124);
  mg.addColorStop(0, 'rgba(155,184,218,0.18)'); mg.addColorStop(1, 'rgba(155,184,218,0)');
  mctx.fillStyle = mg; mctx.fillRect(0, 0, 256, 128);
  const mistMat = new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(mistCv), transparent: true, depthWrite: false, opacity: 0.45});
  const mistPlanes = [];
  for (const [mx, my, mz, mw, mh] of [[-14, 0.9, 36, 26, 6], [14, 0.9, 36, 26, 6], [-20, 1.5, 14, 26, 7], [22, 1.5, 12, 26, 7]]) {
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), mistMat);
    mp.position.set(mx, my, mz); mp.rotation.x = -Math.PI * 0.42; extGroup.add(mp); mistPlanes.push({mp, baseX: mx});
  }

  // Warm flickering braziers & medieval wrought-iron lanterns
  const flickerLights = [];
  const brazierMat = new THREE.MeshStandardMaterial({color: 0x22262c, metalness: 0.78, roughness: 0.44});
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff9a3e});
  const addBrazier = (parent, x, y, z, intensity = 28) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.45, 8), brazierMat);
    bowl.position.set(x, y + 0.9, z); parent.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 7), flameMat);
    flame.position.set(x, y + 1.35, z); parent.add(flame);
    const pt = new THREE.PointLight(0xff8e36, intensity, 28, 1.4);
    pt.position.set(x, y + 1.75, z); parent.add(pt);
    flickerLights.push({pt, base: intensity, flame});
  };
  const addIronLantern = (parent, x, y, z, intensity = 16) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.35, 8), brazierMat);
    post.position.set(x, y + 0.68, z); parent.add(post);
    if (ironLanternGltf) {
      const l = ironLanternGltf.scene.clone(true);
      const b = new THREE.Box3().setFromObject(l);
      const h = Math.max(0.05, b.getSize(new THREE.Vector3()).y);
      l.scale.multiplyScalar(0.56 / h);
      const b2 = new THREE.Box3().setFromObject(l);
      l.position.set(x, y + 1.32 - b2.min.y, z);
      parent.add(l);
    }
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), flameMat);
    flame.position.set(x, y + 1.56, z); parent.add(flame);
    const pt = new THREE.PointLight(0xff9640, intensity, 18, 1.5);
    pt.position.set(x, y + 1.62, z); parent.add(pt);
    flickerLights.push({pt, base: intensity, flame});
  };

  // --- ROYAL BRIDGE WITH WEATHERED MEDIEVAL MASONRY + REAL IRON LANTERNS (NO MODERN WHITE CUBES!) ---
  if (bridgeGltf) {
    const br = bridgeGltf.scene;
    br.position.set(0, 0.0, 36);
    br.traverse(o => {
      if (!o.isMesh) return;
      // Only hide small modern lamp cube meshes (NEVER hide the bridge deck/arches/parapets!)
      const bb = new THREE.Box3().setFromObject(o);
      const sz = bb.getSize(new THREE.Vector3());
      const isTinyLamp = (/lamp|bulb|glow|lantern/i.test(o.name) && Math.max(sz.x, sz.y, sz.z) < 0.85) ||
        (o.material?.emissiveIntensity > 0.5 && Math.max(sz.x, sz.y, sz.z) < 0.85);
      if (isTinyLamp) { o.visible = false; return; }
      o.castShadow = true; o.receiveShadow = true;
      o.material = weatheredStoneMat;
    });
    extGroup.add(br);
  }
  addIronLantern(extGroup, -3.75, 1.25, 29.0, 18);
  addIronLantern(extGroup,  3.75, 1.25, 29.0, 18);
  addIronLantern(extGroup, -3.75, 1.25, 43.0, 18);
  addIronLantern(extGroup,  3.75, 1.25, 43.0, 18);
  addBrazier(extGroup, -3.9, 0.0, 5.8, 30);
  addBrazier(extGroup,  3.9, 0.0, 5.8, 30);

  // --- GATEHOUSE: WEATHERED MATTE STONE + PORTCULLIS IRON FRAME (covers stretched faces!) ---
  if (gateGltf) {
    const gate = gateGltf.scene;
    const box = new THREE.Box3().setFromObject(gate);
    gate.scale.setScalar(24.0 / Math.max(0.1, box.getSize(new THREE.Vector3()).x));
    const nb = new THREE.Box3().setFromObject(gate);
    gate.position.set(0, -nb.min.y, -2.0);
    gate.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      if (o.material) {
        const mat = o.material.clone();
        mat.roughness = 0.88;
        mat.metalness = 0.02;
        if (slateNor) { mat.normalMap = slateNor; mat.normalScale = new THREE.Vector2(0.28, 0.28); }
        mat.needsUpdate = true;
        o.material = mat;
      }
    });
    extGroup.add(gate);
  }
  // Real Poly Haven CC0 carved iron-studded oak castle door framed inside gatehouse arch
  if (castleDoorGltf) {
    const dr = castleDoorGltf.scene.clone(true);
    const db = new THREE.Box3().setFromObject(dr);
    const dh = Math.max(0.1, db.getSize(new THREE.Vector3()).y);
    dr.scale.multiplyScalar(5.8 / dh);
    const db2 = new THREE.Box3().setFromObject(dr);
    dr.position.set(0, -db2.min.y, -0.35);
    dr.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    extGroup.add(dr);
  }
  // Forged iron portcullis grille framed neatly inside the gatehouse arch
  const portGroup = new THREE.Group();
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.8, 0.14), brazierMat);
    bar.position.set(i * 0.72, 2.9, 0.5); portGroup.add(bar);
  }
  for (const hy of [1.2, 2.4, 3.6, 4.8]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.12, 0.14), brazierMat);
    rail.position.set(0, hy, 0.5); portGroup.add(rail);
  }
  extGroup.add(portGroup);

  // Flanking weathered stone curtain walls (real slate PBR normal+roughness!)
  const wallInst = new THREE.InstancedMesh(new THREE.BoxGeometry(28, 9.5, 2.2), weatheredStoneMat, 2);
  wallInst.castShadow = true; wallInst.receiveShadow = true;
  cd.scale.set(1, 1, 1);
  cd.position.set(-24, 4.75, -2.0); cd.updateMatrix(); wallInst.setMatrixAt(0, cd.matrix);
  cd.position.set( 24, 4.75, -2.0); cd.updateMatrix(); wallInst.setMatrixAt(1, cd.matrix);
  wallInst.instanceMatrix.needsUpdate = true; extGroup.add(wallInst);

  // House Delmont heraldic banners (argent, fess sable, gold crescent)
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
  const clothMat = new THREE.MeshStandardMaterial({map: makeBannerTex(), roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide});
  for (const bx of [-4.6, 4.6]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7.6, 8), brazierMat);
    pole.position.set(bx, 3.8, 5.2); pole.castShadow = true; extGroup.add(pole);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6), brazierMat);
    bar.rotation.z = Math.PI / 2; bar.position.set(bx, 7.2, 5.2); extGroup.add(bar);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 3.2), clothMat);
    cloth.position.set(bx, 5.55, 5.24); cloth.castShadow = true; extGroup.add(cloth);
  }

  // --- FOREST DEPTH WITH 2-TIER AGGRESSIVE DISTANCE LODS (InstancedMesh!) ---
  const instanceGltf = (gltf, placements, {targetHeight = null, castShadow = true} = {}) => {
    if (!gltf || !placements.length) return;
    const src = gltf.scene; src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    const sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const baseScale = targetHeight ? targetHeight / Math.max(0.05, sz.y) : 1.0;
    const dummy = new THREE.Object3D();
    src.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); geo.translate(-ctr.x, -box.min.y, -ctr.z);
      const inst = new THREE.InstancedMesh(geo, o.material, placements.length);
      inst.castShadow = castShadow; inst.receiveShadow = true;
      placements.forEach((p, idx) => {
        dummy.position.set(p.x, terrainHeight(p.x, p.z) + (p.dy ?? 0), p.z);
        dummy.rotation.set(0, p.ry ?? 0, 0); dummy.scale.setScalar(baseScale * (p.s ?? 1));
        dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true; extGroup.add(inst);
    });
  };

  // Near high-detail hero firs framing road & bridge (kept clear of courtyard camera sightline!)
  instanceGltf(firNear, [
    {x: -14.2, z: 10.5, s: 1.05, ry: 0.4}, {x: -11.6, z: 19.6, s: 0.94, ry: 2.5}, {x: -14.8, z: 25.0, s: 1.18, ry: 0.9},
    {x:  12.6, z:  9.2, s: 1.08, ry: 1.1}, {x:  13.2, z: 26.2, s: 0.96, ry: 3.7}, {x: -11.2, z: 46.5, s: 1.15, ry: 4.2},
  ], {targetHeight: 8.4, castShadow: true});
  // Aggressive far forest depth belt using decimated 2.6k-tri LOD1 (30+ trees for fraction of cost!)
  const farFirSpots = [];
  for (let i = 0; i < 34; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -6 + ((i * 11.7) % 72);
    if (Math.abs(z - 36) < 7.5) continue;
    const x = side * (17.5 + ((i * 9.3) % 34));
    farFirSpots.push({x, z, s: 0.95 + (i % 5) * 0.14, ry: i * 1.4});
  }
  instanceGltf(firFar ?? firNear, farFirSpots, {targetHeight: 9.2, castShadow: false});

  instanceGltf(shrubNear, [
    {x: -6.2, z: 13.5, s: 1.0, ry: 0.5}, {x: -6.8, z: 27.6, s: 1.1, ry: 4.0},
    {x:  6.4, z: 12.8, s: 0.95, ry: 1.2}, {x:  6.2, z: 27.8, s: 0.9, ry: 5.1},
    {x: -7.2, z: 44.5, s: 1.0, ry: 1.8}, {x:  7.5, z: 44.2, s: 1.1, ry: 3.9},
  ], {targetHeight: 1.45, castShadow: false});
  instanceGltf(shrubFar ?? shrubNear, [
    {x: -12.5, z: 15.0, s: 1.15, ry: 0.3}, {x: 11.4, z: 21.8, s: 1.05, ry: 2.6}, {x: 18.2, z: 18.4, s: 1.2, ry: 0.9},
    {x: 13.6, z: 44.0, s: 1.0, ry: 5.3}, {x: -12.0, z: 28.4, s: 1.2, ry: 0.2}, {x: 24.0, z: 15.5, s: 1.25, ry: 4.2},
  ], {targetHeight: 1.55, castShadow: false});
  instanceGltf(mossRock, [
    {x: -5.8, z: 29.0, s: 1.1, ry: 0.7}, {x:  5.8, z: 29.2, s: 1.0, ry: 2.4},
    {x: -6.4, z: 42.6, s: 1.15, ry: 4.6}, {x:  6.6, z: 42.8, s: 1.2, ry: 0.3},
  ], {targetHeight: 0.85, castShadow: false});
  instanceGltf(boulderFar, [
    {x: -12.2, z: 29.2, s: 1.1, ry: 0.4}, {x: 11.8, z: 29.1, s: 1.05, ry: 2.0},
    {x: -14.2, z: 42.5, s: 1.35, ry: 2.9}, {x: 13.8, z: 42.6, s: 1.28, ry: 5.2},
  ], {targetHeight: 1.6, castShadow: false});
  instanceGltf(deadTrunk, [{x: -13.5, z: 18.0, s: 1.0, ry: 0.8}, {x: 17.0, z: 22.0, s: 0.95, ry: 2.4}], {targetHeight: 2.1, castShadow: false});
  instanceGltf(roots, [{x: -8.4, z: 24.0, s: 1.0, ry: 1.2}, {x: 8.6, z: 16.2, s: 1.0, ry: 3.7}], {targetHeight: 0.72, castShadow: false});
  // Lush Poly Haven CC0 woodland fern undergrowth along highway verges & riverbanks (zero shadow pass cost!)
  instanceGltf(fernGltf, [
    {x: -5.2, z: 14.5, s: 1.1, ry: 0.3}, {x: -5.6, z: 18.8, s: 0.95, ry: 1.8}, {x: -6.0, z: 23.4, s: 1.2, ry: 3.2},
    {x: -5.1, z: 27.2, s: 1.0, ry: 4.5}, {x:  5.2, z: 14.0, s: 1.05, ry: 0.9}, {x:  5.7, z: 20.2, s: 0.95, ry: 2.4},
    {x:  5.3, z: 26.8, s: 1.15, ry: 5.1}, {x: -6.1, z: 43.4, s: 1.1, ry: 1.2}, {x:  6.1, z: 43.8, s: 1.2, ry: 3.9},
    {x:  8.8, z: 19.2, s: 1.0, ry: 2.1}, {x: 12.6, z: 16.8, s: 1.1, ry: 0.5}, {x: -8.5, z: 44.2, s: 1.05, ry: 4.8},
  ], {targetHeight: 0.68, castShadow: false});

  // Gear sockets:
  // 1. Hand sword in palm_R (low downward-forward carry on foot; automatically sheathed at hip when mounted so hands hold reins!)
  // 2. Left-hip leather scabbard + sheathed hilt on pelvis (always worn; hilt visible when mounted!)
  // 3. Kite shield on arm_lower_L (upright flank guard on foot; slung upright along left upper arm/flank when mounted — never horizontal!)
  const attachWeapons = (root, bones) => {
    root.updateMatrixWorld(true);
    const Pv = n => restRootPos(root, bones[n].bone);
    const steel = new THREE.MeshStandardMaterial({color: 0xa9b1bb, metalness: 0.74, roughness: 0.38});
    const iron = new THREE.MeshStandardMaterial({color: 0x3a3e45, metalness: 0.68, roughness: 0.48});
    const grip = new THREE.MeshStandardMaterial({color: 0x3d2314, metalness: 0.02, roughness: 0.88});
    const scabbardLeather = new THREE.MeshStandardMaterial({color: 0x2b170d, metalness: 0.03, roughness: 0.78});
    const pom = new THREE.MeshStandardMaterial({color: 0xbf9a50, metalness: 0.76, roughness: 0.40});

    const buildHilt = () => {
      const g = new THREE.Group();
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.21), iron);
      guard.position.y = 0.095; g.add(guard);
      for (const gz of [-0.105, 0.105]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), pom); cap.position.set(0, 0.095, gz); g.add(cap); }
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0185, 0.16, 10), grip);
      handle.position.y = 0.0; g.add(handle);
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.027, 10, 8), pom);
      pommel.position.y = -0.098; g.add(pommel);
      return g;
    };

    let handSword = null, sheathedHilt = null, shieldHolder = null, shieldMount = null;
    if (bones?.palm_R?.bone) {
      const sw = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.82, 0.046), steel);
      blade.position.y = 0.505; sw.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.12, 4), steel);
      tip.position.y = 0.96; tip.rotation.y = Math.PI * 0.25; tip.scale.set(0.26, 1, 0.9); sw.add(tip);
      const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.58, 0.009), iron);
      fuller.position.set(0, 0.45, 0); sw.add(fuller);
      sw.add(buildHilt());
      sw.traverse(m => { if (m.isMesh) m.castShadow = true; });
      const p = Pv('palm_R'), el = Pv('arm_lower_R');
      const gripCentre = p.clone().addScaledVector(p.clone().sub(el).normalize(), 0.045);
      const dir = new THREE.Vector3(-0.06, -0.58, 0.81).normalize(); // low poised carry forward-downward
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      mountOnBone(root, bones.palm_R.bone, sw, gripCentre, q, 1);
      handSword = sw;
    }

    // Belted leather scabbard on left hip (pelvis)
    if (bones?.pelvis?.bone) {
      const sc = new THREE.Group();
      const bodySc = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.84, 0.056), scabbardLeather);
      bodySc.position.y = -0.34; sc.add(bodySc);
      const locket = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.05, 0.062), iron);
      locket.position.y = 0.06; sc.add(locket);
      const chape = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.10, 4), pom);
      chape.position.y = -0.80; chape.rotation.z = Math.PI; chape.rotation.y = Math.PI * 0.25; chape.scale.set(0.45, 1, 0.95); sc.add(chape);
      sheathedHilt = buildHilt();
      sheathedHilt.rotation.x = Math.PI; // hilt rises above scabbard throat (+Y)
      sheathedHilt.position.y = 0.18;
      sheathedHilt.visible = false;
      sc.add(sheathedHilt);
      sc.traverse(m => { if (m.isMesh) m.castShadow = true; });
      const pv = Pv('pelvis');
      // Left hip (+X in knight rest root frame), angled backward-downward cleanly outside left thigh & saddle skirt!
      const hipPos = new THREE.Vector3(pv.x + 0.235, pv.y + 0.06, pv.z + 0.04);
      const scDir = new THREE.Vector3(-0.18, 0.72, 0.67).normalize(); // +Y points forward-upward toward hilt throat
      const sq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), scDir);
      mountOnBone(root, bones.pelvis.bone, sc, hipPos, sq, 1);
    }

    if (shieldGltf && bones?.arm_lower_L?.bone) {
      const sh = shieldGltf.scene.clone(true);
      const b = new THREE.Box3().setFromObject(sh);
      const h = Math.max(0.05, b.getSize(new THREE.Vector3()).y), c0 = b.getCenter(new THREE.Vector3());
      const holder = new THREE.Group();
      sh.position.sub(c0);
      // Reduce glossy trim glare on shield
      sh.traverse(m => {
        if (m.isMesh) {
          m.castShadow = true;
          if (m.material) { const mt = m.material.clone(); mt.roughness = Math.max(0.55, mt.roughness ?? 0.65); m.material = mt; }
        }
      });
      holder.add(sh);
      const el = Pv('arm_lower_L'), pl = Pv('palm_L');
      const mid = el.clone().add(pl).multiplyScalar(0.5);
      const sc = 0.84 / h;
      const centre = new THREE.Vector3(mid.x + 0.075, mid.y + 0.02, mid.z + 0.07);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.82);
      mountOnBone(root, bones.arm_lower_L.bone, holder, centre, q, sc);
      shieldHolder = holder;
      shieldMount = {
        footParent: bones.arm_lower_L.bone,
        footPos: holder.position.clone(),
        footQuat: holder.quaternion.clone(),
        footScale: holder.scale.clone(),
        torsoBone: bones.torso?.bone ?? bones.pelvis?.bone,
        scale: sc,
      };
    }

    return {
      setMountedGear(isMounted) {
        if (handSword) handSword.visible = !isMounted;
        if (sheathedHilt) sheathedHilt.visible = !!isMounted;
        if (shieldHolder && shieldMount) {
          if (isMounted && shieldMount.torsoBone) {
            // Sling shield upright on enarme strap along left shoulder/flank so it stays vertical & clear of horse neck!
            const tb = shieldMount.torsoBone;
            if (shieldHolder.parent !== tb) tb.add(shieldHolder);
            const tp = Pv('torso');
            const mPos = new THREE.Vector3(tp.x + 0.27, tp.y + 0.16, tp.z + 0.03);
            const mQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.10, 1.08, 0.14, 'YXZ'));
            root.updateMatrixWorld(true);
            // Compute local transform relative to torso REST matrix
            const restSave = tb.quaternion.clone();
            tb.quaternion.copy(bones.torso.rest); tb.updateMatrixWorld(true);
            const rootInv = root.matrixWorld.clone().invert();
            const boneInRoot = rootInv.multiply(tb.matrixWorld.clone());
            const desired = new THREE.Matrix4().compose(mPos, mQuat, new THREE.Vector3(shieldMount.scale, shieldMount.scale, shieldMount.scale));
            boneInRoot.invert().multiply(desired).decompose(shieldHolder.position, shieldHolder.quaternion, shieldHolder.scale);
            tb.quaternion.copy(restSave); tb.updateMatrixWorld(true);
          } else {
            if (shieldHolder.parent !== shieldMount.footParent) shieldMount.footParent.add(shieldHolder);
            shieldHolder.position.copy(shieldMount.footPos);
            shieldHolder.quaternion.copy(shieldMount.footQuat);
            shieldHolder.scale.copy(shieldMount.footScale);
          }
        }
      },
    };
  };

  // Template for hall NPCs is cloned AFTER the draped tabard exists (assigned below) and BEFORE player weapons are mounted
  let cleanKnightTemplate = null;

  const computeFootGroundOffset = (root, bones, bootSole = 0.08) => {
    root.updateMatrixWorld(true);
    const fl = bones?.foot_L?.bone, fr = bones?.foot_R?.bone;
    if (fl || fr) {
      const p = new THREE.Vector3(), ys = [];
      if (fl) { fl.getWorldPosition(p); ys.push(p.y); }
      if (fr) { fr.getWorldPosition(p); ys.push(p.y); }
      return root.position.y - Math.min(...ys) + bootSole;
    }
    return -new THREE.Box3().setFromObject(root).min.y;
  };

  // --- DELMONT KNIGHT (matte wool draped surcoat, brushed plate, real sword + kite shield, relaxed pose!) ---
  const mixers = [];
  let knightRoot = null, knightMixer = null, walkAction = null, knightBones = null, knightGroundY = 0;
  let playerTabard = null, playerGear = null;
  if (knightGltf) {
    knightRoot = knightGltf.scene;
    const kb = new THREE.Box3().setFromObject(knightRoot);
    knightRoot.scale.multiplyScalar(1.86 / Math.max(0.1, kb.getSize(new THREE.Vector3()).y));
    tuneKnightMaterials(knightRoot);
    knightBones = captureRigPose(knightRoot);
    playerTabard = buildDrapedTabard(knightRoot, knightBones);
    cleanKnightTemplate = cloneSkeleton(knightGltf.scene);
    playerGear = attachWeapons(knightRoot, knightBones);
    applyKnightPose(THREE, knightBones, 'relaxed');
    knightGroundY = computeFootGroundOffset(knightRoot, knightBones, 0.08);
    knightRoot.position.set(player.x, knightGroundY, player.z);
    knightRoot.rotation.y = player.yaw;
    if (knightGltf.animations?.length) {
      knightMixer = new THREE.AnimationMixer(knightRoot);
      const walkClip = knightGltf.animations.find(a => /walk/i.test(a.name)) ?? knightGltf.animations[knightGltf.animations.length - 1];
      walkAction = knightMixer.clipAction(walkClip);
      mixers.push(knightMixer);
    }
    extGroup.add(knightRoot);
  }
  let walking = false, forceWalk = false, horseBob = 0, horseRoll = 0;
  const setWalking = (on, speedMul = 1) => {
    if (!knightMixer || !walkAction) return;
    if (on) {
      if (!walking) { walkAction.reset().play(); walking = true; }
      walkAction.timeScale = speedMul;
    } else if (walking) {
      knightMixer.stopAllAction(); walking = false;
      applyKnightPose(THREE, knightBones, 'relaxed');
    }
  };

  // --- REALISTIC WARHORSE (curved leather flaps, draped caparison, curved reins, SaddleSeat) ---
  let horseRoot = null, horseGroundY = 0, saddleAnchor = null;
  const stirrupAnchors = [];
  if (horseGltf) {
    horseRoot = horseGltf.scene;
    horseRoot.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (o.material) {
          const mat = o.material.clone();
          if (/caparison|trim/i.test(o.name + ' ' + mat.name)) { mat.roughness = 0.90; mat.metalness = 0.02; }
          else if (/coat/i.test(mat.name)) { mat.roughness = 0.62; mat.metalness = 0.02; }
          else if (/leather/i.test(mat.name)) { mat.roughness = 0.48; mat.metalness = 0.04; }
          else if (/steel/i.test(mat.name)) { mat.roughness = 0.34; mat.metalness = 0.82; }
          o.material = mat;
        }
      }
      if (o.name === 'SaddleSeat') saddleAnchor = o;
      if (/^StirrupAnchor_/.test(o.name)) stirrupAnchors.push(o);
    });
    const hb0 = new THREE.Box3().setFromObject(horseRoot);
    horseRoot.scale.multiplyScalar(1.96 / Math.max(0.1, hb0.getSize(new THREE.Vector3()).y));
    const hb = new THREE.Box3().setFromObject(horseRoot);
    horseGroundY = -hb.min.y;
    horseRoot.position.set(horse.x, horseGroundY, horse.z);
    horseRoot.rotation.y = horse.yaw;
    extGroup.add(horseRoot);
  }

  // --- GOTHIC GREAT HALL (real weathered masonry + licensed Poly Haven furnishings + distinct named NPCs!) ---
  const placeProp = (gltf, x, y, z, {targetH = null, ry = 0, scaleMul = 1} = {}) => {
    if (!gltf) return null;
    const obj = gltf.scene.clone(true);
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj);
    const h = Math.max(0.05, b.getSize(new THREE.Vector3()).y);
    const sc = (targetH ? targetH / h : 1.0) * scaleMul;
    obj.scale.multiplyScalar(sc);
    obj.rotation.y = ry;
    const b2 = new THREE.Box3().setFromObject(obj);
    obj.position.set(x, y - b2.min.y, z);
    obj.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    hallGroup.add(obj);
    return obj;
  };

  if (hallGltf) {
    const hall = hallGltf.scene;
    hall.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      if (/StoneWall|StoneTrim/i.test(o.name)) o.material = hallStoneMat;
      if (/SlateFloor/i.test(o.name) && o.material) {
        const fm = o.material.clone();
        fm.roughness = 0.86; fm.metalness = 0.02;
        o.material = fm;
      }
    });
    hallGroup.add(hall);
    hall.updateMatrixWorld(true);

    // Cool steel-blue lancet moonlight shaft + warm hearth & chandelier pools
    const lancetFill = new THREE.SpotLight(0x9bc5f2, 130, 34, Math.PI * 0.42, 0.50);
    lancetFill.position.set(0, 7.2, 9.6); lancetFill.target.position.set(0, 0.4, -2.0);
    hallGroup.add(lancetFill, lancetFill.target);
    addBrazier(hallGroup, -5.5, 0.2, 2.0, 46);

    // Real Poly Haven wrought-iron chandeliers down nave
    for (const cz of [-2.8, 2.8]) {
      placeProp(chandelierGltf, 0, 5.1, cz, {targetH: 1.55});
      const wp = new THREE.PointLight(0xffb466, 28, 20, 1.5); wp.position.set(0, 5.3, cz); hallGroup.add(wp);
    }

    // Real Poly Haven rectangular medieval oak High Table + side feasting tables + benches + barrels
    placeProp(table1Gltf, 0, 0.28, 6.45, {targetH: 0.78, scaleMul: 1.35}); // Dais High Table (wide rectangular!)
    for (const sx of [-1, 1]) {
      placeProp(table1Gltf, sx * 4.1, 0.0, -2.2, {targetH: 0.78, ry: Math.PI * 0.5});
      placeProp(table1Gltf, sx * 4.1, 0.0,  1.6, {targetH: 0.78, ry: Math.PI * 0.5});
      placeProp(benchGltf,  sx * 3.1, 0.0, -2.2, {targetH: 0.48, ry: Math.PI * 0.5});
    }
    // Real Poly Haven CC0 medieval table settings (brass goblets, candleholders, metal jug, wooden bowls!)
    placeProp(candleGltf, -0.85, 1.06, 6.45, {targetH: 0.34});
    placeProp(candleGltf,  0.85, 1.06, 6.45, {targetH: 0.34});
    placeProp(gobletGltf,  0.0,  1.06, 6.32, {targetH: 0.19});
    placeProp(jugGltf,     0.38, 1.06, 6.48, {targetH: 0.28});
    placeProp(bowlGltf,   -0.40, 1.06, 6.50, {targetH: 0.11});
    for (const sx of [-1, 1]) {
      placeProp(gobletGltf, sx * 4.1, 0.78, 1.2, {targetH: 0.18});
      placeProp(jugGltf,    sx * 4.1, 0.78, 1.9, {targetH: 0.26});
      placeProp(bowlGltf,   sx * 4.1, 0.78, -2.1, {targetH: 0.11});
    }
    const daisCandleGlow = new THREE.PointLight(0xffb45c, 16, 8, 1.6);
    daisCandleGlow.position.set(0, 1.48, 6.35); hallGroup.add(daisCandleGlow);
    placeProp(wineBarrelGltf, -5.4, 0.0, -5.8, {targetH: 1.05});
    placeProp(barrelGltf,     -4.7, 0.0, -6.5, {targetH: 0.90});
    placeProp(wineBarrelGltf,  5.4, 0.0, -5.8, {targetH: 1.05});

    // Tint tabard cleanly per named household member (individually recognizable, zero T-pose villagers!)
    const tintTabard = (obj, hex) => {
      obj.traverse(m => {
        if (!m.isMesh || !/tabard|cloth|heraldry|surcoat/i.test(m.name + ' ' + (m.material?.name ?? ''))) return;
        const mat = m.material.clone();
        mat.color.setHex(hex);
        mat.metalness = 0.02; mat.roughness = 0.92;
        m.material = mat;
      });
    };

    // Real Poly Haven chairs + DISTINCT POSED NAMED COUNCIL MEMBERS facing cleanly toward camera (-Z)!
    const chairSpots = [
      {x:  0.0,  y: 0.28, z: 7.5, ry: Math.PI, name: 'Lord Aldric Delmont', tint: 0x8b282c},
      {x: -1.65, y: 0.28, z: 7.4, ry: Math.PI, name: 'Steward Gareth',      tint: 0x3b5978},
      {x:  1.65, y: 0.28, z: 7.4, ry: Math.PI, name: 'Ser Tomas',           tint: 0x3a5b40},
      {x: -4.9,  y: 0.0,  z: 1.6, ry: Math.PI * 0.5,  name: 'Knight Hal',   tint: 0x6f5a38},
      {x:  4.9,  y: 0.0,  z: 1.6, ry: -Math.PI * 0.5, name: 'Knight Mara',  tint: 0x4f435a},
    ];
    for (const c of chairSpots) {
      placeProp(chairGltf, c.x, c.y, c.z, {targetH: 1.24, ry: c.ry});
      if (cleanKnightTemplate) {
        const k = cloneSkeleton(cleanKnightTemplate);
        const kb = new THREE.Box3().setFromObject(k);
        k.scale.multiplyScalar(1.80 / Math.max(0.1, kb.getSize(new THREE.Vector3()).y));
        tuneKnightMaterials(k);
        tintTabard(k, c.tint);
        const sb = captureRigPose(k);
        applyKnightPose(THREE, sb, 'seated');
        k.rotation.y = c.ry; k.position.set(c.x, c.y + 0.52, c.z); k.updateMatrixWorld(true);
        if (sb.pelvis?.bone) {
          const pw = new THREE.Vector3(); sb.pelvis.bone.getWorldPosition(pw);
          k.position.y += (c.y + 0.64) - pw.y;
        }
        k.position.x += Math.sin(c.ry) * 0.16; k.position.z += Math.cos(c.ry) * 0.16;
        hallGroup.add(k);
      }
    }

    // Standing Captain Breccan cleanly grounded on nave floor with properly scaled sword & shield!
    if (cleanKnightTemplate) {
      const guard = cloneSkeleton(cleanKnightTemplate);
      const gb = new THREE.Box3().setFromObject(guard);
      guard.scale.multiplyScalar(1.86 / Math.max(0.1, gb.getSize(new THREE.Vector3()).y));
      tuneKnightMaterials(guard);
      const guardBones = captureRigPose(guard);
      attachWeapons(guard, guardBones);
      applyKnightPose(THREE, guardBones, 'relaxed');
      guard.position.set(2.2, 0, 2.8);
      guard.position.y = computeFootGroundOffset(guard, guardBones, 0.08);
      guard.rotation.y = Math.PI - 0.35;
      hallGroup.add(guard);
    }
  }

  const applyMood = idx => {
    const m = MOODS[idx % MOODS.length]; moodIdx = idx % MOODS.length;
    skyUniforms.uZenith.value.setHex(m.zenith); skyUniforms.uHorizon.value.setHex(m.horizon); waterUniforms.uSky.value.setHex(m.horizon);
    scene.background.setHex(m.fog); scene.fog.color.setHex(m.fog); scene.fog.density = m.fogDensity;
    hemi.color.setHex(m.hemiSky); hemi.groundColor.setHex(m.hemiGround); hemi.intensity = m.hemiInt;
    sun.color.setHex(m.sun); sun.intensity = m.sunInt; sun.position.set(...m.sunPos);
    rim.color.setHex(m.rim); rim.intensity = m.rimInt; renderer.toneMappingExposure = m.exp;
    for (const f of flickerLights) f.pt.intensity = f.base * m.fireMult;
    $('moodBtn').textContent = 'Light: ' + m.label;
  };
  applyMood(0);

  // Mounted: pelvis seated on the saddle, both boots IK'd into the stirrup irons, knees bent outward over the barrel
  const mountedLegIK = () => {
    const root = knightRoot, b = knightBones;
    root.updateMatrixWorld(true);
    const rq = new THREE.Quaternion(); root.getWorldQuaternion(rq);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rq), left = new THREE.Vector3(1, 0, 0).applyQuaternion(rq);
    const seat = new THREE.Vector3(); (saddleAnchor ?? horseRoot).getWorldPosition(seat);
    for (const [side, sgn] of [['L', 1], ['R', -1]]) {
      const hip = b['leg_upper_' + side].bone, knee = b['leg_lower_' + side].bone, foot = b['foot_' + side].bone;
      let anchor = null, best = -1e9;
      for (const a of stirrupAnchors) { const p = new THREE.Vector3(); a.getWorldPosition(p); const s = p.clone().sub(seat).dot(left) * sgn; if (s > best) { best = s; anchor = p; } }
      const hp = new THREE.Vector3(); hip.getWorldPosition(hp);
      const target = (anchor ?? hp.clone().addScaledVector(left, sgn * 0.4).add(new THREE.Vector3(0, -0.5, 0)))
        .clone().add(new THREE.Vector3(0, 0.085, 0)).addScaledVector(fwd, -0.045);
      const pole = hp.clone().addScaledVector(left, sgn * 1.0).addScaledVector(fwd, 0.55).add(new THREE.Vector3(0, 0.12, 0));
      solveLegIK(hip, knee, foot, target, pole);
      // boot: toe pitched down a touch, ball of the foot on the tread
      const entry = b['foot_' + side];
      if (entry.restRootQ) {
        const desired = rq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.32)).multiply(entry.restRootQ);
        const pq = new THREE.Quaternion(); foot.parent.getWorldQuaternion(pq);
        foot.quaternion.copy(pq.invert().multiply(desired)); foot.updateMatrixWorld(true);
      }
    }
  };

  function syncMount() {
    $('mountBtn').textContent = mounted ? 'Dismount (M)' : 'Mount (M)';
    if (!knightRoot || !horseRoot) return;
    horseRoot.position.set(horse.x, horseGroundY + terrainHeight(horse.x, horse.z) + 0.02 + (mounted ? horseBob : 0), horse.z);
    horseRoot.rotation.set(0, horse.yaw, mounted ? horseRoll : 0); horseRoot.updateMatrixWorld(true);
    if (mounted) {
      player.x = horse.x; player.z = horse.z; player.yaw = horse.yaw;
      setWalking(false);
      knightMixer?.stopAllAction();
      playerGear?.setMountedGear(true);
      applyKnightPose(THREE, knightBones, 'mounted');
      const seatPos = new THREE.Vector3();
      if (saddleAnchor) saddleAnchor.getWorldPosition(seatPos); else seatPos.set(horse.x, horseGroundY + 1.46, horse.z);
      knightRoot.rotation.set(0, horse.yaw, horseRoll);
      knightRoot.position.copy(seatPos); knightRoot.updateMatrixWorld(true);
      if (knightBones?.pelvis?.bone) {
        const pw = new THREE.Vector3(); knightBones.pelvis.bone.getWorldPosition(pw);
        knightRoot.position.x += seatPos.x - pw.x;
        knightRoot.position.y += (seatPos.y + 0.075) - pw.y; // buttocks rest on the saddle seat
        knightRoot.position.z += seatPos.z - pw.z;
      }
      mountedLegIK();
    } else {
      playerGear?.setMountedGear(false);
      if (!walking) applyKnightPose(THREE, knightBones, 'relaxed');
      knightRoot.position.set(player.x, knightGroundY + terrainHeight(player.x, player.z) + 0.03, player.z);
      knightRoot.rotation.set(0, player.yaw, 0);
    }
  }

  const setPreset = name => {
    activeCam = name; $('npcDialog')?.classList.remove('open');
    forceWalk = false;
    for (const b of document.querySelectorAll('#viewBtns button')) b.classList.toggle('active', b.dataset.cam === name);
    if (name === 'great-hall') {
      activeZone = 'hall'; extGroup.visible = false; hallGroup.visible = true;
      camera.position.set(0.2, 2.55, -8.2); camera.lookAt(0, 2.5, 9.2);
      $('zoneLabel').textContent = 'Gothic Great Hall (Poly Haven furnishings & named NPCs)';
    } else {
      activeZone = 'exterior'; extGroup.visible = true; hallGroup.visible = false;
      if (name === 'mounted' || name.startsWith('mounted-')) { mounted = true; syncMount(); }
      if (name === 'knight-side' || name === 'knight-walk') { mounted = false; syncMount(); }
      if (name === 'knight-walk') { forceWalk = true; }
      if (name === 'knight-side')    { camera.position.set(player.x + 2.8, 1.25, player.z - 0.4); camera.lookAt(player.x, 1.0, player.z); $('zoneLabel').textContent = 'Knight Side Profile (Draped Surcoat, Sword & Shield)'; }
      if (name === 'knight-walk')    { camera.position.set(player.x + 2.9, 1.25, player.z - 0.4); camera.lookAt(player.x, 1.0, player.z); $('zoneLabel').textContent = 'Knight Walking (Cloth Follows the Stride)'; }
      if (name === 'mounted-left')   { camera.position.set(player.x + 3.35, 1.62, player.z - 0.1); camera.lookAt(player.x, 1.34, player.z); $('zoneLabel').textContent = 'Mounted Side View (near leg, stirrup & caparison)'; }
      if (name === 'mounted-right')  { camera.position.set(player.x - 3.35, 1.62, player.z - 0.1); camera.lookAt(player.x, 1.34, player.z); $('zoneLabel').textContent = 'Mounted Side View (far leg, stirrup & caparison)'; }
      if (name === 'mounted-front')  { camera.position.set(player.x - 0.55, 1.72, player.z - 3.75); camera.lookAt(player.x, 1.36, player.z); $('zoneLabel').textContent = 'Mounted Front View (both legs outside the horse)'; }
      if (name === 'knight-front')   { mounted = false; syncMount(); camera.position.set(player.x, 1.38, player.z - 3.6); camera.lookAt(player.x, 1.08, player.z); $('zoneLabel').textContent = 'Knight Front (Matte Cloth, Brushed Steel, Sword & Shield)'; }
      if (name === 'knight-rear')    { mounted = false; syncMount(); camera.position.set(player.x, 1.48, player.z + 3.8); camera.lookAt(player.x, 1.08, player.z); $('zoneLabel').textContent = 'Knight Rear (Heraldry & Plate)'; }
      if (name === 'knight-closeup') { mounted = false; syncMount(); camera.position.set(player.x + 0.45, 1.56, player.z - 1.95); camera.lookAt(player.x, 1.26, player.z); $('zoneLabel').textContent = 'Knight Close-Up (Plate vs Cloth Roughness)'; }
      if (name === 'mounted')        { camera.position.set(player.x + 3.7, 2.05, player.z + 2.8); camera.lookAt(player.x, 1.40, player.z); $('zoneLabel').textContent = 'Mounted Warhorse (Curved Flaps, Draped Caparison & Reins)'; }
      if (name === 'approach')       { syncMount(); camera.position.set(3.2, 3.8, 28.5); camera.lookAt(0, 4.2, -2.0); $('zoneLabel').textContent = 'Royal Paved Highway, Portcullis Gate & LOD Forest'; }
      if (name === 'river-bridge')   { camera.position.set(12.2, 4.9, 45.2); camera.lookAt(0, 0.9, 35.2); $('zoneLabel').textContent = 'Weathered Stone Bridge & Medieval Iron Lanterns'; }
      if (name === 'courtyard')      { camera.position.set(-5.2, 2.8, 12.6); camera.lookAt(0, 4.2, -1.8); $('zoneLabel').textContent = 'Castle Gatehouse, Iron Portcullis & Oak Door'; }
    }
    toast(`View: ${name}`);
  };

  const canvas = $('view');
  let drag = false, lx = 0, ly = 0;
  canvas.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; ly = e.clientY; });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', e => {
    if (!drag) return; yawOffset -= (e.clientX - lx) * 0.006; pitch = Math.max(0.05, Math.min(0.85, pitch + (e.clientY - ly) * 0.004));
    lx = e.clientX; ly = e.clientY; activeCam = 'free';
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
    if (e.code === 'KeyW') keys.w = false; if (e.code === 'KeyS') keys.s = false;
    if (e.code === 'KeyA') keys.a = false; if (e.code === 'KeyD') keys.d = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = false;
  });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  let fpsLast = 0;
  globalThis.__showcaseDebug = {
    THREE, knightRoot, horseRoot, knightBones, camera,
    forceWalk: v => { forceWalk = !!v; }, setHorseBob: (b, r) => { horseBob = b; horseRoll = r; syncMount(); },
    setPreset, setMood: i => applyMood(i), setMounted: v => { mounted = !!v; syncMount(); }, openInteraction,
    getStats: () => ({
      activeCam, activeZone, mounted, mood: MOODS[moodIdx].id, signedIn: authState.signedIn,
      gpuRenderer, fps: fpsLast,
      loaded: {
        knight: !!knightGltf, horse: !!horseGltf, gate: !!gateGltf, bridge: !!bridgeGltf, hall: !!hallGltf,
        sword: true, shield: !!shieldGltf, ironLantern: !!ironLanternGltf, castleDoor: !!castleDoorGltf,
        chair: !!chairGltf, table: !!table1Gltf, chandelier: !!chandelierGltf, barrel: !!wineBarrelGltf,
        tableSettings: !!(gobletGltf && candleGltf && jugGltf && bowlGltf), fern: !!fernGltf,
        firLod: !!(firNear && firFar), pbrMaps: !!(cobbleNor && dirtNor && slateNor),
      },
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    }),
  };

  setPreset('approach');
  const clock = new THREE.Clock(); let lastPerf = 0, frames = 0;
  function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    waterUniforms.uTime.value = t;
    const pulse = 1 + Math.sin(t * 7.2) * 0.1 + Math.cos(t * 17.5) * 0.05;
    for (const f of flickerLights) { f.pt.intensity = f.base * MOODS[moodIdx].fireMult * pulse; f.flame.scale.y = 0.9 + Math.sin(t * 11 + f.base) * 0.15; }
    for (let i = 0; i < mistPlanes.length; i++) mistPlanes[i].mp.position.x = mistPlanes[i].baseX + Math.sin(t * 0.16 + i * 1.4) * 2.4;
    if (activeZone === 'exterior') {
      const ix = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), iz = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
      if (ix || iz || forceWalk) {
        const sp = mounted ? (keys.shift ? 11 : 7.5) : (keys.shift ? 6.5 : 3.8), len = Math.hypot(ix, iz) || 1;
        if (ix || iz) { player.x += (ix / len) * sp * dt; player.z += (iz / len) * sp * dt; player.yaw = Math.atan2(ix, iz); }
        if (mounted) { horse.x = player.x; horse.z = player.z; horse.yaw = player.yaw; const g = keys.shift ? 13 : 9; horseBob = Math.sin(t * g) * 0.022; horseRoll = Math.sin(t * g * 0.5) * 0.012; }
        else setWalking(true, keys.shift ? 1.7 : 1.0);
        syncMount();
      } else if (!mounted) { setWalking(false); }
      if (activeCam === 'free') {
        const d = (mounted ? 9.5 : 6.2) + zoomDelta;
        camera.position.lerp(new THREE.Vector3(player.x + Math.sin(yawOffset) * d, 1.8 + Math.sin(pitch) * d, player.z + Math.cos(yawOffset) * d), 0.12);
        camera.lookAt(player.x, 1.35, player.z);
      }
    }
    for (const m of mixers) m.update(dt);
    if (playerTabard?.cloth) {
      const moving = activeZone === 'exterior' && (keys.w || keys.s || keys.a || keys.d || forceWalk);
      updateClothSway(playerTabard.cloth, t, moving ? (mounted ? 0.013 : 0.010) : 0.0025);
    }
    renderer.render(scene, camera);
    frames++;
    if (performance.now() - lastPerf > 1000) {
      fpsLast = frames;
      $('perfLabel').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  loop();
}
boot().catch(e => { $('zoneLabel').textContent = 'Showcase error: ' + e.message; });
