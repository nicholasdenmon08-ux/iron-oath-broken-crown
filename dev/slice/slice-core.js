// Immersive-travel vertical slice (lane #27), pure core: shared by the dev page (browser) and the Node tests.
// PROVISIONAL presentation logic only. It decides nothing about the world: it turns what GET /travel/scene and
// GET /exploration say into a stage scale, a party position on the real route, a gait, a camera, a light look and
// the list of people the player may see, and it maps "approach" and "ignore" to the game's existing endpoints.
// Built on lane #26's bench-core (stations, sun, light sets, road helpers) and lane #25's scene contract.
import * as B from '../benchmark/bench-core.js';

export const SLICE_VERSION = 1;
export const PROVISIONAL = 'PROVISIONAL \u2014 not accepted';
export const {tierOf, TIERS, lightSet, fractionalHour, sunAt, rng, polyLength, nearestOnPoly, pointAlong, corridorRoad, roadReliefFade, frameStats, stations, STATION_IDS, STATION_NAMES, CORRIDORS, DEFAULT_CORRIDOR, RELIEF} = B;

// ---------- spatial compression (owner approval 2026-12-21; travel-scene.js presentationPace) ----------
// While the party moves, one map unit is drawn as the server's stageMetresPerUnit, chosen so the true rate along
// the road appears as a natural walking (or riding) pace. At rest the stage is #26's 200 m per map unit.
export const STAGE_REST = B.STAGE;
export function stageScale(scene) {
  const s = scene?.presentation?.stageMetresPerUnit;
  return scene?.presentation?.moving && Number.isFinite(s) && s > 0 ? s : STAGE_REST;
}
export const toStage = (p, anchor, stage) => [(p[0] - anchor[0]) * stage, (p[1] - anchor[1]) * stage];
const toCanon = ([lng, lat]) => [lng / .12 + 150, 100 - lat / .12];

// ---------- the party on the real route ----------
// Where the server says the party is at server time t (ms): inside the motion window [t0, t1] the atlas segment is
// followed by arc length (the same interpolation the atlas draws); outside it, or with no motion (a stopped clock),
// exactly the journey's x, y. Never ahead of the server: t is clamped to t1 and the result is the server's own leg.
export function serverPoint(scene, t) {
  const j = scene?.journey; if (!j) return null;
  const m = j.motion, seg = m?.segment?.map(toCanon) ?? [];
  if (!m || seg.length < 2 || !(m.t1 > m.t0) || !Number.isFinite(t)) return {x: j.x, y: j.y, k: null};
  const k = Math.max(0, Math.min(1, (t - m.t0) / (m.t1 - m.t0))), L = polyLength(seg), at = pointAlong(seg, k * L);
  return {x: at.p[0], y: at.p[1], k, dir: at.dir};
}
// Server time now, from the snapshot's serverNow and the local clock elapsed since it arrived.
export const serverNow = (scene, receivedAt, nowLocal) => (scene?.serverNow ?? 0) + Math.max(0, nowLocal - receivedAt);

// On-screen ground speed (m/s) and the gait. The pace is the server's (walkSpeed x animationRate); the client only
// eases the drawn party towards the server point, and runs (or canters) to catch up after a snap. It never leads.
export const CATCH_UP = Object.freeze({runAfter: 3, snapAfter: 60, runSpeed: 3.6, canterSpeed: 6});
export function gaitFor(scene, gap = 0, mounted = scene?.journey?.mode === 'mounted') {
  const p = scene?.presentation;
  const pace = p?.moving ? p.walkSpeed * (p.animationRate || 1) : 0;
  if (gap > CATCH_UP.snapAfter) return {gait: 'snap', speed: 0, mounted, pace};
  if (gap > CATCH_UP.runAfter) return {gait: mounted ? 'canter' : 'run', speed: Math.max(pace, mounted ? CATCH_UP.canterSpeed : CATCH_UP.runSpeed), mounted, pace};
  if (!p?.moving || pace <= 0) return {gait: 'idle', speed: 0, mounted, pace: 0};
  return {gait: mounted ? 'ride' : 'walk', speed: pace, mounted, pace};
}
// Step the drawn position along the road towards the target arc length (both in stage metres). Returns the new arc.
export function follow(drawnAt, targetAt, speed, dt) {
  const gap = targetAt - drawnAt;
  if (Math.abs(gap) > CATCH_UP.snapAfter) return targetAt;
  const step = Math.max(speed, .5) * dt;
  return Math.abs(gap) <= step ? targetAt : drawnAt + Math.sign(gap) * step;
}
// Animation playback rate so feet do not slide: ground speed over the clip's natural speed.
export const clipRate = (speed, natural) => (natural > 0 ? Math.max(.2, Math.min(3, speed / natural)) : 1);

// A rider on the Quaternius horse (2.3 m at the head): seat height of the knight's root, thigh and shin bends (radians).
export const RIDER_POSE = Object.freeze({seat: .62, thigh: -1.35, shin: 1.25});

// ---------- cameras ----------
export const CAMERA_MODES = Object.freeze(['third', 'first']);
export const nextCameraMode = m => CAMERA_MODES[(CAMERA_MODES.indexOf(m) + 1) % CAMERA_MODES.length];
// Third person: a chase camera behind and above the party; first person: the eyes of the walker or the rider.
export function cameraFor(mode, p, dir, {mounted = false, eye = 1.62, rider = 2.45} = {}) {
  const [dx, dz] = dir, h = mounted ? rider : eye;
  if (mode === 'first') return {pos: [p[0] + dx * .25, p[1] + dz * .25], h, look: [p[0] + dx * 30, p[1] + dz * 30], lookH: h - .6, fov: 68};
  const back = mounted ? 7.5 : 5.5;
  return {pos: [p[0] - dx * back, p[1] - dz * back], h: h + (mounted ? 1.4 : 1.1), look: [p[0] + dx * 6, p[1] + dz * 6], lookH: h - .2, fov: 58};
}

