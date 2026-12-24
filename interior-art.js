// Painted interiors for a settlement's own buildings (mailbox task #4): the keep's great hall, the barracks, the
// stables, the armoury or smithy, the chapel and a dwelling. Original code-drawn art. Direction (Nicholas, via
// Rowan, 2026-12-20): grounded historical materials, a steel-blue slate shadow grade, weathered stone and iron,
// muted heraldry in the kingdom's own colours with antique gold, haze and hearth smoke, and restrained warm
// practical light (windows, torches, the hearth), matching the approved cinematic art (assets/cinematic). The
// kingdom's stone, timber and arms come from regional-styles.js, and the hour's light (day, evening, night,
// overcast) follows the town's, so stepping in from a sunlit courtyard or a lantern-lit night stays coherent.
//
// One-point perspective, layered: a background canvas (walls, floor, windows, fixed furniture), a foreground
// canvas drawn over the people (the near edge of the table, stall partitions, pews) and named spots where people
// stand or sit. Spots are positions, not people: the client places only the occupants the server lists
// (settlement-interiors.js), so an empty room is drawn empty and says in words when and where to find people.
import {shade, canvas, professionIds} from './iso-painter.js?v=8';
import {rng} from './settlement-art.js?v=3';

export const ROOM_W = 1200, ROOM_H = 760;
const BACK = {x0: 250, x1: 950, top: 64, floor: 392};
// Where a point on the floor at depth t (0 back wall, 1 near edge) and across the room u (0 left, 1 right) lands.
export function floorAt(u, t) {
  const y = BACK.floor + (ROOM_H - BACK.floor) * t, xl = BACK.x0 + (-260 - BACK.x0) * t, xr = BACK.x1 + (ROOM_W + 260 - BACK.x1) * t;
  return [xl + (xr - xl) * u, y];
}
// People grow toward the viewer: about 120 px tall at the back wall, 270 px at the near edge.
export const figureHeightAt = y => 120 + (y - BACK.floor) / (ROOM_H - BACK.floor) * 150;

const LIGHTS = {
  day: {name: 'day', window: 'rgba(255,226,178,', shaft: .16, ambient: .86, candles: .45, sky: ['#9fb4c4', '#d8cdb4'], grade: '#26364a', gradeAlpha: .3},
  evening: {name: 'evening', window: 'rgba(240,150,84,', shaft: .1, ambient: .7, candles: .9, sky: ['#b8744a', '#4a4058'], grade: '#282e46', gradeAlpha: .38},
  night: {name: 'night', window: 'rgba(110,134,180,', shaft: .04, ambient: .52, candles: 1, sky: ['#121828', '#202a40'], grade: '#16203a', gradeAlpha: .5},
  overcast: {name: 'overcast', window: 'rgba(200,210,220,', shaft: .07, ambient: .78, candles: .65, sky: ['#8a949c', '#b4b8bc'], grade: '#283442', gradeAlpha: .38},
};
export function lightFor(phase, weather = 'clear') {
  if (phase === 'night') return LIGHTS.night;
  if (phase === 'evening' || phase === 'dawn') return LIGHTS.evening;
  if (/rain|storm|fog|snow|overcast|cloud/.test(String(weather))) return LIGHTS.overcast;
  return LIGHTS.day;
}

const STONE_ROOMS = new Set(['keep', 'barracks', 'chapel', 'hall', 'library']);
const OXBLOOD = '#5a2224', GOLD = '#a88a4c', IRON = '#4a4e52';
const pickc = (r, a) => a[Math.floor(r() * a.length)];
const poly = (x, pts) => { x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); };
const muted = (h, f = .82) => shade(h, f); // heraldic cloth, weathered, never brighter than the room's light

