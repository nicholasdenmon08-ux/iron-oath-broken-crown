// Cinematic benchmark (lane #26), pure core: shared by the dev page (browser) and the Node tests.
// Everything here is PROVISIONAL presentation logic. It decides nothing about the world: it only turns what
// GET /travel/scene says (hour, clock, weather, road, ground) into camera stations, a sun direction and tier settings.
// Spec: docs/cinematic-benchmark.md (sections 2.2, 2.6 and 5.2).

export const BENCH_VERSION = 1;
export const DAY_MS = 3600000;      // one game day = one real hour (world-clock.js DAY_MS)
export const STAGE = 200;           // metres per map unit: the same presentation scale as #25's dev page
export const RELIEF = 0.12;         // canonical height compression: the same as #25's dev page
export const PROVISIONAL = 'PROVISIONAL \u2014 not accepted';

// Corridors (owner-approved 2026-12-21: the Castle Delmont gate road first). Kept as a parameter so a different
// corridor needs no code change. Ids are canonical place ids; positions are resolved by the server at run time.
export const CORRIDORS = Object.freeze({
  'delmont-gate-road': Object.freeze({id: 'delmont-gate-road', label: 'Castle Delmont gate \u2192 Juniperwatercross', castle: 'region-5-p0-c0-f0-fort', town: 'region-5-p0-c0-f0-city', edge: 159}),
  'winderwell-track': Object.freeze({id: 'winderwell-track', label: 'Briardalecombe Estate \u2192 Winderwell (alternative)', castle: 'region-5-p0-c0-f0', town: 'region-5-p0-c0-f0-v1', edge: 2536}),
});
export const DEFAULT_CORRIDOR = 'delmont-gate-road';

// The same choice as baked-kit.js bakedLightSet (kept in step by a test).
const WET = new Set(['rain', 'storm', 'fog', 'snow']);
export function lightSet(phase, condition) {
  if (phase === 'night') return 'night';
  if (WET.has(condition)) return 'overcast';
  if (phase === 'dawn' || phase === 'evening') return 'evening';
  return 'day';
}

// Fractional server hour. The scene gives the whole hour (hourOf) and, while the clock runs, nextDayAt; the
// fraction is the same clock read without the floor. A stopped clock gives the whole hour + 0.5.
export function fractionalHour(scene) {
  const next = scene?.clock?.nextDayAt, now = scene?.serverNow, h = scene?.light?.hour ?? 12;
  if (Number.isFinite(next) && Number.isFinite(now)) { const left = next - now; if (left > 0 && left <= DAY_MS) return Math.min(23.999, Math.max(h, 24 * (1 - left / DAY_MS))); }
  return h + .5;
}

// A canonical sun for presentation (PROVISIONAL, spec 2.2): rises 05:30, sets 19:30, so golden light (4-10 deg)
// falls inside the game's 'evening' phase (18-22) and 'dawn' (5-8). Peak elevation by season.
export const SUN = Object.freeze({rise: 5.5, set: 19.5, peak: {spring: 50, summer: 62, autumn: 42, winter: 30}});
export function sunAt(hour, season = 'spring') {
  const peak = SUN.peak[season] ?? 50, span = SUN.set - SUN.rise, t = (hour - SUN.rise) / span;
  const elevation = t <= 0 || t >= 1 ? -6 - 10 * Math.min(1, Math.abs(t < 0 ? t : t - 1) * 4) : peak * Math.sin(Math.PI * t);
  const azimuth = 90 + 180 * Math.max(0, Math.min(1, t)); // east at sunrise, south at noon, west at sunset
  const el = elevation * Math.PI / 180, az = azimuth * Math.PI / 180;
  // Stage axes: +x east, +y up, +z south (map y grows southward).
  return {elevation, azimuth, dir: [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)], golden: elevation >= 0 && elevation <= 10};
}