// #26's stations are framed for a walker; for a rider the figure stations (S3 chase, S4 profile, S6 hero) are raised by
// the seat height and S6 steps back so horse and rider both fit.
// On foot, S6 also steps back a little: #26 framed a mannequin, and the knight's helmet filled the frame (round 3).
export function riderStation(s, id, mounted, party) {
  if (!s || !['S3', 'S4', 'S6'].includes(id) || (!mounted && id !== 'S6')) return s;
  const out = mounted ? {...s, h: s.h + 1.1, lookH: s.lookH + 1} : {...s};
  if (id === 'S6') { const dx = s.pos[0] - party[0], dz = s.pos[1] - party[1], k = (mounted ? 5 : 3.4) / (Math.hypot(dx, dz) || 1); out.pos = [party[0] + dx * k, party[1] + dz * k]; out.fov = mounted ? 45 : 40; }
  return out;
}

// ---------- light (round 4 of #26's looks: Nicholas judged rounds 1-2 too dark in places; coordinator notes on round 3) ----------
// S1, the gate passage: round 3 over-lit it and lost the enclosure. The warm passage bounce is HALVED from round 3, so
// the walls stay readable while the passage reads darker than the daylight outside; a small eye-adaptation lift
// (PASSAGE_LIFT) applies only while the camera is under the arch. S6, the hero: round 3 was flat and front-lit, so the
// camera-side key is kept moderate and the rim (behind the figure, away from the camera) is much stronger.
export const LOOKS = Object.freeze({
  day: {...B.LOOKS.day, fill: 1.35, exposure: .78, partyKey: 2.6, partyRim: 6, passage: B.LOOKS.day.passage / 2},
  evening: {...B.LOOKS.evening, fill: 1.45, exposure: 1.0, partyKey: 4.5, partyRim: 10, passage: B.LOOKS.evening.passage / 2},
  overcast: {...B.LOOKS.overcast, fill: 1.7, exposure: .84, partyKey: 2.2, partyRim: 2.5, passage: B.LOOKS.overcast.passage / 2},
  night: {...B.LOOKS.night, fill: 2.6, exposure: 1.5, partyKey: 3.2, partyRim: 5, passage: B.LOOKS.night.passage / 2, sky: 0x5a6e9c, ground: 0x23262e},
});
// Round 3 captures: the passage still read as bright as the road outside, because the camera-side key followed the
// camera under the arch and the exposure lift brightened it further. Under the arch there is no eye adaptation and the
// party lights and sky fill are dimmed, so the walls stay readable but the passage is darker than daylight outside.
export const PASSAGE_LIFT = 1; // no exposure lift under the arch
export const PASSAGE_DIM = Object.freeze({partyKey: .3, partyRim: .5, fill: .55});
export function exposureFor(set, inPassage) { const L = LOOKS[set] ?? LOOKS.day; return L.exposure * (inPassage ? PASSAGE_LIFT : 1); }
export function passageLights(L, inPassage) { const k = inPassage ? PASSAGE_DIM : {partyKey: 1, partyRim: 1, fill: 1}; return {partyKey: L.partyKey * k.partyKey, partyRim: L.partyRim * k.partyRim, fill: L.fill * k.fill}; }

// ---------- people: only what the server lets this player see ----------
// Movers keep their atlas motion window, so they are interpolated exactly as the party is (moverPoint).
// From the scene: `nearby` (a proximity subset of the atlas payload, already privacy- and fog-filtered server side:
// minors, concealed heirs, Rowan, other players' journeys and stale caravan intelligence never arrive). From
// /exploration: the caller's own pending road encounter. Nothing else becomes a figure; nothing is invented.
export function visiblePeople(scene, exploration) {
  const out = [];
  for (const i of scene?.nearby?.items ?? []) if (Number.isFinite(i.x) && Number.isFinite(i.y)) out.push({key: i.id, kind: i.kind, source: 'nearby', label: moverLabel(i), x: i.x, y: i.y, heading: i.heading ?? null, motion: i.motion ?? null, figure: i.figure ?? null});
  for (const p of scene?.nearby?.people ?? []) if (Number.isFinite(p.x) && Number.isFinite(p.y)) out.push({key: p.id, kind: 'person', source: 'nearby', label: p.name + (p.role ? ', ' + p.role : ''), x: p.x, y: p.y, approximate: !!p.approximate, role: p.role ?? null, figure: p.figure ?? null});
  const enc = exploration?.encounter;
  if (enc?.name) out.push({key: 'encounter', kind: 'encounter', source: 'encounter', label: enc.name + ' (' + enc.kind + ')', encounterKind: enc.kind, x: null, y: null, figure: enc.figure ?? null});
  return out;
}
// Where the server says a mover is at server time t: the same interpolation as the party (never ahead of its leg).
export const moverPoint = (p, t) => serverPoint({journey: {x: p.x, y: p.y, motion: p.motion ?? undefined}}, t);
function moverLabel(i) {
  const who = i.traveller ?? i.merchant ?? i.commander ?? i.shipper ?? null;
  const what = {traveller: 'Traveller', caravan: 'Caravan', army: 'Army', column: 'Column', fleet: 'Fleet', ship: 'Ship'}[i.kind] ?? 'Party';
  return who ? what + ': ' + who : what;
}

// What "approach" and "ignore" do, through the game's existing systems only (no new encounter, no new dialogue):
// - the pending road encounter: POST /road-encounter {choice: 'listen'} or {choice: 'continue'} (exploration.js);
// - anyone else seen on the road: the game does not let a traveller stop to talk (tavernConversation refuses while
//   travelling), so approach only greets in passing and shows that rule; ignore simply passes by. No request.
export const ON_ROAD_RULE = 'You cannot stop to talk while travelling: find them where they stay once you arrive.';
export function actionFor(person, choice) {
  if (!['approach', 'ignore'].includes(choice)) throw Error('approach or ignore');
  if (person?.kind === 'encounter') return {route: '/road-encounter', body: {choice: choice === 'approach' ? 'listen' : 'continue'}};
  // round 5: someone the settlement view lists as present in town: the game's own local conversation (tavernConversation:
  // its access rules, minors, consent and once-a-day limits are the server's); ignoring sends nothing
  if (person?.kind === 'resident') return choice === 'approach' ? {route: '/tavern-conversation', body: {other: person.id}} : {route: null, note: 'You leave them to their day.'};
  return {route: null, note: choice === 'approach' ? ON_ROAD_RULE : 'You pass them by.'};
}

