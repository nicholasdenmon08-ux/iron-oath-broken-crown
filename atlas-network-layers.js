// Layered, textured roads and waterways for the MapLibre atlas (data from /atlas/network, see atlas-network.js).
// Built from several restrained line layers rather than one thick stroke: rivers have floodplain, banks, reeds,
// depth-shaded water, a reflection and slow animated current; roads have verges, worn edges, a surface coloured
// by material, stone/gravel texture, wheel ruts and a crown. Detail appears progressively with zoom.

const Z = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
// pixel width of a road at a zoom, by class
const roadW = k => Z(2, ['match', ['get', 'cls'], 'highway', .9 * k, 'road', .45 * k, .25 * k],
  4, ['match', ['get', 'cls'], 'highway', 1.7 * k, 'road', .9 * k, .45 * k],
  6, ['match', ['get', 'cls'], 'highway', 4 * k, 'road', 2.4 * k, 1.1 * k],
  8, ['match', ['get', 'cls'], 'highway', 9 * k, 'road', 6 * k, 3.4 * k],
  9.5, ['match', ['get', 'cls'], 'highway', 15 * k, 'road', 10 * k, 5.6 * k]);
// pixel width of water at a zoom, from the river's discharge width w (0.5 .. 4.6)
const waterW = k => Z(2, ['*', ['get', 'w'], .5 * k], 4, ['*', ['get', 'w'], .95 * k], 6, ['*', ['get', 'w'], 2.3 * k], 8, ['*', ['get', 'w'], 5.4 * k], 9.5, ['*', ['get', 'w'], 9 * k]);
// MapLibre allows one zoom interpolation per expression, at the top level. Widths and offsets that add a
// zoom-dependent margin to a road or river width are therefore expanded stop by stop (atlas round 2: the
// banks, reeds, reflection, worn road edges and wheel ruts were rejected by the style validator and never drawn;
// banks and worn edges now start at the kingdom zoom, so the continent view costs no more than before).
const lerp = (stops, z) => { if (z <= stops[0][0]) return stops[0][1]; for (let i = 1; i < stops.length; i++) if (z <= stops[i][0]) { const [z0, v0] = stops[i - 1], [z1, v1] = stops[i]; return v0 + (v1 - v0) * (z - z0) / (z1 - z0); } return stops.at(-1)[1]; };
const WATER_STOPS = [[2, .5], [4, .95], [6, 2.3], [8, 5.4], [9.5, 9]];
const ROAD_STOPS = [[2, .9, .45, .25], [4, 1.7, .9, .45], [6, 4, 2.4, 1.1], [8, 9, 6, 3.4], [9.5, 15, 10, 5.6]];
// side * (water width * k + extra(zoom))
const waterPlus = (k, extra = [[2, 0]], side = 1) => Z(...WATER_STOPS.flatMap(([z, c]) => [z, ['*', side, ['+', ['*', ['get', 'w'], c * k], lerp(extra, z)]]]));
const roadPlus = (k, extra = [[2, 0]], side = 1) => Z(...ROAD_STOPS.flatMap(([z, h, r, t]) => [z, ['*', side, ['+', ['match', ['get', 'cls'], 'highway', h * k, 'road', r * k, t * k], lerp(extra, z)]]]));
const MAT = {cobble: '#9a8f7e', flagstone: '#d2b483', gravel: '#b5a586', earth: '#9b7a50', sand: '#dcc38f', snow: '#cfd5d9', stone: '#8d877c', causeway: '#8f7650'};
const EDGE = {cobble: '#4f463a', flagstone: '#7d6444', gravel: '#5f5440', earth: '#5a4228', sand: '#9c8252', snow: '#6f7880', stone: '#4b463f', causeway: '#4a3a25'};
const mat = table => ['match', ['get', 'mat'], ...Object.entries(table).flat(), '#9b7a50'];
// visible from: highways everywhere, roads from regional zoom, tracks and trails at local zoom
// Roads by importance, relative to the zoom that fits the continent (base): highways always; roads across a
// kingdom; tracks and spurs only close in, so the regional view shows a clean trunk network, not twigs.
export const roadFilterFor = (base = 2.3) => ['any', ['==', ['get', 'cls'], 'highway'], ['all', ['==', ['get', 'cls'], 'road'], ['>=', ['zoom'], base + 1.9]], ['>=', ['zoom'], base + 3.3]];
let roadFilter = roadFilterFor();

