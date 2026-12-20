// Regression coverage for changes ported by hand from origin/rowan-realism-trade (see docs/phase-3-reconcile.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import {enterpriseAction as act} from '../enterprise.js';

const fixture = () => ({day: 1, actors: {a: {id: 'a', alive: true, age: 30, gold: 1000, regionId: 'r'}},
  regions: {r: {id: 'r', treasury: 1000, population: 10000, neighbors: ['q'], market: {food: 2000}}, q: {id: 'q', treasury: 1000, market: {food: 10}}}});
const total = w => w.actors.a.gold + w.regions.r.treasury + w.regions.q.treasury;

test('ported 8acb40b: no cargo purchase or sale while travelling or on an exploration journey', () => {
  for (const away of [w => { w.travel = {a: {destination: 'q', due: 9}}; }, w => { w.exploration = {journeys: {a: {destination: 'x', due: 9}}}; }]) {
    const w = fixture(), e = act(w, 'a', {action: 'found', name: 'House'});
    const c = act(w, 'a', {action: 'buy', business: e.id, good: 'food', count: 10});
    const before = structuredClone(w);
    away(w);
    assert.throws(() => act(w, 'a', {action: 'buy', business: e.id, good: 'food', count: 10}), /cargo unavailable/);
    w.actors.a.regionId = 'q';
    assert.throws(() => act(w, 'a', {action: 'sell', business: e.id, cargo: c.id}), /transport cargo/);
    assert.equal(total(w), total(before), 'refused trades move no gold');
    assert.equal(w.enterprise?.cargo?.[c.id]?.status ?? c.status, 'held');
    delete w.travel; delete w.exploration;
    act(w, 'a', {action: 'sell', business: e.id, cargo: c.id});
    assert.equal(c.status, 'sold', 'trade resumes once arrived');
  }
});
