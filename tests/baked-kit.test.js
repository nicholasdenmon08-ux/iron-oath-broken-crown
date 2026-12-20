// Baked 2.5D architecture kit (tools/blender/kit.py): manifest schema, files, flagship coverage and the
// isometric scene's fallback to canvas painting whenever the manifest or a sprite is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync, readdirSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {validateBakedManifest, bakedBuilding, bakedTree, bakedNeeds, bakedMeta, bakedTextureKey, bakedSeason, BAKED_LICENCE, BAKED_APPROVAL} from '../baked-kit.js';

const DIR = new URL('../assets/baked/westmark/', import.meta.url);
const manifest = () => JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8'));
const FLAGSHIP = 'region-5-p0-c0-f0-city'; // Westmark's seat (settlement-profile CAPITAL)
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

test('baked sprites: every file is a WebP of the declared size, nothing unlisted, under the 15 MB budget', () => {
  const m = manifest(), listed = new Set(m.sprites.map(s => s.file));
  let total = 0;
  for (const s of m.sprites) {
    const buf = readFileSync(new URL(s.file, DIR)); total += buf.length;
    assert.equal(buf.toString('latin1', 0, 4), 'RIFF', s.file); assert.equal(buf.toString('latin1', 8, 12), 'WEBP', s.file);
    const chunk = buf.toString('latin1', 12, 16);
    const [w, h] = chunk === 'VP8X' ? [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)] : chunk === 'VP8L' ? [1 + (buf.readUInt32LE(21) & 0x3fff), 1 + ((buf.readUInt32LE(21) >> 14) & 0x3fff)] : [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    assert.deepEqual([w, h], s.size, s.file + ' dimensions');
  }
  for (const f of readdirSync(DIR)) if (f.endsWith('.webp')) assert.ok(listed.has(f), f + ' is listed in the manifest');
  total += statSync(new URL('manifest.json', DIR)).size;
  assert.ok(total < 15 * 1024 * 1024, 'baked assets ' + (total / 1048576).toFixed(2) + ' MB');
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
  assert.equal(bakedBuilding(m, 'Westmark', {kind: 'library', tw: 8, th: 6, design: {seed: 1}}, 'summer'), null);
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
  const run = (baked, loaded) => {
    const {s, drawn, hits, any} = fakeScene(loaded);
    const env = {PH: new Proxy({Geom: {Polygon: function (pts) { this.points = pts; }, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: v, me: null, present: [], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any,
      chimneySmoke: () => any, hearthFire: () => any, walkPath: () => null, res: 1, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked, condition: 'clear'};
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
  const keys = bakedNeeds(m, L, 'clear').map(bakedTextureKey);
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
});
