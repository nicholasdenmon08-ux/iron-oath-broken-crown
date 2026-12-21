// Town view: selection framing, entry and continuity (lane 34d). Pure helpers, no DOM and no Phaser, shared by
// settlement-client.js (panel), iso-town.js (outline, door marker, camera) and the tests.
//
// - entryFor: the ONE place that decides whether a building offers "Go into …". It mirrors the rules the panel
//   already used (present, not inside a venue or building, no road encounter pending, an enterable kind; venues go
//   through personal travel). Nothing new is enterable and a player who is not present is never offered entry; the
//   server still refuses an interior to anyone not present.
// - frameFor: what the selected building's frame looks like on screen and whether the camera should move. The
//   camera moves only on a coarse pointer (phone) and only when the building is not already in the safe part of
//   the view; otherwise it stays exactly where it is.
// - returnCell: after stepping out of a building or venue the player stands at its door again (not the town spawn).
// - roleOf / shieldSvg: the building's actual role, and the lord's canonical arms (appearance.js heraldryOf, sent
//   with the settlement view) on the hall and keep: what tells the town hall from the inn.
export const TOUCH_MIN = 44; // px, WCAG 2.5.5 target size for every town action
export const SAFE = {x: .14, top: .12, bottom: .30}; // phone: keep the frame clear of the edges and of the action bar

export function entryFor({view, building: b, venue = null, inside = null, encounter = null, enterable = [], venues = []}) {
  const v = view?.viewer ?? {}, here = !!v.present && !venue && !inside;
  if (!b || !b.interactive) return {kind: null}; // no hidden entry: only a building that is tapped, listed and labelled
  if (b.placeId && venues.includes(b.kind)) {
    if (!here) return {kind: null, reason: 'Travel to ' + view.place.name + ' first.'};
    if (encounter) return {kind: null, reason: 'Answer ' + encounter.name + ' (above) before going anywhere.'};
    return {kind: 'venue', label: 'Go into ' + b.name, destination: b.placeId};
  }
  if (!enterable.includes(b.kind) || (view.place.type === 'religious' && b.kind === 'stable')) return {kind: null};
  if (!here) return {kind: null, reason: v.present ? null : 'Travel to ' + view.place.name + ' to go inside.'};
  if (encounter) return {kind: null, reason: 'Answer ' + encounter.name + ' (above) before going anywhere.'};
  return {kind: 'interior', label: 'Go into ' + b.name};
}

// L: iso layout (toWorld); b: building footprint {tx, ty, tw, th, door}; cam: {x, y, width, height} world view (as
// Phaser's camera.worldView) or null; returns world-space outline, door point, and a pan target or null.
export function frameFor(L, b, cam, {coarse = false} = {}) {
  const outline = [[b.tx, b.ty], [b.tx + b.tw, b.ty], [b.tx + b.tw, b.ty + b.th], [b.tx, b.ty + b.th]].map(([c, r]) => L.toWorld(c, r));
  const door = b.door ? L.toWorld(b.door[0] + .5, b.door[1] + .5) : null;
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]), box = {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys) - 60, y1: Math.max(...ys)};
  let pan = null;
  if (coarse && cam && cam.width > 0 && cam.height > 0) {
    const sx0 = cam.x + cam.width * SAFE.x, sx1 = cam.x + cam.width * (1 - SAFE.x), sy0 = cam.y + cam.height * SAFE.top, sy1 = cam.y + cam.height * (1 - SAFE.bottom);
    const inside = box.x0 >= sx0 && box.x1 <= sx1 && box.y0 >= sy0 && box.y1 <= sy1;
    // centre the building in the safe area (which sits above the action bar); a building bigger than the safe area
    // is centred once and then left alone, so selecting it again never moves the camera
    const target = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2 + cam.height * (SAFE.bottom - SAFE.top) / 2];
    if (!inside && Math.hypot(target[0] - (cam.x + cam.width / 2), target[1] - (cam.y + cam.height / 2)) > 8) pan = target;
  }
  return {outline, door, box, pan};
}