// Light look per light set (PROVISIONAL, to be tuned against reference boards A and B). Colours are linear-ish hex.
// Round 3 (lighting pass): more foreground/midground fill and exposure for golden/evening; `bounce` is a sky-and-ground
// bounce from opposite the sun (no shadows); `partyKey`/`partyRim` are short-range character lights that follow the
// camera so the party reads against a low sun; `passage` is bounce inside the gate passage (candela; short range).
export const LOOKS = Object.freeze({
  day: {sun: 0xfff1dc, sunLux: 3.0, sky: 0xbfd4e6, ground: 0x7a6a4a, fill: 1.25, exposure: .72, bounce: .35, partyKey: 3, partyRim: 2, passage: 5, fog: 0xc3cfd8, fogDensity: .00055, turbidity: 4, rayleigh: 1.2, clouds: .25, warm: .02, cool: .02, sat: .95},
  evening: {sun: 0xffb36b, sunLux: 2.6, sky: 0x9bb3d6, ground: 0x84664a, fill: 1.35, exposure: .95, bounce: .7, partyKey: 5, partyRim: 4, passage: 8, fog: 0xd9b48c, fogDensity: .0008, turbidity: 7, rayleigh: 2.6, clouds: .3, warm: .06, cool: .05, sat: 1.02},
  overcast: {sun: 0xdfe4e8, sunLux: .35, sky: 0xc9cfd3, ground: 0x5c5c52, fill: 1.6, exposure: .78, bounce: 0, partyKey: 2, partyRim: 0, passage: 4, fog: 0xa9b0b4, fogDensity: .0032, turbidity: 12, rayleigh: .6, clouds: .95, warm: 0, cool: .03, sat: .74},
  night: {sun: 0x9fb4ff, sunLux: .08, sky: 0x1b2438, ground: 0x0c0d10, fill: .25, exposure: .5, bounce: 0, partyKey: .5, partyRim: 0, passage: 1, fog: 0x1a2030, fogDensity: .0016, turbidity: 2, rayleigh: .3, clouds: .3, warm: 0, cool: .1, sat: .6},
});

// Tiers (spec 2.6). Only High and Standard are built in this round (WebGL2). Budgets are the pass/fail numbers the
// engineering gate checks; settings are what the page does to stay inside them.
export const TIERS = Object.freeze({
  cinematic: {built: false, renderer: 'webgpu with WebGL2 fallback (owner-approved; #25 0a80b49 vendors it; not built in the benchmark yet)', fps: 60, budget: {calls: 1200, triangles: 4e6, textureMB: 768}},
  high: {built: true, fps: 60, budget: {calls: 400, triangles: 1.5e6, textureMB: 256},
    settings: {dpr: 1.5, msaa: 4, grade: true, shadow: 2048, shadowSoft: true, shadowBox: 140, texture: 1024, terrainSegments: 320, trees: 1, hedge: 1, far: 2600}},
  standard: {built: true, fps: 60, budget: {calls: 250, triangles: 6e5, textureMB: 160},
    settings: {dpr: 1, msaa: 0, grade: false, shadow: 2048, shadowSoft: false, shadowBox: 80, texture: 512, terrainSegments: 160, trees: .5, hedge: .6, far: 1600}},
  mobile: {built: false, fps: 30, budget: {calls: 120, triangles: 2.5e5, textureMB: 64}},
  performance: {built: false, fps: 30, budget: {calls: 60, triangles: 1e5, textureMB: 32}},
});
export function tierOf(name) { const t = TIERS[name]; return t?.built ? {name, ...t} : null; }

// Deterministic seeded random (decor only: never people, never state).
export function rng(seed) { let s = 0; for (const c of String(seed)) s = Math.imul(s ^ c.charCodeAt(0), 2654435761) >>> 0; s ||= 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// Map units -> stage metres around an anchor (the corridor midpoint, so stations do not move with the party).
export const toStage = (p, anchor) => [(p[0] - anchor[0]) * STAGE, (p[1] - anchor[1]) * STAGE];

// Polyline helpers in stage metres.
export function polyLength(pts) { let s = 0; for (let k = 1; k < pts.length; k++) s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); return s; }
export function nearestOnPoly(pts, q) {
  let best = {d: Infinity, at: 0, p: pts[0], k: 0}, run = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1e-9;
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (L * L))), p = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < best.d) best = {d, at: run + t * L, p, k, dir: [dx / L, dz / L]};
    run += L;
  }
  return best;
}
export function pointAlong(pts, s) {
  let run = 0;
  for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (run + L >= s || k === pts.length - 1) { const t = L ? Math.max(0, Math.min(1, (s - run) / L)) : 0; return {p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: L ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0]}; } run += L; }
  return {p: pts[0] ?? [0, 0], dir: [1, 0]};
}

