// Westmark round 4: people in the HD town. Named people present stay selectable and start where their own schedule
// (p.schedule) puts them; decorative townsfolk are never selectable and carry no identity; figure ages follow
// appearance.js life stages.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {appearanceOf} from '../appearance.js';
import {bakedNeeds, bakedTextureKey} from '../baked-kit.js';

const FLAGSHIP = 'region-5-p0-c0-f0-city';
const manifest = () => JSON.parse(readFileSync(new URL('../assets/baked/westmark/manifest.json', import.meta.url), 'utf8'));

test('figure life stages match appearance.js (child < 13, youth < 18, elder from 55)', async () => {
  const {ageStage} = await import('../iso-painter.js');
  for (let age = 0; age <= 95; age++) assert.equal(ageStage(age), appearanceOf({actors: {x: {age}}}, 'x').body.stage, 'age ' + age);
  assert.equal(ageStage(undefined), 'adult');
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

test('HD town: named people are selectable and start at their scheduled building; decorative townsfolk are never selectable', async () => {
  const {buildIsoTown} = await import('../iso-town.js');
  const w = seedWorld(600), me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-5');
  const v = settlementView(w, me.id, FLAGSHIP), map = settlementMap(v), L = isoLayout(v, map), m = manifest();
  const target = L.buildings.find(b => b.kind === 'tavern') ?? L.buildings.find(b => b.kind !== 'well' && b.kind !== 'market');
  const person = {id: 'test-person', name: 'Test Person', age: 34, professions: ['fisher'], present: true, schedule: {building: target.id, activity: 'drinking', at: 'tavern'}};
  const {s, sprites, any} = fakeScene(bakedNeeds(m, L, 'clear').map(x => bakedTextureKey(x)));
  // a straight three-cell walk from wherever asked, enough for every walker
  const walkPath = (_, a, z) => [a, [a[0], a[1]], z];
  buildIsoTown(s, {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: {...v, residents: 60, life: {...(v.life ?? {}), phase: 'midday'}}, me: null, present: [person], encounter: null, stage: any, select() {}, cameraRig: () => any, weather: () => any,
    chimneySmoke: () => any, hearthFire: () => any, walkPath, res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked: m, condition: 'clear'});
  assert.ok(globalThis.__ioBaked.sprites > 0, 'the HD bake is in use');
  const named = sprites.filter(x => x.__decor !== true), decor = sprites.filter(x => x.__decor === true);
  assert.equal(named.length, 1);
  assert.equal(named[0].interactive, true, 'a named person stays selectable');
  assert.equal(s.__objects.get(person.id), named[0]);
  assert.deepEqual(named[0].__schedule, person.schedule, 'the scene reads the person\'s own schedule');
  const [dx, dy] = L.toWorld(target.door[0] + .5, Math.min(map.rows - 1, target.door[1]) + .5);
  assert.deepEqual([named[0].x, named[0].y], [dx, dy], 'they start at the door of the building their schedule names');
  assert.ok(decor.length >= 4 && decor.length <= 26, 'decorative townsfolk: ' + decor.length);
  assert.equal(globalThis.__ioBaked.decor, decor.length);
  for (const d of decor) {
    assert.notEqual(d.interactive, true, 'decorative figures are never interactive');
    assert.ok(![...s.__objects.values()].includes(d), 'and never selectable through the picker');
    assert.ok(!('__person' in d) && !('__name' in d), 'and carry no identity');
  }
});
