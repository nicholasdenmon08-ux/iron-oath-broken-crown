// Paper-doll character renderer (v0.40 Phase II, workstream C; layered 2D upgrade by Gravity).
// TEMPORARY DEVELOPMENT ART: every layer is drawn procedurally on one shared skeleton so the pipeline
// (appearance model -> independent layers -> animation -> sprite sheet) is coherent and testable before
// finished Merlin layered artwork is approved. Fused assets (e.g., baked whole-body sheets) MUST NOT
// masquerade as interchangeable per-slot equipment layers (see classifyAppearanceLayers).
// #46 merge compatibility: drawFigure keeps its exact signature and calls drawFigureProcedural internally,
// matching the split used by knight-sprites-46 so K2D integration stays a small wrapper merge.

export const DEV_ART = true;
export const FRAME = {w: 96, h: 128}; // one sprite frame at scale 1; feet at y = 116 (mounted: horse hooves)
export const ANIMS = {idle: 8, walk: 8, run: 8, talk: 8, work: 8, draw: 6, sheathe: 6, attack: 6, block: 6, gesture: 8, mounted: 8};

// Canonical painter's occlusion order across base body, heraldry, and all 12 equipment slots.
export const LAYER_ORDER = [
  'ground-shadow',
  'mount-back',
  'cloak-back',
  'off-back',
  'weapon-back',
  'leg-far',
  'foot-far',
  'arm-far',
  'hand-far',
  'off-held',
  'leg-near',
  'foot-near',
  'torso-base',
  'torso-garment',
  'surcoat-heraldry',
  'belt',
  'accessory-belt',
  'shoulders',
  'neck',
  'head-base',
  'face-features',
  'hair',
  'head-gear',
  'arm-near',
  'hand-near',
  'accessory-ring',
  'weapon-held',
  'glint',
];

// Single source of truth for independent 2D equipment layer anchors and occlusion ranks.
export const LAYER_SPEC = {
  head:      {slot: 'head',      z: 22, anchor: 'head',     parts: ['coif', 'kettle', 'nasal', 'greathelm'], interchangeable: true, fused: false},
  torso:     {slot: 'torso',     z: 13, anchor: 'torso',    parts: ['tunic', 'gambeson', 'hauberk', 'plates'], interchangeable: true, fused: false},
  shoulders: {slot: 'shoulders', z: 17, anchor: 'shoulder', parts: ['pauldron'], interchangeable: true, fused: false},
  arms:      {slot: 'arms',      z: 23, anchor: 'forearm',  parts: ['bracer'], interchangeable: true, fused: false},
  hands:     {slot: 'hands',     z: 24, anchor: 'hand',     parts: ['glove'], interchangeable: true, fused: false},
  legs:      {slot: 'legs',      z: 10, anchor: 'hip',      parts: ['hose'], interchangeable: true, fused: false},
  feet:      {slot: 'feet',      z: 11, anchor: 'foot',     parts: ['shoe', 'boot'], interchangeable: true, fused: false},
  cloak:     {slot: 'cloak',     z: 2,  anchor: 'torso',    parts: ['cloak', 'surcoat'], interchangeable: true, fused: false},
  main:      {slot: 'main',      z: 26, anchor: 'hand.R',   parts: ['sword', 'axe', 'spear', 'pollaxe'], interchangeable: true, fused: false},
  off:       {slot: 'off',       z: 9,  anchor: 'forearm.L', parts: ['round', 'heater'], interchangeable: true, fused: false},
  accessory: {slot: 'accessory', z: 16, anchor: 'hip',      parts: ['belt', 'ring'], interchangeable: true, fused: false},
  mount:     {slot: 'mount',     z: 1,  anchor: 'saddle',   parts: ['horse'], interchangeable: true, fused: false},
};

// Audit authoritative appearance slots against optional registered layer metadata.
// Refuses to let fused assets claim interchangeable per-slot equipment support.
export function classifyAppearanceLayers(ap, {assetLayers = {}} = {}) {
  const worn = ap?.worn ?? {};
  const result = {};
  for (const slot of Object.keys(LAYER_SPEC)) {
    const equipped = worn[slot] ?? null;
    const meta = assetLayers[slot] ?? null;
    if (!meta) {
      result[slot] = {
        slot,
        equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null,
        mode: equipped ? 'procedural-dev' : 'empty',
        interchangeable: true,
        fallback: equipped ? 'dev-art' : 'portrait-or-base',
        note: equipped ? 'temporary procedural 2D layer (approved modular art pending)' : 'empty slot',
      };
      continue;
    }
    if (meta.layerMode === 'fused' && meta.interchangeable !== false) {
      result[slot] = {
        slot,
        equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null,
        mode: 'fused-blocked',
        interchangeable: false,
        fallback: 'portrait-fallback',
        note: 'fused asset cannot masquerade as an interchangeable slot layer',
      };
      continue;
    }
    if (meta.layerMode === 'fused') {
      result[slot] = {
        slot,
        equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null,
        mode: 'fused-read-only',
        interchangeable: false,
        fallback: 'portrait-fallback',
        note: 'fused sheet; body equipment changes are not interchangeable on this layer',
      };
      continue;
    }
    result[slot] = {
      slot,
      equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null,
      mode: meta.transparent === true ? 'independent-layer' : 'portrait-fallback',
      interchangeable: meta.transparent === true,
      fallback: meta.transparent === true ? null : 'portrait-fallback',
      note: meta.transparent === true ? 'independent transparent 2D layer' : 'missing transparency; fallback required',
    };
  }
  return result;
}

