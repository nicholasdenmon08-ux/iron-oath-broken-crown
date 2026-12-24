// Lane #46: the approved knight in the 2D figure renderers (ported to rc-58 for lane #54's figure-art.js). Browser module,
// loaded ONLY when the server answers /knight/2d/status.json with enabled (rc-58: IRON_OATH_APPROVED_KNIGHT_2D default on, =0 kills it).
// rc-58: the sword/shield sheets are TEST-ONLY art (Rowan: P0 blade-grip defect) and never draw unless allowTestOnlyProps. The sprites were baked offline from the approved
// rigged model (scripts/knight-sprites/bake.mjs): the knight is the same body for everyone; the tabard (and the shield
// face) are mask layers, so the arms are painted per character at runtime from their canon arms (knight-core tabardPlan:
// a cross is refused and the cloth stays neutral; Delmont is argent, a fess sable, a crescent). Only EQUIPPED slots draw
// (knight-core visualLayers). When the sprites cannot be loaded the figure is a neutral non-knight marker, never the
// old placeholder knight.
import {signedFetch} from './signed-fetch.js';
import {tabardPlan, visualLayers, NEUTRAL_FIGURE} from './gameplay-core/knight-core.js';

// Which paper-doll looks are a KNIGHT (an armoured noble or soldier): plate, or mail with a helm.
export function isKnightLook(ap) {
  const w = ap?.worn ?? {}, t = w.torso;
  if (!t) return false;
  return t.part === 'plates' || (t.mat === 'mail' && ['greathelm', 'kettle', 'nasal'].includes(w.head?.part));
}
export const armsKey = a => a ? [a.house ?? '', a.colours?.field, a.colours?.other, a.division, a.charge].join('|') : 'none';

// The arms painted on a w x h canvas (same plan as the 3D tabard: field, fess/pale, crescent in chief).
export function paintArms2D(ctx, arms, w, h) {
  const P = arms ? tabardPlan(arms, w, h) : {field: '#d8d2c4', fess: null, pale: null, charge: null, neutral: true};
  ctx.fillStyle = P.field; ctx.fillRect(0, 0, w, h);
  if (P.fess) { ctx.fillStyle = P.fess.colour; ctx.fillRect(0, P.fess.y, w, P.fess.h); }
  if (P.pale) { ctx.fillStyle = P.pale.colour; ctx.fillRect(P.pale.x, 0, P.pale.w, h); }
  if (P.charge?.kind === 'crescent') { const {cx, cy, r} = P.charge;
    ctx.fillStyle = P.charge.colour === P.field ? P.fess?.colour ?? P.pale?.colour ?? '#23201d' : P.charge.colour; ctx.beginPath(); ctx.arc(cx, cy, r * .8, 0, 2 * Math.PI); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(cx, cy - r * .38, r * .68, 0, 2 * Math.PI); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
    // destination-out also punches the field: repaint it under the crescent's hollow
    ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = P.fess && cy > P.fess.y && cy < P.fess.y + P.fess.h ? P.fess.colour : P.field; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over'; }
  return P;
}

const cv = (w, h, doc = globalThis.document) => Object.assign(doc.createElement('canvas'), {width: w, height: h});
const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
// {ok: true, kit} | {ok: false, why}: manifest + five sheets, each checked against the manifest's sha256 (the server
// already serves only bytes that match its pinned record).
export async function loadKnight2D({fetcher = signedFetch, doc = globalThis.document} = {}) {
  try {
    const mr = await fetcher('/knight/2d/knight-sprites.json', {credentials: 'same-origin'}); if (!mr.ok) return {ok: false, why: 'manifest not served (' + mr.status + ')'};
    const man = await mr.json(), [fw, fh] = man.spec.frame, sheets = {};
    for (const name of ['body', 'body-mask', 'sword', 'shield', 'shield-mask']) {
      const r = await fetcher('/knight/2d/' + name + '.png', {credentials: 'same-origin'}); if (!r.ok) return {ok: false, why: name + ' not served'};
      const buf = await r.arrayBuffer(), rec = man.files[name + '.png'];
      if (!rec || buf.byteLength !== rec.bytes || await hex(buf) !== rec.sha256) return {ok: false, why: name + ' does not match its record'};
      const img = await createImageBitmap(new Blob([buf], {type: 'image/png'})), c = cv(img.width, img.height, doc); c.getContext('2d').drawImage(img, 0, 0); sheets[name] = c;
    }
    const boxes = {body: scanBoxes(sheets['body-mask'], man.spec), shield: scanBoxes(sheets['shield-mask'], man.spec)};
    return {ok: true, kit: {man, spec: man.spec, fw, fh, sheets, boxes, cache: new Map(), doc}};
  } catch (e) { return {ok: false, why: 'load failed: ' + (e?.message ?? e)}; }
}
function scanBoxes(mask, spec) {
  const [fw, fh] = spec.frame, g = mask.getContext('2d'), out = {};
  spec.rows.forEach((row, r) => { for (let c = 0; c < spec.cols; c++) { const d = g.getImageData(c * fw, r * fh, fw, fh).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) if (d[(y * fw + x) * 4 + 3] > 90) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    out[r + ',' + c] = x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; } });
  return out;
}
// The body (or the shield) sheet with the arms multiplied into its mask, cached per arms.
export function tintedSheet(kit, layer, arms) {
  const key = layer + '|' + armsKey(arms); if (kit.cache.has(key)) return kit.cache.get(key);
  const src = kit.sheets[layer], mask = kit.sheets[layer + '-mask'], out = cv(src.width, src.height, kit.doc), og = out.getContext('2d'), {fw, fh} = kit, t = cv(fw, fh, kit.doc), tg = t.getContext('2d');
  og.drawImage(src, 0, 0);
  kit.spec.rows.forEach((row, r) => { for (let c = 0; c < kit.spec.cols; c++) { const b = kit.boxes[layer][r + ',' + c]; if (!b) continue;
    tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, fw, fh);
    const a = cv(b[2], b[3], kit.doc); paintArms2D(a.getContext('2d'), arms, b[2], b[3]); tg.drawImage(a, b[0], b[1]);
    tg.globalCompositeOperation = 'destination-in'; tg.drawImage(mask, c * fw, r * fh, fw, fh, 0, 0, fw, fh);
    tg.globalCompositeOperation = 'multiply'; tg.drawImage(src, c * fw, r * fh, fw, fh, 0, 0, fw, fh);
    tg.globalCompositeOperation = 'destination-in'; tg.drawImage(mask, c * fw, r * fh, fw, fh, 0, 0, fw, fh);
    og.clearRect(c * fw, r * fh, fw, fh); // the plain cell is replaced by body-with-arms: redraw the body under it, then the arms
    og.drawImage(src, c * fw, r * fh, fw, fh, c * fw, r * fh, fw, fh); og.drawImage(t, c * fw, r * fh); } });
  kit.cache.set(key, out); return out;
}

