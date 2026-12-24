import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createLiveCastle, STALE_MS} from '../live-castle.js';
import {startServer, OPERATOR} from './support/isolated-server.mjs';

const at = (x, z, more = {}) => ({scene: 'basic', zone: 'exterior', x, z, yaw: 0, mounted: false, horse: [-3, 24, 0], ...more});
const rig = () => { let t = 1000; const c = createLiveCastle({now: () => t}); return {c, wait: ms => { t += ms; }, go: (id, body, o = {}) => c.exchange({place: 'castle', id, name: id.toUpperCase(), body, still: () => true, ...o})}; };

test('each player gets the other: name, place, facing, on foot or mounted', () => {
  const {go, wait} = rig(); { const {mine, ...first} = go('a', at(0, 30)); assert.deepEqual(first, {slot: 0, others: []}); assert.match(mine, /^[0-9a-f]{12}$/); } const b = go('b', at(2, 30)); assert.equal(b.slot, 1); assert.equal(b.others[0].name, 'A');
  wait(100); const seen = go('a', at(0.5, 30, {mounted: true, horse: [0.5, 30, 1]})).others[0]; assert.deepEqual([seen.id, seen.x, seen.z, seen.mounted], ['b', 2, 30, false]); assert.equal(go('b', at(2, 30)).others[0].mounted, true);
});
test('nobody can leap across the castle', () => { const {go, wait} = rig(); go('a', at(0, 30)); wait(100); const r = go('a', at(0, -10)); assert.equal(r.back.z, 30); for (let i = 1; i <= 10; i++) { wait(110); assert.equal(go('a', at(0, 30 - i * 0.95)).back, undefined, 'a galloping horse is allowed'); } });
test('quiet, departed and hidden players are not shown', () => {
  const {go, wait, c} = rig(); go('a', at(0, 30)); wait(STALE_MS + 1); assert.deepEqual(go('b', at(0, 30)).others, []); go('a', at(0, 30)); assert.deepEqual(go('b', at(0, 30), {still: () => false}).others, []);
  go('a', at(0, 30)); assert.deepEqual(go('b', at(0, 30), {hidden: () => true}).others, []); assert.equal(c.size('castle'), 2); go('a', {leave: true}); assert.deepEqual(go('b', at(0, 30)).others, []);
});
test('players in different scenes of the same castle are not mixed: their coordinates mean different places', () => { const {go} = rig(); go('a', at(0, 30)); assert.deepEqual(go('b', at(0, 30, {scene: 'showcase'})).others, []); assert.equal(go('c', at(90, -90, {scene: 'showcase'})).others[0].name, 'B'); assert.throws(() => go('a', at(90, -90)), /Invalid position/); });
test('nonsense is refused', () => { const {go} = rig(); for (const bad of [{}, at(NaN, 0), at(900, 0), at(0, 0, {zone: '__proto__'}), at(0, 0, {scene: 'constructor'}), at(0, 0, {scene: undefined}), at(0, 0, {mounted: 'yes'}), at(0, 0, {horse: [0, 0]}), at(0, 0, {zone: 'tavern', mounted: true}), at('1', 0)]) assert.throws(() => go('a', bad), /Invalid position/); });

test('on a real server: two allowed players at the castle see each other move; others are refused; nothing is saved', {timeout: 180000}, async () => {
  const CASTLE = 'region-5-p0-c0-f0-fort', env = {OPERATOR_SECRET: OPERATOR, ALPHA_INVITE_ONLY: 'yes', IRON_OATH_PREVIEW_3D: '1', PREVIEW_3D_ACTORS: 'delmont,mccray', PREVIEW_3D_ACCOUNTS: ''}; let s = await startServer(env);
  const claim = async id => (await s.call('/join', {body: {alphaInvite: (await s.call('/operator/alpha/canonical-invite', {token: OPERATOR, body: {id}})).data.invite}})).data.token, send = (token, body) => s.call('/live/castle', {token, body});
  try {
    const n = await claim('delmont'), c = await claim('mccray'), k = await claim('korben-mccray'); await s.stop({keep: true});
    const file = s.dir + '/world.json', w = JSON.parse(readFileSync(file, 'utf8')); w.exploration ??= {journeys: {}, locations: {}, encounters: {}}; for (const id of ['delmont', 'mccray', 'korben-mccray']) { w.actors[id].regionId = 'region-5'; w.exploration.locations[id] = CASTLE; } writeFileSync(file, JSON.stringify(w)); s = await startServer(env, {dir: s.dir});
    assert.equal((await send(n, at(0, 30))).status, 200); const seen = (await send(c, at(2, 30))).data.others; assert.equal(seen.length, 1); assert.equal(seen[0].name, 'Lord Delmont');
    await send(n, at(0, 28)); assert.equal((await send(c, at(2, 30))).data.others[0].z, 28); assert.equal((await send(k, at(0, 30))).status, 404); assert.notEqual((await send(undefined, at(0, 30))).status, 200); assert.equal((await send(n, {x: 1})).status, 400);
    await Promise.all(Array.from({length: 120}, () => send(n, at(0, 28)))).then(r => assert.ok(r.every(x => x.status === 200), 'the ordinary request limit does not stop movement'));
    assert.ok(!readFileSync(file, 'utf8').includes('"horse":['), 'positions are never written to the save');
  } finally { await s.stop(); }
});

