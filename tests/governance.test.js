import test from 'node:test';
import assert from 'node:assert/strict';
import {governanceAction as act,governanceView,governanceTick} from '../governance.js';
function fixture(){return {day:1,actors:{king:{id:'king',alive:true,age:40,regionId:'foreign'},steward:{id:'steward',alive:true,age:30,regionId:'r'},merchant:{id:'merchant',kind:'npc',alive:true,age:30,regionId:'r',gold:20}},regions:{r:{id:'r',realm:'A',owner:'king',treasury:100,foodSupply:10,market:{food:50}},foreign:{id:'foreign',realm:'B'}},travel:{}}}
const appoint=w=>act(w,'king',{action:'appoint',region:'r',advisor:'steward',limit:20});
const accept=w=>act(w,'steward',{action:'answer',region:'r',accept:true});
const relief=(w,amount)=>act(w,'steward',{action:'relief',region:'r',amount,supplier:'merchant'});
test('remote ruler retains ownership and advisor must consent',()=>{const w=fixture();appoint(w);assert.equal(governanceView(w,'king').domains[0].mode,'remote');assert.throws(()=>relief(w,10));accept(w);relief(w,10);assert.equal(w.regions.r.owner,'king');assert.equal(w.regions.r.treasury,90);assert.equal(w.actors.merchant.gold,30);assert.equal(w.regions.r.foodSupply,20);assert.equal(w.regions.r.market.food,40);assert.throws(()=>relief(w,11));});
test('revocation and succession terminate delegated power',()=>{const w=fixture();appoint(w);accept(w);act(w,'king',{action:'revoke',region:'r'});assert.throws(()=>relief(w,1));appoint(w);accept(w);w.regions.r.owner='merchant';assert.throws(()=>relief(w,1));assert.equal(governanceView(w,'steward').appointments.length,0);});
test('unauthorized appointment and absent advisor rejected',()=>{const w=fixture();assert.throws(()=>act(w,'merchant',{action:'appoint',region:'r',advisor:'steward',limit:20}));appoint(w);accept(w);w.travel.steward={};assert.throws(()=>relief(w,1));});

test('regent relief uses region rather than office key',()=>{const w=fixture();act(w,'king',{action:'appoint',region:'r',office:'regent',advisor:'steward',limit:20});act(w,'steward',{action:'answer',region:'r',office:'regent',accept:true});act(w,'steward',{action:'relief',region:'r',office:'regent',amount:5,supplier:'merchant'});assert.equal(w.regions.r.foodSupply,15);});
test('foreign standing orders arrive after three days',()=>{const w=fixture();appoint(w);accept(w);act(w,'king',{action:'orders',region:'r',reserve:100,relief:false,defense:false});const x=w.governance.appointments.r;assert.equal(x.orders,undefined);w.day=3;governanceTick(w);assert.equal(x.orders,undefined);w.day=4;governanceTick(w);assert.equal(x.orders.relief,false);});
