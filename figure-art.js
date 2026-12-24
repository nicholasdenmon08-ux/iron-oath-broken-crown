// Lane #54: no stick figures. With IRON_OATH_NO_STICK_FIGURES=1 (default OFF; implies the approved-knight 2D path) every
// player-facing character drawing outside paperdoll.js is one of exactly three things:
//   knight   a knight / guard / soldier (armoured look, or that role): the approved Delmont knight 2D art (#46) with the
//            character's own arms on the tabard. A static honest image, not a modular figure. Under ~48 px tall it is a
//            framed bust crop of the same art. Sword/shield layers only when equipped (flag-off test art only).
//   portrait a named character whose approved portrait the server served (portraitImage returns null otherwise).
//   marker   everyone else: a role glyph on a banner chip (NOT a human figure). Also the fallback when art fails to load.
// Never a stick figure, never a knight for a non-knight, never a fabricated person. Flag off: nothing here is called.
// knight-2d.js (and its /gameplay-core/knight-core.js import) is served only when the knight flag is on, so it is imported
// dynamically, only after the status probe says the flag is on: with the flags off this module has no such dependency.

import {signedFetch} from './signed-fetch.js';
export const FIG = {on: false, ok: false, kit: null, why: 'flag off', ready: null, mod: null};
// Same rule as knight-2d.js isKnightLook: plate, or mail with a helm.
export const isKnightLook = ap => { const w = ap?.worn ?? {}, t = w.torso; return !!t && (t.part === 'plates' || (t.mat === 'mail' && ['greathelm', 'kettle', 'nasal'].includes(w.head?.part))); };
export const BUST_BELOW = 48; // px: a figure shown shorter than this becomes a framed bust
export const KNIGHT_ROLE = /knight|soldier|guard|captain|marshal|swordsman|man-at-arms|sergeant/i;
// Lane #63 (rc-58 hotfix): ONE contract for a person's professions. The server keeps a character's careers as an object map
// ({farmer: {active, xp, level}}, professions.js careerAction) and /state hands the player's own actor over in that shape;
// /settlement people carry an array of ids (settlement-view.js professionsOf); occupants, stubs and tests may carry {id}
// objects, a single string, or nothing. Every client reader goes through this: an array of profession ids, never throws.
export function professionIds(p) {
  const v = p?.professions;
  if (v == null || typeof v === 'boolean' || typeof v === 'number') return [];
  if (typeof v === 'string') return v.trim() ? [v.trim()] : [];
  if (Array.isArray(v)) return v.map(x => x != null && typeof x === 'object' ? x.id : x).filter(x => typeof x === 'string' ? !!x : typeof x === 'number').map(String);
  if (typeof v === 'object') return Object.entries(v).filter(([k, c]) => k && (c === true || !!(c && typeof c === 'object' && c.active))).map(([k]) => k); // active careers only, as the server's professionsOf
  return [];
}
export const rolesOf = p => [...professionIds(p), p?.rank ?? '', p?.role ?? '', p?.title ?? ''].join(' ');
export const isKnightPerson = (p, look = null) => !!(look && isKnightLook(look)) || KNIGHT_ROLE.test(rolesOf(p));
const GLYPHS = [[/farmer|peasant|labour.*farm/i, 'sheaf'], [/fisher|boat/i, 'fish'], [/merchant|trader|innkeeper|taverner|brewer/i, 'scales'], [/miner|labourer|quarry/i, 'pick'],
  [/carpenter|artisan|smith|mason|craft/i, 'hammer'], [/clergy|priest|monk|chaplain/i, 'book'], [/scholar|scribe|librarian|keeper/i, 'book'], [/physician|healer|herbal/i, 'leaf'],
  [/seer|mystic/i, 'star'], [/household|diplomat|noble|steward|lord|lady|king|queen/i, 'crown'], [/explorer|ranger|scout/i, 'compass'], [/commander/i, 'banner']];
export const roleGlyph = (p, look = null) => isKnightPerson(p, look) ? 'sword' : (GLYPHS.find(([re]) => re.test(rolesOf(p)))?.[1] ?? 'plain');
export const roleLabel = (p, look = null) => isKnightPerson(p, look) ? 'Man-at-arms' : (String(professionIds(p)[0] ?? p?.role ?? 'Townsperson').replace(/^./, c => c.toUpperCase()));

// What a person is drawn as. `portrait` is an already-loaded approved portrait image (null when none is approved).
export function figureKind(p, {look = null, portrait = null} = {}) {
  if (!FIG.on) return 'original';
  if (isKnightPerson(p, look)) return FIG.ok && FIG.kit && FIG.mod ? 'knight' : 'marker';
  return portrait ? 'portrait' : 'marker';
}
export async function initFigureArt({fetcher = signedFetch, doc = globalThis.document, loader = null} = {}) {
  if (FIG.ready) return FIG.ready;
  return FIG.ready = (async () => {
    try {
      const st = await fetcher('/knight/2d/status.json', {credentials: 'same-origin'});
      if (!st.ok || !(await st.json()).noStickFigures) return FIG;
      FIG.on = true; FIG.why = 'loading';
      FIG.mod = await import('./knight-2d.js'); const r = await (loader ?? FIG.mod.loadKnight2D)({fetcher, doc}); FIG.ok = !!r.ok; FIG.kit = r.kit ?? null; FIG.why = r.ok ? null : r.why;
    } catch (e) { FIG.why = 'probe failed'; }
    return FIG;
  })();
}