// ---------- materials ----------
function ashlar(x, r, base, x0, y0, x1, y1, light, course = 30) {
  x.save(); x.beginPath(); x.rect(x0, y0, x1 - x0, y1 - y0); x.clip();
  x.fillStyle = shade(base, .5 * light); x.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let y = y0, row = 0; y < y1; y += course, row++) {
    let xx = x0 - (row % 2) * course * .9;
    while (xx < x1) { const w = course * (1.4 + r() * 1.3); x.fillStyle = shade(base, (.66 + r() * .2) * light); x.fillRect(xx + 1.5, y + 1.5, w - 3, course - 3);
      x.fillStyle = `rgba(255,236,200,${.05 * light})`; x.fillRect(xx + 1.5, y + 1.5, w - 3, 2.5);
      if (r() < .12) { x.fillStyle = 'rgba(40,52,40,.18)'; x.fillRect(xx + 2, y + course * .5, w * .6, course * .45); } // damp and moss at the joints
      xx += w; }
  }
  x.restore();
}
function planks(x, r, base, x0, y0, x1, y1, light) {
  x.save(); x.beginPath(); x.rect(x0, y0, x1 - x0, y1 - y0); x.clip();
  for (let i = 0; i < Math.ceil((x1 - x0) / 26); i++) { x.fillStyle = shade(base, (.7 + r() * .22) * light); x.fillRect(x0 + i * 26, y0, 25, y1 - y0); x.fillStyle = 'rgba(14,10,6,.45)'; x.fillRect(x0 + i * 26 + 24, y0, 2, y1 - y0); }
  x.restore();
}
function floor(x, r, kind, st, L) {
  const stone = STONE_ROOMS.has(kind), base = stone ? pickc(r, st.stone) : kind === 'stable' ? '#6a5a40' : '#5e4e3c';
  x.save(); poly(x, [floorAt(0, 0), floorAt(1, 0), floorAt(1, 1), floorAt(0, 1)]); x.clip();
  const g = x.createLinearGradient(0, BACK.floor, 0, ROOM_H); g.addColorStop(0, shade(base, .45 * L.ambient)); g.addColorStop(1, shade(base, .8 * L.ambient)); x.fillStyle = g; x.fillRect(-300, BACK.floor, ROOM_W + 600, ROOM_H);
  if (stone) {
    let prev = 0;
    for (let i = 1; i <= 9; i++) { const t = (i / 9) ** 1.35, cols = 7 + i;
      for (let c = 0; c < cols; c++) { const off = i % 2 ? .5 / cols : 0, a = floorAt(c / cols + off, prev), b = floorAt((c + 1) / cols + off, prev), d = floorAt((c + 1) / cols + off, t), e = floorAt(c / cols + off, t);
        x.fillStyle = shade(base, (.5 + r() * .22) * L.ambient * (.7 + t * .35)); poly(x, [[a[0] + 2, a[1] + 1], [b[0] - 2, b[1] + 1], [d[0] - 3, d[1] - 2], [e[0] + 3, e[1] - 2]]); x.fill(); }
      prev = t; }
  } else for (let i = 0; i < 1100; i++) { const [px, py] = floorAt(r(), r() ** 1.2); x.fillStyle = kind === 'stable' || r() < .25 ? `rgba(196,164,92,${.12 + r() * .2})` : `rgba(30,22,14,${.12 + r() * .15})`; x.fillRect(px, py, 6 + r() * 14 * (py / ROOM_H), 1.5); }
  x.restore();
}
function walls(x, r, kind, st, L) {
  const stone = STONE_ROOMS.has(kind), base = stone ? pickc(r, st.stone) : pickc(r, st.timber);
  if (stone) ashlar(x, r, base, BACK.x0, BACK.top, BACK.x1, BACK.floor, L.ambient);
  else planks(x, r, kind === 'house' ? '#7a644c' : '#6a5440', BACK.x0, BACK.top, BACK.x1, BACK.floor, L.ambient);
  for (const [side, f] of [[0, .82], [1, .58]]) { // the left wall takes the windows' bounce, the right stays in slate shade
    const pts = side ? [[BACK.x1, BACK.top], [ROOM_W + 40, -80], [ROOM_W + 260, ROOM_H], [BACK.x1, BACK.floor]] : [[BACK.x0, BACK.top], [-40, -80], [-260, ROOM_H], [BACK.x0, BACK.floor]];
    x.save(); poly(x, pts); x.clip();
    if (stone) ashlar(x, r, base, -300, -100, ROOM_W + 300, ROOM_H, L.ambient * f, 40); else planks(x, r, '#5e4a38', -300, -100, ROOM_W + 300, ROOM_H, L.ambient * f);
    x.restore();
  }
  const tim = pickc(r, st.timber), cg = x.createLinearGradient(0, -80, 0, BACK.top); cg.addColorStop(0, '#0c0a08'); cg.addColorStop(1, shade(tim, .45 * L.ambient)); x.fillStyle = cg;
  poly(x, [[-40, -80], [ROOM_W + 40, -80], [BACK.x1, BACK.top], [BACK.x0, BACK.top]]); x.fill();
  x.fillStyle = shade(tim, .6 * L.ambient);
  for (let i = 0; i < 5; i++) { const u = (i + .5) / 5, bx = BACK.x0 + (BACK.x1 - BACK.x0) * u, fx = -40 + (ROOM_W + 80) * u; poly(x, [[bx - 6, BACK.top], [bx + 6, BACK.top], [fx + 22, -80], [fx - 22, -80]]); x.fill(); }
  x.fillStyle = shade(tim, .7 * L.ambient); x.fillRect(BACK.x0 - 4, BACK.top - 12, BACK.x1 - BACK.x0 + 8, 14);
  const sg = x.createLinearGradient(0, BACK.floor - 30, 0, BACK.floor + 4); sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(8,6,4,.55)'); x.fillStyle = sg; x.fillRect(BACK.x0, BACK.floor - 30, BACK.x1 - BACK.x0, 34);
}
function windows(x, r, kind, L, xs) {
  const stone = STONE_ROOMS.has(kind);
  for (const wx of xs) {
    const w = stone ? 58 : 64, top = stone ? 110 : 160, bot = stone ? 300 : 250;
    const outline = pad => { x.beginPath(); x.moveTo(wx - w / 2 - pad, bot + pad); x.lineTo(wx - w / 2 - pad, top + 20); if (stone) x.arc(wx, top + 20, w / 2 + pad, Math.PI, 0); else x.lineTo(wx + w / 2 + pad, top + 20); x.lineTo(wx + w / 2 + pad, bot + pad); };
    x.fillStyle = '#100c08'; outline(9); x.fill();
    const g = x.createLinearGradient(0, top, 0, bot); g.addColorStop(0, L.sky[0]); g.addColorStop(1, L.sky[1]); x.fillStyle = g; outline(0); x.fill();
    const glow = x.createRadialGradient(wx, (top + bot) / 2, 4, wx, (top + bot) / 2, w * 1.9); glow.addColorStop(0, L.window + (L.shaft * 1.8) + ')'); glow.addColorStop(1, L.window + '0)'); x.fillStyle = glow; x.fillRect(wx - w * 2, top - w, w * 4, bot - top + w * 2);
    x.strokeStyle = 'rgba(28,22,16,.9)'; x.lineWidth = 3; x.beginPath(); x.moveTo(wx, top); x.lineTo(wx, bot); for (let y = top + 40; y < bot; y += 40) { x.moveTo(wx - w / 2, y); x.lineTo(wx + w / 2, y); } x.stroke();
    if (stone) { x.lineWidth = 1; x.strokeStyle = 'rgba(28,22,16,.55)'; for (let y = top + 20; y < bot; y += 13) for (let xx = wx - w / 2; xx < wx + w / 2; xx += 13) { x.beginPath(); x.moveTo(xx, y); x.lineTo(xx + 13, y + 13); x.moveTo(xx + 13, y); x.lineTo(xx, y + 13); x.stroke(); } }
    x.fillStyle = shade('#8a8c8c', .7 * L.ambient); x.fillRect(wx - w / 2 - 12, bot + 4, w + 24, 10);
    if (L.shaft > .05) { const [fx0, fy] = floorAt((wx - BACK.x0) / (BACK.x1 - BACK.x0) + .12, .72), sg = x.createLinearGradient(wx, top, fx0, fy);
      sg.addColorStop(0, L.window + (L.shaft * 1.4) + ')'); sg.addColorStop(1, L.window + '0)'); x.fillStyle = sg;
      poly(x, [[wx - w / 2, top + 30], [wx + w / 2, top + 30], [fx0 + w * 1.6, fy], [fx0 - w * .6, fy]]); x.fill(); }
  }
}
// A banner in the kingdom's own arms, weathered: field, antique-gold border, a simple device in the charge colour.
// With the lord's arms (appearance.js heraldryOf, drawn by paperdoll.js drawArms: the character-rendering contract)
// the banner carries the house; without them it carries the kingdom's visual identity (regional-styles.js).
let ARMS = null;
function banner(x, cx, top, h, st, L, house = false) {
  const her = st.heraldry ?? {field: OXBLOOD, charge: GOLD}, w = h * .42;
  x.fillStyle = shade(IRON, L.ambient); x.fillRect(cx - w / 2 - 8, top - 6, w + 16, 6);
  if (house && ARMS) {
    x.save(); poly(x, [[cx - w / 2, top], [cx + w / 2, top], [cx + w / 2, top + h], [cx, top + h - w * .35], [cx - w / 2, top + h]]); x.clip();
    ARMS.draw(x, ARMS.arms, cx - w / 2, top, w, h, 'banner');
    const fold = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); fold.addColorStop(0, 'rgba(255,240,210,.06)'); fold.addColorStop(.5, 'rgba(0,0,0,.1)'); fold.addColorStop(1, 'rgba(10,14,24,.5)');
    x.fillStyle = fold; x.fillRect(cx - w / 2, top, w, h); x.globalCompositeOperation = 'multiply'; x.fillStyle = shade('#c4c8d0', .62 * L.ambient); x.fillRect(cx - w / 2, top, w, h); x.restore();
    x.strokeStyle = shade(GOLD, .85 * L.ambient); x.lineWidth = 3; poly(x, [[cx - w / 2, top], [cx + w / 2, top], [cx + w / 2, top + h], [cx, top + h - w * .35], [cx - w / 2, top + h]]); x.stroke();
    return;
  }
  const g = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); g.addColorStop(0, muted(her.field, .95 * L.ambient)); g.addColorStop(1, muted(her.field, .55 * L.ambient)); x.fillStyle = g;
  poly(x, [[cx - w / 2, top], [cx + w / 2, top], [cx + w / 2, top + h], [cx, top + h - w * .35], [cx - w / 2, top + h]]); x.fill();
  x.strokeStyle = shade(GOLD, .85 * L.ambient); x.lineWidth = 3; x.stroke();
  x.fillStyle = x.strokeStyle = muted(her.charge, .8 * L.ambient); const my = top + h * .42;
  if (/ship/.test(her.motif ?? '')) { x.beginPath(); x.moveTo(cx - w * .32, my + 6); x.quadraticCurveTo(cx, my + 22, cx + w * .32, my + 6); x.closePath(); x.fill(); x.fillRect(cx - 1.5, my - 30, 3, 36); poly(x, [[cx + 2, my - 28], [cx + w * .26, my - 2], [cx + 2, my - 2]]); x.fill();
    x.lineWidth = 2; x.beginPath(); x.moveTo(cx - w * .3, my - 36); x.quadraticCurveTo(cx - w * .22, my - 44, cx - w * .14, my - 36); x.quadraticCurveTo(cx - w * .06, my - 44, cx, my - 36); x.stroke(); }
  else { x.beginPath(); x.arc(cx, my - 10, w * .16, 0, 7); x.fill(); poly(x, [[cx - w * .34, my + 24], [cx, my + 4], [cx + w * .34, my + 24], [cx + w * .34, my + 32], [cx, my + 12], [cx - w * .34, my + 32]]); x.fill(); }
}
// A practical light: an iron candle stand or a wall torch, throwing a restrained warm pool.
function candle(x, cx, cy, L, s = 1, torch = false) {
  x.fillStyle = shade(IRON, L.ambient); if (!torch) { x.fillRect(cx - 2 * s, cy, 4 * s, 70 * s); x.fillRect(cx - 12 * s, cy + 66 * s, 24 * s, 5 * s); } else { x.fillRect(cx - 3 * s, cy, 6 * s, 26 * s); x.fillRect(cx - 10 * s, cy + 18 * s, 10 * s, 4 * s); }
  x.fillStyle = torch ? '#3a2a1a' : '#d8cdb4'; x.fillRect(cx - 3 * s, cy - 14 * s, 6 * s, 14 * s);
  if (L.candles > .4) { const R = (torch ? 110 : 64) * s * L.candles, g = x.createRadialGradient(cx, cy - 18 * s, 0, cx, cy - 18 * s, R); g.addColorStop(0, 'rgba(255,196,120,.5)'); g.addColorStop(1, 'rgba(255,150,70,0)'); x.fillStyle = g; x.fillRect(cx - R, cy - 18 * s - R, 2 * R, 2 * R);
    x.fillStyle = '#ffcf80'; x.beginPath(); x.ellipse(cx, cy - 19 * s, (torch ? 5 : 2.5) * s, (torch ? 10 : 5) * s, 0, 0, 7); x.fill(); }
}
function rug(x, u0, u1, t0, t1, L) {
  x.fillStyle = shade(OXBLOOD, .8 * L.ambient); poly(x, [floorAt(u0, t0), floorAt(u1, t0), floorAt(u1, t1), floorAt(u0, t1)]); x.fill(); x.strokeStyle = shade(GOLD, .7 * L.ambient); x.lineWidth = 4; x.stroke();
  x.lineWidth = 2; poly(x, [floorAt(u0 + .02, t0 + .03), floorAt(u1 - .02, t0 + .03), floorAt(u1 - .02, t1 - .03), floorAt(u0 + .02, t1 - .03)]); x.stroke();
}
// Furniture in perspective: a top at height h above a floor rectangle, and a lit front face.
function block(x, u0, u1, t0, t1, h, colour, L) {
  const [a, b, c, d] = [floorAt(u0, t0), floorAt(u1, t0), floorAt(u1, t1), floorAt(u0, t1)], k = figureHeightAt((a[1] + d[1]) / 2) / 170, lift = p => [p[0], p[1] - h * k];
  x.fillStyle = 'rgba(6,4,2,.35)'; poly(x, [d, c, [c[0] + 22, c[1] + 8], [d[0] + 22, d[1] + 8]]); x.fill(); // contact shadow, light from the left
  x.fillStyle = shade(colour, .95 * L.ambient); poly(x, [lift(a), lift(b), lift(c), lift(d)]); x.fill();
  x.fillStyle = shade(colour, .58 * L.ambient); poly(x, [lift(d), lift(c), c, d]); x.fill();
  return {top: lift(d)[1]};
}
function hearthOn(x, r, side, L, st) {
  const [bx, by] = side ? [BACK.x1 + 120, 520] : [BACK.x0 - 120, 520];
  x.fillStyle = shade(pickc(r, st.stone), .55 * L.ambient); poly(x, [[bx - 70, by], [bx + 70, by - 40], [bx + 70, by - 230], [bx - 70, by - 190]]); x.fill();
  x.fillStyle = '#0e0806'; poly(x, [[bx - 44, by - 6], [bx + 44, by - 30], [bx + 44, by - 130], [bx - 44, by - 106]]); x.fill();
  const g = x.createRadialGradient(bx, by - 40, 4, bx, by - 40, 170); g.addColorStop(0, 'rgba(255,160,70,.6)'); g.addColorStop(.4, 'rgba(230,110,40,.2)'); g.addColorStop(1, 'rgba(230,100,30,0)'); x.fillStyle = g; x.fillRect(bx - 210, by - 210, 420, 380);
  x.fillStyle = '#f0a046'; for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(bx - 24 + i * 9, by - 34 - (i % 2) * 6, 5, 14 + r() * 9, 0, 0, 7); x.fill(); }
  return [bx, by - 30];
}
// The way out: an open arch in the near-left wall showing the courtyard light beyond, with a torch beside it.
function door(x, L, label) {
  const pts = [[40, 640], [150, 560], [150, 300], [40, 330]];
  x.fillStyle = '#0e0a08'; poly(x, [[28, 652], [162, 566], [162, 288], [28, 318]]); x.fill();
  // beyond the arch: sky over the far curtain wall, the courtyard's cobbles, all a step darker than the open sky
  const g = x.createLinearGradient(0, 300, 0, 640); g.addColorStop(0, shade(L.sky[0], .8)); g.addColorStop(.45, shade(L.sky[1], .72)); g.addColorStop(.47, shade('#7a7c78', .62 * L.ambient)); g.addColorStop(.6, shade('#6e706a', .55 * L.ambient)); g.addColorStop(1, shade('#5a5a54', .7 * L.ambient));
  x.fillStyle = g; poly(x, pts); x.fill();
  x.save(); poly(x, pts); x.clip(); x.fillStyle = 'rgba(20,18,16,.25)'; for (let i = 0; i < 6; i++) x.fillRect(40 + i * 20, 455 - i * 3, 10, 14); x.restore(); // crenels of the far wall
  x.fillStyle = L.window + (L.shaft * .6 + .02) + ')'; poly(x, [pts[0], pts[1], [330, 690], [230, 760]]); x.fill();
  // the frame: dressed stone jambs and a timber lintel
  x.fillStyle = shade('#6e6a62', .6 * L.ambient); poly(x, [[150, 560], [172, 548], [172, 282], [150, 296]]); x.fill(); poly(x, [[20, 660], [40, 648], [40, 326], [20, 336]]); x.fill();
  x.fillStyle = shade('#3a2a1c', .8 * L.ambient); poly(x, [[18, 330], [176, 278], [176, 262], [18, 312]]); x.fill();
  // the door leaf, swung open into the room against the wall: planks, iron straps and a ring
  const leaf = [[150, 560], [250, 588], [250, 300], [150, 296]];
  x.fillStyle = shade('#4a3624', .75 * L.ambient); poly(x, leaf); x.fill();
  x.save(); poly(x, leaf); x.clip(); for (let i = 0; i < 6; i++) { const u = i / 6; x.fillStyle = 'rgba(10,6,4,.5)'; x.fillRect(150 + u * 100, 280, 2, 320); x.fillStyle = `rgba(255,230,190,${.03 + (i % 2) * .03})`; x.fillRect(152 + u * 100, 280, 6, 320); }
  x.fillStyle = shade(IRON, .9 * L.ambient); for (const y of [340, 470]) { poly(x, [[150, y], [250, y + 12], [250, y + 22], [150, y + 10]]); x.fill(); for (let k = 0; k < 4; k++) { x.fillStyle = shade('#8a8e92', L.ambient); x.fillRect(158 + k * 26, y + 3 + k * 3, 3, 3); x.fillStyle = shade(IRON, .9 * L.ambient); } }
  x.restore(); x.strokeStyle = shade('#9a9ea2', .8 * L.ambient); x.lineWidth = 3; x.beginPath(); x.arc(232, 432, 9, 0, 7); x.stroke();
  candle(x, 196, 250, L, 1, true);
  return {x: 20, y: 262, w: 232, h: 398, label};
}
function horse(x, cx, cy, s, coat, L, flip = false) {
  x.save(); x.translate(cx, cy); x.scale(flip ? -s : s, s);
  const c = shade(coat, .55 * L.ambient), d = shade(coat, .38 * L.ambient); // kept small and in the stalls' shadow (interim)
  x.fillStyle = d; x.fillRect(-46, -40, 9, 40); x.fillRect(26, -40, 9, 40); x.fillStyle = c; x.fillRect(-34, -40, 9, 40); x.fillRect(36, -40, 9, 40);
  x.beginPath(); x.ellipse(0, -58, 56, 26, 0, 0, 7); x.fill();
  x.beginPath(); x.moveTo(40, -70); x.lineTo(66, -120); x.lineTo(84, -112); x.lineTo(62, -58); x.fill();
  x.beginPath(); x.ellipse(84, -112, 18, 10, .5, 0, 7); x.fill();
  x.fillStyle = shade('#1e1814', L.ambient); x.beginPath(); x.moveTo(44, -76); x.lineTo(64, -122); x.lineTo(58, -124); x.lineTo(38, -80); x.fill(); x.fillRect(-60, -64, 6, 34);
  x.restore();
}
// Fine grain over every large surface (stone pitting, plaster, wood fibre): breaks up flat fills.
function grain(x, r) {
  for (let i = 0; i < 26000; i++) { const px = r() * ROOM_W, py = r() * ROOM_H, d = r(); x.fillStyle = d < .5 ? `rgba(0,0,0,${.06 + d * .12})` : `rgba(255,240,215,${(d - .5) * .07})`; x.fillRect(px, py, 1 + (r() < .2), 1); }
  for (let i = 0; i < 160; i++) { const px = r() * ROOM_W, py = r() * ROOM_H, w = 20 + r() * 90; x.fillStyle = `rgba(0,0,0,${.03 + r() * .05})`; x.fillRect(px, py, w, 1 + r() * 2); } // streaks of soot and wear
}
function haze(x, r, smoky) { // haze and hearth smoke hanging under the beams
  for (let i = 0; i < 10; i++) { const cx = 100 + r() * 1000, cy = 40 + r() * 260, R = 120 + r() * 200, g = x.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, `rgba(${smoky ? '150,140,130' : '170,180,190'},${.05 + r() * .05})`); g.addColorStop(1, 'rgba(160,170,180,0)'); x.fillStyle = g; x.fillRect(cx - R, cy - R, 2 * R, 2 * R); }
}

