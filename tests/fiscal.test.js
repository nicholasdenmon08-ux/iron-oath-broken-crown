import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalTick} from '../fiscal.js';
function fixture(){return {day:7,actors:{king:{id:'king',kind:'authority',alive:true,gold:1000},lord:{id:'lord',alive:true,age:40,rank:3,regionId:'r',gold:1000},common:{id:'common',alive:true,age:30,regionId:'r',gold:300}},regions:{r:{id:'r',owner:'king',population:10000,treasury:0,foodSupply:10,foodDemand:100,unrest:0}},fealty:{lord:{lord:'king',loyalty:60}}}}
const total=w=>Object.values(w.actors).reduce((s,a)=>s+a.gold,0)+w.regions.r.treasury;
test('emergency levy conserves gold and preserves household reserves',()=>{const w=fixture(),before=total(w);fiscalTick(w);assert.equal(total(w),before);assert.ok(w.regions.r.treasury>0);assert.ok(w.actors.lord.gold>=500);assert.ok(w.actors.common.gold>=200);assert.ok(w.regions.r.unrest>0);assert.ok(w.fealty.lord.loyalty<60);const snapshot=structuredClone(w);fiscalTick(w);assert.deepEqual(w,snapshot);});
test('human and Rowan rulers do not automatically set emergency taxes',()=>{for(const kind of ['player','rowan']){const w=fixture();if(kind==='rowan'){w.actors.king.id='rowan';}else w.actors.king.kind=kind;fiscalTick(w);assert.equal(w.regions.r.treasury,0);}});
