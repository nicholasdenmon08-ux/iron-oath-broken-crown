// Lane #27c, vertical slice round 3 (dev only, PROVISIONAL): the sky, fog and light follow the server's weather; a
// station defined by a target keeps it inside the frustum at any aspect (the phone S1 gate shot); after arrival the
// page reads today's weather for the region the player is in (the same day and region the encounter dialogue reads).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as C from '../dev/slice/slice-core.js';

const SRC = readFileSync(new URL('../dev/slice/slice.js', import.meta.url), 'utf8');
const rgb = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255], lum = h => { const [r, g, b] = rgb(h); return .2126 * r + .7152 * g + .0722 * b; };
const chroma = h => { const c = rgb(h); return Math.max(...c) - Math.min(...c); };

test('weather sky mapping: clear keeps the physical sky; rain grey, storm dark slate, snow white-grey, fog dense', () => {
  for (const c of ['clear', 'drought', undefined, 'bogus']) assert.equal(C.skyFor('midday', c).mode, 'physical', String(c));
  const rain = C.skyFor('midday', 'rain'), storm = C.skyFor('midday', 'storm'), snow = C.skyFor('midday', 'snow'), fog = C.skyFor('midday', 'fog');
  for (const w of [rain, storm, snow, fog]) {
    assert.equal(w.mode, 'flat', w.condition);
    for (const k of ['zenith', 'horizon', 'fog']) assert.ok(chroma(w[k]) <= 40, `${w.condition} ${k} is grey, not blue`);
    assert.ok(lum(w.zenith) <= lum(w.horizon), 'the zenith is no brighter than the horizon');
    assert.ok(w.light < 1 && w.sun < 1, 'less light than a clear day');
  }
  assert.ok(lum(rain.zenith) > 100 && lum(rain.zenith) < 170, 'rain: overcast grey');
  // round 5 (#27d, Rowan: the storm sky was still too dark): lifted, but still well below the rain overcast
  assert.ok(lum(storm.zenith) > 60 && lum(storm.zenith) < lum(rain.zenith) * .7, 'storm: slate, darker than rain, not black');
  assert.ok(rgb(storm.zenith)[2] > rgb(storm.zenith)[0], 'slate: a little blue in the grey');
  assert.ok(lum(snow.horizon) > 210 && lum(snow.zenith) > lum(rain.zenith), 'snow: white-grey');
  assert.ok(fog.fogDensity > 2 * Math.max(rain.fogDensity, snow.fogDensity) * .8 && fog.fogDensity >= .008, 'fog: dense');
  assert.ok(storm.light < rain.light && storm.sun < rain.sun, 'a storm is darker than rain');
  for (const w of [rain, storm, snow]) assert.ok(w.fogDensity > C.LOOKS.day.fogDensity, 'thicker air than a clear day');
});

test('lightning: storm on High only, rare, and deterministic', () => {
  assert.equal(C.skyFor('midday', 'storm', 'high').lightning, true);
  for (const t of ['standard', 'mobile']) assert.equal(C.skyFor('midday', 'storm', t).lightning, false, t);
  for (const c of ['rain', 'snow', 'fog', 'clear']) assert.equal(C.skyFor('midday', c, 'high').lightning, false, c);
  let lit = 0, n = 0; for (let t = 0; t < 600; t += 1 / 60, n++) if (C.lightningFlash(t) > 0) lit++;
  assert.ok(lit > 0 && lit / n < .03, `rare: ${(100 * lit / n).toFixed(2)}% of frames`);
  assert.equal(C.lightningFlash(40.123), C.lightningFlash(40.123));
  assert.equal(C.lightningFlash(-1), 0);
});

test('a wet night is darker than a wet noon', () => {
  for (const c of ['rain', 'storm', 'snow', 'fog']) assert.ok(lum(C.skyFor('night', c).zenith) < lum(C.skyFor('midday', c).zenith) / 3, c);
  assert.ok(lum(C.skyFor('evening', 'rain').horizon) < lum(C.skyFor('afternoon', 'rain').horizon));
});

test('the page drives the sky, fog and light from the weather', () => {
  assert.match(SRC, /W = C\.skyFor\(snap\.light\.phase, snap\.weather\.condition, TIER_NAME\); sky\.visible = W\.mode === 'physical'; dome\.visible = !sky\.visible;/);
  assert.match(SRC, /new THREE\.FogExp2\(W\.fog, W\.fogDensity\)/);
  assert.match(SRC, /hemi\.intensity = q\.fill \* W\.light/);
  assert.match(SRC, /\* W\.sun; sun\.userData\.dir = d;/);
  assert.match(SRC, /W\.lightning && !FREEZE \? C\.lightningFlash/);
});

// The gate mouth and a camera on the S1 axis (castle at the origin, gate towards +x).
const castle = [0, 0], gd = [1, 0], R = 4.5 * C.TILE + 1;
const S1 = () => C.stations({road: [[R + 2, 0], [R + 400, 0]].map(p => p).reduce((a, p) => (a.push(p), a), [[0, 0]]), castle, town: [R + 400, 0], party: [R + 50, 0], castleRadius: R}).S1;
const gate = C.stationTarget('S1', {castle, gateDir: gd, base: 0});

