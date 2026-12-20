// Iron Oath interactive atlas client (v0.40). Lazily imported by integration-ui.js when the Map
// page is shown. One persistent MapLibre instance survives the page's full re-render on every
// action (the host element is re-attached), so actions never rebuild the map.
//
// Pure helpers are exported for Node regression tests; browser-only code is inside mountAtlas.

// Matches the raster's open-ocean edge colour so the image has no rectangular seam.
export const SEA = '#425f65';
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
export function settlementActions(place, s) {
  const actions = [];
  if (!s?.actor || !place) return actions;
  const here = s.actor.regionId ?? s.region?.id;
  const adult = (s.actor.age ?? 0) >= 18;
  const neighbors = new Set((s.destinations ?? []).map(d => d.id));
  if (['city', 'fiefdom', 'fortress', 'village', 'religious'].includes(place.type)) actions.push({label: 'View ' + place.name + ' (walk its streets when you are there)', open: 'settlement', place: place.id});
  if (place.type !== 'kingdom' && place.region === here) actions.push({label: 'Travel here…', path: '/personal-travel', body: {destination: place.id}, travel: {to: place.id, name: place.name, mode: 'foot'}});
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
    case 'traveller': return (item.own ? 'You are travelling' : (item.traveller ?? 'A traveller') + ' on the road') + (item.destinationName ? ' to ' + item.destinationName + (item.eta != null ? ' (' + plural(item.eta, 'day') + ')' : '') : '');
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
// Bands are relative to the zoom that fits the whole continent on this screen (phones fit lower than desktops).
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
    for (const side of c.sides ?? LABEL_SIDES) {
      const box = labelBox(c, side, c.gap ?? 8);
      if (box.l < edge || box.t < edge || box.r > width - edge || box.b > height - edge) continue;
      if (taken.some(o => boxesOverlap(o, box, pad))) continue;
      pick = {side, box}; break;
    }
    out.set(c.id, pick);
    if (pick) taken.push(pick.box);
  }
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
function settlementIcon(type) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const ctx = c.getContext('2d'); ctx.strokeStyle = '#3c3025'; ctx.lineWidth = 1.4;
  const house = (x, y, w, h) => { ctx.fillStyle = '#c5a477'; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); ctx.fillStyle = '#694733'; ctx.beginPath(); ctx.moveTo(x - 2, y); ctx.lineTo(x + w / 2, y - 6); ctx.lineTo(x + w + 2, y); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  if (type === 'fortress') { ctx.fillStyle = '#887b68'; ctx.fillRect(5, 10, 22, 16); ctx.strokeRect(5, 10, 22, 16); for (let x = 5; x < 27; x += 7) ctx.fillRect(x, 5, 5, 8); }
  else if (type === 'religious') { house(8, 15, 16, 12); house(13, 8, 6, 19); }
  else { house(4, 16, 10, 10); house(17, 13, 10, 13); if (type === 'city') house(11, 7, 10, 15); }
  return ctx.getImageData(0, 0, 32, 32);
}

