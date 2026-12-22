// Privacy regression suite for politics.js politicalView() (HOLD 7957474046 / Claude finding 7957426777).
// Verifies deny-by-default viewer-knowledge scoping across:
//   1. concealed heirs (hiddenHeirs)
//   2. minors and provisional ages (isMinor)
//   3. other player-controlled actors (isPlayer — location & allegiance never leaked)
//   4. remote lords outside observedRegions (no world-wide location/allegiance leak)
//   5. third-party private oaths even within the same region
//   6. positive cases (own sworn vassals, own liege, fellow vassals, same-region named nobles)
//   7. UI parity (stewardBriefing never mislabels unknown allegiance as "unsworn")
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {politicalView} from '../politics.js';
import {stewardBriefing} from '../integration-ui.js';

function makeFixture() {
  const w = seedWorld(600);
  // Concealed heir adult noble in viewer's region (region-5)
  w.actors['hidden-lord'] = {
    id: 'hidden-lord', name: 'Hidden Lord', kind: 'npc', alive: true, age: 25,
    rank: 3, regionId: 'region-5', realm: 'Westmark', gold: 100,
  };
  w.protectedHeirs = {
    'hidden-lord': {heir: 'hidden-lord', parent: 'some-parent', guardian: 'some-guardian', status: 'protected'},
  };
  // Minor & provisional-age nobles in viewer's region
  w.actors['minor-lord'] = {
    id: 'minor-lord', name: 'Young Lord', kind: 'npc', alive: true, age: 15,
    rank: 3, regionId: 'region-5', realm: 'Westmark', gold: 50,
  };
  w.actors['provisional-lord'] = {
    id: 'provisional-lord', name: 'Provisional Noble', kind: 'npc', alive: true, age: 22,
    provisionalAge: true, rank: 3, regionId: 'region-5', realm: 'Westmark', gold: 50,
  };
  // Other player-controlled actor in BOTH same region & remote region
  w.actors['other-player-local'] = {
    id: 'other-player-local', name: 'Player Local', kind: 'player', accountId: 'acc-local',
    alive: true, age: 28, rank: 4, regionId: 'region-5', realm: 'Westmark', gold: 200,
  };
  w.actors['other-player-remote'] = {
    id: 'other-player-remote', name: 'Player Remote', kind: 'player', accountId: 'acc-remote',
    alive: true, age: 30, rank: 4, regionId: 'region-1', realm: 'Ashford', gold: 200,
  };
  w.accounts['acc-local'] = {id: 'acc-local', actorId: 'other-player-local', ageBand: 'adult'};
  w.accounts['acc-remote'] = {id: 'acc-remote', actorId: 'other-player-remote', ageBand: 'adult'};
  // Same-region NPC lord with a PRIVATE oath to a third party (npc-5-1)
  w.fealty['npc-5-2'] = {lord: 'npc-5-1', loyalty: 42, arrears: 0, lastDay: 0, tribute: 2};
  // Remote NPC lord (region-0) not connected to delmont
  w.actors['remote-npc'] = {
    id: 'remote-npc', name: 'Remote Baron', kind: 'npc', alive: true, age: 35,
    rank: 3, regionId: 'region-0', realm: 'Yamamah', gold: 200,
  };
  w.fealty['remote-npc'] = {lord: 'npc-5-0', loyalty: 55, arrears: 0, lastDay: 0, tribute: 2};
  // Account with unknown ageBand treated as minor
  w.actors['unknown-ageband'] = {
    id: 'unknown-ageband', name: 'Unverified Lord', kind: 'npc', accountId: 'acc-unk',
    alive: true, age: 24, rank: 3, regionId: 'region-5', realm: 'Westmark', gold: 100,
  };
  w.accounts['acc-unk'] = {id: 'acc-unk', actorId: 'unknown-ageband', ageBand: 'unknown'};
  // Remote vassal sworn to delmont (should remain in vassals, but regionId hidden unless inSight and not player)
  w.actors['remote-vassal'] = {
    id: 'remote-vassal', name: 'Remote Vassal', kind: 'npc', alive: true, age: 31,
    rank: 2, regionId: 'region-2', realm: 'Northreach', gold: 100,
  };
  w.fealty['remote-vassal'] = {lord: 'delmont', loyalty: 77, arrears: 0, lastDay: 0, tribute: 2};
  // Pending request involving a concealed heir
  w.politics = {
    requests: {
      'r-hidden': {id: 'r-hidden', from: 'hidden-lord', to: 'delmont', action: 'offer oath', status: 'pending', day: 0},
      'r-public': {id: 'r-public', from: 'npc-5-0', to: 'delmont', action: 'offer oath', status: 'pending', day: 0},
    },
    titles: {}, holdings: {}, conditions: {}, factions: {}, serial: 2,
  };
  // Remote player vassal sworn to delmont: regionId must NOT leak even in vassals
  w.fealty['other-player-remote'] = {lord: 'delmont', loyalty: 66, arrears: 0, lastDay: 0, tribute: 2};
  return w;
}

