// Visible equipment and persistent appearance (v0.40 Phase II, workstream C).
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {wardrobeAction, wardrobeView, wearBlock, WARDROBE, CARRY_LIMIT} from '../apparel.js';
import {appearanceOf, visibleAppearance, heraldryOf} from '../appearance.js';
import {portraitParams} from '../settlement-art.js';
import {startServer} from './support/isolated-server.mjs';

const world = () => { const w = seedWorld(600); w.actors.mccray.gold = 2000; w.actors.rowan.gold = 5000; return w; };
const buy = (w, id, type) => wardrobeAction(w, id, {action: 'buy', type}).id;

test('buying uses in-game gold paid to the local treasury; items are unique and owned', () => {
  const w = world(), a = w.actors.mccray, r = w.regions[a.regionId], gold = a.gold, treasury = r.treasury;
  const helm = buy(w, 'mccray', 'nasal_helm');
  assert.equal(a.gold, gold - WARDROBE.nasal_helm.price); assert.equal(r.treasury, treasury + WARDROBE.nasal_helm.price);
  assert.ok(a.items[helm]); assert.equal(a.items[helm].history[0].event, 'bought');
  assert.throws(() => wardrobeAction(w, 'mccray', {action: 'wear', item: Object.keys(w.actors.rowan.items ?? {x: 1})[0]}), /do not own/);
  buy(w, 'mccray', 'nasal_helm'); w.day++; buy(w, 'mccray', 'nasal_helm');
  assert.throws(() => buy(w, 'mccray', 'nasal_helm'), /enough/);
  a.gold = 1; assert.throws(() => buy(w, 'mccray', 'great_helm'), /costs 90 gold/);
  assert.throws(() => buy(w, 'korben-mccray', 'arming_sword'), /sixteen/, 'a twelve-year-old buys no weapons');
  w.travel = {mccray: {destination: 'region-0', due: w.day + 3}}; a.gold = 500;
  assert.throws(() => buy(w, 'mccray', 'wool_tunic'), /not on the road/);
});

test('slots: helmets on and off, armour, sword/axe/spear swaps, shields, two-handed rule, weight limit', () => {
  const w = world(), a = w.actors.mccray;
  const ids = Object.fromEntries(['nasal_helm', 'mail_hauberk', 'padded_gambeson', 'arming_sword', 'bearded_axe', 'war_spear', 'heater_shield', 'pollaxe', 'coat_of_plates', 'mail_chausses', 'steel_spaulders'].map(t => [t, buy(w, 'mccray', t)]));
  const wear = id => wardrobeAction(w, 'mccray', {action: 'wear', item: id});
  wear(ids.nasal_helm); assert.equal(appearanceOf(w, 'mccray').worn.head.part, 'nasal');
  wardrobeAction(w, 'mccray', {action: 'remove', slot: 'head'}); assert.equal(appearanceOf(w, 'mccray').worn.head, undefined);
  wear(ids.padded_gambeson); wear(ids.mail_hauberk); assert.equal(appearanceOf(w, 'mccray').worn.torso.part, 'hauberk', 'one torso piece at a time');
  for (const [t, part] of [['arming_sword', 'sword'], ['bearded_axe', 'axe'], ['war_spear', 'spear']]) { wear(ids[t]); assert.equal(appearanceOf(w, 'mccray').worn.main.part, part); }
  wear(ids.heater_shield); assert.equal(appearanceOf(w, 'mccray').worn.off.part, 'heater');
  wear(ids.pollaxe); assert.equal(a.equipment.off, undefined, 'a two-handed weapon puts the shield away');
  assert.match(wearBlock(a, ids.heater_shield), /both hands/);
  wear(ids.coat_of_plates); wear(ids.mail_chausses); wear(ids.steel_spaulders);
  const greatId = buy(w, 'mccray', 'great_helm'), palfrey = buy(w, 'mccray', 'palfrey');
  wear(greatId); wear(palfrey);
  assert.ok(Object.values(a.equipment).reduce((n, id) => n + (WARDROBE[a.items[id].type]?.weight ?? 0), 0) <= CARRY_LIMIT);
  a.items[ids.arming_sword].durability = 0; assert.match(wearBlock(a, ids.arming_sword), /broken/);
  assert.equal(new Set(Object.values(a.equipment)).size, Object.values(a.equipment).length, 'no item worn twice');
});