const MAT = {
  steel: '#b7c0c8',
  iron: '#76736e',
  mail: '#8e969d',
  leather: '#7a4f2c',
  linen: '#ded5bf',
  wool: '#6e5e4b',
  quilted: '#c9ba93',
  wood: '#88592d',
  gold: '#d4a93a',
  brass: '#b89143',
  ash: '#aa8650',
  bay: '#6a3e21',
  grey: '#a29f99',
  ink: '#1a1511',
};
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
};
const rad = d => d * Math.PI / 180;

// --- pose: joint angles for an animation at phase t in [0,1) --------------------------------------------
export function pose(anim, t, weapon) {
  const s = Math.sin(t * Math.PI * 2), c = Math.cos(t * Math.PI * 2);
  const p = {bob: 0, lean: 0, head: 0, hipL: 0, hipR: 0, kneeL: 0, kneeR: 0, shL: 10, shR: -10, elL: 10, elR: 10, mouth: 0, weaponOut: false, swing: 0, raise: 0};
  switch (anim) {
    case 'idle': p.bob = s * .8; p.shL = 8 + s; p.shR = -8 - s; break;
    case 'walk': case 'mounted': p.hipL = s * 24; p.hipR = -s * 24; p.kneeL = Math.max(0, -c) * 30; p.kneeR = Math.max(0, c) * 30; p.shL = -s * 20; p.shR = s * 20; p.bob = Math.abs(s) * -2; break;
    case 'run': p.hipL = s * 40; p.hipR = -s * 40; p.kneeL = Math.max(0, -c) * 60; p.kneeR = Math.max(0, c) * 60; p.shL = -s * 40; p.shR = s * 40; p.elL = p.elR = 60; p.lean = 8; p.bob = Math.abs(s) * -4; break;
    case 'talk': p.bob = s * .5; p.mouth = Math.abs(Math.sin(t * Math.PI * 6)); p.shR = -20 - 25 * Math.max(0, s); p.elR = 40 + 20 * Math.max(0, s); p.head = s * 3; break;
    case 'work': p.lean = 10 + 10 * Math.max(0, s); p.shR = -60 + 80 * Math.max(0, s); p.elR = 30; p.shL = -40 + 60 * Math.max(0, s); p.elL = 30; break;
    case 'gesture': p.shR = -150 + 30 * s; p.elR = 20 + 20 * s; p.head = 4; break;
    case 'draw': p.shR = 40 - 200 * t; p.elR = 60 - 40 * t; p.weaponOut = t > .5; break;
    case 'sheathe': p.shR = -160 + 200 * t; p.elR = 20 + 40 * t; p.weaponOut = t < .5; break;
    case 'attack': p.weaponOut = true; if (weapon === 'spear') { p.shR = -80; p.elR = 90 - 90 * Math.sin(t * Math.PI); p.lean = 8 * Math.sin(t * Math.PI); }
      else { p.shR = -150 + 190 * t; p.elR = 30 - 20 * t; p.lean = 12 * t; p.swing = t; } p.hipL = 18; p.hipR = -12; break;
    case 'block': p.weaponOut = true; p.raise = Math.sin(t * Math.PI); p.shL = -70 * p.raise; p.elL = 80 - 40 * p.raise; p.lean = -4 * p.raise; p.shR = 20; break;
  }
  if (['idle', 'walk', 'run', 'mounted'].includes(anim) && weapon && anim !== 'run') p.weaponOut = false;
  return p;
}

