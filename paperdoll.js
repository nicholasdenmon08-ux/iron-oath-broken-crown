// Paper-doll & approved knight 2D character renderer (v0.40 Phase II; character-centric redesign by Gravity).
// NO procedural stick-figure / geometric human drawing: player-facing figures render ONLY as:
//   1. Approved Delmont knight 2D art (#46 sprite layers with cloth-shaded runtime heraldry, or high-res hero image).
//   2. Approved character portrait image inside an engraved medallion frame, when provided.
//   3. Honest antique-gold/steel heraldic house crest medallion (non-character fallback) otherwise.
// Test-only sword/shield overlay sheets (notRelease: true, #7930489080) default to OFF (allowTestOnlyProps = false).
// Never substitutes a knight for a non-knight; never claims a fused body sheet is interchangeable modular gear.

import {signedFetch} from './signed-fetch.js';

export const DEV_ART = false;
export const NO_STICK_FIGURES = true;
export const FRAME = {w: 96, h: 128};
export const ANIMS = {idle: 8, walk: 8, run: 8, talk: 8, work: 8, draw: 6, sheathe: 6, attack: 6, block: 6, gesture: 8, mounted: 8};

export const LAYER_ORDER = [
  'ground-shadow', 'mount-back', 'cloak-back', 'off-back', 'weapon-back',
  'leg-far', 'foot-far', 'arm-far', 'hand-far', 'off-held',
  'leg-near', 'foot-near', 'torso-base', 'torso-garment', 'surcoat-heraldry',
  'belt', 'accessory-belt', 'shoulders', 'neck', 'head-base',
  'face-features', 'hair', 'head-gear', 'arm-near', 'hand-near',
  'accessory-ring', 'weapon-held', 'glint',
];

export const LAYER_SPEC = {
  head:      {slot: 'head',      z: 22, anchor: 'head',      parts: ['coif', 'kettle', 'nasal', 'greathelm'], interchangeable: true, fused: false},
  torso:     {slot: 'torso',     z: 13, anchor: 'torso',     parts: ['tunic', 'gambeson', 'hauberk', 'plates'], interchangeable: true, fused: false},
  shoulders: {slot: 'shoulders', z: 17, anchor: 'shoulder',  parts: ['pauldron'], interchangeable: true, fused: false},
  arms:      {slot: 'arms',      z: 23, anchor: 'forearm',   parts: ['bracer'], interchangeable: true, fused: false},
  hands:     {slot: 'hands',     z: 24, anchor: 'hand',      parts: ['glove'], interchangeable: true, fused: false},
  legs:      {slot: 'legs',      z: 10, anchor: 'hip',       parts: ['hose'], interchangeable: true, fused: false},
  feet:      {slot: 'feet',      z: 11, anchor: 'foot',      parts: ['shoe', 'boot'], interchangeable: true, fused: false},
  cloak:     {slot: 'cloak',     z: 2,  anchor: 'torso',     parts: ['cloak', 'surcoat'], interchangeable: true, fused: false},
  main:      {slot: 'main',      z: 26, anchor: 'hand.R',    parts: ['sword', 'axe', 'spear', 'pollaxe'], interchangeable: true, fused: false},
  off:       {slot: 'off',       z: 9,  anchor: 'forearm.L', parts: ['round', 'heater'], interchangeable: true, fused: false},
  accessory: {slot: 'accessory', z: 16, anchor: 'hip',       parts: ['belt', 'ring'], interchangeable: true, fused: false},
  mount:     {slot: 'mount',     z: 1,  anchor: 'saddle',    parts: ['horse'], interchangeable: true, fused: false},
};