async function loadMapLibre() {
  if (window.maplibregl) return window.maplibregl;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/maplibre-gl.css'; document.head.append(css);
  await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = '/vendor/maplibre-gl-csp.js'; s.onload = resolve; s.onerror = () => reject(Error('MapLibre unavailable')); document.head.append(s); });
  window.maplibregl.setWorkerUrl('/vendor/maplibre-gl-csp-worker.js');
  return window.maplibregl;
}
function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
async function rasterSource(width) {
  // Preferred: server PNG decoded natively by the browser. Fallback: legacy raw RGB endpoint.
  const url = '/atlas/raster.png?v=3&w=' + width; // v3: hillshade baked in (atlas round 2)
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
function tintImage(political) {
  const {cols, rows, data} = political.grid;
  const grid = decodeGrid(data, cols * rows);
  const colors = new Map(political.realms.map(r => [r.index, hexToRgb(r.color)]));
  const contested = new Set(political.contested.flatMap(c => political.realms.filter(r => r.regions.includes(c.region)).map(r => r.index)));
  const c = document.createElement('canvas'); c.width = cols; c.height = rows;
  const ctx = c.getContext('2d'), im = ctx.createImageData(cols, rows);
  for (let i = 0; i < grid.length; i++) {
    const rgb = colors.get(grid[i]); if (!rgb) continue;
    const striped = contested.has(grid[i]) && ((i % cols) + Math.floor(i / cols)) % 4 < 2;
    im.data[i * 4] = striped ? 150 : rgb[0]; im.data[i * 4 + 1] = striped ? 40 : rgb[1]; im.data[i * 4 + 2] = striped ? 30 : rgb[2]; im.data[i * 4 + 3] = striped ? 70 : 46;
  }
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
// Atlas-only styles, injected once (keeps mobile.html untouched).
const ATLAS_CSS = `
.ioActivity.ioStale{opacity:.62;filter:grayscale(.65) drop-shadow(0 1px 1px #30291d88)}
.ioActivity.ioStale::after{content:"?";position:absolute;right:0;top:0;font:bold 12px Georgia,serif;color:#f6ecd0;background:#5a4a35;border-radius:50%;width:15px;height:15px;line-height:15px;text-align:center}
/* Markers stay absolutely positioned (MapLibre places them by transform): never relative or static. */
.maplibregl-marker.ioActivity{position:absolute}
.ioActivity.ioAllied{filter:drop-shadow(0 0 3px #9fd3c7)}
.ioActivity.ioMoving svg{animation:ioMarch 1.6s ease-in-out infinite alternate}
@keyframes ioMarch{from{transform:translateY(0)}to{transform:translateY(-1.5px)}}
.ioAtlas[data-zoom-band=continent] .ioActivity{transform:scale(.72)}
.ioAtlas[data-zoom-band=continent] .ioActivity-traveller{display:none}
.ioAtlas[data-zoom-band=continent] .ioActivity-weather{transform:scale(.6)}
.ioRealmLabel{display:inline-flex;align-items:center;gap:4px}
.ioRealmArms{flex:none;filter:drop-shadow(0 1px 1px #201b16)}
.ioPlaceLabel{font:600 11px Georgia,serif;color:#f6ecd0;text-shadow:0 1px 2px #1c1712,1px 0 #1c1712,-1px 0 #1c1712;white-space:nowrap;pointer-events:none}
.ioPlaceLabel.ioPlace-city,.ioPlaceLabel.ioPlace-fortress{font-size:13px;letter-spacing:.04em}
.ioPlaceLabel.ioPlace-village{font-weight:400;font-size:10px;color:#efe4c6}
@media (prefers-reduced-motion: reduce){.ioActivity.ioMoving svg{animation:none}}`;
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
  host.innerHTML = '<div class="ioAtlasMap" role="region" aria-label="Interactive world atlas"></div>' +
    '<div class="ioAtlasBar"><input type="search" class="ioAtlasSearch" placeholder="Find a settlement or realm" aria-label="Find a settlement or realm" autocomplete="off">' +
    '<ul class="ioAtlasResults" role="listbox" hidden></ul></div>' +
    '<div class="ioAtlasLayers" role="group" aria-label="Map layers"></div>' +
    '<div class="ioAtlasLegend" aria-live="polite"></div><div class="ioAtlasCompass" aria-hidden="true">✥</div>';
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

  const settlements = {type: 'FeatureCollection', features: (mapData.settlements ?? []).map(q => ({type: 'Feature', properties: {id: q.id, name: q.name, type: q.type}, geometry: {type: 'Point', coordinates: coord(q.mapX ?? q.x, q.mapY ?? q.y)}}))};
  const roads = {type: 'FeatureCollection', features: (mapData.roads ?? []).map(q => ({type: 'Feature', properties: {major: q.major}, geometry: {type: 'LineString', coordinates: q.points.map(p => coord(...p))}}))};
  const empty = {type: 'FeatureCollection', features: []};
  function smoothRivers(fc) { return {...fc, features: (fc.features ?? []).map(f => f.geometry?.type === 'LineString' ? {...f, geometry: {...f.geometry, coordinates: smoothLine(f.geometry.coordinates)}} : f)}; }
  // The game rebuilds the page on every refresh: release a previous atlas whose container is gone, so each
  // refresh does not leak a MapLibre map (its WebGL context, workers and tiles; browsers cap live contexts).
  { const prev = globalThis.__ioAtlasMap; if (prev && !prev.getContainer?.().isConnected) { try { prev.remove(); } catch {} globalThis.__ioAtlasMap = null; } }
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
  map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'bottom-right');
  globalThis.__ioAtlasMap = map; // playtest hook (screenshots at fixed zoom levels)
  let disposed = false;
  const disposeMap = () => { if (disposed) return; disposed = true; try { map.remove(); } catch {} if (globalThis.__ioAtlasMap === map) globalThis.__ioAtlasMap = null; };

  const realmLabels = [];
  const markers = new Map();
  const nameLabels = new Map(); // settlement name markers in view (applyZoomBand), placed by arrangeLabels
  const layerState = {borders: true, provinces: true, roads: true, trade: true, armies: true, travellers: true, weather: true, seasons: true};
  injectAtlasStyles();
  let clockOffset = 0, seasonSignature = null;

  // Inspection panels (ui-kit sheets; a bottom sheet on phones) replace the small map popups.
  function sheetAction(a) {
    return {label: a.label, confirm: a.confirm, primary: !!a.travel, run: async () => {
      if (typeof a.run === 'function') return a.run();
      if (a.open) { ctxRef.open?.(a); return; }
      if (a.travel) { const m = await import('/travel-ui.js?v=2'); return m.confirmTravel({...a.travel, api: ctxRef.api, done: async () => { ctxRef.notify?.(a.label.replace('…', '') + ' — on the way.'); await ctxRef.refresh?.(); }}); }
      await ctxRef.act(a.path, a.body); ctxRef.notify?.(a.label + ' — done.');
    }};
  }
  async function openInspector(kind, id, title, actions) {
    const m = await import('/inspect-ui.js?v=5');
    return m.inspectSheet({kind, id, api: ctxRef.api, fallbackTitle: title, actions: actions.map(sheetAction), onDone: async () => { await ctxRef.refresh?.(); }});
  }
  async function openPopup(lngLat, title, lines, actions, kicker = '') {
    const kit = await import('/ui-kit.js');
    const body = kit.h('div', {class: 'ioInspect'}, ...lines.filter(Boolean).map(t => kit.h('p', {text: t})), !actions.length && lines.length < 2 ? kit.h('p', {class: 'ioInspectNote', text: 'No actions available here right now.'}) : null);
    let box = null;
    const list = [...actions.map(sheetAction).map(a => ({label: a.label, primary: a.primary, run: async () => {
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
  function showSettlement(id) {
    const q = placeInfo(id); if (!q) return;
    const realm = political?.realms.find(r => r.regions.includes(q.region));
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
  function renderSeason(sz) {
    seasonNow = sz.season;
    const {cols, rows, data} = sz.grid, c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const ctx2 = c.getContext('2d'), im = ctx2.createImageData(cols, rows);
    im.data.set(seasonPixels(decodeGrid(data, cols * rows), cols, rows, sz.season)); ctx2.putImageData(im, 0, 0);
    const url = c.toDataURL('image/png');
    if (map.getSource('seasonTint')) map.getSource('seasonTint').updateImage({url, coordinates: ATLAS_EXTENT});
    else { map.addSource('seasonTint', {type: 'image', url, coordinates: ATLAS_EXTENT}); map.addLayer({id: 'seasonTint', type: 'raster', source: 'seasonTint', layout: {visibility: layerState.seasons ? 'visible' : 'none'}, paint: {'raster-resampling': 'linear', 'raster-fade-duration': 0, 'raster-opacity': .9}}, map.getLayer('coastSurf') ? 'coastSurf' : 'provinceBorders'); }
    host.dataset.season = sz.season;
    renderLegend();
  }
  function destinationActions(item) {
    const to = item.to ?? item.destination; if (!to) return [];
    const q = (mapData.places ?? []).find(p => p.id === to);
    return q ? [{label: 'Show ' + (q.name ?? 'its destination') + ' on the map', run: () => flyTo(q)}] : [];
  }
  function renderPolitical(p) {
    if (!p) return;
    political = p;
    map.getSource('borders')?.setData(p.borders);
    const url = tintImage(p);
    if (map.getSource('realmTint')) map.getSource('realmTint').updateImage({url, coordinates: ATLAS_EXTENT});
    else { map.addSource('realmTint', {type: 'image', url, coordinates: ATLAS_EXTENT}); map.addLayer({id: 'realmTint', type: 'raster', source: 'realmTint', paint: {'raster-resampling': 'linear', 'raster-fade-duration': 0}}, 'provinceBorders'); }
    for (const m of realmLabels) m.remove();
    realmLabels.length = 0;
    for (const realm of p.realms) {
      if (!realm.anchor) continue;
      const label = document.createElement('button'); label.type = 'button'; label.className = 'ioRealmLabel';
      label.innerHTML = '<svg class="ioRealmArms" viewBox="0 0 32 32" width="18" height="18" aria-hidden="true">' + shieldSvg(realm.arms, realm.color, 6, 1, 20) + '</svg>'; label.append(document.createTextNode(realm.name)); label.title = realm.ownerName ? 'Held by ' + realm.ownerName : realm.name;
      label.onclick = () => { map.flyTo({center: realm.anchor, zoom: Math.max(map.getZoom(), 3.6)}); openPopup(realm.anchor, realm.name, [realm.ownerName ? 'Ruler: ' + realm.ownerName : 'Crown lands', 'Regions: ' + realm.regions.map(regionName).join(', ')], []); };
      realmLabels.push(new maplibregl.Marker({element: label}).setLngLat(realm.anchor).addTo(map));
    }
    arrangeLabels();
    renderLegend();
  }
  // Labels: realm names first (clear of the map's own controls), then settlement names by tier and rank,
  // each on the first free side of its icon, clear of controls, movers and the icons of other named places.
  const phone = () => host.clientWidth < 600;
  // Label sizes: settlement names are measured once (their text never changes), realm labels every time.
  const sizeOf = (el, fresh = false) => { if (!fresh && el._ioSize) return el._ioSize; const v = [el.offsetWidth, el.offsetHeight]; if (!v[0]) return [60, 14]; if (!fresh) el._ioSize = v; return v; };
  function chromeBoxes(origin) {
    const boxes = [];
    for (const el of host.querySelectorAll('.ioAtlasSearch, .ioAtlasResults:not([hidden]), .ioAtlasLegend, .ioAtlasCompass, .ioAtlasLayers button, .maplibregl-ctrl-group')) {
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
    const realmPick = placeLabels(realms.map((m, i) => { const p = map.project(m.getLngLat()), [w, h] = sizeOf(m.getElement(), true); return {id: 'realm-' + i, x: p.x, y: p.y, w, h, priority: i, sides: ['center']}; }), {width, height, obstacles: chrome, pad: 4});
    realms.forEach((m, i) => { m.getElement().style.visibility = realmPick.get('realm-' + i) ? 'visible' : 'hidden'; });
    const movers = [];
    const moverSize = host.dataset.zoomBand === 'continent' ? 26 : 34;
    for (const entry of markers.values()) { if (moverSize === 26 && entry.item?.kind === 'traveller') continue; const p = map.project(entry.marker.getLngLat()); if (p.x > -40 && p.y > -40 && p.x < width + 40 && p.y < height + 40) movers.push({l: p.x - moverSize / 2, t: p.y - moverSize / 2, r: p.x + moverSize / 2, b: p.y + moverSize / 2}); }
    const cands = [], dots = [];
    for (const [id, m] of nameLabels) {
      const p = map.project(m.getLngLat()), [w, h] = sizeOf(m.getElement());
      cands.push({id, x: p.x, y: p.y, w, h, priority: (TYPE_RANK[m._ioType] ?? 9) * 1000 + (m._ioOrder ?? 0)});
      dots.push({l: p.x - 4, t: p.y - 4, r: p.x + 4, b: p.y + 4});
    }
    const placedRealms = [...realmPick.values()].filter(Boolean).map(v => v.box);
    const pick = placeLabels(cands, {width, height, obstacles: [...chrome, ...placedRealms, ...movers, ...dots], pad: phone() ? 3 : 2});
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
  function renderActivity(data) {
    if (!data) return;
    live = data;
    map.getSource('flows')?.setData({type: 'FeatureCollection', features: (data.flows ?? []).map(f => ({type: 'Feature', properties: {count: f.count, goods: f.goods.join(', ')}, geometry: {type: 'LineString', coordinates: f.coordinates}}))});
    const keep = new Set();
    for (const item of data.items ?? []) {
      const visible = ['army', 'column', 'fleet'].includes(item.kind) ? layerState.armies : ['caravan', 'ship'].includes(item.kind) ? layerState.trade : item.kind === 'traveller' ? layerState.travellers : item.kind === 'weather' ? layerState.weather : true;
      if (!visible) continue;
      keep.add(item.id);
      let entry = markers.get(item.id);
      const svg = activityArt(item), at = item.motion ? motionPoint(item, Date.now() + clockOffset) : item.position;
      if (!entry) {
        const node = document.createElement('button'); node.type = 'button';
        entry = {node, marker: new maplibregl.Marker({element: node}).setLngLat(at).addTo(map), svg: null};
        node.onclick = e => { e.stopPropagation(); const cur = entry.item; if (cur.kind === 'army' && cur.stale) return openPopup(cur.position, cur.commander ? cur.commander + '\u2019s army' : 'Reported army', [describeActivity(cur, regionName), cur.confidence != null ? 'Your agents rated the report ' + cur.confidence + '% reliable.' : null, 'This is old news, not live sight: travel there or send scouts to learn more.'], [], 'Last reported'); if (cur.kind === 'army' && cur.actorId) { const acts = armyActions(cur, state); return openInspector('army', cur.actorId, cur.own ? 'Your army' : cur.commander ?? 'Army', acts.length ? [...acts, militaryHandoff(cur)] : acts); } if (['traveller', 'fleet', 'column'].includes(cur.kind) || cur.merchant) return openPopup(cur.position, activityTitle(cur), [describeActivity(cur, regionName), cur.relation === 'allied' ? 'Allied: their movements are shared with you.' : cur.relation === 'observed' ? 'Seen in lands you observe.' : null], destinationActions(cur), regionName(cur.region ?? cur.from ?? '')); if ('army', cur.actorId, cur.own ? 'Your army' : cur.commander ?? 'Army', armyActions(cur, state)); if ((cur.kind === 'caravan' || cur.kind === 'ship') && cur.id) return openInspector('convoy', cur.id, cur.kind === 'ship' ? 'Merchant ship' : 'Caravan', []); openPopup(cur.position, cur.kind.replace(/^./, c => c.toUpperCase()), [describeActivity(cur, regionName)], armyActions(cur, state), regionName(cur.region ?? cur.from ?? '')); };
        markers.set(item.id, entry);
      } else if (item.motion) entry.marker.setLngLat(at); else tween(entry.marker, item.position);
      // Swap only our own classes: MapLibre's maplibregl-marker classes (absolute position, anchor) must stay, or
      // every marker after the first falls into the normal flow, drawn sideways from where it is (atlas round 2).
      const cls = ['ioActivity', 'ioActivity-' + item.kind, item.own && 'ioOwn', item.stale && 'ioStale', item.relation === 'allied' && 'ioAllied', item.motion && 'ioMoving'].filter(Boolean);
      if (entry.cls) entry.node.classList.remove(...entry.cls);
      entry.node.classList.add(...cls); entry.cls = cls;
      entry.node.style.zIndex = String(moverLayer(item)); // your own forces on top where parties share a spot
      if (entry.svg !== svg) { entry.node.innerHTML = '<svg viewBox="0 -10 44 44" width="40" height="40" aria-hidden="true">' + svg + '</svg>'; entry.svg = svg; }
      entry.item = item;
      entry.node.setAttribute('aria-label', describeActivity(item, regionName));
      entry.node.title = describeActivity(item, regionName);
    }
    for (const [id, entry] of markers) if (!keep.has(id)) { entry.marker.remove(); markers.delete(id); }
    // Today's leg of every visible moving party: where it is heading on its real road before tomorrow.
    map.getSource('io-legs')?.setData({type: 'FeatureCollection', features: (data.items ?? []).filter(i => i.motion?.segment?.length > 1 && keep.has(i.id)).map(i => ({type: 'Feature', properties: {own: !!i.own, kind: i.kind}, geometry: {type: 'LineString', coordinates: i.motion.segment}}))});
    renderLegend(); arrangeLabels();
  }
  function renderLegend() {
    const legend = host.querySelector('.ioAtlasLegend');
    const c = live?.counts ?? {};
    const parts = [];
    const compact = host.clientWidth < 600; // one line on a phone: no realm count, no zero counts
    if (political && !compact) parts.push(political.realms.length + ' realms');
    parts.unshift(ZOOM_BAND_LABEL[host.dataset.zoomBand] ?? 'Continent');
    if (seasonNow) parts.unshift(seasonNow.replace(/^./, x => x.toUpperCase()));
    if (!compact || c.army) parts.push((c.army ?? 0) + ' armies');
    if (!compact || c.caravan || c.ship) parts.push(((c.caravan ?? 0) + (c.ship ?? 0)) + ' trade convoys');
    if (c.traveller) parts.push(c.traveller + ' travellers');
    if (c.fleet) parts.push(c.fleet + ' fleets');
    if (c.column) parts.push(c.column + ' columns');
    if (c.reported) parts.push(c.reported + ' reported (stale)');
    if (c.siege) parts.push(c.siege + ' sieges');
    if (c.campaign) parts.push(c.campaign + ' campaigns');
    legend.textContent = 'Day ' + (live?.day ?? state?.day ?? 0) + ' · ' + parts.join(' · ') + (live && !c.army && !c.caravan && !c.ship ? (live.quiet ? ' — the realms are quiet: no armies or caravans are on the move anywhere' : ' — none in lands you can observe') : '');
  }

  // Layer toggles (large touch targets).
  const toggles = host.querySelector('.ioAtlasLayers');
  const menu = document.createElement('button'); menu.type = 'button'; menu.className = 'ioLayersToggle'; menu.textContent = 'Layers'; menu.setAttribute('aria-expanded', 'false');
  menu.onclick = () => { const open = !toggles.classList.contains('open'); toggles.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); };
  toggles.append(menu);
  const layerMap = {borders: ['realmTint', 'realmBorders', 'realmHalo', 'regionBorders'], provinces: ['provinceBorders'], roads: ['roads'], trade: ['flows'], armies: [], travellers: [], weather: [], seasons: ['seasonTint']};
  for (const [key, label] of [['borders', 'Borders'], ['provinces', 'Provinces'], ['roads', 'Roads'], ['trade', 'Trade'], ['armies', 'Armies'], ['travellers', 'Travellers'], ['weather', 'Weather'], ['seasons', 'Seasons']]) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', 'true');
    b.onclick = () => {
      layerState[key] = !layerState[key]; b.setAttribute('aria-pressed', String(layerState[key]));
      for (const id of layerMap[key]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layerState[key] ? 'visible' : 'none');
      if (key === 'borders') for (const m of realmLabels) m.getElement().hidden = !layerState.borders;
      renderActivity(live);
    };
    toggles.append(b);
  }
  const full = document.createElement('button'); full.type = 'button'; full.className = 'ioFull'; full.textContent = '⛶ Full screen'; full.setAttribute('aria-pressed', 'false');
  full.onclick = () => { const on = !host.classList.contains('ioAtlasFull'); host.classList.toggle('ioAtlasFull', on); document.body.classList.toggle('atlasOpen', on); full.setAttribute('aria-pressed', String(on)); on ? map.cooperativeGestures?.disable?.() : touch && map.cooperativeGestures?.enable?.(); setTimeout(() => map.resize(), 50); };
  toggles.append(full);

  // Search with keyboard support.
  const search = host.querySelector('.ioAtlasSearch'), results = host.querySelector('.ioAtlasResults');
  const searchable = () => [...(mapData.places ?? []).filter(p => p.type === 'kingdom'), ...(mapData.settlements ?? [])];
  let picks = [], cursor = -1;
  const choose = q => { results.hidden = true; search.value = q.name; flyTo(q); if (q.type === 'kingdom') { const realm = political?.realms.find(r => r.regions.includes(q.id)); openPopup(coord(q.x, q.y), q.name, [realm ? 'Held by ' + (realm.ownerName ?? realm.name) : ''], settlementActions({...q, region: q.id, regionName: q.name}, state)); } else map.once('moveend', () => showSettlement(q.id)); };
  search.oninput = () => {
    picks = searchPlaces(searchable(), search.value); cursor = -1; results.replaceChildren();
    for (const q of picks) { const li = document.createElement('li'); li.setAttribute('role', 'option'); li.textContent = q.name + ' — ' + q.type; li.onclick = () => choose(q); results.append(li); }
    results.hidden = !picks.length;
  };
  search.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cursor = Math.max(0, Math.min(picks.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1))); [...results.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === cursor))); }
    else if (e.key === 'Enter' && picks.length) choose(picks[Math.max(0, cursor)]);
    else if (e.key === 'Escape') results.hidden = true;
  };

  await new Promise(resolve => map.once('load', resolve));
  if (rasterUrl) {
    map.addSource('terrainRaster', {type: 'image', url: rasterUrl, coordinates: ATLAS_EXTENT});
    map.addLayer({id: 'continuousTerrain', type: 'raster', source: 'terrainRaster', paint: {'raster-fade-duration': 0}}, 'provinceBorders');
    map.setLayoutProperty('terrain', 'visibility', 'none');
  }
  // Inked coastline with a pale surf line (atlas-season.js coastline), above the painted terrain.
  if (rivers?.coast?.features?.length) {
    map.addSource('coast', {type: 'geojson', data: rivers.coast});
    map.addLayer({id: 'coastSurf', type: 'line', source: 'coast', layout: {'line-join': 'round'}, paint: {'line-color': '#e9e3c9', 'line-opacity': .32, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2.5, 8, 9], 'line-blur': 2}}, 'provinceBorders');
    map.addLayer({id: 'coastInk', type: 'line', source: 'coast', layout: {'line-join': 'round'}, paint: {'line-color': '#3b3126', 'line-opacity': .55, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, .5, 8, 1.4]}}, 'provinceBorders');
  }
  map.addSource('io-legs', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  map.addLayer({id: 'io-legs', type: 'line', source: 'io-legs', minzoom: 3, layout: {'line-cap': 'round'}, paint: {'line-color': ['case', ['get', 'own'], '#f4e3a1', '#efe6cf'], 'line-opacity': .75, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.2, 8, 3], 'line-dasharray': [1, 1.6]}});

  for (const type of ['village', 'fiefdom', 'city', 'fortress', 'religious']) map.addImage('atlas-' + type, settlementIcon(type), {pixelRatio: 2});
  map.addLayer({id: 'settlementArt', type: 'symbol', source: 'settlements', layout: {'icon-image': ['concat', 'atlas-', ['get', 'type']], 'icon-allow-overlap': true,
    'icon-size': ['interpolate', ['linear'], ['zoom'], 1, ['match', ['get', 'type'], ['city', 'fortress'], .16, .05], 4, ['match', ['get', 'type'], ['city', 'fortress'], .4, ['village'], .12, .25], 7, .65, 10, 1.2]}});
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
    const showPreview = e => { if (!host.isConnected) return window.removeEventListener('io:route-preview', showPreview); const g = e.detail; map.getSource('io-route-preview')?.setData({type: 'FeatureCollection', features: g ? [g] : []}); const c = g?.geometry?.coordinates; if (c?.length > 1) { const b = c.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(c[0], c[0])); const phone = innerWidth < 900, sheetH = document.querySelector('.ioSheetCard')?.getBoundingClientRect().height ?? 0, box = map.getContainer().getBoundingClientRect(); map.fitBounds(b, {padding: phone ? {top: 40, left: 30, right: 30, bottom: Math.max(40, Math.min(box.height - 120, box.bottom - (innerHeight - sheetH) + 30))} : 80, maxZoom: 7.5, duration: 600}); } };
    const loadActive = async () => { if (!host.isConnected) return window.removeEventListener('io:travel-changed', loadActive); try { const r = await ctxRef.api('/travel/routes'); const features = []; for (const t of r.routes ?? []) { if (!t.geometry) continue; features.push({...t.geometry, properties: {kind: t.kind}}); const c = t.geometry.geometry.coordinates, f = t.departed == null ? 0 : (t.day - t.departed) / Math.max(1, t.due - t.departed); features.push({type: 'Feature', properties: {kind: t.kind, to: t.to, due: t.due}, geometry: {type: 'Point', coordinates: along(c, f)}}); } map.getSource('io-route-active')?.setData({type: 'FeatureCollection', features}); globalThis.__ioActiveRoutes = r.routes?.length ?? 0; globalThis.__ioRoutesDay = r.day; } catch (e) { console.warn('Routes unavailable', e); } };
    window.addEventListener('io:route-preview', showPreview); window.addEventListener('io:travel-changed', loadActive);
    globalThis.__ioRoutesLoaded = loadActive();
    globalThis.__ioAtlasNetwork = (async () => {
    try {
      const [net, mod] = await Promise.all([fetch('/atlas/network').then(r => r.ok ? r.json() : null), import('/atlas-network-layers.js?v=2')]);
      if (!net || !host.isConnected) return false;
      const ids = mod.addNetworkLayers(map, net, {riversBefore: 'provinceBorders', roadsBefore: 'flows'});
      for (const id of ['rivers', 'roads']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      layerMap.roads = ids.roads;
      if (!layerState.roads) for (const id of ids.roads) map.setLayoutProperty(id, 'visibility', 'none');
      mod.animateCurrent(map, host);
      return true;
    } catch (e) { console.warn('Road and river network unavailable', e); return false; }
  })();
  map.on('mouseenter', 'settlementArt', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'settlementArt', () => { map.getCanvas().style.cursor = ''; });
  map.on('resize', arrangeLabels);
  // Meaningful zoom levels: continent (realms and great movements), kingdoms (borders, provinces, every
  // party on the roads, city names) and local (lesser settlement names, today's legs). Names are HTML labels
  // for the settlements in view, so no glyph server is needed; arrangeLabels places them without overlap.
  let baseZoom = null;
  function applyZoomBand() {
    const z = map.getZoom(), band = zoomBand(z, baseZoom ?? 2.3);
    if (host.dataset.zoomBand !== band) { host.dataset.zoomBand = band; renderLegend(); }
    const wanted = new Set(), b = map.getBounds(), inView = [];
    for (const q of mapData.settlements ?? []) {
      if (!labelTier(q.type, z, baseZoom ?? 2.3, phone())) continue;
      const c = coord(q.mapX ?? q.x, q.mapY ?? q.y);
      if (c[0] > b.getWest() && c[0] < b.getEast() && c[1] > b.getSouth() && c[1] < b.getNorth()) inView.push([TYPE_RANK[q.type] ?? 9, q, c]);
    }
    inView.sort((a, b2) => a[0] - b2[0] || a[1].name.localeCompare(b2[1].name));
    inView.slice(0, phone() ? 40 : 90).forEach(([, q, c], order) => {
      wanted.add(q.id);
      const have = nameLabels.get(q.id); if (have) { have._ioOrder = order; return; }
      const el = document.createElement('div'); el.className = 'ioPlaceLabel ioPlace-' + q.type; el.textContent = q.name; el.style.visibility = 'hidden';
      const m = new maplibregl.Marker({element: el, anchor: 'center'}).setLngLat(c).addTo(map); m._ioType = q.type; m._ioOrder = order;
      nameLabels.set(q.id, m);
    });
    for (const [id, m] of nameLabels) if (!wanted.has(id)) { m.remove(); nameLabels.delete(id); }
    arrangeLabels();
  }
  map.on('moveend', applyZoomBand); applyZoomBand();
  // Moving parties glide along today's leg (once a second; nothing runs while the atlas is hidden).
  const animator = setInterval(() => {
    if (!host.isConnected) { clearInterval(animator); disposeMap(); return; }
    if (document.hidden || !onScreen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = Date.now() + clockOffset;
    for (const entry of markers.values()) if (entry.item?.motion) entry.marker.setLngLat(motionPoint(entry.item, now));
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
      renderActivity(data); delay = 15000;
    } catch { delay = Math.min(delay * 2, 120000); }
    timer = setTimeout(poll, delay);
  }
  const io = new IntersectionObserver(entries => { const was = onScreen; onScreen = entries.some(e => e.isIntersecting); if (onScreen && !was) poll(); });
  io.observe(host);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  await poll();

  instance = {
    host, map,
    attach(next) {
      ctxRef = next; state = next.state ?? state; renderLegend();
      if (state?.day != null && state.day !== globalThis.__ioRoutesDay) window.dispatchEvent(new CustomEvent('io:travel-changed')); // progress moves once a day, never by polling
      if (host.parentNode !== next.container) next.container.append(host);
      requestAnimationFrame(() => { map.resize(); arrangeLabels(); });
      poll();
    },
    refreshState(s) { state = s; },
    focusPlace(id) { const q = placeInfo(id); if (q) { flyTo(q); map.once('moveend', () => showSettlement(id)); } },
  };
  instance.attach(ctx);
  return instance;
}
