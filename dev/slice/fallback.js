// Immersive-travel vertical slice (lane #27): the layered 2D fallback (#25 decision 2). Used when three.js cannot run
// here (no WebGL2, a software renderer, a failed load) or with ?view=2d. Same server truth as the 3D view: the
// party's progress on the real road, the hour and the weather, and only the people the server lets this player see.
// Canvas 2D only; no assets. Layers: sky (by light set and sun), far hills, the castle and the town at the corridor
// ends, the road, the party, the people and the weather.
export function startFallback(canvas, {S, C, corridor, reason, stamp, build = 'local'}) {
  const x = canvas.getContext('2d'), skies = {day: ['#8fb6d8', '#dfe8ef'], evening: ['#6c7fb0', '#f2b27a'], overcast: ['#9aa3aa', '#c8cdd0'], night: ['#0d1322', '#27324d']};
  let drawn = null, frames = 0;
  // Where along the corridor the server says the party is: its point (interpolated inside the motion window exactly
  // as the atlas does) projected onto the castle -> town line, 0 at the castle and 1 at the town.
  const alongNow = () => {
    const sp = C.serverPoint(S.snap, C.serverNow(S.snap, S.receivedAt, Date.now())), a = corridor.castle, b = corridor.town, dx = b.x - a.x, dy = b.y - a.y;
    return Math.max(0, Math.min(1, ((sp.x - a.x) * dx + (sp.y - a.y) * dy) / (dx * dx + dy * dy)));
  };
  const toTown = () => S.snap.journey.to === corridor.town.id || S.snap.journey.destinationName === corridor.town.name;
  function draw() {
    const w = canvas.width = innerWidth * Math.min(2, devicePixelRatio), h = canvas.height = innerHeight * Math.min(2, devicePixelRatio), set = C.lightSet(S.snap.light.phase, S.snap.weather.condition), sun = C.sunAt(C.fractionalHour(S.snap), S.snap.weather.season ?? 'spring');
    const sky = x.createLinearGradient(0, 0, 0, h * .62), [top, low] = skies[set] ?? skies.day; sky.addColorStop(0, top); sky.addColorStop(1, low); x.fillStyle = sky; x.fillRect(0, 0, w, h);
    if (sun.elevation > -4) { x.fillStyle = set === 'evening' ? '#ffd39a' : '#fff6dc'; x.beginPath(); x.arc(w * (.1 + .8 * (sun.azimuth - 90) / 180), h * (.6 - sun.elevation / 70 * .5), h * .035, 0, 7); x.fill(); }
    const dark = set === 'night' ? .45 : set === 'overcast' ? .15 : 0;
    const hills = (y, amp, col, f) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 64; i++) x.lineTo(w * i / 64, h * y - Math.sin(i * f + y * 9) * amp * h - Math.sin(i * f * 2.7) * amp * .4 * h); x.lineTo(w, h); x.fill(); };
    hills(.52, .03, '#6f7f86', .21); hills(.58, .025, '#5f7a4a', .33); hills(.66, .02, '#4f6b3a', .47);
    // the corridor: castle on the left, town on the right; the road across the middle ground
    const roadY = h * .74, cx = w * .1, tx = w * .9;
    x.fillStyle = '#7c6a50'; x.beginPath(); x.moveTo(0, roadY + h * .03); x.bezierCurveTo(w * .3, roadY - h * .01, w * .6, roadY + h * .04, w, roadY); x.lineTo(w, roadY + h * .04); x.bezierCurveTo(w * .6, roadY + h * .08, w * .3, roadY + h * .03, 0, roadY + h * .07); x.fill();
    x.fillStyle = '#8d8a84'; x.fillRect(cx - w * .07, roadY - h * .2, w * .14, h * .2); for (const k of [-1, 0, 1]) x.fillRect(cx + k * w * .06 - w * .015, roadY - h * .27, w * .03, h * .27); x.fillStyle = '#3b3128'; x.fillRect(cx + w * .055, roadY - h * .07, w * .02, h * .07);
    x.fillStyle = '#e9e5da'; for (let i = 0; i < 6; i++) { const bx = tx - w * .1 + i * w * .035, bh = h * (.05 + (i % 3) * .015); x.fillRect(bx, roadY - bh, w * .028, bh); x.fillStyle = '#3d434c'; x.beginPath(); x.moveTo(bx - 3, roadY - bh); x.lineTo(bx + w * .014, roadY - bh - h * .03); x.lineTo(bx + w * .028 + 3, roadY - bh); x.fill(); x.fillStyle = '#e9e5da'; }
    x.font = `${Math.round(h * .022)}px Georgia`; x.fillStyle = '#f4e9d0'; x.fillText(corridor.castle.name, cx - w * .06, roadY - h * .29); x.fillText(corridor.town.name, tx - w * .1, roadY - h * .12);
    // the party: at the server's progress along the corridor (castle -> town or back)
    const along = alongNow(), p = S.snap.journey.progress, px = cx + (tx - cx) * along, py = roadY + h * .03;
    drawn = {progress: p, along};
    x.fillStyle = '#f0d9a8'; x.beginPath(); x.arc(px, py - h * .03, h * .012, 0, 7); x.fill(); x.fillRect(px - h * .008, py - h * .02, h * .016, h * .035);
    if (S.snap.journey.mode === 'mounted') { x.fillStyle = '#5a4030'; x.fillRect(px - h * .03, py - h * .005, h * .06, h * .022); }
    // people the server lets this player see (the encounter stands just ahead on the road)
    S.people.forEach((q, i) => { const ox = q.kind === 'encounter' ? px + (toTown() ? 1 : -1) * w * .05 : px + (i + 1) * w * .04 * (i % 2 ? -1 : 1); x.fillStyle = q.kind === 'encounter' ? '#a8b8c8' : '#b8a8c8'; x.beginPath(); x.arc(ox, py - h * .028, h * .01, 0, 7); x.fill(); x.fillRect(ox - h * .007, py - h * .019, h * .014, h * .03); x.fillStyle = '#f4e9d0'; x.font = `${Math.round(h * .016)}px Georgia`; x.fillText(q.label, ox - h * .02, py - h * .05 - (i % 2) * h * .02); });
    if (['rain', 'storm'].includes(S.snap.weather.condition)) { x.strokeStyle = 'rgba(210,220,235,.35)'; x.beginPath(); for (let i = 0; i < 180; i++) { const rx = (i * 97 + frames * 7) % w, ry = (i * 53 + frames * 19) % h; x.moveTo(rx, ry); x.lineTo(rx - 4, ry + 14); } x.stroke(); }
    if (['fog', 'snow'].includes(S.snap.weather.condition) || set === 'overcast') { x.fillStyle = `rgba(200,206,210,${S.snap.weather.condition === 'fog' ? .35 : .12})`; x.fillRect(0, 0, w, h); }
    if (dark) { x.fillStyle = `rgba(5,8,20,${dark})`; x.fillRect(0, 0, w, h); }
    if (++frames % 30 === 1) stamp(`Lane #27 vertical slice \u00b7 ${corridor.label} \u00b7 LAYERED 2D FALLBACK (${reason})`, `server: day ${S.snap.day} \u00b7 ${C.fractionalHour(S.snap).toFixed(2)} h ${S.snap.light.phase} \u00b7 ${S.snap.weather.condition} \u00b7 light ${set} \u00b7 progress ${(p * 100).toFixed(1)}% \u2192 ${S.snap.journey.destinationName ?? '?'}${S.ended ? ' (journey ended)' : ''} \u00b7 ${S.snap.journey.mode ?? 'foot'} \u00b7 build ${build}`);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  return {onRefresh: () => {}, info: () => ({view: '2d', reason, set: C.lightSet(S.snap.light.phase, S.snap.weather.condition), progress: drawn?.progress ?? null, along: drawn?.along ?? null, people: S.people.map(p => ({key: p.key, kind: p.kind, label: p.label})), ended: S.ended, condition: S.snap.weather.condition,
    scene: {day: S.snap.day, region: S.snap.journey?.region ?? null, condition: S.snap.weather.condition, source: S.snap.weatherSource ?? 'scene'}})}; // #27c: the 2D view reports its scene too
}