// ---------- the view tier and the layered fallback (#25 three-loader decision 2) ----------
// '3d': three.js; '2d': the layered 2D fallback in this page (software GL, no WebGL2, three failed, or ?view=2d);
// The journey itself never depends on the view (Right of Absence: the world runs without it).
export function viewFor(loaded, query = '') {
  if (/(^|&|\?)view=2d(&|$)/.test(query)) return {view: '2d', reason: 'requested'};
  return loaded?.tier === 'three' ? {view: '3d', reason: null} : {view: '2d', reason: loaded?.reason ?? 'unavailable'};
}

// ---------- the Castle Delmont assembly from Kenney Castle Kit pieces (acquired geometry, placed only) ----------
// Kit tile = 1 unit; drawn at TILE metres. Local frame: +x out of the gate along the road, the gate on the +x wall.
export const TILE = 7;
export function castleLayout(n = 9) {
  const h = n / 2, out = [], put = (piece, x, z, ry = 0, y = 0, s = 1) => out.push({piece, x: x * TILE, z: z * TILE, y: y * TILE, ry, s});
  for (let i = 0; i < n; i++) {
    const t = -h + .5 + i, mid = i === Math.floor(n / 2);
    put('wall', -h, t, Math.PI / 2); put('wall', t, -h, 0); put('wall', t, h, 0);
    if (!mid) put('wall', h, t, Math.PI / 2);
  }
  for (const [x, z] of [[h, h], [h, -h], [-h, h], [-h, -h]]) { put('tower-base', x, z); put('tower-top', x, z, 0, 1.31); put('flag', x, z, 0, 1.44); }
  // gatehouse: the arch over the road, two storeys above, a crenellated top and a banner on the field side
  put('tower-square-arch', h, 0, Math.PI / 2); put('tower-square-mid-windows', h, 0, Math.PI / 2, 1.01); put('tower-square-top', h, 0, Math.PI / 2, 2.02);
  put('flag-banner-long', h + .5, -.25, 0, .95); put('flag-banner-long', h + .5, .25, 0, .95);
  // the keep: a tall square tower inside the walls, opposite the gate
  put('tower-square-base', -h + 2, 0); for (let k = 1; k <= 3; k++) put('tower-square-mid', -h + 2, 0, 0, k * 1.01); put('tower-square-top-roof', -h + 2, 0, 0, 4.04);
  return out;
}
// The town outskirts from the Quaternius village pack: buildings set back from the last stretch of road.
export const TOWN_PIECES = Object.freeze(['house-1', 'house-2', 'house-3', 'house-4', 'inn', 'blacksmith', 'stable', 'mill', 'sawmill', 'bell-tower']);
export const TOWN_PROPS = Object.freeze(['barrel', 'cart', 'crate', 'well', 'hay', 'marketstand-1', 'marketstand-2', 'bench-1', 'bags', 'fence']);

// ---------- round 2 (lane #27b): view tiers incl. Mobile, rain, crowd bodies, ground materials ----------
// Mobile is built for the slice only (bench-core keeps #26's benchmark tiers unchanged): no shadow map, no MSAA, no
// grade, a coarse terrain and thin decor, no rain. A phone must never fall through to High.
export const SLICE_TIERS = Object.freeze({
  high: {...B.TIERS.high, settings: {...B.TIERS.high.settings, rain: 1, crowd: 12, groundPbr: true, townRoad: 14, townProps: 16}},
  standard: {...B.TIERS.standard, settings: {...B.TIERS.standard.settings, rain: .35, crowd: 8, groundPbr: true, townRoad: 14, townProps: 16}},
  mobile: {...B.TIERS.mobile, built: true,
    settings: {dpr: 1, msaa: 0, grade: false, shadow: 0, shadowSoft: false, shadowBox: 60, texture: 256, terrainSegments: 96, trees: .2, hedge: .3, far: 1000, rain: 0, crowd: 4, groundPbr: false, townRoad: 6, townProps: 0}},
});
export function sliceTierOf(name) { const t = Object.hasOwn(SLICE_TIERS, name ?? '') ? SLICE_TIERS[name] : null; return t?.built ? {name, ...t} : null; }
// The tier for this device: ?tier= wins when it names a built tier; otherwise device-class hints. A touch-first device,
// a phone user agent, or Client Hints saying mobile is Mobile; a small-memory or few-core desktop is Standard.
export function chooseTier({query = '', coarse = false, ua = '', mobileHint = null, memory = null, cores = null} = {}) {
  const asked = new URLSearchParams(String(query).replace(/^\?/, '')).get('tier');
  if (asked && sliceTierOf(asked)) return {name: asked, reason: 'requested'};
  if (mobileHint === true || /Android|iPhone|iPod|Mobile|Windows Phone/i.test(ua) || coarse) return {name: 'mobile', reason: mobileHint === true ? 'client-hint' : coarse ? 'coarse-pointer' : 'user-agent'};
  if ((Number.isFinite(memory) && memory <= 4) || (Number.isFinite(cores) && cores <= 4)) return {name: 'standard', reason: 'small-device'};
  return {name: 'high', reason: 'desktop'};
}

