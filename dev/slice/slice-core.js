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
  // no hint: a title in the shown name (Sir, Lady...), else a stable hash of the entry key
  const title = /(^|: )(Sir|Ser|Lord|King|Prince|Brother|Father)\b/.test(person?.label ?? '') ? 'male' : /(^|: )(Lady|Dame|Queen|Princess|Sister|Mother)\b/.test(person?.label ?? '') ? 'female' : null;
  const gender = person?.figure === 'feminine' ? 'female' : person?.figure === 'masculine' ? 'male' : title ?? (h & 1 ? 'female' : 'male');
  let preset;
  if (/\b(Commander|Captain|Marshal|Garrison)\b/i.test(role)) preset = 'guard_heavy';
  else if (kind === 'army' || kind === 'column') preset = 'soldier_medium';
  else if (/\b(Ruler|Lord|Lady|Governor)\b/i.test(role)) preset = 'soldier_medium';
  else preset = (h >>> 1) & 1 ? 'villager_b' : 'villager_a';
  return {gender, preset, id: `slice:g6-crowd:g6_${gender}_${preset}`};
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
