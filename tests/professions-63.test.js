// Lane #63 (live regression on rc-58): "This view could not be drawn (((intermediate value) ?? []).map is not a function
// or its return value is not iterable)". The player's own actor (/state) keeps careers as an object map
// ({farmer: {active, xp, level}}, professions.js careerAction); rc-58 handed it to figure-art rolesOf via iso-town
// addFigure(me) -> env.figureArt.bake, and (pre-existing) to settlement-map frameFor in the tile interiors. One helper,
// professionIds, now reads every shape; settlement-client hands renderers the player with an array of ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as F from '../figure-art.js';
import {ROLE, professionIds as viaPainter} from '../iso-painter.js';
import {frameFor, settlementMap, interiorMap} from '../settlement-map.js';
import {spotRole, assignSpots} from '../interior-art.js';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {isoLayout} from '../iso-layout.js';
import {bakedNeeds, bakedTextureKey} from '../baked-kit.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SHAPES = {
  array: ['farmer', 'soldier'],
  arrayOfObjects: [{id: 'farmer'}, {id: 'soldier'}],
  objectMap: {farmer: {active: true, xp: 12, level: 0}, soldier: {active: true, xp: 3, level: 0}, merchant: {active: false, xp: 40, level: 2}},
  objectMapBool: {farmer: true, soldier: true, merchant: false},
  string: 'soldier',
  emptyString: '',
  undefined: undefined,
  null: null,
  emptyObject: {},
  number: 7,
  mixedJunk: ['farmer', null, {}, {id: 'soldier'}, 3, ''],
};
const person = (professions, extra = {}) => ({id: 'p-' + Math.random().toString(36).slice(2, 7), name: 'Test', ...(professions === undefined ? {} : {professions}), ...extra});

// a canvas/2D-context recorder (every method chainable, no DOM)
const ctx2d = () => new Proxy({}, {get: (t, k) => k in t ? t[k] : (...a) => ({addColorStop() {}}), set: (t, k, v) => { t[k] = v; return true; }});
const doc = {createElement: () => { const g = ctx2d(); return {width: 0, height: 0, getContext: () => g, toDataURL: () => 'data:image/png;base64,'}; }};
const on = () => Object.assign(F.FIG, {on: true, ok: false, kit: null, mod: null, why: 'sprites absent'}); // production rc-58: flag ON, sprites absent
const off = () => Object.assign(F.FIG, {on: false, ok: false, kit: null, mod: null});

test('professionIds: every shape -> an array of id strings; object maps give active careers only', () => {
  assert.deepEqual(F.professionIds(person(SHAPES.array)), ['farmer', 'soldier']);
  assert.deepEqual(F.professionIds(person(SHAPES.arrayOfObjects)), ['farmer', 'soldier']);
  assert.deepEqual(F.professionIds(person(SHAPES.objectMap)), ['farmer', 'soldier'], 'retired careers are not worn');
  assert.deepEqual(F.professionIds(person(SHAPES.objectMapBool)), ['farmer', 'soldier']);
  assert.deepEqual(F.professionIds(person(SHAPES.string)), ['soldier']);
  for (const k of ['emptyString', 'undefined', 'null', 'emptyObject', 'number']) assert.deepEqual(F.professionIds(person(SHAPES[k])), [], k);
  assert.deepEqual(F.professionIds(person(SHAPES.mixedJunk)), ['farmer', 'soldier', '3']);
  for (const p of [undefined, null, {}, {id: 'x'}]) assert.deepEqual(F.professionIds(p), []);
  for (const v of Object.values(SHAPES)) assert.deepEqual(viaPainter(person(v)), F.professionIds(person(v)), 'iso-painter re-exports the one helper');
});

