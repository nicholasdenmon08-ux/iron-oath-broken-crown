#!/usr/bin/env node
// Pilot #10 (Castle Delmont map-to-ground), step 1: export the canonical source data for one location, READ ONLY.
// Nothing here writes to a world: a world is seeded in memory (as scripts/westmark-ground-layout.mjs does) and read.
//   node scripts/pilot10/export-castle-source.mjs OUT.json [placeId]
// Output: the place record and IDs, its atlas coordinates, canonical elevation and relief around it (atlas-terrain,
// atlas-dem; the same samplers /travel/scene uses), the settlement footprint (iso-layout: curtain rect, gates, towers,
// buildings with doors, lanes), the roads that leave it (travel-network planRoute to its neighbours, foot), the interior
// IDs that exist there (settlement-interiors), the Delmont arms, and a fingerprint so a model can be bound to this data.
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {seedWorld} from '../../world.js';
import {settlementView} from '../../settlement-view.js';
import {settlementMap} from '../../settlement-map.js';
import {isoLayout} from '../../iso-layout.js';
import {groundFingerprint} from '../../baked-kit.js';
import {elevation, terrainAt} from '../../atlas-terrain.js';
import {reliefHeight} from '../../atlas-dem.js';
import {planRoute, routePoints} from '../../travel-network.js';
import {townBuildings} from '../../npc-schedule.js';
import {heraldryOf} from '../../appearance.js';
import {INTERIOR_KINDS} from '../../settlement-interiors.js';

const [out, place = 'region-5-p0-c0-f0-fort', town = 'region-5-p0-c0-f0-city'] = process.argv.slice(2);
if (!out) { console.error('usage: export-castle-source.mjs OUT.json [placeId] [neighbourPlaceId]'); process.exit(2); }
const TILE_M = 1.5; // docs/westmark-baked-kit.md: one settlement tile is 1.5 m
const w = seedWorld(600), P = w.geography.places[place];
if (!P) throw Error('unknown place ' + place);
const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === P.region);
const v = settlementView(w, me.id, place), L = isoLayout(v, settlementMap(v));
const r6 = x => Math.round(x * 1e6) / 1e6;
// canonical heights on a grid centred on the place (atlas units; the same functions as travel-scene groundSamples)
const N = 33, STEP = 1;
const grid = {origin: [r6(P.x - (N - 1) / 2 * STEP), r6(P.y - (N - 1) / 2 * STEP)], step: STEP, cols: N, rows: N, elevation: [], relief: []};
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = grid.origin[0] + i * STEP, y = grid.origin[1] + j * STEP; grid.elevation.push(r6(elevation(x, y))); grid.relief.push(r6(reliefHeight(x, y))); }
const roads = [];
for (const to of [town]) {
  for (const mode of ['foot']) { try { const plan = planRoute(w, place, to, {mode}); roads.push({from: place, to, toName: w.geography.places[to]?.name, mode, days: plan.days, points: routePoints(w, plan.route ?? plan).map(p => Array.isArray(p) ? p.map(r6) : [r6(p.x), r6(p.y)])}); } catch (e) { roads.push({from: place, to, mode, error: String(e.message)}); } }
}
const B = townBuildings(w, P), interiors = Object.values(B).filter(b => b && typeof b === 'object' && b.id && INTERIOR_KINDS.includes(b.kind)).map(b => ({id: b.id, kind: b.kind, name: b.name}));
const lord = w.actors[P.owner], arms = lord ? heraldryOf(w, lord) : null;
const footprint = {
  tileMetres: TILE_M, rect: L.walls?.rect ?? null, wallKind: L.walls?.kind ?? null, gates: L.walls?.gates ?? [], towers: L.walls?.towers ?? [],
  wallPoly: L.walls?.poly ?? null, buildings: L.buildings.map(b => ({id: b.id ?? null, kind: b.kind, tx: b.tx, ty: b.ty, tw: b.tw, th: b.th, door: b.door, height: b.height ?? null})),
  lanes: (() => { const [c0, r0, c1, r1] = L.walls?.rect ?? [0, 0, L.cols, L.rows], g = []; for (let r = r0; r <= r1; r++) { let row = ''; for (let c = c0; c <= c1; c++) row += L.plazaAt(c, r) ? 'p' : L.roadAt(c, r) ? 'r' : '.'; g.push(row); } return {origin: [c0, r0], rows: g}; })(),
  groundFingerprint: groundFingerprint(L), kingdom: L.style.kingdom,
};
const data = {
  pilot: 10, readOnly: true, note: 'Exported from a world seeded in memory (seedWorld(600)); canonical generators only. Nothing was written to any world, save or map.',
  place: {id: place, name: P.name, type: P.type, region: P.region, parent: P.parent ?? null, owner: P.owner ?? null, x: r6(P.x), y: r6(P.y)},
  atlas: {elevationAtPlace: r6(elevation(P.x, P.y)), reliefAtPlace: r6(reliefHeight(P.x, P.y)), terrain: terrainAt(P.x, P.y), grid},
  roads, interiors, footprint,
  arms: arms ? {house: arms.house ?? null, field: arms.field, other: arms.other ?? null, division: arms.division, charge: arms.charge, of: lord?.name ?? null} : null,
};
data.fingerprint = createHash('sha256').update(JSON.stringify({place: data.place, footprint: data.footprint, roads: data.roads, grid: data.atlas.grid})).digest('hex').slice(0, 16);
writeFileSync(out, JSON.stringify(data, null, 1));
console.log(place, P.name, 'at', data.place.x, data.place.y, 'elev', data.atlas.elevationAtPlace, 'gates', JSON.stringify(footprint.gates), 'interiors', interiors.map(i => i.kind + ':' + i.id).join(' '), 'fingerprint', data.fingerprint);
