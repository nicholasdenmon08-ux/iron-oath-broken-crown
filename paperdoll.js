// Paper-doll character renderer (v0.40 Phase II, workstream C). TEMPORARY DEVELOPMENT ART: every layer is drawn
// procedurally on one shared skeleton so the pipeline (appearance model -> layers -> animation -> sprite
// sheet) can be built and tested before finished artwork exists. Finished Merlin layers will replace the
// draw functions per part while keeping the same joints and attachment points (docs/character-rendering.md).
// Shared rig: one pose per animation frame drives every layer (body, clothing, armour, weapon, shield, mount),
// so equipment never needs its own animation.

export const DEV_ART = true;
export const FRAME = {w: 96, h: 128}; // one sprite frame at scale 1; feet at y = 116 (mounted: horse hooves)
export const ANIMS = {idle: 8, walk: 8, run: 8, talk: 8, work: 8, draw: 6, sheathe: 6, attack: 6, block: 6, gesture: 8, mounted: 8};

const MAT = {steel: '#a3acb4', iron: '#6f6a64', mail: '#8c9399', leather: '#7a4f2c', linen: '#d9cfb8', quilted: '#cdbf9a', wood: '#8a5a2e', gold: '#d4a93a', ash: '#b08d57', bay: '#6b3f22', grey: '#a29f99'};
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f)))); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); };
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
    case 'gesture': p.shR = -150 + 30 * s; p.elR = 20 + 20 * s; p.head = 4; break; // a raised greeting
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
  ctx.save(); ctx.beginPath();
  if (shape === 'round') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'banner' || shape === 'surcoat') ctx.rect(x, y, w, h);
  else { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h * .55); ctx.quadraticCurveTo(x + w, y + h * .9, x + w / 2, y + h); ctx.quadraticCurveTo(x, y + h * .9, x, y + h * .55); ctx.closePath(); }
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
  if (charge !== 'none' && w >= 10) { // a simple mark per charge; finished charges will come from the art pipeline
    const cx = x + w / 2, cy = y + h * .42, r = Math.min(w, h) * .18;
    ctx.fillStyle = d === 'plain' || d === 'fess' || d === 'pale' ? o : f; ctx.strokeStyle = shade(ctx.fillStyle, .6); ctx.lineWidth = 1;
    ctx.beginPath();
    if (charge === 'star') for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
    else if (charge === 'crescent') { ctx.arc(cx, cy, r, .3 * Math.PI, 1.7 * Math.PI, true); ctx.arc(cx + r * .35, cy, r * .75, 1.7 * Math.PI, .3 * Math.PI, false); }
    else if (charge === 'tower') ctx.rect(cx - r * .6, cy - r, r * 1.2, r * 2);
    else if (charge === 'key') { ctx.arc(cx, cy - r * .6, r * .4, 0, Math.PI * 2); ctx.rect(cx - r * .1, cy - r * .2, r * .2, r * 1.4); }
    else if (charge === 'rose') for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; ctx.moveTo(cx, cy); ctx.arc(cx + Math.cos(a) * r * .5, cy + Math.sin(a) * r * .5, r * .45, 0, Math.PI * 2); }
    else ctx.ellipse(cx, cy, r * .8, r, 0, 0, Math.PI * 2); // lion, eagle, boar, stag: a roundel until finished charges exist
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  ctx.save(); ctx.strokeStyle = 'rgba(20,16,12,.7)'; ctx.lineWidth = 1; ctx.beginPath();
  if (shape === 'round') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else if (shape === 'heater') { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h * .55); ctx.quadraticCurveTo(x + w, y + h * .9, x + w / 2, y + h); ctx.quadraticCurveTo(x, y + h * .9, x, y + h * .55); ctx.closePath(); }
  ctx.stroke(); ctx.restore();
}