// --- heraldry --------------------------------------------------------------------------------------------
export function drawArms(ctx, arms, x, y, w, h, shape = 'heater') {
  const f = arms?.colours?.field ?? '#7a2e2e', o = arms?.colours?.other ?? '#d4a93a';
  const outline = () => {
    ctx.beginPath();
    if (shape === 'round') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (shape === 'banner' || shape === 'surcoat') ctx.rect(x, y, w, h);
    else { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h * .55); ctx.quadraticCurveTo(x + w, y + h * .9, x + w / 2, y + h); ctx.quadraticCurveTo(x, y + h * .9, x, y + h * .55); ctx.closePath(); }
  };
  ctx.save(); outline();
  ctx.fillStyle = f; ctx.fill(); ctx.clip(); ctx.fillStyle = o;
  const d = arms?.division ?? 'plain';
  if (d === 'per-pale') ctx.fillRect(x + w / 2, y, w / 2, h);
  if (d === 'per-fess') ctx.fillRect(x, y + h / 2, w, h / 2);
  if (d === 'per-bend') { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill(); }
  if (d === 'quarterly') { ctx.fillRect(x + w / 2, y, w / 2, h / 2); ctx.fillRect(x, y + h / 2, w / 2, h / 2); }
  if (d === 'fess') ctx.fillRect(x, y + h * .38, w, h * .24);
  if (d === 'pale') ctx.fillRect(x + w * .38, y, w * .24, h);
  if (d === 'cross') { ctx.fillRect(x + w * .4, y, w * .2, h); ctx.fillRect(x, y + h * .36, w, h * .2); }
  if (d === 'saltire' || d === 'chevron') { ctx.strokeStyle = o; ctx.lineWidth = w * .16; ctx.beginPath(); if (d === 'saltire') { ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.moveTo(x + w, y); ctx.lineTo(x, y + h); } else { ctx.moveTo(x, y + h * .8); ctx.lineTo(x + w / 2, y + h * .35); ctx.lineTo(x + w, y + h * .8); } ctx.stroke(); }
  const charge = arms?.charge ?? 'none';
  if (charge !== 'none' && w >= 10) {
    const cx = x + w / 2, cy = y + h * .42, r = Math.min(w, h) * .18;
    ctx.fillStyle = d === 'plain' || d === 'fess' || d === 'pale' ? o : f; ctx.strokeStyle = shade(ctx.fillStyle, .55); ctx.lineWidth = .9;
    ctx.beginPath();
    if (charge === 'star') for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
    else if (charge === 'crescent') { ctx.arc(cx, cy, r, .3 * Math.PI, 1.7 * Math.PI, true); ctx.arc(cx + r * .35, cy, r * .75, 1.7 * Math.PI, .3 * Math.PI, false); }
    else if (charge === 'tower') ctx.rect(cx - r * .6, cy - r, r * 1.2, r * 2);
    else if (charge === 'key') { ctx.arc(cx, cy - r * .6, r * .4, 0, Math.PI * 2); ctx.rect(cx - r * .1, cy - r * .2, r * .2, r * 1.4); }
    else if (charge === 'rose') for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; ctx.moveTo(cx, cy); ctx.arc(cx + Math.cos(a) * r * .5, cy + Math.sin(a) * r * .5, r * .45, 0, Math.PI * 2); }
    else ctx.ellipse(cx, cy, r * .8, r, 0, 0, Math.PI * 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  // Shield / banner antique-iron rim and subtle center boss on round shields
  ctx.save(); outline();
  ctx.strokeStyle = shape === 'surcoat' ? 'rgba(212,169,58,.65)' : 'rgba(24,18,12,.85)';
  ctx.lineWidth = Math.max(1, w * .06);
  ctx.stroke();
  if (shape === 'round') {
    ctx.fillStyle = MAT.steel;
    ctx.strokeStyle = MAT.ink;
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, Math.max(1.8, w * .12), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// --- drawing primitives ----------------------------------------------------------------------------------
function outlinedSegment(ctx, x1, y1, x2, y2, width, color) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(20,15,10,.72)';
  ctx.lineWidth = width + 1.6;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function limb(ctx, x, y, len, angle, width, color) {
  const ex = x + Math.sin(rad(angle)) * len, ey = y + Math.cos(rad(angle)) * len;
  outlinedSegment(ctx, x, y, ex, ey, width, color);
  return [ex, ey];
}

function mailPattern(ctx, x, y, w, h, k) {
  ctx.save();
  ctx.fillStyle = 'rgba(32,36,42,.38)';
  const step = Math.max(2, 2.5 * k);
  for (let yy = y; yy < y + h; yy += step) {
    const off = (Math.floor(yy / step) % 2) * step * .5;
    for (let xx = x + off; xx < x + w; xx += step) {
      ctx.beginPath();
      ctx.arc(xx, yy, step * .3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function weaponShape(ctx, part, mat, hx, hy, angle, k) {
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(rad(-angle) + Math.PI); ctx.lineCap = 'round';
  const metal = MAT[mat] ?? MAT.steel;
  const edge = shade(metal, 1.18), shadow = shade(metal, .68);
  if (part === 'sword') {
    ctx.fillStyle = MAT.leather; ctx.fillRect(-1.4 * k, -4 * k, 2.8 * k, 7 * k);
    ctx.fillStyle = MAT.gold; ctx.beginPath(); ctx.arc(0, -4.6 * k, 2.1 * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = MAT.ink; ctx.lineWidth = .7 * k; ctx.stroke();
    ctx.fillStyle = MAT.gold; ctx.fillRect(-4.8 * k, 2.8 * k, 9.6 * k, 1.9 * k);
    ctx.strokeRect(-4.8 * k, 2.8 * k, 9.6 * k, 1.9 * k);
    ctx.fillStyle = metal;
    ctx.beginPath(); ctx.moveTo(-1.9 * k, 4.7 * k); ctx.lineTo(1.9 * k, 4.7 * k); ctx.lineTo(0, 31 * k); ctx.closePath();
    ctx.fill(); ctx.strokeStyle = MAT.ink; ctx.lineWidth = .7 * k; ctx.stroke();
    ctx.strokeStyle = edge; ctx.lineWidth = .7 * k; ctx.beginPath(); ctx.moveTo(0, 5.5 * k); ctx.lineTo(0, 26 * k); ctx.stroke();
  } else if (part === 'axe' || part === 'pollaxe') {
    const L = part === 'pollaxe' ? 41 : 23;
    ctx.strokeStyle = MAT.ink; ctx.lineWidth = 3.2 * k; ctx.beginPath(); ctx.moveTo(0, -5 * k); ctx.lineTo(0, L * k); ctx.stroke();
    ctx.strokeStyle = MAT.ash; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(0, -5 * k); ctx.lineTo(0, L * k); ctx.stroke();
    ctx.fillStyle = metal; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .75 * k;
    ctx.beginPath(); ctx.moveTo(0, (L - 8.5) * k); ctx.quadraticCurveTo(9.5 * k, (L - 9.5) * k, 8.8 * k, (L + 1.5) * k); ctx.lineTo(0, (L - 2) * k); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = edge; ctx.lineWidth = .8 * k; ctx.beginPath(); ctx.moveTo(8.2 * k, (L - 7.5) * k); ctx.quadraticCurveTo(9.2 * k, (L - 3) * k, 8.1 * k, (L + .8) * k); ctx.stroke();
    if (part === 'pollaxe') {
      ctx.fillStyle = shadow; ctx.fillRect(-5 * k, (L - 5) * k, 5 * k, 2.5 * k);
      ctx.fillStyle = metal; ctx.beginPath(); ctx.moveTo(-1.3 * k, L * k); ctx.lineTo(1.3 * k, L * k); ctx.lineTo(0, (L + 7.5) * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (part === 'spear') {
    ctx.strokeStyle = MAT.ink; ctx.lineWidth = 2.9 * k; ctx.beginPath(); ctx.moveTo(0, -14 * k); ctx.lineTo(0, 40 * k); ctx.stroke();
    ctx.strokeStyle = MAT.ash; ctx.lineWidth = 1.8 * k; ctx.beginPath(); ctx.moveTo(0, -14 * k); ctx.lineTo(0, 40 * k); ctx.stroke();
    ctx.fillStyle = MAT.brass; ctx.fillRect(-1.5 * k, 37.5 * k, 3 * k, 3 * k);
    ctx.fillStyle = metal; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .7 * k;
    ctx.beginPath(); ctx.moveTo(0, 40 * k); ctx.lineTo(2.6 * k, 43 * k); ctx.lineTo(0, 50 * k); ctx.lineTo(-2.6 * k, 43 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function horse(ctx, x, y, k, color, t, arms, caparison) {
  const s = Math.sin(t * Math.PI * 2);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.24)';
  ctx.beginPath(); ctx.ellipse(x, y + 1 * k, 28 * k, 5.5 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'round';
  for (const [dx, ph] of [[-16, 0], [-10, .5], [14, .5], [20, 0]]) {
    const a = Math.sin((t + ph) * Math.PI * 2) * 22;
    const fx = x + dx * k + Math.sin(rad(a)) * 18 * k, fy = y - 18 * k + Math.cos(rad(a)) * 18 * k;
    outlinedSegment(ctx, x + dx * k, y - 18 * k, fx, fy, 3.2 * k, color);
    ctx.fillStyle = '#241c17'; ctx.beginPath(); ctx.ellipse(fx + .5 * k, fy, 2.2 * k, 1.3 * k, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = color; ctx.strokeStyle = MAT.ink; ctx.lineWidth = 1.1 * k;
  ctx.beginPath(); ctx.ellipse(x, y - 26 * k + s * k, 24 * k, 10.5 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 18 * k, y - 30 * k); ctx.lineTo(x + 31 * k, y - 49 * k + s * k); ctx.lineTo(x + 40 * k, y - 44 * k + s * k); ctx.lineTo(x + 26 * k, y - 26 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
  // mane and tail
  ctx.strokeStyle = shade(color, .4); ctx.lineWidth = 2.4 * k;
  ctx.beginPath(); ctx.moveTo(x - 24 * k, y - 28 * k); ctx.quadraticCurveTo(x - 32 * k, y - 20 * k + s * 2 * k, x - 30 * k, y - 9 * k); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 20 * k, y - 33 * k); ctx.lineTo(x + 30 * k, y - 48 * k + s * k); ctx.stroke();
  // bridle
  ctx.strokeStyle = MAT.leather; ctx.lineWidth = 1 * k;
  ctx.beginPath(); ctx.moveTo(x + 35 * k, y - 44 * k + s * k); ctx.lineTo(x + 24 * k, y - 36 * k + s * k); ctx.stroke();
  if (caparison && arms) { ctx.globalAlpha = .94; drawArms(ctx, arms, x - 22 * k, y - 34 * k, 40 * k, 15 * k, 'banner'); ctx.globalAlpha = 1; }
  ctx.fillStyle = MAT.leather; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .8 * k;
  ctx.fillRect(x - 6 * k, y - 38 * k + s * k, 14 * k, 5 * k);
  ctx.strokeRect(x - 6 * k, y - 38 * k + s * k, 14 * k, 5 * k);
  ctx.restore();
}

// Draw one character frame using layered 2D procedural rendering. x,y = feet position; facing 1 right / -1 left.
export function drawFigureProcedural(ctx, ap, {anim = 'idle', t = 0, x = FRAME.w / 2, y = 116, scale = 1, facing = 1} = {}) {
  const worn = ap.worn ?? {}, id = ap.identity ?? {}, body = ap.body ?? {}, mounted = anim === 'mounted' && worn.mount;
  const weapon = worn.main ? (worn.main.part === 'pollaxe' ? 'axe' : worn.main.part) : null;
  const p = pose(anim, t, weapon), k = scale * (body.stage === 'child' ? .62 : body.stage === 'youth' ? .85 : 1) * (body.height ?? 1);
  const bw = {slight: .9, average: 1, sturdy: 1.1, broad: 1.2}[body.build] ?? 1;
  const skin = hsl(...(id.skin ?? [25, 40, 60])), hair = hsl(...(id.hair ?? [25, 40, 25]));
  const cloth = ap.dress?.cloth ?? '#6b5a44', trim = ap.dress?.trim ?? '#c8b48a';
  const mat = slot => worn[slot] ? (MAT[worn[slot].mat] ?? cloth) : null;
  const stoopDeg = (body.stoop ?? 0) * 140;

  ctx.save(); ctx.translate(x, y); ctx.scale(facing, 1);

  // Layer 0: soft ground contact shadow
  if (!mounted) {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(0, 1 * scale, 15 * k * bw, 3.6 * k, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Layer 1: mount back
  if (mounted) {
    horse(ctx, 0, 0, scale, MAT[worn.mount.mat] ?? MAT.bay, t, ap.heraldry, worn.mount.heraldic);
    ctx.translate(0, -34 * scale);
  }

  const hipY = -46 * k + p.bob * scale, hip = [0, hipY];
  ctx.rotate(rad(p.lean + stoopDeg) * .3);
  const torsoTop = [0, hipY - 30 * k], neck = [Math.sin(rad(p.lean)) * 4 * k, hipY - 32 * k];
  const legCol = mat('legs') ?? shade(cloth, .72);
  const shoe = mat('feet') ?? '#3b2a1c';
  const sleeveBase = worn.torso ? mat('torso') : cloth;
  const armCol = mat('arms') ?? sleeveBase;

  // Layer 2: cloak behind (travelling cloak or back fold of surcoat)
  if (worn.cloak && !worn.cloak.heraldic) {
    const cc = shade(cloth, .68);
    ctx.fillStyle = cc; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .9 * k;
    ctx.beginPath();
    ctx.moveTo(-10 * k * bw, torsoTop[1] + 1 * k);
    ctx.lineTo(10 * k * bw, torsoTop[1] + 1 * k);
    ctx.lineTo(14 * k * bw - p.hipL * .12, hipY + 30 * k);
    ctx.lineTo(-17 * k * bw - p.hipL * .22, hipY + 32 * k);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // drape folds
    ctx.strokeStyle = shade(cc, .72); ctx.lineWidth = .8 * k;
    ctx.beginPath();
    ctx.moveTo(-5 * k * bw, torsoTop[1] + 6 * k); ctx.lineTo(-9 * k * bw - p.hipL * .15, hipY + 28 * k);
    ctx.moveTo(4 * k * bw, torsoTop[1] + 6 * k); ctx.lineTo(7 * k * bw - p.hipL * .1, hipY + 27 * k);
    ctx.stroke();
  }

  // helper: draw leg + distinct boot/shoe
  const drawLeg = (hipA, kneeA) => {
    if (mounted) {
      const [kx, ky] = limb(ctx, 4 * k, hipY, 16 * k, 60, 7.2 * k * bw, legCol);
      const [fx, fy] = limb(ctx, kx, ky, 15 * k, 0, 6.2 * k, legCol);
      if (worn.legs?.mat === 'mail') mailPattern(ctx, kx - 3 * k, ky - 2 * k, 6 * k, 12 * k, k);
      ctx.fillStyle = shoe; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .7 * k;
      ctx.beginPath(); ctx.ellipse(fx + 2 * k, fy, 5 * k, 2.8 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      return;
    }
    const [kx, ky] = limb(ctx, hip[0], hip[1], 22 * k, hipA, 7.8 * k * bw, legCol);
    const [fx, fy] = limb(ctx, kx, ky, 21 * k, hipA - kneeA, 6.6 * k, legCol);
    if (worn.legs?.mat === 'mail') {
      mailPattern(ctx, hip[0] - 4 * k, hip[1] + 3 * k, 8 * k, 18 * k, k);
      ctx.fillStyle = MAT.steel; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .65 * k;
      ctx.beginPath(); ctx.ellipse(kx, ky, 3.6 * k, 3.2 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = shoe; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .75 * k;
    if (worn.feet?.part === 'boot') {
      ctx.beginPath();
      ctx.roundRect(fx - 3.6 * k, fy - 12 * k, 7.2 * k, 12 * k, 1.5 * k);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = shade(shoe, 1.25);
      ctx.fillRect(fx - 4 * k, fy - 12.5 * k, 8 * k, 2.2 * k);
    }
    ctx.fillStyle = shoe;
    ctx.beginPath(); ctx.ellipse(fx + 3.2 * k, fy, 5.8 * k, 2.9 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };

  // helper: draw arm + distinct bracer/vambrace + glove/gauntlet
  const drawArm = (shoulder, shA, elA, isNear) => {
    const [ex, ey] = limb(ctx, shoulder[0], shoulder[1], 15 * k, shA, 6.2 * k, sleeveBase);
    const forearmCol = worn.arms ? armCol : sleeveBase;
    const [hx, hy] = limb(ctx, ex, ey, 14 * k, shA + elA, 5.2 * k, forearmCol);
    if (worn.arms?.part === 'bracer') {
      ctx.save();
      ctx.strokeStyle = worn.arms.mat === 'steel' ? shade(MAT.steel, 1.18) : MAT.brass;
      ctx.lineWidth = worn.arms.mat === 'steel' ? 1.4 * k : 1.0 * k;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();
      if (worn.arms.mat === 'steel') {
        ctx.fillStyle = MAT.steel; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .65 * k;
        ctx.beginPath(); ctx.arc(ex, ey, 3.1 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    const handFill = mat('hands') ?? skin;
    ctx.fillStyle = handFill; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .7 * k;
    const r = worn.hands?.part === 'glove' && worn.hands?.mat === 'steel' ? 3.2 * k : 2.6 * k;
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (worn.hands?.part === 'glove' && worn.hands?.mat === 'steel') {
      ctx.strokeStyle = shade(MAT.steel, 1.25); ctx.lineWidth = .7 * k;
      ctx.beginPath(); ctx.arc(hx, hy, 2 * k, -.5, 1.2); ctx.stroke();
    }
    if (isNear && worn.accessory?.part === 'ring') {
      ctx.fillStyle = MAT.gold; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .45 * k;
      ctx.beginPath(); ctx.arc(hx + 1.4 * k, hy + .6 * k, 1.25 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    return [hx, hy];
  };

  // Layer 5-8: far leg & far arm
  drawLeg(p.hipR, p.kneeR);
  const shoulderBack = [neck[0] - 7 * k * bw, neck[1] + 4 * k];
  const shoulderFront = [neck[0] + 5.5 * k * bw, neck[1] + 4 * k];
  const [hbx, hby] = drawArm(shoulderBack, p.shL, p.elL, false);

  // Layer 9: off-hand shield (on far arm when blocking/fighting, else slung on back)
  if (worn.off) {
    const sw = (worn.off.part === 'round' ? 21 : 17.5) * k;
    const sh = (worn.off.part === 'round' ? 21 : 23.5) * k;
    const sx = p.weaponOut || anim === 'block' ? hbx - sw * .3 : -sw * .5 - 4 * k;
    const sy = p.weaponOut || anim === 'block' ? hby - sh * .6 : torsoTop[1] + 4 * k;
    drawArms(ctx, ap.heraldry, sx, sy, sw, sh, worn.off.part === 'round' ? 'round' : 'heater');
  }

  // Layer 4: sheathed sword at hip / slung weapon on back
  if (worn.main && !p.weaponOut) {
    if (worn.main.part === 'sword') weaponShape(ctx, 'sword', worn.main.mat, -6 * k, hipY - 1 * k, 160, k);
    else weaponShape(ctx, worn.main.part, worn.main.mat, -6 * k, torsoTop[1] + 2 * k, worn.main.part === 'spear' ? 200 : 195, k);
  }

  // Layer 10-11: near leg
  drawLeg(p.hipL, p.kneeL);

  // Layer 12-13: torso base & distinct garment/armour
  const torsoCol = mat('torso') ?? cloth;
  const skirt = (worn.torso?.part === 'hauberk' || !worn.torso || worn.torso?.part === 'tunic') ? 10 : worn.torso?.part === 'plates' ? 7 : 5;
  ctx.fillStyle = torsoCol; ctx.strokeStyle = MAT.ink; ctx.lineWidth = 1.0 * k;
  ctx.beginPath();
  ctx.moveTo(-9.5 * k * bw, torsoTop[1]);
  ctx.lineTo(9.5 * k * bw, torsoTop[1]);
  ctx.lineTo(8.5 * k * bw, hipY + skirt * k);
  ctx.lineTo(-8.5 * k * bw, hipY + skirt * k);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  if (worn.torso?.mat === 'mail' || worn.torso?.part === 'hauberk') {
    mailPattern(ctx, -8 * k * bw, torsoTop[1] + 2 * k, 16 * k * bw, (30 + skirt - 2) * k, k);
  } else if (worn.torso?.part === 'gambeson') {
    ctx.strokeStyle = 'rgba(72,52,24,.38)'; ctx.lineWidth = .8 * k;
    for (let yy = torsoTop[1] + 4 * k; yy < hipY + skirt * k; yy += 4.5 * k) {
      ctx.beginPath(); ctx.moveTo(-8 * k * bw, yy); ctx.lineTo(8 * k * bw, yy); ctx.stroke();
    }
    for (let xx = -6 * k * bw; xx <= 6 * k * bw; xx += 4 * k * bw) {
      ctx.beginPath(); ctx.moveTo(xx, torsoTop[1] + 1 * k); ctx.lineTo(xx, hipY + skirt * k); ctx.stroke();
    }
  } else if (worn.torso?.part === 'plates') {
    ctx.fillStyle = shade(MAT.steel, .82);
    for (let i = 0; i < 4; i++) ctx.fillRect(-8.4 * k * bw, torsoTop[1] + (4 + i * 7.2) * k, 16.8 * k * bw, 1.5 * k);
    // specular cuirass ridge & brass rivets
    ctx.strokeStyle = 'rgba(240,246,252,.55)'; ctx.lineWidth = 1.2 * k;
    ctx.beginPath(); ctx.moveTo(1.5 * k, torsoTop[1] + 2 * k); ctx.lineTo(1.5 * k, hipY - 2 * k); ctx.stroke();
    ctx.fillStyle = MAT.brass;
    for (const rx of [-6.5, 6.5]) ctx.fillRect(rx * k * bw, torsoTop[1] + 2.5 * k, 1.1 * k, 1.1 * k);
  } else {
    // wool tunic hem trim + neckline slit
    ctx.fillStyle = shade(trim, .95);
    ctx.fillRect(-8.2 * k * bw, hipY + (skirt - 2.2) * k, 16.4 * k * bw, 2 * k);
    ctx.strokeStyle = shade(torsoCol, .62); ctx.lineWidth = .9 * k;
    ctx.beginPath(); ctx.moveTo(0, torsoTop[1]); ctx.lineTo(0, torsoTop[1] + 6 * k); ctx.stroke();
  }

  // Regional fur trim collar if culture calls for it
  if (ap.dress?.fur && !worn.cloak?.heraldic) {
    ctx.fillStyle = '#d3cbbd'; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .65 * k;
    ctx.beginPath(); ctx.ellipse(0, torsoTop[1] + 1.5 * k, 10.5 * k * bw, 3 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Layer 14: heraldic surcoat overlay
  if (worn.cloak?.heraldic) {
    drawArms(ctx, ap.heraldry, -7.2 * k * bw, torsoTop[1] + 2 * k, 14.4 * k * bw, 28 * k, 'surcoat');
  }

  // Layer 15-16: belt + accessory belt pouch + cloak clasp
  ctx.fillStyle = trim; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .65 * k;
  ctx.fillRect(-8.8 * k * bw, hipY - 1.2 * k, 17.6 * k * bw, 2.6 * k);
  ctx.strokeRect(-8.8 * k * bw, hipY - 1.2 * k, 17.6 * k * bw, 2.6 * k);
  ctx.fillStyle = MAT.gold; ctx.fillRect(-1.5 * k, hipY - 1.2 * k, 3 * k, 2.6 * k);
  if (worn.cloak && !worn.cloak.heraldic) {
    ctx.fillStyle = MAT.gold; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .5 * k;
    ctx.beginPath(); ctx.arc(0, torsoTop[1] + 2.5 * k, 2.1 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (worn.accessory?.part === 'belt') {
    ctx.fillStyle = MAT.leather; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .7 * k;
    ctx.beginPath(); ctx.roundRect(3.6 * k, hipY + 1.2 * k, 5.2 * k, 6 * k, 1 * k); ctx.fill(); ctx.stroke();
    ctx.fillStyle = MAT.brass; ctx.fillRect(5.6 * k, hipY + 3.2 * k, 1.3 * k, 1.3 * k);
  }

  // Layer 17: shoulders (distinct leather pauldrons vs fluted steel spaulders)
  if (worn.shoulders) {
    const sc = mat('shoulders');
    const isSteel = worn.shoulders.mat === 'steel';
    for (const sx of [-1, 1]) {
      ctx.fillStyle = sc; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .8 * k;
      ctx.beginPath(); ctx.ellipse(sx * 8.6 * k * bw, torsoTop[1] + 2 * k, 5.6 * k, 4.1 * k, sx * -.18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = isSteel ? shade(MAT.steel, 1.22) : MAT.brass; ctx.lineWidth = .85 * k;
      ctx.beginPath(); ctx.arc(sx * 8.6 * k * bw, torsoTop[1] + 2.2 * k, 3.6 * k, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      if (!isSteel) {
        ctx.fillStyle = MAT.brass;
        ctx.beginPath(); ctx.arc(sx * 8.6 * k * bw, torsoTop[1] + .6 * k, .8 * k, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Layer 18-22: neck, head, face, hair, headgear
  const hx = neck[0] + Math.sin(rad(p.head)) * 2, hy = neck[1] - 10 * k, fw = 7.5 * k * (id.face ?? 1), fh = 9 * k * (id.jaw ?? 1);
  ctx.fillStyle = skin; ctx.strokeStyle = MAT.ink; ctx.lineWidth = .65 * k;
  ctx.fillRect(neck[0] - 2.5 * k, neck[1] - 3 * k, 5 * k, 5 * k);
  const helm = worn.head, closed = helm?.part === 'greathelm';
  if (!closed) {
    ctx.beginPath(); ctx.ellipse(hx, hy, fw, fh, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = hsl(...(id.eyes ?? [30, 40, 25]));
    ctx.beginPath(); ctx.arc(hx + 3 * k, hy - 1 * k, 1.15 * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = shade('#6b4a3a', .9); ctx.lineWidth = .9;
    ctx.beginPath(); ctx.moveTo(hx + 1.5 * k, hy + 4.5 * k); ctx.lineTo(hx + 4.5 * k, hy + 4.5 * k + p.mouth * 1.5 * k); ctx.stroke();
    if (id.beard >= 0) {
      ctx.fillStyle = hair;
      ctx.beginPath(); ctx.ellipse(hx + 1 * k, hy + 5 * k, fw * .8, (3 + id.beard) * k * .9, 0, 0, Math.PI); ctx.fill();
    }
    if (!helm || helm.part === 'kettle' || helm.part === 'nasal') {
      ctx.fillStyle = hair;
      ctx.beginPath(); ctx.ellipse(hx - 1 * k, hy - fh * .45, fw * 1.05, fh * .6, 0, Math.PI, Math.PI * 2); ctx.fill();
      if (!helm && (id.hairStyle ?? 0) % 3 === 1) ctx.fillRect(hx - fw, hy - fh * .4, 3 * k, fh * 1.1);
    }
  }
  if (helm) {
    ctx.fillStyle = MAT[helm.mat] ?? MAT.steel;
    ctx.strokeStyle = MAT.ink; ctx.lineWidth = .85 * k;
    if (helm.part === 'coif') {
      ctx.beginPath(); ctx.ellipse(hx - 1 * k, hy - 1.5 * k, fw * 1.12, fh * .98, 0, Math.PI * .9, Math.PI * 2.1); ctx.fill(); ctx.stroke();
    } else if (helm.part === 'kettle') {
      ctx.beginPath(); ctx.ellipse(hx, hy - fh * .52, fw * .98, fh * .58, 0, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(hx - fw * 1.65, hy - fh * .55, fw * 3.3, 2.2 * k, 1 * k); ctx.fill(); ctx.stroke();
    } else if (helm.part === 'nasal') {
      ctx.beginPath(); ctx.moveTo(hx - fw * 1.05, hy - fh * .25); ctx.quadraticCurveTo(hx, hy - fh * 1.55, hx + fw * 1.05, hy - fh * .25); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shade(MAT.steel, .88); ctx.fillRect(hx - fw * 1.05, hy - fh * .35, fw * 2.1, 1.9 * k); ctx.strokeRect(hx - fw * 1.05, hy - fh * .35, fw * 2.1, 1.9 * k);
      ctx.fillRect(hx + 2.3 * k, hy - fh * .35, 1.5 * k, 6.2 * k); ctx.strokeRect(hx + 2.3 * k, hy - fh * .35, 1.5 * k, 6.2 * k);
    } else if (helm.part === 'greathelm') {
      ctx.beginPath(); ctx.roundRect(hx - fw, hy - fh, fw * 2, fh * 2, 1.5 * k); ctx.fill(); ctx.stroke();
      ctx.fillStyle = MAT.gold; ctx.fillRect(hx - fw, hy - 2.3 * k, fw * 2, 1.3 * k); ctx.fillRect(hx + .6 * k, hy - fh, 1.4 * k, fh * 2);
      ctx.fillStyle = '#14100d'; ctx.fillRect(hx - fw * .25, hy - 1.5 * k, fw * 1.25, 1.5 * k);
      ctx.fillStyle = shade(MAT.steel, .78); ctx.fillRect(hx - fw, hy - fh, fw * 2, 2.2 * k);
      // breath holes
      ctx.fillStyle = '#14100d';
      for (const bx of [2.5, 4.5, 6.0]) ctx.fillRect(hx + bx * k - 1 * k, hy + 3.5 * k, .9 * k, .9 * k);
    }
  }

  // Layer 23-27: near arm, ring, held weapon, storied glint
  const [hfx, hfy] = drawArm(shoulderFront, p.shR, p.elR, true);
  if (worn.main) {
    if (p.weaponOut) weaponShape(ctx, worn.main.part, worn.main.mat, hfx, hfy, p.shR + p.elR + (weapon === 'spear' ? 90 : 0), k);
    if (worn.main.storied) glint(ctx, hfx + 3 * k, hfy - 9 * k, k, t);
  }
  ctx.restore();
}

export function drawFigure(ctx, ap, opts = {}) {
  return drawFigureProcedural(ctx, ap, opts);
}

// A small four-pointed glint that marks a storied item. Visual only: fame gives no purchasable power.
function glint(ctx, x, y, k, t = 0) {
  const r = (2.6 + Math.sin(t * 4) * .6) * k; ctx.save(); ctx.fillStyle = 'rgba(255,243,196,.95)'; ctx.beginPath();
  ctx.moveTo(x, y - r * 1.8); ctx.lineTo(x + r * .35, y - r * .35); ctx.lineTo(x + r * 1.8, y); ctx.lineTo(x + r * .35, y + r * .35); ctx.lineTo(x, y + r * 1.8); ctx.lineTo(x - r * .35, y + r * .35); ctx.lineTo(x - r * 1.8, y); ctx.lineTo(x - r * .35, y - r * .35); ctx.closePath(); ctx.fill(); ctx.restore();
}

// Bake a sprite sheet: one row per animation, ANIMS[anim] frames each. Returns {canvas, frames: {anim: [x,y,w,h][]}}.
export function bakeSheet(ap, {anims = Object.keys(ANIMS), scale = 1} = {}) {
  const w = Math.round(FRAME.w * scale), h = Math.round(FRAME.h * scale), cols = Math.max(...anims.map(a => ANIMS[a]));
  const canvas = Object.assign(document.createElement('canvas'), {width: w * cols, height: h * anims.length});
  const ctx = canvas.getContext('2d'), frames = {};
  anims.forEach((anim, row) => {
    frames[anim] = [];
    for (let i = 0; i < ANIMS[anim]; i++) { drawFigure(ctx, ap, {anim, t: i / ANIMS[anim], x: i * w + w / 2, y: row * h + Math.round(116 * scale), scale}); frames[anim].push([i * w, row * h, w, h]); }
  });
  return {canvas, frames, frameWidth: w, frameHeight: h, devArt: DEV_ART};
}

// A 4-frame walking strip sized for the isometric town (same contract as iso-painter.js paintFigure).
export function bakeTownStrip(ap, {res = 1.5, self = false} = {}) {
  const scale = .46 * res, fw = Math.round(52 * scale), fh = Math.round(118 * scale), frames = 4;
  const c = document.createElement('canvas'); c.width = fw * frames; c.height = fh; const ctx = c.getContext('2d');
  for (let i = 0; i < frames; i++) {
    drawFigure(ctx, ap, {anim: ap.worn?.mount ? 'mounted' : 'walk', t: i / frames, x: i * fw + fw / 2, y: fh - 2 * scale, scale: ap.worn?.mount ? scale * .8 : scale});
    if (self) { ctx.fillStyle = 'rgba(255,224,138,.95)'; ctx.beginPath(); ctx.moveTo(i * fw + fw / 2 - 4 * res, 3 * res); ctx.lineTo(i * fw + fw / 2 + 4 * res, 3 * res); ctx.lineTo(i * fw + fw / 2, 8 * res); ctx.fill(); }
  }
  return {canvas: c, frameWidth: fw, frameHeight: fh, frames, res, devArt: DEV_ART};
}
