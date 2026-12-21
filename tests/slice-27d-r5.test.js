// Lane #27d, vertical slice round 5 (dev only, PROVISIONAL; Rowan, mailbox 7905164347): equipment grips and the
// two-handed fallback, a compact seamless town square peopled only by the game's own settlement view, an upright walk,
// lineup order and edge-aware framing, a lighter storm sky, and House Delmont's stored arms on the castle banners.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {homedir} from 'node:os';
import * as C from '../dev/slice/slice-core.js';
import {heraldryOf} from '../appearance.js';

const SRC = readFileSync(new URL('../dev/slice/slice.js', import.meta.url), 'utf8');
const ASSETS = process.env.SLICE_ASSET_DIR ?? `${homedir()}/Movies/Merlin Studios/Inbox/optimized`;

test('square: sized from its anchors, compact, and one contiguous ground with the road (no material seam)', () => {
  const T = C.TOWN_SQUARE, far = Math.max(...T.anchors.map(a => Math.hypot(a.along, a.across)));
  assert.ok(T.radius >= far + 3 && T.radius <= 12, `compact: ${T.radius.toFixed(1)} m around anchors out to ${far.toFixed(1)} m (round 4: 17 m)`);
  assert.deepEqual(T.anchors.map(a => a.piece), ['well', 'marketstand-1', 'marketstand-2']);
  // the ribbon never switches to cobbles at the town end (round 4's hard seam); the overlay fades in smoothly
  assert.equal(C.surfaceAt(500), 'dirt'); assert.equal(C.surfaceAt(5), 'cobble');
  assert.equal(C.townCobble(T.radius - 3), 1); assert.equal(C.townCobble(T.cobbleReach), 0);
  let prev = 1; for (let d = 0; d <= T.cobbleReach + 2; d += .25) { const v = C.townCobble(d); assert.ok(v <= prev + 1e-12, 'monotone'); assert.ok(prev - v < .06, `no step at ${d} m`); prev = v; }
  // contiguous: wherever the square fades out, the road overlay is still (nearly) full, and the earth tint reaches past both
  for (let d = T.radius - T.fade; d <= T.radius; d += .25) assert.ok(C.townSquareFade(d) + C.townCobble(d) > .9, `covered at ${d} m`);
  assert.ok(T.earth > T.radius && C.townEarth(T.radius) > .5);
  assert.match(SRC, /C\.surfaceAt\(Math\.hypot\(p\[0\] - gate0\[0\], p\[1\] - gate0\[1\]\)\)/, 'ribbon material by the gate distance only');
  assert.match(SRC, /oa\.push\(C\.townCobble\(dT\)\)/, 'overlay alpha from townCobble');
});

