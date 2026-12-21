// Lane #27d, vertical slice round 4 (dev only, PROVISIONAL): Poly Haven stone on the castle kit (triplanar), a retargeted
// walk clip, a compact stamp and overlay-aware framing on phones, a seamless arrival, a PENDING table of canon body
// types, and the arrive-at-the-gate moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as C from '../dev/slice/slice-core.js';
import {validateSliceModel} from '../slice-dev.js';

const SRC = readFileSync(new URL('../dev/slice/slice.js', import.meta.url), 'utf8');
const MODELS = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8')).models;
const hex = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

test('castle stone: CC0 Poly Haven carriers (1k and a Mobile 512) pass every slice gate', () => {
  for (const id of [C.CASTLE_STONE.set, C.CASTLE_STONE.mobileSet]) {
    const r = MODELS.find(m => m.id === id); assert.ok(r, id);
    assert.deepEqual(validateSliceModel(r), [], id); assert.equal(r.licence.id, 'CC0-1.0'); assert.equal(r.approval.status, 'pending');
    assert.equal(r.provenance.url, 'https://polyhaven.com/a/castle_wall_slates'); assert.equal(r.provenance.registryKey, 'polyhaven:castle_wall_slates');
    assert.match(r.dir, /^slice27d-/); assert.equal(r.triangles, 2);
  }
  assert.equal(MODELS.find(m => m.id === C.CASTLE_STONE.set).maxTextureEdge, 1024);
  assert.equal(MODELS.find(m => m.id === C.CASTLE_STONE.mobileSet).maxTextureEdge, 512);
});

test('castle stone: the kit plaster becomes stone; roofs, window voids and paint keep the palette', () => {
  // the swatches the walls, towers and gatehouse actually sample (measured from the kit's UVs)
  for (const h of ['ebb48e', 'f2bf99', 'ca845c', 'fadcb8', 'd6956e', 'e4aa84']) assert.ok(C.stoneWeight(hex(h)) > .95, h);
  for (const h of ['5c68c5', '658ed7', '404048', 'ff8040', '4c9a5c']) assert.ok(C.stoneWeight(hex(h)) < .05, h);
  // the shader uses the same thresholds, maps triplanar in world space and keeps the round 2 grade off the stone
  assert.match(SRC, /smoothstep\(\.05, \.15, p\.r - p\.b\) \* \(1\. - smoothstep\(\.6, \.75, sat\)\) \* smoothstep\(\.25, \.4, mx\)/);
  assert.match(SRC, /vSW = \(modelMatrix \* vec4\(transformed, 1\.\)\)\.xyz/);
  assert.match(SRC, /C\.STONE_GRADE\.toFixed\(3\)\} \* \(1\. - wS\)/);
  assert.match(SRC, /TIER_NAME === 'mobile' \? C\.CASTLE_STONE\.mobileSet : C\.CASTLE_STONE\.set/);
});

test('framing: overlay insets keep the S1 gate clear of the stamp and the people panel on a phone', () => {
  const gd = [1, 0], castle = [0, 0], gate = C.stationTarget('S1', {castle, gateDir: gd, base: 0});
  const s = {pos: [4.5 * C.TILE - 12, 0], h: 1.7, look: [4.5 * C.TILE + 20, 0], lookH: 3, fov: 30}, aspect = 844 / 390; // landscape phone: the height binds, so the bands matter
  const plain = C.fitShot(s, {aspect, corners: gate}), ins = {top: .06, bottom: .3};
  const fit = C.fitShot(s, {aspect, corners: gate, insets: ins});
  assert.ok(fit.fit.fits, 'still fits');
  assert.ok(fit.fit.need > plain.fit.need && (fit.fov > plain.fov || fit.fit.back > plain.fit.back), `covered bands demand a wider or farther shot (${plain.fov.toFixed(1)}/${plain.fit.back} -> ${fit.fov.toFixed(1)}/${fit.fit.back})`);
  assert.deepEqual(fit.fit.insets, {top: .06, bottom: .3, left: 0, right: 0});
  // with insets the corners land inside the free band: the FOV needed WITH insets is within the fitted FOV
  const eye = [fit.pos[0], fit.h, fit.pos[1]], at = [fit.look[0], fit.lookH, fit.look[1]];
  assert.ok(C.frustumNeed(eye, at, gate, aspect, ins) <= fit.fov + 1e-6);
  // no insets: exactly round 3
  assert.equal(C.frustumNeed(eye, at, gate, aspect), C.frustumNeed(eye, at, gate, aspect, null));
  assert.deepEqual(C.insetsOf({top: .9, bottom: -1}), {top: .3, bottom: 0, left: 0, right: 0}, 'clamped');
});