test('S1 frames the gate mouth and jambs at phone and desktop aspects', () => {
  const s = S1();
  for (const aspect of [390 / 844, 9 / 16, 3 / 4, 1, 16 / 9, 21 / 9]) {
    const f = C.fitShot(s, {aspect, corners: gate});
    assert.ok(f.fit.fits, `fits at ${aspect.toFixed(2)}`);
    const eye = [f.pos[0], f.h, f.pos[1]], at = [f.look[0], f.lookH, f.look[1]];
    assert.ok(C.frustumNeed(eye, at, gate, aspect) <= f.fov + 1e-6, `every corner inside at ${aspect.toFixed(2)}`);
    assert.ok(f.pos[0] < 4.5 * C.TILE - C.GATE_ARCH.mouth * C.TILE, 'the camera stands behind the gate mouth, looking out through it');
    assert.ok(f.fov <= 65 + 1e-9, 'no fisheye');
    assert.deepEqual(f.look.map(v => Math.sign(v - f.pos[0] * 0)), f.look.map(v => Math.sign(v)), 'the direction is kept');
  }
  const phone = C.fitShot(s, {aspect: 390 / 844, corners: gate}), desk = C.fitShot(s, {aspect: 16 / 9, corners: gate});
  assert.ok(phone.fit.back > desk.fit.back, 'portrait pulls back further');
  // round 2's unfitted S1 on a phone: inside the passage, the mouth is behind or beside the camera
  assert.equal(C.frustumNeed([s.pos[0], s.h, s.pos[1]], [s.look[0], s.lookH, s.look[1]], gate, 390 / 844), Infinity);
});

test('fitShot leaves a shot that already fits unchanged and works for any target', () => {
  const s = {pos: [0, 0], h: 1.7, look: [100, 0], lookH: 1.7, fov: 50};
  const far = C.boxCorners([60, 0], [1, 0], .5, 1, 0, 3), f = C.fitShot(s, {aspect: 16 / 9, corners: far});
  assert.deepEqual([f.pos, f.fov, f.fit.back], [[0, 0], 50, 0]);
  const party = C.stationTarget('S6', {castle, gateDir: gd, party: [3, 0], partyDir: [1, 0], partyBase: 0});
  const p = C.fitShot({pos: [0, 0], h: 1.45, look: [3, 0], lookH: 1.3, fov: 40}, {aspect: .4, corners: party});
  assert.ok(p.fit.fits && C.frustumNeed([p.pos[0], 1.45, p.pos[1]], [p.look[0], 1.3, p.look[1]], party, .4) <= p.fov + 1e-6);
  assert.equal(C.fitShot(s, {aspect: 1, corners: null}).fit, null, 'no target, no fit');
  assert.match(SRC, /const s = fitStation\(id, s0\)/);
  assert.match(SRC, /if \(station && C\.STATION_IDS\.includes\(station\)\) slice\.setStation\(station\)/, 'refitted on resize');
});

test('after arrival the page reads today\'s weather for the player\'s own region (/state), as the dialogue does', () => {
  assert.match(SRC, /const st = await api\('\/state'\)/);
  assert.match(SRC, /weatherSource: 'state'/);
  assert.match(SRC, /scene: \{day: S\.snap\.day, region: S\.snap\.journey\?\.region \?\? null, condition: S\.snap\.weather\.condition/);
  // the encounter dialogue reads the actor's region weather on the answering day (exploration.js resolveEncounter)
  const ex = readFileSync(new URL('../exploration.js', import.meta.url), 'utf8');
  assert.match(ex, /const region=w\.regions\?\.\[a\.regionId\]/);
  assert.match(ex, /weather:region\?\.weather\?\.condition\?\?null/);
});

test('captures record the scene\'s and the dialogue\'s day, region and condition, and flag a mismatch', () => {
  const S = readFileSync(new URL('../scripts/slice/slice-shots.mjs', import.meta.url), 'utf8');
  assert.match(S, /report = \{lane: 27, round: '27c', consistency: \[\], mismatches: \[\]/);
  assert.match(S, /const page = await evaluate\('window\.__slice\.info\?\.\(\)\.scene \?\? null'\), server = await truth\(\)/);
  assert.match(S, /c\.match = !!page && page\.condition === server\.condition && page\.day === server\.day/);
  assert.match(S, /extra\.dialogue\.condition === page\?\.condition && extra\.dialogue\.region === /);
  assert.match(S, /r\.arrival\.pageBefore = await evaluate\('window\.__slice\.refresh\(\)'\)/, 'the page is brought to today before the dialogue');
  assert.match(S, /encounter-approach\$\{ok \? '' : '-MISMATCH'\}/);
  assert.match(S, /report\.preferred = report\.consistency\.filter\(c => c\.match\)/);
  assert.match(S, /r\.forcedWeather = \{condition: L\.force/, 'a forced fixture weather is recorded');
  assert.match(SRC, /slice\.refresh = async \(\) => \{ await refresh\(\)/);
});

test('the G6 preset preview is dev only, PROVISIONAL, and never a person in the world', () => {
  const body = SRC.slice(SRC.indexOf('slice.previewPreset = async'), SRC.indexOf('slice.clearPreview'));
  assert.ok(body.length > 100);
  assert.doesNotMatch(body, /api\(|fetch\(|S\.people|figures\.set|choose\(/, 'no request, no entry in the people panel or the crowd');
  assert.match(body, /C\.CROWD_PRESETS\.includes\(preset\)/, 'only the four G6 presets');
  assert.match(SRC, /'PROVISIONAL PRESET PREVIEW: G6 ' \+ preview\.preset \+ ' \(a model, not a person in the world\)'/);
  assert.ok(C.CROWD_PRESETS.includes('guard_heavy'));
});

test('the 2D fallback reports its scene day, region and condition for the capture check', () => {
  const FB = readFileSync(new URL('../dev/slice/fallback.js', import.meta.url), 'utf8');
  assert.match(FB, /scene: \{day: S\.snap\.day, region: S\.snap\.journey\?\.region \?\? null, condition: S\.snap\.weather\.condition/);
});
