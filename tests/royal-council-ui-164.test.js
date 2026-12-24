// ROUND 164: Unit tests for Phase 6 Royal Council & Delegated Operations presenter & command builder
import test from 'node:test';
import assert from 'node:assert/strict';
import {presentRoyalCouncil, buildCouncilCommand, summarizeDomainCapacity} from '../dev/slice/royal-council-ui.js';

const sampleView = {
  kinds: {
    patrol: {title: 'Road patrols', offices: ['marshal', 'captain'], skill: 'leadership'},
    works: {title: 'Building works', offices: ['steward', 'castellan', 'regent'], skill: 'stewardship'},
  },
  auditFee: 10,
  patrolWeek: 24,
  most: 5000,
  domains: [{
    region: 'region-5',
    name: 'Westmark',
    used: 1,
    capacity: 3,
    spare: 840,
    officials: [
      {id: 'steward-1', name: 'Steward Maren Hale', office: 'steward', busy: 'op-1'},
      {id: 'captain-1', name: 'Captain Garrick Reed', office: 'captain', busy: null},
    ],
    castles: [{id: 'region-5-p0-c0-f0-fort', name: 'Castle Delmont', guards: 18, most: 30}],
    operations: [{
      id: 'op-1',
      kind: 'works',
      title: 'Building works',
      official: 'Steward Maren Hale',
      status: 'escalated',
      why: 'Budget cap reached',
      priority: 1,
      budget: 200,
      spent: 200,
      steps: 4,
      weeks: 6,
      starts: null,
      suspected: true,
      audited: false,
      loss: null,
    }],
  }],
};

test('presentRoyalCouncil separates personal turns from delegated operations and surfaces blockers & audit cues', () => {
  const p = presentRoyalCouncil(sampleView, {personalTurnsRemaining: 3});
  assert.equal(p.available, true);
  assert.equal(p.personalTurnsRemaining, 3);
  assert.match(p.personalTurnsNote, /without spending your personal turns/i);
  assert.match(p.personalTurnsNote, /Right of Absence/i);
  assert.equal(p.domains.length, 1);

  const d = p.domains[0];
  assert.equal(d.slotsFree, 2);
  assert.equal(d.availableOfficials.length, 1);
  assert.equal(d.canIssueNewOrder, true);

  const op = d.operations[0];
  assert.equal(op.budgetPct, 100);
  assert.equal(op.blocker, 'Budget cap reached');
  assert.equal(op.etaLabel, 'Week 4/6');
  const actionIds = op.actions.map(a => a.action);
  assert.ok(actionIds.includes('approve'));
  assert.ok(actionIds.includes('audit'));
  assert.ok(actionIds.includes('reassign'));
  assert.ok(actionIds.includes('cancel'));
});

test('buildCouncilCommand validates authoritative POST /royal-council payloads strictly', () => {
  assert.deepEqual(
    buildCouncilCommand('order', {region: 'region-5', kind: 'patrol', official: 'captain-1', budget: 120}, sampleView),
    {action: 'order', region: 'region-5', kind: 'patrol', official: 'captain-1', budget: 120},
  );
  assert.deepEqual(buildCouncilCommand('approve', {operation: 'op-1', budget: 350}, sampleView), {action: 'approve', operation: 'op-1', budget: 350});
  assert.deepEqual(buildCouncilCommand('priority', {operation: 'op-1', priority: 2}, sampleView), {action: 'priority', operation: 'op-1', priority: 2});
  assert.deepEqual(buildCouncilCommand('reassign', {operation: 'op-1', official: 'captain-1'}, sampleView), {action: 'reassign', operation: 'op-1', official: 'captain-1'});
  assert.deepEqual(buildCouncilCommand('audit', {operation: 'op-1'}, sampleView), {action: 'audit', operation: 'op-1'});
  assert.deepEqual(buildCouncilCommand('cancel', {operation: 'op-1'}, sampleView), {action: 'cancel', operation: 'op-1'});

  assert.throws(() => buildCouncilCommand('priority', {operation: 'op-1', priority: 9}, sampleView), /Priority/);
  assert.throws(() => buildCouncilCommand('approve', {operation: 'op-1', budget: 99999}, sampleView), /Budget/);
  assert.throws(() => buildCouncilCommand('order', {region: 'region-5', kind: 'bogus', official: 'captain-1', budget: 50}, sampleView), /Unknown operation kind/);
  assert.equal(summarizeDomainCapacity({used: 3, capacity: 3, officials: []}).canIssueNewOrder, false);
});