function icon(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  return g.getImageData(0, 0, w, h);
}
const ICONS = {
  // stone bridge seen from above: deck with parapets and arch shadows (drawn along +x, rotated to the road)
  bridge: icon(64, 40, (g, w, h) => {
    g.fillStyle = 'rgba(30,24,16,.35)'; g.fillRect(6, 9, w - 12, h - 14);
    g.fillStyle = '#b9ad98'; g.fillRect(4, 10, w - 8, h - 20);
    g.fillStyle = '#7a705f'; g.fillRect(4, 7, w - 8, 4); g.fillRect(4, h - 11, w - 8, 4);
    g.fillStyle = '#a69a84'; for (let x = 8; x < w - 8; x += 7) g.fillRect(x, 13, 5, h - 26);
    g.strokeStyle = '#4c4438'; g.lineWidth = 1.5; g.strokeRect(4, 7, w - 8, h - 14);
  }),
  // ford: a line of stepping stones across shallow water
  ford: icon(48, 24, (g, w, h) => {
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#c9bea6' : '#b3a68c'; g.beginPath(); g.ellipse(5 + i * 7.6, h / 2 + (i % 2 ? 2 : -2), 3.6, 3, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#5e5546'; g.lineWidth = 1; g.stroke(); }
  }),
  // ferry: a small flat boat with a rope line
  ferry: icon(48, 28, (g, w, h) => {
    g.strokeStyle = 'rgba(70,55,35,.8)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(2, h / 2); g.lineTo(w - 2, h / 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#7c5a36'; g.beginPath(); g.moveTo(14, 7); g.lineTo(34, 7); g.lineTo(38, h / 2); g.lineTo(34, h - 7); g.lineTo(14, h - 7); g.lineTo(10, h / 2); g.closePath(); g.fill();
    g.strokeStyle = '#3d2b18'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#a07a4c'; g.fillRect(17, 11, 14, h - 22);
  }),
  // mountain pass: twin peaks with the saddle marked
  pass: icon(40, 32, (g, w, h) => {
    g.fillStyle = '#efe6d2'; g.strokeStyle = '#3e3529'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(2, h - 4); g.lineTo(11, 6); g.lineTo(20, h - 12); g.lineTo(29, 6); g.lineTo(38, h - 4); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#8f3a2b'; g.beginPath(); g.arc(20, h - 13, 3.2, 0, Math.PI * 2); g.fill();
  }),
};

