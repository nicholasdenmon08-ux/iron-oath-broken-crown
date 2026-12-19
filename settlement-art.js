// Procedural settlement art (v0.40, graphics-011). Pure functions shared by the browser client and the
// tests: deterministic, unique character portraits and a deterministic town plan for a canonical place.
// No external or generated imagery: every portrait is drawn from continuous features derived from the
// character's id, so distinct identities never share a picture and the same identity always looks the
// same on every screen.

export function hash32(s) { let h = 2166136261 >>> 0; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }
export function rng(seed) { let a = hash32(seed) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, list) => list[Math.floor(r() * list.length)];
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;

// --- Portraits ------------------------------------------------------------------------------------
export function portraitParams(id, {age = 30} = {}) {
  const r = rng('portrait:' + id);
  return {
    skin: [18 + r() * 22, 25 + r() * 35, 28 + r() * 50],     // hue, saturation, lightness
    hair: [r() < .15 ? 0 : 15 + r() * 30, 20 + r() * 50, age >= 55 ? 62 + r() * 25 : 8 + r() * 45],
    hairStyle: Math.floor(r() * 8), beard: r() < .45 ? Math.floor(r() * 4) : -1,
    eyes: [pick(r, [25, 30, 95, 120, 200, 210]), 30 + r() * 40, 22 + r() * 25],
    garment: [r() * 360, 25 + r() * 45, 22 + r() * 30], trim: [r() * 360, 40 + r() * 40, 45 + r() * 25],
    headwear: r() < .35 ? Math.floor(r() * 4) : -1,
    face: .82 + r() * .26, jaw: .75 + r() * .35, brow: r(), nose: .7 + r() * .6, mouth: .7 + r() * .6, eyeGap: .85 + r() * .3, age,
  };
}
// A coarse fingerprint used to assert no two identities share a portrait.
export function portraitKey(p) {
  const q = (x, n) => Math.round(x * n);
  return [q(p.skin[0], .5), q(p.skin[2], .3), q(p.hair[0], .3), q(p.hair[2], .3), p.hairStyle, p.beard, p.eyes[0], q(p.garment[0], .2), q(p.garment[2], .3), p.headwear, q(p.face, 25), q(p.jaw, 20), q(p.nose, 15), q(p.eyeGap, 15)].join(',');
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export function portraitSVG(id, {age = 30, name = '', size = 96} = {}) {
  const p = portraitParams(id, {age}), skin = hsl(...p.skin), hair = hsl(...p.hair), shade = hsl(p.skin[0], p.skin[1], Math.max(10, p.skin[2] - 14));
  const fw = 30 * p.face, fh = 38 * p.jaw, cx = 50, cy = 46, ex = 10 * p.eyeGap;
  const hairPaths = [
    `M${cx - fw - 2} ${cy - 4} Q${cx} ${cy - fh - 22} ${cx + fw + 2} ${cy - 4} Q${cx} ${cy - fh - 6} ${cx - fw - 2} ${cy - 4}Z`,
    `M${cx - fw - 4} ${cy + 18} Q${cx - fw - 8} ${cy - fh - 10} ${cx} ${cy - fh - 14} Q${cx + fw + 8} ${cy - fh - 10} ${cx + fw + 4} ${cy + 18} L${cx + fw - 2} ${cy - 8} Q${cx} ${cy - fh + 2} ${cx - fw + 2} ${cy - 8}Z`,
    `M${cx - fw} ${cy - 10} Q${cx} ${cy - fh - 16} ${cx + fw} ${cy - 10}Z`,
    `M${cx - fw - 6} ${cy + 40} Q${cx - fw - 12} ${cy - fh - 12} ${cx} ${cy - fh - 16} Q${cx + fw + 12} ${cy - fh - 12} ${cx + fw + 6} ${cy + 40} L${cx + fw - 4} ${cy - 6} Q${cx} ${cy - fh} ${cx - fw + 4} ${cy - 6}Z`,
    `M${cx - fw + 4} ${cy - 14} Q${cx} ${cy - fh - 4} ${cx + fw - 4} ${cy - 14}Z`,
    `M${cx - fw - 2} ${cy - 2} Q${cx - 6} ${cy - fh - 20} ${cx + fw + 2} ${cy - 10} Q${cx} ${cy - fh - 4} ${cx - fw - 2} ${cy - 2}Z`,
    `M${cx - fw - 3} ${cy + 8} Q${cx} ${cy - fh - 18} ${cx + fw + 3} ${cy + 8} Q${cx + fw - 6} ${cy - fh} ${cx} ${cy - fh - 4} Q${cx - fw + 6} ${cy - fh} ${cx - fw - 3} ${cy + 8}Z`,
    '',
  ];
  const beard = p.beard < 0 ? '' : [`<path d="M${cx - fw * .7} ${cy + 14} Q${cx} ${cy + fh + 10} ${cx + fw * .7} ${cy + 14} Q${cx} ${cy + fh - 2} ${cx - fw * .7} ${cy + 14}Z" fill="${hair}"/>`,
    `<path d="M${cx - 9} ${cy + 18} Q${cx} ${cy + 14} ${cx + 9} ${cy + 18}" stroke="${hair}" stroke-width="3" fill="none"/>`,
    `<path d="M${cx - 6} ${cy + 22} Q${cx} ${cy + fh + 6} ${cx + 6} ${cy + 22}Z" fill="${hair}"/>`,
    `<path d="M${cx - fw * .9} ${cy + 4} Q${cx} ${cy + fh + 16} ${cx + fw * .9} ${cy + 4} L${cx + fw * .6} ${cy + 12} Q${cx} ${cy + fh} ${cx - fw * .6} ${cy + 12}Z" fill="${hair}"/>`][p.beard];
  const hat = p.headwear < 0 ? '' : [`<path d="M${cx - fw - 6} ${cy - fh + 4} L${cx + fw + 6} ${cy - fh + 4} L${cx + fw - 2} ${cy - fh - 12} L${cx - fw + 2} ${cy - fh - 12}Z" fill="${hsl(...p.trim)}"/>`,
    `<path d="M${cx - fw - 2} ${cy - fh + 6} Q${cx} ${cy - fh - 26} ${cx + fw + 2} ${cy - fh + 6}Z" fill="${hsl(...p.garment)}"/>`,
    `<ellipse cx="${cx}" cy="${cy - fh + 2}" rx="${fw + 10}" ry="5" fill="${hsl(...p.trim)}"/><rect x="${cx - fw + 2}" y="${cy - fh - 16}" width="${(fw - 2) * 2}" height="18" rx="4" fill="${hsl(...p.trim)}"/>`,
    `<path d="M${cx - fw - 4} ${cy + 20} Q${cx - fw - 8} ${cy - fh - 14} ${cx} ${cy - fh - 16} Q${cx + fw + 8} ${cy - fh - 14} ${cx + fw + 4} ${cy + 20} L${cx + fw - 4} ${cy + 18} L${cx + fw - 4} ${cy - 10} Q${cx} ${cy - fh - 2} ${cx - fw + 4} ${cy - 10} L${cx - fw + 4} ${cy + 18}Z" fill="${hsl(p.garment[0], 15, 75)}"/>`][p.headwear];
  const lines = p.age >= 50 ? `<path d="M${cx - ex - 6} ${cy + 3} l-4 2 M${cx + ex + 6} ${cy + 3} l4 2" stroke="${shade}" stroke-width="1"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc(name ? 'Portrait of ' + name : 'Portrait')}">` +
    `<rect width="100" height="100" rx="12" fill="${hsl(p.garment[0], 18, 16)}"/>` +
    `<path d="M14 100 Q16 76 50 72 Q84 76 86 100Z" fill="${hsl(...p.garment)}"/><path d="M40 74 L50 86 L60 74" stroke="${hsl(...p.trim)}" stroke-width="3" fill="none"/>` +
    `<rect x="${cx - 7}" y="${cy + fh - 8}" width="14" height="14" fill="${shade}"/>` +
    `<ellipse cx="${cx}" cy="${cy}" rx="${fw}" ry="${fh}" fill="${skin}"/>` +
    (hairPaths[p.hairStyle] ? `<path d="${hairPaths[p.hairStyle]}" fill="${hair}"/>` : '') +
    `<path d="M${cx - ex - 6} ${cy - 8 - p.brow * 3} l10 ${-1 + p.brow * 2} M${cx + ex + 6} ${cy - 8 - p.brow * 3} l-10 ${-1 + p.brow * 2}" stroke="${hair}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<ellipse cx="${cx - ex}" cy="${cy - 2}" rx="3.4" ry="2.4" fill="#f4efe6"/><ellipse cx="${cx + ex}" cy="${cy - 2}" rx="3.4" ry="2.4" fill="#f4efe6"/>` +
    `<circle cx="${cx - ex}" cy="${cy - 2}" r="1.7" fill="${hsl(...p.eyes)}"/><circle cx="${cx + ex}" cy="${cy - 2}" r="1.7" fill="${hsl(...p.eyes)}"/>` +
    `<path d="M${cx} ${cy} q${-2 * p.nose} ${7 * p.nose} 1 ${8 * p.nose}" stroke="${shade}" stroke-width="1.6" fill="none"/>` +
    `<path d="M${cx - 6 * p.mouth} ${cy + 15} q${6 * p.mouth} 3 ${12 * p.mouth} 0" stroke="${hsl(p.skin[0], 45, Math.max(20, p.skin[2] - 22))}" stroke-width="2" fill="none" stroke-linecap="round"/>` +
    lines + beard + hat + `</svg>`;
}

// --- Town plan ------------------------------------------------------------------------------------
export const WORLD = {width: 1200, height: 820};
const HOUSES = {city: 22, fiefdom: 12, fortress: 7, village: 9, religious: 7};
const CIVIC = {
  city: [['market', 'Market square'], ['hall', 'Town hall'], ['chapel', 'Chapel'], ['smithy', 'Smithy'], ['well', 'Well']],
  fiefdom: [['hall', 'Manor hall'], ['market', 'Market'], ['chapel', 'Chapel'], ['well', 'Well']],
  fortress: [['keep', 'Keep'], ['barracks', 'Barracks'], ['well', 'Cistern']],
  village: [['market', 'Village green'], ['chapel', 'Chapel'], ['well', 'Well']],
  religious: [['chapel', 'Sanctuary'], ['hall', 'Cloister'], ['well', 'Well']],
};
const SIZE = {tavern: [120, 84], library: [126, 92], market: [150, 110], hall: [150, 104], keep: [170, 140], chapel: [96, 120], smithy: [96, 76], barracks: [140, 80], well: [34, 34], house: [70, 56], stall: [96, 64], stable: [112, 72]};
export const INTERACTIVE = new Set(['tavern', 'library', 'market', 'hall', 'keep', 'chapel']);

export function layoutSettlement(view) {
  const place = view.place, r = rng('plan:' + place.id), cx = WORLD.width / 2, cy = WORLD.height / 2 + 20;
  const buildings = [], taken = [];
  const fits = (x, y, w, h) => x - w / 2 > 30 && x + w / 2 < WORLD.width - 30 && y - h > 40 && y < WORLD.height - 30 && !taken.some(t => Math.abs(t.x - x) < (t.w + w) / 2 + 14 && Math.abs((t.y - t.h / 2) - (y - h / 2)) < (t.h + h) / 2 + 34); // two tiles of street below every door
  const place_ = (b, ring, tries = 200) => {
    const [w, h] = SIZE[b.kind] ?? SIZE.house;
    for (let i = 0; i < tries; i++) {
      const a = r() * Math.PI * 2, d = ring[0] + r() * (ring[1] - ring[0]) + i * .6;
      const x = cx + Math.cos(a) * d * 1.35, y = cy + Math.sin(a) * d * .78;
      if (fits(x, y, w, h)) { const out = {...b, x: Math.round(x), y: Math.round(y), w, h}; taken.push(out); buildings.push(out); return out; }
    }
    return null;
  };
  const civic = CIVIC[place.type] ?? CIVIC.village;
  const centre = civic[0];
  place_({id: 'civic:' + centre[0], kind: centre[0], name: centre[1], interactive: INTERACTIVE.has(centre[0])}, [0, 30]);
  const SITE = [[/market/i, 'stall'], [/stable/i, 'stable'], [/workshop|forge|mill/i, 'smithy'], [/home|house|manor/i, 'house']];
  for (const e of view.establishments ?? []) {
    const kind = e.type === 'library' ? 'library' : e.type === 'tavern' ? 'tavern' : (SITE.find(([re]) => re.test(e.name))?.[1] ?? 'house');
    place_({id: e.id, kind, site: e.type === 'site', name: e.name, interactive: true, placeId: e.id}, [140, 260]);
  }
  for (const [kind, name] of civic.slice(1)) place_({id: 'civic:' + kind, kind, name, interactive: INTERACTIVE.has(kind)}, [120, 300]);
  const houses = HOUSES[place.type] ?? 8;
  for (let i = 0; i < houses; i++) place_({id: 'house:' + i, kind: 'house', name: 'Dwelling', interactive: false}, [220, 420], 80);
  const roads = buildings.filter(b => b.kind !== 'house' && b.kind !== 'well').map(b => ({from: [cx, cy], to: [b.x, b.y + 6]}));
  const trees = Array.from({length: 26}, (_, i) => { const a = r() * Math.PI * 2, d = 380 + r() * 160; return {x: Math.round(cx + Math.cos(a) * d * 1.3), y: Math.round(cy + Math.sin(a) * d * .7), s: .7 + r() * .6}; })
    .filter(t => t.x > 10 && t.x < WORLD.width - 10 && t.y > 20 && t.y < WORLD.height - 10 && !taken.some(b => Math.abs(b.x - t.x) < b.w / 2 + 18 && Math.abs(b.y - b.h / 2 - t.y) < b.h / 2 + 22));
  return {centre: [cx, cy], buildings, roads, trees};
}

// Where each present person stands and the loop they walk (deterministic per person and day).
export function peoplePaths(view, plan) {
  const spots = plan.buildings.filter(b => b.kind !== 'house').concat(plan.buildings.filter(b => b.kind === 'house').slice(0, 6));
  return (view.people ?? []).filter(p => p.present).slice(0, 40).map(p => {
    const r = rng('walk:' + p.id + ':' + view.day), a = pick(r, spots), b = pick(r, spots);
    const at = (s, k) => [s.x + (r() - .5) * s.w * .6, s.y + 14 + r() * 10 * k];
    return {id: p.id, path: [at(a, 1), plan.centre.map((v, i) => v + (r() - .5) * 90 * (i ? .6 : 1)), at(b, 1)], speed: 14 + r() * 16, phase: r()};
  });
}

export function describePerson(p) {
  const work = p.professions?.length ? p.professions.join(' and ') : 'no recorded calling';
  const rank = ['commoner', 'squire', 'knight', 'captain', 'general', 'marshal'][Math.min(5, p.rank ?? 0)] ?? 'commoner';
  return `${p.name}, ${p.age}, ${p.kind === 'player' ? 'a fellow traveller' : rank}; ${work}. ${p.resident ? 'Lives here' : 'Visiting'}${p.present ? ' and is here now' : ' but is away at the moment'}. Their trust in you: ${p.trust}.`;
}
