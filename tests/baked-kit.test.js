// Baked 2.5D architecture kit (tools/blender/kit.py): manifest schema, files, flagship coverage and the
// isometric scene's fallback to canvas painting whenever the manifest or a sprite is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync, readdirSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {validateBakedManifest, bakedBuilding, bakedTree, bakedNeeds, bakedMeta, bakedTextureKey, bakedShadowKey, bakedUrl, bakedSeason, groundFingerprint, bakedGround, bakedGroundKey, bakedWall, bakedTower, bakedTiles, bakedTileKey, TILE_KINDS, BAKED_LICENCE, BAKED_APPROVAL, bakedLightSet, bakedLightView} from '../baked-kit.js';

const DIR = new URL('../assets/baked/westmark/', import.meta.url);
const manifest = () => JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8'));
const FLAGSHIP = 'region-5-p0-c0-f0-city'; // Westmark's seat (settlement-profile CAPITAL)
// The HD (Cycles) flagship bake lands in rounds (Mac or the RunPod render runner); its checks run once it is in the manifest.
const HD = manifest().sprites.some(s => s.quality === 'hd'), GROUND = !!manifest().grounds?.length;
const pendingHD = !HD && 'HD flagship bake not merged yet', pendingGround = !GROUND && 'baked town floor not merged yet';
const pendingTiles = !manifest().tiles?.Westmark && 'Westmark ground tiles not baked yet';
let cached;
function world() {
  if (cached) return cached;
  const w = seedWorld(600), me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-5');
  const layout = id => { const v = settlementView(w, me.id, id), m = settlementMap(v); return {v, m, L: isoLayout(v, m)}; };
  return cached = {w, me, layout};
}
// The game's footprints per kind, read from real layouts rather than restated.
function footprints() {
  const {w, layout} = world(), out = {};
  for (const p of Object.values(w.geography.places).filter(p => p.region === 'region-5' && ['city', 'fortress', 'village', 'fiefdom'].includes(p.type)).slice(0, 40))
    for (const b of layout(p.id).L.buildings) out[b.kind] ??= [b.tw, b.th];
  return out;
}

test('baked manifest: schema, projection, licence and pending approval on every sprite', () => {
  const m = manifest(), fp = footprints();
  assert.deepEqual(validateBakedManifest(m, {footprintOf: k => fp[k] ?? null}), []);
  assert.ok(m.sprites.length >= 60, 'a full kit: ' + m.sprites.length);
  for (const s of m.sprites) { assert.equal(s.licence, BAKED_LICENCE); assert.equal(s.approval, BAKED_APPROVAL); assert.notEqual(s.approval, 'approved'); }
  // the validator really refuses bad entries
  const bad = structuredClone(m.sprites[0]);
  assert.ok(validateBakedManifest({...m, sprites: [{...bad, approval: 'approved'}]}).some(e => /approval/.test(e)));
  assert.ok(validateBakedManifest({...m, sprites: [{...bad, anchor: [-1, 5]}]}).some(e => /anchor/.test(e)));
  assert.ok(validateBakedManifest({...m, sprites: [bad, bad]}).some(e => /duplicate/.test(e)));
  assert.ok(validateBakedManifest({...m, sprites: [{...bad, licence: 'CC0'}]}).some(e => /licence/.test(e)));
  const house = m.sprites.find(s => s.kind === 'house');
  assert.ok(validateBakedManifest({...m, sprites: [{...house, footprint: [5, 4]}]}, {footprintOf: k => fp[k]}).some(e => /footprint/.test(e)));
  assert.ok(validateBakedManifest({...m, sprites: [{...house, collision: [[0, 0], [9, 0], [9, 9]]}]}).some(e => /collision/.test(e)));
  assert.deepEqual(validateBakedManifest(null), ['manifest has no sprites']);
});

