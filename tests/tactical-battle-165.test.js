// ROUND 165: Deterministic tests for Lane B 3D Tactical Battlefield visualization (reusing Merlin's battle-plains.json)
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {battleTerrainHeight, formationLocalSlots, sampleBattleReplayAt, terrainKindAtCell} from '../dev/slice/battle-replay-player.js';

const replay = JSON.parse(readFileSync(new URL('./fixtures/battle-plains.json', import.meta.url), 'utf8'));

test('battle-plains.json loads with 18x12 @ 12m grid, 8 formations, and 14 turns', () => {
  assert.equal(replay.replayVersion, 1);
  assert.equal(replay.kind, 'battle');
  assert.equal(replay.grid.width, 18);
  assert.equal(replay.grid.height, 12);
  assert.equal(replay.grid.cellMetres, 12);
  assert.equal(replay.units.length, 8);
  assert.equal(replay.turns.length, 14);
  assert.equal(replay.outcome.winner, 0);
});

test('battleTerrainHeight lifts hill cells cleanly above plains', () => {
  let hillCell = null, plainCell = null;
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 18; x++) {
      const k = terrainKindAtCell(replay, x, y);
      if (k === 'hill' && !hillCell) hillCell = [x, y];
      if (k === 'plain' && !plainCell) plainCell = [x, y];
    }
  }
  assert.ok(hillCell && plainCell);
  const hHill = battleTerrainHeight(replay, (hillCell[0] + 0.5) * 12, (hillCell[1] + 0.5) * 12);
  const hPlain = battleTerrainHeight(replay, (plainCell[0] + 0.5) * 12, (plainCell[1] + 0.5) * 12);
  assert.ok(hHill > hPlain + 1.5, `expected hill (${hHill.toFixed(2)}) clearly above plain (${hPlain.toFixed(2)})`);
});

test('sampleBattleReplayAt interpolates turns deterministically and matches final authoritative outcome', () => {
  const sMid = sampleBattleReplayAt(replay, 6.5);
  const sMid2 = sampleBattleReplayAt(replay, 6.5);
  assert.deepEqual(sMid, sMid2);
  assert.ok(sMid.units.some(u => u.visible && u.mounted), 'cavalry visible on field');
  assert.ok(sMid.units.some(u => u.visible && !u.mounted), 'infantry visible on field');

  const sEnd = sampleBattleReplayAt(replay, replay.turns.length - 1);
  assert.equal(sEnd.finished, true);
  assert.equal(sEnd.sideTotals[0].alive, replay.outcome.report[0].survivors);
  assert.equal(sEnd.sideTotals[1].alive, replay.outcome.report[1].survivors);
  assert.equal(formationLocalSlots('cavalry', 'wedge', 7, 'u').length, 7);
});