test('square people: only who GET /settlement lists as present, adult NPCs, never invented', () => {
  const view = {access: 'present', people: [
    {id: 'b', name: 'Bera Holt', age: 40, kind: 'npc', present: true, resident: true},
    {id: 'a', name: 'Anselm Reed', age: 31, kind: 'npc', present: true, resident: false},
    {id: 'kid', name: 'Child', age: 9, kind: 'npc', present: true},
    {id: 'p1', name: 'A Player', age: 30, kind: 'player', present: true},
    {id: 'away', name: 'Away', age: 50, kind: 'npc', present: false},
    {id: 'noage', name: 'No Age', kind: 'npc', present: true},
  ]};
  const out = C.squarePeople(view);
  assert.deepEqual(out.map(p => p.id), ['a', 'b'], 'stable order; minors, players, absent and unknown-age people excluded');
  assert.deepEqual(out.map(p => p.label), ['Anselm Reed, visiting', 'Bera Holt, resident']);
  assert.ok(out.every(p => p.kind === 'resident' && p.source === 'settlement' && p.key === 'resident:' + p.id));
  assert.deepEqual(C.squarePeople(null), []); assert.deepEqual(C.squarePeople({people: []}), [], 'nobody listed: an empty square');
  assert.equal(C.squarePeople({people: Array.from({length: 20}, (_, i) => ({id: 'n' + i, name: 'N' + i, age: 30, kind: 'npc', present: true}))}, 4).length, 4);
  // approach uses the game's own local conversation (its access, minor and consent rules); ignore sends nothing
  assert.deepEqual(C.actionFor(out[0], 'approach'), {route: '/tavern-conversation', body: {other: 'a'}});
  assert.equal(C.actionFor(out[0], 'ignore').route, null);
  assert.equal(C.panelHeading({ended: true, destination: 'Juniperwatercross', people: out}), 'Arrived at Juniperwatercross \u2014 2 in the square');
  assert.equal(C.panelHeading({ended: true, destination: 'J', people: [{kind: 'encounter'}, ...out]}), 'Arrived at J \u2014 someone is waiting');
  // the page asks only after arriving at the town end, and only GET /settlement for that place
  assert.match(SRC, /if \(S\.ended && S\.townPlace\) \{ const view = await api\('\/settlement\?place=' \+ encodeURIComponent\(S\.townPlace\)\)/);
  assert.match(SRC, /if \(toTownEnd && onCorridor\) \{ S\.townPlace = corridor\.town\.id;/);
});

test('heraldry: the banners carry the stored Delmont arms (argent, a fess sable, a crescent), no crosses', () => {
  const stored = heraldryOf(null, {id: 'delmont', name: 'Lord Delmont'});
  assert.deepEqual({...C.DELMONT_ARMS, colours: {...C.DELMONT_ARMS.colours}}, stored, 'exactly appearance.js heraldryOf');
  assert.deepEqual(stored.colours, {field: '#e8e4d8', other: '#23201d'});
  const P = C.bannerPlan(C.DELMONT_ARMS, 128, 440);
  assert.equal(P.field, '#e8e4d8'); assert.equal(P.fess.colour, '#23201d'); assert.equal(P.charge.kind, 'crescent');
  assert.ok(P.charge.cy + P.charge.r < P.fess.y, 'the crescent sits in chief, clear of the fess');
  const F = C.bannerPlan(C.DELMONT_ARMS, 160, 120); assert.ok(F.charge.cy + F.charge.r < F.fess.y && F.charge.cy - F.charge.r >= 0, 'also on the tower flags');
  for (const division of ['cross', 'saltire']) assert.throws(() => C.bannerPlan({...C.DELMONT_ARMS, division}), /no crosses/);
  // every kit flag piece is replaced; no kit flag mesh is drawn
  assert.match(SRC, /o = flag \? heraldicFlag\(p\.piece\) : byPiece\.get\(p\.piece\)\.clone\(true\)/);
  assert.match(SRC, /C\.bannerPlan\(C\.DELMONT_ARMS, w, h\)/);
});

test('equipment: relaxed grips, two-handed only in the authored two-hand stance, honest fallback while walking', () => {
  for (const [k, q] of Object.entries(C.GRIP.relaxed)) assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-3, k + ' unit quaternion');
  assert.deepEqual(Object.keys(C.GRIP.relaxed).sort(), ['wep_main_hand_sword_old', 'wep_shield_old']);
  assert.ok(C.GRIP.relaxedClips.test('human_male_walk') && C.GRIP.relaxedClips.test('human_female_idle') && !C.GRIP.relaxedClips.test('human_male_idle_combat_two_handed_melee'));
  const two = C.GRIP.twoHand.item;
  assert.deepEqual(C.loadoutRule({weaponR: two, gait: 'idle', stance: true}), {weaponR: two, offHand: false, clip: 'stance', grip: 'authored', note: 'two-handed sword: G6 two-hand stance (both hands on the hilt), shield put away'});
  const w = C.loadoutRule({weaponR: two, gait: 'walk', stance: true});
  assert.equal(w.weaponR, 'wep_main_hand_sword_old'); assert.equal(w.clip, 'walk'); assert.match(w.note, /omitted while walking/);
  assert.equal(C.loadoutRule({weaponR: two, gait: 'idle', stance: false}).weaponR, 'wep_main_hand_sword_old', 'no stance clip: omitted');
  assert.deepEqual(C.loadoutRule({weaponR: 'wep_main_hand_sword_old', gait: 'walk'}), {weaponR: 'wep_main_hand_sword_old', offHand: true, clip: 'walk', grip: 'relaxed', note: null});
  // the relaxed idle is chosen before any combat idle; the grips follow the rule; the stamp shows the note
  assert.match(SRC, /\['idle', \/\(\^\|\[_\|\]\)idle\$\/i\]/);
  assert.match(SRC, /m\.quaternion\.copy\(rule\.grip === 'authored' \? m\.userData\.gripAuthored : m\.userData\.gripRelaxed\)/);
  assert.match(SRC, /preview\.loadout\?\.note/);
});

test('equipment and walk, measured on the built assets (skipped when the asset folder is absent)', async t => {
  const glb = `${ASSETS}/slice27d-g6-walk-r5/g6_male_loadout.glb`, rep = `${ASSETS}/slice27d-g6-walk-r5/walk-report.json`;
  if (!existsSync(glb) || !existsSync(rep)) return t.skip('assets not on this machine');
  const r = JSON.parse(readFileSync(rep, 'utf8'));
  for (const [name, f] of Object.entries(r.files)) { assert.ok(Math.abs(f.leanDeg.after - f.leanDeg.target) < 2, `${name}: upright (${f.leanDeg.before} -> ${f.leanDeg.after} deg)`); assert.equal(f.bob, .6); }
  const {fit} = await import('../scripts/slice/grip-fit.mjs'), g = await fit(glb);
  for (const k of Object.keys(C.GRIP.relaxed)) assert.deepEqual(g.relaxed[k].map(v => +v.toFixed(4)), C.GRIP.relaxed[k].map(v => +v.toFixed(4)), k + ': slice-core carries the fitted grip');
  for (const [k, c] of Object.entries(g.clearance.relaxed)) assert.ok(c.worst <= 2, `${k}: no clipping over idle + walk (worst ${c.worst} body vertices)`);
  assert.ok(g.twoHand && g.twoHand.palmR.off < .25 && g.twoHand.palmL.off < .25 && Math.abs(g.twoHand.palmL.along - g.twoHand.palmR.along) < .9, 'both palms on the two-handed hilt');
});

test('lineup and framing: first preset on the left of the frame; edge overlays count; fixed overlays are seen', () => {
  const pv = SRC.slice(SRC.indexOf('slice.previewLineup = async'), SRC.indexOf('function clearPreviews()'));
  assert.match(pv, /const along = \[-side\[1\], side\[0\]\];/);
  // screen-right of a camera looking along `side` (three.js: y up): cross(f, up) = [-f.z, 0, f.x]
  const f = [0, 0, -1], right = [-f[2], f[0]]; assert.deepEqual(right, [1, 0], 'default camera: screen-right is +x');
  assert.ok(pv.indexOf("$('banner').classList.add('on', 'top'); placeBanner();") < pv.indexOf('C.fitShot('), 'the banner is up before the shot is fitted');
  assert.doesNotMatch(SRC, /offsetParent/, 'position:fixed overlays have no offsetParent; they were silently dropped in round 4');
  assert.match(SRC, /\['stamp', 'people', 'hud', 'banner'\]/);
});

test('canon body table: ancestry and pronouns join the schema, null unless explicit canon text', () => {
  assert.deepEqual([...C.CANON_BODY_FIELDS], ['build', 'height', 'figure', 'ancestry', 'pronouns']);
  for (const e of Object.values(C.CANON_BODY_TYPES)) { for (const k of C.CANON_BODY_FIELDS) assert.ok(Object.hasOwn(e, k), k); assert.equal(e.ancestry, null); }
  assert.equal(C.CANON_BODY_TYPES['Lord Delmont'].pronouns, null); assert.equal(C.CANON_BODY_TYPES['Halvar Skold'].pronouns, null);
  assert.equal(C.CANON_BODY_TYPES['Ser Aldric McCray'].pronouns, 'he/him', '"his sons" (mccray.js:4)');
  assert.match(C.CANON_BODY_STATUS, /SCHEMA APPROVED BY ROWAN/);
});

test('sky: the physical sky follows the camera (round 5 capture: a black sky over the town square on Mobile)', () => {
  assert.match(SRC, /sky\.position\.copy\(camera\.position\);/);
  const S = readFileSync(new URL('../scripts/slice/slice-shots.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(S, /reload-after-arrival/, 'the slice opens only during a journey; the return is set out first');
});