const webpSize = buf => {
  const chunk = buf.toString('latin1', 12, 16);
  return chunk === 'VP8X' ? [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)] : chunk === 'VP8L' ? [1 + (buf.readUInt32LE(21) & 0x3fff), 1 + ((buf.readUInt32LE(21) >> 14) & 0x3fff)] : [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
};
test('baked sprites: every file (2x colour, 1x mobile, shadow layer) is a WebP of the declared size, nothing unlisted, within the 40 MB settlement budget', () => {
  const lit = s => Object.values(s.lights ?? {}).flatMap(l => [l.file, l.mobile?.file, l.shadow?.file].filter(Boolean));
  const m = manifest(), listed = new Set([...m.sprites.flatMap(s => [s.file, s.mobile?.file, s.shadow?.file, ...lit(s)].filter(Boolean)), ...(m.grounds ?? []).flatMap(g => ['summer', 'winter'].flatMap(se => [g[se].file, g[se].mobile.file])), ...Object.values(m.tiles ?? {}).flatMap(t => ['summer', 'winter'].flatMap(se => Object.values(t[se] ?? {})))]);
  let total = 0;
  for (const s of m.sprites) {
    for (const [f, size] of [[s.mobile?.file, s.mobile?.size], [s.shadow?.file, s.shadow?.size], ...Object.values(s.lights ?? {}).flatMap(l => [[l.file, l.size], [l.mobile?.file, l.mobile?.size], [l.shadow?.file, l.shadow?.size]])]) if (f) {
      const buf = readFileSync(new URL(f, DIR)); total += buf.length;
      assert.equal(buf.toString('latin1', 8, 12), 'WEBP', f); assert.deepEqual(webpSize(buf), size, f + ' dimensions');
      assert.ok(size[0] <= 4096 && size[1] <= 4096, f + ' fits an atlas page');
    }
    const buf = readFileSync(new URL(s.file, DIR)); total += buf.length;
    assert.equal(buf.toString('latin1', 0, 4), 'RIFF', s.file); assert.equal(buf.toString('latin1', 8, 12), 'WEBP', s.file);
    const chunk = buf.toString('latin1', 12, 16);
    const [w, h] = chunk === 'VP8X' ? [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)] : chunk === 'VP8L' ? [1 + (buf.readUInt32LE(21) & 0x3fff), 1 + ((buf.readUInt32LE(21) >> 14) & 0x3fff)] : [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    assert.deepEqual([w, h], s.size, s.file + ' dimensions');
  }
  for (const f of readdirSync(DIR)) if (f.endsWith('.webp')) assert.ok(listed.has(f), f + ' is listed in the manifest');
  total += statSync(new URL('manifest.json', DIR)).size;
  assert.ok(total < 40 * 1024 * 1024, 'baked assets ' + (total / 1048576).toFixed(2) + ' MB');
  if (!HD) return;
  // the HD flagship set: every Westmark building ships a 1x mobile variant and a separate shadow layer
  for (const s of m.sprites.filter(s => s.style === 'Westmark' && s.category === 'building')) { assert.ok(s.mobile, s.key + ' mobile'); assert.ok(s.shadow, s.key + ' shadow'); assert.equal(s.quality, 'hd', s.key); }
});

