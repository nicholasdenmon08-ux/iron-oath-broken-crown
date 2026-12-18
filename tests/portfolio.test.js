import test from 'node:test';import assert from 'node:assert/strict';import {portfolioView} from '../portfolio.js';
import {investmentTick} from '../enterprise.js';

test('portfolio reports only owned holdings and regional concentration', () => {
  const w = {
    actors: {
      a: { gold: 100 },
    },
    enterprises: {
      records: {
        x: {
          id: 'x',
          owner: 'b',
          shares: { a: 20 },
          region: 'r',
          profit: 100,
          status: 'active',
        },
        y: {
          id: 'y',
          owner: 'c',
          region: 's',
          profit: 100,
          status: 'active',
        },
      },
    },
  };
  const p = portfolioView(w, 'a');
  assert.equal(p.holdings.length, 1);
  assert.equal(p.holdings[0].profit, 20);
  assert.equal(p.concentration, 1);
  assert.equal(p.reserveWarning, true);
});

test('gold conservation during investment', () => {
  const w = {
    actors: {
      a: { gold: 1000 },
    },
    enterprises: {
      records: {
        x: {
          id: 'x',
          owner: 'a',
          shares: { a: 100 },
          region: 'r',
          profit: 100,
          status: 'active',
        },
      },
    },
  };
  const s = investmentTick(w);
  assert.equal(w.actors['a'].gold, 900);
});

test('reserve protection during investment', () => {
  const w = {
    actors: {
      a: { gold: 100, reserve: 100 },
    },
    enterprises: {
      records: {
        x: {
          id: 'x',
          owner: 'a',
          shares: { a: 100 },
          region: 'r',
          profit: 100,
          status: 'active',
        },
      },
    },
  };
  const s = investmentTick(w);
  assert.equal(w.actors['a'].reserve, 100);
});

test('portfolio concentration limit during investment', () => {
  const w = {
    actors: {
      a: { gold: 1000 },
    },
    enterprises: {
      records: {
        x: {
          id: 'x',
          owner: 'a',
          shares: { a: 100 },
          region: 'r',
          profit: 100,
          status: 'active',
        },
        y: {
          id: 'y',
          owner: 'a',
          shares: { a: 100 },
          region: 's',
          profit: 100,
          status: 'active',
        },
      },
    },
  };
  const s = investmentTick(w);
  assert.equal(w.actors['a'].gold, 800);
});