test('negative privacy guards: excludes concealed heirs, minors, provisional ages, players & remote lords', () => {
  const w = makeFixture();
  const pv = politicalView(w, 'delmont');
  const ids = new Set(pv.lords.map(l => l.id));

  assert.equal(ids.has('hidden-lord'), false, 'concealed heir must be excluded');
  assert.equal(ids.has('minor-lord'), false, 'minor must be excluded');
  assert.equal(ids.has('provisional-lord'), false, 'provisional-age actor must be excluded');
  assert.equal(ids.has('unknown-ageband'), false, 'unknown ageBand account must fail closed');
  assert.equal(ids.has('other-player-local'), false, 'other local player actor excluded from discovery');
  assert.equal(ids.has('other-player-remote'), false, 'other remote player actor excluded from discovery');
  assert.equal(ids.has('remote-npc'), false, 'unrelated remote NPC lord excluded');
  assert.equal(pv.requests.some(r => r.id === 'r-hidden'), false, 'request from concealed heir redacted');
  assert.equal(pv.requests.some(r => r.id === 'r-public'), true, 'ordinary request still visible');

  // Player-controlled vassal's live location must NEVER leak in vassals[]
  const pVassal = pv.vassals.find(v => v.id === 'other-player-remote');
  assert.ok(pVassal, 'own sworn vassal remains visible to liege');
  assert.equal(pVassal.regionId, null, 'player-controlled vassal location never leaks');
  assert.equal(pVassal.fiefdom, null, 'player-controlled vassal fiefdom never leaks remotely');

  // Remote NPC vassal location hidden until observed
  const rVassal = pv.vassals.find(v => v.id === 'remote-vassal');
  assert.ok(rVassal);
  assert.equal(rVassal.regionId, null, 'remote NPC vassal live location hidden');
  assert.equal(rVassal.loyalty, 77);
});

test('same-region third-party private oath is denied; positive known relations succeed', () => {
  const w = makeFixture();
  const pv = politicalView(w, 'delmont');

  // Same-region lord with private third-party oath (npc-5-2 -> npc-5-1)
  const russel = pv.lords.find(l => l.id === 'npc-5-2');
  assert.ok(russel, 'same-region NPC adult lord is discoverable');
  assert.equal(russel.regionId, 'region-5');
  assert.equal(russel.swornTo, null, 'private third-party oath must NOT leak even in same region');
  assert.equal(russel.loyalty, null, 'third-party loyalty must NOT leak');
  assert.equal(russel.allegianceStatus, 'unknown');

  // Own sworn vassal mccray (positive case)
  const mccray = pv.lords.find(l => l.id === 'mccray');
  assert.ok(mccray);
  assert.equal(mccray.swornTo, 'delmont');
  assert.equal(mccray.loyalty, 85);
  assert.equal(mccray.allegianceStatus, 'vassal');

  // Same-region public canon lord Thomas Humphreys (Bryn y Ddraig)
  const thomas = pv.lords.find(l => l.id === 'npc-5-0');
  assert.ok(thomas);
  assert.equal(thomas.fiefdom, 'Bryn y Ddraig');
  assert.equal(thomas.swornTo, null);
  assert.equal(thomas.allegianceStatus, 'unknown');

  // Viewer perspective of mccray: sees delmont as liege and nat-stevenson as fellow vassal
  const mpv = politicalView(w, 'mccray');
  const d = mpv.lords.find(l => l.id === 'delmont');
  assert.ok(d, 'vassal sees own liege');
  assert.equal(d.allegianceStatus, 'liege');
  assert.equal(d.loyalty, null, 'vassal does not see liege loyalty');
  const nat = mpv.lords.find(l => l.id === 'nat-stevenson');
  assert.ok(nat, 'vassal sees fellow vassal sworn to same liege');
  assert.equal(nat.allegianceStatus, 'fellow-vassal');
  assert.equal(nat.loyalty, null, 'vassal never sees fellow vassal private loyalty');
});

test('guardian can see own concealed ward if eligible adult in region, unrelated viewer cannot', () => {
  const w = makeFixture();
  w.actors['some-guardian'] = {
    id: 'some-guardian', name: 'Ward Guardian', kind: 'npc', alive: true, age: 40,
    rank: 3, regionId: 'region-0', realm: 'Yamamah', gold: 100,
  };
  const remoteGuardianPv = politicalView(w, 'some-guardian');
  const delmontPv = politicalView(w, 'delmont');
  assert.equal(delmontPv.lords.some(l => l.id === 'hidden-lord'), false, 'unrelated viewer in same region cannot see concealed heir');
  assert.equal(remoteGuardianPv.lords.some(l => l.id === 'hidden-lord'), false, 'guardian outside region does not gain remote tracking');
  // Once guardian stands in the same region, their own ward is visible to them only
  w.actors['some-guardian'].regionId = 'region-5';
  const localGuardianPv = politicalView(w, 'some-guardian');
  assert.equal(localGuardianPv.lords.some(l => l.id === 'hidden-lord'), true, 'guardian in same region sees own ward');
  assert.equal(politicalView(w, 'delmont').lords.some(l => l.id === 'hidden-lord'), false, 'unrelated viewer still denied');
});

test('API/UI parity: stewardBriefing never claims hidden/unconfirmed lords are unsworn', () => {
  const w = makeFixture();
  const pv = politicalView(w, 'delmont');
  const state = {
    day: 5,
    actor: w.actors.delmont,
    region: w.regions['region-5'],
    life: {populationCapacity: {workers: 5998, recruitable: 1198}},
    politics: pv,
    campaigns: [],
    properties: [],
  };
  const brief = stewardBriefing(state);
  assert.ok(brief.localOther.some(l => l.id === 'npc-5-2'));
  assert.ok(brief.objectives.some(o => /no confirmed oath/i.test(o.text)));
  assert.ok(!brief.objectives.some(o => /\bunsworn\b/i.test(o.text)), 'UI never mislabels unknown allegiance as unsworn');
});