// the walkable cell at (or next to) a building's door, for standing there again after stepping out
export function returnCell(map, b) {
  if (!b?.door || !map?.blocked) return null;
  const free = ([x, y]) => x >= 0 && y >= 0 && x < map.cols && y < map.rows && !map.blocked[y]?.[x];
  const [dc, dr] = b.door, row = Math.min(map.rows - 1, dr);
  for (const c of [[dc, row], [dc, row + 1], [dc - 1, row], [dc + 1, row], [dc, row - 1], [dc - 1, row + 1], [dc + 1, row + 1]]) if (free(c)) return c;
  return null;
}

const ROLE = {hall: 'Town hall', keep: 'Keep', tavern: 'Inn', library: 'Library', chapel: 'Chapel', smithy: 'Smithy', barracks: 'Barracks', stable: 'Stables', market: 'Market square', house: 'Dwelling'};
export function roleOf(b, view) {
  const role = ROLE[b.kind] ?? null; if (!role) return null;
  const owner = view?.place?.owner ?? view?.place?.arms?.of ?? null;
  if (b.kind === 'keep') return role + ' \u00b7 ' + (owner ? 'seat of ' + owner : 'seat of ' + view.place.name);
  if (b.kind === 'hall') return role + ' \u00b7 civic seat of ' + view.place.name + (owner ? ', held by ' + owner : '');
  if (b.kind === 'tavern') return role + ' \u00b7 meals, beds and company';
  return role;
}
// which buildings carry the settlement lord's arms: its keep and its town hall (never the inn or a house)
export const bearsArms = b => b?.kind === 'hall' || b?.kind === 'keep';

// A small heater shield in the lord's tinctures (heraldryOf: colours.field / colours.other, division).
const safeHex = c => /^#[0-9a-f]{3,8}$/i.test(String(c)) ? c : null;
const shields = new Map(); // lane 39-QA: one shield per (tinctures, division, size): a selection re-uses it instead of rebuilding the string
export function shieldSvg(arms, size = 28) {
  const key = [arms?.colours?.field, arms?.colours?.other, arms?.division, size].join('|');
  let svg = shields.get(key); if (svg === undefined) { svg = drawShield(arms, size); if (shields.size > 64) shields.clear(); shields.set(key, svg); }
  return svg;
}
function drawShield(arms, size) {
  const f = safeHex(arms?.colours?.field) ?? '#6b5a44', o = safeHex(arms?.colours?.other) ?? '#e8e4d8', d = arms?.division ?? 'plain', w = 20, h = 26;
  const P = 'M2 2h20v13q0 7-10 10q-10-3-10-10Z';
  const part = {'per-pale': '<rect x="12" y="0" width="12" height="28"/>', 'per-fess': '<rect x="0" y="13" width="24" height="16"/>', 'per-bend': '<path d="M2 2L22 26H2Z"/>',
    quarterly: '<rect x="12" y="0" width="12" height="13"/><rect x="0" y="13" width="12" height="16"/>', chevron: '<path d="M2 21L12 10L22 21V15L12 4L2 15Z"/>',
    fess: '<rect x="0" y="10" width="24" height="6"/>', pale: '<rect x="9.5" y="0" width="5" height="28"/>', cross: '<rect x="10" y="0" width="4" height="28"/><rect x="0" y="9" width="24" height="4"/>',
    saltire: '<path d="M2 2L22 26M22 2L2 26" stroke="' + o + '" stroke-width="3.5"/>'}[d] ?? '';
  return '<svg viewBox="0 0 24 28" width="' + Math.round(size * w / h) + '" height="' + size + '" aria-hidden="true" focusable="false"><clipPath id="ioSealClip"><path d="' + P + '"/></clipPath><path d="' + P + '" fill="' + f + '"/><g clip-path="url(#ioSealClip)" fill="' + o + '">' + part + '</g><path d="' + P + '" fill="none" stroke="#2b2117" stroke-width="1.6"/></svg>';
}
