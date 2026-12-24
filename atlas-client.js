// Iron Oath interactive atlas client (v0.40). Lazily imported by integration-ui.js when the Map
// page is shown. One persistent MapLibre instance survives the page's full re-render on every
// action (the host element is re-attached), so actions never rebuild the map.
//
// Pure helpers are exported for Node regression tests; browser-only code is inside mountAtlas.

// Matches the raster's open-ocean edge colour so the image has no rectangular seam.
export const SEA = '#16282e'; // dark slate (atlas-paint.js DEEP_SEA)
export function smoothLine(points, rounds = 3) {
  let p = points;
  for (let r = 0; r < rounds && p.length > 2; r++) { const out = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [x0, y0] = p[i], [x1, y1] = p[i + 1]; out.push([x0 * .75 + x1 * .25, y0 * .75 + y1 * .25], [x0 * .25 + x1 * .75, y0 * .25 + y1 * .75]); } out.push(p.at(-1)); p = out; }
  return p;
}
export const ATLAS_EXTENT = [[-18, 12], [18, 12], [18, -12], [-18, -12]];
export const coord = (x, y) => [(x - 150) * .12, (100 - y) * .12];

export function rasterWidthFor(cssWidth, dpr = 1) {
  const px = cssWidth * Math.min(dpr || 1, 2);
  return px <= 900 ? 750 : px <= 1400 ? 1125 : 1500;
}