test('rolesOf / isKnightPerson / roleGlyph / roleLabel never throw, for every shape, flag on or off', () => {
  for (const flag of [on, off]) {
    flag();
    for (const [k, v] of Object.entries(SHAPES)) {
      const p = person(v);
      assert.doesNotThrow(() => F.rolesOf(p), k); assert.equal(typeof F.rolesOf(p), 'string');
      for (const fn of [F.isKnightPerson, F.roleGlyph, F.roleLabel, F.figureKind]) assert.doesNotThrow(() => fn(p), fn.name + ' ' + k);
    }
  }
  on();
  // the soldier is read as a soldier in every shape that names one (active), and never invented otherwise
  for (const k of ['array', 'arrayOfObjects', 'objectMap', 'objectMapBool', 'string']) { const p = person(SHAPES[k]); assert.equal(F.isKnightPerson(p), true, k); assert.equal(F.roleGlyph(p), 'sword', k); assert.equal(F.roleLabel(p), 'Man-at-arms', k); }
  assert.equal(F.isKnightPerson(person({soldier: {active: false}})), false, 'a retired soldier is not drawn as a knight');
  assert.equal(F.roleGlyph(person({farmer: {active: true}})), 'sheaf');
  assert.equal(F.roleLabel(person({farmer: {active: true}})), 'Farmer');
  assert.equal(F.roleLabel(person('merchant')), 'Merchant');
  assert.equal(F.roleLabel(person([{id: 'scholar'}])), 'Scholar');
  assert.equal(F.roleLabel(person(undefined, {role: 'innkeeper'})), 'Innkeeper');
  assert.equal(F.roleLabel(person({})), 'Townsperson');
  assert.equal(F.rolesOf({id: 'enc'}).trim(), '', 'the encounter stub {id} has no roles and does not throw');
});

test('iso-painter ROLE: every shape; the guard rule is unchanged', () => {
  for (const [k, v] of Object.entries(SHAPES)) assert.doesNotThrow(() => ROLE(person(v)), k);
  for (const k of ['array', 'arrayOfObjects', 'objectMap', 'objectMapBool', 'string']) assert.equal(ROLE(person(SHAPES[k])), 'guard', k);
  assert.equal(ROLE(person({merchant: {active: true}})), 'merchant');
  assert.equal(ROLE(person({scholar: {active: true}})), 'robe');
  assert.equal(ROLE(person({farmer: {active: true}, soldier: {active: false}})), 'worker');
  assert.equal(ROLE({id: 'x', rank: 3}), 'noble'); assert.equal(ROLE({id: 'x'}), 'common');
  assert.doesNotThrow(() => ROLE(undefined));
});

test('bake (bakeFigureStrip) and markerDataURL: every shape draws a marker strip, never throws', () => {
  on();
  for (const [k, v] of Object.entries(SHAPES)) {
    const strip = F.bakeFigureStrip(person(v), {res: 2, w: 52, h: 70, doc});
    assert.equal(strip.frames, 4, k); assert.equal(strip.kind, 'marker', k + ': no sprites -> an honest marker');
    assert.doesNotThrow(() => F.markerDataURL(person(v), {doc}), k);
  }
  off(); assert.equal(F.bakeFigureStrip(person(SHAPES.objectMap), {doc}).kind, 'original');
});

test('settlement-map frameFor and interior-art spotRole/assignSpots: every shape', () => {
  for (const [k, v] of Object.entries(SHAPES)) { assert.doesNotThrow(() => frameFor(person(v)), k); assert.doesNotThrow(() => spotRole(person(v)), k); }
  assert.equal(frameFor({id: 'a', professions: SHAPES.objectMap}), frameFor({id: 'a', professions: ['farmer', 'soldier']}), 'same frame as the array form');
  assert.equal(spotRole({professions: {soldier: {active: true}}}), 'guard');
});

test('settlement-client hands every renderer the player with an array of ids (the contract boundary)', () => {
  const c = read('settlement-client.js');
  assert.match(c, /const asFigure = a => a \? \{\.\.\.a, professions: professionIds\(a\)\} : a;/);
  assert.equal([...c.matchAll(/= asFigure\(ctx\.state\?\.actor\)/g)].length, 3, 'town, painted interior and tile interior');
  assert.equal([...c.matchAll(/(?:const|,) me = ctx\.state\?\.actor\b/g)].length, 0, 'no raw /state actor reaches a renderer');
  for (const f of ['figure-art.js', 'iso-painter.js', 'settlement-map.js', 'interior-art.js']) {
    const code = read(f).split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
    assert.doesNotMatch(code, /\(\w+\??\.professions \?\? \[\]\)\.(map|concat|join)|\.\.\.\(\w+\??\.professions \?\? \[\]\)/, f + ' reads professions through professionIds');
  }
});

