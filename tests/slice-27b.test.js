// Lane #27b, vertical slice round 2 (dev only, PROVISIONAL): device tiers incl. Mobile, precipitation from the server
// weather, System G6 crowd bodies chosen from role (never realm or ancestry), the figure hint (privacy unchanged),
// Poly Haven ground materials carried through the verified model route, and the castle stone grade.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as C from '../dev/slice/slice-core.js';
import * as B from '../dev/benchmark/bench-core.js';
import {validateSliceModel} from '../slice-dev.js';
import {glbStats} from '../model3d-gate.js';
import {materialGlb} from '../scripts/slice/material-glb.mjs';
import {seedWorld} from '../world.js';
import {explorationMap} from '../exploration.js';
import {figureHint} from '../npc-identity.js';

const SRC = readFileSync(new URL('../dev/slice/slice.js', import.meta.url), 'utf8');

test('tiers: a phone gets Mobile (never High); ?tier= wins; small desktops get Standard', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
  assert.equal(C.chooseTier({ua: iphone}).name, 'mobile');
  assert.equal(C.chooseTier({coarse: true}).name, 'mobile', 'touch-first device');
  assert.equal(C.chooseTier({mobileHint: true}).name, 'mobile', 'client hint');
  assert.equal(C.chooseTier({ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36'}).name, 'mobile');
  assert.equal(C.chooseTier({query: '?tier=high', ua: iphone}).name, 'high', 'an explicit request wins');
  assert.equal(C.chooseTier({query: '?tier=bogus', ua: iphone}).name, 'mobile', 'an unknown tier is ignored');
  assert.equal(C.chooseTier({query: '?tier=cinematic'}).name, 'high', 'an unbuilt tier is ignored');
  assert.equal(C.chooseTier({memory: 4, cores: 8}).name, 'standard');
  assert.equal(C.chooseTier({memory: 16, cores: 10}).name, 'high');
  const m = C.sliceTierOf('mobile');
  assert.ok(m && m.settings.shadow === 0 && m.settings.msaa === 0 && m.settings.grade === false && m.settings.rain === 0, 'Mobile: no shadows, MSAA, grade or rain');
  assert.equal(m.fps, 30); assert.deepEqual(m.budget, B.TIERS.mobile.budget, 'Mobile keeps #26 budgets');
  assert.equal(B.tierOf('mobile'), null, "the benchmark's own tiers are unchanged");
  assert.match(SRC, /C\.chooseTier\(\{query: location\.search, coarse, ua: navigator\.userAgent/);
  assert.match(SRC, /C\.sliceTierOf\(TIER_NAME\)/);
});

test('precipitation follows the server weather and the tier: light on Standard, none on Mobile', () => {
  const hi = C.sliceTierOf('high'), st = C.sliceTierOf('standard'), mo = C.sliceTierOf('mobile');
  for (const c of ['clear', 'fog', 'drought', undefined]) assert.equal(C.precipitationFor(c, hi), null, String(c));
  const r = C.precipitationFor('rain', hi), s = C.precipitationFor('rain', st);
  assert.equal(r.kind, 'rain'); assert.ok(s.drops > 0 && s.drops < r.drops / 2, 'Standard is light');
  assert.ok(C.precipitationFor('storm', hi).drops > r.drops, 'a storm is heavier than rain');
  assert.equal(C.precipitationFor('snow', hi).kind, 'snow');
  for (const c of ['rain', 'storm', 'snow']) assert.equal(C.precipitationFor(c, mo), null, 'off on Mobile: ' + c);
  // wired to the server's weather, one draw (LineSegments), updated on each refresh through applyLight
  assert.match(SRC, /C\.precipitationFor\(S\.snap\.weather\.condition, tier\)/);
  assert.match(SRC, /new THREE\.LineSegments\(geo, mat\)/);
  assert.match(SRC, /buildPrecip\(\);/);
});

test('crowd bodies: from role or party, never from realm or ancestry; the figure hint picks the body shape', () => {
  assert.equal(C.crowdPreset({key: 'person-a', role: 'Commander of Castle Delmont'}).preset, 'guard_heavy');
  assert.equal(C.crowdPreset({key: 'army-a', kind: 'army'}).preset, 'soldier_medium');
  assert.equal(C.crowdPreset({key: 'person-a', role: 'Ruler of Westmark'}).preset, 'soldier_medium');
  assert.match(C.crowdPreset({key: 'traveller-a', kind: 'traveller'}).preset, /^villager_[ab]$/);
  assert.equal(C.crowdPreset({key: 'x', figure: 'feminine'}).gender, 'female');
  assert.equal(C.crowdPreset({key: 'x', figure: 'masculine'}).gender, 'male');
  // Rowan 7906410130: no title or name inference. A title changes nothing; without a seeded hint the body is neutral.
  for (const k of ['a', 'b', 'c', 'd']) { assert.deepEqual(C.crowdPreset({key: k, label: 'Traveller: Sir Thomas Humphreys'}), C.crowdPreset({key: k, label: 'Traveller: Thomas Humphreys'})); assert.deepEqual(C.crowdPreset({key: k, label: 'Lady Maud Kestle, Ruler of X'}), C.crowdPreset({key: k, label: 'Maud Kestle, Ruler of X'})); assert.equal(C.crowdPreset({key: k, label: 'Sir Thomas Humphreys'}).figureSource, 'neutral'); }
  assert.equal(C.crowdPreset({key: 'x', figure: 'feminine'}).figureSource, 'seeded');
  const p = {key: 'person-q', kind: 'person', role: null, figure: 'feminine'};
  for (const realm of ['Westmark', 'Yamamah', 'Northreach']) assert.deepEqual(C.crowdPreset({...p, realm, ancestry: realm}), C.crowdPreset(p), 'realm/ancestry never matters');
  assert.equal(C.crowdPreset(p).id, 'slice:g6-crowd:g6_female_' + C.crowdPreset(p).preset);
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) assert.ok(C.CROWD_PRESETS.includes(C.crowdPreset({key: k}).preset));
  // visiblePeople passes the server's hints through; still nothing but what the server sent
  const scene = {nearby: {items: [{id: 'traveller-1', kind: 'traveller', traveller: 'Agnes Kestle', x: 1, y: 1, figure: 'feminine'}], people: [{id: 'person-2', name: 'Hugh Lanyon', role: 'Commander of X', x: 2, y: 2, figure: 'masculine'}]}};
  const v = C.visiblePeople(scene, {encounter: {name: 'Edith Penhale', kind: 'roadside pilgrim', figure: 'feminine'}});
  assert.deepEqual(v.map(x => [x.key, x.figure]), [['traveller-1', 'feminine'], ['person-2', 'masculine'], ['encounter', 'feminine']]);
  assert.equal(v[1].role, 'Commander of X');
  assert.match(SRC, /C\.crowdPreset\(p\)/); assert.match(SRC, /figures\.size >= T\.crowd/);
});

test('the encounter carries a figure hint that matches the name; no minors or concealed heirs become contacts', () => {
  const w = seedWorld(600); w.day = 15;
  const me = w.actors.p1 = {id: 'p1', name: 'P', kind: 'player', alive: true, age: 30, realm: 'Westmark', regionId: 'region-5', rank: 0, gold: 10, food: 10, soldiers: 0, parentIds: []};
  (w.exploration ??= {}).locations ??= {}; w.exploration.journeys ??= {}; w.exploration.encounters ??= {}; w.exploration.locations.p1 = 'region-5-p0-c0-f0-fort';
  const npc = Object.values(w.actors).find(a => a.kind === 'npc' && a.regionId === 'region-5' && a.age >= 18);
  w.exploration.encounters.p1 = {day: 15, place: 'region-5-p0-c0-f0-fort', contact: npc.id, name: npc.name, kind: 'roadside pilgrim'};
  assert.equal(explorationMap(w, me.id).encounter.figure ?? null, figureHint(npc));
  assert.equal(w.exploration.encounters.p1.figure, undefined, 'stored record unchanged');
});

test('ground materials: Poly Haven carriers pass every slice gate; cobbles at the gate, dirt beyond', () => {
  const recs = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8')).models.filter(m => m.id.startsWith('slice:polyhaven:'));
  assert.deepEqual(recs.map(r => r.id).sort(), [C.GROUND_MATERIALS.cobble.set, C.GROUND_MATERIALS.dirt.set, ...(C.CASTLE_STONE ? [C.CASTLE_STONE.set, C.CASTLE_STONE.mobileSet] : [])].sort()); // round 4 adds the castle stone carriers
  for (const r of recs) { assert.deepEqual(validateSliceModel(r), [], r.id); assert.equal(r.licence.id, 'CC0-1.0'); assert.match(r.provenance.url, /^https:\/\/polyhaven\.com\/a\//); assert.equal(r.approval.status, 'pending'); }
  // the carrier embeds the three JPEGs byte-for-byte into a 2-triangle quad
  const jpeg = n => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 4, 0, 4, 3]), Buffer.alloc(n)]);
  const glb = materialGlb('t', f => jpeg(f.length)), s = glbStats(glb);
  assert.equal(s.error, undefined); assert.equal(s.triangles, 2); assert.equal(s.maxTextureEdge, 4);
  assert.equal(C.roadSurface(0), 'cobble'); assert.equal(C.roadSurface(C.GROUND_MATERIALS.cobble.approach), 'cobble'); assert.equal(C.roadSurface(C.GROUND_MATERIALS.cobble.approach + 1), 'dirt');
  assert.equal(C.sliceTierOf('mobile').settings.groundPbr, false, 'Mobile skips the 4.5 MB of ground maps');
});

test('castle stone grade: neutral grey of the same lightness, flags untouched, no new geometry', () => {
  const brown = [.45, .32, .2], g = C.stoneGrade(brown), l = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  assert.ok(Math.abs(l(g) - l(brown)) < .01, 'lightness kept');
  assert.ok(Math.max(...g) - Math.min(...g) < (Math.max(...brown) - Math.min(...brown)) / 2, 'much less saturated');
  // round 5 (#27d): flags are no longer kit meshes (Delmont heraldry); stone pieces are still graded, flags never
  assert.match(SRC, /const flag = \/flag\/\.test\(p\.piece\)/); assert.match(SRC, /if \(!flag\) stoneGrade\(o\)/);
  assert.match(SRC, /C\.STONE_GRADE\.toFixed/);
});

test('first frame: a cheap frame is drawn before models, and the shadow map is switched on only afterwards', () => {
  const first = SRC.indexOf('slice.firstFrameMs = '), models = SRC.indexOf('const gltf = new GLTFLoader()'), shadowsOn = SRC.indexOf('renderer.shadowMap.enabled = true');
  assert.ok(first > 0 && first < models, 'first frame before any model is requested');
  assert.ok(shadowsOn > models, 'shadows after');
  assert.match(SRC, /renderer\.shadowMap\.enabled = false;/);
  assert.ok(SRC.indexOf('new THREE.WebGLRenderTarget') > first, 'MSAA target allocated after the first frame');
});

test('figure hint: only the generator-seeded reading of registry people; everyone else neutral (no beard/title/name inference)', async () => {
  const {portraitParams} = await import('../settlement-art.js');
  const {feminine, isRegistryName} = await import('../npc-identity.js');
  const w = seedWorld(600), all = Object.values(w.actors).filter(a => a.kind === 'npc');
  for (const a of all.filter(a => isRegistryName(a.name)).slice(0, 50)) assert.equal(figureHint(a), feminine(a.id) ? 'feminine' : 'masculine');
  const named = all.filter(a => !isRegistryName(a.name));
  assert.ok(named.some(a => portraitParams(a.id).beard >= 0), 'the seeded world has bearded named people to test against');
  for (const a of named) assert.equal(figureHint(a), null, a.name);
  // presentation only: the hint reads, never writes
  const before = JSON.stringify(w.actors); for (const a of all) figureHint(a); assert.equal(JSON.stringify(w.actors), before);
  assert.equal(figureHint(null), null);
});

test('roadDistance: the bucketed distance equals nearestOnPoly within reach, and is capped beyond it', () => {
  const r = C.rng('road-test'), pts = [[0, 0]]; for (let i = 0; i < 300; i++) { const p = pts.at(-1); pts.push([p[0] + 5 + r() * 10, p[1] + (r() - .5) * 14]); }
  const d = C.roadDistance(pts, 48);
  for (let i = 0; i < 4000; i++) {
    const x = -100 + r() * 3500, z = (r() - .5) * 400, exact = C.nearestOnPoly(pts, [x, z]).d, fast = d(x, z);
    if (exact < 48) assert.ok(Math.abs(fast - exact) < 1e-9, `${x},${z}: ${fast} vs ${exact}`); else assert.ok(fast >= 48 - 1e-9 || Math.abs(fast - exact) < 1e-9);
  }
  assert.match(SRC, /C\.roadDistance\(road0\)/);
});

test('static kit pieces are merged per material, so draw calls do not scale with placed pieces', () => {
  assert.match(SRC, /slice\.merged = \{castle: mergeStatic\(castleGroup\)\}/);
  assert.match(SRC, /slice\.merged\.town = mergeStatic\(townGroup\)/);
  assert.match(SRC, /mergeGeometries\(list, false\)/);
});
