// Westmark round 5: yards (density without touching the walk graph), light sets by the server's hour and weather.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap, walkPath} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {yardsOf} from '../iso-town.js';
import {readFileSync} from 'node:fs';
import {bakedNeeds, bakedTextureKey, bakedLightView, bakedLightSet} from '../baked-kit.js';
const manifest = () => JSON.parse(readFileSync(new URL('../assets/baked/westmark/manifest.json', import.meta.url), 'utf8'));


let W;
const layout = id => { W ??= (() => { const w = seedWorld(600); return {w, me: Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-5')}; })(); const v = settlementView(W.w, W.me.id, id), m = settlementMap(v); return {v, m, L: isoLayout(v, m)}; };

test('yards fill the lawns beside and behind houses, never a lane, the square, a footprint, a garden or a door approach; deterministic; walking unchanged', () => {
  for (const id of ['region-5-p0-c0-f0-city', 'region-5-p2-c2-f0-city']) {
    const {m, L} = layout(id), y = yardsOf(L), again = yardsOf(layout(id).L);
    assert.ok(y.length >= 5, id + ' yards ' + y.length);
    assert.deepEqual(y.map(x => x.cells), again.map(x => x.cells), 'same place, same yards');
    const doorNear = (c, r) => L.buildings.some(b => Math.abs(b.door[0] - c) <= 1 && Math.abs(b.door[1] - r) <= 1);
    const inFoot = (c, r) => L.buildings.some(b => c >= b.tx && c < b.tx + b.tw && r >= b.ty && r < b.ty + b.th);
    const inGarden = (c, r) => L.gardens.some(g => c >= g.c && c < g.c + g.w && r >= g.r && r < g.r + g.h);
    const seen = new Set();
    for (const yard of y) for (const [c, r] of yard.cells) {
      assert.ok(!L.roadAt(c, r) && !L.plazaAt(c, r) && !inFoot(c, r) && !inGarden(c, r) && !doorNear(c, r), id + ' yard cell ' + c + ',' + r);
      assert.ok(!seen.has(c + ',' + r), 'one owner per cell'); seen.add(c + ',' + r);
      const b = yard.foot; assert.ok(r < b.ty + b.th, 'never in front of the house');
    }
    // the walk graph is the map's own: lanes between every pair of doors still route
    const doors = L.buildings.filter(b => b.kind !== 'well').map(b => [b.door[0], Math.min(m.rows - 1, b.door[1])]);
    for (let i = 1; i < Math.min(doors.length, 12); i++) assert.ok(walkPath(m, doors[0], doors[i]), 'path ' + i);
  }
});

// A headless stand-in for Phaser that records sprites, their interactivity and their start positions.
function fakeScene(loaded) {
  const any = new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any, apply: () => any, set: () => true});
  globalThis.document ??= {createElement: () => ({width: 1, height: 1, getContext: () => any})};
  const have = new Set(loaded), sprites = [];
  const obj = extra => { const p = new Proxy(extra, {get: (t, k) => k === 'setInteractive' ? (() => { t.interactive = true; return p; }) : typeof k === 'string' && (k === 'on' || k.startsWith('set')) ? (() => p) : k in t ? t[k] : any, set: (t, k, v) => { t[k] = v; return true; }}); return p; };
  const add = new Proxy({}, {get: (t, k) => k === 'image' ? ((x, y, key) => obj({x, y, key})) : k === 'sprite' ? ((x, y, key) => { const s = obj({x, y, key, active: true, visible: true}); sprites.push(s); return s; }) : () => any});
  const textures = {exists: k => have.has(k), addCanvas: k => have.add(k), remove: k => have.delete(k), get: () => ({getSourceImage: () => ({width: 1, height: 1}), has: () => true, add() {}})};
  const s = new Proxy({add, textures}, {get: (t, k) => t[k] ?? any, set: (t, k, v) => { t[k] = v; return true; }});
  return {s, sprites, any};
}


test('people stand where their schedule puts them: merchants at a stall, workers at their workshop, residents at home; persistent people stay selectable', async () => {
  const {buildIsoTown} = await import('../iso-town.js');
  const {v, m: map, L} = layout('region-5-p0-c0-f0-city'), m = manifest();
  const market = L.buildings.find(b => b.kind === 'market'), smithy = L.buildings.find(b => b.kind === 'smithy'), house = L.buildings.find(b => b.kind === 'house');
  const people = [
    {id: 'p-merchant', name: 'M', age: 40, professions: ['merchant'], present: true, schedule: {building: market.id, at: 'market', activity: 'keeping a market stall'}},
    {id: 'p-smith', name: 'S', age: 40, professions: ['artisan'], present: true, schedule: {building: smithy.id, at: 'smithy', activity: 'at work at the forge', indoors: true}},
    {id: 'p-home', name: 'H', age: 40, professions: [], present: true, schedule: {building: house.id, at: 'house', activity: 'keeping house', indoors: true}},
  ];
  const {s, sprites, any} = fakeScene(bakedNeeds(m, L, 'clear').map(x => bakedTextureKey(x)));
  buildIsoTown(s, {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: {...v, residents: 60, life: {...(v.life ?? {}), phase: 'midday'}}, me: null, present: people, encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any,
    chimneySmoke: () => any, hearthFire: () => any, walkPath, res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked: m, condition: 'clear'});
  const by = id => s.__objects.get(id);
  assert.equal(by('p-merchant').__placement, 'stall'); assert.equal(by('p-smith').__placement, 'work'); assert.equal(by('p-home').__placement, 'home');
  const stalls = [[market.tx + 2, market.ty + 3], [market.tx + 6, market.ty + 3], [market.tx + 4, market.ty + 5]].map(([c, r]) => L.toWorld(c + .5, r + .5).join());
  assert.ok(stalls.includes([by('p-merchant').x, by('p-merchant').y].join()), 'the merchant starts at a stall');
  assert.deepEqual([by('p-smith').x, by('p-smith').y], L.toWorld(smithy.door[0] + .5, Math.min(map.rows - 1, smithy.door[1]) + .5), 'the smith at the smithy');
  for (const p of people) assert.equal(by(p.id).interactive, true, p.id + ' selectable');
  assert.deepEqual(globalThis.__ioBaked.placed, {stall: 1, work: 1, home: 1, patrol: 0, about: 0});
  assert.ok(globalThis.__ioBaked.sky, 'a sky at the world edge');
  // visible state from the view: the holder's banners, prosperity from the region, no damage without a siege
  assert.equal(globalThis.__ioBaked.holder, v.place.owner ?? v.region.ruler);
  assert.ok(globalThis.__ioBaked.banners >= 2, 'banners ' + globalThis.__ioBaked.banners);
  assert.equal(globalThis.__ioBaked.prosperity, v.region.prosperity);
  assert.equal(globalThis.__ioBaked.damaged, L.camp ? 3 : 0);
});

test('one light set per scene: night, evening and overcast views come from the server phase and weather', () => {
  const m = manifest();
  for (const [phase, cond, set] of [['night', 'clear', 'night'], ['evening', 'clear', 'evening'], ['midday', 'rain', 'overcast'], ['midday', 'clear', 'day']]) {
    const v = bakedLightView(m, bakedLightSet(phase, cond));
    if (set === 'day' || !m.sprites.some(s => s.lights?.[set])) { assert.equal(v, m); continue; }
    assert.equal(v.lightSet, set);
    const {L} = layout('region-5-p0-c0-f0-city'), keys = bakedNeeds(v, L, cond).map(x => bakedTextureKey(x));
    assert.ok(keys.filter(k => k.endsWith('~' + set)).length > keys.length * .8, set + ': ' + keys.filter(k => k.endsWith('~' + set)).length + '/' + keys.length + ' textures from the set');
    assert.ok(!keys.some(k => /~(?!\w)/.test(k)));
  }
});