// A headless stand-in for Phaser (as westmark-people.test.js): records sprites and selectable objects.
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
const manifest = () => JSON.parse(read('assets/baked/westmark/manifest.json'));

test('iso-town render regression (Westmark city like Fernfieldton, village, castle): viewer present with object-map careers + encounter + mixed residents', async () => {
  const {buildIsoTown} = await import('../iso-town.js');
  const w = seedWorld(600), m = manifest();
  const host = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-5');
  const contact = Object.values(w.actors).find(a => a.alive && a.regionId === 'region-5' && a.id !== host.id);
  // the raw /state shape of a player who joined a career (and retired another), exactly what live rc-58 choked on
  const rawMe = {...host, kind: 'player', professions: {farmer: {active: true, xp: 12, level: 0}, soldier: {active: false, xp: 3, level: 0}}};
  const asFigure = a => a ? {...a, professions: F.professionIds(a)} : a; // settlement-client's boundary
  const places = ['region-5-p0-c0-f0-city', 'region-5-p0-c0-f0-v0', 'region-5-p0-c0-f0-fort'];
  on();
  for (const place of places) {
    const v = settlementView(w, host.id, place); assert.ok(v?.place, place);
    const map = settlementMap(v), L = isoLayout(v, map);
    const present = Object.entries(SHAPES).map(([k, pr], i) => ({id: 'res-' + k, name: 'Resident ' + i, age: 20 + i, present: true, ...(pr === undefined ? {} : {professions: pr})}));
    for (const me of [rawMe, asFigure(rawMe)]) { // the renderers must survive even a raw actor; the client never sends one
      const {s, sprites, any} = fakeScene(bakedNeeds(m, L, 'clear').map(x => bakedTextureKey(x)));
      const env = {PH: new Proxy({Geom: {Polygon: function () {}, Rectangle: function () {}}}, {get: (t, k) => t[k] ?? any}), L, map, view: {...v, viewer: {...v.viewer, present: true}}, me, present,
        encounter: {contact: contact.id, name: contact.name, kind: 'merchant'}, stage: any, select() {}, cameraRig: () => any, weather: () => any, chimneySmoke: () => any, hearthFire: () => any,
        walkPath: (_, a, z) => [a, z], res: 1.5, groundScale: .4, memory: {}, cache: new Map(), overrides: {}, baked: m, condition: 'clear',
        figureArt: {bake: (p, o) => F.bakeFigureStrip(p, {...o, doc})}};
      assert.doesNotThrow(() => buildIsoTown(s, env), place + (me === rawMe ? ' raw actor' : ' normalised'));
      assert.ok(s.__objects.has(contact.id), place + ': the encounter contact stands beside you');
      assert.ok(sprites.some(x => /^iso-fig54:/.test(x.key) && /:me:/.test(x.key)), place + ': your own marker is drawn');
    }
  }
});

test('inn tile room: the player (object-map careers) and patrons of every shape get a frame and a spot', () => {
  const w = seedWorld(600), host = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-5');
  const v = settlementView(w, host.id, 'region-5-p0-c0-f0-city'), map = settlementMap(v);
  const room = interiorMap('tavern', 'region-5-p0-c0-f0-city-tavern'); assert.ok(room?.door, 'the inn (a venue, like the Lucky Plough) has a tile room with a door'); void map;
  const me = {...host, professions: {farmer: {active: true, xp: 12, level: 0}}};
  assert.doesNotThrow(() => frameFor(me)); assert.ok(frameFor(me) != null);
  const patrons = Object.entries(SHAPES).map(([k, pr]) => person(pr, {id: 'pat-' + k}));
  for (const p of patrons) assert.doesNotThrow(() => frameFor(p), p.id);
  on(); for (const p of [me, ...patrons]) assert.doesNotThrow(() => F.bakeFigureStrip(p, {doc}), p.id);
  for (const kind of ['tavern', 'hall', 'chapel']) assert.doesNotThrow(() => assignSpots({kind, spots: {}}, patrons), kind);
});