// --- the figure ------------------------------------------------------------------------------------------
function limb(ctx, x, y, len, angle, width, color) { // returns end point
  const ex = x + Math.sin(rad(angle)) * len, ey = y + Math.cos(rad(angle)) * len;
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
  return [ex, ey];
}
function weaponShape(ctx, part, mat, hx, hy, angle, k) {
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(rad(-angle) + Math.PI); ctx.lineCap = 'round';
  const metal = MAT[mat] ?? MAT.steel;
  if (part === 'sword') { ctx.fillStyle = '#5a3d22'; ctx.fillRect(-1.2 * k, -3 * k, 2.4 * k, 6 * k); ctx.fillStyle = MAT.gold; ctx.fillRect(-4 * k, 3 * k, 8 * k, 1.6 * k); ctx.fillStyle = metal; ctx.beginPath(); ctx.moveTo(-1.6 * k, 4.6 * k); ctx.lineTo(1.6 * k, 4.6 * k); ctx.lineTo(0, 30 * k); ctx.closePath(); ctx.fill(); }
  else if (part === 'axe' || part === 'pollaxe') { const L = part === 'pollaxe' ? 40 : 22; ctx.strokeStyle = MAT.ash; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(0, -4 * k); ctx.lineTo(0, L * k); ctx.stroke(); ctx.fillStyle = metal; ctx.beginPath(); ctx.moveTo(0, (L - 8) * k); ctx.quadraticCurveTo(9 * k, (L - 9) * k, 8 * k, (L + 1) * k); ctx.lineTo(0, (L - 2) * k); ctx.fill(); if (part === 'pollaxe') ctx.fillRect(-4 * k, (L - 4) * k, 4 * k, 2 * k); }
  else if (part === 'spear') { ctx.strokeStyle = MAT.ash; ctx.lineWidth = 1.8 * k; ctx.beginPath(); ctx.moveTo(0, -14 * k); ctx.lineTo(0, 40 * k); ctx.stroke(); ctx.fillStyle = MAT.iron; ctx.beginPath(); ctx.moveTo(-2 * k, 40 * k); ctx.lineTo(2 * k, 40 * k); ctx.lineTo(0, 48 * k); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function horse(ctx, x, y, k, color, t, arms, caparison) {
  const s = Math.sin(t * Math.PI * 2);
  ctx.save(); ctx.fillStyle = color; ctx.strokeStyle = shade(color, .6); ctx.lineWidth = 3 * k; ctx.lineCap = 'round';
  for (const [dx, ph] of [[-16, 0], [-10, .5], [14, .5], [20, 0]]) { const a = Math.sin((t + ph) * Math.PI * 2) * 22; ctx.beginPath(); ctx.moveTo(x + dx * k, y - 18 * k); ctx.lineTo(x + dx * k + Math.sin(rad(a)) * 18 * k, y - 18 * k + Math.cos(rad(a)) * 18 * k); ctx.stroke(); }
  ctx.beginPath(); ctx.ellipse(x, y - 26 * k + s * k, 24 * k, 10 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 18 * k, y - 30 * k); ctx.lineTo(x + 30 * k, y - 48 * k + s * k); ctx.lineTo(x + 38 * k, y - 44 * k + s * k); ctx.lineTo(x + 26 * k, y - 26 * k); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = shade(color, .45); ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(x - 24 * k, y - 28 * k); ctx.quadraticCurveTo(x - 32 * k, y - 20 * k + s * 2 * k, x - 30 * k, y - 10 * k); ctx.stroke();
  if (caparison && arms) { ctx.globalAlpha = .92; drawArms(ctx, arms, x - 22 * k, y - 34 * k, 40 * k, 14 * k, 'banner'); ctx.globalAlpha = 1; }
  ctx.fillStyle = '#5a3d22'; ctx.fillRect(x - 6 * k, y - 38 * k + s * k, 14 * k, 5 * k); // saddle
  ctx.restore();
}

// Draw one character frame. x,y = feet position; facing 1 right / -1 left.
export function drawFigure(ctx, ap, {anim = 'idle', t = 0, x = FRAME.w / 2, y = 116, scale = 1, facing = 1} = {}) {
  const worn = ap.worn ?? {}, id = ap.identity ?? {}, body = ap.body ?? {}, mounted = anim === 'mounted' && worn.mount;
  const weapon = worn.main ? (worn.main.part === 'pollaxe' ? 'axe' : worn.main.part) : null;
  const p = pose(anim, t, weapon), k = scale * (body.stage === 'child' ? .62 : body.stage === 'youth' ? .85 : 1) * (body.height ?? 1);
  const bw = {slight: .9, average: 1, sturdy: 1.1, broad: 1.2}[body.build] ?? 1;
  const skin = hsl(...(id.skin ?? [25, 40, 60])), hair = hsl(...(id.hair ?? [25, 40, 25]));
  const cloth = ap.dress?.cloth ?? '#6b5a44', trim = ap.dress?.trim ?? '#c8b48a';
  const mat = slot => worn[slot] ? (MAT[worn[slot].mat] ?? cloth) : null;
  ctx.save(); ctx.translate(x, y); ctx.scale(facing, 1);
  if (mounted) { horse(ctx, 0, 0, scale, MAT[worn.mount.mat] ?? MAT.bay, t, ap.heraldry, worn.mount.heraldic); ctx.translate(0, -34 * scale); }
  const hipY = -46 * k + p.bob * scale, hip = [0, hipY];
  ctx.rotate(rad(p.lean) * .3);
  const torsoTop = [0, hipY - 30 * k], neck = [Math.sin(rad(p.lean)) * 4 * k, hipY - 32 * k];
  const legCol = mat('legs') ?? shade(cloth, .7), shoe = mat('feet') ?? '#3b2a1c', armCol = mat('arms') ?? (worn.torso ? mat('torso') : cloth);
  // cloak behind
  if (worn.cloak && !worn.cloak.heraldic) { ctx.fillStyle = shade(cloth, .8); ctx.beginPath(); ctx.moveTo(-9 * k * bw, torsoTop[1]); ctx.lineTo(9 * k * bw, torsoTop[1]); ctx.lineTo(13 * k * bw - p.hipL * .1, hipY + 26 * k); ctx.lineTo(-15 * k * bw - p.hipL * .2, hipY + 28 * k); ctx.closePath(); ctx.fill(); }
  // far leg and arm
  const leg = (hipA, kneeA) => { if (mounted) { const [kx, ky] = limb(ctx, 4 * k, hipY, 16 * k, 60, 7 * k * bw, legCol); limb(ctx, kx, ky, 15 * k, 0, 6 * k, legCol); return; } const [kx, ky] = limb(ctx, hip[0], hip[1], 22 * k, hipA, 7.5 * k * bw, legCol); const [fx, fy] = limb(ctx, kx, ky, 21 * k, hipA - kneeA, 6.5 * k, legCol); ctx.fillStyle = shoe; ctx.beginPath(); ctx.ellipse(fx + 3 * k, fy, 5.5 * k, 2.8 * k, 0, 0, Math.PI * 2); ctx.fill(); };
  leg(p.hipR, p.kneeR);
  const shoulderBack = [neck[0] - 7 * k * bw, neck[1] + 4 * k], shoulderFront = [neck[0] + 5 * k * bw, neck[1] + 4 * k];
  const [ebx, eby] = limb(ctx, ...shoulderBack, 15 * k, p.shL, 6 * k, armCol), [hbx, hby] = limb(ctx, ebx, eby, 14 * k, p.shL + p.elL, 5 * k, armCol);
  ctx.fillStyle = mat('hands') ?? skin; ctx.beginPath(); ctx.arc(hbx, hby, 2.6 * k, 0, Math.PI * 2); ctx.fill();
  // shield on the far arm (or on the back when a two-handed weapon is out)
  if (worn.off) { const sw = (worn.off.part === 'round' ? 20 : 17) * k, sh = (worn.off.part === 'round' ? 20 : 23) * k; const sx = p.weaponOut || anim === 'block' ? hbx - sw * .3 : -sw * .5 - 4 * k, sy = p.weaponOut || anim === 'block' ? hby - sh * .6 : torsoTop[1] + 4 * k; drawArms(ctx, ap.heraldry, sx, sy, sw, sh, worn.off.part === 'round' ? 'round' : 'heater'); }
  // a sheathed sword hangs at the hip and other weapons are slung on the back: behind the body
  if (worn.main && !p.weaponOut) { if (worn.main.part === 'sword') weaponShape(ctx, 'sword', worn.main.mat, -6 * k, hipY - 1 * k, 160, k); else weaponShape(ctx, worn.main.part, worn.main.mat, -6 * k, torsoTop[1] + 2 * k, worn.main.part === 'spear' ? 200 : 195, k); }
  // near leg, torso
  leg(p.hipL, p.kneeL);
  const torsoCol = mat('torso') ?? cloth;
  ctx.fillStyle = torsoCol; ctx.beginPath(); ctx.moveTo(-9 * k * bw, torsoTop[1]); ctx.lineTo(9 * k * bw, torsoTop[1]); ctx.lineTo(8 * k * bw, hipY + (worn.torso?.part === 'hauberk' || !worn.torso ? 9 : 3) * k); ctx.lineTo(-8 * k * bw, hipY + (worn.torso?.part === 'hauberk' || !worn.torso ? 9 : 3) * k); ctx.closePath(); ctx.fill();
  if (worn.torso?.mat === 'mail') { ctx.fillStyle = 'rgba(40,44,48,.35)'; for (let yy = torsoTop[1] + 2 * k; yy < hipY + 8 * k; yy += 2.2 * k) for (let xx = -7 * k * bw; xx < 7 * k * bw; xx += 2.2 * k) ctx.fillRect(xx + (yy % 2), yy, .9 * k, .9 * k); }
  if (worn.torso?.part === 'gambeson') { ctx.strokeStyle = 'rgba(80,60,30,.35)'; ctx.lineWidth = .8; for (let yy = torsoTop[1] + 4 * k; yy < hipY + 8 * k; yy += 4 * k) { ctx.beginPath(); ctx.moveTo(-8 * k * bw, yy); ctx.lineTo(8 * k * bw, yy); ctx.stroke(); } }
  if (worn.torso?.part === 'plates') { ctx.fillStyle = shade(MAT.steel, .8); for (let i = 0; i < 4; i++) ctx.fillRect(-8 * k * bw, torsoTop[1] + (4 + i * 7) * k, 16 * k * bw, 1.4 * k); }
  if (worn.cloak?.heraldic) drawArms(ctx, ap.heraldry, -7 * k * bw, torsoTop[1] + 2 * k, 14 * k * bw, 28 * k, 'surcoat');
  ctx.fillStyle = trim; ctx.fillRect(-8.5 * k * bw, hipY - 1 * k, 17 * k * bw, 2.4 * k); // belt
  if (worn.accessory?.part === 'belt') { ctx.fillStyle = MAT.leather; ctx.fillRect(4 * k, hipY + 1 * k, 4 * k, 5 * k); }
  if (worn.shoulders) { ctx.fillStyle = mat('shoulders'); for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 8 * k * bw, torsoTop[1] + 2 * k, 5 * k, 3.5 * k, 0, 0, Math.PI * 2); ctx.fill(); } }
  // head
  const hx = neck[0] + Math.sin(rad(p.head)) * 2, hy = neck[1] - 10 * k, fw = 7.5 * k * (id.face ?? 1), fh = 9 * k * (id.jaw ?? 1);
  ctx.fillStyle = skin; ctx.fillRect(neck[0] - 2.5 * k, neck[1] - 3 * k, 5 * k, 5 * k);
  const helm = worn.head, closed = helm?.part === 'greathelm';
  if (!closed) {
    ctx.beginPath(); ctx.ellipse(hx, hy, fw, fh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hsl(...(id.eyes ?? [30, 40, 25])); ctx.beginPath(); ctx.arc(hx + 3 * k, hy - 1 * k, 1.1 * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = shade('#6b4a3a', 1); ctx.lineWidth = .9; ctx.beginPath(); ctx.moveTo(hx + 1.5 * k, hy + 4.5 * k); ctx.lineTo(hx + 4.5 * k, hy + 4.5 * k + p.mouth * 1.5 * k); ctx.stroke();
    if (id.beard >= 0) { ctx.fillStyle = hair; ctx.beginPath(); ctx.ellipse(hx + 1 * k, hy + 5 * k, fw * .8, (3 + id.beard) * k * .9, 0, 0, Math.PI); ctx.fill(); }
    if (!helm || helm.part === 'kettle' || helm.part === 'nasal') { ctx.fillStyle = hair; ctx.beginPath(); ctx.ellipse(hx - 1 * k, hy - fh * .45, fw * 1.05, fh * .6, 0, Math.PI, Math.PI * 2); ctx.fill(); if (!helm && (id.hairStyle ?? 0) % 3 === 1) ctx.fillRect(hx - fw, hy - fh * .4, 3 * k, fh * 1.1); }
  }
  if (helm) {
    ctx.fillStyle = MAT[helm.mat] ?? MAT.steel;
    if (helm.part === 'coif') { ctx.beginPath(); ctx.ellipse(hx - 1 * k, hy - 2 * k, fw * 1.1, fh * .95, 0, Math.PI * .95, Math.PI * 2.05); ctx.fill(); }
    if (helm.part === 'kettle') { ctx.beginPath(); ctx.ellipse(hx, hy - fh * .55, fw * .95, fh * .55, 0, Math.PI, Math.PI * 2); ctx.fill(); ctx.fillRect(hx - fw * 1.6, hy - fh * .55, fw * 3.2, 1.8 * k); }
    if (helm.part === 'nasal') { ctx.beginPath(); ctx.ellipse(hx, hy - fh * .35, fw * 1.02, fh * .75, 0, Math.PI, Math.PI * 2); ctx.fill(); ctx.fillRect(hx + 2.4 * k, hy - fh * .4, 1.4 * k, 6 * k); }
    if (helm.part === 'greathelm') { ctx.fillRect(hx - fw, hy - fh, fw * 2, fh * 2); ctx.fillStyle = '#1b1712'; ctx.fillRect(hx - fw * .2, hy - 2 * k, fw * 1.2, 1.4 * k); ctx.fillStyle = shade(MAT.steel, .75); ctx.fillRect(hx - fw, hy - fh, fw * 2, 2 * k); }
  }
  // near arm and main weapon
  const [efx, efy] = limb(ctx, ...shoulderFront, 15 * k, p.shR, 6 * k, armCol), [hfx, hfy] = limb(ctx, efx, efy, 14 * k, p.shR + p.elR, 5 * k, armCol);
  if (worn.main) {
    if (p.weaponOut) weaponShape(ctx, worn.main.part, worn.main.mat, hfx, hfy, p.shR + p.elR + (weapon === 'spear' ? 90 : 0), k);
    if (worn.main.storied) glint(ctx, hfx + 3 * k, hfy - 9 * k, k, t); // an heirloom or storied weapon, earned through recorded history
  }
  ctx.fillStyle = mat('hands') ?? skin; ctx.beginPath(); ctx.arc(hfx, hfy, 2.6 * k, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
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

// A 4-frame walking strip sized for the isometric town (same contract as iso-painter.js paintFigure: frames
// laid out horizontally, feet at the bottom centre, frame 0 used when standing).
export function bakeTownStrip(ap, {res = 1.5, self = false} = {}) {
  const scale = .46 * res, fw = Math.round(52 * scale), fh = Math.round(118 * scale), frames = 4;
  const c = document.createElement('canvas'); c.width = fw * frames; c.height = fh; const ctx = c.getContext('2d');
  for (let i = 0; i < frames; i++) {
    drawFigure(ctx, ap, {anim: ap.worn?.mount ? 'mounted' : 'walk', t: i / frames, x: i * fw + fw / 2, y: fh - 2 * scale, scale: ap.worn?.mount ? scale * .8 : scale});
    if (self) { ctx.fillStyle = 'rgba(255,224,138,.95)'; ctx.beginPath(); ctx.moveTo(i * fw + fw / 2 - 4 * res, 3 * res); ctx.lineTo(i * fw + fw / 2 + 4 * res, 3 * res); ctx.lineTo(i * fw + fw / 2, 8 * res); ctx.fill(); }
  }
  return {canvas: c, frameWidth: fw, frameHeight: fh, frames, res, devArt: DEV_ART};
}