// A tall case of books against the back wall: oak uprights and boards, leather spines, a few gaps and books lying flat.
const SPINES = ['#6a2e26', '#3e4a34', '#7a5a34', '#2e3c4e', '#54402c', '#8a7650', '#4a2a38'];
function bookcase(x, r, x0, x1, top, L) {
  const bot = BACK.floor + 4, rows = 5, h = (bot - top - 22) / rows;
  x.fillStyle = shade('#3a281a', .8 * L.ambient); x.fillRect(x0 - 8, top - 12, x1 - x0 + 16, bot - top + 12); x.fillStyle = shade('#5a402a', .95 * L.ambient); x.fillRect(x0 - 14, top - 18, x1 - x0 + 28, 10);
  for (let i = 0; i < rows; i++) {
    const y0 = top + i * h, y1 = y0 + h - 8; x.fillStyle = '#120c08'; x.fillRect(x0, y0, x1 - x0, h - 8);
    for (let px = x0 + 3; px < x1 - 14;) {
      const k = r();
      if (k < .07) { px += 12 + r() * 16; continue; }
      if (k < .13 && px < x1 - 44) { for (let j = 0; j < 3; j++) { x.fillStyle = shade(pickc(r, SPINES), .8 * L.ambient); x.fillRect(px + j * 2, y1 - 7 - j * 7, 34 - j * 3, 6); } px += 40; continue; }
      const w = 6 + r() * 8, t = (h - 8) * (.62 + r() * .3); x.fillStyle = shade(pickc(r, SPINES), (.72 + r() * .3) * L.ambient); x.fillRect(px, y1 - t, w, t);
      x.fillStyle = 'rgba(255,232,190,.1)'; x.fillRect(px, y1 - t, 1.5, t); if (r() < .5) { x.fillStyle = shade(GOLD, .75 * L.ambient); x.fillRect(px + 1, y1 - t * .78, w - 2, 1.5); x.fillRect(px + 1, y1 - t * .24, w - 2, 1.5); }
      px += w + 1;
    }
    x.fillStyle = shade('#5a402a', .85 * L.ambient); x.fillRect(x0 - 4, y1, x1 - x0 + 8, 7); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(x0, y0, x1 - x0, 7);
  }
}
// An open book lying on a table top at height y.
function openBook(x, cx, y, s, L) {
  x.fillStyle = shade('#4a2e20', L.ambient); poly(x, [[cx - 34 * s, y + 6 * s], [cx + 34 * s, y + 6 * s], [cx + 28 * s, y - 14 * s], [cx - 28 * s, y - 14 * s]]); x.fill();
  for (const d of [-1, 1]) { x.fillStyle = shade('#dccfae', (d < 0 ? .95 : .85) * L.ambient); poly(x, [[cx, y + 3 * s], [cx + d * 31 * s, y + 3 * s], [cx + d * 25 * s, y - 13 * s], [cx, y - 11 * s]]); x.fill(); x.fillStyle = 'rgba(50,36,24,.55)'; for (let i = 0; i < 4; i++) x.fillRect(cx + (d < 0 ? -25 : 5) * s, y - (9 - i * 3) * s, 20 * s, 1); }
}