test('what someone wears is sent once, and again only when it changes', () => {
  const {c} = rig(); let worn = 'helm'; const go = (id, looks) => c.exchange({place: 'castle', id, name: id, body: at(0, 30, {looks}), still: () => true, look: () => ({worn: id === 'a' ? worn : 'x'})});
  go('a'); const first = go('b').others[0]; assert.deepEqual(first.look, {worn: 'helm'}); assert.equal(go('b', [first.rev]).others[0].look, undefined); assert.ok(go('b', ['wrong']).others[0].look);
});
test('the detailed castle shows the others through its hook: joined with their dress, moved, dressed again, and gone when you leave', async () => {
  const {connectPlayers} = await import('../showcase-3d-entry.js'), log = []; let given = null, on = true;
  const mp = {me: () => ({zone: 'exterior', x: 0, z: 22, yaw: 0, mounted: false, horse: [0, 0, 0]}), place: p => log.push(['place', p.x]), join: (id, name, look) => { log.push(['join', id, name, look.figure]); return {update: p => log.push(['at', p.x, p.speed]), dress: l => log.push(['dress', l.figure]), remove: () => log.push(['gone'])}; }};
  await connectPlayers({contentWindow: {__showcaseMultiplayer: mp}}, {send: async () => ({}), alive: () => on, start: o => { given = o; return {draw() {}, stop() {}}; }, raf: () => {}});
  assert.equal(given.me().scene, 'showcase'); const p = await given.join('m', 'Lord McCray', {figure: 'man'}); p.update({x: 3, pace: 2}); p.dress({figure: 'woman'}); p.remove(); given.onSlot(1); given.onBack({zone: 'hall', x: 9}); given.onBack({zone: 'exterior', x: 9});
  assert.deepEqual(log, [['join', 'm', 'Lord McCray', 'man'], ['at', 3, 2], ['dress', 'woman'], ['gone'], ['place', 1.8], ['place', 9]]);
  assert.equal(await connectPlayers({contentWindow: {}}, {send: null, tries: 2, wait: async () => {}}), null, 'a scene without the hook shows nobody else');
});
test('a player is told when their own arms or gear change, once per change, so their own knight is dressed again too', async () => {
  const {startLive} = await import('../live-peers.js'), replies = [{slot: 0, mine: 'a', others: []}, {slot: 0, mine: 'a', others: []}, {slot: 0, mine: 'b', others: []}, {slot: 0, others: []}], did = []; let turn = null;
  const live = startLive({send: async m => m.leave ? {} : replies.shift(), me: () => ({x: 0}), join: async () => null, onMine: () => did.push('dress'), now: () => 0, wait: f => { turn = f; return 1; }, unwait: () => {}});
  for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 5)); if (i < 3) await turn(); } live.stop(); assert.deepEqual(did, ['dress', 'dress']);
});
test('the detailed castle dresses the player\'s own knight from what the server sends, not always as House Delmont', async () => {
  const {readFileSync} = await import('node:fs'), s = readFileSync(new URL('../dev/slice/delmont-showcase.js', import.meta.url), 'utf8'), {heraldryToClothStyle} = await import('../dev/slice/character-appearance.js');
  assert.ok(!s.includes('st?.me')); assert.match(s, /own = wd\?\.appearance/); const at = s.indexOf('dressPlayer = () => {'), body = s.slice(at, s.indexOf('dressPlayer();', at));
  for (const x of ['playerTabard?.recolor', 'playerGear?.tintShield', 'setGearVisibility', 'applyHorseHeraldry(playerHorseRig']) assert.ok(body.includes(x), x);
  const mccray = heraldryToClothStyle({heraldry: {house: 'McCray', field: 'azure', other: 'or', charge: 'star', division: 'chevron', colours: {field: '#234', other: '#dc4'}}}, 'mccray', 'Ser Aldric McCray'); assert.equal(mccray.houseKey, 'mccray'); assert.equal(mccray.field, '#234'); assert.equal(mccray.shape, 'star');
});

test('a shield with no charge stays empty in the castle, as McCray\'s is in the game; Delmont keeps the crescent', async () => {
  const {heraldryToClothStyle} = await import('../dev/slice/character-appearance.js'), arms = {house: 'mcray', field: 'or', other: 'azure', division: 'plain', charge: 'none', colours: {field: '#d4a93a', other: '#2b4f8c'}}, style = heraldryToClothStyle({heraldry: arms}, 'x', 'Ser Aldric McCray');
  assert.deepEqual([style.houseKey, style.field, style.division, style.shape], ['mccray', '#d4a93a', 'plain', 'none']);
  assert.equal(heraldryToClothStyle({heraldry: {house: 'delmont', charge: 'none'}}, 'delmont', 'Lord Delmont').shape, 'crescent');
  assert.equal(heraldryToClothStyle(null, 'x', 'Ser Aldric McCray').shape, 'star', 'with no arms known, the house default is still used');
});