// The corridor road in stage metres: the part of the server's road polyline between the castle and the town.
export function corridorRoad(road, castle, town) {
  const a = nearestOnPoly(road, castle), b = nearestOnPoly(road, town), lo = Math.min(a.at, b.at), hi = Math.max(a.at, b.at), out = [];
  const n = Math.max(2, Math.ceil((hi - lo) / 4));
  for (let i = 0; i <= n; i++) out.push(pointAlong(road, lo + (hi - lo) * i / n).p);
  if (a.at > b.at) out.reverse(); // always castle -> town
  return out;
}

// The six named camera stations of spec 5.2. Positions in stage metres [x, z]; heights are above the local ground.
// party: [x, z] (server position); road: the corridor polyline castle -> town; castle, town: stage points.
export const STATION_IDS = Object.freeze(['S1', 'S2', 'S3', 'S4', 'S5', 'S6']);
export const STATION_NAMES = Object.freeze({S1: 'Gate threshold', S2: 'Wall-walk establishing', S3: 'Chase on the road', S4: 'Hedge-line profile', S5: 'Town edge looking back', S6: 'Hero three-quarter'});
export function stations({road, castle, town, party, castleRadius = 34}) {
  const L = polyLength(road), out = {}, along = s => pointAlong(road, s);
  const gate = along(castleRadius + 2), look60 = along(castleRadius + 70);
  const n = nearestOnPoly(road, party), dir = n.dir ?? along(n.at).dir, side = [-dir[1], dir[0]];
  out.S1 = {pos: [castle[0] + gate.dir[0] * (castleRadius - 3), castle[1] + gate.dir[1] * (castleRadius - 3)], h: 1.7, look: look60.p, lookH: 1.4, fov: 55};
  out.S2 = {pos: [castle[0] + gate.dir[0] * (castleRadius - 1) + gate.dir[1] * 16, castle[1] + gate.dir[1] * (castleRadius - 1) - gate.dir[0] * 16], h: 13, look: along(L * .62).p, lookH: 2, fov: 50};
  out.S3 = {pos: [party[0] - dir[0] * 4, party[1] - dir[1] * 4], h: 1.8 + 1.0, look: [party[0] + dir[0] * 12, party[1] + dir[1] * 12], lookH: 1.5, fov: 60};
  out.S4 = {pos: [party[0] + side[0] * 8, party[1] + side[1] * 8], h: 1.6, look: party, lookH: 1.1, fov: 45};
  const edge = along(Math.max(0, L - 30));
  out.S5 = {pos: edge.p, h: 1.7, look: castle, lookH: 14, fov: 45};
  const q = [dir[0] * .7 + side[0] * .7, dir[1] * .7 + side[1] * .7];
  out.S6 = {pos: [party[0] + q[0] * 2.5, party[1] + q[1] * 2.5], h: 1.45, look: party, lookH: 1.3, fov: 40};
  for (const k of STATION_IDS) out[k].name = STATION_NAMES[k];
  return out;
}

// Decor micro-relief fades out near the road over a band wider than the terrain grid cell, so no terrain triangle
// that touches the road bed can carry relief above the road ribbon (round-1 bug: the Standard tier's 10 m cells let
// relief 5-14 m off the road lift the surface through the ribbon in a zig-zag along the triangle diagonals).
export function roadReliefFade(dRoad, cell) { const a = 3 + 1.5 * cell, b = a + 10 + cell; const t = Math.max(0, Math.min(1, (dRoad - a) / (b - a))); return t * t * (3 - 2 * t); }

// Frame-time statistics for the engineering gate.
export function frameStats(times, budgetFps) {
  const d = [...times].filter(Number.isFinite).sort((a, b) => a - b), q = p => d.length ? d[Math.min(d.length - 1, Math.floor(p * d.length))] : NaN;
  const budget = 1000 / budgetFps, mean = d.reduce((a, b) => a + b, 0) / (d.length || 1);
  return {frames: d.length, medianMs: q(.5), p95Ms: q(.95), p99Ms: q(.99), meanFps: d.length ? 1000 / mean : 0, overBudgetPct: d.length ? 100 * d.filter(x => x > budget * 1.05).length / d.length : 0, budgetMs: budget, pass: d.length > 0 && q(.95) <= budget * 1.05};
}