test('framing: overlay rectangles become bands; edge boxes count as their cheapest band', () => {
  const W = 390, H = 844, r = (left, top, width, height) => ({left, top, width, height, right: left + width, bottom: top + height});
  assert.deepEqual(C.overlayInsets([r(6, 6, 240, 22), r(0, 640, 380, 176)], W, H), {top: 28 / H, bottom: (H - 640) / H, left: 0, right: 0}, 'the compact stamp and the panel are bands');
  assert.equal(C.overlayInsets([r(0, 300, 380, 544)], W, H).bottom, .3, 'clamped');
  assert.equal(C.overlayInsets([r(6, 6, 370, 90)], W, H).top, 96 / H);
  // round 5: an edge box counts as its cheapest band (the desktop stamp, the desktop people panel); a floating box does not
  assert.deepEqual(C.overlayInsets([r(1210, 500, 380, 300)], 1600, 900), {top: 0, bottom: 0, left: 0, right: 390 / 1600}, 'desktop side panel -> right band');
  assert.deepEqual(C.overlayInsets([r(10, 10, 700, 110)], 1600, 900), {top: 120 / 900, bottom: 0, left: 0, right: 0}, 'desktop stamp -> top band');
  assert.deepEqual(C.overlayInsets([r(600, 300, 200, 100)], 1600, 900), {top: 0, bottom: 0, left: 0, right: 0}, 'floating box ignored');
});

