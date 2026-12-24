import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {heraldryOf, appearanceOf} from '../appearance.js';
import {armsView, chooseArms, armsBlock, ARMS_CHARGES} from '../house-arms.js';
import {auditWorld, migrateWorld} from '../alpha-integrity.js';
import {startServer} from './support/isolated-server.mjs';
const world = () => { const w = seedWorld(600); initializeGeography(w); return w; };
const pick = {field: 'azure', other: 'or', division: 'chevron', charge: 'tower'};

test('the head of a house chooses its arms: free, seen everywhere, borne by the children, and kept in the save', () => {
  const w = world(), a = w.actors.mccray, gold = a.gold, before = heraldryOf(w, w.actors.delmont);
  chooseArms(w, 'mccray', pick); const h = heraldryOf(w, a);
  assert.deepEqual([h.field, h.other, h.division, h.charge, h.house], ['azure', 'or', 'chevron', 'tower', 'mcray']); assert.equal(a.gold, gold);
  assert.deepEqual(appearanceOf(w, 'mccray').heraldry, h); assert.deepEqual(heraldryOf(w, w.actors['korben-mccray']), h);
  assert.deepEqual(heraldryOf(w, w.actors.delmont), before, 'no other house changes');
  const again = migrateWorld(JSON.parse(JSON.stringify(w))); assert.deepEqual(heraldryOf(again, again.actors.mccray), h); assert.deepEqual(auditWorld(again).issues, auditWorld(migrateWorld(JSON.parse(JSON.stringify(world())))).issues);
});
test('refusals: bad designs, minors, a house with a living head, another house\'s arms, and a second change in the same week', () => {
  const w = world(), no = (id, b, re) => assert.throws(() => chooseArms(w, id, b), re);
  no('mccray', {...pick, other: 'gules'}, /metal/); no('mccray', {...pick, field: 'or', other: 'argent'}, /metal/); no('mccray', {...pick, field: '#fff'}, /colours/); no('mccray', {...pick, division: 'cross'}, /pattern/); no('mccray', {...pick, charge: 'lion'}, /emblem/); no('mccray', {}, /colours/);
  no('korben-mccray', pick, /come of age/); w.actors['korben-mccray'].age = 20; no('korben-mccray', pick, /head of your house/);
  assert.equal(w.actors.mccray.heraldry, undefined, 'a refusal stores nothing');
  chooseArms(w, 'mccray', pick); no('delmont', pick, /Another house/); no('mccray', {...pick, charge: 'star'}, /7 days/);
  w.day += 7; assert.equal(armsBlock(w, 'mccray'), null); no('mccray', pick, /already your arms/); chooseArms(w, 'mccray', {...pick, charge: 'star'});
  assert.ok(armsView(w, 'delmont').charges.every(c => ARMS_CHARGES.includes(c)) && !ARMS_CHARGES.includes('lion'));
});
test('HTTP: the wardrobe offers the arms and records a choice for the signed-in character only', {timeout: 120000}, async () => {
  const s = await startServer(); try {
    const t = await s.join('Aldric North'), v = (await s.call('/wardrobe', {token: t})).data; assert.equal(v.arms.why, null); assert.ok(v.arms.current.field);
    const want = v.arms.current.field === 'azure' ? {...pick, field: 'vert'} : pick, r = await s.call('/wardrobe', {token: t, body: {action: 'arms', ...want, actorId: 'delmont'}}); assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200));
    const n = (await s.call('/wardrobe', {token: t})).data; assert.equal(n.arms.current.charge, 'tower'); assert.equal(n.appearance.heraldry.division, 'chevron'); assert.match(n.arms.why, /7 days/);
    assert.equal((await s.call('/wardrobe', {token: t, body: {action: 'arms', ...want, charge: 'key'}})).status >= 400, true);
  } finally { await s.stop(); }
});