test('baked 1x/2x delivery and shadow layers: phones get the 1x file, shadows are their own texture, the validator guards both', {skip: pendingHD}, () => {
  const m = manifest(), s = m.sprites.find(s => s.mobile && s.shadow && s.category === 'building');
  assert.ok(s, 'an HD building with mobile and shadow layers');
  const desk = bakedMeta(s), phone = bakedMeta(s, true);
  assert.equal(desk.res, 2); assert.equal(phone.res, 1); assert.notEqual(desk.key, phone.key);
  assert.deepEqual(phone.anchor, desk.anchor, 'same world placement at either resolution');
  assert.deepEqual(phone.canvas, {width: s.mobile.size[0], height: s.mobile.size[1]});
  assert.ok(Math.abs(phone.hit[3][0] * 2 - desk.hit[3][0]) < 1.5, 'hit polygon scaled to the 1x texture');
  assert.match(bakedUrl(m, s, true), /@1x\.webp\?v=/); assert.doesNotMatch(bakedUrl(m, s), /@1x/);
  assert.equal(desk.shadow.key, bakedShadowKey(s)); assert.deepEqual(desk.shadow.anchor, s.shadow.anchor);
  assert.ok(validateBakedManifest({...m, sprites: [{...s, mobile: {...s.mobile, size: [s.size[0], s.size[1]]}}]}).some(e => /mobile/.test(e)));
  assert.ok(validateBakedManifest({...m, sprites: [{...s, shadow: {...s.shadow, file: 'x.webp'}}]}).some(e => /shadow/.test(e)));
  assert.ok(validateBakedManifest({...m, sprites: [{...s, shadow: {...s.shadow, anchor: [-5 * s.shadow.size[0], 0]}}]}).some(e => /shadow/.test(e)));
});

test('flagship Westmark seat: every building kind the kit covers is baked at its exact footprint, in summer and winter', () => {
  const m = manifest(), {L} = world().layout(FLAGSHIP);
  assert.equal(L.style.kingdom, 'Westmark');
  const kinds = new Set(m.sprites.filter(s => s.style === 'Westmark').map(s => s.kind));
  for (const kind of ['house', 'tavern', 'smithy', 'chapel', 'hall', 'keep', 'stable', 'mill', 'harbour']) assert.ok(kinds.has(kind), kind + ' baked');
  let baked = 0;
  for (const b of L.buildings.filter(b => kinds.has(b.kind))) {
    for (const season of ['summer', 'winter']) {
      const s = bakedBuilding(m, 'Westmark', b, season, 'clear'); assert.ok(s, b.id + ' ' + season);
      assert.deepEqual(s.footprint, [b.tw, b.th]); assert.equal(s.season, season);
      assert.deepEqual(s.door.map((v, i) => v + [b.tx, b.ty][i]), b.door, b.id + ' door cell matches the walk graph');
    }
    baked++;
  }
  assert.ok(baked >= 20, 'baked buildings in the seat: ' + baked);
  // variants follow the design seed (stable), and houses are not all one sprite
  const houses = L.buildings.filter(b => b.kind === 'house').map(b => bakedBuilding(m, 'Westmark', b, 'summer', 'clear').key);
  assert.ok(new Set(houses).size >= 4, 'house variants used: ' + new Set(houses).size);
  assert.deepEqual(houses, L.buildings.filter(b => b.kind === 'house').map(b => bakedBuilding(m, 'Westmark', b, 'summer', 'clear').key));
  assert.equal(bakedSeason('spring', 'snow'), 'winter'); assert.equal(bakedSeason('autumn', 'rain'), 'autumn'); assert.equal(bakedSeason('spring', 'clear'), 'summer');
  assert.ok(bakedTree(m, 'Westmark', {species: 'pine', variant: 4}, 'autumn', 'clear')?.key.startsWith('baked:any:pine:'), 'pines keep their summer needles in autumn');
  const needs = bakedNeeds(m, L, 'clear'); assert.ok(needs.length > 10 && needs.every(s => s.season !== 'winter'));
  // other kingdoms never load the kit; unknown kinds fall back
  const other = Object.values(world().w.geography.places).find(p => p.region === 'region-0' && p.type === 'city');
  assert.deepEqual(bakedNeeds(m, world().layout(other.id).L, 'clear'), []);
  const ashford = Object.values(world().w.geography.places).find(p => p.region === 'region-1' && p.type === 'village'), AL = world().layout(ashford.id).L;
  assert.equal(AL.style.kingdom, 'Ashford');
  assert.ok(AL.buildings.filter(b => b.kind === 'house').every(b => bakedBuilding(m, 'Ashford', b, AL.season, 'clear')?.style === 'Ashford'), 'Ashford villages use the Ashford variants of the kit');
  assert.equal(bakedBuilding(m, 'Westmark', {kind: 'library', tw: 8, th: 6, design: {seed: 1}}, 'summer')?.kind, 'library', 'the library is baked (round 3)');
  assert.equal(bakedBuilding(m, 'Westmark', {kind: 'barracks', tw: 9, th: 5, design: {seed: 1}}, 'summer'), null, 'kinds the kit lacks fall back to painting');
  assert.equal(bakedBuilding(m, 'Westmark', {kind: 'house', tw: 5, th: 4, design: {seed: 1}}, 'summer'), null, 'never stretched onto another footprint');
  assert.equal(bakedBuilding(null, 'Westmark', L.buildings[0], 'summer'), null);
});

