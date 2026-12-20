// Modular character appearance driven by real possessions: wardrobe and crafted combat pieces, heraldic
// surcoats and mounts, carried into the inspect view and the battlefield commander token.
import test from 'node:test'; import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {appearanceOf} from '../appearance.js';
import {buyApparel, wear, takeOff} from '../apparel.js';
import {inspectArmy} from '../inspect-view.js';
import {declareWar} from '../strategy.js';
import {engage} from '../tactical/encounter.js';
import {tacticalView} from '../tactical/engine.js';
function knight() {
  const w = seedWorld(), a = w.actors['npc-0-0']; a.age = 30; a.gold = 3000;
  for (const type of ['great_helm', 'mail_hauberk', 'heraldic_surcoat', 'heater_shield', 'arming_sword', 'destrier']) wear(w, a.id, buyApparel(w, a.id, type).id);
  return {w, a};
}
test('appearance follows the worn items: helm shape, armour, heraldic surcoat and shield, horse', () => {
  const {w, a} = knight(), ap = appearanceOf(w, a.id);
  assert.equal(ap.worn.head.part, 'greathelm'); assert.equal(ap.worn.torso.mat, 'mail');
  assert.ok(ap.worn.cloak.heraldic && ap.worn.off.heraldic); assert.equal(ap.worn.mount.mat, 'grey'); assert.ok(ap.mounted);
  assert.match(ap.heraldry.colours.field, /^#[0-9a-f]{6}$/i);
  takeOff(w, a.id, 'mount'); assert.ok(!appearanceOf(w, a.id).mounted);
});
test('crafted combat pieces are visible unless a wardrobe item fills the place', () => {
  const w = seedWorld(), a = w.actors['npc-0-1']; a.age = 30;
  a.items = {d: {id: 'd', type: 'dueling_blade', durability: 90, history: []}}; a.equipment = {combat: 'd'};
  assert.equal(appearanceOf(w, a.id).worn.main.part, 'sword');
  a.items.s = {id: 's', type: 'bearded_axe', durability: 100, history: []}; a.equipment.main = 's';
  assert.equal(appearanceOf(w, a.id).worn.main.part, 'axe');
  a.items.d.durability = 0; delete a.equipment.main; assert.equal(appearanceOf(w, a.id).worn.main, undefined, 'a broken blade is not shown');
});
test('the inspect view and the battlefield token carry the commander as seen in person', () => {
  const {w, a} = knight(); a.gold = 3000; recruit(w, a.id, 'sword', 10);
  assert.equal(inspectArmy(w, a.id, a.id).commanderLook.worn.head.part, 'greathelm');
  const b = w.actors['npc-1-0']; b.age = 30; b.gold = 500; b.regionId = a.regionId; recruit(w, b.id, 'spear', 10); declareWar(w, 'region-0', 'region-1');
  const rec = engage(w, a.id, b.id, 'test-secret-123456');
  const c = tacticalView(rec.state, 1).units.find(u => u.commander?.id === a.id).commander;
  assert.equal(c.look.worn.mount.mat, 'grey'); assert.ok(c.heraldry.colours.field); assert.ok(c.mounted); assert.ok(c.armour.includes('Great helm'));
});