export function decodeGrid(base64, length) {
  const bin = typeof atob === 'function' ? atob(base64) : Buffer.from(base64, 'base64').toString('binary');
  const out = new Uint8Array(length);
  for (let i = 0; i < length && i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Ranks settlements for the search box: exact > prefix > word prefix > substring; larger places first.
const TYPE_RANK = {kingdom: 0, city: 1, fortress: 2, religious: 3, fiefdom: 4, village: 5};
export function searchPlaces(places, query, limit = 8) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (const p of places) {
    const n = p.name.toLowerCase();
    const score = n === q ? 0 : n.startsWith(q) ? 1 : n.split(/[\s.'’-]+/).some(w => w.startsWith(q)) ? 2 : n.includes(q) ? 3 : -1;
    if (score >= 0) scored.push([score, TYPE_RANK[p.type] ?? 9, p]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].name.localeCompare(b[2].name));
  return scored.slice(0, limit).map(s => s[2]);
}

// Mirrors estates.js prices; the server remains authoritative.
export const PROPERTY_PRICES = {home: 60, farm: 120, shop: 180, estate: 400};

// Contextual actions for a settlement, derived only from data the client already has (/state).
// Each action names the existing server route and payload it calls.
// What a settlement offers depends on where you are, by the server's own record (state.whereabouts). {note} lines are read, not pressed.
const SETTLEMENTS = ['city', 'fiefdom', 'fortress', 'village', 'religious'];
export const enterLabel = type => type === 'fortress' ? 'Explore Castle' : 'Enter settlement';
function standing(place, s, neighbors, here) {
  const at = s.whereabouts, look = {label: 'What is known of ' + place.name, open: 'settlement', place: place.id};
  if (at?.state === 'here' && at.place?.id === place.id) return [{label: enterLabel(place.type), open: 'settlement', place: place.id, explore: true, primary: true}];
  if (at?.state === 'road') return [{note: 'You are on the road to ' + (at.to?.name ?? 'another place') + (at.days ? ', ' + at.days + (at.days === 1 ? ' day' : ' days') + ' to go' : ', arriving today') + '. You can enter a settlement once you arrive.'}, look];
  if (at?.state === 'march') return [{note: 'You are marching to ' + (at.to?.name ?? 'another kingdom') + '. You can enter a settlement once you arrive or make camp there.'}, look];
  if (at?.state === 'captive') return [{note: 'You are held captive and cannot travel.'}, look];
  const where = at?.place?.name ?? at?.region?.name;
  return [{note: 'You are not here.' + (where ? ' You are in ' + where + '.' : '') + (place.region === here || neighbors.has(place.region) ? '' : ' The road there runs through other kingdoms: travel to a neighbouring one first.')}, look];
}
export function settlementActions(place, s) {
  const actions = [];
  if (!s?.actor || !place) return actions;
  const here = s.actor.regionId ?? s.region?.id;
  const adult = (s.actor.age ?? 0) >= 18;
  const neighbors = new Set((s.destinations ?? []).map(d => d.id));
  const at = s.whereabouts, settled = !at || at.state === 'here';
  if (SETTLEMENTS.includes(place.type)) actions.push(...standing(place, s, neighbors, here));
  if (place.type !== 'kingdom' && settled && at?.place?.id !== place.id && (place.region === here || (SETTLEMENTS.includes(place.type) && at && neighbors.has(place.region)))) actions.push({label: 'Travel here…', path: '/personal-travel', body: {destination: place.id}, travel: {to: place.id, name: place.name}});
  if (place.region !== here && neighbors.has(place.region)) {
    if (adult && s.actor.soldiers > 0 && !s.travel) actions.push({label: 'March army to ' + (place.regionName ?? 'this realm') + '…', path: '/march', body: {destination: place.region}, travel: {to: place.region, name: place.regionName ?? 'this realm', mode: 'army'}});
    actions.push({label: 'Send caravan (10 food)', path: '/route', body: {to: place.region, good: 'food', quantity: 10}});
  }
  if (place.region === here && adult && ['village', 'fiefdom'].includes(place.type)) {
    for (const [kind, cost] of Object.entries(PROPERTY_PRICES)) if ((s.actor.gold ?? 0) >= cost) actions.push({label: 'Buy a ' + kind + ' here (' + cost + ' gold)', path: '/property', body: {action: 'buy', place: place.id, kind}});
  }
  if (place.region === here && adult && s.actor.soldiers >= 20) {
    const r = (s.regions ?? []).find(x => x.id === here);
    if (r && r.owner !== s.actor.id) actions.push({label: 'Begin siege of this realm', path: '/siege', body: {tactic: 'standard'}, confirm: 'Begin a siege? This is an act of war and costs provisions daily.'});
  }
  return actions;
}

// Hand-off from the atlas to the military layer: a small, stable call. integration-ui.js turns it into the
// 'io:military-encounter' event (detail {opponent, region, from: 'atlas'}) and opens the Military page,
// where the battle and tactical layers pick it up. The atlas never resolves battles itself.
export function militaryHandoff(item) {
  return {label: 'Prepare to meet ' + (item.commander ? item.commander + '\u2019s army' : 'this army') + '\u2026', open: 'military', opponent: item.actorId, region: item.region ?? null};
}
export function armyActions(item, s) {
  const actions = [];
  if (!s?.actor || item?.kind !== 'army' || item.own || item.stale) return actions;
  const opponent = (s.opponents ?? []).find(o => o.id === item.actorId);
  if (opponent && s.actor.soldiers > 0 && !s.travel) {
    actions.push({label: 'Attack ' + (opponent.name ?? 'this army'), path: '/battle', body: {defender: opponent.id}, confirm: 'Attack this army? Battle uses a daily turn and may cost lives.'});
  }
  return actions;
}

const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
export function describeActivity(item, regionName = id => id) {
  const bound = (to, eta) => to ? ' to ' + regionName(to) + (eta != null ? ' (' + plural(eta, 'day') + ')' : '') : ', bound for a place unknown to you';
  switch (item.kind) {
    case 'army':
      if (item.stale) return (item.commander ? item.commander + '\u2019s ' : 'A ') + item.strength + (item.soldiers ? ' of ' + item.soldiers : '') +
        ' — last reported in ' + regionName(item.region) + ' on day ' + item.reportedDay + ' by your ' + (item.source === 'scout' ? 'scout' : 'agents') + '; it may have moved';
      return (item.own ? 'Your army' : (item.commander ? item.commander + '’s ' : 'A ') + item.strength) +
        (item.own ? ' — ' + item.soldiers + ' soldiers' : '') + (item.relation === 'allied' ? ' (allied)' : '') +
        (item.marching ? (item.sea ? ', at sea' : ', marching') + (item.destination ? ' to ' + regionName(item.destination) + (item.eta != null ? ' (' + plural(item.eta, 'day') + ')' : '') : ', bound for a place unknown to you')
          : item.encamped ? ', encamped' + (item.camp?.place ? ' at ' + item.camp.place : '') + (item.camp?.since != null ? ' since day ' + item.camp.since : '') : ', in ' + regionName(item.region));
    case 'caravan': case 'ship':
      if (item.merchant) return (item.own ? 'Your merchant caravan' : item.shipper ? item.shipper + ' — a caravan' : 'A merchant caravan') + bound(item.to, item.eta);
      return (item.own ? 'Your ' : 'A ') + (item.kind === 'ship' ? 'merchant ship' : 'caravan') + ' carrying ' + (item.quantity ? item.quantity + ' ' : '') + item.good +
        ' from ' + regionName(item.from) + ' to ' + regionName(item.to) + ' — arrives in ' + item.eta + ' day' + (item.eta === 1 ? '' : 's');
    case 'traveller': return (item.own ? (item.paused ? 'You are stopped on the road' : 'You are travelling') : (item.traveller ?? 'A traveller') + ' on the road') + (item.destinationName ? ' to ' + item.destinationName + (item.eta != null ? ' (' + plural(item.eta, 'day') + ')' : '') : '');
    case 'column': return (item.own ? 'Reinforcements for you' : 'A column of reinforcements') + ' — a ' + item.strength + (item.soldiers ? ' of ' + item.soldiers : '') + (item.sender ? ' sent by ' + item.sender : '') + bound(item.to, item.eta);
    case 'fleet': return (item.own ? 'Your fleet' : (item.owner ? item.owner + '’s ' : 'A ') + item.strength) + (item.own ? ' of ' + plural(item.ships, 'ship') : '') + (item.admiral ? ', admiral ' + item.admiral : '') +
      (item.sailing ? ', under sail' + (item.to ? ' to ' + regionName(item.to) + (item.eta != null ? ' (' + plural(item.eta, 'day') + ')' : '') : '') : ', in port in ' + regionName(item.region));
    case 'siege': return 'Siege of ' + regionName(item.region) + (item.besieger ? ' by ' + item.besieger : '') + ' — ' + Math.round(item.progress * 100) + '% toward breach';
    case 'campaign': return (item.type === 'rebellion' ? 'Rebellion' : item.type === 'defense' ? 'Regional defense' : 'Campaign') + ' in ' + regionName(item.region) + ' (' + item.status + ')' + (item.leader ? ' led by ' + item.leader : '');
    case 'weather': return item.condition + ' over ' + regionName(item.region);
    default: return item.kind;
  }
}

// Where a moving party is at a given moment: along today's leg of its real route, by the real time between
// the start of this world day (t0) and the next (t1). Parties without motion stay where the server put them.
export function motionPoint(item, nowMs) {
  const m = item?.motion, seg = m?.segment;
  if (!m || !Array.isArray(seg) || seg.length < 2 || !(m.t1 > m.t0)) return item?.position;
  const f = Math.max(0, Math.min(1, (nowMs - m.t0) / (m.t1 - m.t0)));
  const lengths = seg.slice(1).map((c, i) => Math.hypot(c[0] - seg[i][0], c[1] - seg[i][1])), total = lengths.reduce((a, b) => a + b, 0);
  let left = total * f;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) { const u = lengths[i] ? Math.min(1, left / lengths[i]) : 0; return [seg[i][0] + (seg[i + 1][0] - seg[i][0]) * u, seg[i][1] + (seg[i + 1][1] - seg[i][1]) * u]; }
    left -= lengths[i];
  }
  return seg.at(-1);
}

// Stacking order of movers that share a spot: your own forces, then allies, armies and fleets, convoys and
// travellers, sieges and campaigns, weather; stale sightings lowest. Higher is drawn on top (and tapped first).
export function moverLayer(item) {
  if (item.stale) return 1;
  const base = {army: 7, column: 6, fleet: 6, caravan: 5, ship: 5, traveller: 5, siege: 4, campaign: 4, weather: 2}[item.kind] ?? 3;
  return base + (item.own ? 20 : item.relation === 'allied' ? 10 : 0);
}
// Seasonal ground (atlas-season.js codes) as RGBA pixels, with a little grain so it reads as painted.
export const GROUND_RGBA = Object.freeze({1: [246, 247, 250, 150], 2: [238, 242, 247, 150], 3: [96, 72, 44, 92], 4: [216, 172, 92, 70], 5: [222, 226, 228, 105], 6: [226, 234, 242, 58]});
// Seasonal wash over the rest of the land (code 7), from the in-game date: fresh spring green, high-summer
// gold, autumn russet; winter is already painted by frost and snow.
export const SEASON_WASH = Object.freeze({spring: [126, 172, 84, 30], summer: [226, 184, 92, 34], autumn: [176, 98, 46, 46]});
export function seasonPixels(codes, cols, rows, season = null) {
  const px = new Uint8ClampedArray(cols * rows * 4), wash = SEASON_WASH[season];
  for (let k = 0; k < cols * rows && k < codes.length; k++) {
    const c = codes[k] === 7 ? wash : GROUND_RGBA[codes[k]]; if (!c) continue;
    let n = Math.imul(k, 2654435761) >>> 0; n = ((n ^ (n >>> 15)) >>> 0) % 1000 / 1000;
    const speckle = codes[k] === 3 ? (n < .55 ? 1 : .25) : .8 + n * .4;
    px[k * 4] = c[0]; px[k * 4 + 1] = c[1]; px[k * 4 + 2] = c[2]; px[k * 4 + 3] = Math.min(255, c[3] * speckle);
  }
  return px;
}
// Cinematic ground and weather (lane #31): the same server codes (atlas-season.js: the season's snowline and each
// observed region's live weather), drawn `scale` times finer than the grid so nothing reads as square cells.
// Class edges are blended between cells and warped by smooth noise (organic, never a staircase). Snow follows the
// relief: `light` is the luminance of the painted terrain under each pixel (its baked hillshade from the canonical
// heights), so snow lies white on sunlit slopes, blue-grey in shadow, and reaches down the lit ridges first.
// Weather goes on a separate veil (rain hatching where the server reports rain or storm, a fog veil, falling
// snow) that the atlas fades out at close zoom. Display only: no code, region or coordinate is changed.
function vnoise(x, y) {
  const h = (a, b) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + 19373; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v;
}
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export const WEATHER_VEIL = Object.freeze({rain: [200, 212, 224], fog: [214, 220, 222], snow: [246, 248, 252]});
// Coverage of one code per grid cell, box-blurred `r` cells (three passes, near-Gaussian) so region-wide weather
// shades off over a few leagues instead of ending on the territory grid.
function coverage(codes, cols, rows, match, r) {
  let g = new Float32Array(cols * rows); for (let k = 0; k < g.length; k++) g[k] = match(codes[k]) ? 1 : 0;
  if (!r) return g;
  const t = new Float32Array(g.length), n = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < rows; j++) { let s = 0; for (let i = -r; i <= r; i++) s += g[j * cols + Math.max(0, Math.min(cols - 1, i))];
      for (let i = 0; i < cols; i++) { t[j * cols + i] = s / n; s += g[j * cols + Math.min(cols - 1, i + r + 1)] - g[j * cols + Math.max(0, i - r)]; } }
    for (let i = 0; i < cols; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[Math.max(0, Math.min(rows - 1, j)) * cols + i];
      for (let j = 0; j < rows; j++) { g[j * cols + i] = s / n; s += t[Math.min(rows - 1, j + r + 1) * cols + i] - t[Math.max(0, j - r) * cols + i]; } }
  }
  return g;
}
// The class coverages of one grid (sharp: land, snow caps, the seasonal wash; soft: region-wide weather).
export function groundPrep(codes, cols, rows) {
  const L = coverage(codes, cols, rows, c => c > 0, 0), CAP = coverage(codes, cols, rows, c => c === 1, 1), WASH = coverage(codes, cols, rows, c => c === 7, 0);
  const SNOW = coverage(codes, cols, rows, c => c === 2, 2), MUD = coverage(codes, cols, rows, c => c === 3, 2), DRY = coverage(codes, cols, rows, c => c === 4, 2), FOG = coverage(codes, cols, rows, c => c === 5, 3), FROST = coverage(codes, cols, rows, c => c === 6, 2);
  const busy = new Uint8Array(cols * rows); for (let k = 0; k < busy.length; k++) busy[k] = (CAP[k] || SNOW[k] > .002 || MUD[k] > .002 || DRY[k] > .002 || FOG[k] > .002 || FROST[k] > .002 || (L[k] && !WASH[k])) ? 1 : 0;
  return {L, CAP, WASH, SNOW, MUD, DRY, FOG, FROST, busy};
}
// `out` (buffers and prep) and `from`/`to` (output rows) let the caller draw it a band at a time in idle time.
export function groundPixels(codes, cols, rows, season = null, {scale = 3, light = null, out = null, from = 0, to = rows * scale} = {}) {
  const W = cols * scale, H = rows * scale, ground = out?.ground ?? new Uint8ClampedArray(W * H * 4), veil = out?.veil ?? new Uint8ClampedArray(W * H * 4);
  const wash = SEASON_WASH[season];
  const {L, CAP, WASH, SNOW, MUD, DRY, FOG, FROST, busy} = out?.prep ?? groundPrep(codes, cols, rows);
  const idx = (i, j) => (j < 0 ? 0 : j >= rows ? rows - 1 : j) * cols + (i < 0 ? 0 : i >= cols ? cols - 1 : i);
  const bil = (g, a0, b0, fu, fv) => (g[idx(a0, b0)] * (1 - fu) + g[idx(a0 + 1, b0)] * fu) * (1 - fv) + (g[idx(a0, b0 + 1)] * (1 - fu) + g[idx(a0 + 1, b0 + 1)] * fu) * fv;
  // "over" compositing into a non-premultiplied RGBA buffer
  const over = (buf, k, c, a) => { if (a <= .004) return; a = Math.min(1, a); const A = buf[k + 3] / 255, o = A + a * (1 - A);
    for (let q = 0; q < 3; q++) buf[k + q] = (c[q] * a + buf[k + q] * A * (1 - a)) / o; buf[k + 3] = o * 255; };
  for (let Y = from; Y < Math.min(H, to); Y++) for (let X = 0; X < W; X++) {
    const u = (X + .5) / scale, v = (Y + .5) / scale, i0 = Math.floor(u - .5), j0 = Math.floor(v - .5);
    const k00 = idx(i0, j0), k10 = idx(i0 + 1, j0), k01 = idx(i0, j0 + 1), k11 = idx(i0 + 1, j0 + 1);
    if (!(L[k00] || L[k10] || L[k01] || L[k11])) continue; // open sea
    const k = (Y * W + X) * 4;
    if (!(busy[k00] | busy[k10] | busy[k01] | busy[k11])) { if (wash) { ground[k] = wash[0]; ground[k + 1] = wash[1]; ground[k + 2] = wash[2]; ground[k + 3] = wash[3]; } continue; }
    // organic edges: look the grids up through a smooth warp
    const wu = u + (vnoise(u / 3.1, v / 3.1) - .5) * 1.5 + (vnoise(u * .9 + 7, v * .9) - .5) * .55, wv = v + (vnoise(u / 3.1 + 19, v / 3.1 - 5) - .5) * 1.5 + (vnoise(u * .9 - 3, v * .9 + 11) - .5) * .55;
    const a0 = Math.floor(wu - .5), b0 = Math.floor(wv - .5), fu = wu - .5 - a0, fv = wv - .5 - b0;
    const land = bil(L, a0, b0, fu, fv); if (land <= 0) continue;
    const lum = light ? Math.max(0, Math.min(1, (light[Y * W + X] - 48) / 112)) : .45 + (vnoise(u * 1.3, v * 1.3) - .5) * .5, t = Math.pow(lum, .8);
    const snowColour = [130 + 116 * t, 142 + 105 * t, 162 + 88 * t];
    if (wash) over(ground, k, wash, bil(WASH, a0, b0, fu, fv) * wash[3] / 255);
    const cap = bil(CAP, a0, b0, fu, fv);
    if (cap > 0) { // snow caps follow the relief: white on lit slopes, blue-grey in shadow, a ragged edge down the ridges
      const s = cap + (lum - .5) * .75 + (vnoise(u * 1.7 + 41, v * 1.7) - .5) * .4 + (vnoise(u * 5, v * 5) - .5) * .16;
      over(ground, k, snowColour, smooth(.4, .78, s) * (light ? .74 : .6));
    }
    const snow = bil(SNOW, a0, b0, fu, fv), mud = bil(MUD, a0, b0, fu, fv), dry = bil(DRY, a0, b0, fu, fv), fog = bil(FOG, a0, b0, fu, fv), frost = bil(FROST, a0, b0, fu, fv);
    if (snow > 0) over(ground, k, snowColour, snow * (.22 + .34 * smooth(.3, .8, lum + (vnoise(u * 2.3, v * 2.3 + 3) - .5) * .5))); // fresh snowfall: a dusting that settles on the lit ground first
    if (mud > 0) over(ground, k, [92, 70, 44], mud * (.1 + .18 * smooth(.45, .78, vnoise(u * 1.3 + 3, v * 1.3)))); // mud in patches, not cells
    if (dry > 0) over(ground, k, [214, 170, 92], dry * (.16 + .14 * vnoise(u * 2.2, v * 2.2 + 8)));
    if (frost > 0) over(ground, k, [226, 234, 242], frost * (.12 + .16 * lum));
    // weather veil
    if (mud > 0) { // rain: thin slanted streaks broken into dashes, in canvas pixels so they stay fine at the kingdom zoom
      const s = X - Y * .32, band = s / 7, f = band - Math.floor(band), dash = vnoise(Math.floor(band) * 1.7, Y / 5.5);
      if (f < .2) over(veil, k, WEATHER_VEIL.rain, mud * .42 * smooth(.42, .6, dash));
    }
    if (fog > 0) over(veil, k, WEATHER_VEIL.fog, fog * (.16 + .34 * smooth(.2, .9, vnoise(u / 2.6, v / 2.6) * .65 + vnoise(u / .9 + 5, v / .9) * .35)));
    if (snow > 0) { let n = Math.imul(X, 2654435761) ^ Math.imul(Y, 40503); n = ((n ^ (n >>> 15)) >>> 0) % 1000; over(veil, k, WEATHER_VEIL.snow, snow * (n < 12 ? .7 : .06)); }
    if (light?.sea?.[Y * W + X]) { ground[k + 3] = 0; veil[k + 3] = 0; } // the painted coastline, when we have it
    else if (land < 1) { ground[k + 3] *= land; veil[k + 3] *= land; } // feather into the sea
  }
  return {width: W, height: H, ground, veil};
}
// Bands are relative to the zoom that fits the whole continent on this screen (phones fit lower than desktops).
// Importance of each settlement for the zoom hierarchy (visibility only: nothing is moved or removed).
// 0 the kingdom's capital (the city nearest the realm's heart); 1 a landmark (the three provincial seats of each
// realm farthest from its capital, so the continent reads evenly, and garrisoned castles); 2 a provincial seat (the city nearest the middle
// of its province); 3 other cities and fortresses; 4 abbeys and estates; 5 villages. Pure, tested in Node.
export function settlementRanks(settlements = [], kingdoms = []) {
  const rank = new Map(), pos = q => [q.mapX ?? q.x, q.mapY ?? q.y], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const base = {city: 3, fortress: 3, religious: 4, fiefdom: 4, village: 5};
  // a castle with a governor or commander is a seat of power: a landmark at every zoom
  for (const q of settlements) rank.set(q.id, q.garrisoned && q.type === 'fortress' ? 1 : base[q.type] ?? 5);
  const cities = settlements.filter(q => q.type === 'city'), byRegion = new Map(), byProvince = new Map();
  for (const q of cities) {
    const m = /^(region-\d+)(-p\d+)?/.exec(q.id); if (!m) continue;
    (byRegion.get(m[1]) ?? byRegion.set(m[1], []).get(m[1])).push(q);
    if (m[2]) (byProvince.get(m[1] + m[2]) ?? byProvince.set(m[1] + m[2], []).get(m[1] + m[2])).push(q);
  }
  const mean = list => list.reduce((a, q) => [a[0] + pos(q)[0] / list.length, a[1] + pos(q)[1] / list.length], [0, 0]);
  const nearest = (list, c) => list.reduce((best, q) => !best || d(pos(q), c) < d(pos(best), c) || (d(pos(q), c) === d(pos(best), c) && q.id < best.id) ? q : best, null);
  const seats = new Map();
  for (const [prov, list] of byProvince) { const q = nearest(list, mean(list)); rank.set(q.id, 2); const r = prov.replace(/-p\d+$/, ''); (seats.get(r) ?? seats.set(r, []).get(r)).push(q); }
  for (const [region, list] of byRegion) {
    const k = kingdoms.find(p => p.id === region), cap = nearest(list, k ? [k.x, k.y] : mean(list)); rank.set(cap.id, 0);
    (seats.get(region) ?? []).filter(q => q !== cap).sort((a, b) => d(pos(b), pos(cap)) - d(pos(a), pos(cap)) || (a.id < b.id ? -1 : 1)).slice(0, 3).forEach(q => rank.set(q.id, 1));
  }
  return rank;
}
// Zoom (relative to the continent-fit zoom) at which each rank appears.
export const RANK_ZOOM = Object.freeze([-9, -9, 1, 1.8, 2.8, 3.4]);
export const rankVisible = (rank, z, base = 2.3) => z - base >= (RANK_ZOOM[rank] ?? 9);
// Grounded landmarks (task #7): the Westmark/Ashford architecture kit's SUMMER building sprites (baked sprites of
// rendered 3D art, not live meshes), approved for atlas landmarks in iron-oath-dev-mailbox#7 comment 7893372268
// and recorded in the kit manifest's approvedUses. Only realms whose style the kit has; others keep their glyphs.
export const LANDMARK_USE = 'atlas-landmarks: summer variants';
// By settlement kind: castles get the keep (Ashford's summer kit has none, so its castles keep the castle glyph),
// towns the hall, estates the hall, abbeys the chapel, villages the houses.
export const LANDMARK_KINDS = Object.freeze({Westmark: {city: 'hall', fortress: 'keep', religious: 'chapel', fiefdom: 'hall', houses: 8}, Ashford: {city: 'hall', fortress: null, religious: 'chapel', fiefdom: 'hall', houses: 3}});
// Display width (px at icon-size 1) for each kind; the sprite is scaled to it.
export const LANDMARK_WIDTH = Object.freeze({keep: 74, hall: 60, chapel: 46, house: 30, town: 112});
// What a settlement is drawn with (Rowan's review, item 4): a city is its hall among houses (a cluster), an estate
// a lone hall, a fortress its keep, an abbey its chapel, a village one house. Offsets are in hall widths from the
// hall's footprint centre (x right, y down on the sprite). Approved kit sprites only; null keeps the glyph.
export function landmarkPlan(q, style) {
  const main = landmarkSprite(q, style); if (!main) return null;
  if (q.type !== 'city') return [{key: main, at: [0, 0]}];
  const k = LANDMARK_KINDS[style], house = n => 'baked:' + style + ':house:' + (n % k.houses) + ':summer';
  let h = 0; for (const ch of String(q.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [{key: main, at: [0, 0]}, {key: house(h), at: [-.5, -.2]}, {key: house(h + 1), at: [.48, -.24]}, {key: house(h + 2), at: [.56, .12]}, {key: house(h + 3), at: [-.44, .16]}];
}
// The ground point under the middle of a kit sprite's footprint, in 1x sprite pixels. The manifest anchor is the
// footprint-corner cell (column 0, row 0); the iso projection steps half a tile across and down per cell.
export function footprintCentre(sp, projection = {tileWidth: 64, tileHeight: 32}) {
  const res = sp.res ?? 1, [fx, fy] = sp.footprint ?? [0, 0], tw = projection?.tileWidth ?? 64, th = projection?.tileHeight ?? 32;
  return [sp.anchor[0] / res + (fx - fy) * tw / 4, sp.anchor[1] / res + (fx + fy) * th / 4];
}
export function landmarkSprite(q, style) {
  const k = LANDMARK_KINDS[style]; if (!k || !q) return null;
  let kind = q.type === 'village' ? 'house' : k[q.type];
  if (!kind) return null;
  let variant = 0;
  if (kind === 'house') { let h = 0; for (const ch of String(q.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; variant = h % k.houses; }
  return 'baked:' + style + ':' + kind + ':' + variant + ':summer';
}
// The canonical relief is ~3 km on a ~4,000 km continent: stored x7 (atlas-dem.js, lowlands compressed) and
// exaggerated here so the ranges stand up at regional tilt without lowland bumps burying markers.
export const TERRAIN_EXAGGERATION = 7;
// The atlas's one sun (server: atlas-relief.js SUN; a test keeps them equal): west-north-west, low enough for the
// ranges to cast shadows. The hillshade, the settlement contact shadows and the baked paint all use it.
export const ATLAS_SUN = Object.freeze({azimuth: 300, altitude: 25});
export const SHADOW_VECTOR = Object.freeze([-Math.sin(ATLAS_SUN.azimuth * Math.PI / 180), Math.cos(ATLAS_SUN.azimuth * Math.PI / 180)]); // east, south
// Aerial perspective at the pitched regional camera (Rowan's review, item 3): the far distance hazes into a cool,
// pale fog while the foreground keeps its contrast under a faint warm-dark lift. Strength follows the pitch.
export function depthHaze(pitch = 0) {
  const t = Math.max(0, Math.min(1, (pitch - 15) / 35));
  return {fogGroundBlend: +(.62 - .3 * t).toFixed(3), foreground: +(.34 * t).toFixed(3), far: +(.5 * t).toFixed(3)};
}
// Atlas markers stay fully opaque on 3D terrain. MapLibre's own covered-marker check reads the terrain depth
// buffer back from the GPU (gl.readPixels) for every marker on every move, which stalled panning to ~1 fps in
// the living-atlas tour; ours are placed and hidden by our own label logic instead.
export function opaqueOnTerrain(marker) { marker._updateOpacity = () => { const el = marker.getElement(); if (el.style.opacity !== '1') el.style.opacity = '1'; }; return marker; }
// A software WebGL rasteriser (SwiftShader, llvmpipe, Microsoft Basic Render) draws 3D terrain at ~1 fps: such
// players get the hillshaded flat atlas instead (?terrain=1 forces 3D).
export const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;
export function softwareRenderer(map) {
  try { const gl = map.painter?.context?.gl, d = gl?.getExtension('WEBGL_debug_renderer_info'); const r = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER); return SOFTWARE_GL.test(String(r ?? '')); } catch { return false; }
}
export function zoomBand(z, base = 2.3) { return z < base + 1 ? 'continent' : z < base + 3.5 ? 'region' : 'local'; }
export const ZOOM_BAND_LABEL = {continent: 'Continent', region: 'Kingdoms', local: 'Local'};

// ---- Label placement (atlas round 2): zoom-gated tiers, priority order and variable anchors ----------
// Settlement names appear by tier as you zoom in, relative to the zoom that fits the continent on this screen;
// phones wait a little longer so a 390 px screen is never crowded.
export const LABEL_TIERS = Object.freeze({city: 2.6, fortress: 3, religious: 3.5, fiefdom: 3.5, village: 4.2});
export function labelTier(type, z, base = 2.3, phone = false) {
  const need = LABEL_TIERS[type]; if (need == null) return false;
  return z - base >= need + (phone ? .6 : 0);
}
export const LABEL_SIDES = Object.freeze(['bottom', 'right', 'left', 'top']);
// The screen box of a label of size w x h placed on one side of its anchor point (x, y), `gap` px away.
export function labelBox({x, y, w, h}, side, gap = 8) {
  switch (side) {
    case 'top': return {l: x - w / 2, t: y - gap - h, r: x + w / 2, b: y - gap};
    case 'right': return {l: x + gap, t: y - h / 2, r: x + gap + w, b: y + h / 2};
    case 'left': return {l: x - gap - w, t: y - h / 2, r: x - gap, b: y + h / 2};
    case 'center': return {l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2};
    default: return {l: x - w / 2, t: y + gap, r: x + w / 2, b: y + gap + h};
  }
}
export const boxesOverlap = (a, b, pad = 0) => a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
// Greedy placement, most important first (lower priority value wins; ids break ties): each label takes the
// first side that stays inside the view and clear of the obstacles (map controls, movers) and of labels
// already placed; a label with no free side is hidden. Pure, so it is tested in Node.
//   cands: [{id, x, y, w, h, priority, sides?, gap?}]  ->  Map(id -> {side, box} | null)
export function placeLabels(cands, {width, height, obstacles = [], pad = 2, edge = 3} = {}) {
  const taken = obstacles.slice(), out = new Map();
  const order = [...cands].sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const c of order) {
    let pick = null;
    for (const [dx, dy] of c.shifts ?? [[0, 0]]) { // optional nudges of the anchor itself (realm names), nearest first
      for (const side of c.sides ?? LABEL_SIDES) {
        const box = labelBox({...c, x: c.x + dx, y: c.y + dy}, side, c.gap ?? 8);
        if (box.l < edge || box.t < edge || box.r > width - edge || box.b > height - edge) continue;
        if (taken.some(o => boxesOverlap(o, box, pad))) continue;
        pick = {side, box, ...(dx || dy ? {shift: [dx, dy]} : {})}; break;
      }
      if (pick) break;
    }
    out.set(c.id, pick);
    if (pick) taken.push(pick.box);
  }
  return out;
}
// Settlement-name priority (lane #31 follow-up): the place you selected first, then the capitals near you and near
// the middle of the view, then by type and rank. Collision decides the rest; nothing is suppressed by type.
export function namePriority(type, order = 0, {selected = false, key = false} = {}) {
  return selected ? -2e6 : key ? -1e6 + order : (TYPE_RANK[type] ?? 9) * 1000 + order;
}
// Glyph keep-out (half size), collision padding and label gap: a name must clear other glyphs but never its own,
// so the gap always exceeds the keep-out plus padding. A phone continent view spaces names further apart.
export function nameSpacing(compact, phone, band = 'region') {
  const half = compact ? 7 : 4, pad = compact ? 4 : phone && band !== 'local' ? 3 : 2; // local zoom packs names as on a desktop
  return {half, pad, gap: compact ? half + pad + 2 : 8};
}
// A name needs its glyph to have survived glyph collision at the continent and kingdom zooms (that is what thins
// them out); at local zoom nothing is crowded, so every place with room for its name is named.
export const nameNeedsGlyph = band => band !== 'local';
// The places that must stay legible: of the highest rank in view (capitals at the continent), the nearest to you and
// the nearest to the middle of the view (screen px).
export function keyCapitals(cands, {self = null, centre = null} = {}) {
  const top = Math.min(...cands.map(c => c.rank ?? 9)), caps = cands.filter(c => (c.rank ?? 9) === top), out = new Set(); // the capitals, or the chief places in a closer view
  for (const p of [self, centre]) { if (!p) continue; let best = null, bd = Infinity; for (const c of caps) { const d = Math.hypot(c.x - p[0], c.y - p[1]); if (d < bd) { bd = d; best = c; } } if (best) out.add(best.id); }
  return out;
}
// Realm names: centred, else nudged below, above or to either side of the heartland (never dropped for a control).
export const REALM_LABEL_SIDES = Object.freeze(['center', 'bottom', 'top', 'right', 'left']);
// ...and if a control covers the whole heartland (the HUD over Yamamah on a desktop), the name walks away from it,
// nearest first, up to about one label width and three lines.
export function realmShifts(w, h) {
  const out = [[0, 0]];
  for (const k of [1, 2, 3]) for (const [dx, dy] of [[0, 1.4 * h * k], [w * .4 * k, 0], [0, -1.4 * h * k], [-w * .4 * k, 0], [w * .4 * k, 1.4 * h * k], [-w * .4 * k, 1.4 * h * k]]) out.push([Math.round(dx), Math.round(dy)]);
  return out;
}
// Marker offset (anchor 'center') that puts a w x h label on the chosen side of its point.
export function labelOffset(side, w, h, gap = 8) {
  return side === 'top' ? [0, -(gap + h / 2)] : side === 'right' ? [gap + w / 2, 0] : side === 'left' ? [-(gap + w / 2), 0] : side === 'center' ? [0, 0] : [0, gap + h / 2];
}

// A small heater shield in the bearer's tinctures and division (appearance.js heraldryOf).
export function shieldSvg(arms, fallback = '#6b5a44', x = 6, y = 2, w = 20) {
  const f = arms?.field ?? fallback, o = arms?.other ?? '#e8e4d8', h = w * 1.3, d = arms?.division ?? 'plain';
  const clip = 'io-sh-' + Math.round(x * 7 + y * 13 + w) + '-' + (f + o + d).replace(/[^a-z0-9]/gi, '');
  const P = `M${x} ${y}h${w}v${h * .55}q0 ${h * .3} -${w / 2} ${h * .45}q-${w / 2} -${h * .15} -${w / 2} -${h * .45}Z`;
  const part = {
    'per-pale': `<rect x="${x + w / 2}" y="${y}" width="${w / 2}" height="${h}"/>`, 'per-fess': `<rect x="${x}" y="${y + h / 2}" width="${w}" height="${h}"/>`,
    'per-bend': `<path d="M${x} ${y}L${x + w} ${y + h}H${x}Z"/>`, quarterly: `<rect x="${x + w / 2}" y="${y}" width="${w / 2}" height="${h / 2}"/><rect x="${x}" y="${y + h / 2}" width="${w / 2}" height="${h / 2}"/>`,
    chevron: `<path d="M${x} ${y + h * .8}L${x + w / 2} ${y + h * .35}L${x + w} ${y + h * .8}V${y + h * .55}L${x + w / 2} ${y + h * .1}L${x} ${y + h * .55}Z"/>`,
    fess: `<rect x="${x}" y="${y + h * .36}" width="${w}" height="${h * .22}"/>`, pale: `<rect x="${x + w * .38}" y="${y}" width="${w * .24}" height="${h}"/>`,
    saltire: `<path d="M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}" stroke="${o}" stroke-width="${w * .18}"/>`,
    cross: `<rect x="${x + w * .4}" y="${y}" width="${w * .2}" height="${h}"/><rect x="${x}" y="${y + h * .32}" width="${w}" height="${h * .18}"/>`}[d] ?? '';
  return `<defs><clipPath id="${clip}"><path d="${P}"/></clipPath></defs><path d="${P}" fill="${f}"/><g clip-path="url(#${clip})" fill="${o}">${part}</g><path d="${P}" fill="none" stroke="#2b2117" stroke-width="1.8"/>`;
}

// ---------------------------------------------------------------------------------------------
const ART = {
  caravan: '<path d="M3 21h20v-9H9l-6 9m20-4h9l5-7 5 3-3 8h-7M9 21v5m25-5v5" fill="#aa8051" stroke="#493523"/><circle cx="9" cy="24" r="4" fill="#47382a"/><circle cx="21" cy="24" r="4" fill="#47382a"/>',
  ship: '<path d="M3 22h38l-8 8H12Z" fill="#755039"/><path d="M22 3v19M23 4l13 15H23ZM20 6L9 19h11Z" fill="#e5d5ae" stroke="#705b42"/>',
  siege: '<path d="M3 29L12 14l9 15ZM23 29l9-15 9 15Z" fill="#b29a72" stroke="#513e2d"/><path d="M18 25l5-13 4 9 3-5 3 13Z" fill="#db7136"/><path class="atlasSmoke" d="M24 14Q13 8 24 3Q35-2 30-8" fill="none" stroke="#655e57" stroke-width="5" opacity=".65"/>',
  weather: '<path d="M6 17Q1 9 12 9Q15 0 25 7Q39 4 40 17Z" fill="#c8d0d0" stroke="#78888a"/>',
  campaign: '<path d="M12 30V2" stroke="#3a2c1f" stroke-width="3"/><path d="M13 3h22l-6 7 6 7H13Z" fill="#8f2f24" stroke="#3a2c1f"/>',
};
// Army marker: the commander's shield (or the realm colour), spears for its size band, a tent when encamped.
function armyArt(item, color) {
  const s = {band: 1, company: 2, host: 3, 'great host': 4}[item.strength] ?? 1;
  const spears = Array.from({length: s}, (_, i) => `<path d="M${30 + i * 3} 30V${6 + i}" stroke="#3a2c1f" stroke-width="1.6"/><path d="M${28.5 + i * 3} ${8 + i}l1.5-4 1.5 4Z" fill="#d9d2c0"/>`).join('');
  const tent = item.encamped ? '<path d="M-2 30L8 16l10 14Z" fill="#d8c79f" stroke="#4a3a28" stroke-width="1.4"/><path d="M8 16v14" stroke="#4a3a28"/>' : '';
  const shield = item.arms ? shieldSvg(item.arms, color) : `<path d="M6 2h20v18l-10 8-10-8Z" fill="${color}" stroke="#2b2117" stroke-width="2"/><path d="M11 8l5 9 5-9" fill="none" stroke="#f2e4bf" stroke-width="2"/>`;
  return tent + shield + spears;
}
const EXTRA_ART = {
  traveller: '<circle cx="20" cy="6" r="4" fill="#d9b48a" stroke="#3a2c1f"/><path d="M14 30l3-12h6l3 12M20 18v-6M24 14l6 16" fill="#7a5b3c" stroke="#3a2c1f" stroke-width="1.6"/>',
  fleet: '<path d="M1 24h26l-6 6H6Z" fill="#5b3c2a"/><path d="M14 6v18M15 7l9 13h-9ZM13 9l-7 11h7Z" fill="#efe3c2" stroke="#5f4b36"/><path d="M17 26h24l-5 5H21Z" fill="#6d4a33"/><path d="M29 10v16M30 11l8 12h-8Z" fill="#e5d5ae" stroke="#5f4b36"/>',
};
function activityArt(item) {
  if (item.kind === 'army') return armyArt(item, item.own ? '#c9a24a' : item.color);
  if (item.kind === 'column') return armyArt({...item, encamped: false}, item.color ?? '#6b5a44') + '<path d="M2 26h12" stroke="#f2e4bf" stroke-width="2" stroke-dasharray="2 2"/>';
  if (item.kind === 'fleet') return EXTRA_ART.fleet + (item.arms ? shieldSvg(item.arms, item.color, 30, -8, 11) : '');
  return EXTRA_ART[item.kind] ?? ART[item.kind] ?? '';
}
// Pictorial settlement glyphs (task #7): small castle and town drawings in stone, timber and red roof tiles,
// inked outline over a parchment halo so they read on any terrain. Drawn at 2x (64 px) for crisp scaling.
export const SETTLEMENT_GLYPHS = Object.freeze(['city', 'fortress', 'fiefdom', 'religious', 'village']);
// Settlement models that change with scale (lane #31): every type has a far and a near drawing, and the atlas swaps
// them at a zoom relative to the continent-fit zoom: a hamlet dot becomes a cluster of houses, an estate mark its
// hall, a chapel mark a church, a walled town a full city with towers and spires, a lone keep a castle.
// Regional architecture is hinted by WHERE a place stands (the kingdom's building tradition in regional-styles.js:
// roof material and colour, wall colour, roof form, defences), never by who lives there or their ancestry.
export const GLYPH_TIERS = Object.freeze({village: 4.2, fiefdom: 3.8, religious: 3.6, city: 2.6, fortress: 2.6}); // near drawing from base + this
// Building tradition per kingdom, the first colour of each palette in regional-styles.js (tests keep them equal).
export const GLYPH_STYLE = Object.freeze({
  Ashford: {roof: '#9c4a32', roof2: '#b8975a', wall: '#efe6d2', stone: '#a89f8f', form: 'pitched', defence: 'stone'},
  Yamamah: {roof: '#d9b98a', roof2: '#c8a978', wall: '#d9b98a', stone: '#c8a978', trim: '#5a3e26', form: 'flat', defence: 'mudbrick'}, // trim: its timber, for parapets on sand
  Northreach: {roof: '#3e444c', roof2: '#4a3a2c', wall: '#2a2420', stone: '#7d7f80', form: 'steep', defence: 'fieldstone'},
  Valewood: {roof: '#5a5a3a', roof2: '#8a7a4a', wall: '#5a4430', stone: '#8a8676', form: 'pitched', defence: 'palisade'},
  Dunmere: {roof: '#8a7c50', roof2: '#9a8a5a', wall: '#cfc4a6', stone: '#8a8878', form: 'low', defence: 'palisade'},
  Westmark: {roof: '#4a5260', roof2: '#a8946a', wall: '#f2f0ea', stone: '#8a8c8c', form: 'pitched', defence: 'stone'},
});
export const glyphId = (type, tier, style) => 'g-' + type + '-' + tier + '-' + style;
// The drawing as plain shapes (64 x 64, ground line near y 54), so it is testable without a canvas.
export function glyphShapes(type, tier, style = 'Ashford') {
  const K = GLYPH_STYLE[style] ?? GLYPH_STYLE.Ashford, out = [], DOOR = '#3a2a1a';
  const rect = (x, y, w, h, fill) => out.push({k: 'poly', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill});
  const poly = (pts, fill) => out.push({k: 'poly', pts, fill});
  const dot = (x, y, r, fill) => out.push({k: 'dot', x, y, r, fill});
  // one house in the kingdom's tradition: flat roofs with a parapet in Yamamah, steep in Northreach, low reed eaves in Dunmere
  const house = (x, y, w, h, roof = K.roof) => {
    if (K.form === 'flat') { rect(x, y - 2, w, h + 2, K.wall); rect(x - 1, y - 4, w + 2, 3, K.trim ?? K.stone); rect(x + w * .3, y + h * .35, Math.max(2, w * .22), h * .5, K.trim ?? '#3a2a1a'); return; } // dark parapet and doorway read on sand
    rect(x, y, w, h, K.wall);
    const rise = K.form === 'steep' ? h * 1.15 : K.form === 'low' ? h * .5 : h * .75, eave = K.form === 'low' ? 3 : 2;
    poly([[x - eave, y + (K.form === 'low' ? 2 : 0)], [x + w / 2, y - rise], [x + w + eave, y + (K.form === 'low' ? 2 : 0)]], roof);
  };
  const tower = (x, y, w, h, wall = K.stone, cap = true) => {
    rect(x, y, w, h, wall);
    if (!cap) return;
    if (K.defence === 'mudbrick') { for (let k = x; k < x + w - 1; k += 4) rect(k, y - 3, 2.4, 3, K.trim ?? wall); }
    else if (K.defence === 'palisade') poly([[x - 1.5, y], [x + w / 2, y - w * .7], [x + w + 1.5, y]], K.roof2);
    else poly([[x - 2, y], [x + w / 2, y - w * (K.form === 'steep' ? 1.2 : .9)], [x + w + 2, y]], K.defence === 'fieldstone' ? K.roof : K.roof);
  };
  const wall = (x, y, w, h) => {
    if (K.defence === 'palisade') { for (let k = x; k < x + w; k += 4) poly([[k, y + h], [k, y + 1], [k + 2, y - 2], [k + 4, y + 1], [k + 4, y + h]], '#7a5a36'); return; }
    rect(x, y, w, h, K.stone); for (let k = x; k < x + w - 2; k += 5) rect(k, y - 3.5, 3, 3.5, K.stone);
  };
  const spire = (x, y, w, h) => { rect(x, y, w, h, K.stone); if (K.form === 'flat') dot(x + w / 2, y - 1, w * .62, K.roof2); else poly([[x - 1, y], [x + w / 2, y - w * 1.4], [x + w + 1, y]], K.roof); };
  if (type === 'village') {
    if (!tier) { dot(32, 48, 5.5, K.roof); return out; } // a hamlet: a dot in the roof colour of the country
    house(9, 38, 15, 13); house(30, 33, 18, 18); house(47, 41, 11, 10, K.roof2); house(22, 45, 10, 8, K.roof2);
  } else if (type === 'fiefdom') {
    if (!tier) { rect(27, 41, 10, 10, K.wall); poly([[25, 41], [32, 35], [39, 41]], K.roof); return out; }
    house(12, 32, 30, 20); tower(40, 24, 11, 28); rect(24, 42, 7, 10, DOOR); house(4, 42, 9, 9, K.roof2);
  } else if (type === 'religious') {
    if (!tier) { spire(28, 38, 8, 14); return out; }
    rect(10, 34, 28, 18, K.stone); poly([[7, 34], [24, K.form === 'flat' ? 30 : 22], [41, 34]], K.roof); spire(37, 20, 13, 32); rect(20, 42, 6, 10, DOOR);
  } else if (type === 'fortress') {
    if (!tier) { tower(24, 26, 16, 26); rect(29, 43, 6, 9, DOOR); return out; } // a lone keep
    wall(10, 34, 44, 18); tower(7, 26, 11, 26); tower(46, 26, 11, 26); tower(25, 20, 14, 18); rect(28, 43, 8, 9, DOOR);
    poly([[32, 2], [32, 12], [33, 12], [33, 2]], '#24170c'); poly([[33, 2], [42, 5], [33, 8]], '#b3301f');
  } else { // city
    if (!tier) { house(18, 30, 12, 10); house(32, 28, 13, 12); wall(12, 38, 40, 14); tower(9, 32, 8, 20); tower(47, 32, 8, 20); rect(28, 44, 7, 8, DOOR); return out; } // a walled town
    house(5, 26, 11, 10, K.roof2); house(47, 26, 12, 10, K.roof2); spire(18, 16, 8, 20); house(27, 22, 13, 14); spire(41, 12, 7, 24);
    wall(6, 36, 52, 16); tower(3, 28, 9, 24); tower(52, 28, 9, 24); tower(27, 30, 10, 22); rect(29, 44, 6, 8, DOOR);
  }
  return out;
}
// MapLibre icon-image: an approved landmark sprite where there is one, else the regional glyph for the zoom (far
// drawing below base + GLYPH_TIERS[type], near drawing above), else the generic glyph.
export function glyphImage(B) {
  const stops = [...new Set(Object.values(GLYPH_TIERS))].sort((a, b) => a - b);
  // ['image', ['get', 'sprite']] on a feature without a sprite is an evaluation error, not a null, so coalesce never
  // reached the glyphs and only landmark sprites were drawn: the sprite is chosen by `case` instead
  const at = z => ['case', ['has', 'sprite'], ['image', ['get', 'sprite']], ['coalesce', ['image', ['concat', 'g-', ['get', 'type'], '-', ['match', ['get', 'type'], ...Object.entries(GLYPH_TIERS).flatMap(([t, dz]) => [t, z >= dz ? '1' : '0']), '0'], '-', ['get', 'style']]], ['image', ['concat', 'atlas-', ['get', 'type']]]]];
  return ['step', ['zoom'], at(-Infinity), ...stops.flatMap(dz => [+(B + dz).toFixed(3), at(dz)])];
}
let glyphCanvas = null;
function drawGlyph(shapes) {
  const S = 64, c = glyphCanvas ??= Object.assign(document.createElement('canvas'), {width: S, height: S});
  const g = c.getContext('2d', {willReadFrequently: true}); g.clearRect(0, 0, S, S); g.lineJoin = 'round'; g.lineCap = 'round'; // CPU-backed: read back 60 times

  const big = shapes.length > 3, path = sh => { g.beginPath(); if (sh.k === 'dot') g.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2); else sh.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  // contact shadow leaning away from the atlas's sun, only under drawn buildings (as settlementIcon)
  if (big) { const gr = g.createRadialGradient(0, 0, 1, 0, 0, 30); gr.addColorStop(0, 'rgba(16,12,8,.55)'); gr.addColorStop(.6, 'rgba(16,12,8,.25)'); gr.addColorStop(1, 'rgba(16,12,8,0)');
    g.save(); g.translate(32 + SHADOW_VECTOR[0] * 5, 54 + SHADOW_VECTOR[1] * 2); g.scale(1, .26); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill(); g.restore(); }
  // a dark outer edge under the parchment halo, so light (sand, whitewash) glyphs separate from light ground too
  g.strokeStyle = 'rgba(18,12,6,.55)'; g.lineWidth = big ? 9 : 8; for (const sh of shapes) { path(sh); g.stroke(); }
  g.strokeStyle = '#f4e8c8'; g.lineWidth = big ? 6 : 5; for (const sh of shapes) { path(sh); g.stroke(); }
  for (const sh of shapes) { path(sh); g.fillStyle = sh.fill; g.fill(); g.strokeStyle = '#24170c'; g.lineWidth = big ? 2 : 1.8; g.stroke(); }
  return g.getImageData(0, 0, S, S);
}
function settlementIcon(type) {
  const S = 64, c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round';
  const INK = '#24170c', STONE = '#cfc3a8', STONE2 = '#a89b80', ROOF = '#a8432c', ROOF2 = '#7c2c1b', TIMBER = '#e6d3a8';
  const shapes = [];
  const rect = (x, y, w, h, fill) => shapes.push(ctx => { ctx.beginPath(); ctx.rect(x, y, w, h); return fill; });
  const poly = (pts, fill) => shapes.push(ctx => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); return fill; });
  const tower = (x, y, w, h, roof = ROOF) => { rect(x, y, w, h, STONE); poly([[x - 2, y], [x + w / 2, y - w * .9], [x + w + 2, y]], roof); };
  const crenel = (x, y, w, h) => { rect(x, y, w, h, STONE); for (let k = x; k < x + w - 2; k += 5) rect(k, y - 4, 3, 4, STONE); };
  const house = (x, y, w, h) => { rect(x, y, w, h, TIMBER); poly([[x - 2, y], [x + w / 2, y - h * .7], [x + w + 2, y]], ROOF); };
  if (type === 'city') { crenel(8, 34, 48, 20); tower(6, 28, 10, 26); tower(48, 28, 10, 26); house(19, 26, 11, 10); house(33, 24, 12, 12); tower(28, 12, 8, 22, ROOF2); rect(28, 44, 8, 10, '#4a3420'); }
  else if (type === 'fortress') { crenel(12, 30, 40, 24); tower(9, 22, 11, 32, STONE2); tower(44, 22, 11, 32, STONE2); tower(26, 12, 12, 24, STONE2); rect(28, 44, 8, 10, '#3a2a1a'); poly([[32, 2], [32, 12], [33, 12], [33, 2]], INK); poly([[33, 2], [42, 5], [33, 8]], '#b3301f'); }
  else if (type === 'fiefdom') { rect(14, 32, 30, 20, TIMBER); poly([[11, 32], [29, 18], [47, 32]], ROOF); tower(40, 22, 11, 30, STONE); rect(25, 42, 7, 10, '#4a3420'); }
  else if (type === 'religious') { rect(12, 34, 28, 18, STONE); poly([[9, 34], [26, 22], [43, 34]], ROOF2); rect(38, 20, 12, 32, STONE); poly([[36, 20], [44, 4], [52, 20]], ROOF2); poly([[43, 0], [45, 0], [45, 6], [43, 6]], INK); }
  else { house(8, 36, 16, 14); house(28, 30, 18, 20); house(46, 40, 12, 11); }
  // contact shadow (Rowan's review, item 1): a soft pool where the drawing meets the ground, leaning away from the
  // atlas's sun (SHADOW_VECTOR), in every glyph, so shadows only exist where a settlement is actually drawn
  { const gr = g.createRadialGradient(0, 0, 1, 0, 0, 30); gr.addColorStop(0, 'rgba(16,12,8,.55)'); gr.addColorStop(.6, 'rgba(16,12,8,.25)'); gr.addColorStop(1, 'rgba(16,12,8,0)');
    g.save(); g.translate(32 + SHADOW_VECTOR[0] * 5, 55 + SHADOW_VECTOR[1] * 2); g.scale(1, .26); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill(); g.restore(); }
  // halo, then fills with an ink outline
  g.strokeStyle = '#f4e8c8'; g.lineWidth = 7; for (const sh of shapes) { sh(g); g.stroke(); }
  for (const sh of shapes) { const fill = sh(g); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke(); }
  return g.getImageData(0, 0, S, S);
}
// Map compass rose (decorative chrome; original vector drawing).
const COMPASS_SVG = '<svg viewBox="-25 -25 50 50" width="50" height="50" aria-hidden="true"><circle r="21" fill="#1b1610d0" stroke="#a98549" stroke-width="1.2"/><circle r="17" fill="none" stroke="#a9854977" stroke-width=".8"/>' +
  '<path d="M0-20L4 0L0 20L-4 0Z" fill="#e0bf72" stroke="#2a1c0f" stroke-width=".8"/><path d="M-20 0L0-4L20 0L0 4Z" fill="#cdb98f" stroke="#2a1c0f" stroke-width=".8"/><path d="M0-20L4 0H-4Z" fill="#a33a24"/>' +
  '<text y="-12.5" text-anchor="middle" font-family="Georgia,serif" font-size="7" font-weight="700" fill="#fff3cf">N</text></svg>';

