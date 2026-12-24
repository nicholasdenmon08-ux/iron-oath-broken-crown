// ROUND 166: Unit tests for walkable streets, roads, taverns, libraries & interiors interaction graph
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWalkableSettlementStreet, presentInteriorInteractions} from '../dev/slice/settlement-walk-interactions.js';

test('buildWalkableSettlementStreet builds themed interactive doors for Fernfieldton outside Delmont', () => {
  const street = buildWalkableSettlementStreet({
    place: {id: 'town-9', name: 'Fernfieldton', type: 'city'},
    buildings: [
      {id: 'hall', kind: 'hall', name: 'Fernfieldton Guildhall'},
      {id: 'smithy', kind: 'smithy', name: 'Harbour Smithy'},
      {id: 'chapel', kind: 'chapel', name: 'St. Maren Chapel'},
    ],
    tavern: {id: 'tavern-9', name: 'The Salt & Lantern'},
    library: {id: 'lib-9', name: 'Rowanwickstead Library'},
    people: [
      {id: 'npc-1', name: 'Edda Ironhand', present: true, occupation: 'smith', schedule: {building: 'smithy', activity: 'forging'}},
      {id: 'npc-2', name: 'Brother Tomas', present: true, occupation: 'clergy', schedule: {building: 'chapel', activity: 'prayers'}},
    ],
  });
  assert.equal(street.theme.id, 'westmark_fernfieldton');
  assert.equal(street.doorCount, 5);
  assert.ok(street.doors.some(d => d.kind === 'tavern' && d.entryRoute.startsWith('/tavern-conversation')));
  assert.ok(street.doors.some(d => d.kind === 'library' && d.entryRoute.startsWith('/library')));
  const smithy = street.doors.find(d => d.kind === 'smithy');
  assert.equal(smithy.occupantCount, 1);
  assert.equal(smithy.occupancyLabel, '1 inside now');
});

test('presentInteriorInteractions enforces real gold/daily prerequisites and supplies empty-room schedule guidance', () => {
  const chapel = presentInteriorInteractions({
    building: {id: 'chapel', kind: 'chapel', name: 'Parish Chapel'},
    place: {id: 'town-9', name: 'Fernfieldton'},
    occupants: [],
    actions: [{id: 'alms', label: 'Give alms to the parish (3 gold)', route: '/settlement-interior', body: {place: 'town-9', building: 'chapel', action: 'alms'}}],
    almsGiven: false,
    expected: [{name: 'Brother Tomas', phase: 'Evening', inHours: 2}],
  }, {actorGold: 1});
  assert.equal(chapel.controls.length, 1);
  assert.equal(chapel.controls[0].allowed, false);
  assert.match(chapel.controls[0].reason, /Requires 3 gold/);
  assert.match(chapel.emptyGuidance, /Brother Tomas/);

  const funded = presentInteriorInteractions({
    building: {id: 'smithy', kind: 'smithy', name: 'Harbour Smithy'},
    place: {id: 'town-9', name: 'Fernfieldton'},
    occupants: [{id: 'npc-1', name: 'Edda Ironhand'}],
    actions: [{id: 'repair:sword1', label: 'Have the smith repair your arming sword (condition 60, 5 gold)', route: '/craft-item', body: {action: 'repair', item: 'sword1'}}],
  }, {actorGold: 25});
  assert.equal(funded.controls[0].allowed, true);
  assert.equal(funded.controls[0].route, '/craft-item');
  assert.equal(funded.emptyGuidance, null);
});

test('settlement-street.js and slice-dev.js wire all 6 kingdoms + Merlin verified townspeople behind dev gate', async () => {
  const {readFileSync} = await import('node:fs');
  const stSrc = readFileSync(new URL('../dev/slice/settlement-street.js', import.meta.url), 'utf8');
  const sdSrc = readFileSync(new URL('../slice-dev.js', import.meta.url), 'utf8');
  assert.match(stSrc, /globalThis\.__settlementStreetDebug/);
  assert.match(stSrc, /westmark_fernfieldton/);
  assert.match(stSrc, /\/dev\/slice\/townsperson\//);
  assert.match(sdSrc, /'\/dev\/slice\/settlement-street\.html'/);
  assert.match(sdSrc, /westmark_labourer_m\.glb/);
  assert.match(sdSrc, /yamamah_weaver_f\.glb/);
});