const GOLD = '#c9a85c', INK = '#1c1a17', CREAM = '#f0e2b8';
function frame(ctx, x, y, w, h, r = Math.max(2, w * .08)) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function glyph(ctx, g, cx, cy, u) { // simple heraldic/role charge in a [-1,1] box scaled by u; strokes only, nothing human
  ctx.save(); ctx.translate(cx, cy); ctx.scale(u, u); ctx.strokeStyle = CREAM; ctx.fillStyle = CREAM; ctx.lineWidth = .16; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const L = (a, b, c, d) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }, C = (x, y, r, f) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); f ? ctx.fill() : ctx.stroke(); };
  if (g === 'sword') { L(0, -.9, 0, .55); L(-.45, .25, .45, .25); L(0, .55, 0, .9); }
  else if (g === 'sheaf') { for (const a of [-.5, 0, .5]) L(a * .6, .9, a, -.6); for (const a of [-.5, 0, .5]) C(a, -.7, .16, true); L(-.5, .35, .5, .35); }
  else if (g === 'fish') { ctx.beginPath(); ctx.ellipse(-.1, 0, .6, .33, 0, 0, 2 * Math.PI); ctx.stroke(); ctx.beginPath(); ctx.moveTo(.5, 0); ctx.lineTo(.95, -.35); ctx.lineTo(.95, .35); ctx.closePath(); ctx.fill(); }
  else if (g === 'scales') { L(0, -.8, 0, .8); L(-.7, -.5, .7, -.5); L(-.4, .8, .4, .8); for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * .6, -.1, .3, 0, Math.PI); ctx.stroke(); L(s * .6, -.5, s * .6, -.1); } }
  else if (g === 'pick') { L(0, -.7, 0, .9); ctx.beginPath(); ctx.arc(0, -.15, .75, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
  else if (g === 'hammer') { L(0, -.2, 0, .9); ctx.fillRect(-.55, -.8, 1.1, .6); }
  else if (g === 'book') { ctx.strokeRect(-.65, -.55, 1.3, 1.1); L(0, -.55, 0, .55); }
  else if (g === 'leaf') { ctx.beginPath(); ctx.ellipse(0, 0, .35, .75, Math.PI / 5, 0, 2 * Math.PI); ctx.fill(); L(-.5, .75, .2, -.1); }
  else if (g === 'star') { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; L(0, 0, Math.cos(a) * .85, Math.sin(a) * .85); } C(0, 0, .2, true); }
  else if (g === 'crown') { ctx.beginPath(); ctx.moveTo(-.7, .5); ctx.lineTo(-.7, -.4); ctx.lineTo(-.3, 0); ctx.lineTo(0, -.6); ctx.lineTo(.3, 0); ctx.lineTo(.7, -.4); ctx.lineTo(.7, .5); ctx.closePath(); ctx.fill(); }
  else if (g === 'compass') { C(0, 0, .7, false); ctx.beginPath(); ctx.moveTo(0, -.55); ctx.lineTo(.18, 0); ctx.lineTo(0, .55); ctx.lineTo(-.18, 0); ctx.closePath(); ctx.fill(); }
  else if (g === 'banner') { L(-.5, -.85, -.5, .9); ctx.beginPath(); ctx.moveTo(-.5, -.8); ctx.lineTo(.7, -.5); ctx.lineTo(-.5, -.1); ctx.closePath(); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(0, -.6); ctx.lineTo(.5, 0); ctx.lineTo(0, .6); ctx.lineTo(-.5, 0); ctx.closePath(); ctx.stroke(); }
  ctx.restore();
}
// A neutral banner chip with the role charge (box x,y,w,h). Never a figure.
export function drawMarkerChip(ctx, {x, y, w, h, glyph: g = 'plain', label = null, colour = '#2f3b4a'}) {
  const bw = Math.min(w, h * .8), bx = x + (w - bw) / 2, th = label && h >= 40 ? h * .72 : h; ctx.save();
  ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(bx + bw, y); ctx.lineTo(bx + bw, y + th * .8); ctx.lineTo(bx + bw / 2, y + th); ctx.lineTo(bx, y + th * .8); ctx.closePath();
  ctx.fillStyle = colour; ctx.fill(); ctx.lineWidth = Math.max(1, bw * .06); ctx.strokeStyle = GOLD; ctx.stroke();
  glyph(ctx, g, bx + bw / 2, y + th * .42, bw * .3);
  if (label && h >= 40) { ctx.fillStyle = CREAM; ctx.font = Math.round(h * .13) + 'px Georgia, serif'; ctx.textAlign = 'center'; const t = String(label), wide = ctx.measureText?.(t)?.width ?? 0; if (wide > w * .96) ctx.font = Math.max(7, Math.floor(h * .13 * w * .96 / wide)) + 'px Georgia, serif'; ctx.fillText(t, x + w / 2, y + h * .92, w * .98); } // long words get smaller, never cut
  ctx.restore();
}
function card(ctx, x, y, w, h, paint) {
  ctx.save(); frame(ctx, x, y, w, h); ctx.fillStyle = '#26221c'; ctx.fill(); ctx.clip(); paint(); ctx.restore();
  ctx.save(); frame(ctx, x, y, w, h); ctx.lineWidth = Math.max(1.5, w * .05); ctx.strokeStyle = GOLD; ctx.stroke(); ctx.restore();
}
// The approved knight's head and shoulders (front view) cropped into a framed card.
export function drawBustCard(ctx, kit, look, {x, y, w, h}) {
  const H = h / .36; card(ctx, x, y, w, h, () => FIG.mod.drawKnightSprite(ctx, kit, look, {anim: 'idle', view: 'front', x: x + w / 2, y: y + h * .06 + H, height: H, equip: false}));
}
export function drawPortraitCard(ctx, img, {x, y, w, h}) {
  card(ctx, x, y, w, h, () => { const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s; ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) * .2, iw, ih); });
}
// The one entry point every call site uses. Box x,y,w,h in canvas px; shownH = the on-screen height in CSS px (decides bust vs full).
// Returns the kind drawn.
export function drawFigureArt(ctx, p, {x = 0, y = 0, w, h, shownH = h, look = null, portrait = null, arms = null, equip = true, label = null} = {}) {
  const kind = figureKind(p, {look, portrait}); if (kind === 'original') return kind;
  const kl = {...(look ?? {}), heraldry: arms ?? look?.heraldry ?? p?.heraldry ?? null, worn: look?.worn ?? {torso: {part: 'plates', mat: 'steel'}}};
  if (kind === 'knight') { if (shownH < BUST_BELOW) drawBustCard(ctx, FIG.kit, kl, {x, y, w, h}); else FIG.mod.drawKnightSprite(ctx, FIG.kit, kl, {anim: 'idle', view: '3q', x: x + w / 2, y: y + h - 2, height: h * .94, equip: equip && !!look?.worn?.main}); }
  else if (kind === 'portrait') drawPortraitCard(ctx, portrait, {x, y, w, h});
  else drawMarkerChip(ctx, {x, y, w, h, glyph: roleGlyph(p, look), label});
  return kind;
}
// A 4-frame strip (the iso-town walker contract: {canvas, frameWidth, frameHeight, frames, res}); frames are identical.
export function bakeFigureStrip(p, {res = 2, look = null, portrait = null, arms = null, w = 34, h = 46, doc = globalThis.document} = {}) {
  const fw = Math.round(w * res), fh = Math.round(h * res), frames = 4, c = Object.assign(doc.createElement('canvas'), {width: fw * frames, height: fh}), g = c.getContext('2d');
  const shown = h; // bust chips are always framed cards at town scale: shownH < BUST_BELOW forces the bust for knights
  drawFigureArt(g, p, {x: 0, y: 0, w: fw, h: fh, shownH: shown, look, portrait, arms});
  for (let f = 1; f < frames; f++) g.drawImage(c, 0, 0, fw, fh, f * fw, 0, fw, fh);
  return {canvas: c, frameWidth: fw, frameHeight: fh, frames, res, kind: figureKind(p, {look, portrait})};
}