test('identity is the portrait identity and survives ageing and changing clothes', () => {
  const w = world(), before = appearanceOf(w, 'rowan'), p = portraitParams('rowan', {age: w.actors.rowan.age ?? 30});
  assert.deepEqual(before.identity.skin, p.skin); assert.equal(before.identity.hairStyle, p.hairStyle);
  buy(w, 'rowan', 'heraldic_surcoat'); wardrobeAction(w, 'rowan', {action: 'wear', item: Object.keys(w.actors.rowan.items)[0]});
  w.actors.rowan.age = (w.actors.rowan.age ?? 30) + 30;
  const after = appearanceOf(w, 'rowan');
  for (const k of ['skin', 'eyes', 'face', 'jaw', 'nose', 'hairStyle']) assert.deepEqual(after.identity[k], before.identity[k], k);
  assert.ok(after.identity.hair[2] >= before.identity.hair[2] || after.body.stage === 'elder');
  assert.equal(after.worn.cloak.heraldic, true);
});

test('heraldry belongs to the house: a family shares arms despite spelling variants; houses differ', () => {
  const w = world();
  assert.deepEqual(heraldryOf(w, w.actors['korben-mccray']), heraldryOf(w, w.actors.mccray));
  assert.deepEqual(heraldryOf(w, w.actors['zen-mccray']), heraldryOf(w, w.actors.mccray));
  assert.notDeepEqual(heraldryOf(w, w.actors.rowan), heraldryOf(w, w.actors.mccray));
  const h = heraldryOf(w, w.actors.rowan); assert.ok(['or', 'argent'].includes(h.field) !== ['or', 'argent'].includes(h.other), 'rule of tincture');
});

test('appearance privacy: self, adults in your kingdom; never minors, strangers abroad or concealed heirs', () => {
  const w = world();
  assert.ok(visibleAppearance(w, 'mccray'));
  assert.throws(() => visibleAppearance(w, 'mccray', 'korben-mccray'), /Not visible/, 'minor');
  const abroad = Object.values(w.actors).find(x => x.alive && x.age >= 18 && x.regionId !== w.actors.mccray.regionId);
  assert.throws(() => visibleAppearance(w, 'mccray', abroad.id), /Not visible/);
  const local = Object.values(w.actors).find(x => x.alive && x.age >= 18 && x.id !== 'mccray' && x.regionId === w.actors.mccray.regionId);
  assert.ok(visibleAppearance(w, 'mccray', local.id));
  w.protectedHeirs = {x: {heir: local.id, parent: 'someone', guardian: 'other', status: 'protected'}};
  assert.throws(() => visibleAppearance(w, 'mccray', local.id), /Not visible/, 'concealed heir');
});

test('HTTP: buy, wear, see it in /appearance; it persists across a server restart', async () => {
  let srv = await startServer();
  try {
    const t = await srv.join('Wardrobe Knight');
    const s = (await srv.call('/state', {token: t})).data;
    assert.equal((await srv.call('/wardrobe', {token: t, body: {action: 'buy', type: 'kettle_hat'}})).status, 200);
    const v = (await srv.call('/wardrobe', {token: t})).data;
    const hat = v.owned.find(o => o.type === 'kettle_hat');
    assert.ok(hat && v.catalogue.length >= 20 && v.appearance.identity);
    assert.equal((await srv.call('/wardrobe', {token: t, body: {action: 'wear', item: hat.id}})).status, 200);
    assert.equal((await srv.call('/appearance', {token: t})).data.worn.head.part, 'kettle');
    assert.equal((await srv.call('/wardrobe', {token: t, body: {action: 'wear', item: 'not-mine'}})).status, 400);
    assert.equal((await srv.call('/appearance?id=' + s.actor.id, {token: t})).status, 200);
    assert.equal((await srv.call('/appearance')).status, 401, 'appearance needs a session');
    await srv.stop({keep: true});
    srv = await startServer({}, {dir: srv.dir});
    const again = await srv.call('/appearance', {token: t});
    assert.equal(again.status, 200, 'the session survives a restart');
    assert.equal(again.data.worn.head.part, 'kettle', 'equipment is saved with the world');
  } finally { await srv.stop(); }
});