// The sheet cell for an animation: walking/running/riding use the side walk cycle, everything else the three-quarter idle.
export function cellFor(kit, {anim = 'idle', t = 0, view} = {}) {
  const walk = ['walk', 'run', 'mounted'].includes(anim), v = view ?? (walk ? 'side' : '3q'), row = kit.spec.rows.indexOf((walk ? 'walk-' : 'idle-') + v);
  return {row, col: walk ? Math.floor(((t % 1) + 1) % 1 * kit.spec.walkFrames) % kit.spec.walkFrames : 0};
}
// Draw one knight frame, feet at (x, y). `height` is the knight's pixel height (feet to crown); facing -1 mirrors.
export function drawKnightSprite(ctx, kit, look, {anim = 'idle', t = 0, x = 0, y = 0, height = 104, facing = 1, view, equip = true, allowTestOnlyProps = false, clipAbove = null} = {}) {
  const {row, col} = cellFor(kit, {anim, t, view}), sd = height / (kit.spec.footY - 14), fw = kit.fw, fh = kit.fh, dx = -fw / 2 * sd, dy = -kit.spec.footY * sd;
  const arms = look?.heraldry ?? null, layers = visualLayers(look ?? {}).layers;
  ctx.save(); ctx.translate(x, y); ctx.scale(facing, 1); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (clipAbove != null) { ctx.beginPath(); ctx.rect(-fw * sd, dy, fw * 2 * sd, -dy - clipAbove * sd); ctx.clip(); }
  const cell = (sheet) => ctx.drawImage(sheet, col * fw, row * fh, fw, fh, dx, dy, fw * sd, fh * sd);
  cell(tintedSheet(kit, 'body', arms));
  equip = equip && allowTestOnlyProps; // rc-58: test-only props stay off on the player path
  if (equip && layers.shield.show) cell(tintedSheet(kit, 'shield', look?.worn?.off?.heraldic === false ? null : arms));
  if (equip && layers.weapon.show) cell(kit.sheets.sword);
  ctx.restore();
  return {row, col, shield: equip && !!layers.shield.show, weapon: equip && !!layers.weapon.show};
}
// The neutral non-knight marker (a plain cloaked shape, the knight-core NEUTRAL_FIGURE profile): the only fallback.
export function drawNeutralMarker(ctx, {x = 0, y = 0, height = 104} = {}) {
  const N = NEUTRAL_FIGURE, k = height / N.hood.y / 1.07 / 1; ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#' + N.colour.toString(16).padStart(6, '0'); ctx.beginPath(); ctx.moveTo(-N.profile[1][0] * 100 * k / 100, 0);
  for (const [r, h] of N.profile.slice(1, -1)) ctx.lineTo(-r * height / N.height, -h * height / N.height); ctx.lineTo(0, -N.hood.y * height / N.height - 6);
  for (const [r, h] of N.profile.slice(1, -1).reverse()) ctx.lineTo(r * height / N.height, -h * height / N.height); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -N.hood.y * height / N.height, N.hood.r * height / N.height * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
