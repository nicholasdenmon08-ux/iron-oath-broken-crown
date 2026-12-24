// Painterly isometric art drawn by the engine (art route C), under the production standard in
// docs/art-bible.md: 2:1 isometric, light from screen-left (south-west), engine-cast shadows, no outlines.
// Every function returns a transparent canvas plus anchors, so an approved Merlin asset with the same
// manifest key can replace it without code changes (see asset-manifest.js).
import {rng} from './settlement-art.js?v=3';
import {professionIds} from './figure-art.js?v=3'; // lane #63: one professions contract (object map / array / string)
export {professionIds};
import {HW, HH, ZU} from './iso-layout.js?v=5';

const M = 1.5; // metres per cell
const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const css = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const WARM = [255, 226, 176], COOL = [52, 66, 96];
// Light: lit faces warm slightly, shaded faces cool slightly (painterly, never pure black).
export const shade = (h, f, a = 1) => { const c = hex(h).map(v => v * f); return css(f >= 1 ? mix(c, WARM, Math.min(.25, (f - 1) * .9 + .05)) : mix(c, COOL, (1 - f) * .45), a); };
const jitter = (h, r, amt = .08) => shade(h, 1 - amt + r() * amt * 2);
const LIGHT = {south: 1.04, east: .7, top: 1.12, roofSouth: .98, roofEast: .74};

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }

// Projection inside one canvas: cells (x, y) and metres (z), with a pixel offset and resolution.
function projector(ox, oy, res) {
  const P = (x, y, z = 0) => [(ox + (x - y) * HW) * res, (oy + (x + y) * HH - z * ZU) * res];
  const V = (dx, dy, dz = 0) => [(dx - dy) * HW * res, ((dx + dy) * HH - dz * ZU) * res];
  return {P, V};
}
// Map a face's local metres (u along the face, v up or along a slope) onto the canvas.
function onFace(ctx, pr, o, u, v) { const [ex, ey] = pr.P(...o), [ux, uy] = pr.V(...u), [vx, vy] = pr.V(...v); ctx.setTransform(ux, uy, vx, vy, ex, ey); }
function poly(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); }

// ---------- walls ----------
function paintWallFace(ctx, L, H, d, mat, light, r, {openings = [], storeyH = 3, storeys = 1, base = 0}) {
  const plaster = mat === 'mudbrick' ? d.plaster : mat === 'whitewash' ? d.plaster : d.plaster;
  const fill = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  if (mat === 'stone' || mat === 'sandstone') {
    const col = d.stone; fill(0, 0, L, H, shade(col, light * .82));
    for (let y = 0; y < H; ) { const h = .32 + r() * .22; for (let x = -r() * .6; x < L; ) { const w = .45 + r() * .7; fill(x + .03, y + .03, w - .06, h - .06, shade(col, light * (mat === 'sandstone' ? .96 + r() * .1 : .88 + r() * .22))); x += w; } y += h; }
  } else if (mat === 'log') {
    for (let y = 0, i = 0; y < H; y += .3, i++) { const g = ctx.createLinearGradient(0, y, 0, y + .3); g.addColorStop(0, shade(d.timber, light * 1.25)); g.addColorStop(.55, shade(d.timber, light * 1.0)); g.addColorStop(1, shade(d.timber, light * .62)); ctx.fillStyle = g; ctx.fillRect(-.05, y, L + .1, .3); if (r() < .3) fill(r() * L, y + .1, .05, .1, shade(d.timber, light * .5)); }
    for (let y = 0; y < H; y += .3) { ctx.fillStyle = shade(d.timber, light * 1.15); ctx.beginPath(); ctx.ellipse(L + .02, y + .15, .1, .15, 0, 0, 7); ctx.fill(); }
  } else {
    fill(0, 0, L, H, shade(plaster, light));
    for (let i = 0; i < L * H * 3; i++) { ctx.fillStyle = shade(plaster, light * (.9 + r() * .16), .25); ctx.beginPath(); ctx.ellipse(r() * L, r() * H, .1 + r() * .35, .06 + r() * .2, 0, 0, 7); ctx.fill(); }
    if (mat === 'mudbrick') { for (let x = .4; x < L; x += .9 + r() * .4) fill(x, H - .45, .16, .16, shade(d.timber, light * .8)); }
    if (mat === 'timber' || mat === 'wattle') {
      const beam = (x, y, w, h) => fill(x, y, w, h, shade(d.timber, light * (.95 + r() * .1)));
      const bw = .17;
      for (let s = 0; s < storeys; s++) {
        const y0 = base + s * storeyH, y1 = Math.min(H, y0 + storeyH);
        beam(0, y0, L, bw); beam(0, y1 - bw, L, bw);
        const step = d.pattern === 'close-studded' ? .5 : 1.25;
        for (let x = 0; x <= L - bw + .01; x += step) beam(Math.min(x, L - bw), y0, bw, y1 - y0);
        if (d.pattern === 'panels') beam(0, (y0 + y1) / 2, L, bw * .8);
        if (d.pattern === 'braced' || d.pattern === 'herringbone') {
          ctx.strokeStyle = shade(d.timber, light); ctx.lineWidth = bw * .85;
          for (let x = 0; x + step <= L + .01; x += step) { if (d.pattern === 'braced' && r() < .5) continue; ctx.beginPath(); if (d.pattern === 'herringbone') { ctx.moveTo(x, y0); ctx.lineTo(x + step / 2, y1); ctx.lineTo(x + step, y0); } else if ((x / step | 0) % 2) { ctx.moveTo(x, y0); ctx.lineTo(x + step, y1); } else { ctx.moveTo(x, y1); ctx.lineTo(x + step, y0); } ctx.stroke(); }
        }
      }
    }
  }
  if (base > 0) { // stone ground storey under timber
    fill(0, 0, L, base, shade(d.stone, light * .85));
    for (let y = 0; y < base; y += .38) for (let x = -r() * .5; x < L; x += .55 + r() * .4) fill(x + .03, y + .03, .5, .32, shade(d.stone, light * (.86 + r() * .2)));
  }
  // openings
  for (const o of openings) {
    if (o.kind === 'door') {
      const w = o.w ?? 1.05, h = o.h ?? 2.1, x = o.u - w / 2;
      fill(x - .1, 0, w + .2, h + .12, shade(d.civic ? d.stone : d.timber, light * .8));
      fill(x, 0, w, h, shade(d.trim, light * .55));
      for (let k = 1; k < 4; k++) fill(x + k * w / 4 - .02, 0, .04, h, shade(d.trim, light * .4));
      fill(x + .1, h * .3, w - .2, .06, shade('#2a2a2a', light)); fill(x + .1, h * .72, w - .2, .06, shade('#2a2a2a', light));
      continue;
    }
    const w = o.w ?? .72, h = o.h ?? 1.0, x = o.u - w / 2, y = o.v;
    if (o.arch) { ctx.fillStyle = shade(d.stone, light * .75); ctx.beginPath(); ctx.moveTo(x - .1, y - .1); ctx.lineTo(x - .1, y + h); ctx.ellipse(o.u, y + h, w / 2 + .1, w / 2 + .1, 0, Math.PI, 0, true); ctx.lineTo(x + w + .1, y - .1); ctx.fill(); }
    else fill(x - .08, y - .1, w + .16, h + .2, shade(d.timber, light * .7));
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#5a6470'); g.addColorStop(.35, '#2a3038'); g.addColorStop(1, o.warm ? '#6a4a22' : '#1c2028');
    ctx.fillStyle = g; if (o.arch) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.ellipse(o.u, y + h, w / 2, w / 2, 0, Math.PI, 0, true); ctx.lineTo(x + w, y); ctx.fill(); } else ctx.fillRect(x, y, w, h);
    fill(o.u - .025, y, .05, h, shade(d.timber, light * .6)); fill(x, y + h * .5, w, .05, shade(d.timber, light * .6));
    if (o.shutters) { fill(x - w * .42, y, w * .38, h, shade(d.trim, light * .9)); fill(x + w + .04, y, w * .38, h, shade(d.trim, light * .9)); }
    if (o.flowers) { fill(x - .05, y - .22, w + .1, .2, shade('#5a3e26', light)); for (let k = 0; k < 7; k++) { ctx.fillStyle = ['#c84a4a', '#e8c84a', '#d86aa0', '#f0f0e0'][k % 4]; ctx.beginPath(); ctx.arc(x + r() * w, y - .02 + r() * .08, .06, 0, 7); ctx.fill(); } }
  }
  // ambient occlusion at the ground and weathering streaks
  const ao = ctx.createLinearGradient(0, 0, 0, .9); ao.addColorStop(0, 'rgba(20,18,16,.38)'); ao.addColorStop(1, 'rgba(20,18,16,0)'); ctx.fillStyle = ao; ctx.fillRect(0, 0, L, .9);
  for (let i = 0; i < d.weathering * L * 2; i++) { ctx.fillStyle = 'rgba(40,36,30,.07)'; ctx.fillRect(r() * L, H * (.3 + r() * .6), .08 + r() * .1, -(.4 + r() * .9)); }
}

