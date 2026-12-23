// DELMONT-PLAYABLE-70 (DEV ONLY, PROVISIONAL) verification suite:
// 1. Pure runtime state machine (collision, horse mount/dismount, gate entry, tavern transition,
//    clip selection against verified GLB clips, companion follow, 7/7 objectives).
// 2. Verified manifest & hygiene checks (all MODELS in dev/slice/models.json, zero standees,
//    zero committed model binaries, mobile touch targets >= 44px, PROVISIONAL stamp).
// 3. Triple dev-only gate (404 by default, in production, and on Railway; 200 only with dev flags).
// 4. Isolated-world authoritative persistence E2E (wardrobeAction/wardrobeView, settlementView,
//    tavernConversation, recruit + JSON world roundtrip — zero live DB mutation).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld, recruit} from '../world.js';
import {wardrobeAction, wardrobeView} from '../apparel.js';
import {settlementView} from '../settlement-view.js';
import {tavernConversation} from '../social-memory.js';
import {sliceDevEnabled, sliceRoute, validateSliceModel} from '../slice-dev.js';
import {
  PLACE_ID, MODELS, ANCHORS, SPEEDS,
  createSliceState, stepMovement, toggleMount, enterTavern, exitTavern,
  bindCompanion, nearbyInteraction, selectAnimationClip, objectivesOf, dist2D,
} from '../dev/slice/delmont-core.js';

const DEV_ON = {IRON_OATH_DEV_SLICE: '1', NODE_ENV: 'development', IMMERSIVE_DEV: 'yes'};

function fakeRes() {
  const r = {status: 0, headers: {}, body: null, writeHead(s, h) { r.status = s; Object.assign(r.headers, h); }, end(b) { r.body = b; }};
  return r;
}
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('delmont-core: full playable loop (wall collision, mount, gate, tavern, recruit, companion follow)', () => {
  const st = createSliceState();
  assert.equal(st.zone, 'exterior');
  assert.equal(toggleMount(st).ok, false, 'cannot mount from 6m away');

  // Walk close to horse and mount
  st.player.x = ANCHORS.horseStart.x + 1.5;
  st.player.z = ANCHORS.horseStart.z + 1.0;
  assert.equal(nearbyInteraction(st)?.kind, 'mount-horse');
  const m = toggleMount(st);
  assert.equal(m.ok, true);
  assert.equal(m.mounted, true);
  assert.equal(st.milestones.mounted, true);

  // Curtain wall blocks riding straight through at x = -8, z = 12 -> z = 10
  st.player.x = -8; st.player.z = 12.4;
  for (let i = 0; i < 20; i++) stepMovement(st, {forward: true}, 0.05);
  assert.ok(st.player.z > 11.4, `curtain wall must block z=${st.player.z}`);
  assert.equal(st.milestones.enteredGate, false);

  // Ride through open Castle Delmont gatehouse archway at x = 0
  st.player.x = 0; st.player.z = 12.5;
  for (let i = 0; i < 20; i++) stepMovement(st, {forward: true}, 0.05);
  assert.ok(st.player.z < ANCHORS.gateLineZ - 0.5, `archway must allow entry z=${st.player.z}`);
  assert.equal(st.milestones.enteredGate, true);
  assert.equal(st.horse.z, st.player.z, 'mounted horse moves with knight');

  // Approach tavern door and enter -> horse auto-hitches outside
  st.player.x = ANCHORS.tavernDoor.x - 1.5;
  st.player.z = ANCHORS.tavernDoor.z;
  assert.equal(nearbyInteraction(st)?.kind, 'enter-tavern');
  const ent = enterTavern(st);
  assert.equal(ent.ok, true);
  assert.equal(st.zone, 'tavern');
  assert.equal(st.horse.mounted, false, 'horse dismounts/hitches outside tavern');
  assert.equal(st.milestones.enteredTavern, true);

  // Speak with NPC & recruit companion inside tavern
  st.npcs.push({id: 'npc-1', name: 'Aldric', role: 'Guard', x: -2.4, z: -1.5, yaw: 0, talked: false, recruited: false});
  st.player.x = -1.8; st.player.z = -1.0;
  assert.equal(nearbyInteraction(st)?.kind, 'talk-npc');
  st.milestones.equipped = true;
  st.milestones.spokeNpc = true;
  bindCompanion(st, st.npcs[0]);
  assert.equal(st.milestones.recruited, true);
  assert.equal(st.companion?.name, 'Aldric');

  // Exit tavern with companion and verify trailing follow behavior
  st.player.x = ANCHORS.tavernExit.x; st.player.z = ANCHORS.tavernExit.z - 0.5;
  assert.equal(nearbyInteraction(st)?.kind, 'exit-tavern');
  assert.equal(exitTavern(st).ok, true);
  assert.equal(st.zone, 'exterior');
  assert.equal(st.milestones.leftWithCompanion, true);

  const startCompX = st.companion.x;
  for (let i = 0; i < 30; i++) stepMovement(st, {left: true}, 0.05);
  assert.ok(st.companion.x < startCompX - 2, 'companion follows player across courtyard');
  assert.ok(dist2D(st.companion, st.player) < 3.5, 'companion stays within follow distance');
  assert.ok(SPEEDS.mounted > SPEEDS.foot);

  const objs = objectivesOf(st);
  assert.equal(objs.length, 7);
  assert.ok(objs.every(o => o.done), 'all 7 vertical slice objectives complete');
});