// ---------- rooms ----------
const ROOMS = {
  keep(x, f, r, st, L) {
    windows(x, r, 'keep', L, [380, 820]);
    banner(x, 600, 92, 200, st, L, true); banner(x, 470, 118, 150, st, L); banner(x, 730, 118, 150, st, L);
    block(x, .36, .64, 0, .1, 22, pickc(r, st.stone), L); // the dais
    rug(x, .4, .6, .1, .66, L);
    x.fillStyle = shade('#3e2a1a', L.ambient); x.fillRect(568, 246, 64, 126); x.fillStyle = muted(st.heraldry?.field ?? OXBLOOD, .7 * L.ambient); x.fillRect(577, 260, 46, 72);
    x.fillStyle = shade(GOLD, .8 * L.ambient); x.fillRect(564, 242, 72, 7); // the lord's chair
    const hearth = hearthOn(x, r, 1, L, st);
    candle(x, 430, 300, L, 1.1); candle(x, 770, 300, L, 1.1); candle(x, BACK.x0 + 10, 200, L, 1, true); candle(x, BACK.x1 - 10, 200, L, 1, true);
    // a wrought-iron candle wheel hanging over the council table
    const [cx] = floorAt(.5, .46); x.strokeStyle = shade(IRON, .9 * L.ambient); x.lineWidth = 2; x.beginPath(); x.moveTo(cx, -10); x.lineTo(cx - 40, 150); x.moveTo(cx, -10); x.lineTo(cx + 40, 150); x.stroke();
    x.lineWidth = 5; x.beginPath(); x.ellipse(cx, 152, 70, 14, 0, 0, 7); x.stroke();
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, px = cx + Math.cos(a) * 70, py = 152 + Math.sin(a) * 14; candle(x, px, py - 2, L, .35); }
    const t = block(f, .3, .7, .4, .52, 52, '#4e3824', L);
    for (const u of [.36, .5, .62]) candle(f, floorAt(u, .44)[0], t.top - 40, L, .5);
    f.fillStyle = shade('#d8ccb0', .85 * L.ambient); const [px] = floorAt(.44, .46); poly(f, [[px - 30, t.top - 2], [px + 40, t.top - 6], [px + 46, t.top + 4], [px - 24, t.top + 8]]); f.fill(); // a map of the realm
    return {exit: door(x, L, 'Out to the courtyard'), hearth, smoky: true,
      spots: {lord: [[.5, .07]], council: [[.36, .37], [.5, .36], [.64, .37], [.33, .6], [.67, .6]], guard: [[.2, .12], [.8, .12], [.12, .5]], servant: [[.84, .45], [.88, .3]], scribe: [[.8, .64]], visitor: [[.46, .76], [.58, .78], [.3, .82]]}};
  },
  hall(x, f, r, st, L) { return ROOMS.keep(x, f, r, st, L); },
  barracks(x, f, r, st, L) {
    windows(x, r, 'barracks', L, [600]);
    banner(x, 420, 110, 130, st, L, true);
    for (const u of [.1, .26, .74, .9]) block(x, u - .06, u + .06, .1, .34, 26, '#4a3828', L);
    x.fillStyle = shade('#3a2a1c', L.ambient); x.fillRect(700, 210, 180, 10); x.fillRect(700, 330, 180, 10);
    for (let i = 0; i < 6; i++) { x.fillStyle = shade('#6e665a', L.ambient); x.fillRect(712 + i * 28, 150, 4, 190); x.fillStyle = shade('#9aa0a6', L.ambient); poly(x, [[714 + i * 28, 140], [710 + i * 28, 156], [718 + i * 28, 156]]); x.fill(); }
    for (const [cx, col] of [[320, st.heraldry?.field ?? OXBLOOD], [520, OXBLOOD]]) { x.fillStyle = muted(col, .8 * L.ambient); x.beginPath(); x.moveTo(cx - 26, 200); x.lineTo(cx + 26, 200); x.lineTo(cx + 22, 250); x.quadraticCurveTo(cx, 280, cx - 22, 250); x.fill(); x.strokeStyle = shade(IRON, 1.2 * L.ambient); x.lineWidth = 3; x.stroke(); }
    candle(x, BACK.x0 + 10, 200, L, 1, true);
    const t = block(f, .38, .62, .5, .6, 46, '#4a3622', L); candle(f, floorAt(.5, .52)[0], t.top - 40, L, .5);
    return {exit: door(x, L, 'Out to the courtyard'), spots: {guard: [[.5, .3], [.36, .42], [.64, .42], [.2, .56]], council: [[.45, .46], [.56, .46]], servant: [[.86, .5]], visitor: [[.5, .76], [.32, .8]], lord: [[.5, .22]], scribe: [[.72, .62]]}};
  },
  stable(x, f, r, st, L) {
    windows(x, r, 'stable', L, [600]);
    const coats = ['#5e3a24', '#2e241c', '#8e7250', '#c8c0b0'];
    for (let i = 0; i < 4; i++) { const u0 = .06 + i * .23, [hx, hy] = floorAt(u0 + .1, .12); horse(x, hx, hy, .78, coats[(i + Math.floor(r() * 4)) % 4], L, i % 2 === 1); block(f, u0, u0 + .2, .26, .3, 40, '#5a4430', L); }
    for (let i = 0; i < 5; i++) { const [px, py] = floorAt(.04 + i * .23, .3), h = 150 * figureHeightAt(py) / 200; f.fillStyle = shade('#3a2a1c', L.ambient); f.fillRect(px - 6, py - h, 12, h); }
    x.fillStyle = shade('#b49650', .8 * L.ambient); for (let i = 0; i < 3; i++) { const [px, py] = floorAt(.82 + i * .04, .55 + i * .05); x.beginPath(); x.ellipse(px, py - 10, 50, 26, 0, 0, 7); x.fill(); }
    candle(x, 300, 240, L, .9, true);
    return {exit: door(x, L, 'Out to the courtyard'), spots: {servant: [[.4, .44], [.62, .46]], guard: [[.2, .52]], visitor: [[.5, .72], [.3, .76]], lord: [[.5, .62]], council: [[.7, .64]], scribe: [[.8, .72]]}};
  },
  smithy(x, f, r, st, L) {
    windows(x, r, 'smithy', L, [760]);
    const hearth = hearthOn(x, r, 0, L, st);
    const a = block(x, .44, .56, .36, .44, 30, '#303234', L); x.fillStyle = '#26282a'; const [ax] = floorAt(.5, .4); x.fillRect(ax - 40, a.top - 16, 80, 16);
    x.fillStyle = shade('#3a2a1c', L.ambient); x.fillRect(820, 170, 120, 8); for (let i = 0; i < 5; i++) { x.fillStyle = shade('#80848a', L.ambient); x.fillRect(830 + i * 22, 178, 6, 60); }
    return {exit: door(x, L, 'Out into the town'), hearth, smoky: true, spots: {servant: [[.5, .3], [.34, .5]], guard: [[.7, .5]], visitor: [[.56, .74], [.4, .78]], lord: [[.62, .62]], council: [[.7, .7]], scribe: [[.8, .6]]}};
  },
  library(x, f, r, st, L) {
    windows(x, r, 'library', L, [600]); banner(x, 600, 318, 62, st, L);
    bookcase(x, r, 274, 414, 112, L); bookcase(x, r, 434, 546, 112, L); bookcase(x, r, 654, 766, 112, L); bookcase(x, r, 786, 926, 112, L);
    x.strokeStyle = shade('#6e5236', L.ambient); x.lineWidth = 6; x.beginPath(); x.moveTo(790, BACK.floor + 22); x.lineTo(826, 120); x.moveTo(832, BACK.floor + 22); x.lineTo(856, 120); x.stroke(); // the ladder to the high shelves
    x.lineWidth = 4; x.beginPath(); for (let i = 1; i < 9; i++) { const k = i / 9; x.moveTo(790 + 36 * k, BACK.floor + 22 - (BACK.floor - 98) * k); x.lineTo(832 + 24 * k, BACK.floor + 22 - (BACK.floor - 98) * k); } x.stroke();
    rug(x, .28, .72, .26, .7, L); candle(x, BACK.x0 + 10, 200, L, .9, true); candle(x, BACK.x1 - 10, 200, L, .9, true);
    const desk = block(x, .74, .94, .3, .4, 50, '#4a3422', L), [dx] = floorAt(.84, .35); openBook(x, dx, desk.top - 8, .8, L); candle(x, dx + 58, desk.top - 34, L, .45); // the scribe's desk
    const t = block(f, .32, .68, .42, .54, 48, '#523a24', L);
    for (const [u, s] of [[.4, 1], [.6, .9]]) openBook(f, floorAt(u, .48)[0], t.top - 10, s, L);
    for (let i = 0; i < 4; i++) { f.fillStyle = shade(SPINES[(i * 3) % SPINES.length], .9 * L.ambient); f.fillRect(floorAt(.5, .48)[0] - 26 + i * 2, t.top - 14 - i * 9, 48 - i * 4, 8); }
    candle(f, floorAt(.345, .48)[0], t.top - 42, L, .5); candle(f, floorAt(.655, .48)[0], t.top - 42, L, .5);
    return {exit: door(x, L, 'Out into the town'), spots: {scribe: [[.84, .24], [.4, .36], [.6, .36]], council: [[.5, .36], [.3, .5]], servant: [[.72, .14], [.16, .16]], visitor: [[.7, .62], [.4, .7], [.56, .76]], guard: [[.1, .34]], lord: [[.5, .14]]}};
  },
  tavern(x, f, r, st, L) {
    windows(x, r, 'tavern', L, [430]); const hearth = hearthOn(x, r, 0, L, st);
    x.fillStyle = shade('#3a281a', .85 * L.ambient); for (const y of [196, 250]) x.fillRect(610, y, 300, 9); // jugs, cups and a row of pewter behind the bar
    for (let i = 0; i < 11; i++) { const px = 624 + i * 26, tall = 16 + r() * 16; x.fillStyle = shade(pickc(r, ['#7a5436', '#8a8f92', '#5c6a5a', '#94703f']), .9 * L.ambient); x.beginPath(); x.ellipse(px, 196 - tall / 2, 8, tall / 2, 0, 0, 7); x.fill(); x.fillRect(px - 4, 196 - tall - 5, 8, 7); x.fillStyle = shade('#8a8f92', .85 * L.ambient); x.fillRect(px - 6, 236, 12, 14); }
    for (let i = 0; i < 3; i++) { const cx = 660 + i * 96, cy = 338; x.fillStyle = shade('#5e4028', .9 * L.ambient); x.beginPath(); x.ellipse(cx, cy, 40, 36, 0, 0, 7); x.fill(); x.strokeStyle = shade(IRON, L.ambient); x.lineWidth = 5; x.stroke(); x.fillStyle = 'rgba(16,10,6,.4)'; for (let k = -3; k < 4; k++) x.fillRect(cx + k * 11, cy - 30, 1.5, 60); x.fillStyle = shade(GOLD, .8 * L.ambient); x.fillRect(cx - 4, cy + 14, 8, 12); } // barrels
    const bar = block(x, .5, .96, .2, .28, 58, '#5a3c24', L); for (const u of [.56, .7, .74, .88]) { const [px] = floorAt(u, .24); x.fillStyle = shade('#a8a49a', .85 * L.ambient); x.fillRect(px - 6, bar.top - 16, 12, 15); x.fillStyle = shade('#e8dcc0', L.ambient); x.fillRect(px - 6, bar.top - 19, 12, 4); } candle(x, floorAt(.64, .24)[0], bar.top - 36, L, .5);
    x.strokeStyle = shade(IRON, .9 * L.ambient); x.lineWidth = 4; x.beginPath(); x.moveTo(600, -10); x.lineTo(600, 118); x.stroke(); x.beginPath(); x.ellipse(600, 126, 58, 12, 0, 0, 7); x.stroke(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; candle(x, 600 + Math.cos(a) * 58, 124 + Math.sin(a) * 12, L, .35); }
    for (const [u0, u1, t0, t1] of [[.14, .38, .42, .5], [.56, .82, .5, .58]]) { // two long tables with benches, bread and ale
      block(x, u0, u1, t0 - .1, t0 - .07, 24, '#4a3220', L); const t = block(f, u0, u1, t0, t1, 46, '#5e4028', L), at = k => floorAt(u0 + (u1 - u0) * k, (t0 + t1) / 2)[0]; candle(f, at(.5), t.top - 40, L, .5);
      for (const k of [.2, .8]) { f.fillStyle = shade('#a8a49a', .85 * L.ambient); f.fillRect(at(k) - 7, t.top - 20, 14, 17); f.fillStyle = shade('#e8dcc0', L.ambient); f.fillRect(at(k) - 7, t.top - 23, 14, 5); } f.fillStyle = shade('#a8763e', L.ambient); f.beginPath(); f.ellipse(at(.33), t.top - 8, 20, 9, 0, 0, 7); f.fill();
    }
    return {exit: door(x, L, 'Out into the town'), hearth, smoky: true, spots: {servant: [[.72, .13], [.86, .13]], council: [[.2, .37], [.32, .37], [.63, .45], [.76, .45]], guard: [[.46, .3], [.1, .3]], visitor: [[.48, .66], [.66, .74], [.36, .76]], lord: [[.7, .45]], scribe: [[.88, .66]]}};
  },
  chapel(x, f, r, st, L) {
    windows(x, r, 'chapel', L, [470, 730]);
    block(x, .4, .6, 0, .08, 40, '#b8b0a0', L); x.fillStyle = shade(GOLD, L.ambient); x.fillRect(592, 210, 16, 80); x.fillRect(572, 230, 56, 12);
    candle(x, 520, 300, L); candle(x, 680, 300, L);
    for (let i = 0; i < 3; i++) { block(f, .2, .44, .36 + i * .16, .4 + i * .16, 30, '#4a3622', L); block(f, .56, .8, .36 + i * .16, .4 + i * .16, 30, '#4a3622', L); }
    return {exit: door(x, L, 'Out into the town'), spots: {servant: [[.5, .14]], council: [[.32, .32], [.68, .32], [.32, .48], [.68, .48]], visitor: [[.32, .64], [.68, .64], [.5, .82]], guard: [[.9, .5]], lord: [[.5, .3]], scribe: [[.84, .3]]}};
  },
  house(x, f, r, st, L) {
    windows(x, r, 'house', L, [760]);
    const hearth = hearthOn(x, r, 0, L, st);
    const t = block(f, .4, .66, .44, .56, 40, '#4e3824', L); block(x, .74, .96, .1, .3, 22, '#6a5440', L);
    candle(f, floorAt(.52, .48)[0], t.top - 40, L, .5);
    return {exit: door(x, L, 'Out into the town'), hearth, smoky: true, spots: {council: [[.44, .4], [.6, .4]], servant: [[.3, .5]], visitor: [[.5, .72], [.7, .66]], guard: [[.2, .6]], lord: [[.52, .38]], scribe: [[.8, .5]]}};
  },
};
export const ROOM_KINDS = Object.freeze(Object.keys(ROOMS));