test('stamp: one compact line on Mobile or a narrow window, still PROVISIONAL', () => {
  const css = readFileSync(new URL('../dev/slice/slice.css', import.meta.url), 'utf8'), html = readFileSync(new URL('../dev/slice/index.html', import.meta.url), 'utf8');
  assert.match(css, /body\.compact #stamp \{[^}]*flex-direction: row[^}]*white-space: nowrap/);
  assert.match(css, /body\.compact #what, body\.compact #truth, body\.compact #stats \{ display: none; \}/);
  assert.doesNotMatch(css, /body\.compact #prov \{[^}]*display: none/, 'the PROVISIONAL label is never hidden');
  assert.match(html, /<b id="prov">PROVISIONAL &mdash; not accepted/);
  assert.match(SRC, /classList\.toggle\('compact', TIER_NAME === 'mobile' \|\| innerWidth <= 640\)/);
  assert.match(SRC, /insets: overlays\(\)/);
});

test('arrival: stale road people and dialogue are dropped; the road runs into a cobbled square', () => {
  assert.match(SRC, /if \(S\.snap\) S\.snap = \{\.\.\.S\.snap, nearby: null\};/);
  // a stale scene's nearby would still produce the traveller; without it only the own encounter remains
  const snap = {nearby: {items: [{id: 'traveller-1', kind: 'traveller', traveller: 'Sir Thomas Humphreys', x: 1, y: 1}]}};
  assert.equal(C.visiblePeople(snap, null)[0].label, 'Traveller: Sir Thomas Humphreys');
  assert.deepEqual(C.visiblePeople({...snap, nearby: null}, null), []);
  assert.deepEqual(C.visiblePeople({...snap, nearby: null}, {encounter: {name: 'A pedlar', kind: 'merchant'}}).map(p => p.key), ['encounter']);
  const d = {key: 'traveller-1', at: 1000};
  assert.equal(C.dialogueStale(d, [{key: 'traveller-1'}], 1e9), false, 'speaker still there');
  assert.equal(C.dialogueStale(d, [], 1000 + C.DIALOGUE_HOLD - 1), false, 'held long enough to read');
  assert.equal(C.dialogueStale(d, [], 1000 + C.DIALOGUE_HOLD), true);
  assert.equal(C.panelHeading({ended: true, destination: 'Juniperwatercross'}), 'Arrived at Juniperwatercross');
  assert.equal(C.panelHeading({people: [{}]}), 'On the road');
  // round 5: the ribbon no longer switches to cobbles near the town (a hard seam); a fading cobble overlay does (slice-27d-r5)
  assert.equal(C.surfaceAt(500, 10), 'dirt'); assert.equal(C.surfaceAt(500, 400), 'dirt'); assert.equal(C.surfaceAt(5, 400), 'cobble');
  assert.equal(C.townSquareFade(0), 1); assert.equal(C.townSquareFade(C.TOWN_SQUARE.radius), 0);
  assert.ok(C.townEarth(C.TOWN_SQUARE.radius) > .3 && C.townEarth(C.TOWN_SQUARE.earth) === 0);
});

test('arrive at the gate: a castle-bound party ends at the gate with a title card; the town has its own', () => {
  assert.deepEqual(C.arrivalMoment({toTown: false}), {at: 'gate', title: 'Castle Delmont', sub: 'You arrive at the gate'});
  assert.equal(C.arrivalMoment({toTown: true, townName: 'Juniperwatercross'}).sub, 'You arrive in the town square');
  assert.match(SRC, /nearestOnPoly\(route, toTownEnd \? town : gate\)\.at/);
  assert.match(SRC, /nearGate = !toTownEnd && Math\.hypot\(p\[0\] - gate\[0\], p\[1\] - gate\[1\]\) < C\.GATE_MOMENT\.near/);
});

test('interaction: one choice at a time, the same two routes, tap-to-focus sends nothing', () => {
  assert.match(SRC, /if \(S\.busy\) return S\.dialogue; S\.busy = person\.key;/);
  assert.match(SRC, /b\.disabled = !!S\.busy/);
  assert.deepEqual(C.actionFor({kind: 'encounter'}, 'approach'), {route: '/road-encounter', body: {choice: 'listen'}});
  assert.deepEqual(C.actionFor({kind: 'traveller'}, 'approach').route, null);
  const tap = SRC.slice(SRC.indexOf("canvas.addEventListener('pointerup'"), SRC.indexOf("slice.focus = key"));
  assert.ok(tap.length > 50); assert.doesNotMatch(tap, /api\(|fetch\(|choose\(/, 'a tap only marks the person');
  // every POST from the page still goes through choose -> C.actionFor (no new routes)
  assert.equal((SRC.match(/api\(a\.route, a\.body\)/g) ?? []).length, 1);
});

test('canon body types: schema approved by Rowan (round 5), sourced fields only, everyone else on the current rule', () => {
  assert.equal(C.CANON_BODY_STATUS, 'SCHEMA APPROVED BY ROWAN (CONSERVATIVE); VALUES PROVISIONAL');
  const src = readFileSync(new URL('../dev/slice/slice-core.js', import.meta.url), 'utf8');
  assert.match(src, /PENDING ROWAN APPROVAL \(round 4; schema approved in round 5, below\)\. DEV SLICE ONLY/);
  for (const [name, e] of Object.entries(C.CANON_BODY_TYPES)) {
    for (const k of C.CANON_BODY_FIELDS) if (e[k] !== null) assert.ok(e.sources.length, `${name}.${k} needs a quoted source`);
    for (const q of e.sources) { const [, file, line, text] = q.match(/^([\w./-]+):(\d+) "(.+)"$/); const got = readFileSync(new URL('../' + file, import.meta.url), 'utf8').split('\n')[line - 1];
      assert.ok(got.includes(text), `${name}: the quote is on ${file}:${line}`); }
  }
  // no canon text gives a build or height today
  assert.ok(Object.values(C.CANON_BODY_TYPES).every(e => e.build === null && e.height === null));
  assert.equal(C.canonBodyFor('Lord Delmont'), null, 'no source: current rule');
  assert.equal(C.canonBodyFor('Ser Aldric McCray, Knight').figure, 'masculine');
  assert.equal(C.crowdPreset({key: 'k', label: 'Ser Aldric McCray'}).canon.status, C.CANON_BODY_STATUS);
  assert.equal(C.crowdPreset({key: 'k', label: 'Lord Delmont'}).canon, undefined);
  for (const minor of ['Elswyth Delmont', 'Lyanne Delmont', 'Korben McCray', 'Zen McCray']) assert.equal(Object.hasOwn(C.CANON_BODY_TYPES, minor), false);
});

test('equipment swap and lineup: G6 slot names map to the knight vocabulary; previews are labelled and send nothing', () => {
  assert.match(SRC, /\{helmet: 'head', weapon_R: 'weapon_r', weapon_L: 'weapon_l'\}/);
  assert.match(SRC, /OPTIONAL = new Set\(\['head'\]\)/, 'a helmet can be taken off');
  assert.match(SRC, /slice\.gear = \(slot, name\) => \{ const g = preview\?\.gear \?\? gear; let pick = swapGear\(g, SLOT\(slot\), name\)/);
  const pv = SRC.slice(SRC.indexOf('slice.previewLineup = async'), SRC.indexOf('function clearPreviews()'));
  assert.match(pv, /PROVISIONAL PRESET PREVIEW/); assert.doesNotMatch(pv, /api\(|fetch\(|S\.people/, 'models only, never people');
  assert.match(SRC, /'PROVISIONAL PRESET PREVIEW: G6 lineup '/);
  assert.ok(C.walkBodyId('slice:g6-crowd:g6_male_villager_a') === 'slice:g6-walk:g6_male_villager_a');
  assert.ok(C.WALK_CLIP.name.test('human_female_walk') && !C.WALK_CLIP.name.test('human_male_run'));
});

test('Rowan feedback: a readable storm on the phone, still darker than rain; the square is a destination', () => {
  const m = C.skyFor('midday', 'storm', 'mobile'), h = C.skyFor('midday', 'storm', 'high'), rain = C.skyFor('midday', 'rain', 'mobile');
  assert.ok(m.light > h.light && m.exposure > h.exposure, 'Mobile gets the wet readability lift');
  assert.equal(m.zenith, h.zenith); assert.equal(m.fogDensity, h.fogDensity, 'same atmosphere');
  assert.ok(m.light < rain.light, 'a storm stays darker than rain');
  assert.ok(h.light >= .5, 'storm ambient lifted from round 3 (.4)');
  assert.ok(C.TOWN_SQUARE.anchors.some(a => a.piece === 'well'), 'round 5: the well is a square anchor (C.TOWN_SQUARE.anchors)');
});

test('walk: every G6 crowd body has a CC0 walk-retargeted twin that passes the slice gates, plus the loadout body', () => {
  for (const sex of ['male', 'female']) for (const p of C.CROWD_PRESETS) {
    const id = C.walkBodyId(`slice:g6-crowd:g6_${sex}_${p}`), r = MODELS.find(m => m.id === id); assert.ok(r, id);
    assert.deepEqual(validateSliceModel(r), [], id); assert.equal(r.licence.id, 'CC0-1.0'); assert.equal(r.dir, 'slice27d-g6-walk-r5', 'round 5: the upright re-run'); assert.equal(r.approval.status, 'pending');
  }
  const lo = MODELS.find(m => m.id === 'slice:g6-walk:g6_male_loadout'); assert.ok(lo); assert.deepEqual(validateSliceModel(lo), []);
  assert.ok(C.WALK_CLIP.heightsPerSecond > .4 && C.WALK_CLIP.heightsPerSecond < .9, 'a walking pace (about 1 m/s for a 1.72 m figure)');
});

test('regression: no statement hides behind a trailing comment on the light and preview lines', () => {
  // the first round 4 batch failed because a trailing comment swallowed bounce.userData.dir (focusShadow read .x of undefined)
  assert.match(SRC, /^\s*bounce\.color\.setHex\(L\.ground\)[^\n]*?; bounce\.userData\.dir = new THREE\.Vector3/m);
  assert.match(SRC, /play\(preview, gait, [^\n]*?; focusShadow\(\[x, z\]\);/);
});
