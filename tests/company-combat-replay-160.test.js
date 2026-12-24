// ROUND 160: Deterministic tests for 10v10 company skirmish replay playback (reusing Clive's 2f902c61 fixture)
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SUPPORTED_DUEL_FORMATS, cueForCompanyAct} from '../dev/slice/personal-combat-fx.js';
import {
  computeCompanyLineSlot,
  buildCompanySkirmishPlan,
  sampleCompanySkirmishAt,
} from '../dev/slice/company-combat-replay.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/company-10v10.json', import.meta.url), 'utf8'));

test('SUPPORTED_DUEL_FORMATS includes 10v10 and company per Clive contract', () => {
  assert.ok(SUPPORTED_DUEL_FORMATS.includes('10v10'));
  assert.ok(SUPPORTED_DUEL_FORMATS.includes('company'));
  assert.ok(SUPPORTED_DUEL_FORMATS.includes('1v1'));
  assert.ok(SUPPORTED_DUEL_FORMATS.includes('5v5'));
});

test('cueForCompanyAct respects parried counter-blow hurting the attacker without computing damage', () => {
  const act = {
    by: 'south-3',
    action: 'heavy',
    target: 'north-2',
    result: 'parried',
    damage: 14,
    struck: 'south-3',
    hp: 58,
    status: 'fighting',
  };
  const cue = cueForCompanyAct(act, {roundIndex: 2, actIndex: 4, startMs: 1200});
  assert.equal(cue.counterBlowToAttacker, true);
  assert.equal(cue.struckId, 'south-3');
  assert.equal(cue.damage, 14);
  assert.equal(cue.struckHp, 58);
  assert.equal(cue.cueKind, 'parry');
});

test('buildCompanySkirmishPlan stages all 20 fighters and matches Clive 2f902c61 fixture outcomes byte-for-byte', () => {
  assert.equal(fixture.replayVersion, 1);
  assert.equal(fixture.kind, 'skirmish');
  assert.equal(fixture.fighters.length, 20);
  assert.equal(fixture.rounds.length, 19);

  const plan = buildCompanySkirmishPlan(fixture);
  assert.equal(plan.authoritativeOnly, true);
  assert.equal(plan.fighters.length, 20);
  assert.equal(plan.rounds.length, 19);
  assert.equal(plan.outcome.winner, fixture.outcome.winner);
  assert.equal(plan.outcome.rounds, fixture.outcome.rounds);
  assert.ok(plan.totalMs > 5000);

  // Commanders sit at center front of opposite lines facing each other
  const c0 = computeCompanyLineSlot(fixture.fighters[0]);
  const c1 = computeCompanyLineSlot(fixture.fighters[10]);
  assert.equal(c0.x, 0);
  assert.equal(c1.x, 0);
  assert.ok(c0.z < 0 && c1.z > 0);
  assert.equal(c0.yaw, 0);
  assert.equal(c1.yaw, Math.PI);

  // Every parried act in Clive's fixture must map struckId === act.by
  const parries = plan.cues.filter(c => c.result === 'parried');
  assert.ok(parries.length > 0, 'fixture should include parry counter-blows');
  for (const p of parries) {
    assert.equal(p.counterBlowToAttacker, true);
    assert.equal(p.struckId, p.by);
  }

  // Final sampled frame must match every fighter's authoritative final HP & status verbatim
  const endFrame = sampleCompanySkirmishAt(plan, plan.totalMs);
  assert.equal(endFrame.finished, true);
  assert.equal(endFrame.outcome.winner, 0);
  const byId = new Map(endFrame.fighters.map(f => [f.id, f]));
  for (const expected of fixture.outcome.fighters) {
    const got = byId.get(expected.id);
    assert.ok(got, 'fighter present: ' + expected.id);
    assert.equal(got.status, expected.status, expected.id + ' status');
    assert.equal(got.hp, expected.hp, expected.id + ' hp');
  }
});

test('sampleCompanySkirmishAt is deterministic across repeated calls and shows mid-battle melee closing', () => {
  const plan = buildCompanySkirmishPlan(fixture);
  const midMs = Math.round(plan.totalMs * 0.45);
  const a = sampleCompanySkirmishAt(plan, midMs);
  const b = sampleCompanySkirmishAt(plan, midMs);
  assert.deepEqual(a, b);
  assert.equal(a.fighters.length, 20);
  assert.equal(a.sideStats.length, 2);
  // At least one fighter should have closed distance from their initial line Z
  const moved = a.fighters.some(f => {
    const home = plan.fighters.find(x => x.id === f.id).home;
    return Math.hypot(f.x - home.x, f.z - home.z) > 0.5;
  });
  assert.ok(moved, 'combatants should close distance during melee engagements');
});

test('syncBattleReplayTurnToFormations accepts Lane B battle replay at 12m cells with clean separation', async () => {
  const {syncBattleReplayTurnToFormations} = await import('../dev/slice/tactical-formations.js');
  const battle = {
    replayVersion: 1,
    kind: 'battle',
    grid: {width: 18, height: 12, cellMetres: 12},
    weather: 'clear',
    sides: [
      {side: 0, house: 'delmont', arms: {field: 'argent', other: 'sable', division: 'fess', charge: 'crescent', colours: {field: '#e8e4d8', other: '#23201d'}}},
      {side: 1, house: 'harle', arms: {field: 'gules', other: 'or', division: 'per-bend', charge: 'boar', colours: {field: '#a3272a', other: '#d4a93a'}}},
    ],
    units: [
      {id: 'u0', side: 0, name: 'Delmont Cavalry', type: 'cavalry', initial: 40, mounted: true},
      {id: 'u1', side: 1, name: 'Harle Infantry', type: 'infantry', initial: 60, mounted: false},
    ],
    turns: [{
      turn: 1,
      events: ['Charge'],
      units: [
        {id: 'u0', x: 4, y: 5, facing: [1, 0], count: 40, morale: 85, formation: 'wedge', routed: false, withdrawn: false, offField: false},
        {id: 'u1', x: 5, y: 5, facing: [-1, 0], count: 54, morale: 78, formation: 'line', routed: false, withdrawn: false, offField: false},
      ],
    }],
    outcome: {status: 'resolved', winner: 0, turns: 1},
  };
  const synced = syncBattleReplayTurnToFormations(battle, 0);
  assert.equal(synced.cellMetres, 12);
  assert.equal(synced.formations.length, 2);
  // Centers at (4.5*12=54, 5.5*12=66) and (5.5*12=66, 5.5*12=66) -> 12m apart
  let minGap = 999;
  for (const a of synced.formations[0].soldiers) {
    for (const b of synced.formations[1].soldiers) {
      minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z));
    }
  }
  assert.ok(minGap > 3.0, 'expected >3m inter-formation clearance at 12m cells, got ' + minGap.toFixed(2));
});
