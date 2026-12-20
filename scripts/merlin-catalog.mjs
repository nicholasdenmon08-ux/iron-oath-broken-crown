#!/usr/bin/env node
// Generates the asset manifest (assets/manifest.json) and the Merlin Studios production request queue
// (coordination/merlin-requests.json) from the regional style guides and the real flagship layout.
// Deterministic: re-running it on the same code produces the same files. Existing approval decisions in
// assets/manifest.json are preserved (Merlin or Nicholas edit those; this script never approves anything).
//
//   node scripts/merlin-catalog.mjs [--check]   (--check: fail if the committed files are out of date)
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView, publicKnowledge, SETTLEMENT_TYPES} from '../settlement-view.js';
import {explorationMap} from '../exploration.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout, HW, HH, ZU} from '../iso-layout.js';
import {STYLES, KINGDOMS, PROJECTION} from '../regional-styles.js';
import {validateManifest, sha256} from '../asset-manifest.js';

const root = new URL('..', import.meta.url).pathname;
const FLAGSHIP = {kingdom: 'Ashford', place: 'region-1-p0-c0-f0-city', note: 'Redwoodham: first city of Ashford\'s first province, treated as the capital until Nicholas confirms a canonical capital'};
const camera = {projection: PROJECTION.kind, yaw: PROJECTION.cameraYawDegrees, elevation: PROJECTION.cameraElevationDegrees, tile: [PROJECTION.tileWidth, PROJECTION.tileHeight], metresPerTile: PROJECTION.metresPerTile, pixelsPerMetreVertical: PROJECTION.pixelsPerMetreVertical};
const lighting = {direction: PROJECTION.light.from, litFace: PROJECTION.light.litFace, shadeFace: PROJECTION.light.shadeFace, castShadows: 'none in the art: the engine casts them', ambientOcclusion: 'soft contact darkening at wall bases is welcome', weather: 'neutral daylight; rain, snow, fog and season grading are applied by the engine'};
const transparency = 'PNG-32 or lossless WebP with straight alpha; no background, no halo, no baked ground shadow beyond 2 px contact AO';
const px = (cellsW, cellsD, metresH, res = 2) => ({width: Math.ceil((cellsW + cellsD + 2) * HW * res), height: Math.ceil(((cellsW + cellsD + 2) * HH + metresH * ZU + 20) * res)});

// Flagship layout from a fresh canonical world (geography and building identities are canonical; residents are not used).
const w = seedWorld(600); const viewer = Object.values(w.actors).find(a => a.regionId === 'region-1' && a.alive && a.age >= 18); explorationMap(w, viewer.id);
const view = settlementView(w, viewer.id, FLAGSHIP.place), map = settlementMap(view), L = isoLayout(view, map);
const known = publicKnowledge(w, viewer.id, w.geography.places[FLAGSHIP.place]);