// Precipitation from the server's weather condition (travel scene weather.condition), scaled by the tier. One draw:
// streaks are animated on the GPU inside a box that follows the camera. Off on Mobile; null when it is not falling.
export const PRECIP = Object.freeze({
  rain: {drops: 6000, speed: 15, length: .7, wind: [.9, .3], opacity: .42, colour: 0xa9b4c0},
  storm: {drops: 12000, speed: 21, length: 1, wind: [3.2, 1.1], opacity: .5, colour: 0x9aa6b4},
  snow: {drops: 5000, speed: 1.4, length: .06, wind: [.5, .2], opacity: .75, colour: 0xf2f4f7},
});
export function precipitationFor(condition, tier) {
  const p = PRECIP[condition], k = tier?.settings?.rain ?? 0;
  if (!p || !(k > 0)) return null;
  return {kind: condition, ...p, drops: Math.round(p.drops * k), box: [70, 36, 70]};
}

// Crowd bodies (lane #28's System G6 presets, CC0). Chosen from what the server says a person IS, never from realm or
// ancestry: the office or role they hold, or the kind of party they lead. Body shape follows the server's `figure`
// hint (the same reading as the person's portrait and name); without it, a stable hash of the entry key.
export const CROWD_PRESETS = Object.freeze(['guard_heavy', 'soldier_medium', 'villager_a', 'villager_b']);
const keyHash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
export function crowdPreset(person) {
  const h = keyHash(person?.key ?? person?.id ?? ''), role = String(person?.role ?? ''), kind = person?.kind;
  // no stored or seeded hint: neutral (Rowan 7906410130). The body is then picked by a stable hash of the entry key
  // purely for crowd variety; it is not a claim about the person and is never read from a title, a name or looks.
  // round 4: a sourced canon entry (CANON_BODY_TYPES, PENDING ROWAN APPROVAL) comes first; without one, the current rule
  const canon = typeof canonBodyFor === 'function' ? canonBodyFor(person?.label) : null, cf = canon?.figure ?? null;
  const gender = cf === 'feminine' ? 'female' : cf === 'masculine' ? 'male' : person?.figure === 'feminine' ? 'female' : person?.figure === 'masculine' ? 'male' : (h & 1 ? 'female' : 'male');
  let preset;
  if (/\b(Commander|Captain|Marshal|Garrison)\b/i.test(role)) preset = 'guard_heavy';
  else if (kind === 'army' || kind === 'column') preset = 'soldier_medium';
  else if (/\b(Ruler|Lord|Lady|Governor)\b/i.test(role)) preset = 'soldier_medium';
  else preset = (h >>> 1) & 1 ? 'villager_b' : 'villager_a';
  const known = !!(cf || person?.figure === 'feminine' || person?.figure === 'masculine');
  return {gender, preset, id: `slice:g6-crowd:g6_${gender}_${preset}`, figureSource: known ? (cf ? 'canon' : 'seeded') : 'neutral', ...(canon ? {canon} : {})};
}

// Ground materials (Poly Haven CC0, 1K): cobbles at the gate approach, packed dirt on the open road; tiling in metres.
export const GROUND_MATERIALS = Object.freeze({
  cobble: {set: 'slice:polyhaven:cobblestone_floor_08', tile: 2.2, approach: 70},
  dirt: {set: 'slice:polyhaven:dirt_floor', tile: 3},
});
// Which surface a stretch of road gets, by its distance (stage metres) from the castle gate.
export const roadSurface = distFromGate => (distFromGate <= GROUND_MATERIALS.cobble.approach ? 'cobble' : 'dirt');
// A neutral stone grade for the flat-coloured castle kit: pulls each colour towards a cool grey of the same lightness,
// so walls read as stone rather than brown (the kit's palette is kept: no new geometry, no new texture).
export const STONE_GRADE = .7;
export function stoneGrade([r, g, b], amount = STONE_GRADE) {
  const l = .2126 * r + .7152 * g + .0722 * b, grey = [l * .97, l * .99, l * 1.04];
  return [r, g, b].map((v, i) => v * (1 - amount) + grey[i] * amount);
}

// Distance to a polyline, fast (round 2: the High terrain build called nearestOnPoly over the whole road for every
// vertex, twice, which put the first frame ~14 s after three.js loaded). Segments are bucketed on a grid of `reach`
// metres; a query looks at its 3x3 neighbourhood. Exact below `reach`; anything farther returns `reach`.
export function roadDistance(pts, reach = 48) {
  const grid = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    for (let i = Math.floor(Math.min(a[0], b[0]) / reach); i <= Math.floor(Math.max(a[0], b[0]) / reach); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) / reach); j <= Math.floor(Math.max(a[1], b[1]) / reach); j++) { const c = key(i, j); (grid.get(c) ?? grid.set(c, []).get(c)).push(k); }
  }
  return (x, z) => {
    const i0 = Math.floor(x / reach), j0 = Math.floor(z / reach); let best = reach;
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const k of grid.get(key(i, j)) ?? []) {
      const a = pts[k - 1], b = pts[k], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-18;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < best) best = d;
    }
    return best;
  };
}

