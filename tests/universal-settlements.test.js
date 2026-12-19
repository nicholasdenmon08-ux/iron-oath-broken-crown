// Universal graphical settlement engine: every canonical location, every category, every kingdom.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {settlementView, encampmentAt, SETTLEMENT_TYPES} from '../settlement-view.js';
import {settlementMap, walkPath} from '../settlement-map.js';
import {isoLayout, designSignature} from '../iso-layout.js';
import {settlementProfile, CATEGORIES} from '../settlement-profile.js';

const world = () => { const w = seedWorld(600); const me = Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-1'); return {w, me}; };
const fingerprint = m => m.buildings.map(b => b.id + '@' + b.kind + ':' + b.tx + ',' + b.ty + ':' + b.tw + 'x' + b.th).sort().join('|');

test('all 2,832 canonical settlements generate a valid, unique, walkable layout', {timeout: 300000}, () => {
  const {w, me} = world(), seen = new Map(), counts = {};
  for (const p of Object.values(w.geography.places)) {
    if (!SETTLEMENT_TYPES.includes(p.type)) continue;
    counts[p.type] = (counts[p.type] ?? 0) + 1;
    const v = settlementView(w, me.id, p.id), m = settlementMap(v), L = isoLayout(v, m);
    for (const [kind] of v.profile.civic) assert.ok(m.buildings.some(b => b.kind === kind), `${p.id} has its ${kind}`);
    const bs = m.buildings; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i], b = bs[j]; assert.ok(!(a.tx < b.tx + b.tw && b.tx < a.tx + a.tw && a.ty < b.ty + b.th && b.ty < a.ty + a.th), `${p.id}: ${a.id} overlaps ${b.id}`); }
    for (const b of bs.filter(b => b.interactive)) assert.ok(walkPath(m, m.spawn, b.door), `${p.id}: ${b.name} reachable on foot`);
    const designs = L.buildings.filter(b => !['market', 'well'].includes(b.kind)).map(b => designSignature(b.design)); assert.equal(new Set(designs).size, designs.length, `${p.id}: no repeated building designs`);
    const f = fingerprint(m); assert.ok(!seen.has(f), `${p.id} shares a layout with ${seen.get(f)}`); seen.set(f, p.id);
  }
  assert.deepEqual(counts, {city: 96, fiefdom: 576, village: 1728, fortress: 288, religious: 144});
  assert.equal(seen.size, 2832);
});

test('every category and kingdom gets its own architecture and defences', () => {
  const {w, me} = world();
  for (const region of Object.values(w.regions)) for (const type of SETTLEMENT_TYPES) {
    const p = Object.values(w.geography.places).find(q => q.region === region.id && q.type === type);
    const v = settlementView(w, me.id, p.id), L = isoLayout(v, settlementMap(v));
    assert.equal(L.style.kingdom, region.name, `${p.id} styled as its own kingdom`);
    assert.equal(L.walls?.kind ?? null, CATEGORIES[type].walls, `${type} defences`);
    if (type === 'fortress') assert.ok(L.buildings.some(b => b.kind === 'keep') && L.buildings.some(b => b.kind === 'barracks') && L.walls.towers.length >= 4);
    if (type === 'religious') assert.ok(['chapel', 'hall', 'library'].every(k => L.buildings.some(b => b.kind === k)) && L.walls.low && !L.walls.towers.length);
    if (type === 'fiefdom') assert.ok(L.buildings.some(b => b.name === 'Manor hall') && L.fields.length > 0);
    if (type === 'village') assert.equal(L.walls, null);
  }
  const capital = settlementProfile({id: 'region-1-p0-c0-f0-city', type: 'city', terrain: 'river'});
  assert.equal(capital.category, 'capital'); assert.ok(capital.civic.some(([k]) => k === 'keep'));
});

test('ports have a harbour, a quay to the sea and boats; river towns a watermill', () => {
  const {w, me} = world(); let ports = 0, mills = 0;
  for (const p of Object.values(w.geography.places).filter(p => ['city', 'village'].includes(p.type) && ['coast', 'river'].includes(p.terrain)).slice(0, 120)) {
    const v = settlementView(w, me.id, p.id), L = isoLayout(v, settlementMap(v));
    if (p.terrain === 'coast') { ports++; assert.ok(L.buildings.some(b => b.kind === 'harbour') && L.quays.some(q => q.kind === 'harbour') && L.river.kind === 'coast', p.id); assert.ok(L.boats.length > 0, p.id + ' has moored fishing boats'); }
    else { mills++; assert.ok(L.buildings.some(b => b.kind === 'mill') && L.river.kind === 'river', p.id); }
  }
  assert.ok(ports > 5 && mills > 5);
});

test('countryside follows canonical resources only (no invented produce)', () => {
  const {w, me} = world();
  for (const p of Object.values(w.geography.places).filter(p => p.type === 'fiefdom').slice(0, 80)) {
    const v = settlementView(w, me.id, p.id), L = isoLayout(v, settlementMap(v));
    for (const f of L.fields.filter(f => f.pasture)) assert.ok(v.profile.resources.includes(f.stock === 'horses' ? 'horses' : 'wool'), `${p.id}: ${f.stock} only where the province raises them`);
  }
});

test('siege camps come only from real siege state, and only for viewers who can observe them', () => {
  const {w, me} = world();
  const seat = Object.values(w.geography.places).find(p => p.region === me.regionId && p.type === 'city'), far = Object.values(w.geography.places).find(p => p.region === 'region-0' && p.type === 'city');
  assert.equal(encampmentAt(w, seat), null, 'no camp without a siege');
  const attacker = Object.values(w.actors).find(a => a.alive && a.id !== me.id);
  w.sieges = {[me.regionId]: {id: attacker.id, progress: 40, tactic: 'blockade'}, 'region-0': {id: attacker.id, progress: 10, tactic: 'assault'}};
  const v = settlementView(w, me.id, seat.id), L = isoLayout(v, settlementMap(v));
  assert.equal(v.encampment.besieger, attacker.name); assert.ok(L.camp.tents.length >= 6, 'the camp is drawn');
  const remote = settlementView(w, me.id, far.id);
  assert.equal(remote.access, 'remote'); assert.equal(remote.encampment, null, 'a siege elsewhere is military intelligence');
  assert.equal(isoLayout(remote, settlementMap(remote)).camp, null);
});

test('layouts are identical after a save round-trip and on a restarted server world', () => {
  const a = world(), b = world(), saved = JSON.parse(JSON.stringify(a.w));
  const ids = Object.values(a.w.geography.places).filter(p => SETTLEMENT_TYPES.includes(p.type)).filter((_, i) => i % 97 === 0).map(p => p.id);
  for (const id of ids) {
    const fa = fingerprint(settlementMap(settlementView(a.w, a.me.id, id)));
    assert.equal(fingerprint(settlementMap(settlementView(saved, a.me.id, id))), fa, id + ' after save');
    assert.equal(fingerprint(settlementMap(settlementView(b.w, b.me.id, id))), fa, id + ' after restart');
  }
  // live conditions change nothing structural
  const id = ids[0], before = fingerprint(settlementMap(settlementView(a.w, a.me.id, id)));
  for (const r of Object.values(a.w.regions)) { r.prosperity = 5; r.unrest = 90; }
  a.w.day += 400;
  assert.equal(fingerprint(settlementMap(settlementView(a.w, a.me.id, id))), before);
});
