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

const investor=(id,gold)=>({id,gold,kind:'npc',alive:true,age:30,regionId:'r'});
const business=(id,owner,region,profit=500)=>({id,owner,region,profit,status:'active',shares:{[owner]:100}});
const fixture=(gold=1000)=>({day:30,actors:{a:investor('a',gold),b:investor('b',100)},regions:{r:{id:'r',treasury:100}},enterprises:{records:{x:business('x','b','r')},cargo:{},serial:0}});
test('gold conservation during investment',()=>{const w=fixture();investmentTick(w);assert.equal(w.actors.a.gold,900);assert.equal(w.actors.b.gold,200);assert.equal(w.enterprises.records.x.shares.a,10);assert.equal(w.actors.a.gold+w.actors.b.gold,1100);investmentTick(w);assert.equal(w.actors.a.gold,900);});
test('reserve protection during investment',()=>{const w=fixture(250);investmentTick(w);assert.equal(w.actors.a.gold,250);assert.equal(w.enterprises.records.x.shares.a,undefined);});
test('portfolio concentration limit during investment',()=>{const w=fixture();w.enterprises.records.y=business('y','b','r');w.enterprises.records.z=business('z','b','s');investmentTick(w);assert.equal(w.actors.a.gold,800);assert.equal(w.enterprises.records.x.shares.a,10);assert.equal(w.enterprises.records.y.shares.a,undefined);assert.equal(w.enterprises.records.z.shares.a,10);assert.equal(w.actors.a.gold+w.actors.b.gold,1100);});

// Ported from the rowan-queue task investment-exit-004 (tests only, no production change).
const exitFixture = (ownerGold = 500, holderKind = 'npc') => ({day: 30, regions: {r: {id: 'r'}}, actors: {
  b: {id: 'b', kind: 'npc', age: 30, alive: true, regionId: 'r', gold: ownerGold},
  a: {id: 'a', kind: holderKind, age: 30, alive: true, regionId: 'r', gold: 50}},
  enterprises: {records: {x: {id: 'x', owner: 'b', region: 'r', status: 'active', profit: 500, shares: {b: 90, a: 10}}}, cargo: {}, serial: 0}});
test('monthly NPC minority-share exit: the owner buys the holder out, conserving gold and shares', () => {
  const w = exitFixture(); investmentTick(w);
  const e = w.enterprises.records.x;
  assert.equal(w.actors.b.gold, 450); assert.equal(w.actors.a.gold, 100);
  assert.equal(e.shares.b, 100); assert.equal(e.shares.a, undefined);
  assert.equal(w.actors.a.gold + w.actors.b.gold, 550);
  assert.equal(Object.values(e.shares).reduce((n, x) => n + x, 0), 100);
  assert.equal(portfolioView(w, 'a').holdings.length, 0);
  investmentTick(w); assert.equal(w.actors.b.gold, 450, 'no repeat on the same day');
});
test('no exit when the owner would fall below the 200-gold reserve', () => {
  const w = exitFixture(240); investmentTick(w);
  assert.equal(w.actors.b.gold, 240); assert.equal(w.actors.a.gold, 50); assert.deepEqual(w.enterprises.records.x.shares, {b: 90, a: 10});
});
test('a player holder is never sold out autonomously', () => {
  const w = exitFixture(500, 'player'); investmentTick(w);
  assert.equal(w.actors.b.gold, 500); assert.equal(w.actors.a.gold, 50); assert.deepEqual(w.enterprises.records.x.shares, {b: 90, a: 10});
});