// ---------- roofs ----------
function roofTexture(ctx, mat, colour, light, r, rows) {
  const c = colour, f = (x, y, w, h, s) => { ctx.fillStyle = shade(c, light * s); ctx.fillRect(x, y, w, h); };
  f(0, 0, 1, 1, 1);
  if (mat === 'thatch' || mat === 'reed') {
    for (let i = 0; i < 900; i++) { ctx.strokeStyle = shade(c, light * (.78 + r() * .42), .7); ctx.lineWidth = .004 + r() * .006; const x = r(), y = r(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - .5) * .01, y + .05 + r() * .08); ctx.stroke(); }
    f(0, 0, 1, .05, .62); f(0, .9, 1, .1, mat === 'reed' ? .8 : .7);
    if (mat === 'thatch') for (let x = 0; x < 1; x += .035) { ctx.strokeStyle = shade(c, light * .55, .8); ctx.lineWidth = .006; ctx.beginPath(); ctx.moveTo(x, .9); ctx.lineTo(x + .0175, .96); ctx.lineTo(x + .035, .9); ctx.stroke(); }
  } else {
    const n = rows, h = 1 / n;
    for (let k = 0; k < n; k++) {
      const y = k * h, w = mat === 'slate' ? .045 : mat === 'shingle' ? .035 + r() * .03 : .05;
      for (let x = (k % 2) * w / 2 - w; x < 1; x += mat === 'shingle' ? .035 + r() * .03 : w) {
        f(x + .002, y, w - .004, h, .84 + r() * .26);
        if (mat === 'tile') { ctx.fillStyle = shade(c, light * .66, .6); ctx.fillRect(x, y, .006, h); }
      }
      ctx.fillStyle = shade(c, light * .55, .85); ctx.fillRect(0, y, 1, h * .16);
    }
    f(0, .94, 1, .06, .75);
  }
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(${mat === 'thatch' ? '70,80,40' : '60,70,50'},${.05 + r() * .06})`; ctx.beginPath(); ctx.ellipse(r(), r() * .6, .03 + r() * .06, .02 + r() * .04, 0, 0, 7); ctx.fill(); }
}
function slope(ctx, pr, pts3, mat, colour, light, r, rows, uvO, uvU, uvV) {
  const pts = pts3.map(p => pr.P(...p));
  ctx.save(); poly(ctx, pts); ctx.clip(); onFace(ctx, pr, uvO, uvU, uvV); roofTexture(ctx, mat, colour, light, r, rows); ctx.restore();
}

function box(ctx, pr, x0, y0, x1, y1, z0, z1, paint) { // paint(face, L, H) after the transform is set
  // south face: u along +x in metres
  ctx.save(); onFace(ctx, pr, [x0, y1, z0], [1 / M, 0, 0], [0, 0, 1]); ctx.beginPath(); ctx.rect(0, 0, (x1 - x0) * M, z1 - z0); ctx.clip(); paint('south', (x1 - x0) * M, z1 - z0); ctx.restore();
  // east face: u along -y from the south-east corner, in metres
  ctx.save(); onFace(ctx, pr, [x1, y1, z0], [0, -1 / M, 0], [0, 0, 1]); ctx.beginPath(); ctx.rect(0, 0, (y1 - y0) * M, z1 - z0); ctx.clip(); paint('east', (y1 - y0) * M, z1 - z0); ctx.restore();
}
function topFace(ctx, pr, x0, y0, x1, y1, z, colour, light) { ctx.fillStyle = shade(colour, light); poly(ctx, [pr.P(x0, y0, z), pr.P(x1, y0, z), pr.P(x1, y1, z), pr.P(x0, y1, z)]); ctx.fill(); }

// ---------- buildings ----------
export function paintBuilding(b, style, {res = 1, season = 'spring'} = {}) {
  const d = {...b.design, civic: ['hall', 'chapel', 'library', 'keep'].includes(b.kind)}, r = rng('paint:' + b.id + ':' + d.seed);
  const W = b.tw, D = b.th, ins = .35;
  let x0 = ins, y0 = ins + (b.kind === 'house' ? .4 : 0), x1 = W - ins, y1 = D - ins;
  const annex = d.annex ? {x0: x1 - 1.4, x1, y0: y0 + (y1 - y0) * .35, y1} : null; if (annex) x1 -= 1.5;
  const storeyH = d.storeyH, H = d.storeys * storeyH, ridgeX = d.ridge === 'x';
  const span = (ridgeX ? y1 - y0 : x1 - x0) * M, roofH = d.roof === 'flat' ? 0 : d.roof === 'dome' ? 0 : span / 2 * d.pitch;
  const towerH = d.tower ? H + roofH + (d.tower === 'spire' ? 9 : 4) : 0, top = Math.max(H + roofH + 2.4, towerH + (d.tower === 'spire' ? 0 : d.tower === 'pyramid' ? 4 : 1.5), d.roof === 'dome' ? H + span * .55 : 0);
  const left = (D + 1) * HW, w = (W + D + 2) * HW, upper = top * ZU + 20, h = upper + (W + D + 2) * HH;
  const c = canvas(w * res, h * res), ctx = c.getContext('2d'); const pr = projector(left, upper, res);
  const mat = d.material, stoneLike = mat === 'stone' || mat === 'sandstone';
  const doorU = Math.max(.9, Math.min((x1 - x0) * M - .9, ((b.door?.[0] ?? (b.tx + W / 2)) - b.tx + .5 - x0) * M));
  const openingsFor = (face, L) => {
    const o = [];
    if (face === 'south' && b.kind !== 'well') o.push({kind: 'door', u: doorU, w: d.civic ? 1.6 : b.kind === 'tavern' ? 1.3 : 1.05, h: d.civic ? 2.8 : 2.1});
    for (let s = 0; s < d.storeys; s++) for (let u = d.windowStep * .8; u < L - .6; u += d.windowStep) {
      if (face === 'south' && s === 0 && Math.abs(u - doorU) < 1.3) continue;
      o.push({u, v: s * storeyH + (s === 0 ? .95 : .7), w: d.civic ? .85 : .7, h: d.civic && s === 0 ? 1.7 : 1.0, arch: d.civic || mat === 'sandstone', shutters: d.shutters && !d.civic, flowers: d.flowerBoxes && s === 1, warm: b.kind === 'tavern' || b.kind === 'smithy'});
    }
    return o;
  };
  const walls = (face, L, Hh, extra = {}) => paintWallFace(ctx, L, Hh, d, mat, face === 'south' ? LIGHT.south : LIGHT.east, r, {openings: openingsFor(face, L), storeyH, storeys: d.storeys, base: d.stoneGround && mat === 'timber' ? Math.min(storeyH, 1.2) : 0, ...extra});
  // plinth
  topFace(ctx, pr, x0 - .1, y0 - .1, x1 + .1, y1 + .1, 0, d.stone, .7);
  // main walls (jettied upper storeys step out on the visible sides)
  if (d.jetty && d.storeys > 1) {
    box(ctx, pr, x0, y0, x1, y1, 0, storeyH, (f, L, Hh) => paintWallFace(ctx, L, Hh, d, mat, f === 'south' ? LIGHT.south : LIGHT.east, r, {openings: openingsFor(f, L).filter(o => o.kind === 'door' || o.v < storeyH), storeyH, storeys: 1, base: d.stoneGround ? 1.2 : 0}));
    const j = .22; ctx.fillStyle = shade(d.timber, .5); poly(ctx, [pr.P(x0, y1, storeyH), pr.P(x1, y1, storeyH), pr.P(x1 + j, y1 + j, storeyH), pr.P(x0, y1 + j, storeyH)]); ctx.fill();
    box(ctx, pr, x0, y0, x1 + j, y1 + j, storeyH, H, (f, L, Hh) => paintWallFace(ctx, L, Hh, d, mat, f === 'south' ? LIGHT.south : LIGHT.east, r, {openings: openingsFor(f, L).filter(o => o.kind !== 'door' && o.v >= storeyH).map(o => ({...o, v: o.v - storeyH})), storeyH, storeys: d.storeys - 1}));
    x1 += j; y1 += j;
  } else box(ctx, pr, x0, y0, x1, y1, 0, H, walls);
  // annex: a low lean-to or woodstore on the east side
  if (annex) {
    const ah = 2.2; box(ctx, pr, annex.x0, annex.y0, annex.x1, annex.y1, 0, ah, (f, L, Hh) => paintWallFace(ctx, L, Hh, d, d.annex === 'woodstore' ? 'log' : mat === 'stone' ? 'stone' : 'timber', f === 'south' ? LIGHT.south : LIGHT.east, r, {openings: f === 'south' ? [{u: L / 2, v: .9, w: .6, h: .7}] : [], storeyH: ah, storeys: 1}));
    const rm = d.roofMat === 'flat' ? 'shingle' : d.roofMat;
    slope(ctx, pr, [[annex.x0 - .1, annex.y1 + .2, ah - .2], [annex.x1 + .2, annex.y1 + .2, ah - .2], [annex.x1 + .2, annex.y0, ah + .9], [annex.x0 - .1, annex.y0, ah + .9]], rm, d.roofColour, LIGHT.roofSouth * .96, r, 6, [annex.x0 - .1, annex.y1 + .2, ah - .2], [annex.x1 - annex.x0 + .3, 0, 0], [0, -(annex.y1 - annex.y0) - .2, 1.1]);
  }
  // roof
  const o = .32, rows = Math.max(8, Math.round(span / .28)), rc = d.roofColour, rm = d.roofMat;
  const chimneyPts = [];
  if (d.roof === 'flat' || d.roof === 'dome') {
    topFace(ctx, pr, x0, y0, x1, y1, H, rc, LIGHT.top * .95);
    const p = .55; // parapet
    box(ctx, pr, x0, y1 - .18, x1, y1, H, H + p, (f, L, Hh) => { ctx.fillStyle = shade(d.plaster, f === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, L, Hh); });
    box(ctx, pr, x1 - .18, y0, x1, y1, H, H + p, (f, L, Hh) => { ctx.fillStyle = shade(d.plaster, f === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, L, Hh); });
    if (d.roof === 'dome') {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rad = Math.min(x1 - x0, y1 - y0) * .38; const [px, py] = pr.P(cx, cy, H + .4);
      const rw = rad * HW * 1.414 * res, rh = rad * 1.2 * M * ZU * res;
      const g = ctx.createRadialGradient(px - rw * .4, py - rh * .9, rw * .1, px, py - rh * .5, rw * 1.2); g.addColorStop(0, shade(d.plaster, 1.2)); g.addColorStop(.6, shade(d.plaster, .92)); g.addColorStop(1, shade(d.plaster, .62));
      ctx.fillStyle = shade(d.plaster, .8); ctx.fillRect(px - rw, py - rh * .18, rw * 2, rh * .22);
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(px, py - rh * .18, rw, rh, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(d.trim, 1); ctx.fillRect(px - 1.5 * res, py - rh * 1.18 - 8 * res, 3 * res, 8 * res);
    }
  } else if (ridgeX) {
    const ym = (y0 + y1) / 2, eave = H - o * d.pitch * M * .5, hr = d.roof === 'hip' ? Math.min((y1 - y0) / 2, (x1 - x0) / 2 - .2) : 0;
    if (d.roof === 'gable') { // east gable end in wall material
      ctx.save(); onFace(ctx, pr, [x1, y1, H], [0, -1 / M, 0], [0, 0, 1]); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo((y1 - y0) * M, 0); ctx.lineTo((y1 - y0) * M / 2, roofH); ctx.closePath(); ctx.clip();
      paintWallFace(ctx, (y1 - y0) * M, roofH, d, mat === 'timber' && r() < .5 ? 'plaster' : mat, LIGHT.east, r, {openings: [{u: (y1 - y0) * M / 2, v: roofH * .25, w: .55, h: .7, arch: d.civic}], storeyH: roofH, storeys: 1}); ctx.restore();
    } else slope(ctx, pr, [[x1 + o, y1 + o, eave], [x1 + o, y0 - o, eave], [x1 - hr, ym, H + roofH]], rm, rc, LIGHT.roofEast, r, rows, [x1 + o, y1 + o, eave], [0, -(y1 - y0) - 2 * o, 0], [-hr - o, -(y1 - y0) / 2 - o, roofH + (H - eave)]);
    slope(ctx, pr, [[x0 - o + (hr ? hr + o : 0), y1 + o, eave], [x1 + o - (hr ? hr + o : 0), y1 + o, eave], [x1 - hr + (hr ? 0 : o), ym, H + roofH], [x0 + hr - (hr ? 0 : o), ym, H + roofH]].map((p, i) => d.roof === 'hip' ? [[x0 - o, y1 + o, eave], [x1 + o, y1 + o, eave], [x1 - hr, ym, H + roofH], [x0 + hr, ym, H + roofH]][i] : p),
      rm, rc, LIGHT.roofSouth, r, rows, [x0 - o, y1 + o, eave], [x1 - x0 + 2 * o, 0, 0], [0, -(y1 - y0) / 2 - o, roofH + (H - eave)]);
    ctx.strokeStyle = shade(rc, .6); ctx.lineWidth = 2 * res; ctx.beginPath(); ctx.moveTo(...pr.P(x0 + hr - (hr ? 0 : o), ym, H + roofH)); ctx.lineTo(...pr.P(x1 - hr + (hr ? 0 : o), ym, H + roofH)); ctx.stroke();
    for (let k = 0; k < d.chimneys; k++) chimneyPts.push([x0 + (x1 - x0) * ((d.chimneyAt + k * .5) % 1 * .7 + .15), ym, H + roofH]);
    for (let k = 0; k < d.dormers; k++) { const dx = x0 + (x1 - x0) * (k + 1) / (d.dormers + 1), dz = H + roofH * .3, dy = y1 - (y1 - y0) * .18;
      box(ctx, pr, dx - .35, dy - .4, dx + .35, dy, dz - .2, dz + 1.1, (f, L, Hh) => paintWallFace(ctx, L, Hh, d, mat === 'stone' ? 'stone' : 'plaster', f === 'south' ? LIGHT.south : LIGHT.east, r, {openings: f === 'south' ? [{u: L / 2, v: .2, w: .5, h: .7}] : [], storeyH: Hh, storeys: 1}));
      slope(ctx, pr, [[dx - .45, dy + .1, dz + 1.05], [dx + .45, dy + .1, dz + 1.05], [dx, dy + .1, dz + 1.6]], rm, rc, LIGHT.roofSouth, r, 6, [dx - .45, dy + .1, dz + 1.05], [.9, 0, 0], [0, 0, .6]); }
  } else {
    const xm = (x0 + x1) / 2, eave = H - o * d.pitch * M * .5;
    ctx.save(); onFace(ctx, pr, [x0, y1, H], [1 / M, 0, 0], [0, 0, 1]); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo((x1 - x0) * M, 0); ctx.lineTo((x1 - x0) * M / 2, roofH); ctx.closePath(); ctx.clip();
    paintWallFace(ctx, (x1 - x0) * M, roofH, d, mat === 'timber' && r() < .5 ? 'plaster' : mat, LIGHT.south, r, {openings: [{u: (x1 - x0) * M / 2, v: roofH * .25, w: .6, h: .8, arch: d.civic}], storeyH: roofH, storeys: 1}); ctx.restore();
    slope(ctx, pr, [[x1 + o, y1 + o, eave], [x1 + o, y0 - o, eave], [xm, y0 - o, H + roofH], [xm, y1 + o, H + roofH]], rm, rc, LIGHT.roofEast, r, rows, [x1 + o, y1 + o, eave], [0, -(y1 - y0) - 2 * o, 0], [-(x1 - x0) / 2 - o, 0, roofH + (H - eave)]);
    ctx.strokeStyle = shade(rc, .55); ctx.lineWidth = 2 * res; ctx.beginPath(); ctx.moveTo(...pr.P(xm, y0 - o, H + roofH)); ctx.lineTo(...pr.P(xm, y1 + o, H + roofH)); ctx.stroke();
    for (let k = 0; k < d.chimneys; k++) chimneyPts.push([xm, y0 + (y1 - y0) * ((d.chimneyAt + k * .5) % 1 * .7 + .15), H + roofH]);
  }
  // chimneys
  const smoke = [];
  for (const [cx, cy, cz] of chimneyPts.slice(0, b.kind === 'well' ? 0 : 2)) {
    const z0 = cz - 1.2, z1 = cz + 1.1;
    box(ctx, pr, cx - .18, cy - .18, cx + .18, cy + .18, z0, z1, (f, L, Hh) => { ctx.fillStyle = shade(d.stone, f === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, L, Hh); for (let y = 0; y < Hh; y += .3) { ctx.fillStyle = shade(d.stone, (f === 'south' ? LIGHT.south : LIGHT.east) * .8, .5); ctx.fillRect(0, y, L, .04); } });
    topFace(ctx, pr, cx - .22, cy - .22, cx + .22, cy + .22, z1, '#2a2622', 1);
    smoke.push(pr.P(cx, cy, z1 + .2).map(v => v / res));
  }
  // towers: chapel spire, hall tower (crenellated or pyramid) at the south-east corner
  if (d.tower) {
    const s = Math.min(2.2, (x1 - x0) * .4), tx0 = x1 - s + .4, ty0 = y1 - s + .4, tx1 = x1 + .4, ty1 = y1 + .4, th = d.tower === 'spire' ? H + roofH * .6 + 3 : H + roofH * .5 + 3.5;
    box(ctx, pr, tx0, ty0, tx1, ty1, 0, th, (f, L, Hh) => paintWallFace(ctx, L, Hh, d, 'stone', f === 'south' ? LIGHT.south : LIGHT.east, r, {openings: [{u: L / 2, v: Hh - 2.2, w: .6, h: 1.3, arch: true}, ...(f === 'south' ? [{u: L / 2, v: Hh * .45, w: .45, h: 1.0, arch: true}] : [])], storeyH: Hh, storeys: 1}));
    if (d.tower === 'crenellated') {
      topFace(ctx, pr, tx0, ty0, tx1, ty1, th, d.stone, .9);
      for (let k = 0; k < 4; k++) { const f = k / 4; box(ctx, pr, tx0 + (tx1 - tx0) * f, ty1 - .25, tx0 + (tx1 - tx0) * (f + .14), ty1, th, th + .7, (fc, L, Hh) => { ctx.fillStyle = shade(d.stone, fc === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, L, Hh); }); box(ctx, pr, tx1 - .25, ty0 + (ty1 - ty0) * f, tx1, ty0 + (ty1 - ty0) * (f + .14), th, th + .7, (fc, L, Hh) => { ctx.fillStyle = shade(d.stone, fc === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, L, Hh); }); }
      const [fx, fy] = pr.P(tx0 + .3, ty0 + .3, th); ctx.fillStyle = '#3a3026'; ctx.fillRect(fx, fy - 46 * res, 2 * res, 46 * res); ctx.fillStyle = style.heraldry.field; ctx.beginPath(); ctx.moveTo(fx + 2 * res, fy - 46 * res); ctx.quadraticCurveTo(fx + 14 * res, fy - 40 * res, fx + 26 * res, fy - 44 * res); ctx.lineTo(fx + 26 * res, fy - 30 * res); ctx.quadraticCurveTo(fx + 14 * res, fy - 26 * res, fx + 2 * res, fy - 32 * res); ctx.fill(); ctx.fillStyle = style.heraldry.charge; ctx.beginPath(); ctx.arc(fx + 14 * res, fy - 37 * res, 3.2 * res, 0, 7); ctx.fill();
    } else {
      const ph = d.tower === 'spire' ? 9 : 3.6, apex = [(tx0 + tx1) / 2, (ty0 + ty1) / 2, th + ph];
      const rmat = rm === 'flat' ? 'slate' : rm === 'thatch' ? 'shingle' : rm;
      slope(ctx, pr, [[tx0 - .15, ty1 + .15, th], [tx1 + .15, ty1 + .15, th], apex], rmat, d.tower === 'spire' ? style.slate?.[0] ?? rc : rc, LIGHT.roofSouth, r, 14, [tx0 - .15, ty1 + .15, th], [tx1 - tx0 + .3, 0, 0], [(tx1 - tx0) / 2, -(ty1 - ty0) / 2 - .15, ph]);
      slope(ctx, pr, [[tx1 + .15, ty1 + .15, th], [tx1 + .15, ty0 - .15, th], apex], rmat, d.tower === 'spire' ? style.slate?.[0] ?? rc : rc, LIGHT.roofEast, r, 14, [tx1 + .15, ty1 + .15, th], [0, -(ty1 - ty0) - .3, 0], [-(tx1 - tx0) / 2 - .15, -(ty1 - ty0) / 2, ph]);
      const [ax, ay] = pr.P(...apex); ctx.strokeStyle = '#c8a04a'; ctx.lineWidth = 1.6 * res; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax, ay - 9 * res); ctx.moveTo(ax - 3.5 * res, ay - 6 * res); ctx.lineTo(ax + 3.5 * res, ay - 6 * res); ctx.stroke();
    }
  }
  // trade signs, lanterns, forge glow
  if (d.sign) {
    const [sx, sy] = pr.P(x0 + doorU / M + .9, y1, 2.9); ctx.strokeStyle = '#2a2622'; ctx.lineWidth = 1.5 * res; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 13 * res, sy + 6.5 * res); ctx.stroke();
    const u = res, X = sx - 15 * u, Y = sy + 8 * u; ctx.fillStyle = shade(d.trim, 1); ctx.fillRect(X, Y, 12 * u, 12 * u); ctx.fillStyle = '#e2cf9a'; ctx.strokeStyle = '#e2cf9a'; ctx.lineWidth = 1.2 * u;
    if (d.sign === 'tankard') { ctx.fillRect(X + 3 * u, Y + 3 * u, 5 * u, 7 * u); ctx.beginPath(); ctx.arc(X + 8.4 * u, Y + 6.5 * u, 2 * u, -1.4, 1.4); ctx.stroke(); }
    else if (d.sign === 'anvil') { ctx.fillRect(X + 2 * u, Y + 4 * u, 8 * u, 2.4 * u); ctx.fillRect(X + 4.5 * u, Y + 6 * u, 3 * u, 3 * u); ctx.fillRect(X + 3 * u, Y + 9 * u, 6 * u, 1.4 * u); }
    else if (d.sign === 'book') { ctx.fillRect(X + 2.5 * u, Y + 3 * u, 3.2 * u, 6.5 * u); ctx.fillRect(X + 6.3 * u, Y + 3 * u, 3.2 * u, 6.5 * u); }
    else { ctx.beginPath(); ctx.arc(X + 6 * u, Y + 6 * u, 3.2 * u, Math.PI * .1, Math.PI * .9, true); ctx.stroke(); }
  }
  if (d.lantern) { const [lx, ly] = pr.P(x0 + doorU / M - .6, y1, 2.3); const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, 10 * res); g.addColorStop(0, 'rgba(255,214,140,.95)'); g.addColorStop(1, 'rgba(255,190,100,0)'); ctx.fillStyle = g; ctx.fillRect(lx - 10 * res, ly - 10 * res, 20 * res, 20 * res); }
  if (b.kind === 'mill') { // undershot waterwheel on the east face, in the y-z plane
    const yc = (y0 + y1) / 2, Rw = Math.min(1.6, (y1 - y0) / 2), xw = x1 + .35, ring = t => pr.P(xw, yc + Rw * Math.cos(t), Rw * .9 + Rw * Math.sin(t));
    ctx.lineWidth = 2.4 * res; ctx.strokeStyle = shade(d.timber, .9); ctx.beginPath(); for (let k = 0; k <= 32; k++) { const [px, py] = ring(k / 32 * Math.PI * 2); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke();
    ctx.lineWidth = 1.4 * res; for (let k = 0; k < 8; k++) { const [px, py] = ring(k / 8 * Math.PI * 2), [cx, cy] = pr.P(xw, yc, Rw * .9); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke(); }
    for (let k = 0; k < 16; k++) { const [px, py] = ring(k / 16 * Math.PI * 2), [qx, qy] = pr.P(xw + .25, yc + Rw * Math.cos(k / 16 * Math.PI * 2), Rw * .9 + Rw * Math.sin(k / 16 * Math.PI * 2)); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke(); }
  }
  if (b.kind === 'harbour') { // dockside crane: post, jib and a hanging load
    const [ax, ay] = pr.P(x1 + .5, y1 + .5, 0), [bx, by] = pr.P(x1 + .5, y1 + .5, H + 2.5), [cx2, cy2] = pr.P(x1 + .5, y1 + 1.5, H + 2.5), [lx, ly] = pr.P(x1 + .5, y1 + 1.5, 1.6);
    ctx.lineCap = 'round'; ctx.strokeStyle = shade(d.timber, .85); ctx.lineWidth = 3.2 * res; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy2); ctx.stroke();
    ctx.lineWidth = 1 * res; ctx.strokeStyle = '#3a3026'; ctx.beginPath(); ctx.moveTo(cx2, cy2); ctx.lineTo(lx, ly); ctx.stroke(); ctx.fillStyle = shade('#8a6a44', 1); ctx.fillRect(lx - 4 * res, ly, 8 * res, 6 * res);
  }
  let forge = null; if (b.kind === 'smithy') forge = pr.P(x1 + .2, y1 + .5, .3).map(v => v / res);
  // anchor: the footprint's (0, 0) corner in canvas pixels (1x), hit polygon around the visible mass
  const hit = [pr.P(x0, y1, 0), pr.P(x1, y1, 0), pr.P(x1, y0, 0), pr.P(x1, y0, H + roofH), pr.P(x1 - .5, (y0 + y1) / 2, top - 1), pr.P(x0, (y0 + y1) / 2, H + roofH), pr.P(x0, y1, H)].map(p => p.map(v => v / res));
  return {canvas: c, anchor: pr.P(0, 0, 0).map(v => v / res), res, smoke, forge, hit, height: top, body: {x0, y0, x1, y1}};
}

// Market stalls are separate structures (people walk between them).
export function paintStall(seed, style, {res = 1} = {}) {
  const r = rng('stall:' + seed), w = 1.6, dpt = 1.1, H = 2.3, cloth = [['#a83a2a', '#e8dcc0'], ['#2f5a8a', '#e8dcc0'], ['#3a6a3a', '#e8d090'], ['#8a6a2a', '#f0e6cc'], ['#6a2a5a', '#e8dcc0']][Math.floor(r() * 5)];
  const left = (dpt + .6) * HW, upper = H * ZU + 30, c = canvas((w + dpt + 1.2) * HW * res, (upper + (w + dpt + 1.2) * HH) * res), ctx = c.getContext('2d'), pr = projector(left, upper, res);
  const wood = style.timber[0], d = {timber: wood, plaster: '#8a6a4a', stone: style.stone[0], trim: wood, pattern: 'panels', weathering: .2};
  box(ctx, pr, .1, .1, w, dpt, 0, .95, (f, L, Hh) => paintWallFace(ctx, L, Hh, d, 'log', f === 'south' ? LIGHT.south : LIGHT.east, r, {storeyH: Hh, storeys: 1}));
  topFace(ctx, pr, .1, .1, w, dpt, .95, '#8a6a46', 1);
  const goods = ['#c8a050', '#a83a2a', '#5a8a3a', '#d8c080', '#7a4a2a'];
  for (let k = 0; k < 9; k++) { const [gx, gy] = pr.P(.25 + r() * (w - .4), .25 + r() * (dpt - .4), 1.0); ctx.fillStyle = shade(goods[Math.floor(r() * goods.length)], 1); ctx.beginPath(); ctx.ellipse(gx, gy, 4 * res, 2.6 * res, 0, 0, 7); ctx.fill(); }
  for (const [px, py] of [[.1, dpt], [w, dpt], [w, .1]]) { const [a, b] = pr.P(px, py, 0), [, e] = pr.P(px, py, H); ctx.fillStyle = shade(wood, .8); ctx.fillRect(a - 1.2 * res, e, 2.4 * res, b - e); }
  const pts = [pr.P(-.15, dpt + .35, H - .5), pr.P(w + .25, dpt + .35, H - .5), pr.P(w + .25, 0, H + .25), pr.P(-.15, 0, H + .25)];
  ctx.save(); poly(ctx, pts); ctx.clip(); onFace(ctx, pr, [-.15, dpt + .35, H - .5], [w + .4, 0, 0], [0, -dpt - .35, .75]);
  for (let k = 0; k < 7; k++) { ctx.fillStyle = shade(cloth[k % 2], LIGHT.roofSouth); ctx.fillRect(k / 7, 0, 1 / 7 + .002, 1); }
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 0, 1, .12); ctx.restore();
  return {canvas: c, anchor: pr.P(0, 0, 0).map(v => v / res), res, height: H + .3};
}

export function paintWell(style, {res = 1} = {}) {
  const r = rng('well'), left = 2.2 * HW, upper = 5 * ZU, c = canvas(4.4 * HW * res, (upper + 4.4 * HH) * res), ctx = c.getContext('2d'), pr = projector(left, upper, res);
  const [cx, cy] = pr.P(1.1, 1.1, 0), rx = .8 * HW * 1.41 * res, ry = .8 * HH * 1.41 * res, h = 1 * ZU * res;
  const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0); g.addColorStop(0, shade(style.stone[0], 1.1)); g.addColorStop(1, shade(style.stone[0], .65));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); ctx.lineTo(cx - rx, cy - h); ctx.ellipse(cx, cy - h, rx, ry, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  for (let k = 0; k < 18; k++) { ctx.fillStyle = shade(style.stone[0], .7 + r() * .4, .5); ctx.fillRect(cx - rx + r() * rx * 2, cy - h + r() * h, 6 * res, 3 * res); }
  ctx.fillStyle = shade(style.stone[0], 1.15); ctx.beginPath(); ctx.ellipse(cx, cy - h, rx, ry, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#1e2a30'; ctx.beginPath(); ctx.ellipse(cx, cy - h, rx * .72, ry * .72, 0, 0, 7); ctx.fill();
  for (const sx of [-1, 1]) { ctx.fillStyle = shade(style.timber[0], sx < 0 ? 1 : .7); ctx.fillRect(cx + sx * rx * .85 - 1.5 * res, cy - h - 2.4 * ZU * res, 3 * res, 2.4 * ZU * res); }
  const ty = cy - h - 2.4 * ZU * res; ctx.fillStyle = shade(style.tile?.[0] ?? style.timber[0], .95); ctx.beginPath(); ctx.moveTo(cx - rx * 1.2, ty + 4 * res); ctx.lineTo(cx, ty - 14 * res); ctx.lineTo(cx + rx * 1.2, ty + 4 * res); ctx.closePath(); ctx.fill();
  return {canvas: c, anchor: pr.P(0, 0, 0).map(v => v / res), res, height: 4};
}

// Walls and towers of the town defences: one segment per sprite so people sort correctly against them.
export function paintWallRun(a, b, style, {res = 1, gate = false, tower = false, low = false} = {}) {
  const r = rng('wall:' + a + ':' + b), d = {stone: style.stone[0], plaster: style.plaster[0], timber: style.timber[0], trim: style.trims[0], pattern: 'panels', weathering: .5};
  const timberWall = /palisade/.test(style.defences), mud = /mudbrick/.test(style.defences);
  const mat = low ? (mud ? 'mudbrick' : 'stone') : timberWall ? 'log' : mud ? 'mudbrick' : 'stone', H = low ? (gate ? 3.4 : 1.6) : tower ? 9 : gate ? 8 : 5.5, t = tower ? 2.4 : low ? .5 : .8;
  const [ax, ay] = a, [bx, by] = b, x0 = Math.min(ax, bx) - (tower ? t / 2 : ax === bx ? t / 2 : 0), x1 = Math.max(ax, bx) + (tower ? t / 2 : ax === bx ? t / 2 : 0), y0 = Math.min(ay, by) - (tower ? t / 2 : ay === by ? t / 2 : 0), y1 = Math.max(ay, by) + (tower ? t / 2 : ay === by ? t / 2 : 0);
  const W = x1 - x0, D = y1 - y0, left = (D + 1) * HW, upper = (H + 5) * ZU, c = canvas((W + D + 2) * HW * res, (upper + (W + D + 2) * HH) * res), ctx = c.getContext('2d'), pr = projector(left, upper, res);
  const L = (lx0, ly0, lx1, ly1) => [lx0 - x0, ly0 - y0, lx1 - x0, ly1 - y0];
  const [bx0, by0, bx1, by1] = L(x0, y0, x1, y1);
  box(ctx, pr, bx0, by0, bx1, by1, 0, H, (f, Lm, Hh) => paintWallFace(ctx, Lm, Hh, d, mat, f === 'south' ? LIGHT.south : LIGHT.east, r, {openings: gate && f === (ax === bx ? 'east' : 'south') ? [{kind: 'door', u: Lm / 2, w: 2.6, h: 4.2}] : tower ? [{u: Lm / 2, v: Hh * .6, w: .3, h: 1.1}] : [], storeyH: Hh, storeys: 1}));
  topFace(ctx, pr, bx0, by0, bx1, by1, H, d.stone, .95);
  if (low) {} else if (!timberWall) { const n = Math.max(2, Math.round((ax === bx ? D : W) / .7)); for (let k = 0; k < n; k += 2) { const f0 = k / n, f1 = (k + 1) / n; if (ax === bx && !tower) box(ctx, pr, bx1 - .25, by0 + D * f0, bx1, by0 + D * f1, H, H + .8, (fc, Lm, Hh) => { ctx.fillStyle = shade(d.stone, fc === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, Lm, Hh); }); else box(ctx, pr, bx0 + W * f0, by1 - .25, bx0 + W * f1, by1, H, H + .8, (fc, Lm, Hh) => { ctx.fillStyle = shade(d.stone, fc === 'south' ? LIGHT.south : LIGHT.east); ctx.fillRect(0, 0, Lm, Hh); }); } }
  else for (let k = 0; k < 14; k++) { const [px, py] = pr.P(bx0 + (bx1 - bx0) * k / 13, by1, H); ctx.fillStyle = shade(d.timber, 1); ctx.beginPath(); ctx.moveTo(px - 3 * res, py); ctx.lineTo(px, py - 8 * res); ctx.lineTo(px + 3 * res, py); ctx.fill(); }
  if (tower && !timberWall && !mud) { const apex = [(bx0 + bx1) / 2, (by0 + by1) / 2, H + 4]; const rc = style.slate?.[0] ?? style.tile?.[0]; slope(ctx, pr, [[bx0 - .2, by1 + .2, H], [bx1 + .2, by1 + .2, H], apex], 'slate', rc, LIGHT.roofSouth, r, 10, [bx0 - .2, by1 + .2, H], [W + .4, 0, 0], [W / 2, -D / 2 - .2, 4]); slope(ctx, pr, [[bx1 + .2, by1 + .2, H], [bx1 + .2, by0 - .2, H], apex], 'slate', rc, LIGHT.roofEast, r, 10, [bx1 + .2, by1 + .2, H], [0, -D - .4, 0], [-W / 2 - .2, -D / 2, 4]); }
  return {canvas: c, anchor: pr.P(-x0, -y0, 0).map(v => v / res), res, height: H, box: {x0, y0, x1, y1}};
}

// ---------- vegetation ----------
const TREE_SEASON = {spring: ['#5f8a3a', '#7aa84a', '#a8c870'], summer: ['#4a7230', '#5f8a3a', '#8aac5a'], autumn: ['#9a5a22', '#c8802a', '#e0b050'], winter: null};
export function paintTree(species, variant, season, {res = 1, snow = false} = {}) {
  const r = rng('tree:' + species + ':' + variant + ':' + season), wpx = 96, hpx = species === 'cypress' || species === 'spruce' || species === 'pine' ? 150 : species === 'palm' ? 140 : 120;
  const c = canvas(wpx * res, hpx * res), ctx = c.getContext('2d'); ctx.scale(res, res);
  const bx = wpx / 2, by = hpx - 6;
  const trunk = (h, w, col = '#4a3626') => { const g = ctx.createLinearGradient(bx - w, 0, bx + w, 0); g.addColorStop(0, shade(col, 1.15)); g.addColorStop(1, shade(col, .6)); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx - w, by); ctx.lineTo(bx - w * .55, by - h); ctx.lineTo(bx + w * .55, by - h); ctx.lineTo(bx + w, by); ctx.fill(); };
  const blob = (x, y, rad, pal, lit) => { const g = ctx.createRadialGradient(x - rad * .35, y - rad * .4, rad * .1, x, y, rad); g.addColorStop(0, shade(pal[2], lit)); g.addColorStop(.55, shade(pal[1], lit)); g.addColorStop(1, shade(pal[0], lit * .85)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); };
  const evergreen = ['pine', 'spruce', 'cypress', 'palm', 'gorse'].includes(species);
  const pal = species === 'birch' ? (season === 'autumn' ? ['#b08a2a', '#d8b040', '#f0d870'] : ['#6a8a3a', '#8aaa4a', '#b8d070']) : species === 'olive' || species === 'acacia' ? ['#5a6a3a', '#7a8a4a', '#a0aa6a'] : species === 'willow' ? ['#5a7a3a', '#7a9a4a', '#a8c070'] : TREE_SEASON[season] ?? TREE_SEASON.summer;
  if (species === 'pine' || species === 'spruce' || species === 'cypress') {
    trunk(species === 'cypress' ? 20 : 30, 4, '#4a3426');
    const layers = species === 'cypress' ? 8 : 6, top = by - (species === 'cypress' ? 130 : 135), base = by - 18, width = species === 'cypress' ? 14 : 30 + r() * 8;
    const greens = species === 'spruce' ? ['#24402e', '#2f5238', '#4a6e4a'] : species === 'cypress' ? ['#2a4228', '#3a5a32', '#5a7a44'] : ['#2a4a2e', '#3a5e38', '#5a7e4a'];
    for (let k = 0; k < layers; k++) { const f = k / layers, y = base - (base - top) * f, w = width * (1 - f * .82) * (.9 + r() * .2), h = (base - top) / layers * 1.9;
      ctx.fillStyle = shade(greens[0], .9); ctx.beginPath(); ctx.moveTo(bx - w, y); for (let j = 0; j <= 6; j++) ctx.lineTo(bx - w + (2 * w) * j / 6, y + (j % 2 ? -3 : 2)); ctx.lineTo(bx, y - h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(greens[2], 1.05, .8); ctx.beginPath(); ctx.moveTo(bx - w * .95, y - 1); ctx.lineTo(bx, y - h); ctx.lineTo(bx - w * .1, y - 2); ctx.closePath(); ctx.fill();
      if (snow || season === 'winter') { ctx.fillStyle = 'rgba(244,248,252,.85)'; ctx.beginPath(); ctx.moveTo(bx - w * .8, y - 3); ctx.lineTo(bx, y - h * .9); ctx.lineTo(bx + w * .5, y - 4); ctx.quadraticCurveTo(bx, y - h * .35, bx - w * .8, y - 3); ctx.fill(); } }
  } else if (species === 'palm') {
    const lean = (r() - .5) * 26; ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + lean * .3, by - 60, bx + lean, by - 108); ctx.stroke();
    for (let k = 0; k < 12; k++) { ctx.strokeStyle = '#5a422a'; ctx.lineWidth = 1; ctx.beginPath(); const t = k / 12; ctx.moveTo(bx + lean * t * t - 4, by - t * 108); ctx.lineTo(bx + lean * t * t + 4, by - t * 108); ctx.stroke(); }
    const tx = bx + lean, ty = by - 110;
    for (let k = 0; k < 11; k++) { const a = -Math.PI + k / 10 * Math.PI + (r() - .5) * .3, len = 30 + r() * 14, ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * .55 + 16;
      ctx.strokeStyle = shade(k % 2 ? '#4a6a2a' : '#6a8a3a', Math.cos(a) < 0 ? 1.1 : .8); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo((tx + ex) / 2, ty - 12, ex, ey); ctx.stroke();
      for (let j = 1; j < 8; j++) { const t = j / 8, px = tx + (ex - tx) * t, py = ty + (ey - ty) * t - 10 * Math.sin(t * Math.PI); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (r() - .5) * 6, py + 7); ctx.stroke(); } }
    if (season !== 'winter') for (let k = 0; k < 6; k++) { ctx.fillStyle = '#8a4a1a'; ctx.beginPath(); ctx.arc(tx - 6 + r() * 12, ty + 4 + r() * 6, 2.2, 0, 7); ctx.fill(); }
  } else if (species === 'gorse') {
    for (let k = 0; k < 26; k++) blob(bx - 22 + r() * 44, by - 6 - r() * 20, 6 + r() * 5, ['#2a4a26', '#3e5e30', '#5a7a3a'], 1);
    if (season !== 'winter') for (let k = 0; k < 40; k++) { ctx.fillStyle = '#e8c83a'; ctx.beginPath(); ctx.arc(bx - 24 + r() * 48, by - 4 - r() * 28, 1.4, 0, 7); ctx.fill(); }
  } else {
    const h = species === 'apple' ? 34 : species === 'acacia' ? 54 : 44 + r() * 12;
    trunk(h, species === 'birch' ? 3.5 : 5, species === 'birch' ? '#e8e4d8' : '#4e3a2a');
    if (species === 'birch') for (let k = 0; k < 6; k++) { ctx.fillStyle = '#2a2622'; ctx.fillRect(bx - 3 + r() * 4, by - r() * h, 3, 1.2); }
    const cx = bx, cy = by - h - (species === 'acacia' ? 6 : 22), rx = species === 'acacia' ? 40 : species === 'apple' ? 26 : 30 + r() * 8, ry = species === 'acacia' ? 12 : species === 'willow' ? 34 : 28 + r() * 6;
    if (season === 'winter' && !evergreen) {
      ctx.strokeStyle = '#4a3a2c'; const branch = (x, y, a, len, w) => { if (len < 5) return; const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke(); branch(ex, ey, a - .45 - r() * .2, len * .7, w * .7); branch(ex, ey, a + .4 + r() * .2, len * .68, w * .7); };
      branch(bx, by - h, -Math.PI / 2, 24, 3);
      if (snow) for (let k = 0; k < 12; k++) { ctx.fillStyle = 'rgba(245,248,252,.8)'; ctx.fillRect(cx - rx + r() * rx * 2, cy - ry + r() * ry * 1.4, 4, 1.5); }
    } else if (species === 'willow') {
      for (let k = 0; k < 26; k++) blob(cx - rx * .7 + r() * rx * 1.4, cy - ry * .6 + r() * ry * .5, 9 + r() * 6, pal, 1 - (r() * .2));
      for (let k = 0; k < 60; k++) { const x = cx - rx + r() * rx * 2; ctx.strokeStyle = shade(pal[1], x < cx ? 1.05 : .8, .8); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, cy - ry * .3 + r() * 10); ctx.quadraticCurveTo(x + 2, cy + 10, x + (r() - .5) * 4, cy + 18 + r() * 22); ctx.stroke(); }
    } else {
      const n = species === 'acacia' ? 26 : 34;
      for (let k = 0; k < n; k++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()); const x = cx + Math.cos(a) * rx * d * .8, y = cy + Math.sin(a) * ry * d * .8; const lit = 1.12 - ((x - cx) / rx + (y - cy) / ry) * .22; blob(x, y, (species === 'acacia' ? 9 : 10) + r() * 7, pal, lit); }
      if (species === 'apple' && season !== 'winter') for (let k = 0; k < 16; k++) { ctx.fillStyle = season === 'spring' ? '#f2d0dc' : '#b8322a'; ctx.beginPath(); ctx.arc(cx - rx * .8 + r() * rx * 1.6, cy - ry * .6 + r() * ry * 1.2, season === 'spring' ? 1.8 : 2.2, 0, 7); ctx.fill(); }
    }
  }
  return {canvas: c, anchor: [bx, by], res, height: hpx / ZU};
}

// ---------- people (named figures are real, present characters; iso-town adds unselectable decorative townsfolk, scaled to the real resident count, in HD towns) ----------
export const ROLE = p => { const prof = professionIds(p).join(' '); return /sword|soldier|archer|guard|knight|spear|cavalry/.test(prof) ? 'guard' : /merchant|trader|banker/.test(prof) ? 'merchant' : /scholar|witch|sorcer|priest|cleric|monk|druid|bard/.test(prof) ? 'robe' : /farm|labour|miner|smith|artisan|carpenter|fisher|hunter/.test(prof) ? 'worker' : (p?.rank ?? 0) >= 3 ? 'noble' : 'common'; };
// Life stage from age, the same thresholds as appearance.js body.stage (child < 13, youth < 18, elder from 55), so a
// person reads as the same age in the town as on their portrait and paper doll.
export const ageStage = age => { age = age ?? 30; return age < 13 ? 'child' : age < 18 ? 'youth' : age < 55 ? 'adult' : 'elder'; };
const STAGE_SCALE = {child: .72, youth: .88, adult: 1, elder: .97};
export function paintFigure(p, style, {res = 1, self = false} = {}) {
  const r = rng('figure:' + p.id), role = ROLE(p), stage = ageStage(p.age), elder = stage === 'elder', s = STAGE_SCALE[stage];
  const fw = 24, fh = 46, frames = 4, c = canvas(fw * frames * res, fh * res), ctx = c.getContext('2d');
  const pickc = a => a[Math.floor(r() * a.length)];
  const skin = pickc(style.skin), hair = elder ? '#c8c4bc' : pickc(style.hair), cloth = role === 'guard' ? style.clothing.guard.tabard : role === 'noble' || role === 'merchant' ? pickc(style.clothing.wealthy) : pickc(style.clothing.common);
  const legHex = pickc(style.clothing.common), hood = r() < .35 && role !== 'guard' && role !== 'noble';
  const robe = role === 'robe' || (role === 'noble' && r() < .5), strand = r() < .4;
  for (let f = 0; f < frames; f++) {
    ctx.setTransform(res * s, 0, 0, res * s, (f * fw + fw / 2) * res, fh * res); // origin at the feet
    const swing = [0, 2.6, 0, -2.6][f], bob = f % 2 ? -0.6 : 0;
    // legs
    ctx.fillStyle = shade(legHex, .72); ctx.fillRect(-3.4 + swing * .5, -14, 2.8, 14); ctx.fillStyle = shade(legHex, .55); ctx.fillRect(.6 - swing * .5, -14, 2.8, 14);
    ctx.fillStyle = '#2a2018'; ctx.fillRect(-4 + swing * .5, -2, 3.8, 2); ctx.fillRect(.2 - swing * .5, -2, 3.8, 2);
    // body: robe or tunic, lit from the left
    const g = ctx.createLinearGradient(-7, 0, 7, 0); g.addColorStop(0, shade(cloth, 1.15)); g.addColorStop(1, shade(cloth, .7)); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-5.2, -31 + bob); ctx.lineTo(5.2, -31 + bob); ctx.lineTo(robe ? 6.4 : 6, robe ? -2 : -12); ctx.lineTo(robe ? -6.4 : -6, robe ? -2 : -12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade('#3a2a1e', .9); ctx.fillRect(-5.6, -20 + bob, 11.2, 1.6);
    if (role === 'guard') { ctx.fillStyle = shade(style.clothing.guard.metal, 1); ctx.fillRect(-5.4, -31 + bob, 10.8, 4); ctx.fillStyle = style.clothing.guard.trim; ctx.fillRect(-1, -27 + bob, 2, 8); ctx.strokeStyle = '#5a4a3a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(8, -46); ctx.stroke(); ctx.fillStyle = '#b8bcc0'; ctx.beginPath(); ctx.moveTo(8, -50); ctx.lineTo(6.4, -45); ctx.lineTo(9.6, -45); ctx.fill(); }
    if (role === 'merchant') { ctx.fillStyle = '#6a4a2a'; ctx.fillRect(3, -22 + bob, 5, 6); }
    // arms
    ctx.fillStyle = shade(cloth, .95); ctx.save(); ctx.translate(-5.6, -29 + bob); ctx.rotate(swing * .08); ctx.fillRect(-1.6, 0, 3, 11); ctx.fillStyle = skin; ctx.fillRect(-1.6, 11, 3, 2.4); ctx.restore();
    ctx.fillStyle = shade(cloth, .72); ctx.save(); ctx.translate(5.6, -29 + bob); ctx.rotate(-swing * .08); ctx.fillRect(-1.4, 0, 3, 11); ctx.fillStyle = shade(skin, .8); ctx.fillRect(-1.4, 11, 3, 2.4); ctx.restore();
    // head and hair / hood / helmet
    const hg = ctx.createRadialGradient(-1.6, -37 + bob, .5, 0, -36 + bob, 5.4); hg.addColorStop(0, shade(skin, 1.12)); hg.addColorStop(1, shade(skin, .78)); ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, -36 + bob, 4.4, 0, 7); ctx.fill();
    if (role === 'guard') { ctx.fillStyle = shade(style.clothing.guard.metal, 1.05); ctx.beginPath(); ctx.arc(0, -37.5 + bob, 4.8, Math.PI, 0); ctx.fill(); ctx.fillRect(-5, -37.8 + bob, 10, 1.4); }
    else if (hood) { ctx.fillStyle = shade(cloth, .85); ctx.beginPath(); ctx.arc(0, -36.5 + bob, 5.4, Math.PI * .95, Math.PI * 2.05); ctx.lineTo(4.8, -32 + bob); ctx.lineTo(-4.8, -32 + bob); ctx.fill(); }
    else { ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(0, -37.4 + bob, 4.6, Math.PI * 1.02, Math.PI * 1.98); ctx.fill(); if (strand) ctx.fillRect(-4.6, -37.5 + bob, 1.8, 5); if (role === 'noble') { ctx.fillStyle = '#c8a04a'; ctx.fillRect(-3.6, -42 + bob, 7.2, 1.6); } }
    if (self) { ctx.fillStyle = 'rgba(255,224,138,.95)'; ctx.beginPath(); ctx.moveTo(-3, -50); ctx.lineTo(3, -50); ctx.lineTo(0, -46); ctx.fill(); }
  }
  return {canvas: c, frameWidth: fw * res, frameHeight: fh * res, frames, res, role};
}

// ---------- ports and camps ----------
// Small boat moored at a quay (hull, thwarts, furled sail on a mast), drawn in world-aligned 2:1.
export function paintBoat(variant, style, {res = 1} = {}) {
  const r = rng('boat:' + variant + ':' + style.kingdom), W = 120, Hh = 110, c = canvas(W * res, Hh * res), ctx = c.getContext('2d'); ctx.scale(res, res);
  const cx = 60, cy = 82, L = 34 + variant * 4, B = 10, hull = shade(style.timber[variant % style.timber.length], 1.15);
  const P = (u, v, z = 0) => [cx + (u - v) * 1.0, cy + (u + v) * .5 - z];
  ctx.fillStyle = 'rgba(20,40,60,.25)'; ctx.beginPath(); ctx.ellipse(cx, cy + 4, L * .8, L * .3, 0, 0, 7); ctx.fill();
  const rim = [P(-L / 2, 0, 5), P(-L / 4, -B / 2, 5), P(L / 3, -B / 2, 5), P(L / 2 + 4, 0, 7), P(L / 3, B / 2, 5), P(-L / 4, B / 2, 5)];
  const keel = rim.map(([x, y]) => [x, y + 7]);
  ctx.fillStyle = shade(hull, .7); ctx.beginPath(); [...rim.slice(2, 6), ...keel.slice(2, 6).reverse()].forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(hull, .95); ctx.beginPath(); rim.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = shade(hull, .55); ctx.lineWidth = 1.2; ctx.stroke();
  for (let k = -1; k <= 1; k++) { const [a1, b1] = P(k * L / 5, -B / 2, 5), [a2, b2] = P(k * L / 5, B / 2, 5); ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); }
  if (variant % 2 === 0) { const [mx, my] = P(0, 0, 5), top = my - 48; ctx.strokeStyle = '#3a2e22'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, top); ctx.stroke(); ctx.fillStyle = shade('#e8dcc0', .95); ctx.beginPath(); ctx.ellipse(mx + 1, top + 10, 4, 12, -.6, 0, 7); ctx.fill(); }
  return {canvas: c, anchor: [cx, cy], res, height: 50};
}
// Campaign tent: ridge tent in the besieger's colours (from heraldry), with guy ropes.
export function paintTent(variant, style, {res = 1, colour} = {}) {
  const W = 96, Hh = 90, c = canvas(W * res, Hh * res), ctx = c.getContext('2d'); ctx.scale(res, res);
  const cx = 48, cy = 70, a = 18 + variant * 3, bw = 12, h = 20 + variant * 3, cloth = colour ?? '#d8ccb0';
  const P = (u, v, z = 0) => [cx + (u - v) * 1.0, cy + (u + v) * .5 - z];
  ctx.fillStyle = 'rgba(20,24,30,.25)'; ctx.beginPath(); ctx.ellipse(cx + 8, cy + 4, a, a * .45, 0, 0, 7); ctx.fill();
  const poly = (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); };
  poly([P(-a / 2, bw / 2), P(a / 2, bw / 2), P(a / 2, 0, h), P(-a / 2, 0, h)], shade(cloth, 1.08));
  poly([P(a / 2, -bw / 2), P(a / 2, bw / 2), P(a / 2, 0, h)], shade(cloth, .72));
  ctx.strokeStyle = shade(cloth, .6); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(...P(-a / 2, 0, h)); ctx.lineTo(...P(a / 2, 0, h)); ctx.stroke();
  const [dx, dy] = P(a / 2, 0, 0); ctx.fillStyle = 'rgba(30,24,18,.6)'; ctx.beginPath(); ctx.moveTo(dx, dy - h * .8); ctx.lineTo(dx - 3, dy); ctx.lineTo(dx + 3, dy); ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,40,.5)'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(...P(-a / 2, 0, h)); ctx.lineTo(...P(-a / 2 - 4, s * 9, 0)); ctx.stroke(); }
  return {canvas: c, anchor: [cx, cy], res, height: h};
}