// ---------- round 3 (lane #27c): the sky, fog and light follow the server's weather ----------
// Round 2 drew rain and storm streaks under a clear blue Sky shader. Under any falling or obscuring weather the
// physical sky is replaced by a flat two-tone dome (zenith -> horizon, the horizon equal to the fog colour so the land
// melts into it), the fog thickens, and the sun and fill are scaled down. Clear and drought keep the physical sky.
// `light` scales the sky fill and the party lights, `sun` the directional sun; colours are display hex.
export const WEATHER_SKY = Object.freeze({
  rain: {zenith: 0x7b838a, horizon: 0x9da3a8, fog: 0x9aa0a5, fogDensity: .0036, light: .62, sun: .35, exposure: .95},   // overcast grey
  // round 4 (#27d, Rowan): the phone storm was nearly black; ambient lifted (.4 -> .52) and exposure (.9 -> 1), still darker than rain
  // round 5 (#27d, Rowan: "the sky is still too dark"): the dome lifted (zenith 0x29313a -> 0x46505b, horizon 0x48525c ->
  // 0x6e7882, fog 0x434c56 -> 0x636c76), still clearly darker and bluer than rain
  storm: {zenith: 0x46505b, horizon: 0x6e7882, fog: 0x636c76, fogDensity: .0048, light: .52, sun: .12, exposure: 1, lightning: true}, // slate
  snow: {zenith: 0xc4c9ce, horizon: 0xe4e7ea, fog: 0xdde1e5, fogDensity: .0034, light: .95, sun: .4, exposure: 1},      // white-grey
  fog: {zenith: 0xaab0b4, horizon: 0xc2c6c8, fog: 0xbdc1c3, fogDensity: .0085, light: .78, sun: .2, exposure: 1},        // dense fog
});
// The game phase darkens the weather colours (a wet night is near black, a wet evening dimmer than noon).
export const WEATHER_PHASE = Object.freeze({day: 1, morning: 1, midday: 1, afternoon: 1, dawn: .62, evening: .55, night: .16});
const scaleHex = (hex, k) => [16, 8, 0].reduce((o, s) => o | (Math.max(0, Math.min(255, Math.round(((hex >> s) & 255) * k))) << s), 0);
export const MOBILE_WET_LIFT = Object.freeze({light: 1.45, exposure: 1.15});
export function skyFor(phase, condition, tierName = 'high') {
  const w = Object.hasOwn(WEATHER_SKY, condition ?? '') ? WEATHER_SKY[condition] : null;
  if (!w) return {mode: 'physical', condition: condition ?? 'clear', light: 1, sun: 1, lightning: false};
  const k = WEATHER_PHASE[phase] ?? 1;
  // Mobile (round 4, Rowan): no grade, no shadows and a small screen, so wet weather gets a readability lift: more sky fill
  // and party light, a touch more exposure. The sky colours and fog (the atmosphere) are unchanged.
  const m = tierName === 'mobile' ? MOBILE_WET_LIFT : {light: 1, exposure: 1};
  return {mode: 'flat', condition, zenith: scaleHex(w.zenith, k), horizon: scaleHex(w.horizon, k), fog: scaleHex(w.fog, k), fogDensity: w.fogDensity,
    light: Math.min(1, w.light * m.light), sun: w.sun, exposure: w.exposure * m.exposure, lightning: !!w.lightning && tierName === 'high'};
}
// A rare lightning flash (storm, High tier only): a deterministic schedule of short double flashes, one every
// 14-32 s, so a capture is reproducible. Returns the flash strength 0..1 at time t (seconds).
export function lightningFlash(t, seed = 1) {
  if (!(t >= 0)) return 0;
  let start = 6, i = 0; const r = rng('lightning:' + seed);
  while (start + 1 < t && i++ < 10000) start += 14 + r() * 18;
  const d = t - start; if (d < 0 || d > .45) return 0;
  return d < .08 ? 1 : d < .16 ? .15 : d < .24 ? .75 : Math.max(0, .75 * (1 - (d - .24) / .21));
}