export const KNIGHT46_LAYER_MAP = Object.freeze({
  head:      {layerMode: 'fused',       interchangeable: false, transparent: true},
  torso:     {layerMode: 'fused',       interchangeable: false, transparent: true},
  shoulders: {layerMode: 'fused',       interchangeable: false, transparent: true},
  arms:      {layerMode: 'fused',       interchangeable: false, transparent: true},
  hands:     {layerMode: 'fused',       interchangeable: false, transparent: true},
  legs:      {layerMode: 'fused',       interchangeable: false, transparent: true},
  feet:      {layerMode: 'fused',       interchangeable: false, transparent: true},
  main:      {layerMode: 'independent', interchangeable: true,  transparent: true, testOnly: true},
  off:       {layerMode: 'independent', interchangeable: true,  transparent: true, testOnly: true},
});

// Antiqued medieval textile dyes (desaturated & deepened so bright flat colours never wash out cloth folds).
const FABRIC_TINT = {
  '#d4a93a': '#b38d3a', // antique woven gold (replaces flat bright yellow)
  '#e8e4d8': '#c9c3b6', // unbleached linen argent
  '#a3272a': '#7d2629', // deep madder gules
  '#2b4f8c': '#27436e', // woad azure
  '#2f6b3a': '#2c5434', // forest vert
  '#23201d': '#1f1c1a', // charcoal sable
  '#5e3570': '#4c2d59', // tyrian purpure
};
const fabricColour = (hex, fallback = '#b38d3a') => FABRIC_TINT[String(hex ?? '').toLowerCase()] ?? hex ?? fallback;

export function isKnightLook(ap) {
  const w = ap?.worn ?? {}, t = w.torso;
  if (!t) return false;
  return t.part === 'plates' || (t.mat === 'mail' && ['greathelm', 'kettle', 'nasal'].includes(w.head?.part));
}

export function classifyAppearanceLayers(ap, {assetLayers = null, knightActive = false, allowTestOnlyProps = false} = {}) {
  const worn = ap?.worn ?? {};
  const layers = assetLayers ?? (knightActive && isKnightLook(ap) ? KNIGHT46_LAYER_MAP : {});
  const result = {};
  for (const slot of Object.keys(LAYER_SPEC)) {
    const equipped = worn[slot] ?? null;
    const meta = layers[slot] ?? null;
    if (!meta) {
      result[slot] = {slot, equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null, mode: equipped ? 'tracked-no-layer' : 'empty', interchangeable: false, fallback: 'portrait-or-crest', note: equipped ? 'equipped authoritatively; independent modular art pending' : 'empty slot'};
      continue;
    }
    if (meta.testOnly && !allowTestOnlyProps) {
      result[slot] = {slot, equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null, mode: 'test-only-gated-off', interchangeable: false, fallback: 'tracked-only', note: 'test-only prop held off release'};
      continue;
    }
    if (meta.layerMode === 'fused' && meta.interchangeable !== false) {
      result[slot] = {slot, equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null, mode: 'fused-blocked', interchangeable: false, fallback: 'portrait-fallback', note: 'fused asset cannot masquerade as an interchangeable slot layer'};
      continue;
    }
    if (meta.layerMode === 'fused') {
      result[slot] = {slot, equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null, mode: 'fused-read-only', interchangeable: false, fallback: 'approved-knight-body', note: 'fused into approved Delmont knight body sheet'};
      continue;
    }
    result[slot] = {slot, equipped: equipped ? {type: equipped.type, name: equipped.name, part: equipped.part, mat: equipped.mat} : null, mode: meta.transparent === true ? 'independent-layer' : 'portrait-fallback', interchangeable: meta.transparent === true, fallback: meta.transparent === true ? null : 'portrait-fallback', note: meta.transparent === true ? 'independent transparent 2D overlay' : 'missing transparency; fallback required'};
  }
  return result;
}

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
};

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