// Paint a room: background and foreground canvases (at res), the exit's hit rectangle, named spots in room pixels.
export function paintRoom(kind, {style, phase = 'morning', weather = 'clear', seed = kind, res = 1, arms = null, drawArms = null} = {}) {
  const k = ROOMS[kind] ? kind : 'house', L = lightFor(phase, weather), r = rng('room:' + seed);
  ARMS = arms && drawArms ? {arms, draw: drawArms} : null;
  const bg = canvas(ROOM_W * res, ROOM_H * res), fg = canvas(ROOM_W * res, ROOM_H * res), x = bg.getContext('2d'), f = fg.getContext('2d');
  x.scale(res, res); f.scale(res, res);
  x.fillStyle = '#0c0a08'; x.fillRect(0, 0, ROOM_W, ROOM_H);
  walls(x, r, k, style, L); floor(x, r, k, style, L);
  const room = ROOMS[k](x, f, r, style, L);
  haze(x, r, room.smoky);
  grain(x, r);
  // darker corners and a haze under the roof, toward the dark master's depth
  for (const [cx, cy] of [[0, 0], [ROOM_W, 0], [0, ROOM_H], [ROOM_W, ROOM_H]]) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, 420); g.addColorStop(0, 'rgba(4,6,10,.55)'); g.addColorStop(1, 'rgba(4,6,10,0)'); x.fillStyle = g; x.fillRect(cx - 420, cy - 420, 840, 840); }
  const ch = x.createLinearGradient(0, 0, 0, 200); ch.addColorStop(0, 'rgba(120,128,138,.16)'); ch.addColorStop(1, 'rgba(120,128,138,0)'); x.fillStyle = ch; x.fillRect(0, 0, ROOM_W, 200);
  // the slate shadow grade, then a vignette that keeps the eye on the people
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = L.gradeAlpha; x.fillStyle = L.grade; x.fillRect(0, 0, ROOM_W, ROOM_H); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  const v = x.createRadialGradient(ROOM_W / 2, ROOM_H * .55, ROOM_H * .28, ROOM_W / 2, ROOM_H * .55, ROOM_W * .72); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(6,8,12,.6)');
  x.fillStyle = v; x.fillRect(0, 0, ROOM_W, ROOM_H);
  const spots = {}; for (const [role, list] of Object.entries(room.spots)) spots[role] = list.map(([u, t]) => floorAt(u, t));
  ARMS = null;
  return {kind: k, background: bg, foreground: fg, width: ROOM_W, height: ROOM_H, res, exit: room.exit, hearth: room.hearth ?? null, spots, light: L.name};
}

