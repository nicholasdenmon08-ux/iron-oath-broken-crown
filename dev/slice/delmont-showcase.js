// CASTLE DELMONT — WALKABLE GOTHIC FORTRESS, INTERIORS & LIVING COUNTRYSIDE (ROUND 150, DEV ONLY, PROVISIONAL)
// Phases 1–5 & 8 integrated:
// - Phase 1: Two-bone stirrup leg IK, body-conformed draped split-hem surcoat w/ shoulder straps & sway,
//            left-hip scabbard (auto-sheathed mounted), upright enarme kite shield, snug bridle/catenary reins/breastplate
// - Phase 2: Canonical procedural Castle Delmont (/dev/slice/pilot10/model, 17k tris — replaces distorted Hyper3D gatehouse),
//            continuous walkable approach -> gatehouse -> inner bailey courtyard w/ COL_* wall collision & animated inhabitants
// - Phase 3: Unhelmeted rigged/animated CC0 System G6 nobles, steward, guests, smith & stablemaster (armored helmets reserved
//            for guards!), woven tapestries, instanced Poly Haven furnishings, plus playable Armory/Smithy & Stables/Inn zones
// - Phase 4: Clive GAMEPLAY-DECISIONS-150 road speed semantics (Royal Highway 1.35x + bridge ford clearance, Dirt Track 1.15x,
//            Off-Road 1.0x), roadside merchant party at village junction, 2-tier Poly Haven forest LODs & fern undergrowth
// - Phase 8: InstancedMesh batching for bridge iron lanterns, hall chairs/tables/settings & mobile touch D-pad

import {adaptLivingScene, describeNpcActionAvailability} from './living-scene-adapter.js';
import {resolveCharacterAppearance, heraldryToClothStyle, classifyRemoteGait, computeRemoteGearVisibility} from './character-appearance.js';

const $ = id => document.getElementById(id);
// Two delivery modes: the triple-gated dev routes (default), or the authenticated, allowlisted, manifest-verified preview route when the
// page is mounted by showcase-3d-entry.js (it sets __IRON_OATH_SHOWCASE_PREVIEW) or served under /preview/delmont-3d/.
const PREVIEW = globalThis.__IRON_OATH_SHOWCASE_PREVIEW === true || location.pathname.startsWith('/preview/delmont-3d/');
const PV = '/preview/delmont-3d/asset/';
const BENCH_BASE = PREVIEW ? PV + 'bench/' : '/dev/slice/benchmark-asset/';
const LOD_BASE = PREVIEW ? PV + 'lod/' : '/dev/slice/polyhaven-lod/';
const PROP_BASE = PREVIEW ? PV + 'prop/' : '/dev/slice/delmont-prop/';
const MODEL_LIST_URL = PREVIEW ? '/preview/delmont-3d/showcase-models' : '/dev/slice/models';
const PILOT10_URL = PREVIEW ? PV + 'pilot10/castle-delmont-pilot10.glb' : '/dev/slice/pilot10/model';
// The game keeps the sign-in for this tab in sessionStorage, and in localStorage only after "Keep me signed in": same order as mobile.html.
const token = sessionStorage.getItem('token') || localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';

const MOODS = [
  {id: 'night', label: 'Night Steel-Blue', zenith: 0x0b1526, horizon: 0x2d4462, fog: 0x1a2d44, fogDensity: 0.0078, sun: 0x99bde6, sunInt: 1.28, sunPos: [-24, 32, 18], hemiSky: 0x5c80ad, hemiGround: 0x1a212b, hemiInt: 1.02, rim: 0x7aa8da, rimInt: 0.92, fireMult: 1.48, exp: 1.12},
  {id: 'dusk',  label: 'Dusk',             zenith: 0x1c2e47, horizon: 0xc28a62, fog: 0x5c616e, fogDensity: 0.0072, sun: 0xf0be86, sunInt: 1.45, sunPos: [30, 16, 22],  hemiSky: 0x7f96b3, hemiGround: 0x26221e, hemiInt: 0.88, rim: 0x5c7ea8, rimInt: 0.65, fireMult: 1.2, exp: 1.05},
  {id: 'day',   label: 'Day Overcast',     zenith: 0x3b5878, horizon: 0x9aaec0, fog: 0x8b9dad, fogDensity: 0.0055, sun: 0xedf2f7, sunInt: 1.68, sunPos: [26, 38, 24],  hemiSky: 0xcad8e8, hemiGround: 0x3a4034, hemiInt: 1.08, rim: 0x8fb0d4, rimInt: 0.45, fireMult: 0.55, exp: 0.96},
  {id: 'dawn',  label: 'Dawn Mist',        zenith: 0x2d4868, horizon: 0xdba982, fog: 0x7e8592, fogDensity: 0.0090, sun: 0xf2cfa2, sunInt: 1.35, sunPos: [-28, 14, -18], hemiSky: 0x9cb4d0, hemiGround: 0x282622, hemiInt: 0.94, rim: 0x7898c0, rimInt: 0.6, fireMult: 0.95, exp: 1.02},
];

let T3 = null;
let moodIdx = 0, activeCam = 'approach', activeZone = 'exterior', mounted = false;
let yawOffset = 0, pitch = 0.22, zoomDelta = 0;
const player = {x: 0, z: 22.0, yaw: Math.PI};
const horse = {x: -2.4, z: 21.0, yaw: Math.PI};
const keys = {w: false, s: false, a: false, d: false, shift: false, walk: false};
const authState = {signedIn: false, playerName: 'Ser Rowan of Delmont', actor: null, look: null, settlement: null, wardrobe: null, living: adaptLivingScene({hour: 14})};

function toast(msg) { const el = $('statusToast'); if (el) el.textContent = msg; }

// Clive GAMEPLAY-DECISIONS-150 road surface classifier (preserves canonical coordinates; no fake server mutation)
function roadSurfaceAt(x, z) {
  if (z < 1.2 && z > -53 && Math.abs(x) < 50) {
    return {id: 'bailey', mult: 1.20, label: 'Castle Delmont Courtyard · Cobblestone (1.20×)'};
  }
  if (Math.abs(x) <= 3.9 && z >= 1.2 && z <= 86) {
    const onBridge = z >= 29.5 && z <= 42.5;
    return {id: 'highway', mult: 1.35, label: onBridge ? 'Royal Arched Bridge · Ford delay removed (1.35×)' : 'Royal Paved Highway · Improved stone road (1.35×)'};
  }
  // Curved dirt village road corridor branching east (x in [3.9..39], z ~ 12..21)
  if (x > 3.9 && x < 39 && z > 10.5 && z < 22.5) {
    return {id: 'dirt_track', mult: 1.15, label: 'Village Dirt Track · Cleared lane (1.15×)'};
  }
  return {id: 'wilderness', mult: 1.00, label: 'Woodland Off-Road · Natural terrain (1.00×)'};
}

function terrainHeight(x, z) {
  // Lower terrain slightly under Castle Delmont footprint (z <= 0.6) so pilot10 courtyard cobbles & keep floors sit cleanly!
  if (z <= 0.6 && z >= -55 && Math.abs(x) <= 53) return -0.24;
  const rb = riverBounds(x);
  if (z > rb[0] - 3.2 && z < rb[1] + 3.2) {
    // ROUND 154: irregular banks: a meandering channel (straight under the bridge) with a graded slope instead of a vertical trench wall
    const inside = Math.min(z - rb[0], rb[1] - z), sl = Math.min(1, Math.max(0, (inside + 0.7) / 2.8)), s = sl * sl * (3 - 2 * sl);
    return landHeight(x, z) * (1 - s) + -1.55 * s;
  }
  return landHeight(x, z);
}
function riverBounds(x) {
  const calm = Math.min(1, Math.max(0, (Math.abs(x) - 5.0) / 9.0));
  const a = calm * (2.1 * Math.sin(x * 0.11 + 0.7) + 1.2 * Math.sin(x * 0.27 + 2.1) + 0.6 * Math.sin(x * 0.63));
  const b = calm * (1.8 * Math.sin(x * 0.09 + 2.4) + 1.1 * Math.sin(x * 0.31 + 0.3) + 0.5 * Math.sin(x * 0.71 + 1.0));
  return [30.2 + a, 41.8 + b];
}
function landHeight(x, z) {
  const roadFade = Math.min(1, Math.max(0, Math.abs(x) - 4.8) / 9.0);
  const castleFlat = z < 9.5 ? Math.max(0, Math.min(1, (Math.abs(x) - 22) / 14)) : 1.0;
  const riverFade = Math.min(1, Math.max(0, Math.abs(z - 36) - 6.0) / 5.5);
  const hills = Math.sin(x * 0.085 + 0.6) * Math.cos(z * 0.065) * 1.65 + Math.sin(x * 0.04 - z * 0.045) * 1.1 + Math.max(0, Math.abs(x) - 14) * 0.05;
  return -0.02 + Math.max(-0.25, hills) * roadFade * castleFlat * riverFade;
}

// ROUND 152: the arched bridge deck is higher than the river-valley terrain beneath it (-1.55), so a horse or knight crossing it sank into the
// planks. The deck profile is sampled once by raycasting the real bridge mesh; groundHeight() prefers it inside the span.
let bridgeDeck = null;
function groundHeight(x, z) {
  if (bridgeDeck && z >= bridgeDeck.z0 && z <= bridgeDeck.z1 && Math.abs(x) <= bridgeDeck.halfW) {
    const f = (z - bridgeDeck.z0) / bridgeDeck.step, i = Math.min(bridgeDeck.y.length - 2, Math.max(0, Math.floor(f))), k = f - i;
    const a = bridgeDeck.y[i], b = bridgeDeck.y[i + 1];
    if (a !== null && b !== null) return a + (b - a) * k;
  }
  return terrainHeight(x, z);
}

// Your own knight wears your house's arms, your gear and your horse's colours, by the same rule that dresses the other players. Until the
// scene is built this is null; the scene then dresses whoever signed in.
let dressPlayer = null, ownStyle = null;
async function fetchAuthContext() {
  const chip = $('authChip');
  if (!token) { if (chip) chip.textContent = 'Guest preview (read-only)'; return; }
  const hdr = {headers: {Authorization: 'Bearer ' + token}};
  const get = async url => { try { const r = await fetch(url, hdr); return r.ok ? await r.json() : null; } catch { return null; } };
  const [st, wd, sm] = await Promise.all([get('/state'), get('/wardrobe'), get('/settlement?place=region-5-p0-c0-f0-fort')]), own = wd?.appearance ?? null;
  authState.signedIn = !!st;
  authState.actor = own ? {id: own.id, name: own.name, house: own.heraldry?.house, gold: wd.gold} : null; authState.look = own;
  if (own?.name) authState.playerName = own.name;
  dressPlayer?.();
  authState.wardrobe = wd; authState.settlement = sm;
  authState.living = adaptLivingScene({settlement: sm, hour: 14});
  if (chip) {
    const app = resolveCharacterAppearance({actor: authState.actor, wardrobe: wd, mounted});
    const pop = sm?.population ?? sm?.settlement?.population ?? authState.living?.here?.population;
    chip.textContent = st ? `${authState.playerName} · ${String(own?.heraldry?.house ?? app.houseKey).toUpperCase()}${app.equipped.count ? ` · ${app.equipped.count} worn` : ''}${pop ? ` · pop ${pop}` : ''}` : 'Preview (fixture)';
  }
}

const ZONE_NPCS = {
  'great-hall': {
    id: 'fx-castellan', name: 'Lord Aldric Delmont & Steward Maren Hale', post: 'castellan',
    role: 'High Table · Great Hall Council (Unhelmeted Household & Sworn Guards)',
    line: '“Welcome beneath the lancets of Delmont. Steward Maren holds the household rolls, and our envoys await word from the river bridge.”',
  },
  armory: {
    id: 'fx-smith', name: 'Master Smith Edda Ironhand', post: 'smith',
    role: 'Castle Armory & Forge · Westmark Guildsmith (07:00–19:00)',
    line: '“Mind the heat, my lord. That coal-bed wants a steady bellows and a patient hand: steel taken too hot goes brittle, too cool and it will not take the edge. The racks behind me hold what the guild has finished this week. Bring dented plate here after the road.”',
  },
  stables: {
    id: 'fx-stablemaster', name: 'Stablemaster Bram Cooper', post: 'stablemaster',
    role: 'Courtyard Stables & Garrison Taproom (06:00–20:00)',
    line: '“Fresh straw and oats for your destrier, my lord — and a dry pallet by the casks if you keep watch till dawn.”',
  },
  exterior: {
    id: 'fx-captain', name: 'Captain Garrick Reed', post: 'captain',
    role: 'Castle Delmont Gatehouse & Inner Bailey Watch',
    line: '“The south portcullis is raised for you. Ride or walk straight through the arch into the inner bailey — Keep straight ahead, Stables east, Smithy west.”',
  },
};

async function openInteraction(customTitle) {
  const dlg = $('npcDialog'); if (!dlg) return;
  // Check if player is standing near a courtyard entrance door to offer direct entry!
  if (activeZone === 'exterior' && !customTitle) {
    if (player.z < -16 && Math.abs(player.x - 1.5) < 7) { setZoneView('great-hall'); return; }
    if (player.z < -5 && Math.abs(player.x - 7.5) < 5.5 && Math.abs(player.z + 10.5) < 5.5) { setZoneView('stables'); return; }
    if (player.z < -20 && player.x < -26) { setZoneView('armory'); return; }
  }
  const key = activeZone === 'hall' ? 'great-hall' : activeZone;
  const info = ZONE_NPCS[key] ?? ZONE_NPCS.exterior;
  $('npcName').textContent = customTitle || info.name;
  $('npcRole').textContent = info.role + (authState.living.source === 'fixture' ? ' · [Isolated household contract]' : '');
  let body = info.line;
  if (authState.signedIn) {
    try {
      const r = await fetch('/tavern-conversation', {headers: {Authorization: 'Bearer ' + token}});
      if (r.ok) {
        const data = await r.json();
        const line = data?.greeting || data?.dialogue || data?.lines?.[0]?.text;
        if (line) body = `“${line}”`;
      }
    } catch { /* keep canon household line */ }
    body += ` [Signed in as ${authState.playerName}]`;
  }
  $('npcBody').textContent = body;

  const actBox = $('npcActions');
  if (actBox) {
    actBox.replaceChildren();
    const hh = authState.living.here.household.find(h => h.post === info.post) ?? {displayName: info.name, post: info.post, present: true, trust: 62};
    const acts = describeNpcActionAvailability(hh, {gold: authState.actor?.gold ?? 25, hour: 14});
    for (const a of acts) {
      const b = document.createElement('button');
      b.className = 'sbBtn';
      b.style.minHeight = '30px'; b.style.padding = '4px 9px'; b.style.fontSize = '11px';
      b.textContent = a.allowed ? a.label : `${a.label} (Locked)`;
      b.title = a.reason || a.label;
      b.onclick = () => { toast(a.allowed ? `${a.label} — verified (${authState.living.source})` : a.reason); };
      actBox.append(b);
    }
    if (activeZone !== 'exterior') {
      const ex = document.createElement('button');
      ex.className = 'sbBtn'; ex.style.minHeight = '30px'; ex.style.padding = '4px 9px'; ex.style.fontSize = '11px';
      ex.textContent = 'Exit to Courtyard';
      ex.onclick = () => { dlg.classList.remove('open'); setZoneView('courtyard'); };
      actBox.append(ex);
    }
  }
  dlg.classList.add('open');
}

let setZoneView = () => {};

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
    setBone('torso',        0.04, 0.0,  0.0);
    setBone('arm_upper_L', -0.42, 0.0,  0.16);
    setBone('arm_upper_R', -0.42, 0.0, -0.16);
    setBone('arm_lower_L', -0.78, 0.0,  0.0);
    setBone('arm_lower_R', -0.78, 0.0,  0.0);
  }
}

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
        mat.metalness = 0.02; mat.roughness = 0.92;
        if (mat.envMapIntensity !== undefined) mat.envMapIntensity = 0.25;
      } else {
        mat.metalness = 0.52; mat.roughness = 0.48;
        if (mat.envMapIntensity !== undefined) mat.envMapIntensity = 0.62;
      }
      mat.needsUpdate = true;
      return mat;
    });
    m.material = Array.isArray(m.material) ? tuned : tuned[0];
  });
}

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
  const AT = target.clone().sub(A), dir = AT.clone().normalize();
  const d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(AT.length(), l1 + l2 - 1e-3));
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pv = pole.clone().sub(A);
  const perp = pv.sub(dir.clone().multiplyScalar(pv.dot(dir))).normalize();
  aimBone(hip, knee, A.clone().addScaledVector(dir, a).addScaledVector(perp, h));
  aimBone(knee, foot, A.clone().addScaledVector(dir, d));
}