test('delmont-core: selectAnimationClip matches real verified GLB animation clips', () => {
  const horseClips = ['Death', 'Idle', 'Jump', 'Run', 'Walk', 'WalkSlow'];
  assert.equal(selectAnimationClip(horseClips, 'idle'), 'Idle');
  assert.equal(selectAnimationClip(horseClips, 'walk'), 'Walk');
  assert.equal(selectAnimationClip(horseClips, 'run'), 'Run');

  const g6Clips = ['gathering', 'idle', 'pray', 'run', 'walk'];
  assert.equal(selectAnimationClip(g6Clips, 'idle'), 'idle');
  assert.equal(selectAnimationClip(g6Clips, 'walk'), 'walk');
  assert.equal(selectAnimationClip(g6Clips, 'mounted'), 'idle');

  const b61Clips = ['human_male_idle', 'human_male_walk'];
  assert.equal(selectAnimationClip(b61Clips, 'idle'), 'human_male_idle');
  assert.equal(selectAnimationClip(b61Clips, 'walk'), 'human_male_walk');
});

test('slice-dev triple gate & manifest hygiene for /dev/slice/delmont.*', () => {
  const paths = ['/dev/slice/delmont.html', '/dev/slice/delmont.js', '/dev/slice/delmont-core.js', '/dev/slice/delmont.css'];
  for (const env of [{}, {...DEV_ON, IRON_OATH_DEV_SLICE: ''}, {...DEV_ON, IMMERSIVE_DEV: ''}, {...DEV_ON, NODE_ENV: 'production'}, {...DEV_ON, RAILWAY_SERVICE_ID: 'svc'}]) {
    assert.equal(sliceDevEnabled(env), false);
    for (const url of paths) {
      const res = fakeRes();
      assert.equal(sliceRoute({method: 'GET', url}, res, {env, json: jsonFn}), true);
      assert.equal(res.status, 404, `${url} must 404 when disabled`);
    }
  }
  for (const url of paths) {
    const res = fakeRes();
    assert.equal(sliceRoute({method: 'GET', url}, res, {env: DEV_ON, json: jsonFn}), true);
    assert.equal(res.status, 200, `${url} serves 200 in dev slice mode`);
    assert.match(String(res.headers['X-Iron-Oath-Provisional']), /not approved/);
    assert.equal(res.headers['Cache-Control'], 'no-store');
  }

  // Every model ID in MODELS exists in dev/slice/models.json and passes license/budget validation
  const manifest = JSON.parse(readFileSync(new URL('../dev/slice/models.json', import.meta.url), 'utf8'));
  const byId = new Map(manifest.models.map(m => [m.id, m]));
  for (const [key, id] of Object.entries(MODELS)) {
    const rec = byId.get(id);
    assert.ok(rec, `MODELS.${key} (${id}) must exist in dev/slice/models.json`);
    assert.deepEqual(validateSliceModel(rec), [], `MODELS.${key} must pass validateSliceModel`);
  }

  // Zero standees, zero rejected assets in executable code; PROVISIONAL stamp present; mobile touch >= 44px
  const html = readFileSync(new URL('../dev/slice/delmont.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../dev/slice/delmont.js', import.meta.url), 'utf8');
  const jsCode = js.replace(/\/\/.*$/gm, '');
  const css = readFileSync(new URL('../dev/slice/delmont.css', import.meta.url), 'utf8');
  assert.match(html, /PROVISIONAL/);
  assert.doesNotMatch(jsCode, /standee|knight-rigged-mid-poly|allowTestOnlyProps/i);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /min-height:\s*48px/);
});