// Which spot each occupant takes: the lord on the dais, office holders and courtiers at the table, guards at the
// walls, servants by the hearth or the horses, a scholar at the desk, everyone else where visitors stand.
export function spotRole(o) {
  const head = o.role ?? o.occupation ?? '', all = [o.role, o.occupation, o.calling, ...professionIds(o)].filter(Boolean).join(' ');
  if (/^(Lord|Holder) of/.test(head)) return 'lord';
  if (/Man-at-arms|soldier|swordsman|Commander|Soldier|Swordsman/.test(all) && !/Protector|Courtier|Steward/.test(head)) return 'guard';
  if (/Steward|Courtier|Councillor|Chancellor|Protector|Marshal|Castellan|Regent|diplomat|Envoy/.test(all)) return 'council';
  if (/scholar|Scholar|Scribe/.test(all)) return 'scribe';
  if (/In service|household|servant|[Ii]nnkeeper|Groom|explorer|artisan|Smith|clergy|Priest/.test(all)) return 'servant';
  return 'visitor';
}
export function assignSpots(room, occupants) {
  const free = Object.fromEntries(Object.entries(room.spots).map(([k, v]) => [k, v.slice()])), order = ['lord', 'council', 'guard', 'servant', 'scribe', 'visitor'], out = [];
  for (const o of occupants) {
    const want = spotRole(o);
    let at = null; for (const k of [want, ...order.filter(k => k !== want)]) if (free[k]?.length) { at = free[k].shift(); break; }
    if (!at) { const n = out.length; at = floorAt(.2 + (n * .17) % .6, .7 + (n % 3) * .08); }
    out.push({id: o.id, at, role: want});
  }
  return out;
}