// The person's APPROVED portrait as a loaded image, or null. portraitImage (cinematic-ui.js) answers null unless the server
// serves one the viewer may see (catalogue holds only Rowan/Merlin-approved art); there is no procedural face fallback here.
const portraits = new Map();
export function approvedPortrait(id, {importer = () => import('/cinematic-ui.js?v=4'), token = null, doc = globalThis.document} = {}) {
  if (!id || !FIG.on) return Promise.resolve(null);
  if (portraits.has(id)) return portraits.get(id);
  const tk = token ?? (() => { try { return sessionStorage.getItem('token') ?? localStorage.getItem('token'); } catch { return null; } })();
  const pr = importer().then(ui => ui.portraitImage(id, tk, {sizes: '160px'})).then(img => img?.src ? new Promise(res => { const im = new doc.defaultView.Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = img.src; }) : null).catch(() => null);
  portraits.set(id, pr); return pr;
}

// A role marker as a data URL / <img> (stands in for the procedural face drawings in the lists and talk panel).
export function markerDataURL(p, {size = 96, doc = globalThis.document} = {}) {
  const s = Math.round(size * 2), c = Object.assign(doc.createElement('canvas'), {width: s, height: s}), g = c.getContext('2d');
  g.fillStyle = '#26221c'; g.fillRect(0, 0, s, s); drawMarkerChip(g, {x: s * .1, y: s * .06, w: s * .8, h: s * .88, glyph: roleGlyph(p)});
  return c.toDataURL('image/png');
}
export const markerHTML = (p, o = {}) => '<img alt="" width="' + (o.size ?? 96) + '" height="' + (o.size ?? 96) + '" style="display:block;border-radius:8px" src="' + markerDataURL(p, o) + '">';
