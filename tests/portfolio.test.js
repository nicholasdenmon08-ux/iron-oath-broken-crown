import test from 'node:test';import assert from 'node:assert/strict';import {portfolioView} from '../portfolio.js';
test('portfolio reports only owned holdings and regional concentration',()=>{const w={actors:{a:{gold:100}},enterprises:{records:{x:{id:'x',owner:'b',shares:{a:20},region:'r',profit:100,status:'active'},y:{id:'y',owner:'c',region:'s',profit:100,status:'active'}}}};const p=portfolioView(w,'a');assert.equal(p.holdings.length,1);assert.equal(p.holdings[0].profit,20);assert.equal(p.concentration,1);assert.equal(p.reserveWarning,true);});
// Rowan bridge round-trip diagnostic 003.
