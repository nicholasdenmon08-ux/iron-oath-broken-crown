import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BUDGETS, REQUIRED_EXTENSIONS} from '../model3d-gate.js';

test("Merlin's copy of the model budgets is the game's own table", () => {
  const copy = JSON.parse(readFileSync(new URL('../tools/merlin/budgets.json', import.meta.url), 'utf8'));
  assert.deepEqual(copy.tiers, JSON.parse(JSON.stringify(BUDGETS)));
  assert.deepEqual([...copy.requiredExtensions].sort(), [...REQUIRED_EXTENSIONS].sort());
});