export function addNetworkLayers(map, data, {riversBefore, roadsBefore, base = null} = {}) {
  roadFilter = roadFilterFor(base ?? 2.3);
  for (const [k, img] of Object.entries(ICONS)) if (!map.hasImage('net-' + k)) map.addImage('net-' + k, img, {pixelRatio: 2});
  for (const k of ['rivers', 'lakes', 'roads', 'crossings', 'milestones', 'passes', 'seaRoutes']) if (!map.getSource('net-' + k)) map.addSource('net-' + k, {type: 'geojson', data: data[k], tolerance: .25});
  const L = (layer, before) => { if (!map.getLayer(layer.id)) map.addLayer(layer, before && map.getLayer(before) ? before : undefined); return layer.id; };
  const major = ['>=', ['get', 'order'], 2];
  const water = [
    // floodplain: a soft green-brown band along larger lowland rivers
    L({id: 'net-floodplain', type: 'line', source: 'net-rivers', minzoom: 3.5, filter: major, layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': '#7f8b55', 'line-opacity': Z(3.5, 0, 5, .28, 8, .22), 'line-width': waterW(4.2), 'line-blur': waterW(2.2)}}, riversBefore),
    L({id: 'net-lake-shore', type: 'line', source: 'net-lakes', filter: ['==', ['get', 'kind'], 'lake'], paint: {'line-color': '#8c7c57', 'line-width': Z(2, 1, 6, 3, 9, 7), 'line-blur': 1}}, riversBefore),
    L({id: 'net-marsh', type: 'fill', source: 'net-lakes', filter: ['==', ['get', 'kind'], 'deltaMarsh'], paint: {'fill-color': '#6d8461', 'fill-opacity': .45, 'fill-antialias': true}}, riversBefore),
    L({id: 'net-lake', type: 'fill', source: 'net-lakes', filter: ['==', ['get', 'kind'], 'lake'], paint: {'fill-color': '#4a7a90', 'fill-outline-color': '#6f9bab'}}, riversBefore),
    // shallows: a pale, blurred band just inside each lake shore (lake rings run clockwise, so inward is a negative offset)
    L({id: 'net-lake-shallows', type: 'line', source: 'net-lakes', filter: ['==', ['get', 'kind'], 'lake'], layout: {'line-join': 'round'},
      paint: {'line-color': '#86b4bb', 'line-opacity': .5, 'line-width': Z(2, 1.5, 6, 4, 9, 10), 'line-offset': Z(2, -.75, 6, -2, 9, -5), 'line-blur': Z(2, 1, 6, 2.5, 9, 6)}}, riversBefore),
    // banks: sandy / rocky edge a little wider than the water
    L({id: 'net-bank', type: 'line', source: 'net-rivers', minzoom: 4.5, layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': ['case', ['>=', ['get', 'w'], 2.6], '#a08d63', '#8a7b5b'], 'line-width': waterPlus(1, [[2, .4], [6, 1.6], [9, 4]]), 'line-opacity': Z(2, .5, 5, .85), 'line-blur': .6}}, riversBefore),
    // reeds and riverside vegetation in clumps along both banks
    ...[1, -1].map(side => L({id: 'net-reeds' + (side > 0 ? 'L' : 'R'), type: 'line', source: 'net-rivers', minzoom: 6.2, filter: ['<', ['get', 'w'], 4],
      paint: {'line-color': '#5d7a40', 'line-width': Z(6.2, 1.2, 9, 4), 'line-offset': waterPlus(.5, [[6.2, 1.4], [9, 4]], side), 'line-dasharray': [.6, 1.9], 'line-opacity': .75}}, riversBefore)),
    // water, darker as rivers deepen downstream
    L({id: 'net-water', type: 'line', source: 'net-rivers', layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': ['interpolate', ['linear'], ['get', 'w'], .5, '#7fb0c2', 2, '#5b90a8', 4.5, '#3c6a83'], 'line-width': waterW(1)}}, riversBefore),
    // reflection along the sunlit side
    L({id: 'net-shine', type: 'line', source: 'net-rivers', minzoom: 4.5, filter: major,
      paint: {'line-color': '#cfe6ea', 'line-opacity': .45, 'line-width': waterW(.22), 'line-offset': waterW(-.2), 'line-blur': waterW(.15)}}, riversBefore),
    // slow current: moving dashes (phase animated below)
    L({id: 'net-current', type: 'line', source: 'net-rivers', minzoom: 5, filter: major,
      paint: {'line-color': '#e2f1f3', 'line-opacity': .35, 'line-width': waterW(.12), 'line-dasharray': [0, 2, 1.2, 4]}}, riversBefore),
  ];
  const roads = [
    L({id: 'net-sea', type: 'line', source: 'net-seaRoutes', minzoom: 3, paint: {'line-color': '#e8dcc0', 'line-opacity': .7, 'line-width': Z(3, 1, 8, 2.5), 'line-dasharray': [2, 2]}}, roadsBefore),
    // verge: trodden ground and roadside growth either side of the surface
    L({id: 'net-verge', type: 'line', source: 'net-roads', minzoom: 6, filter: roadFilter, layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': ['match', ['get', 'mat'], ['sand', 'flagstone'], '#c9ad78', ['snow'], '#dfe3e6', '#6f7f48'], 'line-opacity': Z(6, 0, 7, .35), 'line-width': roadW(2.6), 'line-blur': roadW(1)}}, roadsBefore),
    // worn edge
    L({id: 'net-road-edge', type: 'line', source: 'net-roads', minzoom: 5, filter: roadFilter, layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': mat(EDGE), 'line-width': roadPlus(1, [[2, .5], [6, 1.4], [9, 3]]), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 3.6, ['case', ['==', ['get', 'cls'], 'highway'], .6, .3], 5.5, .9], 'line-blur': Z(2, .2, 7, .9)}}, roadsBefore),
    // surface
    L({id: 'net-road', type: 'line', source: 'net-roads', filter: roadFilter, layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': mat(MAT), 'line-width': roadW(1), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 3.6, ['case', ['==', ['get', 'cls'], 'highway'], 1, .55], 5.5, 1]}}, roadsBefore),
    // paving texture: setts on cobbled and flagged highways, scattered stones on gravel and mountain paths
    L({id: 'net-paving', type: 'line', source: 'net-roads', minzoom: 6, filter: ['in', ['get', 'mat'], ['literal', ['cobble', 'flagstone', 'gravel', 'stone', 'causeway']]],
      paint: {'line-color': ['match', ['get', 'mat'], 'cobble', '#6e6457', 'flagstone', '#a98a5c', 'causeway', '#5e4a30', '#7f7461'], 'line-width': roadW(.62), 'line-opacity': .55,
        'line-dasharray': [.35, .45]}}, roadsBefore),
    // wheel ruts on unpaved surfaces
    ...[1, -1].map(side => L({id: 'net-ruts' + (side > 0 ? 'L' : 'R'), type: 'line', source: 'net-roads', minzoom: 6.4, filter: ['in', ['get', 'mat'], ['literal', ['earth', 'sand', 'snow', 'causeway', 'gravel']]],
      paint: {'line-color': ['match', ['get', 'mat'], 'snow', '#9aa3ab', 'sand', '#a88c5a', '#5a4128'], 'line-width': roadW(.11), 'line-offset': roadPlus(.2, [[2, 0]], side), 'line-opacity': .6}}, roadsBefore)),
    // raised crown of the great roads
    L({id: 'net-crown', type: 'line', source: 'net-roads', minzoom: 5, filter: ['==', ['get', 'cls'], 'highway'],
      paint: {'line-color': '#f2e7cf', 'line-opacity': .22, 'line-width': roadW(.25), 'line-blur': roadW(.2)}}, roadsBefore),
    L({id: 'net-milestones', type: 'circle', source: 'net-milestones', minzoom: 7,
      paint: {'circle-radius': Z(7, 1.6, 9.5, 3.4), 'circle-color': '#d8cfbd', 'circle-stroke-color': '#4b4337', 'circle-stroke-width': 1}}, roadsBefore),
    L({id: 'net-crossings', type: 'symbol', source: 'net-crossings', minzoom: 4.6,
      filter: ['any', ['==', ['get', 'kind'], 'bridge'], ['>=', ['zoom'], 5.8]],
      layout: {'icon-image': ['concat', 'net-', ['get', 'kind']], 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-size': Z(4.6, .35, 6, .55, 8, 1, 9.5, 1.6)}}, roadsBefore),
    L({id: 'net-passes', type: 'symbol', source: 'net-passes', minzoom: 4.8,
      layout: {'icon-image': 'net-pass', 'icon-allow-overlap': false, 'icon-size': Z(4.8, .45, 8, .85)}}, roadsBefore),
  ];
  return {water, roads};
}

// Tracks and trails by grid cell (lane #23 increment 4): /atlas/network carries the trunk network; tracks and
// trails come from /atlas/network/local?cell=cx,cy. They are drawn from base + 3.3 (roadFilterFor), so cells are
// fetched a little earlier, from base + 3.0, for every advertised cell whose bbox meets the view. Each cell is
// fetched once (a failure is retried on a later move) and merged with the main payload into net-roads and
// net-crossings. Lesser classes go first so the trunk roads draw on top, as in the undivided payload.
export const LOCAL_FETCH_FROM = 3.0;
const meets = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export function localCellsInView(local, view) { return (local?.cells ?? []).filter(c => meets(c.bbox, view)).map(c => c.cell); }
export function localCellUrl(local, [cx, cy]) { return (local?.url ?? '/atlas/network/local?cell={cx},{cy}').replace('{cx}', cx).replace('{cy}', cy); }
export function mergeLocal(main, parts) {
  const loaded = parts.filter(Boolean), cat = k => ({type: 'FeatureCollection', features: [...loaded.flatMap(p => p[k]?.features ?? []), ...(main[k]?.features ?? [])]});
  const roads = cat('roads'); roads.features.sort((a, b) => (a.properties?.rank ?? 9) - (b.properties?.rank ?? 9)); // stable: payload order within a class
  return {roads, crossings: cat('crossings')};
}
export function createLocalNetwork(map, main, {base = 2.3, fetchJson = url => fetch(url).then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))} = {}) {
  const local = main?.local, cache = new Map(), done = new Map(); let applied = 0, stopped = false;
  const apply = () => {
    if (stopped || done.size === applied) return; applied = done.size;
    const keys = [...done.keys()].sort(), m = mergeLocal(main, keys.map(k => done.get(k)));
    map.getSource('net-roads')?.setData(m.roads); map.getSource('net-crossings')?.setData(m.crossings);
  };
  const update = () => {
    if (stopped || !local?.cells?.length || map.getZoom() < base + LOCAL_FETCH_FROM) return Promise.resolve([]);
    const b = map.getBounds(), view = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const want = localCellsInView(local, view).map(c => c.join(',')).filter(k => !cache.has(k));
    return Promise.all(want.map(k => { const p = fetchJson(localCellUrl(local, k.split(',').map(Number)))
      .then(d => { done.set(k, d); apply(); return k; }, e => { cache.delete(k); console.warn('Local roads for cell ' + k + ' unavailable', e); return null; });
      cache.set(k, p); return p; }));
  };
  return {update, loaded: () => [...done.keys()].sort(), stop: () => { stopped = true; }};
}

// Slow river current: shift the dash phase a few times a second while the atlas is visible.
export function animateCurrent(map, host) {
  let phase = 0, last = 0, stopped = false;
  const tick = t => {
    if (stopped) return; // offsetParent is null while detached, so no work is done then
    if (!globalThis.__ioAtlasStill && !document.hidden && !map.isMoving() && host.offsetParent !== null && map.getZoom() >= 5 && t - last > 140 && map.getLayer('net-current')) {
      last = t; phase = (phase + .25) % 5; // dash 1.2 travels along a 6.2 cycle
      try { map.setPaintProperty('net-current', 'line-dasharray', [0, phase, 1.2, 5 - phase]); } catch {}
    }
    requestAnimationFrame(tick);
  };
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(tick);
  return () => { stopped = true; };
}
