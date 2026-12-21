// Lane 34d: phone-legible selection, the entry affordance and continuity between the town and the buildings in it.
// Pure rules (town-selection.js) plus the wiring in settlement-client.js / iso-town.js / mobile.html.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {interiorView} from '../settlement-interiors.js';
import {heraldryOf} from '../appearance.js';
import {entryFor, frameFor, returnCell, roleOf, bearsArms, shieldSvg, TOUCH_MIN, SAFE} from '../town-selection.js';

const html = readFileSync(new URL('../mobile.html', import.meta.url), 'utf8');
const client = readFileSync(new URL('../settlement-client.js', import.meta.url), 'utf8');
const town = readFileSync(new URL('../iso-town.js', import.meta.url), 'utf8');
const INSIDE = ['smithy', 'chapel', 'barracks', 'keep', 'hall', 'house', 'stable'], VENUES = ['tavern', 'library'];
const PLACE = 'region-5-p0-c0-f0-city', w = seedWorld(600);
const local = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === w.geography.places[PLACE].region);
const far = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId !== w.geography.places[PLACE].region);
w.exploration ??= {locations: {}, journeys: {}}; w.exploration.locations ??= {}; w.exploration.locations[local.id] = PLACE;
const vHere = settlementView(w, local.id, PLACE), vFar = settlementView(w, far.id, PLACE), map = settlementMap(vHere);
for (const b of map.buildings) if (b.kind === 'smithy' || b.kind === 'barracks' || b.kind === 'stable') b.interactive = true; // as settlement-client.js load() does
const L = isoLayout(vHere, map);
// the tavern and library are the town's venues (child places); this seeded world has none yet, so one stands in
const INN = {id: 'venue:inn', kind: 'tavern', name: 'The Rusty Hare', placeId: PLACE + '-tavern', interactive: true, tx: 10, ty: 10, tw: 4, th: 4, door: [12, 14]};