// Movers grouped for the continent view: your own forces and sieges stay individual; everything else in the same
// region collapses into one aggregate marker (with a count) once there are two or more. Pure, tested in Node.
export function clusterMovers(items, band) {
  if (band !== 'continent') return {singles: items, clusters: []};
  const singles = [], groups = new Map();
  for (const i of items) {
    if (i.own || i.kind === 'siege' || i.kind === 'weather') { singles.push(i); continue; }
    const key = i.region ?? i.from ?? 'elsewhere';
    (groups.get(key) ?? groups.set(key, []).get(key)).push(i);
  }
  const clusters = [];
  for (const [region, list] of groups) {
    if (list.length < 2) { singles.push(...list); continue; }
    const kinds = {}; for (const i of list) { const k = i.kind === 'ship' ? 'caravan' : i.kind === 'column' ? 'army' : i.kind; kinds[k] = (kinds[k] ?? 0) + 1; }
    const lead = Object.entries(kinds).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    const pos = list.reduce((acc, i) => [acc[0] + i.position[0] / list.length, acc[1] + i.position[1] / list.length], [0, 0]);
    clusters.push({id: 'cluster-' + region, region, count: list.length, kinds, lead, position: pos, ids: list.map(i => i.id)});
  }
  return {singles, clusters};
}
// A person pin: a small figure under a pennant, in the viewer's gold for yourself.
// A crest for a notable person (no portrait yet): a shield with their monogram, tinctured by relation.
export const RELATION_TINCTURE = Object.freeze({allied: '#3f5f3a', realm: '#8a6a24', foreign: '#6b2a22'});
export function monogram(name = '') {
  const w = String(name).replace(/^(Lord|Lady|Ser|Sir|King|Queen|Duke|Duchess|Count|Countess|Baron|Baroness)\s+/i, '').split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w.at(-1)[0] : '')).toUpperCase();
}
export function personCrestSvg(p) {
  const fill = RELATION_TINCTURE[p.relation] ?? RELATION_TINCTURE.foreign, esc = monogram(p.name).replace(/[<>&"]/g, '');
  return `<svg class="ioPersonCrest" viewBox="0 0 26 30" aria-hidden="true"><path d="M2 2h22v11c0 8-6 13-11 15C8 26 2 21 2 13Z" fill="${fill}" stroke="#d9bd78" stroke-width="1.6"/>` +
    (p.tier === 0 ? '<path d="M7 1.5 9 -1l2 2.5 2-3 2 3 2-2.5 2 2.5" fill="none" stroke="#d9bd78" stroke-width="1.2"/>' : '') +
    `<text x="13" y="17.5" text-anchor="middle" font-family="Georgia,serif" font-size="10" font-weight="700" fill="#f1e4c2">${esc}</text></svg>`;
}
// Which people a zoom band shows: yourself always; public leaders at the continent; leaders and office-holders
// across a kingdom; everyone known (up to the cap) close in. Pure, tested in Node.
export function peopleForBand(list = [], band = 'continent', cap = 30) {
  const maxTier = band === 'continent' ? 0 : band === 'region' ? 1 : 2, limit = band === 'continent' ? 6 : band === 'region' ? Math.min(cap, 16) : cap;
  const others = list.filter(p => !p.own && (p.tier ?? 2) <= maxTier).sort((a, b) => (a.tier ?? 2) - (b.tier ?? 2)).slice(0, limit);
  return [...list.filter(p => p.own), ...others];
}
export function personPinSvg(own = false) {
  const cloak = own ? '#c8962f' : '#6d2f22', flag = own ? '#a3271a' : '#2f4f6d';
  return `<svg class="ioPersonPin" viewBox="0 0 22 28" aria-hidden="true"><path d="M11 27c-1-4-8-9-8-15a8 8 0 0 1 16 0c0 6-7 11-8 15Z" fill="#f4e8c8" stroke="#24170c" stroke-width="1.4"/>` +
    `<circle cx="11" cy="8" r="2.6" fill="#e2bf95" stroke="#24170c" stroke-width=".9"/><path d="M6.6 18.5c.4-4 2-6.5 4.4-6.5s4 2.5 4.4 6.5Z" fill="${cloak}" stroke="#24170c" stroke-width=".9"/>` +
    (own ? `<path d="M15.5 1v8M15.5 1.2l5 1.8-5 1.8" fill="${flag}" stroke="#24170c" stroke-width=".8"/>` : '') + '</svg>';
}
// ---------------------------------------------------------------------------------------------
// Map-first HUD and your own character (#14a, #15). Everything shown comes from server data: /state's weather
// for your region ({season, condition, harvest, travel, trade, visibility}), the hour of the game day from
// /atlas/live (npc-schedule's rule, the same one the walkable towns use), your journey or march, and where the
// world records you standing. What the server does not model is reported as a gap, never invented.
export const WEATHER_LABEL = Object.freeze({clear: 'Clear skies', rain: 'Rain', drought: 'Drought', storm: 'Storm', fog: 'Fog', snow: 'Snow'});
export function travelEffectText(travel) {
  if (!Number.isFinite(travel)) return null;
  if (travel >= 100) return 'Roads open: travel at normal pace';
  const slow = 100 - Math.round(travel);
  return 'Travel ' + slow + '% slower' + (travel < 60 ? ' — the roads are hard going' : '');
}
export function hudModel({state = null, live = null, where = null} = {}) {
  const w = state?.weather ?? null, gaps = [];
  const cap = t => String(t).replace(/^./, c => c.toUpperCase());
  const condition = w?.condition ? WEATHER_LABEL[w.condition] ?? cap(w.condition) : null; if (!condition) gaps.push('condition');
  const temperature = Number.isFinite(w?.temperature) ? Math.round(w.temperature) : null; if (temperature == null) gaps.push('temperature');
  const season = w?.season ?? null; if (!season) gaps.push('season');
  const time = live?.self?.time?.label ?? null; if (!time) gaps.push('time of day');
  const travel = travelEffectText(w?.travel); if (!travel) gaps.push('travel effect');
  const regionName = state?.region?.name ?? null, me = (live?.people ?? []).find(p => p.own);
  const army = state?.army ?? {}, trip = state?.travel ?? null;
  let location, kind;
  if (army.march && !army.camp?.commanderAway) { kind = 'travelling'; location = 'Marching to ' + (army.march.destinationName ?? army.march.destination); }
  else if (trip) { kind = 'travelling'; location = 'Travelling to ' + (trip.destinationName ?? trip.destination); }
  else if (me?.placeName) { kind = 'settlement'; location = me.placeName; }
  else if (where?.name && (!where.region || where.region === state?.region?.id)) { kind = 'settlement'; location = where.name; }
  else if (regionName) { kind = 'region'; location = 'In ' + regionName; } // the world records no place: you are in your region at large (atlas-live marks you approximate)
  else { kind = 'wilds'; location = 'In the wilds'; }
  return {location, kind, regionName, condition, temperature, season: season ? cap(season) : null, time, travel, gaps};
}
// Your medallion when no approved portrait is assigned to you: your house's arms with your monogram, else the
// monogram alone. Never a generic pawn, never a drawn face.
export function selfCrestSvg(name = '', arms = null) {
  const m = monogram(name).replace(/[<>&"]/g, '');
  return '<svg class="ioSelfCrest" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#2a2118"/>' +
    (arms ? shieldSvg(arms, '#8a6a24', 7, 3.5, 18) + `<text x="16" y="31" text-anchor="middle" font-family="Georgia,serif" font-size="6.5" font-weight="700" fill="#f1e4c2">${m}</text>`
      : `<text x="16" y="21" text-anchor="middle" font-family="Georgia,serif" font-size="13" font-weight="700" fill="#f1e4c2">${m}</text>`) + '</svg>';
}
// Settlements to browse, grouped by region and ordered capital first. Navigation only. Pure, tested in Node.
export function browseList(settlements = [], query = '', {first = null, cap = Infinity} = {}) {
  const q = String(query).trim().toLowerCase(), groups = new Map();
  for (const s of settlements) {
    if (q && !(s.name ?? '').toLowerCase().includes(q) && !(s.regionName ?? '').toLowerCase().includes(q)) continue;
    const g = s.regionName ?? 'Elsewhere'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s);
  }
  return [...groups].sort((a, b) => (b[0] === first) - (a[0] === first) || a[0].localeCompare(b[0])).map(([region, list]) => {
    const places = list.sort((a, b) => (a.rank ?? 5) - (b.rank ?? 5) || a.name.localeCompare(b.name));
    return {region, places: places.slice(0, cap), more: Math.max(0, places.length - cap)};
  });
}
// What a person's sheet offers: their settlement's actions when they stand at a known place (travel there,
// view it), otherwise a way to look at their region. Derived only from data the client already has.
// Concise route/access status for the top of the place card (visible without scrolling): destination, days, food
// and toll, or the plain refusal reason. Same facts as 'Getting there' below it, from the same server estimate.
export function routeStatus(v) {
  const t = v?.travel, name = v?.place?.name ?? '';
  if (!v || v.place?.type === 'kingdom') return null;
  if (v.here) return {tone: 'good', destination: name, text: 'You are here'};
  if (!t) return null;
  if (!t.reachable) return {tone: 'warn', destination: name, text: 'Not on foot \u00b7 ' + (t.reason ?? 'no route'), refused: true};
  return {tone: 'ok', destination: name, text: plural(t.days, 'day') + ' \u00b7 ' + t.food + ' food' + (t.toll ? ' \u00b7 ' + t.toll + ' gold toll' : '') + (t.road?.main ? ' \u00b7 ' + t.road.main : '')};
}
// Real public people at the selected place (already filtered by what this viewer may see). Capped, so the line
// never piles up; the remainder is a count.
export function hereLine(here, cap = 3) {
  const list = (here?.people ?? []).filter(p => p?.name && !p.own);
  if (!list.length) return null;
  const shown = list.slice(0, cap).map(p => p.name + (p.role ? ' (' + p.role + ')' : ''));
  return shown.join(', ') + (list.length > cap ? ' +' + (list.length - cap) + ' more' : '');
}
export function personActions(person, place, s) {
  if (!person) return [];
  if (place) return settlementActions(place, s).filter(a => a.open || a.travel);
  return [];
}

// How many map pictures may be asked for at once. A browser opens only six connections to an HTTP/1.1 server, and new tiles are painted one
// after another, so a full queue of tiles would make every order wait for the map (measured: 10 s). HTTP/2 and later have no such limit.
export const tileRequests = protocol => /^h[23]/.test(protocol ?? '') ? 16 : 3;
async function loadMapLibre() {
  if (window.maplibregl) return window.maplibregl;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/maplibre-gl.css'; document.head.append(css);
  await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = '/vendor/maplibre-gl-csp.js'; s.onload = resolve; s.onerror = () => reject(Error('MapLibre unavailable')); document.head.append(s); });
  window.maplibregl.setWorkerUrl('/vendor/maplibre-gl-csp-worker.js');
  window.maplibregl.setMaxParallelImageRequests?.(tileRequests(performance.getEntriesByType?.('navigation')[0]?.nextHopProtocol));
  return window.maplibregl;
}
function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
async function rasterSource(width) {
  // Preferred: server PNG decoded natively by the browser. Fallback: legacy raw RGB endpoint.
  const url = '/atlas/raster.png?v=8&w=' + width; // v8: broken, partial hedges (lane #31 follow-up); v7: strip fields, closed canopy (lane #31); v6: one sun, cast shadows and occlusion
  const ok = await new Promise(resolve => { const img = new Image(); img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = url; });
  if (ok) return url;
  const rr = await fetch('/atlas/raster', {cache: 'no-store'});
  if (!rr.ok) throw Error('raster unavailable');
  const rgb = new Uint8Array(await rr.arrayBuffer());
  const dims = [[1500, 1000], [900, 600]].find(([w, h]) => rgb.length === w * h * 3);
  if (!dims) throw Error('invalid raster');
  const c = document.createElement('canvas'); [c.width, c.height] = dims;
  const ctx = c.getContext('2d'), im = ctx.createImageData(c.width, c.height);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { im.data[j] = rgb[i]; im.data[j + 1] = rgb[i + 1]; im.data[j + 2] = rgb[i + 2]; im.data[j + 3] = 255; }
  ctx.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}
// View modes (POLITICAL-MAP-101): vibrant CK-style political overlay, viewer-scoped subordinate house shades, or pure terrain.
export const VIEW_MODES = Object.freeze(['terrain', 'political', 'house']);
export function initialViewMode(search = '') {
  try {
    const raw = new URLSearchParams(search).get('view');
    if (VIEW_MODES.includes(raw)) return raw;
  } catch {}
  return 'political';
}
// Non-hue accessible pattern modulation factor (returns RGB delta in [-26, +26]) so adjacent realms
// remain distinguishable even under monochrome or color-vision-deficiency viewing.
export function patternShade(pattern, X, Y, scale = 4) {
  const px = Math.floor(X / Math.max(1, scale * 0.5)), py = Math.floor(Y / Math.max(1, scale * 0.5));
  switch (pattern) {
    case 'diagonal': return ((px + py) % 6) < 2 ? 22 : -8;
    case 'cross': return ((px + py) % 6 === 0 || ((px - py) % 6 + 6) % 6 === 0) ? 24 : -6;
    case 'horizontal': return (py % 5) === 0 ? 22 : -6;
    case 'vertical': return (px % 5) === 0 ? 22 : -6;
    case 'dot': return (px % 5 === 1 && py % 5 === 1) ? 28 : -4;
    default: return 0;
  }
}
// Filter political borders belonging to a selected realm index or region id for the outline highlight layer.
export function buildTerritoryOutline(borders, {realmIndex = null, regionId = null} = {}) {
  if (!borders?.features?.length || (realmIndex == null && !regionId)) return {type: 'FeatureCollection', features: []};
  const features = borders.features.filter(f => {
    const p = f.properties ?? {};
    if (p.kind === 'province') return false;
    if (regionId && Array.isArray(p.regions) && p.regions.includes(regionId)) return true;
    if (realmIndex != null && p.kind === 'realm' && Array.isArray(p.realms) && p.realms.includes(realmIndex)) return true;
    return false;
  });
  return {type: 'FeatureCollection', features};
}
export function accessibleLegendRows(political, mode = 'political', houses = []) {
  if (!political?.realms?.length || mode === 'terrain') return [];
  const rows = political.realms.map(r => ({
    key: r.key,
    name: r.name,
    color: r.politicalColor ?? r.color,
    pattern: r.pattern ?? 'solid',
    sovereignty: r.sovereignty ?? 'lawful',
    ownerLabel: r.ownerName ?? 'Regency / Crown lands',
    regionCount: r.regions?.length ?? 0,
  }));
  if (mode === 'house' && houses?.length) {
    const confirmed = houses.filter(h => h.holderName).length;
    rows.push({key: '_houses', name: `House holdings (${confirmed} confirmed)`, color: '#9ca8b4', pattern: 'vertical', sovereignty: 'lawful', ownerLabel: 'Shaded by province', regionCount: houses.length});
  }
  return rows;
}
// Realm tint drawn `scale` times finer than the 2-league territory grid (lane #31 follow-up, display only): each
// pixel blends the realm colours of the four nearest cells, so realm edges are a soft gradient centred on the same
// cell edges the border lines follow (no warp: tint and borders keep agreeing, nothing is moved), instead of
// square cells. With `sea` (the painted coast at this size, from the terrain raster) the tint stops at the
// painted shore rather than on a 2-league staircase. Contested realms keep their diagonal stripes.
// POLITICAL-MAP-101: opt-in `mode: 'political' | 'house'` adds vibrant CK-style fills, accessible non-hue
// patterns, distinct occupied vs contested (siege) hatching, and subordinate province/house shades.
export function tintPixels(grid, cols, rows, colors, contested = new Set(), {scale = 4, sea = null, px = null, from = 0, to = rows * scale, mode = 'legacy', patterns = null, occupied = new Set(), provinceGrid = null, provinceShades = null} = {}) {
  const W = cols * scale, H = rows * scale; px ??= new Uint8ClampedArray(W * H * 4);
  const at = (g, i, j) => g[(j < 0 ? 0 : j >= rows ? rows - 1 : j) * cols + (i < 0 ? 0 : i >= cols ? cols - 1 : i)] ?? 0;
  const legacy = mode === 'legacy';
  const baseAlpha = legacy ? 46 : mode === 'house' ? 128 : 114;
  for (let Y = from; Y < Math.min(H, to); Y++) for (let X = 0; X < W; X++) {
    const u = (X + .5) / scale - .5, v = (Y + .5) / scale - .5, i0 = Math.floor(u), j0 = Math.floor(v), fu = u - i0, fv = v - j0;
    let r = 0, g = 0, b = 0, a = 0, land = 0;
    const patKey = !legacy ? at(grid, Math.round(u), Math.round(v)) : 0;
    const patDelta = !legacy && patterns ? patternShade(patterns.get(patKey), X, Y, scale) : 0;
    for (const [di, dj, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]]) {
      const idx = at(grid, i0 + di, j0 + dj);
      let rgb = colors.get(idx);
      if (mode === 'house' && provinceGrid && provinceShades) {
        const pidx = at(provinceGrid, i0 + di, j0 + dj);
        if (provinceShades.has(pidx)) rgb = provinceShades.get(pidx);
      }
      if (!rgb || !w) continue;
      let c = rgb, al = baseAlpha;
      if (occupied.has(idx)) {
        const occStripe = ((Math.floor((X - Y) / scale) % 4) + 4) % 4 < 2;
        c = occStripe ? [116, 36, 48] : [58, 66, 78];
        al = occStripe ? 156 : 118;
      } else if (contested.has(idx)) {
        const striped = (Math.floor((X + Y) / scale) % 4) < 2;
        if (legacy) { c = striped ? [150, 40, 30] : rgb; al = striped ? 70 : 46; }
        else { c = striped ? [178, 46, 34] : [230, 178, 62]; al = striped ? 152 : 118; }
      } else if (!legacy && patDelta) {
        c = [Math.max(0, Math.min(255, rgb[0] + patDelta)), Math.max(0, Math.min(255, rgb[1] + patDelta)), Math.max(0, Math.min(255, rgb[2] + patDelta))];
      }
      r += c[0] * al * w; g += c[1] * al * w; b += c[2] * al * w; a += al * w; land += w;
    }
    if (!a) continue;
    const k = (Y * W + X) * 4;
    if (sea) { if (sea[Y * W + X]) continue; a /= land; } // the painted coast decides where land ends
    px[k] = r / (a * (sea ? land : 1)); px[k + 1] = g / (a * (sea ? land : 1)); px[k + 2] = b / (a * (sea ? land : 1)); px[k + 3] = a;
  }
  return {width: W, height: H, px};
}
function tintImage(political, mode = 'political', houses = []) {
  const {cols, rows, data} = political.grid;
  const grid = decodeGrid(data, cols * rows);
  const colors = new Map(political.realms.map(r => [r.index, hexToRgb(mode === 'legacy' ? r.color : (r.politicalColor ?? r.color))]));
  const patterns = new Map(political.realms.map(r => [r.index, r.pattern ?? 'solid']));
  const contested = new Set(political.contested.flatMap(c => political.realms.filter(r => r.regions.includes(c.region)).map(r => r.index)));
  const occupied = new Set((political.occupied ?? []).flatMap(c => political.realms.filter(r => r.regions.includes(c.region)).map(r => r.index)));
  const provinceGrid = mode === 'house' && political.provinceGrid ? decodeGrid(political.provinceGrid.data, cols * rows) : null;
  const provinceShades = mode === 'house' && houses?.length ? new Map(houses.map(h => [h.index, hexToRgb(h.shadeColor)])) : null;
  const {px} = tintPixels(grid, cols, rows, colors, contested, {scale: 1, mode, patterns, occupied, provinceGrid, provinceShades});
  const c = document.createElement('canvas'); c.width = cols; c.height = rows;
  const ctx = c.getContext('2d'), im = ctx.createImageData(cols, rows);
  im.data.set(px);
  ctx.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

export function activityTitle(item) {
  if (item.kind === 'traveller') return item.own ? 'Your journey' : item.traveller ?? 'Travellers';
  if (item.kind === 'fleet') return item.own ? 'Your fleet' : item.owner ? item.owner + '\u2019s fleet' : 'A fleet';
  if (item.kind === 'column') return 'Reinforcements';
  if (item.merchant) return item.own ? 'Your caravan' : 'Merchant caravan';
  return item.kind.replace(/^./, c => c.toUpperCase());
}
// Atlas-only styles, injected once (keeps mobile.html untouched). The cinematic layer (task #7): the atlas fills
// the page, chrome is small and parchment-and-bronze, labels are cream serif type with an inked edge (realm names
// large and widely spaced, places smaller), and markers are promoted to their own compositor layers so panning
// moves them without repainting (no drop-shadow filters).
const ATLAS_CSS = `
.ioAtlas{--ink:#20150b;--paper:#f2e6c6;--bronze:#a98549;--gold:#e0bf72;--panel:#1b1711ee;border:0!important;border-radius:0!important;background:#16282e!important}
.ioAtlasFrame{position:absolute;inset:0;z-index:1;pointer-events:none;box-shadow:inset 0 0 0 1px #0008,inset 0 0 0 5px #2a2117cc,inset 0 0 0 6px #b0905588,inset 0 0 90px 10px #1a120a88}
.ioAtlasMist{position:absolute;inset:-20%;z-index:1;pointer-events:none;opacity:.16;background:radial-gradient(38% 30% at 30% 40%,#fff6 0,#fff0 70%),radial-gradient(30% 26% at 72% 64%,#fff5 0,#fff0 70%);animation:ioDrift 70s linear infinite alternate;will-change:transform}
@keyframes ioDrift{from{transform:translate3d(-6%,-3%,0)}to{transform:translate3d(6%,4%,0)}}
.maplibregl-marker{will-change:transform}
.maplibregl-marker.ioActivity{position:absolute}
.ioActivity{filter:none!important;background:radial-gradient(circle at 50% 58%,#f2e6c6c0 0 10px,#f2e6c600 19px)!important}
.ioActivity.ioOwn{background:radial-gradient(circle at 50% 58%,#ffe9a0 0 11px,#ffe9a000 21px)!important}
.ioActivity.ioStale{opacity:.62}
.ioActivity.ioStale::after{content:"?";position:absolute;right:0;top:0;font:bold 12px Georgia,serif;color:#f6ecd0;background:#5a4a35;border-radius:50%;width:15px;height:15px;line-height:15px;text-align:center}
.ioActivity.ioAllied{background:radial-gradient(circle at 50% 58%,#c7efe4cc 0 10px,#c7efe400 19px)!important}
.ioActivity.ioMoving svg{animation:ioMarch 1.6s ease-in-out infinite alternate}
.ioActivity.ioPaused::after{content:'Stopped';position:absolute;left:50%;top:100%;transform:translateX(-50%);margin-top:2px;padding:1px 6px;border-radius:8px;background:#2a1d10e6;color:#ffe9a0;font:600 11px/1.4 Georgia,serif;white-space:nowrap;pointer-events:none}
@keyframes ioMarch{from{transform:translateY(0)}to{transform:translateY(-1.5px)}}
.ioAtlas.ioPanning .ioActivity svg{animation:none}
.ioAtlas[data-zoom-band=continent] .ioActivity{transform:scale(.72)}
.ioAtlas[data-zoom-band=continent] .ioActivity-traveller{display:none}
.ioAtlas[data-zoom-band=continent] .ioActivity-weather{transform:scale(.6)}
.ioRealmLabel{display:inline-flex;align-items:center;gap:8px;background:none!important;border:0!important;box-shadow:none!important;padding:4px 6px!important;margin:0!important;min-height:0!important;font:600 clamp(15px,1.7vw,24px)/1 Georgia,'Palatino Linotype','Book Antiqua',serif!important;letter-spacing:.3em!important;text-transform:uppercase;color:#dcc48e!important;text-shadow:0 2px 4px #000a!important;-webkit-text-stroke:3px #16100a;paint-order:stroke fill;cursor:pointer}
.ioRealmLabel:hover,.ioRealmLabel:focus-visible{color:#ffe7a6!important}
.ioRealmArms{flex:none;width:26px!important;height:26px!important}
.ioPlaceLabel{font:600 12px/1.1 Georgia,'Palatino Linotype',serif;color:#efe2c0;-webkit-text-stroke:3px #120d08e0;paint-order:stroke fill;white-space:nowrap;pointer-events:none;letter-spacing:.02em}
.ioPlaceLabel.ioPlace-city{font-size:15px;font-weight:700;letter-spacing:.05em}
.ioPlaceLabel.ioPlace-fortress{font-size:13.5px;font-weight:700;letter-spacing:.04em}
.ioPlaceLabel.ioPlace-fiefdom,.ioPlaceLabel.ioPlace-religious{font-size:12px;font-style:italic}
.ioPlaceLabel.ioPlace-village{font-weight:400;font-size:11px;color:#f1e6cc}
.ioAtlasBar{position:absolute;left:14px;top:14px;right:auto!important;z-index:4;display:flex;align-items:flex-start;gap:6px;max-width:min(360px,calc(100% - 130px))}
.ioAtlasBar .ioAtlasFind{flex:none}
.ioAtlasBar .ioAtlasSearch{display:none;min-height:40px!important;height:40px;padding:8px 12px!important;border-radius:20px!important;border:1px solid var(--bronze)!important;background:var(--panel)!important;color:#f3e4c4!important;font:14px system-ui!important;margin:0!important}
.ioAtlasBar.open .ioAtlasSearch{display:block;flex:1;min-width:0}
.ioAtlasBar .ioAtlasResults{position:absolute;left:46px;right:0;top:44px}
.ioCtl{display:grid;place-items:center;width:40px;height:40px;min-width:40px!important;min-height:40px!important;padding:0!important;margin:0!important;border-radius:50%!important;border:1px solid var(--bronze)!important;background:radial-gradient(circle at 40% 30%,#3a3024,#17130e)!important;color:var(--gold)!important;box-shadow:0 2px 8px #0008,inset 0 1px 0 #ffffff1a!important;cursor:pointer;font:600 20px/1 Georgia,serif!important}
.ioCtl:hover,.ioCtl:focus-visible{color:#fff3cf!important;border-color:var(--gold)!important}
.ioCtl[aria-pressed=true],.ioCtl[aria-expanded=true]{background:radial-gradient(circle at 40% 30%,#6b5430,#2a2014)!important}
.ioCtl svg{width:20px;height:20px}
.ioAtlasZoom{position:absolute;right:14px;bottom:18px;z-index:4;display:flex;flex-direction:column;gap:8px}
.ioAtlasLegend{position:absolute!important;left:50%!important;right:auto!important;top:14px!important;transform:translateX(-50%);max-width:min(60%,520px)!important;z-index:3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:600 12.5px Georgia,serif!important;letter-spacing:.06em;color:#f0e0b8!important;background:linear-gradient(180deg,#221b12f0,#16120ce8)!important;border:1px solid #8d7142;border-radius:16px!important;padding:6px 14px!important;box-shadow:0 2px 10px #0007;pointer-events:none}
/* POLITICAL-MAP-101: view switcher (Terrain / Political / House) & accessible sovereignty legend */
.ioViewModes{position:absolute;right:74px;top:14px;z-index:5;display:inline-flex;gap:2px;padding:3px;border:1px solid #8d7142;border-radius:22px;background:#1a150fec;box-shadow:0 3px 12px #0009}
.ioViewModes button{min-height:34px!important;min-width:0!important;margin:0!important;padding:4px 12px!important;border:0!important;border-radius:18px!important;background:none!important;color:#d6c49d!important;font:600 12px system-ui,sans-serif!important;cursor:pointer;box-shadow:none!important;text-transform:none!important;letter-spacing:.02em!important}
.ioViewModes button:hover{color:#fff3cf!important;background:#2c2419!important}
.ioViewModes button[aria-pressed=true]{background:linear-gradient(180deg,#7a5f32,#4c3a1d)!important;color:#fff6dc!important;box-shadow:inset 0 1px 0 #ffffff33!important}
.ioPolKey{position:absolute;left:64px;bottom:18px;z-index:4;max-width:265px;padding:8px 10px;border:1px solid #8d7142;border-radius:10px;background:rgba(22,18,12,.92);color:#f0e2c2;font:11.5px/1.35 system-ui,sans-serif;box-shadow:0 4px 16px #000a}
.ioPolKey[hidden]{display:none}
.ioPolKeyTitle{font:600 10px system-ui;letter-spacing:.14em;text-transform:uppercase;color:#c9a864;margin:0 0 5px;display:flex;justify-content:space-between;gap:8px;align-items:center}
.ioPolSwatches{display:grid;grid-template-columns:1fr 1fr;gap:3px 8px}
.ioPolSwatch{display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ioPolBox{flex:none;width:13px;height:13px;border-radius:3px;border:1px solid #f0e2c288}
.ioPolBox.pat-diagonal{background-image:repeating-linear-gradient(-45deg,transparent 0 3px,rgba(255,255,255,.32) 3px 4px)}
.ioPolBox.pat-cross{background-image:repeating-linear-gradient(45deg,transparent 0 3px,rgba(255,255,255,.28) 3px 4px),repeating-linear-gradient(-45deg,transparent 0 3px,rgba(255,255,255,.28) 3px 4px)}
.ioPolBox.pat-horizontal{background-image:repeating-linear-gradient(0deg,transparent 0 3px,rgba(255,255,255,.32) 3px 4px)}
.ioPolBox.pat-vertical{background-image:repeating-linear-gradient(90deg,transparent 0 3px,rgba(255,255,255,.32) 3px 4px)}
.ioPolBox.pat-dot{background-image:radial-gradient(rgba(255,255,255,.45) 1.2px,transparent 1.4px);background-size:5px 5px}
.ioPolBox.pat-contested{background:repeating-linear-gradient(-45deg,#b22e22 0 4px,#e6b23e 4px 7px)}
.ioPolBox.pat-occupied{background:repeating-linear-gradient(45deg,#742430 0 4px,#3a424e 4px 7px)}
.ioPolStates{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:6px;padding-top:5px;border-top:1px solid #3a3022;font-size:10.5px;color:#d6c49d}
.ioPolSel{margin-top:5px;padding-top:5px;border-top:1px solid #3a3022;font-size:11px;color:#ffe7a6}
@media (max-width:600px){
  .ioViewModes{left:auto!important;right:10px!important;top:54px!important;transform:none}
  .ioViewModes button{min-height:38px!important;padding:4px 10px!important;font-size:11.5px!important}
  .ioPolKey{left:62px;right:62px;bottom:14px;max-width:none;padding:6px 8px;font-size:10.5px}
  .ioPolSwatches{grid-template-columns:1fr 1fr 1fr;gap:2px 6px}
  .ioPolBox{width:11px;height:11px}
}
.ioAtlasCompass{position:absolute;right:14px!important;top:14px!important;z-index:3;width:50px!important;height:50px!important;border:0!important;background:none!important;pointer-events:none;font-size:0!important}
.ioAtlasLayers{position:absolute;left:14px!important;bottom:18px!important;top:auto!important;z-index:4;display:block!important;max-width:none!important}
.ioAtlasLayers .ioLayersToggle{display:grid!important}
.ioLayersPanel{position:absolute;left:0;bottom:50px;width:250px;max-height:min(60vh,440px);overflow:auto;padding:12px 12px 10px;border:1px solid #8d7142;border-radius:10px;background:linear-gradient(180deg,#221b12f7,#15110bf7);box-shadow:0 10px 30px #000b;color:#efe0bb;font:13px system-ui}
.ioLayersPanel[hidden]{display:none}
.ioLayersPanel h4{margin:0 0 6px;font:600 11px system-ui;letter-spacing:.16em;text-transform:uppercase;color:var(--bronze)}
.ioLayersPanel .ioLayerRow{display:flex!important;align-items:center;gap:8px;width:100%;min-height:34px!important;margin:0!important;padding:4px 6px!important;border:0!important;border-radius:6px!important;background:none!important;color:#efe0bb!important;font:13px system-ui!important;text-align:left;cursor:pointer;text-decoration:none!important;opacity:1!important}
.ioLayersPanel .ioLayerRow:hover{background:#2c2419!important}
.ioLayersPanel .ioLayerRow::before{content:"";flex:none;width:14px;height:14px;border-radius:3px;border:1px solid var(--bronze);background:#0000}
.ioLayersPanel .ioLayerRow[aria-pressed=true]::before{background:var(--gold);box-shadow:inset 0 0 0 2px #1b1610}
.ioLayersPanel .ioLayerRow.ioFull::before{display:none}
.ioLayersPanel .ioCounts{margin:8px 2px 2px;padding-top:8px;border-top:1px solid #3a3022;font-size:12px;line-height:1.45;color:#cdbb94}
.ioLayersPanel .ioKey{display:grid;grid-template-columns:24px 1fr;gap:3px 8px;align-items:center;margin:4px 2px 8px;font-size:12px;color:#d9c8a2}
.ioLayersPanel .ioKey svg,.ioLayersPanel .ioKey img{width:24px;height:24px}
.ioPerson{display:flex;flex-direction:column;align-items:center;gap:1px;background:none!important;border:0!important;padding:0!important;margin:0!important;cursor:pointer;min-width:0!important;min-height:0!important;box-shadow:none!important}
.ioPersonPin{width:22px;height:28px;display:block}.ioPersonCrest{width:26px;height:30px;display:block;overflow:visible;filter:drop-shadow(0 2px 2px #000a)}.ioNotable .ioPersonName{font-weight:700}
.ioPersonName{font:600 11.5px/1.1 Georgia,serif;color:#fbf2dc;-webkit-text-stroke:3px #1d130ae0;paint-order:stroke fill;white-space:nowrap;letter-spacing:.02em}
.ioPersonRole{font:italic 10px/1.1 Georgia,serif;color:#f0dfb4;-webkit-text-stroke:2.5px #1d130ad0;paint-order:stroke fill;white-space:nowrap}
.ioPerson.ioYou .ioPersonPin{width:30px;height:38px}
.ioPerson.ioYou .ioPersonName{font-size:13px;color:#ffe7a6}
.ioAtlas:not([data-zoom-band=local]) .ioPerson:not(.ioYou) .ioPersonName,.ioAtlas:not([data-zoom-band=local]) .ioPersonRole{display:none}
.ioCluster{display:grid;place-items:center;position:relative;width:44px;height:44px;padding:0!important;margin:0!important;min-width:0!important;min-height:0!important;border-radius:50%!important;border:2px solid #2a1c0f!important;background:radial-gradient(circle at 40% 35%,#f6ead0,#cdb27c)!important;box-shadow:0 0 0 3px #f2e6c680!important;cursor:pointer;color:#2a1c0f}
.ioCluster svg{width:30px;height:30px}
.ioCluster b{position:absolute;right:-7px;top:-7px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;background:#7a2416;color:#fff3dc;font:700 12px/20px system-ui;text-align:center}
.ioAtlasToast{position:absolute;left:50%;bottom:76px;transform:translateX(-50%);z-index:5;max-width:min(80%,520px);padding:9px 16px;border:1px solid #8d7142;border-radius:18px;background:#1b1711f2;color:#f3e4c4;font:14px system-ui;box-shadow:0 6px 20px #000a;pointer-events:none;transition:opacity .4s}
.ioAtlasToast[hidden]{display:block;opacity:0}
.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group{display:none}
.ioAtlasDepth{position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(180deg,rgba(150,168,176,var(--io-far,0)) 0,rgba(150,168,176,0) 34%,rgba(0,0,0,0) 62%,rgba(28,20,12,var(--io-near,0)) 100%)}
/* map-first HUD (#14a) and your own medallion (#15) */
.ioAtlasHud{position:absolute;left:14px;top:62px;z-index:50;width:276px;box-sizing:border-box;padding:10px 12px;border:1px solid #8d7142;border-radius:10px;background:#1b1711eb;color:#f3e4c4;font:13px/1.35 system-ui,sans-serif;box-shadow:0 6px 20px #0009}
body.ioMapFirst .ioAtlasBar{top:56px}body.ioMapFirst .ioAtlasHud{top:104px}
.ioHudHead{display:flex;align-items:center;gap:10px}
.ioHudMe{flex:none;width:44px;height:44px;padding:0!important;margin:0!important;min-width:0!important;min-height:0!important;border:0!important;background:none!important;box-shadow:none!important;border-radius:50%;cursor:pointer}
.ioHudMe .ioSelfFace{width:44px;height:44px}
.ioHudText{display:flex;flex-direction:column;min-width:0}
.ioHudWhere{font:600 15px Georgia,serif;color:#fff3d6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ioHudRegion{color:#c9b68e;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ioHudSky,.ioHudRoad{margin:8px 0 0;color:#e8dcc0}.ioHudRoad{margin-top:2px;color:#cdb98d;font-size:12px}.ioHudSky:empty,.ioHudRoad:empty{display:none}
.ioHudBtns{display:flex;gap:6px;margin-top:10px}
.ioHudBtns button{flex:1;margin:0!important;min-height:34px;padding:4px 8px!important;border:1px solid #8d7142!important;border-radius:7px;background:#241e16!important;color:#f3e4c4!important;font:600 12.5px system-ui!important;cursor:pointer;box-shadow:none!important;text-transform:none!important;letter-spacing:normal!important}
.ioHudBtns button:hover,.ioHudBtns button[aria-expanded=true]{border-color:#d8b66a!important;background:#2e261b!important}
.ioAtlasHud button:focus-visible,.ioAtlasBrowse button:focus-visible,.ioSelf:focus-visible{outline:2px solid #e6c36a;outline-offset:2px}
.ioSelfFace{display:block;width:40px;height:40px;border-radius:50%;overflow:hidden;box-sizing:border-box;border:2px solid #e6c36a;box-shadow:0 0 0 2px #2a2118,0 3px 10px #000a;background:#2a2118}
.ioSelfFace>img,.ioSelfFace>svg{display:block;width:100%;height:100%;object-fit:cover}
.ioSelf{display:flex;flex-direction:column;align-items:center;background:none!important;border:0!important;padding:0!important;margin:0!important;min-width:0!important;min-height:0!important;box-shadow:none!important;cursor:pointer;z-index:45}
.ioSelf[hidden]{display:none}
.ioSelfTail{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid #e6c36a;margin-top:-1px;filter:drop-shadow(0 2px 2px #0008)}
.ioSelf.ioSelfBeside .ioSelfTail{display:none}
.ioSelf.ioSelfFigure .ioSelfFace{border:0;box-shadow:none;background:none;border-radius:0;width:auto;height:auto;overflow:visible}
.ioAtlasBrowse{position:absolute;left:300px;top:62px;z-index:60;width:300px;max-height:calc(100% - 140px);display:flex;flex-direction:column;box-sizing:border-box;padding:10px 12px;border:1px solid #8d7142;border-radius:10px;background:#1b1711f5;color:#f3e4c4;font:13px system-ui;box-shadow:0 10px 28px #000b}
body.ioMapFirst .ioAtlasBrowse{top:104px}
.ioAtlasBrowse[hidden]{display:none}
body:has(.ioAtlasBrowse:not([hidden])) .ioResume{display:none} /* HUD and list sit above map markers (z up to 45); the shell's Continue chip steps aside while browsing */
.ioBrowseHead{display:flex;align-items:center;justify-content:space-between;font:600 15px Georgia,serif;margin-bottom:8px}
.ioBrowseFind{min-height:36px;padding:6px 10px!important;border-radius:8px!important;border:1px solid #8d7142!important;background:#120f0c!important;color:#f3e4c4!important;font:14px system-ui!important;margin:0 0 8px!important}
.ioBrowseList{overflow-y:auto;min-height:0}
.ioBrowseRegion{margin:8px 0 2px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#c09a5a}
.ioBrowseItem{display:flex;justify-content:space-between;align-items:baseline;gap:8px;width:100%;text-align:left;margin:0!important;padding:7px 8px!important;min-height:0!important;border:0!important;border-radius:6px;background:none!important;color:#f3e4c4!important;font:14px system-ui!important;box-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;cursor:pointer}
.ioBrowseItem:hover{background:#2a2218!important}.ioBrowseItem small{color:#b9a47d;font-size:11.5px;text-transform:capitalize}
.ioBrowseNone,.ioBrowseMore{color:#b9a47d;font-style:italic}.ioBrowseMore{margin:2px 8px 6px;font-size:12px}
@media (max-width:899px){
  body.ioMapFirst .ioAtlasBar{top:54px}
  body.ioMapFirst .ioAtlasLegend{display:none!important}
  body.ioMapFirst .ioAtlasHud{top:102px}
  .ioAtlasHud{left:8px;right:8px;width:auto;padding:8px 10px}
  .ioHudHead{gap:8px}.ioHudMe,.ioHudMe .ioSelfFace{width:36px;height:36px}
  .ioHudRoad{display:none}.ioHudSky{margin-top:4px;font-size:12px}
  .ioHudBtns{margin-top:6px}.ioHudBtns button{min-height:36px}
  .ioAtlasBrowse,body.ioMapFirst .ioAtlasBrowse{left:0;right:0;top:auto;bottom:0;width:auto;max-height:70%;border-radius:14px 14px 0 0;padding:10px 14px 18px}
  .ioSelfFace{width:34px;height:34px}
}
@media (max-width:600px){.ioAtlasLegend{top:62px!important;font-size:11.5px!important;max-width:calc(100% - 28px)!important}.ioAtlasCompass{display:none}.ioAtlasBar{max-width:calc(100% - 28px)}.ioRealmLabel{letter-spacing:.2em!important;font-size:13px!important}.ioRealmArms{width:20px!important;height:20px!important}.ioAtlas[data-zoom-band=continent] .ioRealmLabel{letter-spacing:.1em!important;font-size:11px!important;gap:3px!important;padding:2px 3px!important}.ioAtlas[data-zoom-band=continent] .ioRealmArms{width:13px!important;height:13px!important}.ioAtlas[data-zoom-band=continent] .ioPlaceLabel{font-size:11px!important;letter-spacing:.01em!important;-webkit-text-stroke:3.5px #0c0805f0!important;color:#f6ead0!important}.ioLayersPanel{width:min(250px,calc(100vw - 40px))}}
@media (prefers-reduced-motion: reduce){.ioActivity.ioMoving svg,.ioAtlasMist{animation:none}}`;
function injectAtlasStyles() {
  if (document.getElementById('ioAtlasNightCss')) return;
  const st = document.createElement('style'); st.id = 'ioAtlasNightCss'; st.textContent = ATLAS_CSS; document.head.append(st);
}

let instance = null;
export function atlasInstance() { return instance; }

// ctx: {container, api(path, body?), act(path, body) -> Promise (api + refresh), state, notify(msg)}
export async function mountAtlas(ctx) {
  if (instance && !instance.failed) { instance.attach(ctx); return instance; }
  if (!webglAvailable()) throw Error('This device cannot display the terrain atlas (WebGL unavailable).');
  const maplibregl = await loadMapLibre();
  const host = document.createElement('div'); host.className = 'ioAtlas';
  const FIND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>';
  host.innerHTML = '<div class="ioAtlasMap" role="region" aria-label="Interactive world atlas"></div><div class="ioAtlasMist" aria-hidden="true"></div><div class="ioAtlasDepth" aria-hidden="true"></div><div class="ioAtlasFrame" aria-hidden="true"></div>' +
    '<div class="ioAtlasBar"><button type="button" class="ioCtl ioAtlasFind" aria-label="Find a settlement or realm" aria-expanded="false">' + FIND + '</button><input type="search" class="ioAtlasSearch" placeholder="Find a settlement or realm" aria-label="Find a settlement or realm" autocomplete="off">' +
    '<ul class="ioAtlasResults" role="listbox" hidden></ul></div>' +
    '<div class="ioAtlasLayers" role="group" aria-label="Map layers"></div>' +
    '<div class="ioAtlasZoom" role="group" aria-label="Zoom"><button type="button" class="ioCtl ioZoomIn" aria-label="Zoom in">+</button><button type="button" class="ioCtl ioZoomOut" aria-label="Zoom out">\u2212</button>' +
    '<button type="button" class="ioCtl ioLocate" aria-label="Centre the map on you"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button></div>' +
    '<div class="ioAtlasHud" role="region" aria-label="Your character and local conditions"><div class="ioHudHead"><button type="button" class="ioHudMe"><span class="ioSelfFace"></span></button>' +
    '<div class="ioHudText"><b class="ioHudWhere"></b><span class="ioHudRegion"></span></div></div><p class="ioHudSky"></p><p class="ioHudRoad"></p>' +
    '<div class="ioHudBtns"><button type="button" class="ioHudBrowse" aria-expanded="false">Browse settlements</button><button type="button" class="ioHudHome">Return to my location</button></div></div>' +
    '<div class="ioAtlasBrowse" role="dialog" aria-label="Browse settlements" hidden><div class="ioBrowseHead"><b>Settlements</b><button type="button" class="ioCtl ioBrowseClose" aria-label="Close">\u00d7</button></div>' +
    '<input type="search" class="ioBrowseFind" placeholder="Filter by name or region" aria-label="Filter settlements" autocomplete="off"><div class="ioBrowseList"></div></div>' +
    '<div class="ioAtlasLegend" aria-live="polite"></div>' +
    '<div class="ioViewModes" role="group" aria-label="Map view mode">' +
    '<button type="button" data-view="terrain" aria-pressed="false">Terrain</button>' +
    '<button type="button" data-view="political" aria-pressed="true">Political</button>' +
    '<button type="button" data-view="house" aria-pressed="false">House</button></div>' +
    '<div class="ioPolKey" aria-label="Political map legend" hidden></div>' +
    '<div class="ioAtlasCompass" aria-hidden="true">' + COMPASS_SVG + '</div><div class="ioAtlasToast" role="status" hidden></div>';
  ctx.container.append(host);
  const mapEl = host.querySelector('.ioAtlasMap');
  let state = ctx.state, ctxRef = ctx, mapData = null, political = null, live = null;
  const regionName = id => (state?.regions ?? []).find(r => r.id === id)?.name ?? id;
  const touch = matchMedia('(pointer: coarse)').matches;

  const [mapRoot, rivers, rasterUrl] = await Promise.all([
    ctx.api('/map'),
    fetch('/atlas/terrain?lite=1&coast=1').then(r => r.ok ? r.json() : null).catch(() => null),
    rasterSource(rasterWidthFor(host.clientWidth || 400, devicePixelRatio)).catch(() => null),
  ]);
  mapData = mapRoot; globalThis.__ioAtlasData = mapRoot;
  let terrainFallback = null;
  if (!rasterUrl) terrainFallback = await fetch('/atlas/terrain').then(r => r.json()).catch(() => null);

  const ranks = settlementRanks(mapData.settlements ?? [], (mapData.places ?? []).filter(p => p.type === 'kingdom'));
  for (const q of mapData.settlements ?? []) q.rank = ranks.get(q.id) ?? 5;
  // the building tradition of the kingdom a place stands in (its region), for the regional glyphs
  const kingdomOf = new Map((mapData.places ?? []).filter(p => p.type === 'kingdom').map(p => [p.id, p.name]));
  const styleOf = q => { const k = kingdomOf.get(/^region-\d+/.exec(q.id)?.[0]); return GLYPH_STYLE[k] ? k : 'Ashford'; };
  const settlements = {type: 'FeatureCollection', features: (mapData.settlements ?? []).map(q => ({type: 'Feature', properties: {id: q.id, name: q.name, type: q.type, rank: q.rank, style: styleOf(q)}, geometry: {type: 'Point', coordinates: coord(q.mapX ?? q.x, q.mapY ?? q.y)}}))};
  const roads = {type: 'FeatureCollection', features: (mapData.roads ?? []).map(q => ({type: 'Feature', properties: {major: q.major}, geometry: {type: 'LineString', coordinates: q.points.map(p => coord(...p))}}))};
  const empty = {type: 'FeatureCollection', features: []};
  function smoothRivers(fc) { return {...fc, features: (fc.features ?? []).map(f => f.geometry?.type === 'LineString' ? {...f, geometry: {...f.geometry, coordinates: smoothLine(f.geometry.coordinates)}} : f)}; }
  const map = new maplibregl.Map({container: mapEl, center: [0, 0], zoom: 2, minZoom: 1, maxZoom: 9, renderWorldCopies: false, fadeDuration: 0,
    pixelRatio: Math.min(devicePixelRatio || 1, 2), cooperativeGestures: touch, attributionControl: false, maxBounds: [[-30, -40], [30, 40]],
    style: {version: 8, sources: {
      rivers: {type: 'geojson', data: smoothRivers(rivers?.rivers ?? terrainFallback?.rivers ?? empty)},
      terrain: {type: 'geojson', data: terrainFallback?.terrain ?? empty},
      roads: {type: 'geojson', data: roads}, settlements: {type: 'geojson', data: settlements},
      borders: {type: 'geojson', data: empty}, flows: {type: 'geojson', data: empty}},
    layers: [
      {id: 'sea', type: 'background', paint: {'background-color': SEA}},
      {id: 'terrain', type: 'fill', source: 'terrain', paint: {'fill-antialias': false, 'fill-color': ['match', ['get', 'terrain'], 'water', SEA, 'coast', '#c8b48a', 'mountains', '#aaa397', 'highlands', '#a29472', 'forest', '#657c58', 'drylands', '#c5a16c', '#b6b482']}},
      {id: 'provinceBorders', type: 'line', source: 'borders', minzoom: 4.5, filter: ['==', ['get', 'kind'], 'province'], paint: {'line-color': '#4a3a28', 'line-width': .6, 'line-opacity': .45, 'line-dasharray': [1, 2]}},
      {id: 'regionBorders', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'region'], paint: {'line-color': '#4a3a28', 'line-width': 1, 'line-opacity': .6, 'line-dasharray': [3, 2]}},
      {id: 'realmHalo', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'realm'], layout: {'line-join': 'round'}, paint: {'line-color': '#f1e2bb', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2.5, 8, 6], 'line-opacity': .35}},
      {id: 'realmBorders', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'realm'], layout: {'line-join': 'round'}, paint: {'line-color': '#5a2f22', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 1.1, 8, 2.4], 'line-dasharray': [4, 2]}},
      {id: 'rivers', type: 'line', source: 'rivers', paint: {'line-color': '#527e99', 'line-width': ['match', ['get', 'kind'], 'tributary', .8, 1.4]}},
      {id: 'roads', type: 'line', source: 'roads', minzoom: 3.5, filter: ['any', ['get', 'major'], ['>=', ['zoom'], 6]], layout: {'line-join': 'round', 'line-cap': 'round'}, paint: {'line-color': '#7b6038', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['get', 'major'], .8, .3], 10, ['case', ['get', 'major'], 2.6, 1.2]], 'line-opacity': .75}},
      {id: 'flows', type: 'line', source: 'flows', layout: {'line-cap': 'round'}, paint: {'line-color': '#e0b45a', 'line-width': ['interpolate', ['linear'], ['get', 'count'], 1, 2, 10, 6], 'line-opacity': .8, 'line-dasharray': [1, 1.5]}},
    ]}});
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  host.querySelector('.ioZoomIn').onclick = () => map.zoomIn({duration: reduced() ? 0 : 350});
  host.querySelector('.ioZoomOut').onclick = () => map.zoomOut({duration: reduced() ? 0 : 350});
  // Return to my location: navigation only (recentres the map; never travels or changes state).
  const recentre = () => { const p = selfPosition(); if (p) map.flyTo({center: p, zoom: Math.max(map.getZoom(), (baseZoom ?? 2.3) + 3.2), duration: reduced() ? 0 : 900}); };
  host.querySelector('.ioLocate').onclick = recentre;
  host.querySelector('.ioHudHome').onclick = recentre;
  // Panning: markers stop their idle animation so moving them is compositor-only.
  map.on('movestart', () => host.classList.add('ioPanning')); map.on('moveend', () => host.classList.remove('ioPanning'));
  let toastTimer = null;
  function toast(msg) { const t = host.querySelector('.ioAtlasToast'); if (!t || !msg) return; t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4200); }
  const notify = msg => { ctxRef.notify?.(msg); toast(msg); };
  globalThis.__ioAtlasMap = map; // playtest hook (screenshots at fixed zoom levels)

  const realmLabels = [];
  const markers = new Map();
  const nameLabels = new Map(); // settlement name markers in view (applyZoomBand), placed by arrangeLabels
  const layerState = {borders: true, provinces: true, roads: true, trade: true, armies: true, travellers: true, people: true, weather: true, seasons: true};
  injectAtlasStyles();
  let clockOffset = 0, seasonSignature = null;

  // Inspection panels (ui-kit sheets; a bottom sheet on phones) replace the small map popups.
  function sheetAction(a) {
    return {label: a.label, note: a.note, confirm: a.confirm, primary: !!a.travel || !!a.primary, run: async () => {
      if (typeof a.run === 'function') return a.run();
      if (a.open) { ctxRef.open?.(a); return; }
      if (a.travel) { const m = await import('/travel-ui.js?v=9'); return m.confirmTravel({...a.travel, api: ctxRef.api, done: async () => { if (!globalThis.ioTrackEnd) notify(a.label.replace('…', '') + ' — on the way.'); await ctxRef.refresh?.(); }}); }
      await ctxRef.act(a.path, a.body); if (!globalThis.ioTrackEnd) notify(a.label + ' — done.'); // #21: the host reports the server's result in place
    }};
  }
  async function openInspector(kind, id, title, actions) {
    const m = await import('/inspect-ui.js?v=13');
    return m.inspectSheet({kind, id, statusOf: kind === 'place' ? v => { const at = (live?.people ?? []).filter(p => p.place === v.place.id && !p.own); return {route: routeStatus(v), here: hereLine({people: at.length ? at : (v.figures ?? [])}), hereLabel: at.length ? 'Here now' : 'Known here'}; } : null, api: ctxRef.api, fallbackTitle: title, actions: actions.map(sheetAction), onDone: async () => { await ctxRef.refresh?.(); }});
  }
  async function openPopup(lngLat, title, lines, actions, kicker = '') {
    const kit = await import('/ui-kit.js');
    const body = kit.h('div', {class: 'ioInspect'}, ...lines.filter(Boolean).map(t => kit.h('p', {text: t})), ...actions.filter(a => a.note).map(a => kit.h('p', {class: 'ioInspectNote', text: a.note})), !actions.length && lines.length < 2 ? kit.h('p', {class: 'ioInspectNote', text: 'No actions available here right now.'}) : null);
    let box = null;
    const list = [...actions.filter(a => !a.note).map(sheetAction).map(a => ({label: a.label, primary: a.primary, run: async () => {
      if (!a.confirm) { await a.run(); box.close(); return; }
      box.setBody(kit.consequence({notes: [a.confirm]})); // themed confirmation instead of confirm()
      box.setActions([{label: 'Back', run: () => { box.setBody(body); box.setActions(list); }}, {label: a.label, primary: true, run: async () => { await a.run(); box.close(); }}]);
    }})), {label: 'Close', close: true}];
    box = kit.sheet({title, kicker, body, actions: list});
    return box;
  }
  function placeInfo(id) {
    const q = (mapData.settlements ?? []).find(s => s.id === id) ?? (mapData.places ?? []).find(s => s.id === id);
    if (!q) return null;
    const region = q.region ?? id.split('-').slice(0, 2).join('-');
    return {...q, region, regionName: regionName(region)};
  }
  // Selection: a gold ring stays on the place (or person) you picked, so the sheet and the map agree.
  // What the selection ring and route lines currently show. MapLibre keeps no readable copy, and the shell hook (saveView/restoreView) needs one.
  const srcData = new Map();
  function putSrc(id, data) { srcData.set(id, data); map.getSource(id)?.setData(data); }
  let selectedId = null, selectedTerritory = null;
  let viewMode = initialViewMode(location.search);
  host.dataset.viewMode = viewMode;
  function select(lngLat) { if (!lngLat) { selectedId = null; selectedTerritory = null; putSrc('io-selected-territory', {type: 'FeatureCollection', features: []}); } putSrc('io-selected', {type: 'FeatureCollection', features: lngLat ? [{type: 'Feature', properties: {}, geometry: {type: 'Point', coordinates: lngLat}}] : []}); }
  function highlightTerritory({realmIndex = null, regionId = null, label = null, status = null, ruler = null} = {}) {
    selectedTerritory = (realmIndex != null || regionId) ? {realmIndex, regionId, label, status, ruler} : null;
    if (political) putSrc('io-selected-territory', buildTerritoryOutline(political.borders, {realmIndex, regionId}));
    renderPoliticalLegend();
  }
  let anchorBins = null;
  function onSettlement(pos) {
    if (!pos) return false;
    if (!anchorBins) { anchorBins = new Map(); for (const q of mapData.settlements ?? []) { const c = coord(q.mapX ?? q.x, q.mapY ?? q.y), k = Math.round(c[0] * 20) + ',' + Math.round(c[1] * 20); (anchorBins.get(k) ?? anchorBins.set(k, []).get(k)).push(c); } }
    const bx = Math.round(pos[0] * 20), by = Math.round(pos[1] * 20);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const c of anchorBins.get((bx + dx) + ',' + (by + dy)) ?? []) if (Math.hypot(c[0] - pos[0], c[1] - pos[1]) < .04) return true;
    return false;
  }
  function showSettlement(id) {
    const q = placeInfo(id); if (!q) return;
    select(coord(q.mapX ?? q.x, q.mapY ?? q.y)); selectedId = q.id; arrangeLabels();
    const realm = political?.realms.find(r => r.regions.includes(q.region));
    highlightTerritory({realmIndex: realm?.index ?? null, regionId: q.region, label: q.regionName, status: realm?.sovereignty ?? 'lawful', ruler: realm?.ownerName ?? realm?.name ?? null});
    const lines = [q.type.replace(/^./, c => c.toUpperCase()) + ' in ' + q.regionName, realm ? 'Held by ' + (realm.ownerName ?? realm.name) : ''].filter(Boolean);
    const r = (state?.regions ?? []).find(x => x.id === q.region);
    if (r && r.unrest != null) lines.push('Unrest ' + r.unrest + ' · Loyalty ' + r.loyalty);
    openInspector('place', q.id, q.name, settlementActions(q, state));
  }
  function flyTo(q) {
    const target = q.type === 'kingdom' ? {center: coord(q.x, q.y), zoom: 4} : {center: coord(q.mapX ?? q.x, q.mapY ?? q.y), zoom: 8};
    map.flyTo({...target, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900});
  }

  let seasonNow = null;
  // Luminance of the painted terrain at the ground layer's resolution (its baked relief), read once.
  const lightJobs = new Map();
  const terrainLight = (W, H) => lightJobs.get(W) ?? lightJobs.set(W, (async () => {
    if (!rasterUrl) return null;
    try {
      const img = new Image(); img.src = rasterUrl; await img.decode();
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H);
      const sea = out.sea = new Uint8Array(W * H); // the painted coast (finer than the 1-league grid): teal water: blue and green both well above red
      for (let i = 0, j = 0; j < out.length; i += 4, j++) { out[j] = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; sea[j] = d[i + 2] > d[i] + 12 && d[i + 2] >= d[i + 1] - 6 && d[i + 1] > d[i] + 14 ? 1 : 0; }
      return out;
    } catch { return null; }
  })()).get(W);
  let seasonJob = 0;
  async function renderSeason(sz) {
    seasonNow = sz.season; host.dataset.season = sz.season; renderLegend();
    const job = ++seasonJob, {cols, rows, data} = sz.grid, scale = host.clientWidth < 600 ? 2 : 3;
    await new Promise(r => setTimeout(r, 0)); // after the first paint, never in its way
    const light = await terrainLight(cols * scale, rows * scale);
    if (job !== seasonJob) return;
    // a band of rows per idle slice, so no single task blocks input (the whole pass is ~150-250 ms on a slow device)
    const codes = decodeGrid(data, cols * rows), W = cols * scale, H = rows * scale, out = {ground: new Uint8ClampedArray(W * H * 4), veil: new Uint8ClampedArray(W * H * 4), prep: groundPrep(codes, cols, rows), width: W, height: H};
    const idle = globalThis.requestIdleCallback ?? (f => setTimeout(() => f({timeRemaining: () => 8}), 16));
    let busy = 0, longest = 0;
    for (let y = 0; y < H; y += 24) {
      const t = await new Promise(r => idle(r, {timeout: 400})); if (job !== seasonJob) return; void t;
      const t1 = performance.now(); groundPixels(codes, cols, rows, sz.season, {scale, light, out, from: y, to: y + 24}); const d = performance.now() - t1; busy += d; longest = Math.max(longest, d);
    }
    const urlOf = px => { const c = document.createElement('canvas'); c.width = out.width; c.height = out.height; const g = c.getContext('2d'), im = g.createImageData(out.width, out.height); im.data.set(px); g.putImageData(im, 0, 0); return c.toDataURL('image/png'); };
    const url = urlOf(out.ground), veil = urlOf(out.veil);
    globalThis.__ioAtlasGround = {ms: Math.round(busy), longestMs: Math.round(longest), size: [out.width, out.height], relief: !!light};
    if (map.getSource('seasonTint')) map.getSource('seasonTint').updateImage({url, coordinates: ATLAS_EXTENT});
    else { map.addSource('seasonTint', {type: 'image', url, coordinates: ATLAS_EXTENT}); map.addLayer({id: 'seasonTint', type: 'raster', source: 'seasonTint', layout: {visibility: layerState.seasons ? 'visible' : 'none'}, paint: {'raster-resampling': 'linear', 'raster-fade-duration': 0, 'raster-opacity': ['interpolate', ['linear'], ['zoom'], (baseZoom ?? 2.3) + 3, .92, (baseZoom ?? 2.3) + 4.2, .45]}}, map.getLayer('coastSurf') ? 'coastSurf' : 'provinceBorders'); } // softer up close, where its 3-per-league cells would show at the coast
    // the weather veil: at the continent zoom, gone by the kingdom zoom (magnified streaks read as scratches; the 3D scenes carry weather up close)
    const B = baseZoom ?? 2.3;
    if (map.getSource('weatherVeil')) map.getSource('weatherVeil').updateImage({url: veil, coordinates: ATLAS_EXTENT});
    else { map.addSource('weatherVeil', {type: 'image', url: veil, coordinates: ATLAS_EXTENT}); map.addLayer({id: 'weatherVeil', type: 'raster', source: 'weatherVeil', layout: {visibility: layerState.weather ? 'visible' : 'none'}, paint: {'raster-resampling': 'linear', 'raster-fade-duration': 0, 'raster-opacity': ['interpolate', ['linear'], ['zoom'], B + 1, .9, B + 2.1, 0]}}, 'provinceBorders'); }
  }
  function destinationActions(item) {
    const to = item.to ?? item.destination; if (!to) return [];
    const q = (mapData.places ?? []).find(p => p.id === to);
    return q ? [{label: 'Show ' + (q.name ?? 'its destination') + ' on the map', run: () => flyTo(q)}] : [];
  }
  // the smooth realm tint replaces the cell image once the first frame is up (idle time, same size as the ground
  // layer so the painted-coast sample is shared); a newer political state cancels an older pass
  let tintJob = 0;
  async function smoothTint(p, mode = viewMode) {
    if (!p || mode === 'terrain') return;
    const job = ++tintJob, {cols, rows, data} = p.grid, scale = host.clientWidth < 600 ? 4 : 6;
    await new Promise(r => (globalThis.requestIdleCallback ?? (f => setTimeout(f, 50)))(r, {timeout: 1500}));
    const light = await terrainLight(cols * scale, rows * scale); if (job !== tintJob) return;
    const t0 = performance.now();
    const colors = new Map(p.realms.map(r => [r.index, hexToRgb(r.politicalColor ?? r.color)]));
    const patterns = new Map(p.realms.map(r => [r.index, r.pattern ?? 'solid']));
    const contested = new Set(p.contested.flatMap(c => p.realms.filter(r => r.regions.includes(c.region)).map(r => r.index)));
    const occupied = new Set((p.occupied ?? []).flatMap(c => p.realms.filter(r => r.regions.includes(c.region)).map(r => r.index)));
    const provinceGrid = mode === 'house' && p.provinceGrid ? decodeGrid(p.provinceGrid.data, cols * rows) : null;
    const provinceShades = mode === 'house' && live?.houses?.length ? new Map(live.houses.map(h => [h.index, hexToRgb(h.shadeColor)])) : null;
    const grid = decodeGrid(data, cols * rows), W = cols * scale, H = rows * scale, px = new Uint8ClampedArray(W * H * 4), idle = globalThis.requestIdleCallback ?? (f => setTimeout(f, 16));
    let busy = 0;
    for (let y = 0; y < H; y += 40) { await new Promise(r => idle(r, {timeout: 400})); if (job !== tintJob) return; const t1 = performance.now(); tintPixels(grid, cols, rows, colors, contested, {scale, sea: light?.sea ?? null, px, from: y, to: y + 40, mode, patterns, occupied, provinceGrid, provinceShades}); busy += performance.now() - t1; }
    const out = {width: W, height: H, px};
    const c = document.createElement('canvas'); c.width = out.width; c.height = out.height; const g = c.getContext('2d'), im = g.createImageData(out.width, out.height); im.data.set(out.px); g.putImageData(im, 0, 0);
    if (job !== tintJob) return;
    map.getSource('realmTint')?.updateImage({url: c.toDataURL('image/png'), coordinates: ATLAS_EXTENT});
    globalThis.__ioAtlasTint = {ms: Math.round(busy), totalMs: Math.round(performance.now() - t0), size: [out.width, out.height], coast: !!light?.sea, mode};
  }
  function renderPoliticalLegend() {
    const box = host.querySelector('.ioPolKey');
    if (!box) return;
    const rows = accessibleLegendRows(political, viewMode, live?.houses ?? []);
    if (!rows.length || viewMode === 'terrain') { box.hidden = true; return; }
    box.hidden = false;
    const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
    const modeLabel = viewMode === 'house' ? 'House &amp; Lordship View' : 'Political Sovereignty';
    const swatches = rows.slice(0, 6).map(r => `<div class="ioPolSwatch" title="${esc(r.name)} (${esc(r.pattern)}) — ${esc(r.ownerLabel)}"><span class="ioPolBox pat-${esc(r.pattern)}" style="background-color:${esc(r.color)}"></span><span>${esc(r.name)}</span></div>`).join('');
    const sel = selectedTerritory?.label ? `<div class="ioPolSel">Selected: <strong>${esc(selectedTerritory.label)}</strong>${selectedTerritory.ruler ? ' · ' + esc(selectedTerritory.ruler) : ''}${selectedTerritory.status && selectedTerritory.status !== 'lawful' ? ' · ' + esc(selectedTerritory.status) : ''}</div>` : '';
    const realmCount = political?.realms?.length ?? rows.length;
    box.innerHTML = `<div class="ioPolKeyTitle"><span>${modeLabel}</span><span>${realmCount} realms</span></div>` +
      `<div class="ioPolSwatches">${swatches}</div>` +
      `<div class="ioPolStates"><span class="ioPolSwatch"><span class="ioPolBox" style="background:#5b6770"></span>Lawful</span><span class="ioPolSwatch"><span class="ioPolBox pat-contested"></span>Contested</span><span class="ioPolSwatch"><span class="ioPolBox pat-occupied"></span>Occupied</span></div>` + sel;
  }
  function applyViewMode(mode) {
    if (!VIEW_MODES.includes(mode)) return;
    viewMode = mode; host.dataset.viewMode = mode;
    for (const btn of host.querySelectorAll('.ioViewModes button')) btn.setAttribute('aria-pressed', String(btn.dataset.view === mode));
    const showTint = mode !== 'terrain' && layerState.borders;
    if (map.getLayer('realmTint')) map.setLayoutProperty('realmTint', 'visibility', showTint ? 'visible' : 'none');
    if (map.getLayer('realmBorders')) {
      if (mode === 'terrain') {
        map.setPaintProperty('realmBorders', 'line-color', '#5a2f22');
        map.setPaintProperty('realmBorders', 'line-width', ['interpolate', ['linear'], ['zoom'], 2, 1.1, 8, 2.4]);
        map.setPaintProperty('realmBorders', 'line-dasharray', [4, 2]);
      } else {
        map.setPaintProperty('realmBorders', 'line-color', '#1f1610');
        map.setPaintProperty('realmBorders', 'line-width', ['interpolate', ['linear'], ['zoom'], 2, 2.0, 8, 3.8]);
        map.setPaintProperty('realmBorders', 'line-dasharray', [1, 0]);
      }
    }
    if (map.getLayer('realmHalo')) map.setPaintProperty('realmHalo', 'line-opacity', mode === 'terrain' ? .35 : .68);
    if (map.getLayer('provinceBorders')) {
      map.setLayerZoomRange('provinceBorders', mode === 'house' ? 1 : 4.5, 24);
      map.setPaintProperty('provinceBorders', 'line-opacity', mode === 'house' ? .75 : .48);
      map.setPaintProperty('provinceBorders', 'line-width', mode === 'house' ? 1.1 : .65);
    }
    if (political && mode !== 'terrain') {
      const url = tintImage(political, mode, live?.houses ?? []);
      if (map.getSource('realmTint')) map.getSource('realmTint').updateImage({url, coordinates: ATLAS_EXTENT});
      smoothTint(political, mode);
    }
    renderPoliticalLegend();
    arrangeLabels();
  }
  for (const btn of host.querySelectorAll('.ioViewModes button')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === viewMode));
    btn.onclick = () => applyViewMode(btn.dataset.view);
  }
  function renderPolitical(p) {
    if (!p) return;
    political = p;
    map.getSource('borders')?.setData(p.borders);
    const contestedRegions = new Set([...(p.contested ?? []).map(c => c.region), ...(p.occupied ?? []).map(o => o.region)]);
    const contestedLines = {type: 'FeatureCollection', features: (p.borders?.features ?? []).filter(f => f.properties?.kind !== 'province' && (f.properties?.regions ?? []).some(r => contestedRegions.has(r)))};
    putSrc('io-contested-borders', contestedLines);
    const url = tintImage(p, viewMode === 'terrain' ? 'political' : viewMode, live?.houses ?? []);
    if (map.getSource('realmTint')) map.getSource('realmTint').updateImage({url, coordinates: ATLAS_EXTENT});
    else { map.addSource('realmTint', {type: 'image', url, coordinates: ATLAS_EXTENT}); map.addLayer({id: 'realmTint', type: 'raster', source: 'realmTint', layout: {visibility: viewMode !== 'terrain' && layerState.borders ? 'visible' : 'none'}, paint: {'raster-resampling': 'linear', 'raster-fade-duration': 0}}, 'provinceBorders'); }
    applyViewMode(viewMode);
    for (const m of realmLabels) m.remove();
    realmLabels.length = 0;
    for (const realm of p.realms) {
      if (!realm.anchor) continue;
      const label = document.createElement('button'); label.type = 'button'; label.className = 'ioRealmLabel';
      label.innerHTML = '<svg class="ioRealmArms" viewBox="0 0 32 32" width="18" height="18" aria-hidden="true">' + shieldSvg(realm.arms, realm.politicalColor ?? realm.color, 6, 1, 20) + '</svg>'; label.append(document.createTextNode(realm.name)); label.title = realm.ownerName ? 'Held by ' + realm.ownerName : realm.name;
      label.onclick = () => { highlightTerritory({realmIndex: realm.index, regionId: realm.regions[0] ?? null, label: realm.name, status: realm.sovereignty ?? 'lawful', ruler: realm.ownerName ?? 'Crown lands'}); map.flyTo({center: realm.anchor, zoom: Math.max(map.getZoom(), 3.6)}); openPopup(realm.anchor, realm.name, [realm.ownerName ? 'Ruler: ' + realm.ownerName : 'Crown lands', 'Status: ' + (realm.sovereignty ?? 'lawful'), 'Regions: ' + realm.regions.map(regionName).join(', ')], []); };
      realmLabels.push(opaqueOnTerrain(new maplibregl.Marker({element: label, opacityWhenCovered: '1'})).setLngLat(realm.anchor).addTo(map));
    }
    arrangeLabels();
    renderLegend();
    renderPoliticalLegend();
  }
  // Labels: realm names first (clear of the map's own controls), then settlement names by tier and rank,
  // each on the first free side of its icon, clear of controls, movers and the icons of other named places.
  const phone = () => host.clientWidth < 600;
  // Label sizes: settlement names are measured once (their text never changes), realm labels every time.
  const sizeOf = (el, fresh = false) => { if (!fresh && el._ioSize) return el._ioSize; const v = [el.offsetWidth, el.offsetHeight]; if (!v[0]) return [60, 14]; if (!fresh) el._ioSize = v; return v; };
  function chromeBoxes(origin) {
    const boxes = [];
    const shell = document.body.classList.contains('ioMapFirst') ? [...document.querySelectorAll('.ioCrumb, .ioResume:not([hidden])')] : []; // the shell's pill and chip float over the map (#14a)
    for (const el of [...host.querySelectorAll('.ioAtlasFind, .ioAtlasSearch, .ioAtlasResults:not([hidden]), .ioAtlasLegend, .ioViewModes, .ioPolKey:not([hidden]), .ioAtlasCompass, .ioAtlasLayers > button, .ioLayersPanel:not([hidden]), .ioAtlasZoom, .maplibregl-ctrl-group, .ioAtlasHud, .ioAtlasBrowse:not([hidden])'), ...shell]) {
      if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      boxes.push({l: r.left - origin.left, t: r.top - origin.top, r: r.right - origin.left, b: r.bottom - origin.top});
    }
    return boxes;
  }
  function arrangeLabels() {
    if (!host.isConnected) return;
    const origin = mapEl.getBoundingClientRect(), width = origin.width, height = origin.height;
    if (!width || !height) return;
    const chrome = chromeBoxes(origin);
    const realms = layerState.borders ? realmLabels : [];
    // every kingdom keeps its name on screen: centred on its heartland, else just below or above it, clear of the controls
    // the selected place and the nearby capitals are named first, clear only of the controls: always legible
    // a label must clear other glyphs but never its own: its gap stays wider than the glyph keep-out plus padding
    const compact = phone() && host.dataset.zoomBand === 'continent', {half, pad, gap} = nameSpacing(compact, phone(), host.dataset.zoomBand);
    const cands = [], dots = [];
    for (const [id, m] of nameLabels) {
      const p = map.project(m.getLngLat()), [w, h] = sizeOf(m.getElement());
      cands.push({id, x: p.x, y: p.y, w, h, gap, rank: m._ioRank, type: m._ioType, order: m._ioOrder ?? 0});
      dots.push({l: p.x - half, t: p.y - half, r: p.x + half, b: p.y + half}); // the glyph itself (bigger on a phone continent)
    }
    const me = selfPosition(), meXY = me ? map.project(me) : null;
    const key = keyCapitals(cands, {self: meXY ? [meXY.x, meXY.y] : null, centre: [width / 2, height / 2]});
    if (selectedId && nameLabels.has(selectedId)) key.add(selectedId);
    for (const c of cands) c.priority = namePriority(c.type, c.order, {selected: c.id === selectedId, key: key.has(c.id)});
    const keyPick = placeLabels(cands.filter(c => key.has(c.id)), {width, height, obstacles: chrome, pad: 3});
    const keyBoxes = [...keyPick.values()].filter(Boolean).map(v => v.box);
    const realmPick = placeLabels(realms.map((m, i) => { const p = map.project(m.getLngLat()), [w, h] = sizeOf(m.getElement(), true); return {id: 'realm-' + i, x: p.x, y: p.y, w, h, priority: i, sides: REALM_LABEL_SIDES, gap: 2, shifts: realmShifts(w, h)}; }), {width, height, obstacles: [...chrome, ...keyBoxes], pad: 4});
    realms.forEach((m, i) => { const v = realmPick.get('realm-' + i), el = m.getElement(); el.style.visibility = v ? 'visible' : 'hidden'; if (v) { const [w, h] = sizeOf(el, true), o = labelOffset(v.side, w, h, 2), s = v.shift ?? [0, 0]; m.setOffset([o[0] + s[0], o[1] + s[1]]); el.dataset.side = v.side; } });
    const movers = [];
    const moverSize = host.dataset.zoomBand === 'continent' ? 26 : 34;
    for (const entry of markers.values()) { if (moverSize === 26 && entry.item?.kind === 'traveller') continue; const p = map.project(entry.marker.getLngLat()); if (p.x > -40 && p.y > -40 && p.x < width + 40 && p.y < height + 40) movers.push({l: p.x - moverSize / 2, t: p.y - moverSize / 2, r: p.x + moverSize / 2, b: p.y + moverSize / 2}); }
    for (const m of peopleMarkers.values()) { const r = m.getElement().getBoundingClientRect(); if (r.width) movers.push({l: r.left - origin.left, t: r.top - origin.top, r: r.right - origin.left, b: r.bottom - origin.top}); }
    // your own marker (a tall pin) and any party marker larger than the nominal box: their drawn size is the keep-out
    let own = null; try { own = self.marker?.getElement(); } catch {} // (declared further down in mount)
    for (const el of [own, ...[...markers.values()].map(e => e.marker.getElement())]) { if (!el || el.hidden) continue; const r = el.getBoundingClientRect(); if (r.width > moverSize || r.height > moverSize) movers.push({l: r.left - origin.left, t: r.top - origin.top, r: r.right - origin.left, b: r.bottom - origin.top}); }
    const placedRealms = [...realmPick.values()].filter(Boolean).map(v => v.box);
    // everyone else: by priority, clear of controls, kingdom names, movers, glyphs and the key names (wider spacing on a phone continent)
    const pick = placeLabels(cands.filter(c => !key.has(c.id)), {width, height, obstacles: [...chrome, ...keyBoxes, ...placedRealms, ...movers, ...dots], pad});
    for (const [id, v] of keyPick) pick.set(id, v);
    globalThis.__ioAtlasKeyNames = [...keyPick].filter(([, v]) => v).map(([id]) => nameLabels.get(id)?.getElement().textContent); // diagnostics: the always-named places
    let shown = 0;
    for (const [id, m] of nameLabels) {
      const v = pick.get(id), el = m.getElement();
      if (!v) { el.style.visibility = 'hidden'; continue; }
      const [w, h] = sizeOf(el); m.setOffset(labelOffset(v.side, w, h)); el.style.visibility = 'visible'; el.dataset.side = v.side; shown++;
    }
    host.dataset.labels = String(shown);
  }
  function tween(marker, to) {
    const from = marker.getLngLat(), start = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || Math.hypot(from.lng - to[0], from.lat - to[1]) < 1e-6) { marker.setLngLat(to); return; }
    const step = now => { const t = Math.min(1, (now - start) / 1200), e = t * (2 - t); marker.setLngLat([from.lng + (to[0] - from.lng) * e, from.lat + (to[1] - from.lat) * e]); if (t < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function moverClick(entry) {
    return e => { e.stopPropagation(); const cur = entry.item; if (cur.kind === 'army' && cur.stale) return openPopup(cur.position, cur.commander ? cur.commander + '\u2019s army' : 'Reported army', [describeActivity(cur, regionName), cur.confidence != null ? 'Your agents rated the report ' + cur.confidence + '% reliable.' : null, 'This is old news, not live sight: travel there or send scouts to learn more.'], [], 'Last reported'); if (cur.kind === 'army' && cur.actorId) { const acts = armyActions(cur, state); return openInspector('army', cur.actorId, cur.own ? 'Your army' : cur.commander ?? 'Army', acts.length ? [...acts, militaryHandoff(cur)] : acts); } if (['traveller', 'fleet', 'column'].includes(cur.kind) || cur.merchant) return openPopup(cur.position, activityTitle(cur), [describeActivity(cur, regionName), cur.relation === 'allied' ? 'Allied: their movements are shared with you.' : cur.relation === 'observed' ? 'Seen in lands you observe.' : null], destinationActions(cur), regionName(cur.region ?? cur.from ?? '')); if ((cur.kind === 'caravan' || cur.kind === 'ship') && cur.id) return openInspector('convoy', cur.id, cur.kind === 'ship' ? 'Merchant ship' : 'Caravan', []); openPopup(cur.position, cur.kind.replace(/^./, c => c.toUpperCase()), [describeActivity(cur, regionName)], armyActions(cur, state), regionName(cur.region ?? cur.from ?? '')); };
  }
  const CLUSTER_ART = {army: armyArt({strength: 'host'}, '#8f3a2b'), caravan: ART.caravan, traveller: EXTRA_ART.traveller, fleet: EXTRA_ART.fleet, campaign: ART.campaign};
  function renderActivity(data) {
    if (!data) return;
    live = data;
    map.getSource('flows')?.setData({type: 'FeatureCollection', features: (data.flows ?? []).map(f => ({type: 'Feature', properties: {count: f.count, goods: f.goods.join(', ')}, geometry: {type: 'LineString', coordinates: f.coordinates}}))});
    const keep = new Set();
    const visibleItems = (data.items ?? []).filter(item => ['army', 'column', 'fleet'].includes(item.kind) ? layerState.armies : ['caravan', 'ship'].includes(item.kind) ? layerState.trade : item.kind === 'traveller' ? layerState.travellers : item.kind === 'weather' ? layerState.weather : true);
    // At the continent zoom, movers in one region become one aggregate marker (yours always stay individual).
    const {singles, clusters} = clusterMovers(visibleItems, host.dataset.zoomBand);
    for (const item of singles) {
      keep.add(item.id);
      let entry = markers.get(item.id);
      const svg = activityArt(item), at = item.motion ? motionPoint(item, Date.now() + clockOffset) : item.position;
      if (entry?.cluster) { entry.marker.remove(); markers.delete(item.id); entry = null; }
      if (!entry) {
        const node = document.createElement('button'); node.type = 'button';
        entry = {node, marker: opaqueOnTerrain(new maplibregl.Marker({element: node, opacityWhenCovered: '1'})).setLngLat(at).addTo(map), svg: null};
        node.onclick = moverClick(entry);
        markers.set(item.id, entry);
      } else if (item.motion) entry.marker.setLngLat(at); else tween(entry.marker, item.position);
      // Swap only our own classes: MapLibre's maplibregl-marker classes (absolute position, anchor) must stay, or
      // every marker after the first falls into the normal flow, drawn sideways from where it is (atlas round 2).
      const cls = ['ioActivity', 'ioActivity-' + item.kind, item.own && 'ioOwn', item.stale && 'ioStale', item.relation === 'allied' && 'ioAllied', item.motion && 'ioMoving', item.paused && 'ioPaused'].filter(Boolean);
      if (entry.cls) entry.node.classList.remove(...entry.cls);
      entry.node.classList.add(...cls); entry.cls = cls;
      entry.node.style.zIndex = String(moverLayer(item)); // your own forces on top where parties share a spot
      if (entry.svg !== svg) { entry.node.innerHTML = '<svg viewBox="0 -10 44 44" width="40" height="40" aria-hidden="true">' + svg + '</svg>'; entry.svg = svg; }
      entry.item = item;
      // a party halted at a settlement stands just left of it, so the settlement itself stays clickable
      entry.marker.setOffset(!item.motion && !item.own && onSettlement(item.position) ? [-(phone() ? 26 : 30), 0] : [0, 0]);
      entry.node.setAttribute('aria-label', describeActivity(item, regionName));
      entry.node.title = describeActivity(item, regionName);
    }
    for (const c of clusters) {
      keep.add(c.id);
      let entry = markers.get(c.id);
      if (!entry) {
        const node = document.createElement('button'); node.type = 'button'; node.classList.add('ioCluster');
        entry = {node, cluster: true, marker: opaqueOnTerrain(new maplibregl.Marker({element: node, opacityWhenCovered: '1'})).setLngLat(c.position).addTo(map)};
        node.onclick = e => { e.stopPropagation(); map.flyTo({center: entry.item.position, zoom: (baseZoom ?? 2.3) + 2.2, duration: reduced() ? 0 : 800}); };
        markers.set(c.id, entry);
      } else entry.marker.setLngLat(c.position);
      const sig = c.lead + c.count;
      if (entry.sig !== sig) { entry.node.innerHTML = '<svg viewBox="0 -10 44 44" aria-hidden="true">' + (CLUSTER_ART[c.lead] ?? ART.caravan) + '</svg><b>' + c.count + '</b>'; entry.sig = sig; }
      const summary = Object.entries(c.kinds).map(([k, n]) => n + ' ' + (k === 'army' ? (n === 1 ? 'army' : 'armies') : k === 'caravan' ? (n === 1 ? 'convoy' : 'convoys') : k + (n === 1 ? '' : 's'))).join(', ');
      entry.item = c; entry.node.style.zIndex = '3';
      entry.node.setAttribute('aria-label', summary + ' in ' + regionName(c.region) + ' — zoom in to see each');
      entry.node.title = entry.node.getAttribute('aria-label');
    }
    for (const [id, entry] of markers) if (!keep.has(id)) { entry.marker.remove(); markers.delete(id); }
    // Today's leg of every visible moving party: where it is heading on its real road before tomorrow.
    map.getSource('io-legs')?.setData({type: 'FeatureCollection', features: (data.items ?? []).filter(i => i.motion?.segment?.length > 1 && keep.has(i.id)).map(i => ({type: 'Feature', properties: {own: !!i.own, kind: i.kind}, geometry: {type: 'LineString', coordinates: i.motion.segment}}))});
    renderPeople();
    renderLegend(); arrangeLabels();
  }
  // Named people (server-filtered: yourself, and adult non-player characters in lands you observe). You are
  // always drawn; others only at the local zoom and only inside the view, so the DOM stays small.
  const peopleMarkers = new Map();
  function renderPeople() {
    const list = live?.people ?? [], band = host.dataset.zoomBand, b = map.getBounds(), keepP = new Set();
    const inView = p => p.position[0] > b.getWest() && p.position[0] < b.getEast() && p.position[1] > b.getSouth() && p.position[1] < b.getNorth();
    let shown = 0;
    // people standing at a settlement fan out beside it, so the settlement itself stays clickable
    const atPlace = new Map();
    for (const p of peopleForBand(list.filter(p => !p.own && layerState.people && inView(p)), band, phone() ? 14 : 30)) { // you: the self medallion (placeSelf)
      shown++;
      keepP.add(p.id);
      let m = peopleMarkers.get(p.id);
      if (!m) {
        const node = document.createElement('button'); node.type = 'button'; node.classList.add('ioPerson', ...(p.own ? ['ioYou'] : [])); node.dataset.id = p.id;
        node.innerHTML = (p.own || (p.tier ?? 2) > 1 ? personPinSvg(p.own) : personCrestSvg(p)) + '<span class="ioPersonName"></span>' + (p.role ? '<span class="ioPersonRole"></span>' : '');
        if (!p.own && (p.tier ?? 2) <= 1) node.classList.add('ioNotable');
        m = opaqueOnTerrain(new maplibregl.Marker({element: node, anchor: 'top', offset: [0, -28], opacityWhenCovered: '1'})).setLngLat(p.position).addTo(map);
        node.onclick = e => { e.stopPropagation(); showPerson(m._ioPerson); };
        peopleMarkers.set(p.id, m);
      } else m.setLngLat(p.position);
      const node = m.getElement(); m._ioPerson = p;
      const fan = p.own ? null : p.place ?? (p.approximate ? 'near:' + p.region : null); // approximate people sit by their region's seat
      if (fan) { const i = atPlace.get(fan) ?? 0; atPlace.set(fan, i + 1); const half = Math.ceil((node.offsetWidth || 120) / 2); m.setOffset([(phone() ? 22 : 28) + half, -28 - i * (phone() ? 40 : 46)]); } // the whole button clears the settlement: its left edge starts beside it; several stack upward else m.setOffset([0, -28]);
      node.querySelector('.ioPersonName').textContent = p.own ? 'You' : p.name;
      const role = node.querySelector('.ioPersonRole'); if (role) role.textContent = p.role ?? '';
      node.style.zIndex = p.own ? '40' : '8';
      node.setAttribute('aria-label', (p.own ? 'You, ' + p.name : p.name + (p.role ? ', ' + p.role : '')) + (p.placeName ? ' — at ' + p.placeName : p.regionName ? ' — in ' + p.regionName : ''));
    }
    for (const [id, m] of peopleMarkers) if (!keepP.has(id)) { m.remove(); peopleMarkers.delete(id); }
    host.dataset.people = String(shown);
    placeSelf();
  }
  function showPerson(p) {
    if (!p) return;
    select(p.position);
    const place = p.place ? placeInfo(p.place) : null;
    const rel = {allied: 'Allied to you', realm: 'Of your realm', foreign: 'Of a foreign realm'}[p.relation];
    const lines = [p.own ? 'This is you: ' + p.name + '.' : (p.role ?? 'A person of note') + (rel ? ' · ' + rel : ''), place ? 'At ' + place.name + ' in ' + place.regionName : p.regionName ? 'Somewhere in ' + p.regionName + (p.approximate ? ' (exact whereabouts not known to you)' : '') : null];
    const acts = personActions(p, place, state);
    if (!place && p.region) { const seat = (mapData.places ?? []).find(q => q.id === p.region); if (seat) acts.push({label: 'Show ' + seat.name + ' on the map', run: () => flyTo(seat)}); }
    if (!p.own && p.region === (state?.actor?.regionId ?? state?.region?.id)) acts.push({label: 'People of the realm', open: 'page', page: 'People of the realm'});
    openPopup(p.position, p.own ? 'You' : p.name, lines, acts, p.own ? p.name : 'Person');
  }
  // Where you are: your own journey or army if you are moving, otherwise where you stand.
  function selfPosition() {
    const own = (live?.items ?? []).find(i => i.own && (i.kind === 'traveller' || (i.kind === 'army' && i.marching)));
    if (own) return own.motion ? motionPoint(own, Date.now() + clockOffset) : own.position;
    const me = (live?.people ?? []).find(p => p.own); if (me) return me.position;
    const seat = (mapData.places ?? []).find(q => q.id === (state?.actor?.regionId ?? state?.region?.id));
    return seat ? coord(seat.x, seat.y) : null;
  }
  // Your own character (#15, distant marker): your approved portrait when one is assigned to you (served by
  // /cinematic/portrait, which applies the approval and privacy rules), otherwise your arms and monogram. It
  // stands at your authoritative position (journey or march interpolated by the server clock, else where the
  // world records you) and glides rather than jumps when that changes. Clicking it opens your character.
  // Hook for the close-zoom animated figure: instance.self.setFigure(element | null).
  const self = {marker: null, figure: null, face: null, faceFor: null, placed: false, gliding: false};
  const token = () => { try { return sessionStorage.getItem('token') ?? localStorage.getItem('token'); } catch { return null; } };
  function faceNode() {
    if (self.face) return self.face.cloneNode(true);
    const span = document.createElement('span'); span.innerHTML = selfCrestSvg(state?.actor?.name ?? '', live?.self?.arms ?? null); return span.firstChild;
  }
  function paintFaces() {
    const marker = self.marker?.getElement().querySelector('.ioSelfFace');
    if (marker && !self.figure) marker.replaceChildren(faceNode());
    host.querySelector('.ioHudMe .ioSelfFace')?.replaceChildren(faceNode());
  }
  function loadFace() {
    const id = state?.actor?.id; if (!id || self.faceFor === id) return;
    self.faceFor = id; self.face = null; paintFaces();
    import('/cinematic-ui.js?v=4').then(ui => ui.portraitImage(id, token(), {alt: '', className: 'ioSelfPortrait', eager: true})).then(img => {
      if (img && self.faceFor === id) { img.removeAttribute('loading'); self.face = img; paintFaces(); }
    }).catch(() => {});
  }
  const openSelf = () => ctxRef.open?.({open: 'page', page: 'Overview'});
  host.querySelector('.ioHudMe').onclick = openSelf;
  function placeSelf() {
    const p = selfPosition();
    if (!p) { self.marker?.getElement().setAttribute('hidden', ''); return; }
    if (!self.marker) {
      const node = document.createElement('button'); node.type = 'button'; node.classList.add('ioSelf');
      node.innerHTML = '<span class="ioSelfFace"></span><span class="ioSelfTail" aria-hidden="true"></span>';
      node.onclick = e => { e.stopPropagation(); openSelf(); };
      self.marker = opaqueOnTerrain(new maplibregl.Marker({element: node, anchor: 'bottom', opacityWhenCovered: '1'})).setLngLat(p).addTo(map);
      paintFaces();
    }
    const node = self.marker.getElement(); node.removeAttribute('hidden');
    const moving = (live?.items ?? []).some(i => i.own && i.motion), beside = !moving && onSettlement(p);
    node.classList.toggle('ioSelfBeside', beside); // at a settlement: up and to the left, so the settlement stays clickable
    self.marker.setOffset(beside ? [-(phone() ? 24 : 28), -14] : [0, moving ? -14 : -4]);
    const name = state?.actor?.name ?? 'your character', where = hudModel({state, live, where: globalThis.__ioWhere}).location;
    node.setAttribute('aria-label', 'You, ' + name + ' — ' + where + '. Open your character'); node.title = name + ' — ' + where;
    if (!self.placed) { self.marker.setLngLat(p); self.placed = true; return; }
    if (self.gliding) return;
    const from = self.marker.getLngLat(), far = Math.hypot(p[0] - from.lng, p[1] - from.lat) > .02;
    if (!far || reduced() || document.hidden) { self.marker.setLngLat(p); return; }
    self.gliding = true; const start = performance.now();
    const step = now => { const t = Math.min(1, (now - start) / 1200), e = t * (2 - t); self.marker.setLngLat([from.lng + (p[0] - from.lng) * e, from.lat + (p[1] - from.lat) * e]); if (t < 1) requestAnimationFrame(step); else self.gliding = false; };
    requestAnimationFrame(step);
  }
  function setFigure(el) {
    self.figure = el ?? null;
    const face = self.marker?.getElement().querySelector('.ioSelfFace'); if (!face) return;
    self.marker.getElement().classList.toggle('ioSelfFigure', !!el);
    face.replaceChildren(el ?? faceNode());
  }
  // The HUD: who and where you are, local weather from the server, and two navigation-only controls.
  function renderHud() {
    loadFace();
    const m = hudModel({state, live, where: globalThis.__ioWhere});
    host.querySelector('.ioHudMe').setAttribute('aria-label', 'Open your character, ' + (state?.actor?.name ?? ''));
    host.querySelector('.ioHudWhere').textContent = m.location;
    host.querySelector('.ioHudRegion').textContent = !m.regionName || m.kind === 'region' ? '' : m.kind === 'travelling' ? 'Now in ' + m.regionName : m.regionName;
    host.querySelector('.ioHudSky').textContent = [m.condition, m.temperature != null ? m.temperature + '°' : null, m.season, m.time].filter(Boolean).join(' · ');
    host.querySelector('.ioHudRoad').textContent = m.travel ?? '';
    host.querySelector('.ioAtlasHud').dataset.gaps = m.gaps.join(',');
    host.dataset.selfKind = m.kind;
  }
  // Browse settlements: a list grouped by region; picking one shows it on the map and opens its sheet (whose
  // Travel action asks for confirmation as before). Opening the list never changes the game.
  const browse = host.querySelector('.ioAtlasBrowse'), browseBtn = host.querySelector('.ioHudBrowse'), browseFind = host.querySelector('.ioBrowseFind');
  function renderBrowse() {
    const list = host.querySelector('.ioBrowseList'); list.replaceChildren();
    const all = (mapData.settlements ?? []).map(q => placeInfo(q.id)).filter(Boolean);
    const query = browseFind.value.trim();
    for (const g of browseList(all, query, {first: state?.region?.name ?? null, cap: query ? 60 : 12})) { // your own region first; filter for the rest
      const head = document.createElement('div'); head.className = 'ioBrowseRegion'; head.textContent = g.region; list.append(head);
      for (const q of g.places) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ioBrowseItem';
        b.innerHTML = '<span></span><small></small>'; b.firstChild.textContent = q.name; b.lastChild.textContent = q.type ?? '';
        b.onclick = () => { setBrowse(false); flyTo(q); map.once('moveend', () => showSettlement(q.id)); };
        list.append(b);
      }
      if (g.more) { const p = document.createElement('p'); p.className = 'ioBrowseMore'; p.textContent = g.more + ' more in ' + g.region + ' — type to filter'; list.append(p); }
    }
    if (!list.children.length) { const p = document.createElement('p'); p.className = 'ioBrowseNone'; p.textContent = 'No settlement matches.'; list.append(p); }
  }
  function setBrowse(on) {
    browse.hidden = !on; browseBtn.setAttribute('aria-expanded', String(on));
    if (on) { renderBrowse(); browseFind.focus(); } else if (browse.contains(document.activeElement)) browseBtn.focus();
  }
  browseBtn.onclick = () => setBrowse(browse.hidden);
  host.querySelector('.ioBrowseClose').onclick = () => setBrowse(false);
  browseFind.oninput = renderBrowse;
  browse.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); setBrowse(false); } });

  // The cartouche at the top says only when and how far you are zoomed; the counts live in the layer panel.
  function renderLegend() {
    const legend = host.querySelector('.ioAtlasLegend');
    const c = live?.counts ?? {};
    const parts = [];
    if (seasonNow) parts.push(seasonNow.replace(/^./, x => x.toUpperCase()));
    parts.push(ZOOM_BAND_LABEL[host.dataset.zoomBand] ?? 'Continent');
    const here = (state?.regions ?? []).find(r => r.id === (state?.actor?.regionId ?? state?.region?.id))?.name ?? state?.region?.name;
    if (here && host.clientWidth >= 600) parts.push('You are in ' + here);
    legend.textContent = 'Day ' + (live?.day ?? state?.day ?? 0) + ' · ' + parts.join(' · ');
    const list = [];
    if (political) list.push(political.realms.length + ' realms');
    list.push((c.army ?? 0) + ' armies', ((c.caravan ?? 0) + (c.ship ?? 0)) + ' trade convoys');
    if (c.traveller) list.push(c.traveller + ' travellers'); if (c.fleet) list.push(c.fleet + ' fleets'); if (c.column) list.push(c.column + ' columns');
    if (c.reported) list.push(c.reported + ' reported (stale)'); if (c.siege) list.push(c.siege + ' sieges'); if (c.campaign) list.push(c.campaign + ' campaigns');
    const people = (live?.people ?? []).filter(p => !p.own).length; if (people) list.push(people + ' named people in lands you observe');
    const text = list.join(' · ') + (live && !c.army && !c.caravan && !c.ship ? (live.quiet ? ' — the realms are quiet: no armies or caravans are on the move anywhere' : ' — no armies or convoys in lands you can observe') : '');
    legend.title = text;
    const box = host.querySelector('.ioCounts'); if (box) box.textContent = text;
  }

  // One compact layer control: a round button opening a small panel (layer rows, a key and today's counts).
  const toggles = host.querySelector('.ioAtlasLayers');
  const LAYERS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5 9-5Z"/><path d="M3 13l9 5 9-5"/></svg>';
  const menu = document.createElement('button'); menu.type = 'button'; menu.className = 'ioCtl ioLayersToggle'; menu.innerHTML = LAYERS_ICON; menu.setAttribute('aria-label', 'Map layers'); menu.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div'); panel.className = 'ioLayersPanel'; panel.hidden = true;
  menu.onclick = () => { const open = panel.hidden; panel.hidden = !open; toggles.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); if (open) renderLegend(); };
  toggles.append(menu, panel);
  const head = document.createElement('h4'); head.textContent = 'Layers'; panel.append(head);
  const layerMap = {borders: ['realmTint', 'realmBorders', 'realmHalo', 'regionBorders'], provinces: ['provinceBorders'], roads: ['roads'], trade: ['flows'], armies: [], travellers: [], people: [], weather: ['weatherVeil'], seasons: ['seasonTint']};
  for (const [key, label] of [['borders', 'Borders'], ['provinces', 'Provinces'], ['roads', 'Roads'], ['trade', 'Trade'], ['armies', 'Armies'], ['travellers', 'Travellers'], ['people', 'People'], ['weather', 'Weather'], ['seasons', 'Seasons']]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ioLayerRow'; b.textContent = label; b.setAttribute('aria-pressed', 'true');
    b.onclick = () => {
      layerState[key] = !layerState[key]; b.setAttribute('aria-pressed', String(layerState[key]));
      for (const id of layerMap[key]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layerState[key] ? 'visible' : 'none');
      if (key === 'borders') for (const m of realmLabels) m.getElement().hidden = !layerState.borders;
      renderActivity(live);
    };
    panel.append(b);
  }
  const full = document.createElement('button'); full.type = 'button'; full.className = 'ioLayerRow ioFull'; full.textContent = '\u26F6 Immersive (hide menus)'; full.setAttribute('aria-pressed', 'false');
  full.onclick = () => { const on = !host.classList.contains('ioAtlasFull'); host.classList.toggle('ioAtlasFull', on); document.body.classList.toggle('atlasOpen', on); full.setAttribute('aria-pressed', String(on)); on ? map.cooperativeGestures?.disable?.() : touch && map.cooperativeGestures?.enable?.(); setTimeout(() => map.resize(), 50); };
  panel.append(full);
  const keyHead = document.createElement('h4'); keyHead.textContent = 'Key'; keyHead.style.marginTop = '10px';
  const key = document.createElement('div'); key.className = 'ioKey';
  const keySvg = svg => '<svg viewBox="0 -10 44 44" aria-hidden="true">' + svg + '</svg>';
  key.innerHTML = [[personPinSvg(true).replace('class="ioPersonPin"', ''), 'You'], [personPinSvg(false).replace('class="ioPersonPin"', ''), 'A named person'],
    [keySvg(armyArt({strength: 'company'}, '#8f3a2b')), 'An army'], [keySvg(ART.caravan), 'Caravan or merchants'], [keySvg(ART.ship), 'Ship at sea'],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h20" stroke="#d9a441" stroke-width="3" stroke-dasharray="3 2"/></svg>', 'Route preview']].map(([i, t]) => i + '<span>' + t + '</span>').join('');
  const counts = document.createElement('div'); counts.className = 'ioCounts';
  panel.append(keyHead, key, counts);

  // Search with keyboard support.
  const search = host.querySelector('.ioAtlasSearch'), results = host.querySelector('.ioAtlasResults');
  // Search is a small round button until wanted; it opens into a field and closes again when left empty.
  const bar = host.querySelector('.ioAtlasBar'), findBtn = host.querySelector('.ioAtlasFind');
  const openFind = on => { bar.classList.toggle('open', on); findBtn.setAttribute('aria-expanded', String(on)); if (!on) results.hidden = true; };
  findBtn.onclick = () => { const on = !bar.classList.contains('open'); openFind(on); if (on) search.focus(); };
  search.addEventListener('blur', () => setTimeout(() => { if (!search.value && !bar.contains(document.activeElement)) openFind(false); }, 200));
  const searchable = () => [...(mapData.places ?? []).filter(p => p.type === 'kingdom'), ...(mapData.settlements ?? [])];
  let picks = [], cursor = -1;
  const choose = q => { results.hidden = true; search.value = q.name; flyTo(q); if (q.type === 'kingdom') { const realm = political?.realms.find(r => r.regions.includes(q.id)); openPopup(coord(q.x, q.y), q.name, [realm ? 'Held by ' + (realm.ownerName ?? realm.name) : ''], settlementActions({...q, region: q.id, regionName: q.name}, state)); } else map.once('moveend', () => showSettlement(q.id)); };
  search.oninput = () => {
    if (!bar.classList.contains('open')) openFind(true);
    picks = searchPlaces(searchable(), search.value); cursor = -1; results.replaceChildren();
    for (const q of picks) { const li = document.createElement('li'); li.setAttribute('role', 'option'); li.textContent = q.name + ' — ' + q.type; li.onclick = () => choose(q); results.append(li); }
    results.hidden = !picks.length;
  };
  search.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cursor = Math.max(0, Math.min(picks.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1))); [...results.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === cursor))); }
    else if (e.key === 'Enter' && picks.length) choose(picks[Math.max(0, cursor)]);
    else if (e.key === 'Escape') { results.hidden = true; search.value = ''; openFind(false); findBtn.focus(); }
  };

  await new Promise(resolve => map.once('load', resolve));
  if (rasterUrl) {
    map.addSource('terrainRaster', {type: 'image', url: rasterUrl, coordinates: ATLAS_EXTENT});
    map.addLayer({id: 'continuousTerrain', type: 'raster', source: 'terrainRaster', paint: {'raster-fade-duration': 0}}, 'provinceBorders');
    // Detail tiles (atlas-tiles.js): the same paint at the resolution of the view once you are close, so trees,
    // hedgerows and water-lines are crisp instead of a magnified blur. They fade in over the base raster.
    // Native 3D terrain: the canonical elevation (atlas-terrain.js) served as Terrarium raster-dem tiles over the
    // atlas projection (atlas-dem.js); the painted raster, roads, rivers and borders drape over it. A separate DEM
    // source feeds the hillshade, as MapLibre recommends. Desktop gets geometry and tilt; phones get the hillshade
    // only unless ?terrain=1 (frame time; see the task #7 report). ?terrain=0 is the low-spec fallback.
    const tq = new URLSearchParams(location.search).get('terrain'), useTerrain = tq !== '0' && tq !== 'shade' && (tq === '1' || !softwareRenderer(map)); // phones too: measured 56/60 fps with terrain (task #7 t2); never on a software rasteriser
    const dem = {type: 'raster-dem', tiles: ['/atlas/raster-dem/{z}/{x}/{y}.png?v=3'], tileSize: 256, encoding: 'terrarium', minzoom: 3, maxzoom: 8};
    if (tq !== '0') {
      map.addSource('demShade', dem);
      // snow only on the high summits (relief heights stored x DEM_SCALE 7: ~2,700 m = 19,000; the top 3% of land)
      try { map.addLayer({id: 'snowline', type: 'color-relief', source: 'demShade', paint: {'color-relief-opacity': .85, 'color-relief-color': ['interpolate', ['linear'], ['elevation'], 0, 'rgba(0,0,0,0)', 17500, 'rgba(0,0,0,0)', 19000, 'rgba(214,220,226,0.5)', 21500, 'rgba(236,240,244,0.92)']}}, 'provinceBorders'); } catch (e) { console.warn('No colour relief', e); }
      map.addLayer({id: 'hillshade', type: 'hillshade', source: 'demShade', paint: {'hillshade-exaggeration': .55, 'hillshade-shadow-color': '#1a2430', 'hillshade-highlight-color': '#e9dcc0', 'hillshade-accent-color': '#2a3238', 'hillshade-illumination-direction': ATLAS_SUN.azimuth, 'hillshade-illumination-anchor': 'map', 'hillshade-illumination-altitude': ATLAS_SUN.altitude}}, 'provinceBorders');
    }
    if (useTerrain) {
      map.addSource('dem', dem);
      map.setTerrain({source: 'dem', exaggeration: TERRAIN_EXAGGERATION});
      map.setMaxPitch(60);
      const sky = () => { const d = depthHaze(map.getPitch()); try { map.setSky({'sky-color': '#2a3a44', 'horizon-color': '#7d8c8f', 'fog-color': '#6a7b82', 'fog-ground-blend': d.fogGroundBlend, 'horizon-fog-blend': .8, 'sky-horizon-blend': .7, 'atmosphere-blend': 0}); } catch {} host.style.setProperty('--io-near', d.foreground); host.style.setProperty('--io-far', d.far); };
      sky(); let skyPitch = map.getPitch(); map.on('pitchend', () => { if (Math.abs(map.getPitch() - skyPitch) > 2) { skyPitch = map.getPitch(); sky(); } });
    }
    host.dataset.terrain = useTerrain ? '3d' : tq === '0' ? 'flat' : 'shade';
    map.addSource('terrainDetail', {type: 'raster', tiles: ['/atlas/raster-tile/{z}/{x}/{y}.png?v=6'], tileSize: 256, minzoom: 6, maxzoom: 8, bounds: [-18, -12, 18, 12]});
    map.addLayer({id: 'terrainDetail', type: 'raster', source: 'terrainDetail', minzoom: 5.6, paint: {'raster-fade-duration': 250, 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 5.6, 0, 6.2, 1], 'raster-resampling': 'linear'}}, 'provinceBorders');
    map.setLayoutProperty('terrain', 'visibility', 'none');
  }
  // Inked coastline with a pale surf line (atlas-season.js coastline), above the painted terrain.
  if (rivers?.coast?.features?.length) {
    map.addSource('coast', {type: 'geojson', data: rivers.coast});
    map.addLayer({id: 'coastSurf', type: 'line', source: 'coast', layout: {'line-join': 'round'}, paint: {'line-color': '#e9e3c9', 'line-opacity': .32, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2.5, 8, 9], 'line-blur': 2}}, 'provinceBorders');
    map.addLayer({id: 'coastInk', type: 'line', source: 'coast', layout: {'line-join': 'round'}, paint: {'line-color': '#3b3126', 'line-opacity': .55, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, .5, 8, 1.4]}}, 'provinceBorders');
  }
  map.addSource('io-selected', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  map.addLayer({id: 'io-selected', type: 'circle', source: 'io-selected', paint: {'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 10, 8, 22], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#e0bf72', 'circle-stroke-width': 3, 'circle-stroke-opacity': .95}});
  map.addSource('io-contested-borders', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  map.addLayer({id: 'io-contested-borders', type: 'line', source: 'io-contested-borders', layout: {'line-join': 'round'}, paint: {'line-color': '#d94832', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2.2, 8, 4.2], 'line-dasharray': [2.5, 1.5], 'line-opacity': .9}});
  map.addSource('io-selected-territory', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  map.addLayer({id: 'io-selected-territory', type: 'line', source: 'io-selected-territory', layout: {'line-join': 'round', 'line-cap': 'round'}, paint: {'line-color': '#f5e29e', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 3.2, 8, 6.0], 'line-opacity': .95}});
  map.addSource('io-legs', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  map.addLayer({id: 'io-legs', type: 'line', source: 'io-legs', minzoom: 3, layout: {'line-cap': 'round'}, paint: {'line-color': ['case', ['get', 'own'], '#f4e3a1', '#efe6cf'], 'line-opacity': .75, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.2, 8, 3], 'line-dasharray': [1, 1.6]}});

  for (const type of ['village', 'fiefdom', 'city', 'fortress', 'religious']) map.addImage('atlas-' + type, settlementIcon(type), {pixelRatio: 2});
  // regional glyphs are drawn once the first frame is up, a few at a time in idle time (the generic glyph stands in
  // until then, so first paint pays nothing for them); an image expression in coalesce only picks existing images
  map.once('idle', () => {
    const todo = SETTLEMENT_GLYPHS.flatMap(type => Object.keys(GLYPH_STYLE).flatMap(style => [0, 1].map(tier => [type, tier, style]))), made = [];
    const idle = globalThis.requestIdleCallback ?? (f => setTimeout(() => f({timeRemaining: () => 8}), 16));
    let busy = 0, longest = 0;
    const step = dl => { const t0 = performance.now(); while (todo.length && (dl.timeRemaining() > 2 || made.length === 0)) { const [type, tier, style] = todo.pop(); made.push([glyphId(type, tier, style), drawGlyph(glyphShapes(type, tier, style))]); } busy += performance.now() - t0; longest = Math.max(longest, performance.now() - t0);
      if (todo.length) return idle(step, {timeout: 500});
      for (const [id, im] of made) if (!map.hasImage(id)) map.addImage(id, im, {pixelRatio: 2}); // all at once: one re-layout
      globalThis.__ioAtlasGlyphs = {count: made.length, ms: Math.round(busy), longestMs: Math.round(longest)}; };
    idle(step, {timeout: 500});
  });
  // Scale-dependent: cities always; fortresses, then abbeys and estates, then villages appear as you close in,
  // relative to the zoom that fits the continent on this screen (so phones and desktops match).
  const B = map.cameraForBounds([[-17, -11], [17, 11]], {padding: 4})?.zoom ?? 2.3;
  // Visibility is the only lever: capitals and landmarks at the continent, provincial seats and fortresses across
  // a kingdom, villages and estates up close; symbols never overlap (higher rank wins the space).
  map.addLayer({id: 'settlementArt', type: 'symbol', source: 'settlements', filter: ['>=', ['zoom'], ['+', B, ['at', ['get', 'rank'], ['literal', RANK_ZOOM]]]],
    layout: {'icon-image': glyphImage(B), 'icon-allow-overlap': false, 'icon-padding': 1,
    'icon-anchor': ['case', ['has', 'sprite'], 'top-left', 'center'], 'icon-offset': ['case', ['has', 'sprite'], ['get', 'off'], ['literal', [0, 0]]],
    'icon-size': ['interpolate', ['linear'], ['zoom'], 1, ['*', ['coalesce', ['get', 'ss'], 1], ['match', ['get', 'type'], ['city', 'fortress'], .42, .12]], 3, ['*', ['coalesce', ['get', 'ss'], 1], ['match', ['get', 'type'], ['city', 'fortress'], .62, ['village'], .22, .38]], 5, ['*', ['coalesce', ['get', 'ss'], 1], ['match', ['get', 'type'], ['city', 'fortress'], .9, ['village'], .5, .68]], 7, ['*', ['coalesce', ['get', 'ss'], 1], ['match', ['get', 'type'], ['city', 'fortress'], 1.2, .95]], 9.5, ['*', ['coalesce', ['get', 'ss'], 1], 1.6]],
    'symbol-sort-key': ['get', 'rank']}});
  // Landmark sprites for the kit's realms: each is the colour sprite over its own ground shadow (or a soft contact
  // shadow), toned slightly toward the map's grade, then anchored at its footprint so it stands on the relief.
  (async () => {
    try {
      const man = await fetch('/assets/baked/westmark/manifest.json').then(r => r.ok ? r.json() : null);
      if (!man?.approvedUses?.some(u => u.use === LANDMARK_USE)) return;
      const styleOf = new Map((mapData.places ?? []).filter(p => p.type === 'kingdom').map(p => [p.id, p.name]));
      const byKey = new Map(man.sprites.filter(x => x.season === 'summer' && x.category === 'building').map(x => [x.key, x]));
      const img = async f => createImageBitmap(await (await fetch('/assets/baked/westmark/' + f)).blob());
      const made = new Map(), props = new Map(), pieces = new Map();
      // One building at full resolution: its ground shadow (the kit's, falling away from the kit's sun like the
      // map's), a tight contact pool at its base, then the toned colour sprite. Anchored at its footprint centre.
      const piece = key => {
        if (pieces.has(key)) return pieces.get(key);
        const sp = byKey.get(key); if (!sp) return null;
        const job = (async () => {
          const res = sp.res ?? 1, col = await img(sp.file), w = sp.size[0] / res, h = sp.size[1] / res;
          // stand the building on its footprint's CENTRE (the manifest anchor is the footprint's corner cell)
          const [ax, ay] = footprintCentre(sp, man.projection);
          // shadow pixels share the colour sprite's resolution (its declared res:1 would double its size); both anchors are the footprint corner
          let sh = null, sx = 0, sy = 0; if (sp.shadow) { sh = await img(sp.shadow.file); const sr = res, cx = sp.anchor[0] / res, cy = sp.anchor[1] / res; sx = cx - sp.shadow.anchor[0] / sr; sy = cy - sp.shadow.anchor[1] / sr; sh = {bmp: sh, w: sp.shadow.size[0] / sr, h: sp.shadow.size[1] / sr}; }
          const x0 = Math.min(0, sx, ax - w * .55), y0 = Math.min(0, sy), x1 = Math.max(w, sh ? sx + sh.w : w, ax + w * .55), y1 = Math.max(h, sh ? sy + sh.h : h, ay + w * .2) + 6;
          const cv = document.createElement('canvas'); cv.width = Math.ceil(x1 - x0); cv.height = Math.ceil(y1 - y0); const g = cv.getContext('2d');
          if (sh) { g.globalAlpha = .8; g.drawImage(sh.bmp, sx - x0, sy - y0, sh.w, sh.h); g.globalAlpha = 1; }
          { const r = w * .5, gx = ax - x0 + SHADOW_VECTOR[0] * w * .04, gy = ay - y0 + SHADOW_VECTOR[1] * w * .02, gr = g.createRadialGradient(gx, gy, 1, gx, gy, r);
            gr.addColorStop(0, 'rgba(12,10,8,.5)'); gr.addColorStop(.55, 'rgba(12,10,8,.22)'); gr.addColorStop(1, 'rgba(12,10,8,0)');
            g.save(); g.translate(gx, gy); g.scale(1, .42); g.translate(-gx, -gy); g.fillStyle = gr; g.beginPath(); g.arc(gx, gy, r, 0, Math.PI * 2); g.fill(); g.restore(); }
          g.filter = 'saturate(.82) brightness(.9) contrast(1.04)'; g.drawImage(col, -x0, -y0, w, h); g.filter = 'none';
          return {cv, ax: ax - x0, ay: ay - y0, w, kind: sp.kind};
        })();
        pieces.set(key, job); return job;
      };
      // atlas scale never needs more than ~256 px: downsample once (smaller GPU atlas, sharper minification)
      const publish = (id, cv, ax, ay, width, baseW) => {
        const k = Math.min(1, 256 / cv.width), out = document.createElement('canvas'); out.width = Math.max(1, Math.round(cv.width * k)); out.height = Math.max(1, Math.round(cv.height * k));
        const o = out.getContext('2d'); o.imageSmoothingQuality = 'high'; o.drawImage(cv, 0, 0, out.width, out.height);
        map.addImage(id, o.getImageData(0, 0, out.width, out.height), {pixelRatio: 1});
        return {ss: width / (baseW * k), off: [-ax * k, -ay * k], size: [out.width, out.height]};
      };
      for (const q of mapData.settlements ?? []) {
        const style = styleOf.get(/^region-\d+/.exec(q.id)?.[0]), plan = landmarkPlan(q, style); if (!plan || !plan.every(p => byKey.has(p.key))) continue;
        const key = plan.map(p => p.key + '@' + p.at).join('+');
        if (!made.has(key)) {
          made.set(key, (async () => {
            const parts = await Promise.all(plan.map(p => piece(p.key)));
            if (parts.length === 1) { const p = parts[0]; return publish('lm-' + key, p.cv, p.ax, p.ay, LANDMARK_WIDTH[p.kind], p.w); }
            // a town (Rowan's review, item 4: readable settlement types): the hall with houses around it, drawn back
            // to front, so a city reads as a cluster and an estate as a single hall
            const main = parts[0], W = main.w, place = plan.map((p, i) => ({part: parts[i], dx: p.at[0] * W, dy: p.at[1] * W}));
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (const {part, dx, dy} of place) { x0 = Math.min(x0, dx - part.ax); y0 = Math.min(y0, dy - part.ay); x1 = Math.max(x1, dx - part.ax + part.cv.width); y1 = Math.max(y1, dy - part.ay + part.cv.height); }
            const cv = document.createElement('canvas'); cv.width = Math.ceil(x1 - x0); cv.height = Math.ceil(y1 - y0); const g = cv.getContext('2d');
            for (const {part, dx, dy} of [...place].sort((a, b) => a.dy - b.dy)) g.drawImage(part.cv, dx - part.ax - x0, dy - part.ay - y0);
            return publish('lm-' + key, cv, -x0, -y0, LANDMARK_WIDTH.town, cv.width); // the whole cluster spans the town width
          })());
        }
        props.set(q.id, key);
      }
      const done = new Map(); for (const [key, p] of made) done.set(key, await p);
      for (const f of settlements.features) { const key = props.get(f.properties.id); if (!key) continue; const d = done.get(key); f.properties.sprite = 'lm-' + key; f.properties.ss = d.ss / 1.1; f.properties.off = d.off; }
      map.getSource('settlements')?.setData(settlements);
      globalThis.__ioAtlasLandmarks = {sprites: made.size, settlements: props.size, approval: man.approvedUses.find(u => u.use === LANDMARK_USE).ref};
    } catch (e) { console.warn('Landmark sprites unavailable', e); }
  })();
  // Generous touch hit area around settlements.
  map.on('click', e => {
    const pad = touch ? 14 : 6;
    const hit = map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], {layers: ['settlementArt']});
    if (hit.length) { hit.sort((a, b) => (TYPE_RANK[a.properties.type] ?? 9) - (TYPE_RANK[b.properties.type] ?? 9)); showSettlement(hit[0].properties.id); }
  });
  // Roads and waterways: loaded after first paint; they replace the schematic lines once ready.
  // Travel routes: the previewed route (dashed gold) and the player's own journey or march (solid, with a
    // marker at today's progress). Drawn from the server's planner and the route stored at departure.
    const routeLine = (id, color, dash) => {
      map.addSource(id, {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
      map.addLayer({id: id + '-case', type: 'line', source: id, filter: ['==', ['geometry-type'], 'LineString'], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#1b1712', 'line-opacity': .7, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 2, 4, 8, 11]}});
      map.addLayer({id, type: 'line', source: id, filter: ['==', ['geometry-type'], 'LineString'], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': color, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 2, 2.2, 8, 6], ...(dash ? {'line-dasharray': [1.4, 1]} : {})}});
      map.addLayer({id: id + '-at', type: 'circle', source: id, filter: ['==', ['geometry-type'], 'Point'], paint: {'circle-radius': 7, 'circle-color': color, 'circle-stroke-color': '#1b1712', 'circle-stroke-width': 2.5}});
    };
    routeLine('io-route-active', '#e9d9a6', false); routeLine('io-route-preview', '#d9a441', true);
    const along = (coords, f) => { const seg = coords.slice(1).map((c, i) => Math.hypot(c[0] - coords[i][0], c[1] - coords[i][1])), total = seg.reduce((a, b) => a + b, 0); let left = total * Math.max(0, Math.min(1, f)); for (let i = 0; i < seg.length; i++) { if (left <= seg[i]) { const t = seg[i] ? left / seg[i] : 0; return [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t]; } left -= seg[i]; } return coords.at(-1); };
    const showPreview = e => { if (!host.isConnected) return; const g = e.detail; putSrc('io-route-preview', {type: 'FeatureCollection', features: g ? [g] : []}); const c = g?.geometry?.coordinates; if (c?.length > 1) { const b = c.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(c[0], c[0])); const phone = innerWidth < 900, sheetH = document.querySelector('.ioSheetCard')?.getBoundingClientRect().height ?? 0, box = map.getContainer().getBoundingClientRect(); map.fitBounds(b, {padding: phone ? {top: 40, left: 30, right: 30, bottom: Math.max(40, Math.min(box.height - 120, box.bottom - (innerHeight - sheetH) + 30))} : 80, maxZoom: 7.5, duration: 600}); } };
    const loadActive = async () => { if (!host.isConnected) return; try { const r = await ctxRef.api('/travel/routes'); const features = []; for (const t of r.routes ?? []) { if (!t.geometry) continue; features.push({...t.geometry, properties: {kind: t.kind}}); const c = t.geometry.geometry.coordinates, f = t.departed == null ? 0 : (t.day - t.departed) / Math.max(1, t.due - t.departed); features.push({type: 'Feature', properties: {kind: t.kind, to: t.to, due: t.due}, geometry: {type: 'Point', coordinates: along(c, f)}}); } putSrc('io-route-active', {type: 'FeatureCollection', features}); globalThis.__ioActiveRoutes = r.routes?.length ?? 0; globalThis.__ioRoutesDay = r.day; } catch (e) { console.warn('Routes unavailable', e); } };
    window.addEventListener('io:route-preview', showPreview); window.addEventListener('io:travel-changed', loadActive);
    globalThis.__ioRoutesLoaded = loadActive();
    let localNet = null;
    globalThis.__ioAtlasNetwork = (async () => {
    try {
      const [net, mod] = await Promise.all([fetch('/atlas/network').then(r => r.ok ? r.json() : null), import('/atlas-network-layers.js?v=7')]);
      if (!net) return false; // the map lives on while detached, so add the network even mid-rebuild
      const ids = mod.addNetworkLayers(map, net, {riversBefore: 'provinceBorders', roadsBefore: 'flows', base: B});
      for (const id of ['rivers', 'roads']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      layerMap.roads = ids.roads;
      if (!layerState.roads) for (const id of ids.roads) map.setLayoutProperty(id, 'visibility', 'none');
      mod.animateCurrent(map, host);
      if (net.local) { const ln = mod.createLocalNetwork(map, net, {base: B}); map.on('moveend', ln.update); localNet = ln; await ln.update(); }
      return true;
    } catch (e) { console.warn('Road and river network unavailable', e); return false; }
  })();
  map.on('mouseenter', 'settlementArt', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'settlementArt', () => { map.getCanvas().style.cursor = ''; });
  map.on('resize', arrangeLabels);
  // Meaningful zoom levels: continent (realms and great movements), kingdoms (borders, provinces, every
  // party on the roads, city names) and local (lesser settlement names, today's legs). Names are HTML labels
  // for the settlements in view, so no glyph server is needed; arrangeLabels places them without overlap.
  let baseZoom = null, namesRetry = null, namesTries = 0;
  function applyZoomBand() {
    const z = map.getZoom(), band = zoomBand(z, baseZoom ?? 2.3);
    const bandChanged = host.dataset.zoomBand !== band;
    if (bandChanged) { host.dataset.zoomBand = band; renderLegend(); if (host.dataset.terrain === '3d' && !map.isMoving()) map.easeTo({pitch: band === 'continent' ? 0 : band === 'region' ? 40 : 50, duration: reduced() ? 0 : 700}); }
    // at local zoom a place is named even where glyph collision dropped its glyph (nothing is crowded there)
    const needGlyph = nameNeedsGlyph(band);
    const wanted = new Set(), b = map.getBounds(), inView = [];
    // a name only where its symbol was actually placed (collision may hide a lesser place's symbol)
    let placed = null; try { if (map.getLayer('settlementArt')) placed = new Set(map.queryRenderedFeatures({layers: ['settlementArt']}).map(f => f.properties.id)); } catch {}
    let stale = 0;
    for (const q of mapData.settlements ?? []) {
      if (!rankVisible(q.rank ?? 5, z - (phone() ? .4 : 0), baseZoom ?? 2.3)) continue;
      if (needGlyph && placed && placed.size && !placed.has(q.id)) { stale++; continue; }
      const c = coord(q.mapX ?? q.x, q.mapY ?? q.y);
      if (c[0] > b.getWest() && c[0] < b.getEast() && c[1] > b.getSouth() && c[1] < b.getNorth()) inView.push([q.rank ?? 9, q, c]);
    }
    inView.sort((a, b2) => a[0] - b2[0] || a[1].name.localeCompare(b2[1].name));
    inView.slice(0, phone() ? 40 : 90).forEach(([, q, c], order) => {
      wanted.add(q.id);
      const have = nameLabels.get(q.id); if (have) { have._ioOrder = order; return; }
      const el = document.createElement('div'); el.className = 'ioPlaceLabel ioPlace-' + q.type; el.textContent = q.name; el.style.visibility = 'hidden';
      const m = opaqueOnTerrain(new maplibregl.Marker({element: el, anchor: 'center', opacityWhenCovered: '1'})).setLngLat(c).addTo(map); m._ioType = q.type; m._ioOrder = order; m._ioRank = q.rank ?? 5;
      nameLabels.set(q.id, m);
    });
    for (const [id, m] of nameLabels) if (!wanted.has(id)) { m.remove(); nameLabels.delete(id); }
    // the placed symbols still belong to the previous view (a slow phone after a jump): look again shortly, a few times
    clearTimeout(namesRetry);
    if (placed?.size && !wanted.size && stale && namesTries < 8) { namesTries++; namesRetry = setTimeout(applyZoomBand, 500); } else if (wanted.size) namesTries = 0;
    if (bandChanged && live) renderActivity(live); else { if (live) renderPeople(); arrangeLabels(); }
  }
  let settleTimer = null;
  // symbols are placed a frame or two after a move: re-check names against what was actually placed
  // ...and once more when the map is idle: on a slow phone 450 ms can still see the previous view's symbols, which
  // left a new view with no names at all (lane #31 verification batch)
  let idleCheck = false;
  map.on('moveend', () => { namesTries = 0; applyZoomBand(); clearTimeout(settleTimer); settleTimer = setTimeout(applyZoomBand, 450); if (!idleCheck) { idleCheck = true; map.once('idle', () => { idleCheck = false; applyZoomBand(); }); } }); applyZoomBand();
  // Moving parties glide along today's leg (once a second; nothing runs while the atlas is hidden).
  const animator = setInterval(() => {
    if (!host.isConnected) return; // detached between a page rebuild and attach(): skip, never tear down
    if (document.hidden || !onScreen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = Date.now() + clockOffset;
    for (const entry of markers.values()) if (entry.item?.motion) entry.marker.setLngLat(motionPoint(entry.item, now));
    if ((live?.items ?? []).some(i => i.own && i.motion)) placeSelf();
  }, 1000);
  // Show the whole continent; the sea colour matches the raster edge so its rectangle does not show.
  map.fitBounds([[-17, -11], [17, 11]], {padding: 4, duration: 0}); map.setMinZoom(Math.max(0, map.getZoom() - .5));
  baseZoom = globalThis.__ioAtlasBaseZoom = map.getZoom(); applyZoomBand();

  // Live polling: only while the atlas is on screen and the tab is visible; backs off on errors.
  let signature = null, delay = 15000, timer = null, onScreen = true;
  async function poll() {
    clearTimeout(timer);
    if (!host.isConnected || document.hidden || !onScreen) { timer = setTimeout(poll, 5000); return; }
    try {
      const q = [signature ? 'signature=' + signature : '', seasonSignature ? 'season=' + seasonSignature : ''].filter(Boolean).join('&');
      const data = await ctxRef.api('/atlas/live' + (q ? '?' + q : ''));
      if (Number.isFinite(data.serverNow)) clockOffset = data.serverNow - Date.now();
      if (data.political) { renderPolitical(data.political); signature = data.political.signature; }
      if (data.season) { renderSeason(data.season); seasonSignature = data.season.signature; }
      renderActivity(data); renderHud(); placeSelf(); delay = 15000;
    } catch { delay = Math.min(delay * 2, 120000); }
    timer = setTimeout(poll, delay);
  }
  const io = new IntersectionObserver(entries => { const was = onScreen; onScreen = entries.some(e => e.isIntersecting); if (onScreen && !was) poll(); });
  io.observe(host);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  await poll();
  // The game opens on the atlas: start at the kingdoms zoom centred on you (your journey, army or place).
  { const p = selfPosition(); if (p) { map.jumpTo({center: p, zoom: baseZoom + (phone() ? 1.9 : 2.1), pitch: host.dataset.terrain === '3d' ? 40 : 0}); applyZoomBand(); } }

  // Development diagnostics (no visible UI): ids and coordinates of what is drawn, for checking alignment across
  // zooms and refreshes. Read it from the console or a test: globalThis.__ioAtlasDebug().
  globalThis.__ioAtlasShowSettlement = id => showSettlement(id); // test hook: open a settlement's sheet
  globalThis.__ioAtlasDebug = () => {
    const box = mapEl.getBoundingClientRect(), hit = el => { const r = el.getBoundingClientRect(); return [Math.round(r.left - box.left), Math.round(r.top - box.top), Math.round(r.width), Math.round(r.height)]; };
    let tiles = null; try { const sc = map.style.sourceCaches?.terrainDetail ?? map.style.tileManagers?.terrainDetail; tiles = sc ? Object.values(sc._tiles ?? {}).map(t => t.tileID.canonical.z + '/' + t.tileID.canonical.x + '/' + t.tileID.canonical.y + ':' + t.state) : null; } catch {}
    return {zoom: map.getZoom(), base: baseZoom, band: host.dataset.zoomBand, center: map.getCenter().toArray(), detailTiles: tiles,
      movers: [...markers].map(([id, e]) => ({id, kind: e.item?.kind ?? 'cluster', lngLat: e.marker.getLngLat().toArray(), hit: hit(e.node)})),
      people: [...peopleMarkers].map(([id, m]) => ({id, name: m._ioPerson?.name, lngLat: m.getLngLat().toArray(), approximate: m._ioPerson?.approximate, hit: hit(m.getElement())})),
      labels: [...nameLabels].map(([id, m]) => ({id, lngLat: m.getLngLat().toArray(), shown: m.getElement().style.visibility !== 'hidden'})),
      landmarks: globalThis.__ioAtlasLandmarks ?? null, terrain: host.dataset.terrain, pitch: map.getPitch(),
      requests: Object.fromEntries(['raster-tile', 'raster-dem', 'baked/westmark'].map(k => [k, performance.getEntriesByType('resource').filter(e => e.name.includes(k)).length])),
      routePreview: map.getSource('io-route-preview')?._data ?? null, activeRoutes: globalThis.__ioActiveRoutes ?? 0,
      self: self.marker ? {lngLat: self.marker.getLngLat().toArray(), hit: hit(self.marker.getElement()), portrait: !!self.face, beside: self.marker.getElement().classList.contains('ioSelfBeside')} : null,
      hud: hudModel({state, live, where: globalThis.__ioWhere})};
  };

  instance = {
    host, map,
    attach(next) {
      ctxRef = next; state = next.state ?? state; renderLegend(); renderHud();
      if (state?.day != null && state.day !== globalThis.__ioRoutesDay) window.dispatchEvent(new CustomEvent('io:travel-changed')); // progress moves once a day, never by polling
      if (host.parentNode !== next.container) next.container.append(host);
      requestAnimationFrame(() => { map.resize(); arrangeLabels(); });
      poll();
    },
    refreshState(s) { state = s; renderHud(); },
    // Shell hook (lane #60): the wardrobe flyout/overlay floats above the live map and never remounts it. saveView/restoreView
    // capture and put back the camera, the selection ring + open place card and the route lines, so closing the overlay
    // leaves the map exactly as it was. Both are read/redraw only: no server call, no game-state change, polling untouched.
    saveView() {
      const data = id => srcData.has(id) ? JSON.parse(JSON.stringify(srcData.get(id))) : null;
      return {center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(),
        selectedId, selection: data('io-selected'), card: document.querySelector('.ioSheetCard') ? selectedId : null,
        routePreview: data('io-route-preview'), routeActive: data('io-route-active')};
    },
    restoreView(v) {
      if (!v || typeof v !== 'object') return false;
      const c = map.getCenter(), near = (a, b, e) => Math.abs(a - b) < e;
      if (!(near(c.lng, v.center[0], 1e-7) && near(c.lat, v.center[1], 1e-7) && near(map.getZoom(), v.zoom, 1e-4) && near(map.getBearing(), v.bearing, 1e-3) && near(map.getPitch(), v.pitch, 1e-3))) map.jumpTo({center: v.center, zoom: v.zoom, bearing: v.bearing, pitch: v.pitch});
      if (selectedId !== v.selectedId) { selectedId = v.selectedId; putSrc('io-selected', v.selection ?? {type: 'FeatureCollection', features: []}); arrangeLabels(); }
      const same = (id, d) => JSON.stringify(srcData.get(id) ?? null) === JSON.stringify(d ?? null);
      if (!same('io-route-preview', v.routePreview)) putSrc('io-route-preview', v.routePreview ?? {type: 'FeatureCollection', features: []});
      if (v.routeActive?.features?.length && !(srcData.get('io-route-active')?.features?.length)) putSrc('io-route-active', v.routeActive); // today's progress is never rolled back
      if (v.card && !document.querySelector('.ioSheetCard')) showSettlement(v.card);
      return true;
    },
    self: {setFigure, get marker() { return self.marker; }, position: () => selfPosition()},
    localRoads: () => localNet?.loaded() ?? [],
    setViewMode: mode => applyViewMode(mode),
    getViewMode: () => viewMode,
    highlightTerritory,
    focusPlace(id) { const q = placeInfo(id); if (q) { flyTo(q); map.once('moveend', () => { if (innerWidth < 900 && q.type !== 'kingdom') map.easeTo({center: map.getCenter(), offset: [0, -Math.round(innerHeight * .2)], duration: 0}); showSettlement(id); }); } },
  };
  window.IronAtlas = instance; // the shell hook reads the one live map through this; never a second mount
  instance.attach(ctx);
  return instance;
}