function drawHeraldicCharge(c, shape, cx, cy, r, fg, bg) {
  c.save();
  c.fillStyle = fg;
  if (shape === 'none') { c.restore(); return; }
  if (shape === 'star') {
    c.beginPath();
    for (let k = 0; k < 16; k++) {
      const rr = k % 2 ? r * 0.44 : r * 1.04, a = k * Math.PI / 8 - Math.PI / 2;
      c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    c.closePath(); c.fill();
  } else if (shape === 'tower') {
    c.fillRect(cx - r * 0.45, cy - r * 0.45, r * 0.90, r * 1.15);
    for (const bx of [-0.45, -0.10, 0.25]) c.fillRect(cx + r * bx, cy - r * 0.78, r * 0.20, r * 0.35);
    c.fillStyle = bg; c.fillRect(cx - r * 0.14, cy + r * 0.20, r * 0.28, r * 0.50);
  } else if (shape === 'lion' || shape === 'boar' || shape === 'stag' || shape === 'eagle') {
    // Stylized medieval rampant / displayed heraldic silhouette (bold readable emblem on cloth)
    c.beginPath();
    if (shape === 'eagle') {
      c.moveTo(cx, cy - r * 0.85); c.lineTo(cx + r * 0.24, cy - r * 0.42);
      c.lineTo(cx + r * 0.98, cy - r * 0.52); c.lineTo(cx + r * 0.72, cy + r * 0.15);
      c.lineTo(cx + r * 0.25, cy + r * 0.08); c.lineTo(cx + r * 0.42, cy + r * 0.84);
      c.lineTo(cx, cy + r * 0.52); c.lineTo(cx - r * 0.42, cy + r * 0.84);
      c.lineTo(cx - r * 0.25, cy + r * 0.08); c.lineTo(cx - r * 0.72, cy + r * 0.15);
      c.lineTo(cx - r * 0.98, cy - r * 0.52); c.lineTo(cx - r * 0.24, cy - r * 0.42);
    } else if (shape === 'stag') {
      c.arc(cx, cy + r * 0.22, r * 0.34, 0, Math.PI * 2); c.fill();
      c.strokeStyle = fg; c.lineWidth = r * 0.16; c.lineCap = 'round';
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(cx + s * r * 0.18, cy - r * 0.02); c.quadraticCurveTo(cx + s * r * 0.78, cy - r * 0.35, cx + s * r * 0.64, cy - r * 0.88); c.stroke();
        c.beginPath(); c.moveTo(cx + s * r * 0.48, cy - r * 0.38); c.lineTo(cx + s * r * 0.22, cy - r * 0.72); c.stroke();
      }
      c.restore(); return;
    } else {
      c.moveTo(cx - r * 0.48, cy + r * 0.75); c.lineTo(cx - r * 0.62, cy - r * 0.15);
      c.lineTo(cx - r * 0.15, cy - r * 0.82); c.lineTo(cx + r * 0.45, cy - r * 0.65);
      c.lineTo(cx + r * 0.72, cy - r * 0.12); c.lineTo(cx + r * 0.28, cy + r * 0.20);
      c.lineTo(cx + r * 0.58, cy + r * 0.78); c.lineTo(cx + r * 0.05, cy + r * 0.48);
    }
    c.closePath(); c.fill();
  } else if (shape === 'key') {
    c.beginPath(); c.arc(cx, cy - r * 0.42, r * 0.34, 0, Math.PI * 2); c.fill();
    c.fillStyle = bg; c.beginPath(); c.arc(cx, cy - r * 0.42, r * 0.16, 0, Math.PI * 2); c.fill();
    c.fillStyle = fg; c.fillRect(cx - r * 0.10, cy - r * 0.12, r * 0.20, r * 0.96);
    c.fillRect(cx + r * 0.08, cy + r * 0.44, r * 0.32, r * 0.14); c.fillRect(cx + r * 0.08, cy + r * 0.68, r * 0.26, r * 0.14);
  } else if (shape === 'rose') {
    for (let k = 0; k < 5; k++) {
      const a = k * (Math.PI * 2 / 5) - Math.PI / 2;
      c.beginPath(); c.arc(cx + Math.cos(a) * r * 0.42, cy + Math.sin(a) * r * 0.42, r * 0.38, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = bg; c.beginPath(); c.arc(cx, cy, r * 0.22, 0, Math.PI * 2); c.fill();
  } else {
    // Canonical House Delmont crescent
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = bg; c.beginPath(); c.arc(cx + r * 0.40, cy - r * 0.10, r * 0.84, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function makeClothTextures(o = {}) {
  const F = o.field ?? '#e3dccb', BND = o.band ?? '#1b1c20', CH = o.charge ?? '#c7a14d', RING = o.ring ?? '#8f7030', TRIM = o.trim ?? '#6d2226';
  const DIV = o.division ?? 'fess', SHAPE = o.shape ?? 'crescent';
  const W = 512, H = 1024;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = F; c.fillRect(0, 0, W, H);
  // Division pattern (fess keeps exact Round 154 Delmont geometry; other houses get crisp medieval ordinaries)
  c.fillStyle = BND;
  if (DIV === 'per-pale') {
    c.fillRect(W * 0.5, 0, W * 0.5, H);
  } else if (DIV === 'per-fess') {
    c.fillRect(0, H * 0.50, W, H * 0.50);
  } else if (DIV === 'quarterly') {
    c.fillRect(W * 0.5, 0, W * 0.5, H * 0.5); c.fillRect(0, H * 0.5, W * 0.5, H * 0.5);
  } else if (DIV === 'pale') {
    c.fillRect(W * 0.36, 0, W * 0.28, H);
  } else if (DIV === 'chevron') {
    c.beginPath(); c.moveTo(0, H * 0.68); c.lineTo(W * 0.5, H * 0.42); c.lineTo(W, H * 0.68);
    c.lineTo(W, H * 0.80); c.lineTo(W * 0.5, H * 0.54); c.lineTo(0, H * 0.80); c.closePath(); c.fill();
  } else if (DIV === 'per-bend') {
    c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, H); c.closePath(); c.fill();
  } else if (DIV === 'saltire') {
    c.strokeStyle = BND; c.lineWidth = 88;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(W, H); c.moveTo(W, 0); c.lineTo(0, H); c.stroke();
  } else if (DIV !== 'plain') {
    c.fillRect(0, H * 0.58, W, H * 0.13);
  }
  for (let y = 0; y < H; y += 2) { c.fillStyle = `rgba(96,80,52,${0.035 + ((y * 37) % 7) * 0.006})`; c.fillRect(0, y, W, 1); }
  for (let x = 0; x < W; x += 2) { c.fillStyle = `rgba(255,250,236,${0.03 + ((x * 29) % 5) * 0.008})`; c.fillRect(x, 0, 1, H); }
  for (let i = 0; i < 36; i++) {
    const gx = (i * 97) % W, gy = (i * 211) % H, r = 30 + (i * 13) % 60;
    const g = c.createRadialGradient(gx, gy, 2, gx, gy, r);
    g.addColorStop(0, 'rgba(110,92,62,0.07)'); g.addColorStop(1, 'rgba(110,92,62,0)');
    c.fillStyle = g; c.fillRect(gx - r, gy - r, r * 2, r * 2);
  }
  if (DIV === 'fess') {
    c.strokeStyle = CH; c.lineWidth = 3; c.setLineDash([9, 5]);
    for (const fy of [H * 0.58 - 8, H * 0.71 + 8]) { c.beginPath(); c.moveTo(0, fy); c.lineTo(W, fy); c.stroke(); }
  }
  const cx = W * 0.5, cy = H * 0.215, r = 72;
  c.setLineDash([]);
  drawHeraldicCharge(c, SHAPE, cx, cy, r, CH, F);
  if (SHAPE !== 'none') {
    c.strokeStyle = RING; c.lineWidth = 2; c.setLineDash([5, 4]); c.beginPath(); c.arc(cx, cy, r + 9, 0, Math.PI * 2); c.stroke();
  }
  c.strokeStyle = CH; c.lineWidth = 3; c.setLineDash([9, 5]);
  for (const bx of [16, W - 16]) { c.beginPath(); c.moveTo(bx, 0); c.lineTo(bx, H * 0.965); c.stroke(); }
  c.setLineDash([]); c.fillStyle = TRIM; c.fillRect(0, H * 0.965, W, H * 0.035);
  c.strokeStyle = CH; c.lineWidth = 2; c.beginPath(); c.moveTo(0, H * 0.962); c.lineTo(W, H * 0.962); c.stroke();
  const map = new T3.CanvasTexture(cv); map.colorSpace = T3.SRGBColorSpace; map.anisotropy = 4;
  const bv = document.createElement('canvas'); bv.width = 256; bv.height = 512;
  const b = bv.getContext('2d'); b.fillStyle = '#808080'; b.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 2) for (let x = ((y / 2) % 2) * 2; x < 256; x += 4) { b.fillStyle = '#9a9a9a'; b.fillRect(x, y, 2, 2); }
  // ROUND 152: raised embroidery: the fess, charge and border stitching are lifted in the bump map so the heraldry reads as thread, not paint
  b.fillStyle = '#b4b4b4'; b.fillRect(0, 512 * 0.58, 256, 512 * 0.13);
  drawHeraldicCharge(b, SHAPE, W * 0.25, H * 0.215 * 0.5, 36, '#d0d0d0', '#808080');
  b.strokeStyle = '#c4c4c4'; b.lineWidth = 1.5; b.setLineDash([5, 3]);
  for (const bx of [8, 248]) { b.beginPath(); b.moveTo(bx, 0); b.lineTo(bx, 494); b.stroke(); }
  b.setLineDash([]);
  const bump = new T3.CanvasTexture(bv); bump.wrapS = bump.wrapT = T3.RepeatWrapping;
  return {map, bump};
}

function buildDrapedTabard(root, bones, clothOpts = {}) {
  let body = null; root.traverse(o => { if (o.isSkinnedMesh && o.name === 'knight_body') body = o; });
  if (!body) return null;
  root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isSkinnedMesh && o.name === 'tabard') o.visible = false; });
  const bodyInv = body.matrixWorld.clone().invert();
  const P = n => bones[n].bone.getWorldPosition(new T3.Vector3()).applyMatrix4(bodyInv);
  const yTop = P('shoulder_L').y + 0.055, yBelt = P('torso').y + 0.035, yHip = P('pelvis').y - 0.01, yHem = P('leg_lower_L').y + 0.085;

  const bPos = body.geometry.attributes.position, NBINS = 32;
  const zFrontBins = new Float32Array(NBINS).fill(0.12), zBackBins = new Float32Array(NBINS).fill(-0.12);
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i), vy = bPos.getY(i), vz = bPos.getZ(i);
    if (vy < yHem - 0.05 || vy > yTop + 0.04 || Math.abs(vx) > 0.175) continue;
    const bi = Math.max(0, Math.min(NBINS - 1, Math.floor(((vy - yHem) / Math.max(0.01, yTop - yHem)) * NBINS)));
    if (vz > zFrontBins[bi]) zFrontBins[bi] = vz;
    if (vz < zBackBins[bi]) zBackBins[bi] = vz;
  }
  const smoothArr = arr => { for (let p = 0; p < 3; p++) { const cp = Float32Array.from(arr); for (let i = 1; i < NBINS - 1; i++) arr[i] = cp[i - 1] * 0.25 + cp[i] * 0.5 + cp[i + 1] * 0.25; } };
  smoothArr(zFrontBins); smoothArr(zBackBins);
  const sampleProfile = y => {
    const f = Math.max(0, Math.min(NBINS - 1.001, ((y - yHem) / Math.max(0.01, yTop - yHem)) * (NBINS - 1)));
    const i0 = Math.floor(f), t = f - i0;
    return {zf: zFrontBins[i0] * (1 - t) + zFrontBins[i0 + 1] * t, zb: zBackBins[i0] * (1 - t) + zBackBins[i0 + 1] * t};
  };

  const boneIdx = n => body.skeleton.bones.findIndex(b => b.name === n);
  const iTorso = boneIdx('torso'), iPelvis = boneIdx('pelvis');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), smooth = t => t * t * (3 - 2 * t);
  const pos = [], uv = [], sIdx = [], sW = [], idx = [], swayMeta = [];
  const NV = 30, NU = 14;

  const panels = [];
  const addPanel = (ph, side) => {
    const iUp = boneIdx(side > 0 ? 'leg_upper_L' : 'leg_upper_R'), base = pos.length / 3;
    panels.push({base, ph, side});
    for (let r = 0; r <= NV; r++) {
      const t = r / NV, y = yTop - t * (yTop - yHem), prof = sampleProfile(y), aboveBelt = y >= yBelt;
      const tt = clamp((yBelt - y) / Math.max(0.01, yBelt - yHem), 0, 1);
      const ut = clamp((yTop - y) / Math.max(0.01, yTop - yBelt), 0, 1);
      const armholeScoop = Math.sin(clamp(ut * 1.15, 0, 1) * Math.PI) * 0.026;
      const Wy = aboveBelt ? (0.172 - armholeScoop + 0.012 * ut) : (0.184 + 0.072 * Math.pow(tt, 0.85));
      const slitT = clamp((yHip - y) / Math.max(0.01, yHip - yHem), 0, 1);
      const gap = slitT <= 0 ? 0 : 0.048 * Math.pow(slitT, 1.15);
      for (let c = 0; c <= NU; c++) {
        const s = c / NU, xabs = gap + s * (Wy - gap);
        const waistPinch = 1 - 0.055 * Math.exp(-(((y - yBelt) / 0.045) ** 2));
        const x = side * xabs * waistPinch;
        const edgeWrap = Math.pow(clamp(xabs / Math.max(0.12, Wy), 0, 1), 2.1) * (aboveBelt ? 0.052 : 0.038);
        const pleatAmp = aboveBelt ? (0.004 + 0.006 * ut) : (0.012 + 0.036 * tt);
        const drape = aboveBelt ? 0 : 0.016 * Math.pow(tt, 1.3) * Math.sin(xabs * 24 + ph * 1.3 + y * 3.0);
        const pleat = pleatAmp * (0.55 * Math.sin(xabs * 62 * side + ph * 0.8) + 0.45 * Math.cos(xabs * 29 - y * 5.0)) + drape;
        const baseArmorZ = ph > 0 ? prof.zf : prof.zb;
        const skirtOut = aboveBelt ? 0.013 : (0.015 + 0.028 * Math.pow(tt, 1.05));
        const z = baseArmorZ + ph * (skirtOut + pleat - edgeWrap);
        let yy = y;
        if (t < 0.14 && xabs < 0.088) yy -= 0.052 * (1 - (xabs / 0.088) ** 2) * (1 - t / 0.14);
        pos.push(x, yy, z);
        uv.push(0.5 + 0.48 * (side * xabs) / Math.max(0.14, Wy), 1 - t);
        swayMeta.push(tt, ph, side * xabs);
        let wT = 0, wP = 0, wU = 0;
        if (aboveBelt) { const k = smooth(clamp((ut - 0.65) / 0.35, 0, 1)); wP = 0.38 * k; wT = 1 - wP; }
        else if (ph > 0) { const lg = smooth(clamp(tt / 0.28, 0, 1)); wU = 0.88 * lg; wP = (1 - wU) * 0.78; wT = 1 - wU - wP; }
        else { const lg = smooth(clamp(tt / 0.45, 0, 1)); wU = 0.42 * lg; wP = 0.58 + 0.16 * (1 - lg); wT = Math.max(0, 1 - wU - wP); }
        sIdx.push(iTorso, iPelvis, iUp, 0); sW.push(wT, wP, wU, 0);
      }
    }
    for (let r = 0; r < NV; r++) for (let c = 0; c < NU; c++) {
      const a = base + r * (NU + 1) + c, b = a + 1, d = a + (NU + 1), e = d + 1;
      if ((ph > 0) === (side > 0)) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
    }
  };
  for (const ph of [1, -1]) for (const side of [1, -1]) addPanel(ph, side);

  const profTop = sampleProfile(yTop);
  for (const side of [1, -1]) {
    const base = pos.length / 3, NS = 8, NW = 5;
    for (let r = 0; r <= NS; r++) {
      const u = r / NS, z = profTop.zf * (1 - u) + profTop.zb * u, archY = yTop + Math.sin(u * Math.PI) * 0.024;
      for (let c = 0; c <= NW; c++) {
        const xabs = 0.086 + (c / NW) * 0.082;
        pos.push(side * xabs, archY, z); uv.push(0.5 + 0.45 * side * (xabs / 0.172), 0.98 - u * 0.04);
        swayMeta.push(0, 1, side * xabs); sIdx.push(iTorso, iPelvis, 0, 0); sW.push(1, 0, 0, 0);
      }
    }
    for (let r = 0; r < NS; r++) for (let c = 0; c < NW; c++) {
      const a = base + r * (NW + 1) + c, b = a + 1, d = a + (NW + 1), e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }

  const geo = new T3.BufferGeometry(), basePos = Float32Array.from(pos);
  geo.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new T3.Uint16BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new T3.Float32BufferAttribute(sW, 4));
  geo.setIndex(idx); geo.computeVertexNormals();
  const tex = makeClothTextures(clothOpts);
  const mat = new T3.MeshPhysicalMaterial({
    map: tex.map, bumpMap: tex.bump, bumpScale: 1.7, roughness: 0.95, metalness: 0.0,
    sheen: 0.45, sheenRoughness: 0.88, sheenColor: new T3.Color(clothOpts.field ?? 0xd8cdb2), side: T3.DoubleSide,
  });
  const cloth = new T3.SkinnedMesh(geo, mat);
  cloth.name = 'tabard_draped'; cloth.castShadow = true; cloth.receiveShadow = true; cloth.frustumCulled = false;
  cloth.userData.sway = {basePos, swayMeta};
  cloth.position.copy(body.position); cloth.quaternion.copy(body.quaternion); cloth.scale.copy(body.scale);
  body.parent.add(cloth); cloth.updateMatrixWorld(true); cloth.bind(body.skeleton, body.bindMatrix);

  // ROUND 152: real garment thickness. (1) an inner lining shell 6.5 mm under the outer wool (reversed winding, darker linen),
  // (2) a rolled sable binding along the hems, the split-hem edges and the outer side seams. Both are skinned with the same weights
  // and sway with the cloth (updateClothSway applies each source vertex's displacement to them).
  const nrm = geo.attributes.normal, liningPos = new Float32Array(pos.length);
  for (let i = 0; i < pos.length / 3; i++) for (let k = 0; k < 3; k++) liningPos[i * 3 + k] = pos[i * 3 + k] - nrm.array[i * 3 + k] * 0.0065;
  const lgeo = new T3.BufferGeometry();
  lgeo.setAttribute('position', new T3.Float32BufferAttribute(Float32Array.from(liningPos), 3));
  lgeo.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2));
  lgeo.setAttribute('skinIndex', new T3.Uint16BufferAttribute(sIdx, 4)); lgeo.setAttribute('skinWeight', new T3.Float32BufferAttribute(sW, 4));
  const rev = []; for (let i = 0; i < idx.length; i += 3) rev.push(idx[i], idx[i + 2], idx[i + 1]);
  lgeo.setIndex(rev); lgeo.computeVertexNormals();
  const lining = new T3.SkinnedMesh(lgeo, new T3.MeshStandardMaterial({color: 0x8d836c, roughness: 0.97, metalness: 0, side: T3.DoubleSide}));
  lining.name = 'tabard_lining'; lining.receiveShadow = true; lining.frustumCulled = false;
  lining.position.copy(body.position); lining.quaternion.copy(body.quaternion); lining.scale.copy(body.scale);
  body.parent.add(lining); lining.updateMatrixWorld(true); lining.bind(body.skeleton, body.bindMatrix);

  const tPos = [], tIdx = [], tSi = [], tSw = [], tSrc = [], RING = 6, TR = 0.0075;
  const tubeAlong = (line, ph) => {
    const base = tPos.length / 3;
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], c = line[i];
      const tan = new T3.Vector3(pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]).normalize();
      const sv = new T3.Vector3().crossVectors(tan, new T3.Vector3(0, 0, ph || 1)).normalize(), nv = new T3.Vector3().crossVectors(sv, tan).normalize();
      for (let k = 0; k < RING; k++) {
        const th = (k / RING) * Math.PI * 2, cx = Math.cos(th) * TR, cy = Math.sin(th) * TR;
        tPos.push(pos[c * 3] + sv.x * cx + nv.x * cy, pos[c * 3 + 1] + sv.y * cx + nv.y * cy, pos[c * 3 + 2] + sv.z * cx + nv.z * cy);
        tSi.push(sIdx[c * 4], sIdx[c * 4 + 1], sIdx[c * 4 + 2], sIdx[c * 4 + 3]); tSw.push(sW[c * 4], sW[c * 4 + 1], sW[c * 4 + 2], sW[c * 4 + 3]); tSrc.push(c);
      }
    }
    for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < RING; k++) {
      const a = base + i * RING + k, b = base + i * RING + (k + 1) % RING, d = a + RING, e = b + RING;
      tIdx.push(a, d, b, b, d, e);
    }
  };
  const rHip = Math.max(0, Math.floor(((yTop - yHip) / (yTop - yHem)) * NV));
  for (const pn of panels) {
    const at = (r, c) => pn.base + r * (NU + 1) + c, hem = [], slit = [], side = [];
    for (let c = 0; c <= NU; c++) hem.push(at(NV, c));
    for (let r = rHip; r <= NV; r++) { slit.push(at(r, 0)); }
    for (let r = 0; r <= NV; r++) side.push(at(r, NU));
    tubeAlong(hem, pn.ph); tubeAlong(slit, pn.ph); tubeAlong(side, pn.ph);
  }
  const tgeo = new T3.BufferGeometry();
  tgeo.setAttribute('position', new T3.Float32BufferAttribute(tPos, 3));
  tgeo.setAttribute('skinIndex', new T3.Uint16BufferAttribute(tSi, 4)); tgeo.setAttribute('skinWeight', new T3.Float32BufferAttribute(tSw, 4));
  tgeo.setIndex(tIdx); tgeo.computeVertexNormals();
  const binding = new T3.SkinnedMesh(tgeo, new T3.MeshStandardMaterial({color: new T3.Color(clothOpts.band ?? 0x1d1c20), roughness: 0.86, metalness: 0.02}));
  binding.name = 'tabard_binding'; binding.castShadow = true; binding.frustumCulled = false;
  binding.position.copy(body.position); binding.quaternion.copy(body.quaternion); binding.scale.copy(body.scale);
  body.parent.add(binding); binding.updateMatrixWorld(true); binding.bind(body.skeleton, body.bindMatrix);
  cloth.userData.extras = [
    {mesh: lining, basePos: Float32Array.from(liningPos), src: null},
    {mesh: binding, basePos: Float32Array.from(tPos), src: Uint32Array.from(tSrc)},
  ];

  // Leather belt cleared completely outside center cloth pleats (+0.048m)
  const profBelt = sampleProfile(yBelt);
  const rzFront = profBelt.zf + 0.048, rzBack = Math.abs(profBelt.zb) + 0.040, rxBelt = 0.210;
  const N = 40, bp = [], bidx = [], bsi = [], bsw = [];
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI * 2, sinT = Math.sin(th), rz = sinT >= 0 ? rzFront : rzBack;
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
  if (bones?.torso?.bone) {
    const bk = new T3.Mesh(new T3.BoxGeometry(0.050, 0.054, 0.018), new T3.MeshStandardMaterial({color: 0xc29b48, metalness: 0.78, roughness: 0.36}));
    mountOnBone(root, bones.torso.bone, bk, new T3.Vector3(0, yBelt, rzFront + 0.006), new T3.Quaternion(), 1);
  }
  const recolor = (nextOpts = {}) => {
    const nt = makeClothTextures(nextOpts);
    mat.map?.dispose?.(); mat.bumpMap?.dispose?.();
    mat.map = nt.map; mat.bumpMap = nt.bump;
    if (nextOpts.field) mat.sheenColor.set(nextOpts.field);
    mat.needsUpdate = true;
    if (nextOpts.band) binding.material.color.set(nextOpts.band);
  };
  return {cloth, belt, lining, binding, yTop, yBelt, yHem, recolor};
}

function updateClothSway(cloth, t, motionAmp = 0.004) {
  if (!cloth?.userData?.sway) return;
  const {basePos, swayMeta} = cloth.userData.sway;
  const attr = cloth.geometry.attributes.position, arr = attr.array;
  const n = swayMeta.length / 3, dzA = (cloth.userData.dz ??= new Float32Array(n)), dxA = (cloth.userData.dx ??= new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const tt = swayMeta[i * 3]; let dz = 0, dx = 0;
    if (tt > 0.02) {
      const ph = swayMeta[i * 3 + 1], x = swayMeta[i * 3 + 2], w = tt * tt * motionAmp;
      dz = Math.sin(t * 3.4 + x * 14.0 + ph) * w; dx = Math.cos(t * 2.6 + tt * 4.0) * (w * 0.45);
    }
    dzA[i] = dz; dxA[i] = dx;
    arr[i * 3 + 2] = basePos[i * 3 + 2] + dz; arr[i * 3] = basePos[i * 3] + dx;
  }
  attr.needsUpdate = true;
  for (const ex of cloth.userData.extras ?? []) {
    const ea = ex.mesh.geometry.attributes.position, earr = ea.array, cnt = earr.length / 3;
    for (let j = 0; j < cnt; j++) {
      const si = ex.src ? ex.src[j] : j;
      earr[j * 3] = ex.basePos[j * 3] + dxA[si]; earr[j * 3 + 2] = ex.basePos[j * 3 + 2] + dzA[si];
    }
    ea.needsUpdate = true;
  }
}

