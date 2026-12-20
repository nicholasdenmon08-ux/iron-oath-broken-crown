// Export the flagship settlement's ground layout (lanes, plaza, gardens, footprints, walls) for the Blender
// town-floor bake (tools/blender/ground.py). The fingerprint binds the bake to this exact layout; the client
// recomputes it and falls back to the painted ground when anything differs.
//   node scripts/westmark-ground-layout.mjs OUT.json [placeId]
import {writeFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {groundFingerprint} from '../baked-kit.js';

const [out, place = 'region-5-p0-c0-f0-city'] = process.argv.slice(2);
const w = seedWorld(600), me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === w.geography.places[place].region);
const v = settlementView(w, me.id, place), L = isoLayout(v, settlementMap(v));
const [c0, r0, c1, r1] = L.walls?.rect ?? [0, 0, L.cols, L.rows];
const grid = [];
for (let r = r0; r <= r1; r++) { let row = ''; for (let c = c0; c <= c1; c++) row += L.plazaAt(c, r) ? 'p' : L.roadAt(c, r) ? 'r' : '.'; grid.push(row); }
const data = {
  place, kingdom: L.style.kingdom, fingerprint: groundFingerprint(L), rect: [c0, r0, c1 + 1, r1 + 1], grid,
  gates: L.walls?.gates ?? [], buildings: L.buildings.map(b => ({kind: b.kind, tx: b.tx, ty: b.ty, tw: b.tw, th: b.th, door: b.door})),
  gardens: L.gardens, trees: L.trees.map(t => [t.c, t.r]), wallRect: L.walls?.rect ?? null,
  // the distinct curtain-wall run shapes (runs of one shape share a sprite) for tools/blender/hd.py --walls
  wallRuns: [...new Map((L.walls?.runs ?? []).map(run => { const rel = [+(run.b[0] - run.a[0]).toFixed(3), +(run.b[1] - run.a[1]).toFixed(3)]; return [rel + ':' + run.gate, {rel, gate: run.gate}]; })).values()],
  wallKind: L.walls?.kind ?? null, wallLow: !!L.walls?.low, towers: L.walls?.towers?.length ?? 0,
};
writeFileSync(out, JSON.stringify(data));
console.log(place, L.style.kingdom, 'fingerprint', data.fingerprint, 'rect', data.rect.join(','), 'lanes', grid.join('').split('r').length - 1, 'plaza', grid.join('').split('p').length - 1);