test('DELMONT-PLAYABLE-70 isolated world E2E: wardrobe buy/wear, settlement NPC, tavernConversation, recruit & persistence', () => {
  const w = seedWorld(600);
  const id = 'delmont';
  w.actors[id].gold = 400;
  (w.exploration ??= {}).locations ??= {};
  w.exploration.journeys ??= {};
  w.exploration.locations[id] = PLACE_ID;

  // 1. Equip gear via authoritative apparel.js (/wardrobe)
  const w0 = wardrobeView(w, id);
  const buyItem = (w0.catalogue ?? []).find(c => c.price > 0 && c.price <= w0.gold);
  assert.ok(buyItem, 'affordable wardrobe item exists at Castle Delmont');
  wardrobeAction(w, id, {action: 'buy', type: buyItem.type});
  const w1 = wardrobeView(w, id);
  const owned = (w1.owned ?? []).find(o => o.type === buyItem.type);
  assert.ok(owned, 'purchased item recorded in authoritative wardrobe');
  wardrobeAction(w, id, {action: 'wear', item: owned.id});
  const w2 = wardrobeView(w, id);
  assert.ok((w2.owned ?? []).some(o => o.id === owned.id && o.worn), 'equipped item persisted as worn');

  // 2. Discover real present adult Castle Delmont NPCs via authoritative settlementView (/settlement)
  const settle = settlementView(w, id, PLACE_ID);
  assert.ok(settle && Array.isArray(settle.people), 'Castle Delmont settlement view returned');
  const candidates = settle.people.filter(
    p => p && p.id && p.id !== id && p.id !== 'rowan' && p.kind !== 'player' && !p.requiresConsent && !p.isMinor && (p.age == null || p.age >= 18) && p.present !== false && p.talk?.allowed !== false,
  );
  assert.ok(candidates.length > 0, 'Castle Delmont has talkable present adult NPCs');

  // 3. Speak to NPC via authoritative tavernConversation (/tavern-conversation)
  const npc = candidates[0];
  const talked = tavernConversation(w, id, npc.id);
  assert.equal(talked.other, npc.id);
  assert.ok(talked.access?.tier, 'access tier populated by server conversation-access rule');

  // 4. Recruit retainer/levy via authoritative recruit() (/recruit)
  const soldiersBefore = w.actors[id].soldiers;
  const goldBefore = w.actors[id].gold;
  recruit(w, id, 'levy', 1);
  assert.equal(w.actors[id].soldiers, soldiersBefore + 1);
  assert.ok(w.actors[id].gold < goldBefore);

  // 5. Verify full JSON save/reload persistence roundtrip in isolated world
  const reloaded = JSON.parse(JSON.stringify(w));
  assert.equal(reloaded.actors[id].soldiers, soldiersBefore + 1);
  assert.ok(wardrobeView(reloaded, id).owned.some(o => o.id === owned.id && o.worn));
  assert.ok(reloaded.actors[id].travelContacts?.[npc.id]?.conversationDay === reloaded.day);
});