// ---------- round 3: shots defined by a target keep it inside the frustum at any aspect ----------
// A station names what it frames (corners in stage metres, y absolute). fitShot keeps the station's direction, then
// widens the vertical FOV up to maxFov (65: wider reads as a fisheye), and if that is not enough pulls the camera straight back until every corner
// is inside the frustum (with a margin). A landscape shot that already fits is returned unchanged.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Round 4 (#27d): `insets` {top, bottom, left, right} are the fractions of the viewport covered by overlays (the stamp
// at the top, the people panel at the bottom on a phone). A corner must then land inside the free rectangle, so the
// FOV needed on each side is scaled by the free fraction on that side (no insets: exactly round 3's result).
export function frustumNeed(eye, at, corners, aspect, insets = null) {
  const f = norm(sub(at, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), I = insetsOf(insets); let need = 0;
  for (const c of corners) { const v = sub(c, eye), z = dot(v, f); if (z <= .2) return Infinity; const y = dot(v, u) / z, x = dot(v, r) / z / aspect;
    need = Math.max(need, y / (y >= 0 ? 1 - 2 * I.top : 1 - 2 * I.bottom), -y / (y >= 0 ? 1 - 2 * I.top : 1 - 2 * I.bottom), x / (x >= 0 ? 1 - 2 * I.right : 1 - 2 * I.left), -x / (x >= 0 ? 1 - 2 * I.right : 1 - 2 * I.left)); }
  return 2 * Math.atan(need) * 180 / Math.PI; // the vertical FOV (degrees) that just contains every corner
}
// Overlay insets, each clamped to [0, .3] so a tall panel can never make a shot impossible.
export function insetsOf(i) { const k = v => Math.max(0, Math.min(.3, Number.isFinite(v) ? v : 0)); return {top: k(i?.top), bottom: k(i?.bottom), left: k(i?.left), right: k(i?.right)}; }
// From overlay rectangles (CSS px) to insets: a box wider than half the viewport covers a band at the top or the
// bottom (by which half its centre is in). Round 5 (#27d, Rowan: "the desktop stamp inset must count"): a narrower box
// that sits against an edge (within 12% of it) also counts, as the cheapest band that clears it: the top or bottom band
// of its height, or the left or right band of its width, whichever is the smaller share of the frame. A box floating
// away from every edge is ignored.
export function overlayInsets(rects, w, h) {
  const out = {top: 0, bottom: 0, left: 0, right: 0}, put = (k, v) => { out[k] = Math.max(out[k], v); };
  for (const b of rects ?? []) { if (!b || !(b.width > 0) || !(b.height > 0)) continue;
    if (b.width >= w * .5) { if ((b.top + b.bottom) / 2 < h / 2) put('top', b.bottom / h); else put('bottom', (h - b.top) / h); continue; }
    const c = [];
    if (b.top < h * .12) c.push(['top', b.bottom / h]);
    if (b.bottom > h * .88) c.push(['bottom', (h - b.top) / h]);
    if (b.left < w * .12) c.push(['left', b.right / w]);
    if (b.right > w * .88) c.push(['right', (w - b.left) / w]);
    if (c.length) put(...c.sort((x, y) => x[1] - y[1])[0]); }
  return insetsOf(out);
}
export function fitShot(s, {aspect, corners, ground = () => 0, maxFov = 65, margin = 1.06, maxBack = 120, step = .5, insets = null}) {
  if (!corners?.length || !(aspect > 0)) return {...s, fit: null};
  const eyeOf = (p, h) => [p[0], ground(p[0], p[1]) + h, p[1]], dx = s.look[0] - s.pos[0], dz = s.look[1] - s.pos[1], l = Math.hypot(dx, dz) || 1, back = [-dx / l, -dz / l];
  const need = b => { const p = [s.pos[0] + back[0] * b, s.pos[1] + back[1] * b], q = [s.look[0] + back[0] * b, s.look[1] + back[1] * b]; const eye = eyeOf(p, s.h), at = [q[0], ground(s.look[0], s.look[1]) + s.lookH, q[1]];
    const v = frustumNeed(eye, at, corners, aspect, insets); return {p, q, fov: v < 180 ? 2 * Math.atan(Math.tan(v * Math.PI / 360) * margin) * 180 / Math.PI : Infinity}; };
  let b = 0, n = need(0);
  while (n.fov > maxFov && b < maxBack) { b += step; n = need(b); }
  const fov = Math.max(s.fov, Math.min(maxFov, n.fov)), I = insetsOf(insets);
  return {...s, pos: n.p, look: n.q, fov, fit: {back: b, fov, need: Math.round(n.fov * 10) / 10, fits: n.fov <= maxFov, aspect: Math.round(aspect * 1000) / 1000, ...(insets ? {insets: Object.fromEntries(Object.entries(I).map(([k, v]) => [k, Math.round(v * 1000) / 1000]))} : {})}};
}
// The corners of an upright box: centre [x, z], `along` unit [x, z], half sizes along and across, y from y0 to y1.
export function boxCorners(centre, along, halfAlong, halfAcross, y0, y1) {
  const a = along, c = [-along[1], along[0]], out = [];
  for (const sa of [-1, 1]) for (const sc of [-1, 1]) for (const y of [y0, y1]) out.push([centre[0] + a[0] * halfAlong * sa + c[0] * halfAcross * sc, y, centre[1] + a[1] * halfAlong * sa + c[1] * halfAcross * sc]);
  return out;
}
// What each station frames. The gate: the inner mouth of the Kenney tower-square-arch (0.93 x 1.01 tiles; opening
// +-0.255 tile, apex 0.80 tile), jambs included and the arch to just above its apex, so S1 looks out THROUGH the gate.
// S5: the castle front (gatehouse and the wall either side). S4 and S6: the party (rider and horse when mounted).
export const GATE_ARCH = Object.freeze({mouth: .465, halfWidth: .465, top: .9});
export function stationTarget(id, {castle, gateDir, party, partyDir = gateDir, mounted = false, base = 0, partyBase = base}) {
  if (id === 'S1') { const x = 4.5 * TILE - GATE_ARCH.mouth * TILE; return boxCorners([castle[0] + gateDir[0] * x, castle[1] + gateDir[1] * x], gateDir, .01, GATE_ARCH.halfWidth * TILE, base, base + GATE_ARCH.top * TILE); }
  if (id === 'S5') return boxCorners([castle[0] + gateDir[0] * 4.5 * TILE, castle[1] + gateDir[1] * 4.5 * TILE], gateDir, .5, 2 * TILE, base, base + 3 * TILE);
  if ((id === 'S4' || id === 'S6') && party) return boxCorners(party, partyDir, mounted ? 1.3 : .35, mounted ? .55 : .45, partyBase, partyBase + (mounted ? 3.0 : 1.9));
  return null;
}

// ---------- round 4 (lane #27d): Poly Haven stone on the castle kit ----------
// Owner: the Kenney castle still read as pinkish plaster. A CC0 Poly Haven stone set (castle_wall_slates, Rob Tuytel,
// 2.5 m) is carried by the verified model route (a 1 m quad, as round 2's ground carriers) and mapped TRIPLANAR in the
// shader (world position / tile, blended by the world normal), so the kit's UVs (a palette) are not needed. Only the
// kit's warm plaster swatches become stone (r clearly above b, not a saturated paint colour): blue roofs, dark window
// voids and flags keep their palette. The palette lightness still shades the stone (trims read darker).
export const CASTLE_STONE = Object.freeze({set: 'slice:polyhaven:castle_wall_slates', mobileSet: 'slice:polyhaven:castle_wall_slates_512', tile: 2.5, normal: .85,
  ref: .5, shade: [.6, 1.2], tint: [1.0, 1.0, 1.02], sat: .6}); // sat: the slates are brown; pulled 40% to grey for a cooler castle stone // ref: the linear luminance of the main wall swatch (e8b08a)
// How much of a palette colour (sRGB 0..1) becomes stone; the same formula runs in the page's shader.
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function stoneWeight([r, g, b]) {
  const mx = Math.max(r, g, b), sat = mx > 0 ? (mx - Math.min(r, g, b)) / mx : 0;
  return sstep(.05, .15, r - b) * (1 - sstep(.6, .75, sat)) * sstep(.25, .4, mx);
}

// ---------- round 4 (#27d): a seamless arrival ----------
// A dialogue card stays while its speaker is still visible, and for DIALOGUE_HOLD ms after they are gone (so the answer
// to an approach can be read); after that, or once the journey has ended and the speaker was someone met on the road,
// it is cleared. `at` is when the card was shown.
export const DIALOGUE_HOLD = 30000;
export function dialogueStale(d, people, now) {
  if (!d) return false;
  if (people?.some(p => p.key === d.key)) return false;
  return !(now - (d.at ?? 0) < DIALOGUE_HOLD);
}
// The panel heading: who is on the road, or where the journey ended.
export function panelHeading({people = [], ended = false, destination = null} = {}) {
  if (ended) { const at = `Arrived at ${destination ?? 'your destination'}`, res = people.filter(p => p.kind === 'resident').length; // round 5: residents in the square
    return people.length > res ? at + ' \u2014 someone is waiting' : res ? `${at} \u2014 ${res} in the square` : at; }
  return people.length ? 'On the road' : 'Nobody in sight';
}
// Where the road meets Juniperwatercross (stage metres around the town point). Round 5 (#27d, Rowan: "compact the square
// around the actual anchors, no vast empty disc; no hard seam"): the square is sized from its anchors (the well and the
// two market stands, `along` the road's last direction and `across` it, metres) plus a walking margin, its edge fades
// over `fade`, trodden earth reaches `earth`, and the road ribbon stays dirt to the end while a cobble overlay on it
// fades in from `cobbleReach` to the square (townCobble): one contiguous ground, no material switch at a quad edge.
const SQUARE_ANCHORS = Object.freeze([Object.freeze({piece: 'well', along: 5, across: 0}), Object.freeze({piece: 'marketstand-1', along: .5, across: 6}), Object.freeze({piece: 'marketstand-2', along: .5, across: -6})]);
export const squareRadius = (anchors, margin = 4.5) => Math.max(...anchors.map(a => Math.hypot(a.along, a.across))) + margin;
export const TOWN_SQUARE = Object.freeze({radius: squareRadius(SQUARE_ANCHORS), fade: 3.5, earth: 24, cobbleReach: 26, anchors: SQUARE_ANCHORS});
export const townSquareFade = d => 1 - sstep(TOWN_SQUARE.radius - TOWN_SQUARE.fade, TOWN_SQUARE.radius, d);
export const townEarth = d => 1 - sstep(TOWN_SQUARE.radius - 3, TOWN_SQUARE.earth, d);
export const townCobble = d => 1 - sstep(TOWN_SQUARE.radius - 3, TOWN_SQUARE.cobbleReach, d);
// The road ribbon's own material: cobbles at the castle gate, dirt elsewhere (the town end is the overlay above).
export const surfaceAt = distFromGate => roadSurface(distFromGate);
// Where residents stand in the square (along, across): beside the well and the stands, never on the road's centre line.
export const SQUARE_SLOTS = Object.freeze([[3.2, 2.4], [3.4, -2.3], [.6, 3.6], [.8, -3.7], [6.9, 2.2], [7, -2.4], [-2.2, 2.6], [-2.4, -2.8]]);
// The people the square may show: ONLY who the game's own settlement view (GET /settlement) lists as present now,
// non-player characters, adults (age 18 or more: minors are never drawn), at most `max`, in a stable order. Nobody is
// invented and nobody is placed from a guess: if the game lists no one, the square is empty.
export function squarePeople(view, max = 6) {
  const list = (view?.people ?? []).filter(p => p && p.present === true && p.kind === 'npc' && Number.isFinite(p.age) && p.age >= 18 && p.id && p.name);
  return list.sort((a, b) => String(a.id).localeCompare(String(b.id))).slice(0, Math.min(max, SQUARE_SLOTS.length))
    .map((p, i) => ({key: 'resident:' + p.id, id: p.id, kind: 'resident', source: 'settlement', label: p.name + (p.resident ? ', resident' : ', visiting'), slot: i, x: null, y: null}));
}
// Arrival moments (presentation): where the party ends up and what the title card says. A journey to the castle ends at
// the GATE (round 3 snapped the party to the middle of the keep's courtyard); a journey to the town, in its square.
export function arrivalMoment({toTown, castleName = 'Castle Delmont', townName = 'Juniperwatercross'} = {}) {
  return toTown ? {at: 'town', title: townName, sub: 'You arrive in the town square'} : {at: 'gate', title: castleName, sub: 'You arrive at the gate'};
}
export const GATE_MOMENT = Object.freeze({near: 45, hold: 7000});

// ---------- round 4 (#27d): canon body types for named characters ----------
// PENDING ROWAN APPROVAL (round 4; schema approved in round 5, below). DEV SLICE ONLY, presentation only. Each field may be filled ONLY from existing canon text in
// this repository, quoted with its file and line; a field with no source is null and that character stays on the
// current rule (crowdPreset). Searched 2026-12-21 (docs/, canon-characters.js, README.md, the house modules,
// coordination/): NO canon text gives any named character's build or height. docs/founding-alpha/portrait-canon.json
// lists every one as "awaiting approved source" and canon-npc-requirements.md:5 says "Unknown facts remain unknown".
// appearance.js's build/height come from a hash of the actor id, not from canon, and are NOT used here. The scene does
// not carry canon ids (nearby people arrive with a hashed id), so entries match the exact shown name.
// Minors (Elswyth, Lyanne, Korben, Zen McCray) are never drawn and have no entry.
// Round 5: Rowan approved the table as a conservative SCHEMA (mailbox 7905164347); the values stay provisional. Ancestry and
// pronouns join it, null unless explicit canon text says so.
export const CANON_BODY_STATUS = 'SCHEMA APPROVED BY ROWAN (CONSERVATIVE); VALUES PROVISIONAL';
export const CANON_BODY_FIELDS = Object.freeze(['build', 'height', 'figure', 'ancestry', 'pronouns']);
export const CANON_BODY_TYPES = Object.freeze({
  'Lord Delmont': Object.freeze({build: null, height: null, figure: null, ancestry: null, pronouns: null, sources: [], note: 'no canon text on build, height or pronoun (courtship.js:3 gives only the name and age 42)'}),
  'Ser Aldric McCray': Object.freeze({build: null, height: null, figure: 'masculine', ancestry: null, pronouns: 'he/him',
    sources: ['mccray.js:4 "McCray seeks help arranging tutors and supplies for his sons."', 'README.md:79 "Adds Sir McCray and his sons Korben and Zen"'], note: 'pronoun only ("his sons"); build, height and ancestry not stated'}),
  'Halvar Skold': Object.freeze({build: null, height: null, figure: null, ancestry: null, pronouns: null, sources: [], note: 'no canon text on build, height or pronoun (README.md:82 says only "Halvar\'s sons")'}),
});
// The canon entry for a shown name (or a "Traveller: <name>" label), or null. Only sourced fields are returned.
export function canonBodyFor(label) {
  const name = String(label ?? '').replace(/^[A-Za-z]+: /, '').replace(/,.*$/, '').replace(/ \(.*\)$/, '').trim();
  const e = Object.hasOwn(CANON_BODY_TYPES, name) ? CANON_BODY_TYPES[name] : null;
  if (!e || !e.sources.length) return null;
  return {name, status: CANON_BODY_STATUS, build: e.build, height: e.height, figure: e.figure, ancestry: e.ancestry, pronouns: e.pronouns, sources: e.sources};
}

// ---------- round 4 (#27d): the retargeted walk ----------
// The UAL Walk_Loop (Quaternius, CC0) retargeted onto every G6 crowd body (scripts/slice/g6-walk.py) is served as a
// separate kit, slice:g6-walk:<piece>; the page prefers it and falls back to round 2's slice:g6-crowd body (run clip
// slowed). heightsPerSecond: the clip's stance-foot speed over the source body height, measured by the script.
export const WALK_CLIP = Object.freeze({name: /^human_(male|female)_walk$/, source: 'UAL Walk_Loop', heightsPerSecond: 0.5848}); // measured: 0.925 m/s stance-foot speed over a 1.58 m source body (walk-report.json)
export const walkBodyId = id => String(id).replace(/^slice:g6-crowd:/, 'slice:g6-walk:');
// The dialogue two-shot only frames a speaker this close (stage metres); farther away the chase camera stays.
export const TALK_SHOT_MAX = 14;

// ---------- round 5 (#27d): Delmont heraldry on the castle banners ----------
// The stored arms of House Delmont, exactly as appearance.js heraldryOf(w, {name: 'Lord Delmont'}) derives them (the
// test compares the two): argent, a fess sable, a crescent. They replace the Castle Kit's palette flags (Rowan: no
// crosses). The page paints them with bannerPlan: the field, the fess at paperdoll.js's proportions (.38 to .62 of the
// height) and the crescent in the tincture paperdoll.js gives a charge on a fess field (sable), set in chief above the
// fess so it does not vanish into it. A division or charge that is a cross is refused.
export const DELMONT_ARMS = Object.freeze({house: 'delmont', field: 'argent', other: 'sable', division: 'fess', charge: 'crescent', colours: Object.freeze({field: '#e8e4d8', other: '#23201d'})});
export function bannerPlan(arms, w = 1, h = 1) {
  if (/cross|saltire/.test(arms?.division ?? '') || /cross/.test(arms?.charge ?? '')) throw Error('no crosses on the slice banners');
  const f = arms.colours.field, o = arms.colours.other;
  return {field: f, fess: arms.division === 'fess' ? {y: h * .38, h: h * .24, colour: o} : null, charge: arms.charge && arms.charge !== 'none' ? {kind: arms.charge, cx: w / 2, cy: h * .19, r: Math.min(w * .26, h * .17), colour: o} : null, tail: h * .1};
}

// ---------- round 5 (#27d): equipment grips on the G6 sockets ----------
const RELAXED_GRIPS = {wep_shield_old: [0.09574,0.47195,0.55319,0.67976], wep_main_hand_sword_old: [-0.62354,-0.66892,-0.35922,-0.18628]}; // scripts/slice/grip-fit.mjs on slice27d-g6-walk-r5/g6_male_loadout.glb (shield splay 10 deg); worst clipping over idle + 16 walk frames: shield 1, sword 0 body vertices
// System G6 authored its palm sockets (wep_pos_R / wep_pos_L) for its combat idles. In the relaxed idle, the walk and
// the run the same socket points the one-handed sword straight ahead like a lance and lays the shield flat like a
// plank (Rowan: "edge-on like a plank"). scripts/slice/grip-fit.mjs derives a RELAXED socket-local rotation per item,
// turning it about its own grip point (the hand still holds it: no drift): the shield takes the exact orientation G6
// authored for it in idle_combat_main_hand_melee (upright, face out), the sword hangs blade-down beside the leg. The
// script also counts body vertices inside each item over the idle and every walk frame (clipping).
// The two-handed sword is held two-handed ONLY in G6's own two-hand stance (idle_combat_two_handed_melee: both palms
// on the hilt, authored socket), with the shield put away. There is no two-handed walk clip, so a walking figure
// cannot take it: the honest fallback is the one-handed sword (loadoutRule), and the stamp says so.
export const GRIP = Object.freeze({
  status: 'PROVISIONAL',
  relaxedClips: /^human_(male|female)_(idle|walk|run)$/,
  relaxed: Object.freeze(RELAXED_GRIPS),
  twoHand: Object.freeze({item: 'wep_two_handed_sword', stance: /^human_(male|female)_idle_combat_two_handed_melee$/, fallback: 'wep_main_hand_sword_old'}),
});
export function loadoutRule({weaponR = null, gait = 'idle', stance = false} = {}) {
  const T = GRIP.twoHand;
  if (weaponR !== T.item) return {weaponR, offHand: true, clip: gait === 'walk' ? 'walk' : 'idle', grip: 'relaxed', note: null};
  if (gait !== 'walk' && stance) return {weaponR, offHand: false, clip: 'stance', grip: 'authored', note: 'two-handed sword: G6 two-hand stance (both hands on the hilt), shield put away'};
  return {weaponR: T.fallback, offHand: true, clip: gait === 'walk' ? 'walk' : 'idle', grip: 'relaxed', note: gait === 'walk' ? 'two-handed sword omitted while walking (no two-handed walk clip): one-handed sword instead' : 'two-handed sword omitted (no two-hand stance clip on this body)'};
}
