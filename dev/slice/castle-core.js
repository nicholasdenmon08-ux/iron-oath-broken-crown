// Pilot #10 (Castle Delmont map-to-ground), DEV ONLY and PROVISIONAL: pure helpers for the castle page (castle.js),
// shared with the tests. The model is a PROCEDURAL Blender baseline (tools/blender/pilot10_castle.py) built from the
// canonical settlement footprint; it is not AI-reconstructed and not approved art.
export const PILOT = 10;
export const PLACE = 'region-5-p0-c0-f0-fort';
export const KEEP = 'civic:keep';
export const PROVISIONAL = 'PROVISIONAL \u2014 procedural pilot model, not accepted (art approval Merlin/Rowan, final acceptance Nicholas)';

// The walk through the castle, in order. Each step names the camera station it uses and what the game is asked, if
// anything. Only `hall` reads the server (GET /settlement-interior, the game's own interior view: walking in takes no
// time and changes nothing); a conversation goes through the game's /tavern-conversation, exactly as round 5's square.
export const FLOW = Object.freeze([
  {id: 'approach', label: 'On the approach road', next: 'gate', go: 'Walk up to the gate'},
  {id: 'gate', label: 'At the gate', next: 'courtyard', go: 'Pass through the gate'},
  {id: 'courtyard', label: 'In the courtyard', next: 'hall', go: 'Enter the great hall'},
  {id: 'hall', label: 'The great hall (the keep)', next: 'exit', go: 'Leave the hall', reads: '/settlement-interior'},
  {id: 'exit', label: 'Back in the courtyard', next: 'leave', go: 'Leave by the gate'},
  {id: 'leave', label: 'Outside the gate', next: null, go: null},
]);
export const stepOf = id => FLOW.find(s => s.id === id) ?? null;

// Camera stations from the model's own anchors (glTF metres; the model's +z points out of the gate, -z into the
// castle). `a` maps an anchor name (without ANCHOR_) to [x, y, z]. Missing anchors give null (the page says so).
export function stationFor(id, a) {
  const g = a.gate_main, k = a.keep_door, c = a.courtyard, he = a.hall_entry, hd = a.hall_dais, bg = a.banner_gate, bh = a.banner_hall;
  if (!g) return null;
  const eye = 1.65;
  switch (id) {
    case 'approach': return a.approach ? {pos: [a.approach[0] - 3.5, a.approach[1] + eye, a.approach[2] - 4], look: [g[0], g[1] + 6.5, g[2]], fov: 52} : null;
    // the gate: close enough that the two Delmont banners on the field face fill the upper frame
    case 'gate': return bg ? {pos: [g[0] + 2.2, g[1] + eye, g[2] + 15], look: [bg[0], bg[1] - 1.2, bg[2]], fov: 50} : null;
    case 'courtyard': return c && k ? {pos: [c[0], c[1] + eye, c[2]], look: [k[0], k[1] + 4.5, k[2]], fov: 62} : null;
    case 'hall': return he && hd ? {pos: [he[0] + .6, he[1] + eye, he[2]], look: [hd[0], hd[1] + 2.2, hd[2] - 3], fov: 70, interior: true} : null;
    case 'banner-hall': return hd && bh ? {pos: [hd[0], hd[1] + eye, hd[2] + 4], look: [bh[0], bh[1], bh[2]], fov: 45, interior: true} : null;
    case 'exit': return k ? {pos: [k[0] - 3, k[1] + eye, k[2] + 6], look: [g[0], g[1] + 4, g[2]], fov: 62} : null;
    case 'leave': return {pos: [g[0] - 2, g[1] + eye, g[2] + 22], look: [g[0], g[1] + 5, g[2]], fov: 55};
    case 'atlas': return {pos: [g[0], g[1] + 230, g[2] - 26], look: [g[0], g[1], g[2] - 26.1], fov: 40};
    default: return null;
  }
}
export const STATION_IDS = Object.freeze(['approach', 'gate', 'courtyard', 'hall', 'banner-hall', 'exit', 'leave', 'atlas']);

// Who stands in the hall: exactly the occupants the game's interior view lists for the keep (present by its schedule),
// adults only, NPCs only, nobody invented. Ordered by id so the same people take the same places.
export function hallPeople(view, max = 6) {
  const list = (view?.occupants ?? []).filter(p => p && p.kind === 'npc' && Number.isFinite(p.age) && p.age >= 18 && p.id && p.name);
  return list.sort((a, b) => String(a.id).localeCompare(String(b.id))).slice(0, max)
    .map((p, i) => ({key: 'resident:' + p.id, id: p.id, kind: 'resident', source: 'settlement-interior', label: p.name + (p.role ? ', ' + p.role : p.activity ? ', ' + p.activity : ''), role: p.role ?? null, figure: p.figure ?? null, slot: i}));
}
// Places before the dais (metres from the dais anchor: across, along towards the door), facing the door.
export const HALL_SLOTS = Object.freeze([[-1.6, 1.2], [1.6, 1.2], [-3.2, 2.6], [3.2, 2.6], [0, 3.0], [-.8, 4.6]]);

// The page's sky. A gradient dome on every tier (Mobile included: never black), tinted by the server's own weather
// and the hour's phase; night stays a readable deep blue. Presentation only.
export function skyColours(condition = 'clear', phase = 'day') {
  const wet = /rain|storm|snow|fog|overcast/.test(condition ?? '');
  const night = phase === 'night', dusk = phase === 'dawn' || phase === 'evening';
  const top = night ? '#1d2a48' : wet ? '#7d8790' : dusk ? '#5d79a8' : '#5f8fd0';
  const horizon = night ? '#3a4766' : wet ? '#b6bcc0' : dusk ? '#e6b48a' : '#cfdbe4';
  return {top, horizon, fog: horizon, light: night ? .35 : wet ? .75 : dusk ? .8 : 1};
}