const requests = [];
const push = r => requests.push({status: 'requested', estimatedCost: 'none authorised: generation spend needs Nicholas\'s approval', ...r});
for (const b of L.buildings) {
  const d = b.design, kind = b.kind, h = d.storeys * d.storeyH + 6;
  if (kind === 'market' || kind === 'well') continue; // covered by the worldwide stall and well families
  push({id: `building:Ashford:${FLAGSHIP.place}:${b.id}`, category: 'flagship benchmark building', dependsOn: [`component:Ashford:${kind}:kit`], kingdom: 'Ashford', style: STYLES.Ashford.summary,
    use: `${b.name} (${kind}) in ${view.place.name}` + (b.interactive ? ', interactive establishment' : ', household'), footprintCells: [b.tw, b.th], dimensions: px(b.tw, b.th, h),
    anchor: 'north corner of the footprint (tile tx, ty) at ground level, in pixels from the image top-left', depth: 'sorted by the footprint\'s south corner; must not paint outside the footprint at ground level',
    collision: `footprint ${b.tw} x ${b.th} cells; door at cell [${b.door}] on the south face`, design: {material: d.material, storeys: d.storeys, roof: d.roof, roofMaterial: d.roofMat, ridge: d.ridge, tower: d.tower, sign: d.sign, annex: d.annex, jetty: d.jetty},
    reference: ['docs/screenshots/graphics-011/iso-desktop-flagship.png (engine-painted interim)', 'docs/art-bible.md#ashford'], animation: kind === 'smithy' ? ['static', 'forge glow (engine)'] : ['static', 'chimney smoke (engine)'], priority: 'P1', note: 'Ashford capital is the artistic benchmark; worldwide kits outrank it so every settlement improves first'});
}
// ---- worldwide usage: generate every canonical settlement once and count what it actually needs -----------
// Priorities are measured, not guessed: a family used by 9,000 buildings across 2,832 settlements outranks one
// used by six. Requests are modular families (kits with controlled variation), never one per finished building.
const usage = new Map(), bump = (id, place, n = 1) => { const u = usage.get(id) ?? {instances: 0, settlements: new Set()}; u.instances += n; u.settlements.add(place); usage.set(id, u); };
for (const p of Object.values(w.geography.places)) {
  if (!SETTLEMENT_TYPES.includes(p.type)) continue;
  const v = settlementView(w, viewer.id, p.id), Lw = isoLayout(v, settlementMap(v)), k = Lw.style.kingdom;
  for (const b of Lw.buildings) bump(b.kind === 'market' ? `stall:${k}:kit` : b.kind === 'well' ? `well:${k}` : `component:${k}:${b.kind}:kit`, p.id, b.kind === 'market' ? 6 : 1);
  if (Lw.walls) { bump(`wall:${k}:${Lw.walls.kind}:kit`, p.id, Lw.walls.runs.length + Lw.walls.towers.length); }
  for (const t of Lw.trees) bump(`tree:${k}:${t.species}:*:${Lw.season === 'winter' ? 'winter' : '*'}`, p.id);
  if (Lw.boats.length) bump(`boat:${k}:kit`, p.id, Lw.boats.length);
  if (Lw.quays.length) bump(`terrain:${k}:quay`, p.id, Lw.quays.length);
  if (Lw.fields.some(f => f.pasture)) bump(`animal:all:${Lw.fields.find(f => f.pasture).stock}`, p.id);
  bump(`terrain:${k}:tileset`, p.id); bump(`figure:${k}:body-layers`, p.id);
}
const BUILDING_USE = {house: 'dwellings (cottages to townhouses)', hall: 'town halls, manor halls and cloisters', chapel: 'chapels, abbey churches and sanctuaries', smithy: 'smithies and armouries', stable: 'stables and guest houses', market: 'market stalls', tavern: 'taverns', library: 'libraries and scriptoria', keep: 'castle and royal keeps', barracks: 'barracks', mill: 'watermills', harbour: 'harbour warehouses with cranes'};
const ranked = [...usage.entries()].sort((a, b) => b[1].instances - a[1].instances);
const priorityOf = n => n >= 2000 ? 'P0' : n >= 400 ? 'P1' : n >= 60 ? 'P2' : 'P3';
for (const [id, u] of ranked) {
  const [family, k, kind] = id.split(':'), st = STYLES[k];
  const base = {id, kingdom: k === 'all' ? 'all' : k, style: st?.summary ?? 'shared across kingdoms', worldwideInstances: u.instances, settlementsUsing: u.settlements.size, priority: priorityOf(u.instances), reusable: u.settlements.size > 1};
  if (family === 'component') push({...base, category: 'modular building kit', use: `${BUILDING_USE[kind] ?? kind} in ${k}. Deliver at least 6 finished variants keyed building:${k}:${kind}:0..5 at the footprint sizes the layout uses; the engine picks one per building from its design seed and keeps the procedural art for any building whose footprint has no matching variant. (Part-based kit assembly is a later engine step.)`, footprintCells: '2-10 cells per side', dimensions: 'per part at 2x (128 px per tile width)', anchor: 'part origin documented per part', depth: 'assembled and depth-sorted by the engine', collision: 'from the layout, never the art', animation: ['static'], dependsOn: ['standard:camera-and-lighting', `terrain:${k}:tileset`]});
  else if (family === 'stall') push({...base, category: 'market stall kit', use: `market stalls in ${k} (awnings, counters, goods)`, footprintCells: [1.6, 1.1], dimensions: px(1.6, 1.1, 3), anchor: 'north corner', depth: 'south corner', collision: 'none (squares stay walkable)', animation: ['static'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'well') push({...base, category: 'prop', use: `wells and cisterns in ${k}`, footprintCells: [2.2, 2.2], dimensions: px(2.2, 2.2, 4), anchor: 'north corner', depth: 'south corner', collision: 'footprint', animation: ['static'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'wall') push({...base, category: 'defences kit', use: `${kind === 'curtain' ? 'curtain wall runs, gatehouse and towers' : kind === 'enclosure' ? 'low manor enclosure wall and gate posts' : 'monastery precinct wall and gate'} in ${k} (${st.defences})`, footprintCells: '3-cell runs, 2.4-cell towers', dimensions: px(3, 1, kind === 'curtain' ? 10 : 4), anchor: 'north corner', depth: 'south corner', collision: 'footprint', animation: ['intact', 'damaged (siege)', 'breached', 'rebuilt'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'tree') push({...base, category: 'vegetation', use: `${kind} in ${k}: 6 variants, each in spring, summer, autumn and winter`, footprintCells: [1, 1], dimensions: {width: 192, height: 300}, anchor: 'trunk base', depth: 'trunk base', collision: 'none', animation: ['static (engine sway)'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'boat') push({...base, category: 'vessels', use: `moored fishing boats in ${k} ports`, footprintCells: [3, 1], dimensions: {width: 240, height: 220}, anchor: 'waterline centre', depth: 'stern', collision: 'none', animation: ['moored (engine bob)'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'animal') push({...base, category: 'livestock', use: `${kind} grazing in pasture (provinces whose canonical resources include ${kind === 'horses' ? 'horses' : 'wool'})`, footprintCells: [.8, .4], dimensions: {width: 64, height: 48, perFrame: true}, anchor: 'feet centre', depth: 'feet', collision: 'none', animation: ['graze (4)', 'walk (6)'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'terrain') push({...base, category: 'terrain', use: kind === 'quay' ? `timber quays and mill races in ${k}` : `seamless ${k} ground: grass, lanes, cobbles, crops by season, river bank, snow overlay`, footprintCells: [8, 8], dimensions: {width: 1024, height: 512, seamless: true}, anchor: 'n/a (texture)', depth: 'ground', collision: 'none', animation: ['static'], dependsOn: ['standard:camera-and-lighting']});
  else if (family === 'figure') push({...base, category: 'character body layers', use: `inhabitants of ${k}: common, worker, merchant, guard, robe, noble, child and elder layers (clothing ${JSON.stringify(st.clothing.common)}); identity and age come from the character, not the art`, footprintCells: [.6, .6], dimensions: {width: 48, height: 92, perFrame: true}, anchor: 'feet centre', depth: 'feet', collision: 'none', animation: ['idle (2)', 'walk (8, mirrored)', 'talk (2)'], dependsOn: ['standard:camera-and-lighting']});
}
for (const k of KINGDOMS) push({id: `tent:${k}:kit`, kingdom: k, style: STYLES[k].summary, category: 'military camp kit', use: `siege and field camp tents, command pavilion, supply wagons and stakes in ${k} heraldry; shown only where the simulation has a siege`, worldwideInstances: 'dynamic (sieges)', settlementsUsing: 'regional seats under siege', priority: 'P2', reusable: true, footprintCells: [2, 1.4], dimensions: {width: 192, height: 180}, anchor: 'ground centre', depth: 'front edge', collision: 'none', animation: ['static', 'struck'], dependsOn: ['standard:camera-and-lighting']});
for (const [id, use] of [['unit:*:levy', 'levy infantry'], ['unit:*:cavalry', 'mounted knights and horses'], ['unit:*:caravan', 'merchant caravan with carts'], ['unit:*:ship', 'river and sea ships'], ['unit:*:siege', 'siege engines and camp tents'], ['interior:*:tavern', 'tavern interior set and furniture'], ['interior:*:library', 'library interior set'], ['item:*:equipment', 'equipment icons and paper-doll layers']])
  push({id, category: id.split(':')[0], kingdom: 'all (regional variants)', style: 'per kingdom', use, footprintCells: 'per item', dimensions: 'per item', anchor: 'per item', depth: 'per item', collision: 'from simulation', animation: ['idle', 'move', 'act'], priority: 'P3'});

// Catalogue-wide art direction (Nicholas, 2026-12-20): one reference-only master and an ordered batch plan for all
// requests. Each request carries its batch and the shared reference; the image itself lives only in the private
// mailbox and Merlin's incoming folder (never in this public repository, never shipped as game art).
const direction = existsSync(root + 'coordination/art-direction-catalogue.json') ? JSON.parse(readFileSync(root + 'coordination/art-direction-catalogue.json', 'utf8')) : null;
const batchOf = new Map((direction?.batches ?? []).flatMap(b => b.requests.map(r => [r.id, {batch: b.order, theme: b.theme}])));
if (direction) for (const r of requests) {
  const b = batchOf.get(r.id);
  r.artDirection = {reference: 'Iron_Oath_Cinematic_Master_Dark.jpg', sha256: direction.reference.sha256, role: 'reference-only', batch: b?.batch ?? null, batchTheme: b?.theme ?? null, adapt: 'per-kingdom materials, climate and architecture'};
  r.reference = ['art-direction: Iron_Oath_Cinematic_Master_Dark.jpg sha256 ' + direction.reference.sha256 + ' (reference only; Merlin asset ' + direction.reference.merlinAssetId + ')', ...(r.reference ?? [])];
}
const queue = {version: 1, owner: 'Merlin Studios (asset pipeline) with Rowan', generatedBy: 'scripts/merlin-catalog.mjs', flagship: FLAGSHIP, publicFacts: {kingdom: known.kingdom, landmarks: known.landmarks.map(l => l.name), specialisations: known.specialisations},
  standard: {camera, lighting, transparency, delivery: PROJECTION.delivery, ...(direction ? {artDirection: {...direction.reference, layoutReference: 'Iron_Oath_Visual_Benchmark.jpg (mailbox commit 1aedd7a; layout only)', scope: direction.scope, production: direction.production, batches: direction.batches.length}} : {}), naming: 'id is the stable asset key used by the renderer; file names are free, the manifest maps key to file', approval: 'Merlin marks pending; Nicholas approves; only approved entries enter the game'},
  expenses: 'No paid generation is authorised. Requests that need paid generation must be flagged to Nicholas before work starts.', requests};

// Manifest: preserve approval decisions already recorded; add interim engine-painted entries and the CC0 placeholders.
const manPath = root + 'assets/manifest.json', old = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : {entries: []};
const keep = new Map(old.entries.filter(e => e.approval?.status !== 'interim' && e.provenance?.method !== 'cc0-pack').map(e => [e.id, e]));
const kenney = f => ({sha256: sha256(readFileSync(root + 'assets/kenney/' + f))});
const entries = [
  {id: 'sheet:all:kenney-tiny-town', category: 'placeholder tile sheet', use: 'legacy interior fallback only; not used by the isometric town', kingdom: 'all', provenance: {method: 'cc0-pack', author: 'Kenney (kenney.nl)', url: 'https://kenney.nl/assets/tiny-town'}, licence: {name: 'CC0 1.0', commercialUse: true, attribution: 'not required'}, approval: {status: 'approved', by: 'licence (CC0)', date: '2026-12-18', note: 'placeholder; not the final visual identity'}, version: '1.1', perspective: 'top-down pixel art', format: 'png', ...kenney('tiny-town.png'), path: 'assets/kenney/tiny-town.png'},
  {id: 'sheet:all:kenney-tiny-dungeon', category: 'placeholder tile sheet', use: 'tavern and library interiors until interior art exists', kingdom: 'all', provenance: {method: 'cc0-pack', author: 'Kenney (kenney.nl)', url: 'https://kenney.nl/assets/tiny-dungeon'}, licence: {name: 'CC0 1.0', commercialUse: true, attribution: 'not required'}, approval: {status: 'approved', by: 'licence (CC0)', date: '2026-12-18', note: 'placeholder; not the final visual identity'}, version: '1.0', perspective: 'top-down pixel art', format: 'png', ...kenney('tiny-dungeon.png'), path: 'assets/kenney/tiny-dungeon.png'},
];
for (const family of ['building', 'stall', 'well', 'wall', 'tree', 'prop', 'figure', 'terrain']) for (const k of KINGDOMS)
  entries.push({id: `${family}:${k}:engine-painted`, category: family, use: `interim art for every ${family} key in ${k} that has no approved production asset`, kingdom: k, style: STYLES[k].summary, provenance: {method: 'procedural', author: 'iso-painter.js (project code)', generator: 'Canvas 2D at runtime'}, licence: {name: 'project code', commercialUse: true, attribution: 'none'}, approval: {status: 'interim', note: 'functional prototype awaiting Nicholas\'s artistic approval'}, version: '1', perspective: PROJECTION.kind, format: 'runtime canvas', camera, lighting});
const manifest = {version: 1, note: 'Machine-readable record of every rendered component family and production asset. Only approved entries with a file replace engine art (see asset-manifest.js).', projection: PROJECTION, entries: [...entries, ...keep.values()]};
const problems = validateManifest(manifest); if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

// ---- coverage report: what exists, what is missing, what the procedural fallback covers ------------------
const approved = new Set(manifest.entries.filter(e => e.approval?.status === 'approved' && e.file).map(e => e.id));
const familyApproved = id => [...approved].some(a => a.startsWith(id.replace(/:kit$|:\*.*$/, '')));
const coverage = {version: 1, generatedBy: 'scripts/merlin-catalog.mjs', settlements: 2832, kingdoms: KINGDOMS,
  summary: {families: requests.length, approvedProductionAssets: approved.size, proceduralFallback: requests.filter(r => !familyApproved(r.id)).length, reusableFamilies: requests.filter(r => r.reusable).length, P0: requests.filter(r => r.priority === 'P0').length, P1: requests.filter(r => r.priority === 'P1').length, P2: requests.filter(r => r.priority === 'P2').length, P3: requests.filter(r => r.priority === 'P3').length},
  families: requests.map(r => ({id: r.id, kingdom: r.kingdom, category: r.category, priority: r.priority, worldwideInstances: r.worldwideInstances, settlementsUsing: r.settlementsUsing, approved: familyApproved(r.id), fallback: familyApproved(r.id) ? null : 'iso-painter.js (painterly procedural)', dependsOn: r.dependsOn ?? []}))};
const md = ['# Asset coverage report', '', 'Generated by `node scripts/merlin-catalog.mjs` from all 2,832 canonical settlements. Do not edit by hand.', '',
  `- Families requested from Merlin: ${coverage.summary.families} (modular kits with controlled variation, not one request per building)`,
  `- Approved production assets in the game: ${coverage.summary.approvedProductionAssets}`,
  `- Families drawn by the procedural fallback: ${coverage.summary.proceduralFallback}`,
  `- Families reused by more than one settlement: ${coverage.summary.reusableFamilies}`,
  `- Priorities: P0 ${coverage.summary.P0}, P1 ${coverage.summary.P1}, P2 ${coverage.summary.P2}, P3 ${coverage.summary.P3} (P0 = used 2,000+ times worldwide)`,
  '', 'No paid generation is authorised. Every family below renders today through the painterly procedural renderer; an approved Merlin asset replaces it by key with no code change.', '',
  '## Highest-impact families', '', '| Priority | Family | Kingdom | Instances worldwide | Settlements | Approved |', '|---|---|---|---|---|---|',
  ...coverage.families.filter(f => typeof f.worldwideInstances === 'number').slice(0, 40).map(f => `| ${f.priority} | \`${f.id}\` | ${f.kingdom} | ${f.worldwideInstances.toLocaleString('en')} | ${f.settlementsUsing.toLocaleString('en')} | ${f.approved ? 'yes' : 'no (fallback)'} |`),
  '', '## Region-specific requirements', '', ...KINGDOMS.map(k => `- **${k}**: ${STYLES[k].summary} Defences: ${STYLES[k].defences}.`),
  '', '## Dependencies', '', '1. `standard:camera-and-lighting` (docs/art-direction.md): camera, light direction, transparency and scale. Every family depends on it.', '2. Terrain tilesets per kingdom, before building kits (kits are judged against their ground).', '3. Building kits before the Ashford flagship benchmark buildings, which are assembled from the Ashford kits.', ''].join('\n');
const out = [[manPath, manifest], [root + 'coordination/merlin-requests.json', queue], [root + 'coordination/asset-coverage.json', coverage]];
const mdPath = root + 'docs/asset-coverage.md';
if (process.argv.includes('--check')) { const stale = out.filter(([p, v]) => !existsSync(p) || readFileSync(p, 'utf8') !== JSON.stringify(v, null, 1) + '\n'); if (stale.length) { console.error('out of date: ' + stale.map(([p]) => p).join(', ')); process.exit(1); } console.log('up to date'); }
else { for (const [p, v] of out) writeFileSync(p, JSON.stringify(v, null, 1) + '\n'); writeFileSync(mdPath, md); console.log(`manifest: ${manifest.entries.length} entries; requests: ${requests.length} (${requests.filter(r => r.priority === 'P0').length} P0)`); }