function mountOnBone(root, bone, obj, posRoot, quatRoot, scale = 1) {
  root.updateMatrixWorld(true);
  const boneInRoot = root.matrixWorld.clone().invert().multiply(bone.matrixWorld.clone());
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
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, sliceModelsResp] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch(MODEL_LIST_URL, token ? {headers: {Authorization: 'Bearer ' + token}} : {}).then(r => r.ok ? r.json() : {models: []}).catch(() => ({models: []})),
  ]);
  T3 = THREE;
  const modelById = new Map((sliceModelsResp.models ?? []).map(m => [m.id, m]));

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MOODS[0].exp;

  renderer.localClippingEnabled = true;
  const RIVER_CLIP = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -119.5), new THREE.Plane(new THREE.Vector3(-1, 0, 0), -119.5), new THREE.Plane(new THREE.Vector3(0, 0, -1), 26.05), new THREE.Plane(new THREE.Vector3(0, 0, 1), -45.95)];
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(MOODS[0].fog);
  scene.fog = new THREE.FogExp2(MOODS[0].fog, MOODS[0].fogDensity);
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.08, 340);

  const skyUniforms = {uZenith: {value: new THREE.Color(MOODS[0].zenith)}, uHorizon: {value: new THREE.Color(MOODS[0].horizon)}};
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(270, 28, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.0); }',
      fragmentShader: 'uniform vec3 uZenith, uHorizon; varying vec3 vW; void main(){ float h = clamp(normalize(vW).y * 1.4, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uZenith, pow(h, 0.62)), 1.0); }',
    }),
  ));

  const hemi = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGround, MOODS[0].hemiInt); scene.add(hemi);
  const sun = new THREE.DirectionalLight(MOODS[0].sun, MOODS[0].sunInt);
  sun.position.set(...MOODS[0].sunPos); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 160;
  sun.shadow.camera.left = -55; sun.shadow.camera.right = 55; sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
  sun.shadow.bias = -0.0004; scene.add(sun);
  const rim = new THREE.DirectionalLight(MOODS[0].rim, MOODS[0].rimInt); rim.position.set(22, 18, -28); scene.add(rim);

  const extGroup = new THREE.Group(); scene.add(extGroup);
  const hallGroup = new THREE.Group(); hallGroup.visible = false; scene.add(hallGroup);
  const armoryGroup = new THREE.Group(); armoryGroup.visible = false; scene.add(armoryGroup);
  const stablesGroup = new THREE.Group(); stablesGroup.visible = false; scene.add(stablesGroup);

  const loader = new GLTFLoader(), texLoader = new THREE.TextureLoader();
  if (token) { loader.setRequestHeader({Authorization: 'Bearer ' + token}); texLoader.setRequestHeader({Authorization: 'Bearer ' + token}); }
  const loadUrl = async url => { try { return await loader.loadAsync(url); } catch (e) { console.warn('Asset skipped:', url, e?.message); return null; } };
  const loadSliceModel = id => { const rec = modelById.get(id); return rec ? loadUrl(rec.url) : Promise.resolve(null); };
  const loadTex = async (file, rx = 1, ry = 1, srgb = false) => {
    try {
      let t;
      if (PREVIEW) {   // <img> loads cannot carry the Bearer header the gated route needs: fetch the bytes with it and hand three an ImageBitmap
        const r = await fetch(PROP_BASE + file, token ? {headers: {Authorization: 'Bearer ' + token}} : {});
        if (!r.ok) throw Error('texture HTTP ' + r.status);
        const bmp = await createImageBitmap(await r.blob(), {imageOrientation: 'flipY'});
        t = new THREE.Texture(bmp); t.flipY = false; t.needsUpdate = true;
      } else t = await texLoader.loadAsync(PROP_BASE + file);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    } catch { return null; }
  };

  $('zoneLabel').textContent = 'Loading Castle Delmont fortress, unhelmeted household, interiors & LOD forest…';
  const [
    knightGltf, horseGltf, pilot10Gltf, fallbackGateGltf, bridgeGltf, hallGltf,
    shieldGltf, ironLanternGltf,
    chairGltf, table1Gltf, benchGltf, chandelierGltf, barrelGltf, wineBarrelGltf,
    gobletGltf, candleGltf, jugGltf, bowlGltf, fernGltf, castleDoorGltf,
    g6MaleA, g6MaleB, g6FemaleA, g6FemaleB, g6GuardM, g6SoldierM,
    firNear, firFar, shrubNear, shrubFar, mossRock, boulderFar, deadTrunk, roots,
    cobbleDiff, cobbleNor, dirtDiff, dirtNor, dirtArm, slateDiff, slateNor, slateArm,
  ] = await Promise.all([
    loadUrl(BENCH_BASE + 'delmont_knight_realistic.glb'),
    loadUrl(BENCH_BASE + 'delmont_horse_realistic.glb'),
    loadUrl(PILOT10_URL),
    loadUrl(BENCH_BASE + 'delmont_gatehouse.glb'),
    loadUrl(BENCH_BASE + 'delmont_royal_bridge.glb'),
    loadUrl(BENCH_BASE + 'delmont_gothic_hall.glb'),
    loadUrl(PROP_BASE + 'kite_shield_lod1400.glb'),
    loadUrl(BENCH_BASE + 'lantern_iron_lod.glb'),
    loadUrl(PROP_BASE + 'ph_WoodenChair_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_WoodenTable_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_painted_wooden_bench_1k.glb'),
    loadUrl(PROP_BASE + 'ph_lantern_chandelier_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_wine_barrel_01_1k.glb'),
    loadUrl(PROP_BASE + 'ph_wine_barrel_01_1k.glb'),
    loadUrl(BENCH_BASE + 'ph_goblets_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_candleholder_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_metal_jug_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_wooden_bowl_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_fern_lod.glb'),
    loadUrl(BENCH_BASE + 'ph_castle_door_lod.glb'),
    loadSliceModel('slice:g6-walk:g6_male_villager_a'),
    loadSliceModel('slice:g6-walk:g6_male_villager_b'),
    loadSliceModel('slice:g6-walk:g6_female_villager_a'),
    loadSliceModel('slice:g6-walk:g6_female_villager_b'),
    loadSliceModel('slice:g6-walk:g6_male_guard_heavy'),
    loadSliceModel('slice:g6-walk:g6_male_soldier_medium'),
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
    loadTex('dirt_floor_diff_1k.jpg', 24, 24, true),
    loadTex('dirt_floor_nor_gl_1k.jpg', 24, 24),
    loadTex('dirt_floor_arm_1k.jpg', 24, 24),
    loadTex('castle_wall_slates_diff_1k.jpg', 3, 2, true),
    loadTex('castle_wall_slates_nor_gl_1k.jpg', 3, 2),
    loadTex('castle_wall_slates_arm_1k.jpg', 3, 2),
  ]);

  // ROUND 154: CC0 Quaternius Fantasy Props MegaKit pieces (converted by tools/blender/build_round154_smithy_props.py, 1k JPEG textures)
  const SM = {};
  await Promise.all(['anvil', 'weaponstand', 'sword_bronze', 'axe_bronze', 'shield_wooden', 'workbench', 'bucket_metal', 'barrel', 'torch_metal', 'pickaxe_bronze', 'chest_wood', 'crate_wooden']
    .map(async n => { SM[n] = await loadUrl(PROP_BASE + 'mk_' + n + '.glb'); }));

  // --- MATERIALS ---
  const meadowMat = new THREE.MeshStandardMaterial({
    color: dirtDiff ? 0x5c6a4e : 0x2d3a2c, map: dirtDiff, normalMap: dirtNor, normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: dirtArm, roughness: 0.96, metalness: 0.0,
  });
  const highwayMat = new THREE.MeshStandardMaterial({
    color: cobbleDiff ? 0xbab4aa : 0x62666c, map: cobbleDiff, normalMap: cobbleNor, normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.93, metalness: 0.0,
  });
  const weatheredStoneMat = new THREE.MeshStandardMaterial({
    color: slateDiff ? 0x8a9098 : 0x454a52, map: slateDiff, normalMap: slateNor, normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.90, metalness: 0.02,
  });
  const hallStoneMat = weatheredStoneMat.clone();
  if (slateDiff) { hallStoneMat.map = slateDiff.clone(); hallStoneMat.map.repeat.set(6, 3); hallStoneMat.map.needsUpdate = true; }
  if (slateNor) { hallStoneMat.normalMap = slateNor.clone(); hallStoneMat.normalMap.repeat.set(6, 3); hallStoneMat.normalMap.needsUpdate = true; hallStoneMat.normalScale.set(0.65, 0.65); }

  const makeBannerTex = (bg = '#e6e0d2', band = '#1b1d21', trim = '#82282a') => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = band; ctx.fillRect(0, 96, 128, 56);
    ctx.fillStyle = trim; ctx.fillRect(0, 0, 128, 14); ctx.fillRect(0, 242, 128, 14);
    ctx.fillStyle = '#caa24e'; ctx.beginPath(); ctx.arc(64, 52, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(72, 46, 19, 0, Math.PI * 2); ctx.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const bannerClothMat = new THREE.MeshStandardMaterial({map: makeBannerTex(), roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide});
  const oxbloodTapestryMat = new THREE.MeshStandardMaterial({map: makeBannerTex('#6b1f24', '#1d222b', '#caa24e'), roughness: 0.94, metalness: 0.0, side: THREE.DoubleSide});
  const brazierMat = new THREE.MeshStandardMaterial({color: 0x22262c, metalness: 0.72, roughness: 0.48});
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff9a3e});

  // --- TERRAIN & ROADS ---
  const makeBank = (centerZ, depthZ) => {
    const geo = new THREE.PlaneGeometry(240, depthZ, 48, 24);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i) + centerZ));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, meadowMat); m.position.set(0, 0, centerZ); m.receiveShadow = true; extGroup.add(m);
  };
  makeBank(-16.9, 86);   // z -59.9 .. 26.1
  makeBank(89.0, 86);    // z 46.0 .. 132
  // ROUND 154: high-resolution river strip (z 26..46): sculpted channel + banks, bed and bank share one mesh; wet mud / gravel tinted per vertex
  const RIVER_WL = -0.32;
  const riverStrip = (() => {
    const W = 240, D = 20, sx = 240, sz = 80, geo = new THREE.PlaneGeometry(W, D, sx, sz);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), grass = new THREE.Color(0xffffff), mud = new THREE.Color(0x6a5a44), gravel = new THREE.Color(0x77736a), bed = new THREE.Color(0x4d5047);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i) + 36, h = terrainHeight(x, z); pos.setY(i, h);
      const wet = Math.min(1, Math.max(0, (RIVER_WL + 0.55 - h) / 0.75)), shore = Math.min(1, Math.max(0, 1 - Math.abs(h - RIVER_WL) / 0.5));
      const noise = 0.5 + 0.5 * Math.sin(x * 1.7 + z * 2.3) * Math.sin(x * 0.6 - z * 1.1);
      c.copy(grass).lerp(mud, shore * 0.85).lerp(wet > 0.6 ? bed : gravel, wet * (0.55 + 0.35 * noise));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const mat = meadowMat.clone(); mat.vertexColors = true; mat.color.setHex(0x8a9a72);
    const m = new THREE.Mesh(geo, mat); m.position.set(0, 0, 36); m.receiveShadow = true; extGroup.add(m); return m;
  })();

  for (const [z, len] of [[15.5, 29], [64.5, 44]]) {
    const hwy = new THREE.Mesh(new THREE.PlaneGeometry(7.2, len), highwayMat);
    hwy.rotation.x = -Math.PI / 2; hwy.position.set(0, 0.075, z); hwy.receiveShadow = true; extGroup.add(hwy);
  }
  const cd = new THREE.Object3D();
  const curbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.18, 1.0), weatheredStoneMat, 4);
  let ci = 0;
  for (const sx of [-1, 1]) for (const [z, len] of [[15.5, 29], [64.5, 44]]) {
    cd.position.set(sx * 3.8, 0.09, z); cd.scale.set(1, 1, len); cd.updateMatrix(); curbInst.setMatrixAt(ci++, cd.matrix);
  }
  curbInst.instanceMatrix.needsUpdate = true; curbInst.receiveShadow = true; extGroup.add(curbInst);

  // Curved village dirt track ribbon
  (() => {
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
  })();

  // Animated GLSL river: depth-coloured (shallows tint toward the banks, deep water steel-blue), flowing along +x, ripple normals, Fresnel sky
  // reflection, shoreline foam, and stretched lantern reflections from the bridge lamps (uLamp). Edges follow the sculpted terrain via aDepth.
  const waterUniforms = {uTime: {value: 0}, uDeep: {value: new THREE.Color(0x0f2236)}, uSky: {value: new THREE.Color(MOODS[0].horizon)}, uNight: {value: 1}, uSunDir: {value: new THREE.Vector3(-0.5, 0.7, -0.5).normalize()}, uSunCol: {value: new THREE.Color(0x99bde6)},
    uLamp: {value: [new THREE.Vector3(-3.75, 1.4, 29), new THREE.Vector3(3.75, 1.4, 29), new THREE.Vector3(-3.75, 1.4, 43), new THREE.Vector3(3.75, 1.4, 43)]}, uLampI: {value: 1}};
  const river = (() => {
    const geo = new THREE.PlaneGeometry(220, 20, 220, 40); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, dep = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i) + 36; dep[i] = RIVER_WL - terrainHeight(x, z); pos.setY(i, 0); }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: waterUniforms, transparent: true, depthWrite: false,
      vertexShader: 'uniform float uTime; attribute float aDepth; varying float vDepth; varying vec3 vW; void main(){ vDepth=aDepth; vec3 p=position; p.y += (sin(p.x*0.35+uTime*1.6)*0.025 + cos(p.z*0.6+uTime*1.1)*0.015) * smoothstep(0.1,0.6,aDepth); vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform float uTime, uNight, uLampI; uniform vec3 uDeep, uSky, uSunDir, uSunCol; uniform vec3 uLamp[4]; varying float vDepth; varying vec3 vW;' +
        'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}' +
        'float rip(vec2 p){ return n(p*1.7+vec2(uTime*1.1,0.))*0.55 + n(p*4.1-vec2(uTime*1.9,uTime*0.4))*0.3 + n(p*9.0+vec2(uTime*2.6,-uTime*0.7))*0.15; }' +
        'void main(){ float d=clamp(vDepth,0.,1.6); float a=smoothstep(0.0,0.10,vDepth); if(a<=0.001) discard;' +
        ' vec2 q=vW.xz; float e=0.05; float r0=rip(q), rx=rip(q+vec2(e,0.))-r0, rz=rip(q+vec2(0.,e))-r0; vec3 N=normalize(vec3(-rx*11.,1.,-rz*11.));' +
        ' vec3 V=normalize(cameraPosition-vW); float fr=pow(1.-max(dot(N,V),0.),3.); ' +
        ' vec3 shallow=mix(vec3(.17,.17,.10),vec3(.05,.17,.20),smoothstep(0.,.45,d)); vec3 col=mix(shallow,uDeep*.8,smoothstep(.25,1.25,d));' +
        ' col=mix(col,uSky*.9,fr*.55+.06*r0); { vec3 Rs=reflect(-V,N); col+=uSunCol*pow(max(dot(Rs,uSunDir),0.),140.)*1.1 + uSunCol*pow(max(dot(Rs,uSunDir),0.),14.)*.07; }' +
        ' float foam=(1.-smoothstep(0.,.22,vDepth))*(0.45+0.55*n(q*7.+vec2(uTime*.8,0.))); col+=vec3(.55,.6,.62)*foam*.55;' +
        ' float pf=0.; for(int i=0;i<4;i++){ vec2 c=vec2((i<2?-4.25:4.25),(mod(float(i),2.)<1.?31.2:40.8)); vec2 dd=(vW.xz-c)*vec2(1.,1.5); pf+=smoothstep(1.2,0.,length(dd))*.7 + smoothstep(3.,0.,dd.x)*step(0.,dd.x)*smoothstep(.9,0.,abs(dd.y))*(.4+.4*n(vW.xz*5.-vec2(uTime*2.,0.))); }' +
        ' col+=vec3(.7,.74,.76)*clamp(pf,0.,1.)*.5;' +
        ' vec3 R=reflect(-V,N); float sp=0.; for(int i=0;i<4;i++){ vec3 L=normalize(uLamp[i]-vW); float s1=max(dot(R,L),0.); sp+=pow(s1,70.)*.9+pow(s1,10.)*.12; }' +
        ' col+=vec3(1.,.62,.28)*sp*uLampI*uNight;' +
        ' gl_FragColor=vec4(col,a*mix(.82,.95,smoothstep(.2,1.,d))); }',
    });
    const m = new THREE.Mesh(geo, mat); m.position.set(0, RIVER_WL, 36); m.renderOrder = 2; extGroup.add(m); return m;
  })();
  // reeds and bank rocks: instanced along the actual shoreline (where terrain crosses the water level)
  (() => {
    const reedGeo = new THREE.ConeGeometry(0.022, 1.0, 3); reedGeo.translate(0, 0.5, 0);
    const reedMat = new THREE.MeshStandardMaterial({color: 0x6d7a45, roughness: 0.9, side: THREE.DoubleSide});
    const N = 1100, reeds = new THREE.InstancedMesh(reedGeo, reedMat, N), d = new THREE.Object3D(), col = new THREE.Color();
    let n = 0; const rockPts = [];
    for (let i = 0; i < 4000 && n < N; i++) {
      const x = -105 + ((i * 0.6180339) % 1) * 210, zr = 24.5 + ((i * 0.7548776 + 0.21) % 1) * 23;
      const hgt = terrainHeight(x, zr); if (Math.abs(x) < 4.2 && zr > 28 && zr < 44) continue;
      if (hgt > RIVER_WL - 0.12 && hgt < RIVER_WL + 0.38) {
        const base = hgt;
        for (let k = 0; k < 3 && n < N; k++, n++) {
          d.position.set(x + (k - 1) * 0.07, base - 0.05, zr + ((k * 37) % 5) * 0.03); d.rotation.set((((i + k) % 7) - 3) * 0.04, (i * 1.3 + k) % 6.28, (((i * 3 + k) % 7) - 3) * 0.05);
          d.scale.set(1, 0.45 + ((i * 29 + k * 11) % 10) * 0.05, 1); d.updateMatrix(); reeds.setMatrixAt(n, d.matrix);
          col.setHSL(0.20 + ((i + k) % 5) * 0.012, 0.35, 0.28 + ((i * 7 + k) % 6) * 0.02); reeds.setColorAt(n, col);
        }
        if (i % 9 === 0) rockPts.push({x, y: base - 0.03, z: zr});
      }
    }
    reeds.count = n; reeds.instanceMatrix.needsUpdate = true; if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true; extGroup.add(reeds);
    globalThis.__riverRockPts = rockPts;
  })();

  const mistCv = document.createElement('canvas'); mistCv.width = 256; mistCv.height = 128;
  const mctx = mistCv.getContext('2d'), mg = mctx.createRadialGradient(128, 64, 10, 128, 64, 124);
  mg.addColorStop(0, 'rgba(155,184,218,0.18)'); mg.addColorStop(1, 'rgba(155,184,218,0)');
  mctx.fillStyle = mg; mctx.fillRect(0, 0, 256, 128);
  const mistMat = new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(mistCv), transparent: true, depthWrite: false, opacity: 0.45});
  const mistPlanes = [];
  for (const [mx, my, mz, mw, mh] of [[-14, 0.9, 36, 26, 6], [14, 0.9, 36, 26, 6], [-20, 1.5, 14, 26, 7], [22, 1.5, 12, 26, 7]]) {
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), mistMat);
    mp.position.set(mx, my, mz); mp.rotation.x = -Math.PI * 0.42; extGroup.add(mp); mistPlanes.push({mp, baseX: mx});
  }

  // --- GENERIC GLTF INSTANCER (Phase 8 draw-call batching for vegetation, lanterns, chairs, tables, settings!) ---
  const instanceGltfTo = (parent, gltf, placements, {targetHeight = null, scaleMul = 1, castShadow = false, useTerrain = false} = {}) => {
    if (!gltf || !placements.length) return;
    if (useTerrain) { placements = placements.filter(p => terrainHeight(p.x, p.z) > -0.25); if (!placements.length) return; }   // ROUND 154: nothing planted in the river bed
    const src = gltf.scene; src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    const sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const baseScale = (targetHeight ? targetHeight / Math.max(0.05, sz.y) : 1.0) * scaleMul;
    const dummy = new THREE.Object3D();
    src.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); geo.translate(-ctr.x, -box.min.y, -ctr.z);
      const inst = new THREE.InstancedMesh(geo, o.material, placements.length);
      inst.castShadow = castShadow; inst.receiveShadow = true;
      placements.forEach((p, idx) => {
        const yBase = useTerrain ? terrainHeight(p.x, p.z) : (p.y ?? 0);
        dummy.position.set(p.x, yBase + (p.dy ?? 0), p.z);
        dummy.rotation.set(0, p.ry ?? 0, 0); dummy.scale.setScalar(baseScale * (p.s ?? 1));
        dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true; parent.add(inst);
    });
  };

  // river-edge boulders (positions come from the shoreline scan in the river block)
  if (boulderFar) instanceGltfTo(extGroup, boulderFar, (globalThis.__riverRockPts ?? []).map((p, i) => ({x: p.x, y: p.y, z: p.z, ry: i * 1.7, s: 0.55 + (i % 5) * 0.18})), {targetHeight: 0.6, castShadow: false});

  const flickerLights = [];
  let smithyFx = null;
  const addBrazier = (parent, x, y, z, intensity = 28) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.45, 8), brazierMat);
    bowl.position.set(x, y + 0.9, z); parent.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 7), flameMat);
    flame.position.set(x, y + 1.35, z); parent.add(flame);
    const pt = new THREE.PointLight(0xff8e36, intensity, 28, 1.4);
    pt.position.set(x, y + 1.75, z); parent.add(pt);
    flickerLights.push({pt, base: intensity, flame});
  };

  // Batch ALL exterior iron lanterns (emissive flame spheres on all 8 posts; only 3 shared PointLights for 60 FPS GPU budget!)
  const extLanternSpots = [
    {x: -3.75, y: 1.25, z: 29.0, light: 22}, {x: 3.75, y: 1.25, z: 29.0, light: 0},
    {x: -3.75, y: 1.25, z: 43.0, light: 0},  {x: 3.75, y: 1.25, z: 43.0, light: 22},
    {x: -3.2,  y: 0.0,  z: -6.5, light: 0},  {x: 3.2,  y: 0.0,  z: -6.5, light: 0},
    {x: -1.8,  y: 0.0,  z: -21.0, light: 24},{x: 4.6,  y: 0.0,  z: -21.0, light: 0},
  ];
  const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.075, 1.35, 8), brazierMat, extLanternSpots.length);
  const flameInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), flameMat, extLanternSpots.length);
  extLanternSpots.forEach((p, idx) => {
    cd.scale.set(1, 1, 1); cd.rotation.set(0, 0, 0);
    cd.position.set(p.x, p.y + 0.68, p.z); cd.updateMatrix(); postInst.setMatrixAt(idx, cd.matrix);
    cd.position.set(p.x, p.y + 1.56, p.z); cd.updateMatrix(); flameInst.setMatrixAt(idx, cd.matrix);
    if (p.light > 0) {
      const pt = new THREE.PointLight(0xff9640, p.light, 24, 1.4);
      pt.position.set(p.x, p.y + 1.62, p.z); extGroup.add(pt);
      flickerLights.push({pt, base: p.light});
    }
  });
  postInst.instanceMatrix.needsUpdate = true; flameInst.instanceMatrix.needsUpdate = true;
  extGroup.add(postInst, flameInst);
  instanceGltfTo(extGroup, ironLanternGltf, extLanternSpots.map(p => ({x: p.x, y: p.y + 1.32, z: p.z})), {targetHeight: 0.56, castShadow: false});

  // Royal stone arched bridge
  if (bridgeGltf) {
    const br = bridgeGltf.scene; br.position.set(0, 0.0, 36);
    br.traverse(o => {
      if (!o.isMesh) return;
      const sz = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
      if ((/lamp|bulb|glow|lantern/i.test(o.name) || o.material?.emissiveIntensity > 0.5) && Math.max(sz.x, sz.y, sz.z) < 0.85) { o.visible = false; return; }
      o.castShadow = true; o.receiveShadow = true; o.material = weatheredStoneMat;
    });
    extGroup.add(br);
    br.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(br), rc = new THREE.Raycaster(), step = 0.25, ys = [];
    const z0 = Math.max(30.0, bb.min.z), z1 = Math.min(42.0, bb.max.z);
    for (let z = z0; z <= z1 + 1e-6; z += step) {
      rc.set(new THREE.Vector3(0, bb.max.y + 2, z), new THREE.Vector3(0, -1, 0));
      const hit = rc.intersectObject(br, true).find(h => h.object.visible);
      ys.push(hit ? hit.point.y : null);
    }
    bridgeDeck = {z0, z1, step, halfW: Math.max(0.5, Math.min(2.6, (bb.max.x - bb.min.x) / 2 - 1.0)), y: ys};
  }

  // --- PHASE 2: CANONICAL CASTLE DELMONT FORTRESS (/dev/slice/pilot10/model — ZERO distorted Hyper3D masonry!) ---
  const castleColliders = [];
  const castleAnchors = {};
  // ROUND 162: Zero-dependency static BufferGeometry merger by material (slashes ~60+ pilot10 draw calls to ~6 for mobile!)
  const mergeStaticMeshes = (parent, meshes) => {
    const groups = new Map();
    for (const m of meshes) {
      if (!m.visible || !m.geometry || !m.material || Array.isArray(m.material)) continue;
      if (m.material.clippingPlanes?.length) continue; // preserve river-clipped ground sheets intact
      const g = m.geometry;
      if (!g.attributes.position) continue;
      const key = m.material.uuid + ':' + (g.attributes.normal ? 1 : 0) + ':' + (g.attributes.uv ? 1 : 0);
      if (!groups.has(key)) groups.set(key, {mat: m.material, list: [], hasN: !!g.attributes.normal, hasU: !!g.attributes.uv});
      groups.get(key).list.push(m);
    }
    let mergedCount = 0;
    for (const {mat, list, hasN, hasU} of groups.values()) {
      if (list.length < 2) continue;
      const pos = [], nrm = [], uv = [];
      const v = new THREE.Vector3(), n = new THREE.Vector3(), nMat = new THREE.Matrix3();
      for (const m of list) {
        m.updateMatrixWorld(true);
        const raw = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        const pAttr = raw.attributes.position, nAttr = raw.attributes.normal, uAttr = raw.attributes.uv;
        nMat.getNormalMatrix(m.matrixWorld);
        for (let i = 0; i < pAttr.count; i++) {
          v.fromBufferAttribute(pAttr, i).applyMatrix4(m.matrixWorld);
          pos.push(v.x, v.y, v.z);
          if (hasN && nAttr) { n.fromBufferAttribute(nAttr, i).applyMatrix3(nMat).normalize(); nrm.push(n.x, n.y, n.z); }
          if (hasU && uAttr) uv.push(uAttr.getX(i), uAttr.getY(i));
        }
        if (raw !== m.geometry) raw.dispose();
        m.visible = false;
        mergedCount++;
      }
      const mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (hasN && nrm.length === pos.length) mg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      else mg.computeVertexNormals();
      if (hasU && uv.length === (pos.length / 3) * 2) mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const mm = new THREE.Mesh(mg, mat);
      mm.name = 'pilot10_merged_' + (mat.name || 'mat');
      mm.castShadow = true; mm.receiveShadow = true;
      parent.add(mm);
    }
    return mergedCount;
  };
  let pilot10MergedMeshes = 0;
  if (pilot10Gltf) {
    const fort = pilot10Gltf.scene;
    fort.updateMatrixWorld(true);
    const mergeCandidates = [];
    fort.traverse(o => {
      if (/^ANCHOR_/.test(o.name)) {
        const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
        castleAnchors[o.name.slice(7)] = p;
      }
      if (/^COL_/.test(o.name)) {
        o.visible = false;
        const cb = new THREE.Box3().setFromObject(o);
        castleColliders.push({name: o.name, minX: cb.min.x, maxX: cb.max.x, minZ: cb.min.z, maxZ: cb.max.z});
        return;
      }
      if (!o.isMesh) return;
      // Hide pilot10's flat exterior grass/approach apron south of the gatehouse so our sculpted terrain, river & cobblestone highway show cleanly!
      const mb = new THREE.Box3().setFromObject(o);
      if (mb.max.z > 4.5 && mb.max.y < 0.35) { o.visible = false; return; }
      if (o.name === 'ground_outer' || o.name === 'approach_road') { o.material = o.material.clone(); o.material.clippingPlanes = RIVER_CLIP; o.material.clipIntersection = true; }   // ROUND 154: pilot10's ground sheet covered the river trench; cut the river corridor out of it
      o.castShadow = true; o.receiveShadow = true;
      const mn = o.material?.name ?? '';
      if (mn === 'stone') o.material = weatheredStoneMat;
      else if (mn === 'flagstone') o.material = hallStoneMat;
      else if (mn === 'cobble') o.material = highwayMat;
      else if (mn === 'dirt') o.material = meadowMat;
      else if (mn === 'delmont_banner') o.material = bannerClothMat;
      else if (mn === 'hearth_fire' && o.material) { o.material.emissiveIntensity = 3.0; }
      else if (o.material) { o.material.roughness = Math.max(0.82, o.material.roughness ?? 0.88); }
      mergeCandidates.push(o);
    });
    extGroup.add(fort);
    pilot10MergedMeshes = mergeStaticMeshes(extGroup, mergeCandidates);
    // Raised forged-iron portcullis teeth under south gatehouse arch (raised to y=3.6m so mounted knights ride straight into the courtyard!)
    const portBars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 2.6, 0.11), brazierMat, 7);
    for (let i = 0; i < 7; i++) {
      cd.position.set((i - 3) * 0.56, 4.7, 0.2); cd.scale.set(1, 1, 1); cd.updateMatrix(); portBars.setMatrixAt(i, cd.matrix);
    }
    portBars.instanceMatrix.needsUpdate = true; extGroup.add(portBars);
    // Poly Haven oak double gate leaves pinned open inside the gatehouse passage walls!
    if (castleDoorGltf) {
      for (const sx of [-1, 1]) {
        const dr = castleDoorGltf.scene.clone(true);
        const dh = Math.max(0.1, new THREE.Box3().setFromObject(dr).getSize(new THREE.Vector3()).y);
        dr.scale.multiplyScalar(3.8 / dh);
        dr.rotation.y = sx * Math.PI * 0.48;
        const db2 = new THREE.Box3().setFromObject(dr);
        dr.position.set(sx * 2.05, -db2.min.y, -1.5);
        extGroup.add(dr);
      }
    }
  } else if (fallbackGateGltf) {
    const gate = fallbackGateGltf.scene;
    const box = new THREE.Box3().setFromObject(gate);
    gate.scale.setScalar(24.0 / Math.max(0.1, box.getSize(new THREE.Vector3()).x));
    const nb = new THREE.Box3().setFromObject(gate);
    gate.position.set(0, -nb.min.y, -2.0);
    extGroup.add(gate);
  }
  addBrazier(extGroup, -3.4, 0.0, 3.8, 30);
  addBrazier(extGroup,  3.4, 0.0, 3.8, 30);

  // Pole-mounted House Delmont banners flanking approach
  for (const bx of [-4.4, 4.4]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7.6, 8), brazierMat);
    pole.position.set(bx, 3.8, 4.8); pole.castShadow = true; extGroup.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 3.2), bannerClothMat);
    cloth.position.set(bx, 5.55, 4.84); cloth.castShadow = true; extGroup.add(cloth);
  }

  // Courtyard props (barrels, market crates, trough table inside bailey)
  instanceGltfTo(extGroup, barrelGltf, [{x: -7.5, y: 0, z: -9.2, s: 1}, {x: -8.3, y: 0, z: -9.8, s: 0.92}, {x: 6.4, y: 0, z: 21.6, s: 1}], {targetHeight: 0.92});
  instanceGltfTo(extGroup, wineBarrelGltf, [{x: -6.8, y: 0, z: -14.5, s: 1}, {x: 5.8, y: 0, z: -11.2, s: 1}], {targetHeight: 1.02});

  // --- FOREST DEPTH (2-tier distance LODs + Poly Haven ferns, kept strictly south/outside castle curtain walls z > 6!) ---
  instanceGltfTo(extGroup, firNear, [
    {x: -14.2, z: 10.5, s: 1.05, ry: 0.4}, {x: -11.6, z: 19.6, s: 0.94, ry: 2.5}, {x: -14.8, z: 25.0, s: 1.18, ry: 0.9},
    {x:  12.6, z:  9.2, s: 1.08, ry: 1.1}, {x:  13.2, z: 26.2, s: 0.96, ry: 3.7}, {x: -11.2, z: 46.5, s: 1.15, ry: 4.2},
  ], {targetHeight: 8.4, castShadow: true, useTerrain: true});
  const farFirSpots = [];
  for (let i = 0; i < 36; i++) {
    const side = i % 2 === 0 ? -1 : 1, z = 8 + ((i * 11.7) % 70);
    if (Math.abs(z - 36) < 7.5) continue;
    farFirSpots.push({x: side * (17.5 + ((i * 9.3) % 36)), z, s: 0.95 + (i % 5) * 0.14, ry: i * 1.4});
  }
  instanceGltfTo(extGroup, firFar ?? firNear, farFirSpots, {targetHeight: 9.2, castShadow: false, useTerrain: true});
  instanceGltfTo(extGroup, shrubNear, [
    {x: -6.2, z: 13.5, s: 1.0, ry: 0.5}, {x: -6.8, z: 27.6, s: 1.1, ry: 4.0},
    {x:  6.4, z: 12.8, s: 0.95, ry: 1.2}, {x:  6.2, z: 27.8, s: 0.9, ry: 5.1},
    {x: -7.2, z: 44.5, s: 1.0, ry: 1.8}, {x:  7.5, z: 44.2, s: 1.1, ry: 3.9},
  ], {targetHeight: 1.45, useTerrain: true});
  instanceGltfTo(extGroup, shrubFar ?? shrubNear, [
    {x: -12.5, z: 15.0, s: 1.15, ry: 0.3}, {x: 11.4, z: 21.8, s: 1.05, ry: 2.6}, {x: 18.2, z: 18.4, s: 1.2, ry: 0.9},
    {x: 13.6, z: 44.0, s: 1.0, ry: 5.3}, {x: -12.0, z: 28.4, s: 1.2, ry: 0.2}, {x: 24.0, z: 15.5, s: 1.25, ry: 4.2},
  ], {targetHeight: 1.55, useTerrain: true});
  instanceGltfTo(extGroup, mossRock, [
    {x: -5.8, z: 29.0, s: 1.1, ry: 0.7}, {x: 5.8, z: 29.2, s: 1.0, ry: 2.4},
    {x: -6.4, z: 42.6, s: 1.15, ry: 4.6}, {x: 6.6, z: 42.8, s: 1.2, ry: 0.3},
  ], {targetHeight: 0.85, useTerrain: true});
  instanceGltfTo(extGroup, boulderFar, [
    {x: -12.2, z: 29.2, s: 1.1, ry: 0.4}, {x: 11.8, z: 29.1, s: 1.05, ry: 2.0},
    {x: -14.2, z: 42.5, s: 1.35, ry: 2.9}, {x: 13.8, z: 42.6, s: 1.28, ry: 5.2},
  ], {targetHeight: 1.6, useTerrain: true});
  instanceGltfTo(extGroup, deadTrunk, [{x: -13.5, z: 18.0, s: 1.0, ry: 0.8}, {x: 17.0, z: 22.0, s: 0.95, ry: 2.4}], {targetHeight: 2.1, useTerrain: true});
  instanceGltfTo(extGroup, roots, [{x: -8.4, z: 24.0, s: 1.0, ry: 1.2}, {x: 8.6, z: 16.2, s: 1.0, ry: 3.7}], {targetHeight: 0.72, useTerrain: true});
  instanceGltfTo(extGroup, fernGltf, [
    {x: -5.2, z: 14.5, s: 1.1, ry: 0.3}, {x: -5.6, z: 18.8, s: 0.95, ry: 1.8}, {x: -6.0, z: 23.4, s: 1.2, ry: 3.2},
    {x: -5.1, z: 27.2, s: 1.0, ry: 4.5}, {x:  5.2, z: 14.0, s: 1.05, ry: 0.9}, {x:  5.7, z: 20.2, s: 0.95, ry: 2.4},
    {x:  5.3, z: 26.8, s: 1.15, ry: 5.1}, {x: -6.1, z: 43.4, s: 1.1, ry: 1.2}, {x:  6.1, z: 43.8, s: 1.2, ry: 3.9},
    {x:  8.8, z: 19.2, s: 1.0, ry: 2.1}, {x: 12.6, z: 16.8, s: 1.1, ry: 0.5}, {x: -8.5, z: 44.2, s: 1.05, ry: 4.8},
  ], {targetHeight: 0.68, useTerrain: true});

  // --- WEAPON & SHIELD SOCKETS ---
  const attachWeapons = (root, bones, clothOpts = null) => {
    root.updateMatrixWorld(true);
    const Pv = n => restRootPos(root, bones[n].bone);
    const steel = new THREE.MeshStandardMaterial({color: 0xa9b1bb, metalness: 0.74, roughness: 0.38});
    const iron = new THREE.MeshStandardMaterial({color: 0x3a3e45, metalness: 0.68, roughness: 0.48});
    const grip = new THREE.MeshStandardMaterial({color: 0x3d2314, metalness: 0.02, roughness: 0.88});
    const scabbardLeather = new THREE.MeshStandardMaterial({color: 0x2b170d, metalness: 0.03, roughness: 0.78});
    const pom = new THREE.MeshStandardMaterial({color: 0xbf9a50, metalness: 0.76, roughness: 0.40});
    const gearVis = {showMain: true, mainPart: 'sword', showOff: true, offPart: 'heater', showHelm: true};
    let lastMounted = false;
    const shieldMaterials = [];

    const buildHilt = () => {
      const g = new THREE.Group();
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.21), iron); guard.position.y = 0.095; g.add(guard);
      for (const gz of [-0.105, 0.105]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), pom); cap.position.set(0, 0.095, gz); g.add(cap); }
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0185, 0.16, 10), grip); handle.position.y = 0.0; g.add(handle);
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.027, 10, 8), pom); pommel.position.y = -0.098; g.add(pommel);
      return g;
    };

    let handSword = null, sheathedHilt = null, scabbardObj = null, shieldHolder = null, shieldMount = null, shieldEmblem = null;
    if (bones?.palm_R?.bone) {
      const sw = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.82, 0.046), steel); blade.position.y = 0.505; sw.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.12, 4), steel); tip.position.y = 0.96; tip.rotation.y = Math.PI * 0.25; tip.scale.set(0.26, 1, 0.9); sw.add(tip);
      const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.58, 0.009), iron); fuller.position.set(0, 0.45, 0); sw.add(fuller);
      sw.add(buildHilt()); sw.traverse(m => { if (m.isMesh) m.castShadow = true; });
      const p = Pv('palm_R'), el = Pv('arm_lower_R');
      const gripCentre = p.clone().addScaledVector(p.clone().sub(el).normalize(), 0.045);
      const dir = new THREE.Vector3(-0.06, -0.58, 0.81).normalize();
      mountOnBone(root, bones.palm_R.bone, sw, gripCentre, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), 1);
      handSword = sw;
    }
    if (bones?.pelvis?.bone) {
      const sc = new THREE.Group();
      const bodySc = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.84, 0.056), scabbardLeather); bodySc.position.y = -0.34; sc.add(bodySc);
      const locket = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.05, 0.062), iron); locket.position.y = 0.06; sc.add(locket);
      const chape = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.10, 4), pom);
      chape.position.y = -0.80; chape.rotation.z = Math.PI; chape.rotation.y = Math.PI * 0.25; chape.scale.set(0.45, 1, 0.95); sc.add(chape);
      sheathedHilt = buildHilt(); sheathedHilt.rotation.x = Math.PI; sheathedHilt.position.y = 0.18; sheathedHilt.visible = false; sc.add(sheathedHilt);
      sc.traverse(m => { if (m.isMesh) m.castShadow = true; });
      const pv = Pv('pelvis');
      mountOnBone(root, bones.pelvis.bone, sc, new THREE.Vector3(pv.x + 0.235, pv.y + 0.06, pv.z + 0.04), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.18, 0.72, 0.67).normalize()), 1);
      scabbardObj = sc;
    }
    if (shieldGltf && bones?.arm_lower_L?.bone) {
      const sh = shieldGltf.scene.clone(true);
      const b = new THREE.Box3().setFromObject(sh);
      const h = Math.max(0.05, b.getSize(new THREE.Vector3()).y), c0 = b.getCenter(new THREE.Vector3());
      const holder = new THREE.Group(); sh.position.sub(c0);
      sh.traverse(m => {
        if (m.isMesh) {
          m.castShadow = true;
          if (m.material) {
            const mt = m.material.clone(); mt.roughness = Math.max(0.55, mt.roughness ?? 0.65);
            m.material = mt; shieldMaterials.push(mt);
          }
        }
      });
      holder.add(sh);
      const mid = Pv('arm_lower_L').clone().add(Pv('palm_L')).multiplyScalar(0.5), sc = 0.84 / h;
      mountOnBone(root, bones.arm_lower_L.bone, holder, new THREE.Vector3(mid.x + 0.075, mid.y + 0.02, mid.z + 0.07), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.82), sc);
      shieldHolder = holder;
      shieldMount = {footParent: bones.arm_lower_L.bone, footPos: holder.position.clone(), footQuat: holder.quaternion.clone(), footScale: holder.scale.clone(), torsoBone: bones.torso?.bone ?? bones.pelvis?.bone, scale: sc};
    }
    const tintShield = opts => {
      if (!opts) return;
      const tint = new THREE.Color(opts.field ?? '#e3dccb').lerp(new THREE.Color('#ffffff'), 0.28);
      for (const mt of shieldMaterials) { mt.color.copy(tint); mt.needsUpdate = true; }
    };
    if (clothOpts) tintShield(clothOpts);
    const applyGear = (isMounted = lastMounted) => {
      lastMounted = !!isMounted;
      if (handSword) handSword.visible = gearVis.showMain && !lastMounted;
      if (sheathedHilt) sheathedHilt.visible = gearVis.showMain && lastMounted;
      if (scabbardObj) scabbardObj.visible = gearVis.showMain;
      if (shieldHolder && shieldMount) {
        shieldHolder.visible = gearVis.showOff;
        if (lastMounted && shieldMount.torsoBone) {
          const tb = shieldMount.torsoBone; if (shieldHolder.parent !== tb) tb.add(shieldHolder);
          const tp = Pv('torso'), mPos = new THREE.Vector3(tp.x + 0.27, tp.y + 0.16, tp.z + 0.03);
          const mQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.10, 1.08, 0.14, 'YXZ'));
          const restSave = tb.quaternion.clone(); tb.quaternion.copy(bones.torso.rest); tb.updateMatrixWorld(true);
          const boneInRoot = root.matrixWorld.clone().invert().multiply(tb.matrixWorld.clone());
          boneInRoot.invert().multiply(new THREE.Matrix4().compose(mPos, mQuat, new THREE.Vector3(shieldMount.scale, shieldMount.scale, shieldMount.scale))).decompose(shieldHolder.position, shieldHolder.quaternion, shieldHolder.scale);
          tb.quaternion.copy(restSave); tb.updateMatrixWorld(true);
        } else {
          if (shieldHolder.parent !== shieldMount.footParent) shieldMount.footParent.add(shieldHolder);
          shieldHolder.position.copy(shieldMount.footPos); shieldHolder.quaternion.copy(shieldMount.footQuat); shieldHolder.scale.copy(shieldMount.footScale);
        }
      }
    };
    return {
      setMountedGear: applyGear,
      setGearVisibility(vis) { Object.assign(gearVis, vis ?? {}); applyGear(lastMounted); },
      tintShield,
    };
  };

  // --- HELPER FOR VERIFIED CC0 RIGGED & ANIMATED UNHELMETED SYSTEM G6 CIVILIANS & GUARDS ---
  const mixers = [];
  const spawnG6 = (parent, gltf, x, y, z, {ry = 0, height = 1.74, clipRe = /(^|[_|])idle$/i, hideWeapon = true} = {}) => {
    if (!gltf) return null;
    const o = cloneSkeleton(gltf.scene);
    o.traverse(m => {
      if (hideWeapon && m.userData?.io_slot === 'weapon_r') m.visible = false;
      if (m.isMesh) {
        m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
        if (m.material) { const mt = m.material.clone(); mt.roughness = Math.max(0.72, mt.roughness ?? 0.8); mt.metalness = Math.min(0.25, mt.metalness ?? 0.05); m.material = mt; }
      }
    });
    const b = new THREE.Box3().setFromObject(o), h = Math.max(0.1, b.max.y - b.min.y);
    o.scale.multiplyScalar(height / h);
    const b2 = new THREE.Box3().setFromObject(o);
    o.position.set(x, y - b2.min.y, z);
    o.rotation.y = ry;
    const clip = gltf.animations?.find(c => clipRe.test(c.name)) ?? gltf.animations?.find(c => /(^|[_|])idle$/i.test(c.name)) ?? gltf.animations?.find(c => /idle/i.test(c.name));
    if (clip) { const mx = new THREE.AnimationMixer(o); mx.clipAction(clip).play(); mixers.push(mx); }
    parent.add(o);
    return o;
  };

  // Populate Castle Courtyard & Roadside Village Junction with distinct upright animated CC0 inhabitants!
  spawnG6(extGroup, g6GuardM,  -2.2, 0, -5.5,  {ry: 0.25, height: 1.80, hideWeapon: false});   // Courtyard Gate Sentry
  spawnG6(extGroup, g6GuardM,   2.8, 0, -21.2, {ry: -0.2, height: 1.82, hideWeapon: false});   // Keep Door Guard
  spawnG6(extGroup, g6FemaleA, -4.4, 0, -13.5, {ry: 0.7,  height: 1.68});                      // Courtyard Maidservant (upright idle!)
  spawnG6(extGroup, g6MaleB,   -6.8, 0, -9.8,  {ry: 2.1,  height: 1.74});                      // Bailey Cooper by Oak Casks
  spawnG6(extGroup, g6MaleA,    6.8, terrainHeight(6.8, 21.2), 21.2, {ry: -1.4, height: 1.74});// Roadside Merchant
  spawnG6(extGroup, g6SoldierM, 7.6, terrainHeight(7.6, 20.1), 20.1, {ry: -1.8, height: 1.78, hideWeapon: false}); // Caravan Escort

  // --- PLAYER DELMONT KNIGHT ---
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

  let knightRoot = null, knightMixer = null, walkAction = null, knightBones = null, knightGroundY = 0;
  let playerTabard = null, playerGear = null;
  if (knightGltf) {
    knightRoot = knightGltf.scene;
    const kb = new THREE.Box3().setFromObject(knightRoot);
    knightRoot.scale.multiplyScalar(1.86 / Math.max(0.1, kb.getSize(new THREE.Vector3()).y));
    tuneKnightMaterials(knightRoot);
    knightBones = captureRigPose(knightRoot);
    // ROUND 152: the Hyper3D knight's legs are ~25% short against its torso (thigh .31 m + shin .33 m vs pelvis-to-head .76 m), which
    // buried the knees under the caparison when mounted. Lengthen both legs uniformly on the thigh bone (no shear on a bent knee) and
    // counter-scale the foot so the sabatons keep their size.
    const LEG_STRETCH = 1.14;
    for (const side of ['L', 'R']) {
      knightBones['leg_upper_' + side]?.bone.scale.setScalar(LEG_STRETCH);
      knightBones['foot_' + side]?.bone.scale.setScalar(1 / LEG_STRETCH);
    }
    knightRoot.updateMatrixWorld(true);
    // Capture clean template BEFORE draped tabard & weapons so each remote rider or guard gets independent heraldry & sockets!
    cleanKnightTemplate = cloneSkeleton(knightRoot);
    playerTabard = buildDrapedTabard(knightRoot, knightBones);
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
    if (on) { if (!walking) { walkAction.reset().play(); walking = true; } walkAction.timeScale = speedMul; }
    else if (walking) { knightMixer.stopAllAction(); walking = false; applyKnightPose(THREE, knightBones, 'relaxed'); }
  };

  // --- PLAYER WARHORSE + CLEAN TEMPLATE FOR REMOTE RIDERS ---
  let horseRoot = null, horseGroundY = 0, saddleAnchor = null, cleanHorseTemplate = null, playerHorseRig = null;
  const stirrupAnchors = [];
  const extractHorseRig = root => {
    const legs = [], stirrups = [], caparison = [], coat = [];
    let saddle = null;
    root.rotation.order = 'YXZ';
    const bn = {};
    root.traverse(o => {
      if (o.isBone) bn[o.name] = o;
      if (o.name === 'SaddleSeat') saddle = o;
      if (/^StirrupAnchor_/.test(o.name)) stirrups.push(o);
      if (o.isMesh && o.material) {
        const tag = `${o.name} ${o.material.name ?? ''}`;
        if (/caparison|trim/i.test(tag)) caparison.push(o);
        else if (/coat/i.test(o.material.name ?? '')) coat.push(o);
      }
    });
    const mk = (id, a, b, c) => { if (bn[a] && bn[b] && bn[c]) legs.push({id, bones: [bn[a], bn[b], bn[c]], rest: [bn[a], bn[b], bn[c]].map(x => x.quaternion.clone())}); };
    mk('LF', 'Bone_L', 'Bone_L001', 'Bone_L002'); mk('RF', 'Bone_R', 'Bone_R001', 'Bone_R002');
    mk('LH', 'Bone_L003', 'Bone_L004', 'Bone_L005'); mk('RH', 'Bone_R003', 'Bone_R004', 'Bone_R005');
    return {root, legs, saddleAnchor: saddle, stirrupAnchors: stirrups, caparison, coat, gait: {mode: 'idle', amp: 0, phase: 0, turn: 0, lastMoving: 'walk'}};
  };
  const applyHorseHeraldry = (rig, clothOpts) => {
    if (!rig || !clothOpts) return;
    const capCol = new THREE.Color(clothOpts.field ?? '#e3dccb');
    const trimCol = new THREE.Color(clothOpts.band ?? '#1b1c20');
    const coatCol = new THREE.Color(clothOpts.coatColor ?? '#5c3824');
    for (const m of rig.caparison) {
      const mt = m.material.clone();
      const isTrim = /trim/i.test(m.name + ' ' + (mt.name ?? ''));
      mt.color.copy(isTrim ? trimCol : capCol);
      mt.roughness = 0.90; mt.metalness = 0.02; mt.needsUpdate = true;
      m.material = mt;
    }
    for (const m of rig.coat) {
      const mt = m.material.clone();
      mt.color.copy(coatCol);
      mt.roughness = 0.62; mt.metalness = 0.02; mt.needsUpdate = true;
      m.material = mt;
    }
  };
  if (horseGltf) {
    horseRoot = horseGltf.scene;
    horseRoot.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (o.material) {
          const mat = o.material.clone();
          if (/caparison|trim/i.test(o.name + ' ' + mat.name)) { mat.roughness = 0.90; mat.metalness = 0.02; }
          if (/^Tack_Caparison/.test(o.name)) o.scale.x *= 0.945; // ROUND 162: clears both rider knees with zero dark barrel sliver on side view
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
    cleanHorseTemplate = cloneSkeleton(horseRoot);
    playerHorseRig = extractHorseRig(horseRoot);
    horseRoot.position.set(horse.x, horseGroundY, horse.z);
    horseRoot.rotation.y = horse.yaw;
    extGroup.add(horseRoot);
    // Tethered spare mount outside Courtyard Stables (x=6.8, z=-10.2)
    const yardMount = horseRoot.clone(true);
    yardMount.position.set(6.8, horseGroundY, -10.2); yardMount.rotation.y = -0.8;
    extGroup.add(yardMount);
  }

  // --- ROUND 152 / 159: PROCEDURAL HORSE GAIT (walk / trot / gallop) shared by local player and every remote rider ---
  const GAITS = {
    idle:   {freq: 0.0, swing: 0.00, flex: 0.00, bob: 0.000, pitch: 0.000, order: {LF: 0, RF: 0, LH: 0, RH: 0}},
    walk:   {freq: 0.95, swing: 0.40, flex: 0.55, bob: 0.010, pitch: 0.008, order: {LH: 0.00, LF: 0.25, RH: 0.50, RF: 0.75}},
    trot:   {freq: 1.85, swing: 0.50, flex: 0.80, bob: 0.028, pitch: 0.014, order: {LF: 0.00, RH: 0.00, RF: 0.50, LH: 0.50}},
    gallop: {freq: 2.15, swing: 0.68, flex: 0.95, bob: 0.050, pitch: 0.050, order: {RH: 0.00, LH: 0.12, RF: 0.45, LF: 0.57}},
  };
  const horseLegs = playerHorseRig?.legs ?? [];
  const horseGait = playerHorseRig?.gait ?? {mode: 'idle', amp: 0, phase: 0, turn: 0};
  const _gq = {p: new THREE.Quaternion(), r: new THREE.Quaternion(), R: new THREE.Quaternion(), ax: new THREE.Vector3()};
  // Rotate `bone` by `ang` about `hRoot`'s own lateral axis (+x of the horse root; +ang swings a hanging hoof backwards).
  const swingAboutRootX = (hRoot, bone, restQ, ang) => {
    bone.quaternion.copy(restQ);
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_gq.p); hRoot.getWorldQuaternion(_gq.r);
    _gq.ax.set(1, 0, 0).applyQuaternion(_gq.r);
    _gq.R.setFromAxisAngle(_gq.ax, ang);
    bone.quaternion.copy(_gq.p.clone().invert().multiply(_gq.R).multiply(_gq.p).multiply(restQ));
    bone.updateMatrixWorld(true);
  };
  // Advances the gait on any extracted horse rig and writes its leg bones; returns body bob / pitch.
  const tickHorseRigGait = (rig, dt, mode, turn = 0) => {
    if (!rig) return {bob: 0, pitch: 0};
    const g = GAITS[mode] ?? GAITS.idle, st = rig.gait;
    st.mode = mode;
    const target = mode === 'idle' ? 0 : 1;
    st.amp += (target - st.amp) * Math.min(1, dt * 7);
    if (mode !== 'idle') st.phase = (st.phase + dt * g.freq) % 1;
    st.turn += (turn - st.turn) * Math.min(1, dt * 6);
    if (!rig.legs.length) return {bob: 0, pitch: 0};
    const a = st.amp, gp = GAITS[mode === 'idle' ? (st.lastMoving ?? 'walk') : mode];
    if (mode !== 'idle') st.lastMoving = mode;
    for (const leg of rig.legs) {
      const ph = (st.phase + (gp.order[leg.id] ?? 0)) % 1, w = ph * Math.PI * 2;
      const swing = -gp.swing * Math.cos(w) * a;                 // hoof forward at phase 0, back at 0.5
      const lift = Math.max(0, -Math.sin(w)) * gp.flex * a;      // fold the lower leg during the forward swing
      swingAboutRootX(rig.root, leg.bones[0], leg.rest[0], swing);
      swingAboutRootX(rig.root, leg.bones[1], leg.rest[1], lift);
      swingAboutRootX(rig.root, leg.bones[2], leg.rest[2], -lift * 0.45);
    }
    const w = st.phase * Math.PI * 2;
    const bob = (mode === 'gallop' || st.lastMoving === 'gallop' ? Math.sin(w) : Math.sin(w * 2)) * gp.bob * a;
    const pitch = Math.sin(w + 0.6) * gp.pitch * a;
    return {bob, pitch};
  };
  const tickHorseGait = (dt, mode, turn = 0) => tickHorseRigGait(playerHorseRig, dt, mode, turn);

  // --- PHASE 3A: GOTHIC GREAT HALL (Unhelmeted rigged civilians seated at High Table + armored guards + tapestries + warm stone floor!) ---
  const hallFloorMat = weatheredStoneMat.clone();
  hallFloorMat.color.setHex(0x888f96);
  hallFloorMat.roughness = 0.88;
  hallFloorMat.metalness = 0.02;
  if (slateDiff) { hallFloorMat.map = slateDiff.clone(); hallFloorMat.map.repeat.set(5, 7); hallFloorMat.map.needsUpdate = true; }
  if (slateNor) { hallFloorMat.normalMap = slateNor.clone(); hallFloorMat.normalMap.repeat.set(5, 7); hallFloorMat.normalMap.needsUpdate = true; hallFloorMat.normalScale.set(0.55, 0.55); }
  const seatedG6Rigs = [];
  const makeSeatedG6 = (parent, gltf, x, y, z, opts = {}) => {
    const o = spawnG6(parent, gltf, x, y, z, opts);
    if (!o) return null;
    // Lower pelvis to chair seat height (~0.45m above dais) and apply seated hip/knee bend after mixer each frame!
    o.position.y -= 0.30;
    const b = n => o.getObjectByName(n);
    seatedG6Rigs.push({
      o,
      lUp: b('leg_upper_L') ?? b('UpperLeg_L') ?? b('thigh_L'),
      rUp: b('leg_upper_R') ?? b('UpperLeg_R') ?? b('thigh_R'),
      lLo: b('leg_lower_L') ?? b('LowerLeg_L') ?? b('shin_L'),
      rLo: b('leg_lower_R') ?? b('LowerLeg_R') ?? b('shin_R'),
      uL: b('arm_upper_L'), uR: b('arm_upper_R'), lL: b('arm_lower_L'), lR: b('arm_lower_R'),
    });
    return o;
  };
  const _sq = new THREE.Quaternion(), _se = new THREE.Euler();
  const applySeatedRigs = () => {
    const rot = (b, rx, ry, rz) => { if (!b) return; _se.set(rx, ry, rz, 'XYZ'); _sq.setFromEuler(_se); b.quaternion.multiply(_sq); };
    for (const s of seatedG6Rigs) {
      rot(s.lUp, -1.28, 0.05, 0); rot(s.rUp, -1.28, -0.05, 0);
      rot(s.lLo,  1.26, 0,    0); rot(s.rLo,  1.26,  0,    0);
      rot(s.uL,  -0.38, 0.08, 0.14); rot(s.uR, -0.38, -0.08, -0.14);
      rot(s.lL,  -0.65, 0, 0);       rot(s.lR, -0.65,  0, 0);
    }
  };
  if (hallGltf) {
    const hall = hallGltf.scene;
    hall.traverse(o => {
      if (!o.isMesh) return;
      // Hide pilot10's flat exterior grass/approach apron south of the gatehouse so our sculpted terrain, river & cobblestone highway show cleanly!
      const mb = new THREE.Box3().setFromObject(o);
      if (mb.max.z > 4.5 && mb.max.y < 0.35) { o.visible = false; return; }
      if (o.name === 'ground_outer' || o.name === 'approach_road') { o.material = o.material.clone(); o.material.clippingPlanes = RIVER_CLIP; o.material.clipIntersection = true; }   // ROUND 154: pilot10's ground sheet covered the river trench; cut the river corridor out of it
      o.castShadow = true; o.receiveShadow = true;
      if (/StoneWall|StoneTrim/i.test(o.name)) o.material = hallStoneMat;
      if (/SlateFloor|Floor/i.test(o.name)) o.material = hallFloorMat;
    });
    hallGroup.add(hall);
    const lancetFill = new THREE.SpotLight(0x9bc5f2, 128, 34, Math.PI * 0.42, 0.50);
    lancetFill.position.set(0, 7.2, 9.6); lancetFill.target.position.set(0, 0.4, -2.0);
    hallGroup.add(lancetFill, lancetFill.target);
    addBrazier(hallGroup, -5.5, 0.2, 2.0, 48);

    // Woven heraldic tapestries hanging along left & right stone bays
    for (const [tx, tz, ry] of [[-6.15, -1.8, Math.PI * 0.5], [6.15, -1.8, -Math.PI * 0.5], [6.15, 3.4, -Math.PI * 0.5]]) {
      const tap = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.6), oxbloodTapestryMat);
      tap.position.set(tx, 4.1, tz); tap.rotation.y = ry; hallGroup.add(tap);
    }

    // Batch Great Hall furniture & table settings via InstancedMesh!
    instanceGltfTo(hallGroup, chandelierGltf, [{x: 0, y: 5.1, z: -2.8}, {x: 0, y: 5.1, z: 2.8}], {targetHeight: 1.55});
    for (const cz of [-2.8, 2.8]) { const wp = new THREE.PointLight(0xffb466, 28, 20, 1.5); wp.position.set(0, 5.3, cz); hallGroup.add(wp); }
    instanceGltfTo(hallGroup, table1Gltf, [
      {x: 0, y: 0.28, z: 6.45, s: 1.35, ry: 0},
      {x: -4.1, y: 0, z: -2.2, ry: Math.PI * 0.5}, {x: -4.1, y: 0, z: 1.6, ry: Math.PI * 0.5},
      {x:  4.1, y: 0, z: -2.2, ry: Math.PI * 0.5}, {x:  4.1, y: 0, z: 1.6, ry: Math.PI * 0.5},
    ], {targetHeight: 0.78, castShadow: true});
    instanceGltfTo(hallGroup, benchGltf, [{x: -3.1, y: 0, z: -2.2, ry: Math.PI * 0.5}, {x: 3.1, y: 0, z: -2.2, ry: Math.PI * 0.5}], {targetHeight: 0.48});
    instanceGltfTo(hallGroup, chairGltf, [
      {x: 0, y: 0.28, z: 7.55, ry: Math.PI}, {x: -1.65, y: 0.28, z: 7.45, ry: Math.PI}, {x: 1.65, y: 0.28, z: 7.45, ry: Math.PI},
      {x: -4.95, y: 0, z: 1.6, ry: Math.PI * 0.5}, {x: 4.95, y: 0, z: 1.6, ry: -Math.PI * 0.5},
    ], {targetHeight: 1.22, castShadow: true});
    instanceGltfTo(hallGroup, candleGltf, [{x: -0.85, y: 1.06, z: 6.45}, {x: 0.85, y: 1.06, z: 6.45}], {targetHeight: 0.34});
    instanceGltfTo(hallGroup, gobletGltf, [{x: 0, y: 1.06, z: 6.32}, {x: -4.1, y: 0.78, z: 1.2}, {x: 4.1, y: 0.78, z: 1.2}], {targetHeight: 0.19});
    instanceGltfTo(hallGroup, jugGltf,    [{x: 0.38, y: 1.06, z: 6.48}, {x: -4.1, y: 0.78, z: 1.9}, {x: 4.1, y: 0.78, z: 1.9}], {targetHeight: 0.27});
    instanceGltfTo(hallGroup, bowlGltf,   [{x: -0.40, y: 1.06, z: 6.50}, {x: -4.1, y: 0.78, z: -2.1}, {x: 4.1, y: 0.78, z: -2.1}], {targetHeight: 0.11});
    instanceGltfTo(hallGroup, wineBarrelGltf, [{x: -5.4, y: 0, z: -5.8}, {x: 5.4, y: 0, z: -5.8}], {targetHeight: 1.05});
    instanceGltfTo(hallGroup, barrelGltf, [{x: -4.7, y: 0, z: -6.5}], {targetHeight: 0.90});
    const daisGlow = new THREE.PointLight(0xffb45c, 16, 8, 1.6); daisGlow.position.set(0, 1.48, 6.35); hallGroup.add(daisGlow);

    // UNHELMETED RECOGNIZABLE CIVILIANS & NOBLES: Dais council properly seated in High Table chairs (Round 162)!
    makeSeatedG6(hallGroup, g6MaleA,    0.0,  0.28, 7.36, {ry: Math.PI, height: 1.78});                           // Lord Aldric Delmont (seated at High Table)
    makeSeatedG6(hallGroup, g6FemaleA, -1.65, 0.28, 7.28, {ry: Math.PI - 0.12, height: 1.68});                    // Steward Maren Hale (seated at High Table)
    makeSeatedG6(hallGroup, g6SoldierM, 1.65, 0.28, 7.28, {ry: Math.PI + 0.12, height: 1.76, hideWeapon: true});  // Castellan Ser Aldric Voss (seated at High Table)
    spawnG6(hallGroup, g6MaleB,   -3.15, 0.0,  1.55, {ry: Math.PI * 0.5, height: 1.74});                     // Envoy Hal (upright guest!)
    spawnG6(hallGroup, g6FemaleB,  3.15, 0.0,  1.55, {ry: -Math.PI * 0.5, height: 1.68});                    // Lady Eleanor (upright guest!)
    spawnG6(hallGroup, g6GuardM,  -3.6,  0.0, -6.2,  {ry: 0.2, height: 1.82, hideWeapon: false});            // South Door Guard

    // Sworn armored Captain Breccan on nave floor (full plate + helm + sword + shield reserved for military officer!)
    if (cleanKnightTemplate) {
      const guard = cloneSkeleton(cleanKnightTemplate);
      const gb = new THREE.Box3().setFromObject(guard);
      guard.scale.multiplyScalar(1.86 / Math.max(0.1, gb.getSize(new THREE.Vector3()).y));
      tuneKnightMaterials(guard);
      const guardBones = captureRigPose(guard);
      buildDrapedTabard(guard, guardBones);
      attachWeapons(guard, guardBones);
      applyKnightPose(THREE, guardBones, 'relaxed');
      guard.position.set(2.2, 0, 2.8);
      guard.position.y = computeFootGroundOffset(guard, guardBones, 0.08);
      guard.rotation.y = Math.PI - 0.35;
      hallGroup.add(guard);
    }
  }

  // --- PHASE 3B: PLAYABLE CASTLE ARMORY & SMITHY INTERIOR ---
  (() => {
    const oakMat = new THREE.MeshStandardMaterial({color: 0x3b2616, roughness: 0.84});
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, 14), highwayMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; armoryGroup.add(floor);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(13, 6.2, 14), hallStoneMat.clone());
    walls.material.side = THREE.BackSide; walls.position.y = 3.1; armoryGroup.add(walls);
    for (const bz of [-4, 0, 4]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.32, 0.34), oakMat); beam.position.set(0, 5.8, bz); armoryGroup.add(beam); }
    // Stone masonry forge hearth + rectangular chimney breast (no modern red drums or black pyramids!)
    const warmStone = (m) => { m.emissive = new THREE.Color(0x3a1d0a); m.emissiveIntensity = 0.9; return m; };
    const forgeBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 1.8), warmStone(hallStoneMat.clone())); forgeBase.position.set(-4.6, 0.52, 3.8); armoryGroup.add(forgeBase);
    const forgeChimney = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 1.5), warmStone(hallStoneMat.clone())); forgeChimney.position.set(-4.8, 3.9, 3.8); armoryGroup.add(forgeChimney);
    const forgeMantel = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.28, 1.9), oakMat); forgeMantel.position.set(-4.6, 2.25, 3.8); armoryGroup.add(forgeMantel);
    const ambLight = new THREE.PointLight(0x9bc5f2, 24, 20, 1.4); ambLight.position.set(2, 4.8, -2); armoryGroup.add(ambLight);
    instanceGltfTo(armoryGroup, chandelierGltf, [{x: 0.5, y: 4.3, z: 0}], {targetHeight: 1.3});
    instanceGltfTo(armoryGroup, table1Gltf, [{x: 0, y: 0, z: 3.5}, {x: 4.2, y: 0, z: 0.5, ry: Math.PI * 0.5}], {targetHeight: 0.80});
    instanceGltfTo(armoryGroup, wineBarrelGltf, [{x: -5.2, y: 0, z: 1.4}, {x: 4.8, y: 0, z: 4.6}], {targetHeight: 0.98});
    if (shieldGltf) instanceGltfTo(armoryGroup, shieldGltf, [{x: 1.8, y: 1.3, z: 6.7, ry: Math.PI}, {x: 3.0, y: 1.3, z: 6.7, ry: Math.PI}, {x: 4.2, y: 1.3, z: 6.7, ry: Math.PI}], {targetHeight: 0.88});
    // Master Smith Edda Ironhand (upright idle!) & Garrison Quartermaster
    const smithObj = spawnG6(armoryGroup, g6FemaleB, -2.45, 0, 3.0, {ry: 0.0, height: 1.68});
    if (smithObj) {   // spawnG6 only grounds the model; centre the pelvis on the intended spot so she stands square at the anvil
      smithObj.updateMatrixWorld(true);
      const pv = smithObj.getObjectByName('pelvis')?.getWorldPosition(new THREE.Vector3());
      if (pv) { smithObj.position.x += -2.45 - pv.x; smithObj.position.z += 3.05 - pv.z; smithObj.updateMatrixWorld(true); }
    }
    spawnG6(armoryGroup, g6SoldierM, 2.4, 0, 2.4, {ry: -0.5, height: 1.78, hideWeapon: false});

    // ---- ROUND 154: LIVING SMITHY. fire box, coals, flames, embers, smoke, forge light, hammering smith, anvil, stock on racks ----
    const U = {uTime: {value: 0}};
    const NOISE = 'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}';
    // stone fire box around the hearth top (back + cheeks) so the fire sits inside masonry, not in mid-air
    const fbMat = warmStone(hallStoneMat.clone()); fbMat.color.setHex(0xb0aaa4);
    for (const [w, h, d, x, y, z] of [[2.5, 1.25, 0.22, -4.6, 1.65, 4.62], [0.24, 1.25, 1.75, -5.82, 1.65, 3.76], [0.24, 1.25, 1.75, -3.38, 1.65, 3.76]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fbMat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; armoryGroup.add(m);
    }
    const FX = {x: -4.6, y: 1.07, z: 3.72};
    const coalMat = new THREE.ShaderMaterial({uniforms: U, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float uTime; varying vec2 vUv;' + NOISE + ' void main(){ float c=n(vUv*9.+uTime*.15)*.6+n(vUv*21.-uTime*.3)*.4; float pulse=.75+.25*sin(uTime*2.3+c*6.); float heat=smoothstep(.25,.85,c)*pulse; vec3 col=mix(vec3(.07,.015,.01),vec3(1.,.27,.04),heat); col=mix(col,vec3(1.,.78,.28),smoothstep(.78,1.,heat)); float edge=smoothstep(0.,.2,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y))); gl_FragColor=vec4(col*(.35+edge*.9),1.); }'});
    const coals = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.2), coalMat); coals.rotation.x = -Math.PI / 2; coals.position.set(FX.x, FX.y, FX.z); armoryGroup.add(coals);
    // charcoal lumps with an ember glow, instanced
    const lumpGeo = new THREE.IcosahedronGeometry(0.075, 0), lumpMat = new THREE.MeshStandardMaterial({color: 0x1b1412, emissive: 0xff4a10, emissiveIntensity: 0.85, roughness: 0.9});
    const lumps = new THREE.InstancedMesh(lumpGeo, lumpMat, 46), ld = new THREE.Object3D();
    for (let i = 0; i < 46; i++) {
      const a = (i * 2.399) % (Math.PI * 2), r = 0.15 + ((i * 37) % 100) / 100 * 0.88;
      ld.position.set(FX.x + Math.cos(a) * r, FX.y + 0.03 + ((i * 13) % 5) * 0.012, FX.z + Math.sin(a) * r * 0.58);
      ld.rotation.set(i, i * 1.7, i * 0.6); ld.scale.set(1 + (i % 3) * 0.3, 0.7 + (i % 4) * 0.15, 1 + (i % 2) * 0.4); ld.updateMatrix(); lumps.setMatrixAt(i, ld.matrix);
    }
    armoryGroup.add(lumps);
    // flames: crossed additive planes with a scrolling-noise flame shader
    const flameMats = [];
    for (let i = 0; i < 5; i++) {
      const fm = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: {uTime: U.uTime, uSeed: {value: i * 3.7}},
        vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float uTime,uSeed; varying vec2 vUv;' + NOISE + ' void main(){ float y=vUv.y, x=abs(vUv.x-.5)*2.; float t=n(vec2(vUv.x*3.+uSeed,y*4.-uTime*2.4))*.6+n(vec2(vUv.x*8.-uSeed,y*10.-uTime*3.8))*.4; float f=clamp(1.-y*1.05-x*.95+(t-.45)*1.1,0.,1.); vec3 col=mix(vec3(1.,.16,.02),vec3(1.,.82,.32),f*f); gl_FragColor=vec4(col,f*1.15); }'});
      flameMats.push(fm);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.62 + (i % 2) * 0.2, 0.78 + (i % 3) * 0.12), fm);
      pl.position.set(FX.x + ((i % 3) - 1) * 0.42, FX.y + 0.42, FX.z + ((i % 2) - 0.5) * 0.36); pl.rotation.y = i * 0.62; armoryGroup.add(pl);
    }
    // particles: embers (additive) + smoke (soft grey), custom point shader
    const mkParticles = (count, color, additive, soft) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('aSize', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      const mat = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {uColor: {value: new THREE.Color(color)}, uSoft: {value: soft}, uScale: {value: 450}},
        vertexShader: 'attribute float aSize, aAlpha; uniform float uScale; varying float vA; void main(){ vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=aSize*uScale/max(0.2,-mv.z); gl_Position=projectionMatrix*mv; }',
        fragmentShader: 'uniform vec3 uColor; uniform float uSoft; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uColor,smoothstep(1.,uSoft,d)*vA); }'});
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; armoryGroup.add(pts);
      return {geo, mat, count, life: new Float32Array(count).fill(-1), vel: new Float32Array(count * 3), max: new Float32Array(count).fill(1)};
    };
    const reduced = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const embers = mkParticles(reduced ? 40 : 110, 0xff8a2a, true, 0.2), smoke = mkParticles(reduced ? 14 : 34, 0x8e8a86, false, 0.0), sparks = mkParticles(60, 0xffd27a, true, 0.1);
    const spawnEmber = (ps, i, o) => {
      const P = ps.geo.attributes.position.array; P[i * 3] = o.x; P[i * 3 + 1] = o.y; P[i * 3 + 2] = o.z;
      ps.vel[i * 3] = o.vx; ps.vel[i * 3 + 1] = o.vy; ps.vel[i * 3 + 2] = o.vz; ps.life[i] = 0; ps.max[i] = o.life;
    };
    const stepParticles = (ps, dt, gravity, drag, sizeFn, alphaFn, emit) => {
      const P = ps.geo.attributes.position.array, S = ps.geo.attributes.aSize.array, A = ps.geo.attributes.aAlpha.array;
      for (let i = 0; i < ps.count; i++) {
        if (ps.life[i] < 0 || ps.life[i] > ps.max[i]) { if (emit(i)) { ps.life[i] = 0; } else { A[i] = 0; S[i] = 0; continue; } }
        ps.life[i] += dt; const k = ps.life[i] / ps.max[i];
        ps.vel[i * 3 + 1] += gravity * dt; const dr = Math.max(0, 1 - drag * dt);
        ps.vel[i * 3] *= dr; ps.vel[i * 3 + 2] *= dr;
        P[i * 3] += ps.vel[i * 3] * dt; P[i * 3 + 1] += ps.vel[i * 3 + 1] * dt; P[i * 3 + 2] += ps.vel[i * 3 + 2] * dt;
        S[i] = sizeFn(k); A[i] = alphaFn(k);
      }
      ps.geo.attributes.position.needsUpdate = ps.geo.attributes.aSize.needsUpdate = ps.geo.attributes.aAlpha.needsUpdate = true;
    };
    // forge light (warm, strongly flickering) + heat haze glow card behind the fire
    const forgeLight = new THREE.PointLight(0xff7a24, 70, 15, 1.5); forgeLight.position.set(FX.x + 0.2, FX.y + 0.9, FX.z - 0.5); armoryGroup.add(forgeLight);

    // anvil, quench bucket, workbench, chest, crates, torches: CC0 MegaKit props, life size
    if (SM.anvil) instanceGltfTo(armoryGroup, SM.anvil, [{x: -2.45, y: 0.22, z: 3.95, ry: Math.PI / 2}], {castShadow: true});
    if (SM.anvil) { /* the kit anvil is 0.56 m tall; stand it on a stump so the working height is ~0.9 m */ const st = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.22, 12), oakMat); st.position.set(-2.45, 0.11, 3.95); st.castShadow = true; armoryGroup.add(st); }
    if (SM.bucket_metal) instanceGltfTo(armoryGroup, SM.bucket_metal, [{x: -3.55, y: 0, z: 2.55}], {castShadow: true});
    if (SM.workbench) instanceGltfTo(armoryGroup, SM.workbench, [{x: -0.4, y: 0, z: 6.25, ry: Math.PI}], {castShadow: true});
    if (SM.chest_wood) instanceGltfTo(armoryGroup, SM.chest_wood, [{x: 5.4, y: 0, z: -1.2, ry: -Math.PI / 2}], {castShadow: true});
    if (SM.crate_wooden) instanceGltfTo(armoryGroup, SM.crate_wooden, [{x: 5.6, y: 0, z: -3.2, ry: 0.3}, {x: -5.5, y: 0, z: -3.6, ry: -0.2}], {scaleMul: 0.8, castShadow: true});
    if (SM.weaponstand) instanceGltfTo(armoryGroup, SM.weaponstand, [{x: 3.0, y: 0, z: 5.9, ry: Math.PI}, {x: 5.0, y: 0, z: 5.9, ry: Math.PI}], {castShadow: true});
    if (SM.torch_metal) instanceGltfTo(armoryGroup, SM.torch_metal, [{x: -6.3, y: 2.1, z: -2.0, ry: Math.PI / 2}, {x: 6.3, y: 2.1, z: -2.0, ry: -Math.PI / 2}]);

    // glowing work-piece on the anvil
    const blank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.06), new THREE.MeshStandardMaterial({color: 0x2a1a12, emissive: 0xff5a14, emissiveIntensity: 1.8, roughness: 0.6}));
    blank.position.set(-2.45, 0.86, 3.95); armoryGroup.add(blank);

    // hammer on the smith's right hand (steel head, oak haft)
    const hammer = new THREE.Group();
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.40, 8), oakMat); haft.position.y = 0.12; hammer.add(haft);
    const hhead = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.09), new THREE.MeshStandardMaterial({color: 0x8d9096, metalness: 0.75, roughness: 0.4})); hhead.position.y = 0.33; hammer.add(hhead);
    const handR = smithObj?.getObjectByName('wep_pos_R') ?? smithObj?.getObjectByName('palm_R');
    if (handR) { hammer.rotation.set(0, 0, 0); handR.add(hammer); }
    const bone = n => smithObj?.getObjectByName(n);
    const sm = {uR: bone('arm_upper_R'), lR: bone('arm_lower_R'), uL: bone('arm_upper_L'), lL: bone('arm_lower_L'), torso: bone('torso')};
    const dq = new THREE.Quaternion(), de = new THREE.Euler();
    const add = (b, x, y, z) => { if (!b) return; de.set(x, y, z, 'XYZ'); dq.setFromEuler(de); b.quaternion.multiply(dq); };
    let lastStrike = -1, strikeFlag = false;
    const CYCLE = 1.25;

    // stock on the walls and racks: real catalogue names and prices when signed in (authoritative /wardrobe catalogue), otherwise labelled fixture
    const stockDefs = [
      {type: 'arming_sword', gltf: SM.sword_bronze, at: [{x: -1.2, y: 1.15, z: 6.86}, {x: -0.8, y: 1.15, z: 6.86}, {x: -0.4, y: 1.15, z: 6.86}, {x: 0.0, y: 1.15, z: 6.86}], opts: {}},
      {type: 'bearded_axe', gltf: SM.axe_bronze, at: [{x: -0.8, y: 2.2, z: 6.86}, {x: 0.2, y: 2.2, z: 6.86}], opts: {}},
      {type: 'round_shield', gltf: SM.shield_wooden, at: [{x: -6.38, y: 1.5, z: 0.6, ry: Math.PI / 2}, {x: -6.38, y: 1.5, z: 1.5, ry: Math.PI / 2}], opts: {}},
      {type: 'heater_shield', gltf: shieldGltf, at: [{x: 1.8, y: 1.3, z: 6.7, ry: Math.PI}, {x: 3.0, y: 1.3, z: 6.7, ry: Math.PI}, {x: 4.2, y: 1.3, z: 6.7, ry: Math.PI}], opts: {targetHeight: 0.88}, existing: true},
    ];
    for (const d of stockDefs) if (d.gltf && !d.existing) instanceGltfTo(armoryGroup, d.gltf, d.at, {castShadow: true, ...d.opts});
    const stockPanel = document.createElement('div'); stockPanel.id = 'smithyStock'; stockPanel.className = 'sbPanel';
    stockPanel.style.cssText = 'position:fixed;left:12px;bottom:64px;z-index:9;max-width:270px;padding:8px 10px;border:1px solid #6d5a2c;border-radius:8px;background:rgba(14,16,22,.82);color:#e8dfc8;font:12px/1.35 system-ui,sans-serif;display:none';
    document.body.append(stockPanel);
    const renderStock = () => {
      const cat = new Map((authState.wardrobe?.catalogue ?? []).map(c => [c.type, c]));
      const rows = stockDefs.map(d => { const c = cat.get(d.type); const n = d.at.length; return `<div>${c?.name ?? d.type.replaceAll('_', ' ')} ×${n} · ${c ? c.price + ' gold' : 'price: sign in'}</div>`; }).join('');
      stockPanel.innerHTML = `<b>On display (${authState.wardrobe?.catalogue ? 'live catalogue prices' : 'fixture: sign in for catalogue prices'})</b>${rows}<div style="opacity:.7;margin-top:3px">Buying uses the existing wardrobe and market; the display never grants items.</div>`;
    };

    // audio: fire roar + hammer clank, only after a user gesture, off outside the smithy
    let ac = null, roar = null;
    const ensureAudio = () => {
      if (ac) return; try { ac = new (globalThis.AudioContext || globalThis.webkitAudioContext)(); } catch { return; }
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0); let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; ch[i] = last * 3.2; }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; roar = ac.createGain(); roar.gain.value = 0;
      src.connect(lp); lp.connect(roar); roar.connect(ac.destination); src.start();
    };
    addEventListener('pointerdown', ensureAudio, {once: true}); addEventListener('keydown', ensureAudio, {once: true});
    const clank = () => { if (!ac || ac.state !== 'running') return; const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(1180, ac.currentTime); o.frequency.exponentialRampToValueAtTime(640, ac.currentTime + 0.18);
      g.gain.setValueAtTime(0.09, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0008, ac.currentTime + 0.3); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.32); };

    smithyFx = {
      renderStock,
      update(dt, t, active) {
        stockPanel.style.display = active ? 'block' : 'none';
        if (stockPanel.dataset.wd !== String(!!authState.wardrobe)) { stockPanel.dataset.wd = String(!!authState.wardrobe); renderStock(); }
        if (roar) roar.gain.value += ((active ? 0.07 + 0.02 * Math.sin(t * 3.1) : 0) - roar.gain.value) * Math.min(1, dt * 3);
        if (!active) return;
        if (ac && ac.state === 'suspended') ac.resume?.();
        U.uTime.value = t;
        const px = renderer.domElement.height * 0.5; embers.mat.uniforms.uScale.value = smoke.mat.uniforms.uScale.value = sparks.mat.uniforms.uScale.value = px;
        const fl = 0.78 + 0.22 * Math.sin(t * 9.3) + 0.12 * Math.sin(t * 23.1 + 1.7) + 0.06 * Math.sin(t * 41.0);
        forgeLight.intensity = 70 * fl; forgeLight.color.setHSL(0.058 + 0.012 * Math.sin(t * 5.2), 1, 0.5);
        lumpMat.emissiveIntensity = 0.7 + 0.35 * Math.sin(t * 2.3) + 0.15 * Math.sin(t * 7.7);
        stepParticles(embers, dt, 0.35, 0.3, k => 0.045 * (1 - k * 0.5), k => (1 - k) * 0.95,
          i => { if (Math.random() > dt * 22) return false; spawnEmber(embers, i, {x: FX.x + (Math.random() - 0.5) * 1.5, y: FX.y + 0.12, z: FX.z + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 0.25, vy: 0.45 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.25, life: 1.4 + Math.random() * 2.0}); return true; });
        stepParticles(smoke, dt, 0.05, 0.4, k => 0.55 + k * 1.5, k => Math.sin(Math.min(1, k) * Math.PI) * 0.22,
          i => { if (Math.random() > dt * 7) return false; spawnEmber(smoke, i, {x: FX.x + (Math.random() - 0.5) * 0.8, y: FX.y + 1.3, z: FX.z + 0.55, vx: (Math.random() - 0.5) * 0.06, vy: 0.55 + Math.random() * 0.3, vz: 0.05, life: 3.4 + Math.random() * 1.5}); return true; });
        stepParticles(sparks, dt, -5.5, 0.6, k => 0.03 * (1 - k * 0.6), k => (1 - k),
          i => { if (!strikeFlag) return false; spawnEmber(sparks, i, {x: -2.45, y: 0.9, z: 3.95, vx: (Math.random() - 0.5) * 2.4, vy: 0.8 + Math.random() * 1.7, vz: (Math.random() - 0.5) * 2.4, life: 0.35 + Math.random() * 0.4}); return true; });
        strikeFlag = false;
        // hammering: raise, hold, strike; additive on top of the idle clip (applied after the mixer ran)
        const ph = (t % CYCLE) / CYCLE, rise = ph < 0.55 ? Math.sin((ph / 0.55) * Math.PI / 2) : (ph < 0.62 ? 1 : 0), fall = ph >= 0.55 && ph < 0.66 ? (ph - 0.55) / 0.11 : (ph >= 0.66 ? 1 : 0);
        const up = ph < 0.55 ? rise : (ph < 0.62 ? 1 - (ph - 0.55) / 0.07 : 0);
        add(sm.uR, -0.35 - 1.25 * up, 0, 0); add(sm.lR, -0.55 - 0.85 * up, 0, 0);
        add(sm.torso, 0.10 + 0.14 * (1 - up) * fall, 0, 0);
        add(sm.uL, -0.78, 0.22, 0.38); add(sm.lL, -0.96, 0, 0);
        if (ph >= 0.62 && lastStrike !== Math.floor(t / CYCLE)) { lastStrike = Math.floor(t / CYCLE); strikeFlag = true; clank(); blank.material.emissiveIntensity = 2.8; }
        blank.material.emissiveIntensity += (1.8 - blank.material.emissiveIntensity) * Math.min(1, dt * 4);
      },
    };
    renderStock();
  })();

  // --- PHASE 3C: PLAYABLE COURTYARD STABLES & GARRISON TAPROOM ---
  (() => {
    const timberMat = new THREE.MeshStandardMaterial({color: 0x432b18, roughness: 0.86});
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 15), meadowMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; stablesGroup.add(floor);
    const stWallMat = hallStoneMat.clone(); stWallMat.side = THREE.BackSide;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(14, 5.8, 15), stWallMat); walls.position.y = 2.9; stablesGroup.add(walls);
    for (const bz of [-4.5, 0, 4.5]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.30, 0.32), timberMat); beam.position.set(0, 5.4, bz); stablesGroup.add(beam); }
    for (const sx of [-2.4, 1.2]) { const part = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.6, 4.2), timberMat); part.position.set(sx, 0.8, 4.6); stablesGroup.add(part); }
    if (horseRoot) {
      const placeStallHorse = (hx, hz, ry) => {
        const h = horseRoot.clone(true);
        h.position.set(0, 0, 0); h.rotation.set(0, ry, 0); h.updateMatrixWorld(true);
        const hb = new THREE.Box3().setFromObject(h);
        h.position.set(hx, -hb.min.y, hz);
        stablesGroup.add(h);
      };
      placeStallHorse(-4.2, 4.5, -0.15);
      placeStallHorse(-0.6, 4.6, 0.10);
    }
    instanceGltfTo(stablesGroup, table1Gltf, [{x: 3.6, y: 0, z: 1.2}, {x: 3.6, y: 0, z: -2.4}], {targetHeight: 0.78});
    instanceGltfTo(stablesGroup, benchGltf, [{x: 3.6, y: 0, z: 2.1}, {x: 3.6, y: 0, z: 0.3}], {targetHeight: 0.48});
    instanceGltfTo(stablesGroup, wineBarrelGltf, [{x: 5.6, y: 0, z: 4.8}, {x: 5.6, y: 0, z: 3.5}], {targetHeight: 1.04});
    instanceGltfTo(stablesGroup, gobletGltf, [{x: 3.4, y: 0.78, z: 1.2}, {x: 3.9, y: 0.78, z: -2.4}], {targetHeight: 0.19});
    instanceGltfTo(stablesGroup, jugGltf, [{x: 3.8, y: 0.78, z: 1.25}], {targetHeight: 0.27});
    addBrazier(stablesGroup, 0.4, 0.0, -0.5, 38);
    const fill = new THREE.PointLight(0xffc278, 28, 22, 1.4); fill.position.set(2.5, 4.5, 1.0); stablesGroup.add(fill);
    // Stablemaster Bram Cooper & Inn Guest (upright idle!)
    spawnG6(stablesGroup, g6MaleB,  -1.8, 0, 1.8, {ry: 0.2, height: 1.75});
    spawnG6(stablesGroup, g6FemaleA, 2.4, 0, 1.2, {ry: -1.3, height: 1.68});
  })();

  // --- LIGHTING MOOD ---
  const applyMood = idx => {
    const m = MOODS[idx % MOODS.length]; moodIdx = idx % MOODS.length;
    skyUniforms.uZenith.value.setHex(m.zenith); skyUniforms.uHorizon.value.setHex(m.horizon); waterUniforms.uSky.value.setHex(m.horizon); waterUniforms.uNight.value = Math.min(1, m.fireMult / 1.2); waterUniforms.uSunDir.value.set(...m.sunPos).normalize(); waterUniforms.uSunCol.value.setHex(m.sun);
    scene.background.setHex(m.fog); scene.fog.color.setHex(m.fog); scene.fog.density = m.fogDensity;
    hemi.color.setHex(m.hemiSky); hemi.groundColor.setHex(m.hemiGround); hemi.intensity = m.hemiInt;
    sun.color.setHex(m.sun); sun.intensity = m.sunInt; sun.position.set(...m.sunPos);
    rim.color.setHex(m.rim); rim.intensity = m.rimInt; renderer.toneMappingExposure = m.exp;
    for (const f of flickerLights) f.pt.intensity = f.base * m.fireMult;
    $('moodBtn').textContent = 'Light: ' + m.label;
  };
  applyMood(0);

  // --- COLLISION HELPER FOR CONTINUOUS WALKABLE CASTLE FORTRESS ---
  function tryMovePlayer(nx, nz) {
    const r = mounted ? 0.58 : 0.36;
    const blocked = (tx, tz) => castleColliders.some(c => tx + r > c.minX && tx - r < c.maxX && tz + r > c.minZ && tz - r < c.maxZ);
    if (!blocked(nx, nz)) { player.x = nx; player.z = nz; return; }
    if (!blocked(nx, player.z)) { player.x = nx; return; }
    if (!blocked(player.x, nz)) { player.z = nz; }
  }

  let mountBlend = 1, horsePitch = 0, mountAnim = null;
  const _ikFoot = new THREE.Vector3();
  const solveRiderMountedLegIK = (root, b, hRig, weight = 1) => {
    if (!root || !b || !hRig) return;
    root.updateMatrixWorld(true);
    const rq = new THREE.Quaternion(); root.getWorldQuaternion(rq);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rq), left = new THREE.Vector3(1, 0, 0).applyQuaternion(rq);
    const seat = new THREE.Vector3(); (hRig.saddleAnchor ?? hRig.root).getWorldPosition(seat);
    for (const [side, sgn] of [['L', 1], ['R', -1]]) {
      const hip = b['leg_upper_' + side].bone, knee = b['leg_lower_' + side].bone, foot = b['foot_' + side].bone;
      let anchor = null, best = -1e9;
      for (const a of hRig.stirrupAnchors) { const p = new THREE.Vector3(); a.getWorldPosition(p); const s = p.clone().sub(seat).dot(left) * sgn; if (s > best) { best = s; anchor = p; } }
      const hp = new THREE.Vector3(); hip.getWorldPosition(hp);
      const target = (anchor ?? hp.clone().addScaledVector(left, sgn * 0.4).add(new THREE.Vector3(0, -0.5, 0)))
        .clone().add(new THREE.Vector3(0, 0.085, 0)).addScaledVector(fwd, -0.045);
      const pole = hp.clone().addScaledVector(left, sgn * 1.0).addScaledVector(fwd, 0.55).add(new THREE.Vector3(0, 0.12, 0));
      if (weight < 1) { foot.getWorldPosition(_ikFoot); target.lerpVectors(_ikFoot, target, weight); }
      solveLegIK(hip, knee, foot, target, pole);
      const entry = b['foot_' + side];
      if (entry.restRootQ) {
        const desired = rq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.32)).multiply(entry.restRootQ);
        const pq = new THREE.Quaternion(); foot.parent.getWorldQuaternion(pq);
        foot.quaternion.copy(pq.invert().multiply(desired)); foot.updateMatrixWorld(true);
      }
    }
  };
  const mountedLegIK = (weight = 1) => solveRiderMountedLegIK(knightRoot, knightBones, playerHorseRig, weight);

  function syncMount() {
    $('mountBtn').textContent = mounted ? 'Dismount (M)' : 'Mount (M)';
    if (!knightRoot || !horseRoot) return;
    const hGround = player.z <= 0.6 && Math.abs(player.x) <= 50 ? 0.01 : groundHeight(horse.x, horse.z) + 0.02;
    horseRoot.position.set(horse.x, horseGroundY + hGround + (mounted ? horseBob : 0), horse.z);
    horseRoot.rotation.set(mounted ? horsePitch : 0, horse.yaw, mounted ? horseRoll : 0); horseRoot.updateMatrixWorld(true);
    if (mounted) {
      player.x = horse.x; player.z = horse.z; player.yaw = horse.yaw;
      setWalking(false); knightMixer?.stopAllAction();
      playerGear?.setMountedGear(true);
      applyKnightPose(THREE, knightBones, 'mounted');
      const seatPos = new THREE.Vector3();
      if (saddleAnchor) saddleAnchor.getWorldPosition(seatPos); else seatPos.set(horse.x, horseGroundY + 1.46, horse.z);
      knightRoot.rotation.order = 'YXZ'; knightRoot.rotation.set(horsePitch * 0.5, horse.yaw, horseRoll);
      knightRoot.position.copy(seatPos); knightRoot.updateMatrixWorld(true);
      if (knightBones?.pelvis?.bone) {
        const pw = new THREE.Vector3(); knightBones.pelvis.bone.getWorldPosition(pw);
        knightRoot.position.x += seatPos.x - pw.x;
        knightRoot.position.y += (seatPos.y + 0.075) - pw.y;
        knightRoot.position.z += seatPos.z - pw.z;
      }
      if (mountBlend < 1) {   // ROUND 152: mount / dismount: step from the horse's left side, hop over the saddle, legs settle into the irons
        const e = mountBlend * mountBlend * (3 - 2 * mountBlend), fin = knightRoot.position.clone();
        const sx = horse.x + Math.cos(horse.yaw) * 1.05, sz = horse.z - Math.sin(horse.yaw) * 1.05;
        const gy = knightGroundY + (sz <= 0.6 && Math.abs(sx) <= 50 ? 0.02 : groundHeight(sx, sz) + 0.03);
        knightRoot.position.set(sx + (fin.x - sx) * e, gy + (fin.y - gy) * e + Math.sin(Math.PI * e) * 0.4, sz + (fin.z - sz) * e);
        knightRoot.updateMatrixWorld(true);
      }
      mountedLegIK(mountBlend < 1 ? Math.max(0, Math.min(1, (mountBlend * mountBlend * (3 - 2 * mountBlend) - 0.3) / 0.7)) : 1);
    } else {
      playerGear?.setMountedGear(false);
      if (!walking) applyKnightPose(THREE, knightBones, 'relaxed');
      const pGround = player.z <= 0.6 && Math.abs(player.x) <= 50 ? 0.02 : groundHeight(player.x, player.z) + 0.03;
      knightRoot.position.set(player.x, knightGroundY + pGround, player.z);
      knightRoot.rotation.set(0, player.yaw, 0);
    }
    const surf = roadSurfaceAt(player.x, player.z);
    const rc = $('roadChip'); if (rc) rc.textContent = surf.label;
  }

  const showZone = z => {
    activeZone = z;
    extGroup.visible = z === 'exterior';
    hallGroup.visible = z === 'hall';
    armoryGroup.visible = z === 'armory';
    stablesGroup.visible = z === 'stables';
  };

  const setPreset = name => {
    activeCam = name; $('npcDialog')?.classList.remove('open'); forceWalk = false;
    for (const b of document.querySelectorAll('#viewBtns button')) b.classList.toggle('active', b.dataset.cam === name);
    if (name === 'great-hall') {
      showZone('hall');
      camera.position.set(0.2, 2.55, -8.2); camera.lookAt(0, 2.35, 9.2);
      $('zoneLabel').textContent = 'Gothic Great Hall (Unhelmeted Lord, Steward & Guests · Armored Guards)';
    } else if (name === 'armory') {
      showZone('armory');
      camera.position.set(0.6, 2.25, -5.2); camera.lookAt(-1.2, 1.45, 4.2);
      $('zoneLabel').textContent = 'Castle Armory & Smithy (Master Smith Edda Ironhand · Forge & Racks)';
    } else if (name === 'stables') {
      showZone('stables');
      camera.position.set(0.2, 2.3, -5.6); camera.lookAt(0.4, 1.35, 3.8);
      $('zoneLabel').textContent = 'Courtyard Stables & Garrison Inn (Stablemaster Bram Cooper)';
    } else {
      showZone('exterior');
      // Restore road staging when viewing road/knight presets after visiting inner courtyard
      if (name !== 'courtyard' && player.z < 2.0) {
        player.x = 0; player.z = 22.0; player.yaw = Math.PI;
        horse.x = -2.4; horse.z = 21.0; horse.yaw = Math.PI;
      }
      if (name === 'mounted' || name.startsWith('mounted-')) { mounted = true; syncMount(); }
      // ROUND 152: a dismounted knight used to stand inside the horse (player.x tracks horse.x while mounted); step clear to its left.
      if (/^knight-/.test(name) && (mounted || Math.abs(player.x - horse.x) < 1.5)) { mounted = false; player.x = horse.x + 2.4; player.z = horse.z; player.yaw = Math.PI; }
      if (name === 'knight-side' || name === 'knight-walk') { mounted = false; syncMount(); }
      if (name === 'knight-walk') forceWalk = true;
      if (name === 'knight-side')    { camera.position.set(player.x + 2.8, 1.25, player.z - 0.4); camera.lookAt(player.x, 1.0, player.z); $('zoneLabel').textContent = 'Knight Side Profile (Conformed Surcoat, Scabbard & Sword)'; }
      if (name === 'knight-walk')    { camera.position.set(player.x + 2.9, 1.25, player.z - 0.4); camera.lookAt(player.x, 1.0, player.z); $('zoneLabel').textContent = 'Knight Walking (Draped Split Surcoat)'; }
      if (name === 'mounted-left')   { camera.position.set(player.x + 3.35, 1.62, player.z - 0.1); camera.lookAt(player.x, 1.34, player.z); $('zoneLabel').textContent = 'Mounted Left (Stirrup IK, Sheathed Sword & Reins)'; }
      if (name === 'mounted-right')  { camera.position.set(player.x - 3.35, 1.62, player.z - 0.1); camera.lookAt(player.x, 1.34, player.z); $('zoneLabel').textContent = 'Mounted Right (Upright Enarme Shield & Stirrup IK)'; }
      if (name === 'mounted-front')  { camera.position.set(player.x - 0.55, 1.72, player.z - 3.75); camera.lookAt(player.x, 1.36, player.z); $('zoneLabel').textContent = 'Mounted Front (Snug Bridle, Both Legs Outside Horse)'; }
      if (name === 'knight-front')   { mounted = false; syncMount(); camera.position.set(player.x, 1.38, player.z - 3.6); camera.lookAt(player.x, 1.08, player.z); $('zoneLabel').textContent = 'Knight Front (Matte Cloth, Fitted Belt, Sword & Shield)'; }
      if (name === 'knight-rear')    { mounted = false; syncMount(); camera.position.set(player.x, 1.48, player.z + 3.8); camera.lookAt(player.x, 1.08, player.z); $('zoneLabel').textContent = 'Knight Rear (Split Surcoat & Plate)'; }
      if (name === 'knight-closeup') { mounted = false; syncMount(); camera.position.set(player.x + 0.45, 1.56, player.z - 1.95); camera.lookAt(player.x, 1.26, player.z); $('zoneLabel').textContent = 'Knight Close-Up (Woven Heraldry, Fitted Belt & Steel)'; }
      if (name === 'mounted')        { camera.position.set(player.x + 3.7, 2.05, player.z + 2.8); camera.lookAt(player.x, 1.40, player.z); $('zoneLabel').textContent = 'Mounted Warhorse (Stirrup IK, Draped Caparison & Reins)'; }
      if (name === 'approach')       { mounted = false; syncMount(); camera.position.set(3.2, 3.8, 28.5); camera.lookAt(0, 5.2, -4.0); $('zoneLabel').textContent = 'Royal Paved Highway & Canonical Castle Delmont Fortress'; }
      if (name === 'river-bridge')   { camera.position.set(12.2, 4.9, 45.2); camera.lookAt(0, 0.9, 35.2); $('zoneLabel').textContent = 'Weathered Stone Bridge, Batched Iron Lanterns & Forest'; }
      if (name === 'courtyard') {
        mounted = false; player.x = 0.0; player.z = -9.5; player.yaw = Math.PI; syncMount();
        camera.position.set(-4.6, 3.2, -4.2); camera.lookAt(1.2, 2.6, -24.0);
        $('zoneLabel').textContent = 'Walkable Inner Courtyard (Keep, Stables, Smithy & Inhabitants)';
      }
    }
    toast(`View: ${name}`);
  };
  setZoneView = setPreset;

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
  for (const tb of document.querySelectorAll('.sbTouchPad button')) {
    const k = tb.dataset.mv;
    tb.addEventListener('pointerdown', e => { e.preventDefault(); keys[k] = true; activeCam = 'free'; });
    tb.addEventListener('pointerup', () => { keys[k] = false; });
    tb.addEventListener('pointerleave', () => { keys[k] = false; });
  }
  const toggleMount = () => {
    if (mountAnim || activeZone !== 'exterior') return;
    mountAnim = {dir: mounted ? -1 : 1, t: 0};
    if (!mounted) { mounted = true; mountBlend = 0; }
  };
  $('mountBtn').onclick = toggleMount;
  $('moodBtn').onclick = () => applyMood(moodIdx + 1);
  $('talkBtn').onclick = () => openInteraction();
  $('npcClose').onclick = () => $('npcDialog')?.classList.remove('open');

  const KEY_CAM = {Digit1: 'knight-front', Digit2: 'knight-rear', Digit3: 'knight-closeup', Digit4: 'mounted', Digit5: 'approach', Digit6: 'river-bridge', Digit7: 'courtyard', Digit8: 'great-hall', Digit9: 'armory', Digit0: 'stables'};
  addEventListener('keydown', e => {
    if (KEY_CAM[e.code]) setPreset(KEY_CAM[e.code]);
    if (e.code === 'KeyM') toggleMount();
    if (e.code === 'KeyC') keys.walk = true;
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
    if (e.code === 'KeyC') keys.walk = false;
  });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  // --- ROUND 159: REMOTE PLAYERS / TWO VISIBLE RIDERS (window.__showcaseMultiplayer) ---
  // Matches Clive's live showcase-3d-entry.js & live-peers.js contract byte-for-byte:
  //   me() -> {zone, x, z, yaw, mounted, horse: [hx, hz, hyaw]}
  //   place({zone?, x, z, yaw}) -> repositions local player cleanly on arrival slot / snap-back
  //   join(id, name, look) -> {update(pose), dress(look), remove()}
  //   list() -> active remote rider diagnostics
  const ZONE_GROUPS = {exterior: extGroup, hall: hallGroup, armory: armoryGroup, stables: stablesGroup};
  const remotePeers = new Map();
  const pendingPeers = new Map();
  let knightRetryPromise = null;
  const ensureKnightTemplate = () => {
    if (cleanKnightTemplate) return Promise.resolve(cleanKnightTemplate);
    if (knightRetryPromise) return knightRetryPromise;
    knightRetryPromise = loadUrl(BENCH_BASE + 'delmont_knight_realistic.glb').then(gltf => {
      if (!gltf?.scene) return null;
      const root = gltf.scene;
      const kb = new THREE.Box3().setFromObject(root);
      root.scale.multiplyScalar(1.86 / Math.max(0.1, kb.getSize(new THREE.Vector3()).y));
      tuneKnightMaterials(root);
      const bones = captureRigPose(root);
      const LEG_STRETCH = 1.14;
      for (const side of ['L', 'R']) {
        bones['leg_upper_' + side]?.bone.scale.setScalar(LEG_STRETCH);
        bones['foot_' + side]?.bone.scale.setScalar(1 / LEG_STRETCH);
      }
      root.updateMatrixWorld(true);
      cleanKnightTemplate = cloneSkeleton(root);
      reconcilePendingPeers();
      return cleanKnightTemplate;
    }).catch(() => null).finally(() => { knightRetryPromise = null; });
    return knightRetryPromise;
  };
  const reconcilePendingPeers = () => {
    if (!cleanKnightTemplate || !pendingPeers.size) return 0;
    let materialized = 0;
    for (const [pid, pend] of [...pendingPeers.entries()]) {
      if (pend.removed) { pendingPeers.delete(pid); continue; }
      pendingPeers.delete(pid);
      const real = spawnRemotePeer(pend.id, pend.name, pend.look);
      pend.delegate = real;
      if (pend.lastPose) real.update(pend.lastPose);
      materialized++;
    }
    return materialized;
  };
  const createNameSprite = (text, accent = '#c7a14d') => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, 512, 96);
    c.font = '600 32px Georgia, "Times New Roman", serif';
    const tw = Math.min(460, c.measureText(text).width + 44), x0 = (512 - tw) / 2;
    c.fillStyle = 'rgba(13, 18, 28, 0.78)';
    c.beginPath(); c.roundRect(x0, 18, tw, 58, 12); c.fill();
    c.strokeStyle = accent; c.lineWidth = 2.5;
    c.beginPath(); c.roundRect(x0 + 1, 19, tw - 2, 56, 11); c.stroke();
    c.fillStyle = '#eee6d4'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 256, 48, 444);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({map: tex, transparent: true, opacity: 0.88, depthWrite: false, depthTest: false});
    const sp = new THREE.Sprite(mat); sp.scale.set(1.52, 0.29, 1); sp.renderOrder = 20;
    return {sprite: sp, tex, mat};
  };

  const spawnRemotePeer = (id, name, look = {}) => {
    if (remotePeers.has(id)) remotePeers.get(id).remove();
    if (pendingPeers.has(id)) { pendingPeers.get(id).removed = true; pendingPeers.delete(id); }
    if (!cleanKnightTemplate) {
      // ROUND 169 (Rowan #8020739316): Early-join guard — never return an invisible no-op!
      // Buffer latest pose & look, retry template load once, and materialize automatically on model ready.
      const pend = {id, name: String(name || id), look, lastPose: null, delegate: null, removed: false};
      pendingPeers.set(id, pend);
      ensureKnightTemplate();
      return {
        update(pose) { if (pend.removed) return; if (pend.delegate) pend.delegate.update(pose); else pend.lastPose = pose; },
        dress(nextLook) { if (pend.removed) return; pend.look = nextLook; if (pend.delegate) pend.delegate.dress(nextLook); },
        remove() { pend.removed = true; pendingPeers.delete(id); pend.delegate?.remove?.(); },
      };
    }
    const style = heraldryToClothStyle(look, id, name);
    const kRoot = cloneSkeleton(cleanKnightTemplate);
    tuneKnightMaterials(kRoot);
    const kBones = captureRigPose(kRoot);
    const tabard = buildDrapedTabard(kRoot, kBones, style);
    const gear = attachWeapons(kRoot, kBones, style);
    gear.setGearVisibility(computeRemoteGearVisibility(look?.worn));
    applyKnightPose(THREE, kBones, 'relaxed');
    const kGroundY = computeFootGroundOffset(kRoot, kBones, 0.08);
    let kMixer = null, kWalk = null;
    if (knightGltf?.animations?.length) {
      kMixer = new THREE.AnimationMixer(kRoot);
      const walkClip = knightGltf.animations.find(a => /walk/i.test(a.name)) ?? knightGltf.animations[knightGltf.animations.length - 1];
      kWalk = kMixer.clipAction(walkClip);
      mixers.push(kMixer);
    }
    let hRig = null;
    if (cleanHorseTemplate) {
      const hRoot = cloneSkeleton(cleanHorseTemplate);
      hRig = extractHorseRig(hRoot);
      applyHorseHeraldry(hRig, style);
      hRoot.position.set(player.x + 2.5, horseGroundY, player.z);
      extGroup.add(hRoot);
    }
    const badge = createNameSprite(String(name || id), style.charge || '#c7a14d');
    const group = new THREE.Group(); group.name = 'remote_peer_' + id;
    group.add(kRoot); group.add(badge.sprite);
    extGroup.add(group);

    const peer = {
      id, name: String(name || id), style, look,
      group, kRoot, kBones, kGroundY, kMixer, kWalk, tabard, gear, hRig, badge,
      zone: 'exterior', mounted: false, walking: false, initialized: false,
      x: player.x + 2.2, z: player.z, yaw: Math.PI,
      tx: player.x + 2.2, tz: player.z, tyaw: Math.PI,
      hx: player.x + 4.0, hz: player.z, hyaw: Math.PI,
      speed: 0, turnVel: 0, gaitMode: 'idle',
      mountBlend: 1, mountAnim: null, bob: 0, pitch: 0, roll: 0,
      lastPoseTime: null, removed: false,
      setWalking(on, scale = 1) {
        if (!kMixer || !kWalk) return;
        if (on) { if (!peer.walking) { kWalk.reset().play(); peer.walking = true; } kWalk.timeScale = scale; }
        else if (peer.walking) { kMixer.stopAllAction(); peer.walking = false; applyKnightPose(THREE, kBones, 'relaxed'); }
      },
      attachToZone(z) {
        const target = ZONE_GROUPS[z] ?? extGroup;
        if (group.parent !== target) target.add(group);
        if (hRig) hRig.root.visible = z === 'exterior' && activeZone === 'exterior';
      },
      syncPose() {
        const inExt = peer.zone === 'exterior';
        const showHorse = inExt && hRig;
        if (hRig) {
          const hy = peer.hz <= 0.6 && Math.abs(peer.hx) <= 50 ? 0.01 : groundHeight(peer.hx, peer.hz) + 0.02;
          hRig.root.visible = inExt;
          hRig.root.position.set(peer.hx, horseGroundY + hy + (peer.mounted ? peer.bob : 0), peer.hz);
          hRig.root.rotation.set(peer.mounted ? peer.pitch : 0, peer.hyaw, peer.mounted ? peer.roll : 0);
          hRig.root.updateMatrixWorld(true);
        }
        if (peer.mounted && showHorse) {
          peer.setWalking(false); kMixer?.stopAllAction();
          gear.setMountedGear(true);
          applyKnightPose(THREE, kBones, 'mounted');
          const seatPos = new THREE.Vector3();
          if (hRig.saddleAnchor) hRig.saddleAnchor.getWorldPosition(seatPos); else seatPos.set(peer.hx, horseGroundY + 1.46, peer.hz);
          kRoot.rotation.order = 'YXZ'; kRoot.rotation.set(peer.pitch * 0.5, peer.hyaw, peer.roll);
          kRoot.position.copy(seatPos); kRoot.updateMatrixWorld(true);
          if (kBones?.pelvis?.bone) {
            const pw = new THREE.Vector3(); kBones.pelvis.bone.getWorldPosition(pw);
            kRoot.position.x += seatPos.x - pw.x;
            kRoot.position.y += (seatPos.y + 0.075) - pw.y;
            kRoot.position.z += seatPos.z - pw.z;
          }
          if (peer.mountBlend < 1) {
            const e = peer.mountBlend * peer.mountBlend * (3 - 2 * peer.mountBlend), fin = kRoot.position.clone();
            const sx = peer.hx + Math.cos(peer.hyaw) * 1.05, sz = peer.hz - Math.sin(peer.hyaw) * 1.05;
            const gy = kGroundY + (sz <= 0.6 && Math.abs(sx) <= 50 ? 0.02 : groundHeight(sx, sz) + 0.03);
            kRoot.position.set(sx + (fin.x - sx) * e, gy + (fin.y - gy) * e + Math.sin(Math.PI * e) * 0.4, sz + (fin.z - sz) * e);
            kRoot.updateMatrixWorld(true);
          }
          solveRiderMountedLegIK(kRoot, kBones, hRig, peer.mountBlend < 1 ? Math.max(0, Math.min(1, (peer.mountBlend * peer.mountBlend * (3 - 2 * peer.mountBlend) - 0.3) / 0.7)) : 1);
          const hpM = new THREE.Vector3();
          if (kBones?.head?.bone) { kBones.head.bone.getWorldPosition(hpM); badge.sprite.position.set(hpM.x, hpM.y + 0.42, hpM.z); }
          else badge.sprite.position.set(kRoot.position.x, kRoot.position.y + 1.38, kRoot.position.z);
        } else {
          gear.setMountedGear(false);
          if (!peer.walking) applyKnightPose(THREE, kBones, 'relaxed');
          const pGround = !inExt ? 0 : (peer.z <= 0.6 && Math.abs(peer.x) <= 50 ? 0.02 : groundHeight(peer.x, peer.z) + 0.03);
          kRoot.position.set(peer.x, kGroundY + pGround, peer.z);
          kRoot.rotation.set(0, peer.yaw, 0);
          kRoot.updateMatrixWorld(true);
          const hpF = new THREE.Vector3();
          if (kBones?.head?.bone) { kBones.head.bone.getWorldPosition(hpF); badge.sprite.position.set(hpF.x, hpF.y + 0.42, hpF.z); }
          else badge.sprite.position.set(peer.x, kGroundY + pGround + 2.08, peer.z);
        }
      },
      update(pose = {}) {
        if (peer.removed || !pose) return;
        const nextZone = ZONE_GROUPS[pose.zone] ? pose.zone : peer.zone;
        const nx = Number.isFinite(pose.x) ? pose.x : peer.tx;
        const nz = Number.isFinite(pose.z) ? pose.z : peer.tz;
        const nyaw = Number.isFinite(pose.yaw) ? pose.yaw : peer.tyaw;
        const nextMounted = nextZone === 'exterior' && Boolean(pose.mounted);
        const dist = Math.hypot(nx - peer.x, nz - peer.z);
        const snap = !peer.initialized || nextZone !== peer.zone || dist > 10;
        const now = simT;
        let spd = Number.isFinite(pose.speed) ? pose.speed : (Number.isFinite(pose.pace) ? pose.pace : null);
        if (spd === null) {
          const dtPose = peer.lastPoseTime !== null ? Math.max(0.016, now - peer.lastPoseTime) : 0.1;
          spd = snap ? 0 : dist / dtPose;
        }
        peer.lastPoseTime = now;
        peer.speed = Math.max(0, spd);
        if (nextZone !== peer.zone) { peer.zone = nextZone; peer.attachToZone(nextZone); }
        if (snap) {
          peer.x = peer.tx = nx; peer.z = peer.tz = nz; peer.yaw = peer.tyaw = nyaw;
          peer.mounted = nextMounted; peer.mountAnim = null; peer.mountBlend = 1;
          if (Array.isArray(pose.horse) && pose.horse.length >= 3) { peer.hx = pose.horse[0]; peer.hz = pose.horse[1]; peer.hyaw = pose.horse[2]; }
          else { peer.hx = nextMounted ? nx : nx - Math.cos(nyaw) * 2.2; peer.hz = nextMounted ? nz : nz + Math.sin(nyaw) * 2.2; peer.hyaw = nyaw; }
          peer.initialized = true;
        } else {
          peer.tx = nx; peer.tz = nz; peer.tyaw = nyaw;
          const targetMounted = peer.mountAnim ? (peer.mountAnim.dir > 0) : peer.mounted;
          if (nextMounted !== targetMounted) {
            if (nextMounted) {
              peer.mounted = true; peer.mountAnim = {dir: 1, t: 0}; peer.mountBlend = 0;
            } else {
              peer.mountAnim = {dir: -1, t: 0}; peer.mountBlend = 1;
            }
          }
          if (Array.isArray(pose.horse) && pose.horse.length >= 3 && !nextMounted) {
            peer.hx = pose.horse[0]; peer.hz = pose.horse[1]; peer.hyaw = pose.horse[2];
          }
        }
        peer.syncPose();
      },
      dress(nextLook = {}) {
        if (peer.removed) return;
        peer.look = nextLook;
        peer.style = heraldryToClothStyle(nextLook, peer.id, peer.name);
        tabard?.recolor?.(peer.style);
        gear?.tintShield?.(peer.style);
        gear?.setGearVisibility?.(computeRemoteGearVisibility(nextLook?.worn));
        applyHorseHeraldry(hRig, peer.style);
      },
      remove() {
        if (peer.removed) return;
        peer.removed = true;
        remotePeers.delete(id);
        if (kMixer) { kMixer.stopAllAction(); const ix = mixers.indexOf(kMixer); if (ix >= 0) mixers.splice(ix, 1); }
        group.parent?.remove(group);
        if (hRig) hRig.root.parent?.remove(hRig.root);
        badge.tex.dispose(); badge.mat.dispose();
        tabard?.cloth?.material?.map?.dispose?.(); tabard?.cloth?.material?.bumpMap?.dispose?.();
      },
    };
    remotePeers.set(id, peer);
    peer.syncPose();
    return {update: p => peer.update(p), dress: l => peer.dress(l), remove: () => peer.remove()};
  };

  const stepRemotePeers = (dt, t) => {
    for (const peer of remotePeers.values()) {
      const k = Math.min(1, dt * 12);
      const prevYaw = peer.yaw;
      peer.x += (peer.tx - peer.x) * k;
      peer.z += (peer.tz - peer.z) * k;
      let dyaw = peer.tyaw - peer.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      peer.yaw += dyaw * Math.min(1, dt * 12);
      peer.turnVel = (peer.yaw - prevYaw) / Math.max(dt, 1e-3);
      if (peer.mounted && !peer.mountAnim) { peer.hx = peer.x; peer.hz = peer.z; peer.hyaw = peer.yaw; }
      if (peer.mountAnim) {
        peer.mountAnim.t += dt / 1.1;
        const u = Math.min(1, peer.mountAnim.t);
        peer.mountBlend = peer.mountAnim.dir > 0 ? u : 1 - u;
        if (u >= 1) {
          if (peer.mountAnim.dir < 0) {
            peer.mounted = false;
            if (peer.hRig) { peer.hRig.gait.amp = 0; for (const leg of peer.hRig.legs) leg.bones.forEach((b, i) => b.quaternion.copy(leg.rest[i])); }
            peer.bob = 0; peer.pitch = 0; peer.roll = 0;
          }
          peer.mountBlend = 1; peer.mountAnim = null;
        }
      }
      const gInfo = classifyRemoteGait(peer.speed, peer.mounted);
      peer.gaitMode = peer.mountAnim ? 'idle' : gInfo.mode;
      if (peer.mounted && peer.hRig) {
        const body = tickHorseRigGait(peer.hRig, dt, peer.gaitMode, peer.turnVel);
        peer.bob = body.bob; peer.pitch = body.pitch;
        peer.roll = Math.max(-0.07, Math.min(0.07, -peer.hRig.gait.turn * (peer.gaitMode === 'gallop' ? 0.045 : 0.03))) + (peer.gaitMode === 'idle' ? 0 : Math.sin(peer.hRig.gait.phase * Math.PI * 2) * 0.006);
      } else {
        if (peer.hRig) tickHorseRigGait(peer.hRig, dt, 'idle', 0);
        peer.setWalking(gInfo.walkScale > 0, gInfo.walkScale);
      }
      peer.syncPose();
      if (peer.tabard?.cloth) updateClothSway(peer.tabard.cloth, t, peer.speed > 0.35 ? (peer.mounted ? 0.013 : 0.010) : 0.0025);
      // Subtle distance-fading nameplate (visible 3..26m, fades 26..44m)
      const camDist = camera.position.distanceTo(peer.badge.sprite.position);
      const vis = peer.zone === activeZone && camDist < 45;
      peer.badge.sprite.visible = vis;
      if (vis) peer.badge.mat.opacity = 0.88 * Math.max(0, Math.min(1, (44 - camDist) / 18));
    }
  };

  dressPlayer = () => {
    const look = authState.look; if (!look) return;
    ownStyle = heraldryToClothStyle(look, look.id ?? '', authState.playerName);
    playerTabard?.recolor?.(ownStyle); playerGear?.tintShield?.(ownStyle); playerGear?.setGearVisibility?.(computeRemoteGearVisibility(look.worn));
    applyHorseHeraldry(playerHorseRig, ownStyle);
  };
  dressPlayer();
  globalThis.__showcaseMultiplayer = {
    me: () => ({zone: activeZone, x: player.x, z: player.z, yaw: player.yaw, mounted: mounted && !(mountAnim?.dir < 0), /* others see you begin to dismount, not only the end of it */ horse: [horse.x, horse.z, horse.yaw]}),
    place: p => {
      if (!p) return;
      if (p.zone && ZONE_GROUPS[p.zone] && p.zone !== activeZone) showZone(p.zone);
      if (Number.isFinite(p.x)) player.x = p.x;
      if (Number.isFinite(p.z)) player.z = p.z;
      if (Number.isFinite(p.yaw)) player.yaw = p.yaw;
      if (mounted) { horse.x = player.x; horse.z = player.z; horse.yaw = player.yaw; }
      syncMount();
    },
    join: (id, name, look = {}) => spawnRemotePeer(id, name, look),
    reconcilePending: () => reconcilePendingPeers(),
    redress: () => fetchAuthContext(),
    own: () => ({name: authState.playerName, house: ownStyle?.houseKey ?? null, field: ownStyle?.field ?? null, band: ownStyle?.band ?? null, shape: ownStyle?.shape ?? null}),
    list: () => [
      ...[...remotePeers.values()].map(p => ({id: p.id, name: p.name, ready: true, zone: p.zone, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(2), mounted: p.mounted, gait: p.gaitMode, speed: +p.speed.toFixed(2), house: p.style.houseKey})),
      ...[...pendingPeers.values()].filter(p => !p.removed).map(p => ({id: p.id, name: p.name, ready: false, zone: p.lastPose?.zone ?? 'exterior', x: +(p.lastPose?.x ?? 0), z: +(p.lastPose?.z ?? 0), yaw: +(p.lastPose?.yaw ?? 0), mounted: !!p.lastPose?.mounted, gait: 'pending', speed: 0, house: 'pending'})),
    ],
  };

  // --- ROUND 162: WORLDWIDE 6-KINGDOM DATA-DRIVEN SETTLEMENT & INTERIOR THEME ENGINE ---
  // Reuses this exact 3D fortress/hall/smithy/stables architecture across all six kingdoms & Fernfieldton!
  const WORLD_THEMES = {
    westmark_delmont:     {id: 'westmark_delmont', settlement: 'Castle Delmont', kingdom: 'Westmark', stone: 0x8a9098, floor: 0x888f96, meadow: 0x5c6a4e, highway: 0xbab4aa, water: 0x0f2236, banner: ['#e6e0d2', '#1b1d21', '#82282a'], tapestry: ['#6b1f24', '#1d222b', '#caa24e'], hallLabel: 'Castle Delmont Great Hall (Seated Dais Council · Warm Flagstone · Armored Guards)'},
    westmark_fernfieldton:{id: 'westmark_fernfieldton', settlement: 'Fernfieldton', kingdom: 'Westmark', stone: 0xa2a7a4, floor: 0x969188, meadow: 0x6c8256, highway: 0xc2bcb0, water: 0x193848, banner: ['#f2f0ea', '#2a4a6a', '#7a2a2a'], tapestry: ['#2a4a6a', '#e8e6de', '#caa24e'], hallLabel: 'Fernfieldton Guildhall & Council Chamber (Whitewashed Granite · Coastal Slate)'},
    ashford:              {id: 'ashford', settlement: 'Ashford Royal Manor', kingdom: 'Ashford', stone: 0xa89f8f, floor: 0x9d9484, meadow: 0x768c48, highway: 0xb9aa92, water: 0x1f3d44, banner: ['#8a1f1f', '#d8b24a', '#3b2a1e'], tapestry: ['#7d2222', '#2f3f6a', '#d8b24a'], hallLabel: 'Ashford Shire Hall (Warm Limestone · Wheat & Crown Tapestries)'},
    northreach:           {id: 'northreach', settlement: 'Northreach Pine Hold', kingdom: 'Northreach', stone: 0x787c80, floor: 0x6f7478, meadow: 0x58684c, highway: 0x8d9094, water: 0x122634, banner: ['#2a3a5a', '#d8dce2', '#7a2a1e'], tapestry: ['#24344e', '#3a3a3e', '#cfd8e0'], hallLabel: 'Northreach Stone Longhall (Tarred Timber · Frost Slate)'},
    valewood:             {id: 'valewood', settlement: 'Valewood Oak Hall', kingdom: 'Valewood', stone: 0x8a8676, floor: 0x7e7662, meadow: 0x4e7438, highway: 0x9c8e74, water: 0x1a3832, banner: ['#2f5a3a', '#c8a04a', '#4a3826'], tapestry: ['#2c4f34', '#5a4430', '#c8a04a'], hallLabel: 'Valewood Timber Hall (Carved Oak · Marcher Green)'},
    dunmere:              {id: 'dunmere', settlement: 'Dunmere Fen Keep', kingdom: 'Dunmere', stone: 0x868476, floor: 0x7b786c, meadow: 0x5e764a, highway: 0x9b9582, water: 0x1b3438, banner: ['#3a5a5a', '#e0d8c0', '#5e3570'], tapestry: ['#4b3152', '#3a5a5a', '#d8b468'], hallLabel: 'Dunmere Water-Gate Hall (Marsh Stone · Highland Cloth)'},
    yamamah:              {id: 'yamamah', settlement: 'Yamamah Sandstone Court', kingdom: 'Yamamah', stone: 0xc8a978, floor: 0xc4a87a, meadow: 0xc4a874, highway: 0xd4b98a, water: 0x1f5c64, banner: ['#2f5a8a', '#e8d8a8', '#7a3e2a'], tapestry: ['#7a3e2a', '#2f6a7a', '#e8d8a8'], hallLabel: 'Yamamah Shaded Court (Carved Sandstone · Oasis Teal)'},
  };
  let activeTheme = WORLD_THEMES.westmark_delmont;
  const applySettlementTheme = key => {
    const q = String(key ?? '').toLowerCase();
    const t = WORLD_THEMES[q] ?? (q.includes('fernfield') ? WORLD_THEMES.westmark_fernfieldton : Object.values(WORLD_THEMES).find(x => q.includes(x.kingdom.toLowerCase())) ?? WORLD_THEMES.westmark_delmont);
    activeTheme = t;
    weatheredStoneMat.color.setHex(t.stone);
    hallStoneMat.color.setHex(t.stone);
    hallFloorMat.color.setHex(t.floor);
    meadowMat.color.setHex(t.meadow);
    highwayMat.color.setHex(t.highway);
    waterUniforms.uDeep.value.setHex(t.water);
    bannerClothMat.map?.dispose?.(); bannerClothMat.map = makeBannerTex(...t.banner); bannerClothMat.needsUpdate = true;
    oxbloodTapestryMat.map?.dispose?.(); oxbloodTapestryMat.map = makeBannerTex(...t.tapestry); oxbloodTapestryMat.needsUpdate = true;
    if (activeZone === 'hall') $('zoneLabel').textContent = t.hallLabel;
    toast(`Settlement theme: ${t.settlement} (${t.kingdom})`);
    return t;
  };
  const urlTheme = new URLSearchParams(location.search).get('theme');
  if (urlTheme) applySettlementTheme(urlTheme);

  let fpsLast = 0;
  globalThis.__showcaseDebug = {
    THREE, knightRoot, horseRoot, knightBones, camera, castleColliders, castleAnchors,
    multiplayer: globalThis.__showcaseMultiplayer,
    setTheme: applySettlementTheme, getTheme: () => activeTheme, pilot10MergedMeshes: () => pilot10MergedMeshes,
    forceWalk: v => { forceWalk = !!v; }, setHorseBob: (b, r) => { horseBob = b; horseRoll = r; syncMount(); },
    movePlayerTo: (x, z) => { tryMovePlayer(x, z); if (mounted) { horse.x = player.x; horse.z = player.z; } syncMount(); return {x: player.x, z: player.z, road: roadSurfaceAt(player.x, player.z)}; },
    setPreset, setMood: i => applyMood(i), setMounted: v => { mounted = !!v; mountBlend = 1; mountAnim = null; syncMount(); }, openInteraction,
    toggleMount, press: (k, on) => { keys[k] = !!on; if (on) activeCam = 'free'; },
    setManual: v => { manualStep = !!v; }, setCamRig: f => { camRig = f; }, stepSim: (dt = 1 / 30) => { simT += dt; tick(dt, simT); },
    scene, terrainHeight, riverBounds, riverMesh: () => river, bridgeDeck: () => bridgeDeck, gaitState: () => ({mode: horseGait.mode, amp: +horseGait.amp.toFixed(2), phase: +horseGait.phase.toFixed(2), mounted, mountBlend: +mountBlend.toFixed(2), anim: !!mountAnim, yaw: +horse.yaw.toFixed(2), x: +horse.x.toFixed(2), z: +horse.z.toFixed(2)}),
    getStats: () => ({
      activeCam, activeZone, mounted, mood: MOODS[moodIdx].id, signedIn: authState.signedIn,
      roadSurface: roadSurfaceAt(player.x, player.z),
      colliders: castleColliders.length,
      gpuRenderer, fps: fpsLast,
      loaded: {
        knight: !!knightGltf, horse: !!horseGltf, pilot10Fortress: !!pilot10Gltf, bridge: !!bridgeGltf, hall: !!hallGltf,
        sword: true, shield: !!shieldGltf, ironLantern: !!ironLanternGltf, castleDoor: !!castleDoorGltf,
        unhelmetedG6Civilians: !!(g6MaleA && g6MaleB && g6FemaleA && g6FemaleB), g6Guards: !!(g6GuardM && g6SoldierM),
        chair: !!chairGltf, table: !!table1Gltf, chandelier: !!chandelierGltf, barrel: !!wineBarrelGltf,
        tableSettings: !!(gobletGltf && candleGltf && jugGltf && bowlGltf), fern: !!fernGltf,
        firLod: !!(firNear && firFar), pbrMaps: !!(cobbleNor && dirtNor && slateNor),
      },
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    }),
  };

  setPreset('approach');
  const clock = new THREE.Clock(); let lastPerf = 0, frames = 0;
  let simT = 0, manualStep = false, camRig = null;
  function tick(dt, t) {
    waterUniforms.uTime.value = t;
    const pulse = 1 + Math.sin(t * 7.2) * 0.1 + Math.cos(t * 17.5) * 0.05;
    for (const f of flickerLights) { f.pt.intensity = f.base * MOODS[moodIdx].fireMult * pulse; if (f.flame) f.flame.scale.y = 0.9 + Math.sin(t * 11 + f.base) * 0.15; }
    for (let i = 0; i < mistPlanes.length; i++) mistPlanes[i].mp.position.x = mistPlanes[i].baseX + Math.sin(t * 0.16 + i * 1.4) * 2.4;
    if (activeZone === 'exterior') {
      const ix = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), iz = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
      let gaitMode = 'idle', turnVel = 0;
      const surf = roadSurfaceAt(player.x, player.z);
      if (mounted && !mountAnim && (ix || iz)) {
        // ROUND 152: the horse steers: it turns toward the input at a limited rate and travels along its heading.
        gaitMode = keys.walk ? 'walk' : (keys.shift ? 'gallop' : 'trot');
        const baseSp = {walk: 2.6, trot: 7.2, gallop: 10.5}[gaitMode];
        let diff = Math.atan2(ix, iz) - horse.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const rate = {walk: 3.4, trot: 3.0, gallop: 2.0}[gaitMode], stepYaw = Math.max(-rate * dt, Math.min(rate * dt, diff));
        horse.yaw += stepYaw; turnVel = stepYaw / Math.max(dt, 1e-3);
        const sp = baseSp * surf.mult * Math.max(0.25, Math.cos(diff));
        tryMovePlayer(player.x + Math.sin(horse.yaw) * sp * dt, player.z + Math.cos(horse.yaw) * sp * dt);
        player.yaw = horse.yaw; horse.x = player.x; horse.z = player.z;
      } else if (!mounted && (ix || iz || forceWalk)) {
        const baseSp = keys.shift ? 6.0 : 3.6, sp = baseSp * surf.mult, len = Math.hypot(ix, iz) || 1;
        if (ix || iz) {
          tryMovePlayer(player.x + (ix / len) * sp * dt, player.z + (iz / len) * sp * dt);
          player.yaw = Math.atan2(ix, iz);
        }
        setWalking(true, (keys.shift ? 1.65 : 1.0) * surf.mult);
        syncMount();
      } else if (!mounted) { setWalking(false); }
      if (mountAnim) {
        mountAnim.t += dt / 1.1;
        const k = Math.min(1, mountAnim.t);
        mountBlend = mountAnim.dir > 0 ? k : 1 - k;
        if (k >= 1) {
          if (mountAnim.dir < 0) {
            mounted = false;
            player.x = horse.x + Math.cos(horse.yaw) * 1.05; player.z = horse.z - Math.sin(horse.yaw) * 1.05; player.yaw = horse.yaw;
            horseGait.amp = 0; for (const leg of horseLegs) leg.bones.forEach((b, i) => b.quaternion.copy(leg.rest[i]));
            horsePitch = 0; horseBob = 0; horseRoll = 0;
          }
          mountBlend = 1; mountAnim = null;
        }
        syncMount();
      }
      if (mounted) {
        const gm = mountAnim ? 'idle' : gaitMode;
        const body = tickHorseGait(dt, gm, turnVel);
        horseBob = body.bob; horsePitch = body.pitch;
        horseRoll = Math.max(-0.07, Math.min(0.07, -horseGait.turn * (gm === 'gallop' ? 0.045 : 0.03))) + (gm === 'idle' ? 0 : Math.sin(horseGait.phase * Math.PI * 2) * 0.006);
        syncMount();
      }
      if (activeCam === 'free') {
        const d = (mounted ? 9.5 : 6.2) + zoomDelta;
        camera.position.lerp(new THREE.Vector3(player.x + Math.sin(yawOffset) * d, 1.8 + Math.sin(pitch) * d, player.z + Math.cos(yawOffset) * d), 0.12);
        camera.lookAt(player.x, 1.35, player.z);
      }
    }
    for (const m of mixers) m.update(dt);
    applySeatedRigs();
    stepRemotePeers(dt, t);
    smithyFx?.update(dt, t, activeZone === 'armory');
    if (playerTabard?.cloth) {
      const moving = activeZone === 'exterior' && (keys.w || keys.s || keys.a || keys.d || forceWalk);
      updateClothSway(playerTabard.cloth, t, moving ? (mounted ? 0.013 : 0.010) : 0.0025);
    }
    if (camRig) camRig(camera, player, horse);
    renderer.render(scene, camera);
    frames++;
    if (performance.now() - lastPerf > 1000) {
      fpsLast = frames;
      $('perfLabel').textContent = `${frames} fps · ${renderer.info.render.calls} dc · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris`;
      frames = 0; lastPerf = performance.now();
    }
  }
  function loop() {
    requestAnimationFrame(loop);
    if (manualStep) return;
    const dt = Math.min(0.05, clock.getDelta()); simT += dt;
    tick(dt, simT);
  }
  loop();
}
boot().catch(e => { $('zoneLabel').textContent = 'Showcase error: ' + e.message; });