test('touch targets: every town action, list entry and the phone bar are at least 44 px', () => {
  assert.equal(TOUCH_MIN, 44);
  const rule = html.match(/\.ioTownPanel button,\.ioTownList button,\.ioTownHead button,\.ioTownSelBar button\{min-height:(\d+)px;min-width:(\d+)px\}/);
  assert.ok(rule, 'one rule covers the panel, list, header and bar buttons');
  assert.ok(+rule[1] >= TOUCH_MIN && +rule[2] >= TOUCH_MIN);
  assert.doesNotMatch(html, /\.ioTownList button\{min-height:40px\}/, 'the old 40 px list rule is gone');
  assert.match(html, /\.ioTownSelBar button:focus-visible,\.ioTownPanel button:focus-visible\{outline:3px solid/, 'visible keyboard focus');
});

test('keyboard: Return near a building selects it and focuses its action; Return again uses the same button', () => {
  assert.match(town, /e\.key === 'Enter'[^\n]*select\('building', b, false, \{keyboard: true\}\)/);
  assert.match(client, /function select\(kind, ref, fromList, opts = \{\}\)/);
  assert.match(client, /if \(opts\.keyboard\) \(primary \?\? panel\.querySelector\('button'\)\)\?\.focus\(\)/);
  // the phone bar repeats the panel's own button (a real <button>, so Return and Space work) and can be closed
  const bar = client.slice(client.indexOf('function selectionBar('), client.indexOf('function select(kind'));
  assert.match(bar, /el\('button', \{type: 'button', className: 'ioTownAct', textContent: primary\.textContent, onclick: \(\) => primary\.click\(\)\}\)/);
  assert.match(bar, /className: 'ioTownSelClose', ariaLabel: 'Close'/);
  assert.match(bar, /role: 'group', ariaLabel: 'Selected: '/);
});

test('entry: only enterable buildings, only when present and free; never hidden, never for a player who is not here', () => {
  assert.equal(vHere.viewer.present, true); assert.notEqual(vFar.viewer?.present, true);
  const offered = [];
  for (const b of [...L.buildings, INN]) {
    const e = entryFor({view: vHere, building: b, enterable: INSIDE, venues: VENUES});
    if (e.kind) { offered.push(b.kind); assert.ok(b.interactive, b.id + ': entry only on a building that can be tapped and is labelled'); assert.ok(INSIDE.includes(b.kind) || (b.placeId && VENUES.includes(b.kind)), b.kind); }
    assert.equal(entryFor({view: vFar, building: b, enterable: INSIDE, venues: VENUES}).kind, null, b.id + ': no entry from afar');
    assert.equal(entryFor({view: vHere, building: b, encounter: {name: 'a traveller'}, enterable: INSIDE, venues: VENUES}).kind, null, 'answer the road first');
    assert.equal(entryFor({view: vHere, building: b, venue: {id: 'x'}, enterable: INSIDE, venues: VENUES}).kind, null, 'not from inside a venue');
    assert.equal(entryFor({view: vHere, building: b, inside: {id: 'y'}, enterable: INSIDE, venues: VENUES}).kind, null, 'not from inside a building');
  }
  for (const k of ['keep', 'hall', 'smithy', 'tavern']) assert.ok(offered.includes(k), k + ' can be entered when present');
  assert.deepEqual(entryFor({view: vHere, building: INN, enterable: INSIDE, venues: VENUES}), {kind: 'venue', label: 'Go into The Rusty Hare', destination: INN.placeId});
  assert.ok(!offered.includes('market') && !offered.includes('well'));
  // the server is the authority: an interior is refused to a player who is not present, and granted to one who is
  const keep = L.buildings.find(b => b.kind === 'keep');
  assert.throws(() => interiorView(w, far.id, PLACE, keep.id), /Travel to .* to go inside/);
  assert.equal(interiorView(w, local.id, PLACE, keep.id).building.kind, 'keep');
  // the panel decides through entryFor (one rule), and the venue button uses the venue's own destination
  assert.match(client, /entry = entryFor\(\{view, building: b, venue, inside, encounter: ex\?\.encounter, enterable: INSIDE, venues: VENUES\}\)/);
  assert.match(client, /if \(entry\.kind === 'interior'\)/); assert.match(client, /else if \(entry\.kind === 'venue'\) primary = actionButton\(panel, entry\.label, \(\) => api\('\/personal-travel', \{destination: entry\.destination\}\)\)/);
});

test('camera: stays put on desktop and when the building is already in view; a phone pan settles (no drift)', () => {
  const b = L.buildings.find(x => x.kind === 'hall'), f0 = frameFor(L, b, null);
  const [cx, cy] = [(f0.box.x0 + f0.box.x1) / 2, (f0.box.y0 + f0.box.y1) / 2];
  const view = (x, y, w = 620, h = 1046) => ({x: x - w / 2, y: y - h / 2, width: w, height: h});
  assert.equal(frameFor(L, b, view(cx + 3000, cy), {coarse: false}).pan, null, 'desktop: never moves the camera');
  const far = frameFor(L, b, view(cx + 3000, cy), {coarse: true});
  assert.ok(far.pan, 'phone: an off-screen building is brought into view');
  const after = view(...far.pan), again = frameFor(L, b, after, {coarse: true});
  assert.equal(again.pan, null, 'after the pan the same selection does not move it again');
  assert.ok(Math.abs((again.box.y0 + again.box.y1) / 2 - (after.y + after.height * (SAFE.top + (1 - SAFE.bottom)) / 2)) < 1, 'centred in the safe area above the phone action bar');
  assert.deepEqual(frameFor(L, b, after, {coarse: true}), again, 'deterministic');
  // the door marker sits on the building's door; the step-out cell is walkable and next to that door
  assert.deepEqual(f0.door, L.toWorld(b.door[0] + .5, b.door[1] + .5));
  for (const x of L.buildings.filter(x => x.interactive && x.door)) { const c = returnCell(map, x); if (!c) continue; assert.ok(!map.blocked[c[1]][c[0]], x.id + ' step-out cell walkable'); assert.ok(Math.abs(c[0] - x.door[0]) + Math.abs(c[1] - Math.min(map.rows - 1, x.door[1])) <= 2, x.id + ' at its door'); }
  // the camera keeps its remembered place when a view is rebuilt (stepping out does not recentre it)
  assert.match(town, /const saved = memory\.place === view\.place\.id \? memory : null;\n\s*if \(saved\) \{ cam\.setZoom\(rig\.clampZoom\(saved\.zoom\)\); cam\.centerOn\(saved\.x, saved\.y\); \}/);
  assert.match(client, /function afterReturn\(env\)[\s\S]*?select\('building', b, false, \{stay: true\}\)/, 'the building just left is selected again');
  assert.match(client, /selected = \{kind, id: ref\.id, stay: !!opts\.stay\}/); assert.match(town, /\{coarse: !!env\.coarse && !fromList && !target\.stay\}/, 'and the camera does not pan for it');
});

test('hall versus inn: the actual role, and the settlement lord\'s canonical arms on the hall and keep only', () => {
  const P = w.geography.places[PLACE], lord = w.actors[P.owner] ?? w.actors[w.regions[P.region].owner], arms = vHere.place.arms;
  assert.ok(lord?.alive && arms, 'Westmark city is held by a living lord (here the Crown)');
  assert.deepEqual({...arms, of: undefined}, {...heraldryOf(w, lord), of: undefined}); assert.equal(arms.of, lord.name);
  assert.deepEqual(vFar.place.arms, arms, 'public, like the lord\'s name');
  const hall = L.buildings.find(b => b.kind === 'hall'), inn = INN;
  assert.ok(bearsArms(hall) && bearsArms(L.buildings.find(b => b.kind === 'keep')) && !bearsArms(inn) && !bearsArms(L.buildings.find(b => b.kind === 'house')));
  assert.match(roleOf(hall, vHere), /^Town hall · civic seat of /); assert.match(roleOf(inn, vHere), /^Inn · /);
  const svg = shieldSvg(arms); assert.ok(svg.includes(arms.colours.field) && svg.includes(arms.colours.other), 'drawn in the lord\'s tinctures');
  assert.doesNotMatch(shieldSvg({colours: {field: 'red" onload="x', other: '#fff'}}), /onload/, 'colours are validated before use');
  assert.match(town, /if \(bearsArms\(b\) && view\.place\?\.arms\) crests\.push/, 'map: a crest beside the hall and keep labels');
  assert.doesNotMatch(town, /fillCircle\(sx, sy|hallMass/, 'no pasted banners');
});