// A headless stand-in for Phaser and the 2D canvas: records which textures the scene draws.
function fakeScene(loaded) {
  const any = new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any, apply: () => any, set: () => true});
  globalThis.document ??= {createElement: () => ({width: 1, height: 1, getContext: () => any})};
  const have = new Set(loaded), drawn = [], hits = [];
  const image = (x, y, key) => { drawn.push(key); const p = new Proxy({}, {get: (t, k) => k === 'setInteractive' ? (o => { hits.push([key, o.hitArea]); return p; }) : typeof k === 'string' && (k === 'on' || k.startsWith('set')) ? (() => p) : k in t ? t[k] : any, set: (t, k, v) => { t[k] = v; return true; }}); return p; };
  const add = new Proxy({}, {get: (t, k) => k === 'image' ? image : () => any});
  const textures = {exists: k => have.has(k), addCanvas: k => have.add(k), remove: k => have.delete(k), get: () => ({getSourceImage: () => ({width: 1, height: 1})})};
  const s = new Proxy({add, textures}, {get: (t, k) => t[k] ?? any, set: (t, k, v) => { t[k] = v; return true; }});
  return {s, drawn, hits, any};
}

test('iso-town draws baked sprites only when they loaded, and paints the canvas fallback otherwise', async () => {
  const {buildIsoTown} = await import('../iso-town.js');
  const m = manifest(), {v, m: map, L} = world().layout(FLAGSHIP);
  const run = (baked, loaded, res = 1.5) => {
    const {s, drawn, hits, any} = fakeScene(loaded);
    const env = {PH: new Proxy({Geom: {Polygon: function (pts) { this.points = pts; }, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: v, me: null, present: [], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any,
      chimneySmoke: () => any, hearthFire: () => any, walkPath: () => null, res, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked, condition: 'clear'};
    buildIsoTown(s, env);
    return {drawn, hits, stats: {...globalThis.__ioBaked}};
  };
  // no manifest (fetch failed or another kingdom): everything painted, nothing baked
  const none = run(null, []);
  assert.equal(none.drawn.filter(k => k.startsWith('bk:')).length, 0);
  assert.ok(none.drawn.some(k => k.startsWith('iso-b:')) && none.stats.sprites === 0);
  // manifest present but sprites failed to load: same canvas fallback
  const failed = run(m, []);
  assert.equal(failed.drawn.filter(k => k.startsWith('bk:')).length, 0);
  assert.equal(failed.drawn.filter(k => k.startsWith('iso-b:')).length, none.drawn.filter(k => k.startsWith('iso-b:')).length);
  // sprites loaded: baked keys drawn, painted buildings only for kinds the kit lacks, silhouettes as hit areas
  const keys = bakedNeeds(m, L, 'clear').map(s => bakedTextureKey(s));
  const ok = run(m, keys);
  assert.ok(ok.drawn.filter(k => k.startsWith('bk:')).length >= 20, 'baked draws: ' + ok.drawn.filter(k => k.startsWith('bk:')).length);
  const kinds = new Set(m.sprites.filter(s => s.style === 'Westmark').map(s => s.kind));
  assert.equal(ok.drawn.filter(k => k.startsWith('iso-b:')).length, L.buildings.filter(b => !['market', 'well'].includes(b.kind) && !kinds.has(b.kind)).length);
  const tavern = L.buildings.find(b => b.kind === 'tavern' && b.interactive) ?? L.buildings.find(b => b.interactive && kinds.has(b.kind));
  const sp = bakedBuilding(m, 'Westmark', tavern, L.season, 'clear');
  assert.ok(ok.hits.some(([key, area]) => key === bakedTextureKey(sp) && area.points.length === sp.hit.flat().length), 'interactive baked building uses its silhouette as the hit area');
  // a partial load (one sprite missing) paints just that building
  const partial = run(m, keys.filter(k => k !== bakedTextureKey(sp)));
  assert.ok(partial.drawn.includes('iso-b:' + v.place.id + ':' + L.season + ':' + tavern.id));
  const meta = bakedMeta(sp); assert.deepEqual(meta.anchor, sp.anchor.map(x => x / 2)); assert.equal(meta.res, 2);
  if (!HD) return;
  // phones (res 1) draw the 1x files instead of the 2x ones
  const phoneKeys = bakedNeeds(m, L, 'clear').map(s => bakedTextureKey(s, true));
  const phone = run(m, phoneKeys, 1);
  assert.ok(phone.drawn.filter(k => k.startsWith('bk1:')).length >= 20, 'phone 1x draws'); assert.equal(phone.drawn.filter(k => k.startsWith('bk:')).length, 0);
  // baked shadow layers are drawn as their own sprites once loaded, never otherwise
  assert.equal(ok.drawn.filter(k => k.startsWith('bks:')).length, 0);
  const shadowKeys = bakedNeeds(m, L, 'clear').filter(s => s.shadow).map(bakedShadowKey);
  const shaded = run(m, [...keys, ...shadowKeys]);
  assert.ok(shaded.drawn.filter(k => k.startsWith('bks:')).length >= 20, 'shadow sprites: ' + shaded.drawn.filter(k => k.startsWith('bks:')).length);
  assert.equal(shaded.stats.shadows, shaded.drawn.filter(k => k.startsWith('bks:')).length);
});

test('flagship town floor and curtain walls: bound to the exact layout, 1x/half files within budget, walls match every run shape', {skip: pendingGround}, () => {
  const m = manifest(), {L, v} = world().layout(FLAGSHIP);
  const g = bakedGround(m, L, FLAGSHIP, 'summer', 'clear');
  assert.ok(g, 'the flagship has a baked floor for its current layout');
  assert.equal(g.fingerprint, groundFingerprint(L)); assert.equal(groundFingerprint(L), groundFingerprint(world().layout(FLAGSHIP).L), 'fingerprint is stable');
  assert.equal(bakedGround(m, L, FLAGSHIP, 'winter', 'clear').season, 'winter'); assert.equal(bakedGround(m, L, FLAGSHIP, 'summer', 'snow').season, 'winter');
  for (const season of ['summer', 'winter']) { const lay = g[season]; for (const f of [lay, lay.mobile]) { const buf = readFileSync(new URL(f.file, DIR)); assert.deepEqual(webpSize(buf), f.size, f.file); assert.ok(f.size[0] <= 4096 && f.size[1] <= 4096); } }
  // any layout change (a building moved by one cell) invalidates the floor: the painted ground is used
  const moved = {...L, buildings: L.buildings.map((b, i) => i ? b : {...b, tx: b.tx + 1})};
  assert.notEqual(groundFingerprint(moved), g.fingerprint); assert.equal(bakedGround(m, moved, FLAGSHIP, 'summer', 'clear'), null);
  assert.equal(bakedGround(m, L, 'region-5-p0-c1-f0-village', 'summer', 'clear'), null, 'only the place it was baked for');
  assert.ok(validateBakedManifest({...m, grounds: [{...m.grounds[0], fingerprint: 'nope'}]}).some(e => /fingerprint/.test(e)));
  assert.ok(validateBakedManifest({...m, grounds: [{...m.grounds[0], approval: 'approved'}]}).some(e => /approval/.test(e)));
  // every curtain-wall run of the seat has a baked sprite of its exact shape, plus the drum tower
  for (const run of L.walls.runs) { const rel = [+(run.b[0] - run.a[0]).toFixed(3), +(run.b[1] - run.a[1]).toFixed(3)], s = bakedWall(m, 'Westmark', rel, run.gate, 'summer', 'clear'); assert.ok(s, 'wall ' + rel + ' gate ' + run.gate); assert.ok(s.shadow && s.mobile); }
  assert.ok(bakedTower(m, 'Westmark', 'winter', 'clear')?.shadow);
});

test('iso-town lays the baked floor under every shadow and keeps engine shadows on top of it', {skip: pendingGround}, async () => {
  const {buildIsoTown} = await import('../iso-town.js');
  const m = manifest(), {v, m: map, L} = world().layout(FLAGSHIP), g = bakedGround(m, L, FLAGSHIP, L.season, 'clear');
  const run = loaded => { const {s, drawn, any} = fakeScene(loaded); const env = {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: v, me: null, present: [], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any, chimneySmoke: () => any, hearthFire: () => any, walkPath: () => null, res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked: m, condition: 'clear'}; buildIsoTown(s, env); return {drawn, stats: {...globalThis.__ioBaked}}; };
  assert.ok(!run([]).drawn.includes(bakedGroundKey(g)), 'no floor until its texture loaded');
  const on = run([bakedGroundKey(g)]);
  assert.ok(on.drawn.includes(bakedGroundKey(g))); assert.match(on.stats.floor, /region-5-p0-c0-f0-city:summer/);
  // approved Merlin art for the ground outranks the bake
  const {s, drawn, any} = fakeScene([bakedGroundKey(g), 'ov:ground:' + FLAGSHIP]);
  buildIsoTown(s, {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: v, me: null, present: [], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any, chimneySmoke: () => any, hearthFire: () => any, walkPath: () => null, res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {['ground:' + FLAGSHIP]: {url: 'x'}}, baked: m, condition: 'clear'});
  assert.ok(!drawn.includes(bakedGroundKey(g)));
});

test('ground material tiles: layout-free, seamless lattice size, any Westmark town (not only the exact-layout floor)', {skip: pendingTiles}, async () => {
  const m = manifest(), t = m.tiles.Westmark;
  assert.deepEqual(validateBakedManifest(m), []);
  assert.deepEqual(t.size, [64 * t.period, 32 * t.period], 'the screen rectangle that repeats under the isometric lattice');
  for (const se of ['summer', 'winter']) for (const k of TILE_KINDS) { const buf = readFileSync(new URL(t[se][k], DIR)); assert.deepEqual(webpSize(buf), t.size, t[se][k]); }
  assert.equal(t.approval, BAKED_APPROVAL);
  // the validator refuses a tile that cannot repeat, and approval claims
  assert.ok(validateBakedManifest({...m, tiles: {Westmark: {...t, size: [500, 256]}}}).some(e => /lattice/.test(e)));
  assert.ok(validateBakedManifest({...m, tiles: {Westmark: {...t, approval: 'approved'}}}).some(e => /pending approval/.test(e)));
  // seasons: winter set under snow; other kingdoms without tiles keep the painter
  assert.equal(bakedTiles(m, 'Westmark', 'summer', 'snow').season, 'winter');
  assert.equal(bakedTiles(m, 'Westmark', 'autumn', 'clear').season, 'summer');
  assert.equal(bakedTiles(m, 'Ashford', 'summer', 'clear'), null);
  assert.equal(bakedTiles(null, 'Westmark', 'summer', 'clear'), null);
  // a Westmark town whose layout no longer matches the baked floor still gets the tiles once they loaded
  const {buildIsoTown} = await import('../iso-town.js');
  const {w, me} = world(), other = Object.values(w.geography.places).find(p => p.region === 'region-5' && p.type === 'village');
  const {v, m: map, L} = world().layout(other.id), tl = bakedTiles(m, 'Westmark', L.season, 'clear');
  assert.equal(bakedGround(m, L, other.id, L.season, 'clear'), null, 'no exact floor for this town');
  const run = loaded => { const {s, any} = fakeScene(loaded); buildIsoTown(s, {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: v, me: null, present: [], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any, chimneySmoke: () => any, hearthFire: () => any, walkPath: () => null, res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked: m, condition: 'clear'}); return {...globalThis.__ioBaked}; };
  assert.equal(run([]).tiles, undefined, 'painter only until every tile loaded');
  assert.match(run(TILE_KINDS.map(k => bakedTileKey(tl, k))).tiles, /^Westmark:/);
  // and the painter really fills with them: patterns for grass, lanes, plaza and gardens
  const {paintGround} = await import('../iso-town.js'), made = [];
  const F = new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : F, apply: () => F});
  const ctx = new Proxy({}, {get: (t, k) => k === 'createPattern' ? (img => { made.push(img.name); return {pattern: img.name}; }) : k === 'getImageData' ? () => ({data: [0, 0, 0, 0]}) : k in t ? t[k] : F, set: (t, k, v) => { t[k] = v; return true; }});
  globalThis.document = {createElement: () => ({width: 1, height: 1, getContext: () => ctx})};
  globalThis.Path2D ??= class { moveTo() {} lineTo() {} };
  paintGround(L, .2, {tiles: Object.fromEntries(TILE_KINDS.map(k => [k, {name: k, width: 1, height: 1}]))});
  assert.deepEqual(made.sort(), [...TILE_KINDS].sort());
});

test('baked light sets (round 5): the hour and weather pick one set, a set view swaps only textures, the validator guards it', () => {
  const m = manifest();
  assert.equal(bakedLightSet('night', 'clear'), 'night'); assert.equal(bakedLightSet('night', 'rain'), 'night');
  assert.equal(bakedLightSet('midday', 'rain'), 'overcast'); assert.equal(bakedLightSet('evening', 'fog'), 'overcast');
  assert.equal(bakedLightSet('evening', 'clear'), 'evening'); assert.equal(bakedLightSet('dawn', 'clear'), 'evening'); assert.equal(bakedLightSet('morning', 'clear'), 'day');
  assert.equal(bakedLightView(m, 'day'), m, 'day is the manifest itself');
  const s = m.sprites.find(s => s.lights?.evening && s.category === 'building');
  if (!s) return; // no light sets merged yet
  const v = bakedLightView(m, 'evening'), e = v.sprites.find(x => x.key === s.key);
  assert.equal(v, bakedLightView(m, 'evening'), 'cached per set');
  assert.equal(e.file, s.lights.evening.file); assert.deepEqual(e.anchor, s.anchor); assert.deepEqual(e.hit, s.hit); assert.deepEqual(e.size, s.size);
  assert.notEqual(bakedTextureKey(e), bakedTextureKey(s), 'a set never aliases the day texture'); assert.notEqual(bakedShadowKey(e), bakedShadowKey(s));
  assert.ok(m.lightSets.includes('evening'));
  assert.ok(validateBakedManifest({...m, sprites: [{...s, lights: {evening: {...s.lights.evening, size: [1, 1]}}}]}).some(x => /evening light/.test(x)));
  assert.ok(validateBakedManifest({...m, sprites: [{...s, lights: {dusk: s.lights.evening}}]}).some(x => /unknown light set/.test(x)));
});