export function drawArms(ctx, arms, x, y, w, h, shape = 'heater', {textile = false} = {}) {
  const rawF = arms?.colours?.field ?? '#7a2e2e', rawO = arms?.colours?.other ?? '#d4a93a';
  const f = textile ? fabricColour(rawF, '#7d2629') : rawF;
  const o = textile ? fabricColour(rawO, '#b38d3a') : rawO;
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
    const cx = x + w / 2, chief = d === 'fess', cy = y + h * (chief ? .19 : .42), r = Math.min(w, h) * (chief ? .14 : .18); // above a fess, as on the castle banners, not lost on it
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
  // Woven linen grain & subtle vertical drapery shading when painting onto cloth
  if (textile) {
    ctx.fillStyle = 'rgba(20,14,8,.10)';
    for (let yy = y; yy < y + h; yy += 2) ctx.fillRect(x, yy, w, 1);
    ctx.fillStyle = 'rgba(255,244,218,.08)';
    for (let xx = x; xx < x + w; xx += 3) ctx.fillRect(xx, y, 1, h);
    if (typeof ctx.createLinearGradient === 'function') {
      const grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, 'rgba(12,8,5,.38)');
      grad.addColorStop(.28, 'rgba(255,242,210,.08)');
      grad.addColorStop(.68, 'rgba(0,0,0,.05)');
      grad.addColorStop(1, 'rgba(12,8,5,.42)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
    }
  }
  ctx.restore();
  if (!textile) {
    ctx.save(); outline();
    ctx.strokeStyle = 'rgba(212,169,58,.82)';
    ctx.lineWidth = Math.max(1.2, w * .055);
    ctx.stroke();
    if (shape === 'round') {
      ctx.fillStyle = '#b7c0c8'; ctx.strokeStyle = '#1a1511'; ctx.lineWidth = .8;
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, Math.max(1.8, w * .12), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}

export const K2D = {on: false, ok: false, why: 'not loaded', mod: null, kit: null};
export const B2D = {on: false, ok: false, why: 'not loaded', kit: null, kits: {}}; // kits: the figures a player may choose, by body (character-art.js)
export const bodyKit = ap => B2D.kits[ap?.figure] ?? null;

const armsKey = a => a ? [a.house ?? '', a.colours?.field, a.colours?.other, a.division, a.charge].join('|') : 'none';
const makeCv = (w, h, doc = globalThis.document) => Object.assign(doc.createElement('canvas'), {width: w, height: h});
const shaHex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');

// Paint canon arms using rich antiqued textile shading & woven grain (refuses cross division to match knight-core).
export function paintTabardArms(ctx, arms, w, h) {
  if (!arms || arms.division === 'cross') {
    ctx.fillStyle = '#c4beb2';
    ctx.fillRect(0, 0, w, h);
    return {neutral: true, why: arms?.division === 'cross' ? 'cross refused' : 'no arms'};
  }
  drawArms(ctx, arms, 0, 0, w, h, 'surcoat', {textile: true});
  return {neutral: false};
}

function scanMaskBoxes(mask, spec) {
  const [fw, fh] = spec.frame, g = mask.getContext('2d'), out = {};
  spec.rows.forEach((_, r) => {
    for (let c = 0; c < spec.cols; c++) {
      const d = g.getImageData(c * fw, r * fh, fw, fh).data;
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          if (d[(y * fw + x) * 4 + 3] > 90) {
            if (x < x0) x0 = x; if (x > x1) x1 = x;
            if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
        }
      }
      out[r + ',' + c] = x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
    }
  });
  return out;
}

export async function loadKnight2DFromBase(baseUrl = '/knight/2d', {fetcher = signedFetch, doc = globalThis.document, verifyHashes = true} = {}) {
  try {
    const clean = String(baseUrl).replace(/\/+$/, '');
    const mr = await fetcher(`${clean}/knight-sprites.json`, {credentials: 'same-origin'});
    if (!mr.ok) return {ok: false, why: `manifest unavailable (${mr.status})`};
    const man = await mr.json(), [fw, fh] = man.spec.frame, sheets = {};
    for (const name of ['body', 'body-mask', 'sword', 'shield', 'shield-mask']) {
      const r = await fetcher(`${clean}/${name}.png`, {credentials: 'same-origin'});
      if (!r.ok) return {ok: false, why: `${name}.png unavailable`};
      const buf = await r.arrayBuffer(), rec = man.files?.[name + '.png'];
      if (verifyHashes && rec) {
        if (buf.byteLength !== rec.bytes || await shaHex(buf) !== rec.sha256) return {ok: false, why: `${name}.png checksum mismatch`};
      }
      const img = await createImageBitmap(new Blob([buf], {type: 'image/png'}));
      const c = makeCv(img.width, img.height, doc);
      c.getContext('2d').drawImage(img, 0, 0);
      sheets[name] = c;
    }
    const boxes = {body: man.tabardBoxes ?? scanMaskBoxes(sheets['body-mask'], man.spec), shield: scanMaskBoxes(sheets['shield-mask'], man.spec)};
    return {ok: true, kit: {man, spec: man.spec, fw, fh, sheets, boxes, cache: new Map(), doc}};
  } catch (e) {
    return {ok: false, why: e?.message ?? String(e)};
  }
}

// Per-pixel luminance-modulated textile composite: keeps real folds, creases, AO, and leather belt shading.
export function tintedKnightSheet(kit, layer, arms) {
  const key = layer + '|' + armsKey(arms) + '|tex2';
  if (kit.cache.has(key)) return kit.cache.get(key);
  const src = kit.sheets[layer], mask = kit.sheets[layer + '-mask'];
  const out = makeCv(src.width, src.height, kit.doc), og = out.getContext('2d');
  const {fw, fh} = kit, srcCtx = src.getContext('2d'), maskCtx = mask.getContext('2d');
  og.drawImage(src, 0, 0);
  kit.spec.rows.forEach((_, r) => {
    for (let c = 0; c < kit.spec.cols; c++) {
      const b = kit.boxes[layer]?.[r + ',' + c];
      if (!b) continue;
      const sx = c * fw, sy = r * fh;
      const srcImg = srcCtx.getImageData(sx, sy, fw, fh);
      const mskImg = maskCtx.getImageData(sx, sy, fw, fh);
      const art = makeCv(b[2], b[3], kit.doc);
      paintTabardArms(art.getContext('2d'), arms, b[2], b[3]);
      const dye = art.getContext('2d').getImageData(0, 0, b[2], b[3]).data;
      const px = srcImg.data, md = mskImg.data;
      for (let y = b[1]; y < b[1] + b[3]; y++) {
        for (let x = b[0]; x < b[0] + b[2]; x++) {
          const i = (y * fw + x) * 4;
          const ma = md[i + 3] / 255;
          if (ma < 0.2 || px[i + 3] < 40) continue;
          // Preserve dark leather straps, shadows, and creases by computing relative luminance
          const luma = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
          if (luma < 0.28) continue; // leave deep shadows & leather belt untouched
          const di = ((y - b[1]) * b[2] + (x - b[0])) * 4;
          // Soft fabric blend modulated by source cloth luminance + subtle weave contrast
          const shadeF = Math.min(1.06, Math.max(0.28, luma * 0.94));
          const blend = Math.min(0.84, ma * 0.84);
          const tr = dye[di] * shadeF, tg = dye[di + 1] * shadeF, tb = dye[di + 2] * shadeF;
          px[i]     = Math.round(px[i]     * (1 - blend) + tr * blend);
          px[i + 1] = Math.round(px[i + 1] * (1 - blend) + tg * blend);
          px[i + 2] = Math.round(px[i + 2] * (1 - blend) + tb * blend);
        }
      }
      og.putImageData(srcImg, sx, sy);
    }
  });
  kit.cache.set(key, out);
  return out;
}

export function knightCellFor(kit, {anim = 'idle', t = 0, view = '3q'} = {}) {
  const walk = ['walk', 'run', 'mounted'].includes(anim);
  const v = view ?? (walk ? 'side' : '3q');
  const row = Math.max(0, kit.spec.rows.indexOf((walk ? 'walk-' : 'idle-') + v));
  return {row, col: walk ? Math.floor(((t % 1) + 1) % 1 * (kit.spec.walkFrames ?? 6)) % (kit.spec.walkFrames ?? 6) : 0};
}

// Draws approved Delmont knight sprite layers. Test-only sword/shield props are gated OFF by default.
export function drawKnightSprite2D(ctx, kit, ap, {anim = 'idle', t = 0, x = 48, y = 116, height = 104, facing = 1, view = '3q', allowTestOnlyProps = false} = {}) {
  const {row, col} = knightCellFor(kit, {anim, t, view});
  const sd = height / (kit.spec.footY - 14);
  const fw = kit.fw, fh = kit.fh, dx = -fw / 2 * sd, dy = -kit.spec.footY * sd;
  const worn = ap?.worn ?? {};
  const arms = ap?.heraldry ?? null;
  const showSword = allowTestOnlyProps && worn.main?.part === 'sword';
  const showShield = allowTestOnlyProps && (worn.off?.part === 'heater' || worn.off?.part === 'round');

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.beginPath(); ctx.ellipse(0, 2, height * .22, height * .045, 0, 0, Math.PI * 2); ctx.fill();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const cell = sheet => ctx.drawImage(sheet, col * fw, row * fh, fw, fh, dx, dy, fw * sd, fh * sd);
  // Proper occlusion: slung shield behind torso in idle 3/4/side; body in center
  if (showShield && anim === 'idle') cell(tintedKnightSheet(kit, 'shield', worn.off?.heraldic === false ? null : arms));
  cell(tintedKnightSheet(kit, 'body', arms));
  if (showShield && anim !== 'idle') cell(tintedKnightSheet(kit, 'shield', worn.off?.heraldic === false ? null : arms));
  if (showSword) cell(kit.sheets.sword);
  ctx.restore();
  return {kind: 'approved-knight', row, col, sword: showSword, shield: showShield};
}

// High-resolution hero knight render (e.g. approved knight_v3_00003.png) blended cleanly over the dark stage.
export function drawHeroKnight(ctx, heroImg, {w, h}) {
  ctx.save();
  const s = Math.min((w * 0.94) / heroImg.width, (h * 0.96) / heroImg.height);
  const iw = heroImg.width * s, ih = heroImg.height * s;
  const ix = (w - iw) / 2, iy = h - ih - 6;
  ctx.drawImage(heroImg, ix, iy, iw, ih);
  ctx.restore();
  return {kind: 'hero-knight', sword: false, shield: false};
}

export function drawCrestFallback(ctx, ap, {x = 48, y = 116, scale = 1, portrait = null} = {}) {
  const h = 92 * scale, cy = y - h * .56, r = h * .38;
  ctx.save();
  if (portrait && portrait.width > 0 && portrait.height > 0) {
    ctx.beginPath(); ctx.ellipse(x, cy, r * .92, r * 1.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1611'; ctx.fill();
    ctx.save(); ctx.clip();
    const s = Math.max((r * 1.84) / portrait.width, (r * 2.24) / portrait.height);
    const pw = portrait.width * s, ph = portrait.height * s;
    ctx.drawImage(portrait, x - pw / 2, cy - ph * .44, pw, ph);
    ctx.restore();
    ctx.strokeStyle = '#c9a452'; ctx.lineWidth = Math.max(2, 2.2 * scale); ctx.stroke();
    ctx.restore();
    return {kind: 'approved-portrait'};
  }
  ctx.fillStyle = 'rgba(0,0,0,.32)';
  ctx.beginPath(); ctx.ellipse(x, cy + r * 1.05, r * .72, r * .16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#241e18'; ctx.strokeStyle = '#8e713c'; ctx.lineWidth = Math.max(1.6, 1.8 * scale);
  ctx.beginPath(); ctx.ellipse(x, cy, r * .96, r * 1.12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const sw = r * 1.15, sh = r * 1.38;
  drawArms(ctx, ap?.heraldry, x - sw / 2, cy - sh / 2, sw, sh, 'heater', {textile: true});
  ctx.strokeStyle = 'rgba(212,169,58,.72)'; ctx.lineWidth = Math.max(1.4, 1.6 * scale);
  ctx.beginPath(); ctx.moveTo(x - sw / 2, cy - sh / 2); ctx.lineTo(x + sw / 2, cy - sh / 2); ctx.lineTo(x + sw / 2, cy + sh * .05); ctx.quadraticCurveTo(x + sw / 2, cy + sh * .4, x, cy + sh / 2); ctx.quadraticCurveTo(x - sw / 2, cy + sh * .4, x - sw / 2, cy + sh * .05); ctx.closePath(); ctx.stroke();
  ctx.restore();
  return {kind: 'crest-fallback'};
}

export async function loadBaseCharacterFromBase(baseUrl = '/character/base', {fetcher = signedFetch, doc = globalThis.document, verifyHashes = true} = {}) {
  try {
    const clean = String(baseUrl).replace(/\/+$/, '');
    const mr = await fetcher(`${clean}/base-character.json`, {credentials: 'same-origin'});
    if (!mr.ok) return {ok: false, why: `base manifest unavailable (${mr.status})`};
    const man = await mr.json(), spec = man.spec;
    if (!spec?.frame || !Array.isArray(spec.rows)) return {ok: false, why: 'invalid base manifest spec'};
    const picture = async (file, rec) => { // a sheet, or null when it is missing or not the recorded picture
      const r = await fetcher(`${clean}/${file}`, {credentials: 'same-origin'}); if (!r.ok) return null;
      const buf = await r.arrayBuffer(); if (verifyHashes && rec?.sha256 && (buf.byteLength !== rec.bytes || await shaHex(buf) !== rec.sha256)) return null;
      const img = await createImageBitmap(new Blob([buf], {type: file.endsWith('.webp') ? 'image/webp' : 'image/png'})), c = makeCv(img.width, img.height, doc); c.getContext('2d').drawImage(img, 0, 0); return c;
    };
    const file = man.files?.['base.webp'] ? 'base.webp' : 'base.png', base = await picture(file, man.files?.[file]);
    if (!base) return {ok: false, why: file + ' unavailable or not as recorded'};
    const layers = {}, [fw, fh] = spec.frame;
    for (const [key, m] of Object.entries(man.layers ?? {})) if (m?.file && m.testOnly !== true)
      layers[key] = {sheet: null, load: () => picture(m.file, m), slot: m.slot, part: m.part ?? null, z: Number(m.z ?? LAYER_SPEC[m.slot]?.z ?? 15), transparent: m.transparent === true, box: m.box ?? null, arms: m.arms ?? null};
    return {ok: true, kit: {man, spec, fw, fh, base, baseBox: man.baseBox ?? null, layers, doc}};
  } catch (e) {
    return {ok: false, why: e?.message ?? String(e)};
  }
}

// The sheet for one worn piece: the exact piece and material, then the piece, then anything for that place.
const layerFor = (kit, slot, item) => kit.layers?.[`${slot}:${item.part}:${item.mat}`] ?? kit.layers?.[`${slot}:${item.part}`] ?? kit.layers?.[slot] ?? null;
// Pictures are fetched only when someone wears the piece. Until one arrives the figure is drawn without it; 'io:figure-ready' then says to draw again.
const fetchLayer = l => l.wait ??= Promise.resolve(l.load?.()).catch(() => null).then(c => { l.sheet = c; l.missing = !c; if (c && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('io:figure-ready')); });
export async function figureReady(ap, kit = bodyKit(ap)) { if (kit) await Promise.all(Object.entries(ap?.worn ?? {}).map(([slot, item]) => item && layerFor(kit, slot, item)).filter(l => l && !l.sheet && l.load).map(fetchLayer)); return !!kit; }

// Arms on a shield face or surcoat: the house's own arms, cut to the cloth and shaded by its folds.
function armsCell(kit, l, arms, row, col) {
  const key = [armsKey(arms), row, col].join('|'), memo = l.painted ??= new Map(); if (memo.has(key)) return memo.get(key);
  const [bx, by, bw, bh] = l.box ?? [0, 0, kit.fw, kit.fh], [x, y, w, h] = l.arms[row + ',' + col] ?? [bx, by, bw, bh], c = makeCv(bw, bh, kit.doc), g = c.getContext('2d');
  g.save(); g.translate(x - bx, y - by); if (arms) drawArms(g, arms, 0, 0, w, h, 'surcoat', {textile: true}); else { g.fillStyle = '#c4beb2'; g.fillRect(0, 0, w, h); } g.restore();
  g.globalCompositeOperation = 'destination-in'; g.drawImage(l.sheet, col * bw, row * bh, bw, bh, 0, 0, bw, bh); g.globalCompositeOperation = 'multiply'; g.drawImage(l.sheet, col * bw, row * bh, bw, bh, 0, 0, bw, bh);
  if (memo.size > 60) memo.clear(); memo.set(key, c); return c;
}

export function drawBaseCharacter2D(ctx, baseKit, ap, {anim = 'idle', t = 0, x = 48, y = 116, height = 104, facing = 1, view = '3q', allowTestOnlyProps = false} = {}) {
  const spec = baseKit.spec;
  const rows = spec.rows ?? ['idle-3q'];
  const walk = ['walk', 'run', 'mounted'].includes(anim);
  const v = view ?? (walk ? 'side' : '3q');
  const wanted = (walk ? 'walk-' : 'idle-') + v;
  const row = Math.max(0, rows.indexOf(wanted) >= 0 ? rows.indexOf(wanted) : rows.indexOf('idle-3q'));
  const col = walk ? Math.floor(((t % 1) + 1) % 1 * (spec.walkFrames ?? 1)) % Math.max(1, spec.walkFrames ?? 1) : 0;
  const footY = spec.footY ?? Math.round(baseKit.fh * 0.94);
  const sd = height / Math.max(1, footY - 14);
  const fw = baseKit.fw, fh = baseKit.fh, dx = -fw / 2 * sd, dy = -footY * sd;
  const worn = ap?.worn ?? {};

  const matched = [];
  const unlayeredEquipped = [];
  for (const [slot, item] of Object.entries(worn)) {
    if (!item) continue;
    const layer = layerFor(baseKit, slot, item);
    if (layer && layer.transparent && (!layer.testOnly || allowTestOnlyProps) && !layer.missing) {
      if (layer.sheet) matched.push(Object.assign(Object.create(layer), {slot})); else if (layer.load) fetchLayer(layer);
    } else {
      unlayeredEquipped.push(slot);
    }
  }
  matched.sort((a, b) => a.z - b.z);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.fillStyle = 'rgba(0,0,0,.38)';
  ctx.beginPath(); ctx.ellipse(0, 2, height * .20, height * .042, 0, 0, Math.PI * 2); ctx.fill();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Draw back layers (z < 12), base clothed character, then front/worn layers (z >= 12)
  const put = (sheet, box) => { const [x, y, w, h] = box ?? [0, 0, fw, fh]; ctx.drawImage(sheet, col * w, row * h, w, h, dx + x * sd, dy + y * sd, w * sd, h * sd); };
  const wear = l => { if (!l.arms || !baseKit.doc) return put(l.sheet, l.box); const [x, y, w, h] = l.box ?? [0, 0, fw, fh]; ctx.drawImage(armsCell(baseKit, Object.getPrototypeOf(l), ap?.heraldry, row, col), dx + x * sd, dy + y * sd, w * sd, h * sd); };
  for (const l of matched) if (l.z < 12) wear(l);
  put(baseKit.base, baseKit.baseBox);
  for (const l of matched) if (l.z >= 12) wear(l);
  ctx.restore();
  return {kind: 'approved-base-character', row, col, drawnLayers: matched.map(m => m.slot), unlayeredEquipped, sword: false, shield: false};
}

if (typeof document !== 'undefined' && typeof fetch === 'function') {
  try {
    const st = await signedFetch('/knight/2d/status.json', {credentials: 'same-origin'});
    if (st.ok && (await st.json()).enabled) {
      K2D.on = true; K2D.why = 'loading';
      const r = await loadKnight2DFromBase('/knight/2d');
      K2D.ok = r.ok; K2D.kit = r.kit ?? null; K2D.why = r.ok ? null : r.why;
    }
  } catch { /* flag off or offline: honest crest/portrait fallback */ }
  try {
    const bs = await signedFetch('/character/base/status.json', {credentials: 'same-origin'});
    if (bs.ok && (await bs.clone().json()).enabled) {
      B2D.on = true; B2D.why = 'loading';
      for (const body of (await bs.clone().json()).bodies ?? []) { const br = await loadBaseCharacterFromBase('/character/base/' + body); if (br.ok) { B2D.kits[body] = br.kit; B2D.ok = true; B2D.why = null; } else B2D.why ??= br.why; }
    }
  } catch { /* base character art optional until private volume / Option B supplies it */ }
}

const KNIGHT_PX = 104;

export function drawFigure(ctx, ap, opts = {}) {
  const {anim = 'idle', t = 0, x = FRAME.w / 2, y = 116, scale = 1, facing = 1, view = '3q', knightKit = null, baseKit = null, portrait = null, allowTestOnlyProps = false} = opts;
  const kit = knightKit ?? (K2D.ok ? K2D.kit : null);
  const own = baseKit ? null : bodyKit(ap), bkit = baseKit ?? own;
  const body = ap?.body ?? {};
  const height = KNIGHT_PX * scale * (body.stage === 'child' ? .62 : body.stage === 'youth' ? .85 : 1) * (body.height ?? 1);
  if (kit && isKnightLook(ap) && !own) {
    return drawKnightSprite2D(ctx, kit, ap, {anim, t, x, y, height, facing, view, allowTestOnlyProps});
  }
  if (bkit) {
    return drawBaseCharacter2D(ctx, bkit, ap, {anim, t, x, y, height, facing, view, allowTestOnlyProps});
  }
  return drawCrestFallback(ctx, ap, {x, y, scale, portrait});
}

export function bakeSheet(ap, {anims = Object.keys(ANIMS), scale = 1, knightKit = null, portrait = null} = {}) {
  const w = Math.round(FRAME.w * scale), h = Math.round(FRAME.h * scale), cols = Math.max(...anims.map(a => ANIMS[a]));
  const canvas = Object.assign(document.createElement('canvas'), {width: w * cols, height: h * anims.length});
  const ctx = canvas.getContext('2d'), frames = {};
  anims.forEach((anim, row) => {
    frames[anim] = [];
    for (let i = 0; i < ANIMS[anim]; i++) {
      drawFigure(ctx, ap, {anim, t: i / ANIMS[anim], x: i * w + w / 2, y: row * h + Math.round(116 * scale), scale, knightKit, portrait});
      frames[anim].push([i * w, row * h, w, h]);
    }
  });
  return {canvas, frames, frameWidth: w, frameHeight: h, devArt: DEV_ART, noStickFigures: NO_STICK_FIGURES};
}

export function bakeTownStrip(ap, {res = 1.5, self = false, knightKit = null, portrait = null} = {}) {
  const scale = .46 * res, fw = Math.round(52 * scale), fh = Math.round(118 * scale), frames = 4;
  const c = document.createElement('canvas'); c.width = fw * frames; c.height = fh; const ctx = c.getContext('2d');
  for (let i = 0; i < frames; i++) {
    drawFigure(ctx, ap, {anim: isKnightLook(ap) || bodyKit(ap) ? 'walk' : 'idle', t: i / frames, x: i * fw + fw / 2, y: fh - 2 * scale, scale, view: 'side', knightKit, portrait});
    if (self) { ctx.fillStyle = 'rgba(255,224,138,.95)'; ctx.beginPath(); ctx.moveTo(i * fw + fw / 2 - 4 * res, 3 * res); ctx.lineTo(i * fw + fw / 2 + 4 * res, 3 * res); ctx.lineTo(i * fw + fw / 2, 8 * res); ctx.fill(); }
  }
  return {canvas: c, frameWidth: fw, frameHeight: fh, frames, res, devArt: DEV_ART, noStickFigures: NO_STICK_FIGURES};
}
