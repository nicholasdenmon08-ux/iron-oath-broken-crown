import test from 'node:test';import assert from 'node:assert/strict';import {seedWorld,recruit,trade,marry,birth,death,tick,train} from '../world.js';import {register,message} from '../safety.js';import {addActor} from '../engine.js';
const secret='test-secret-123456789';
test('seed and tick',()=>{const w=seedWorld();assert.equal(Object.values(w.actors).filter(a=>a.kind==='npc').length,600);tick(w,secret);assert.equal(w.day,1);assert.ok(Object.keys(w.missions).length);});
test('recruit and trade conserve gold',()=>{const w=seedWorld(),a=w.actors['npc-0-0'],r=w.regions[a.regionId],sum=a.gold+r.treasury;recruit(w,a.id,'levy',5);trade(w,a.id,'wood',2,true);train(w,a.id,'leadership');assert.equal(a.gold+r.treasury,sum);assert.equal(a.soldiers,5);});
test('family succession',()=>{const w=seedWorld();marry(w,'npc-0-0','npc-0-1');const child=birth(w,'npc-0-0','npc-0-1','child');assert.equal(death(w,'npc-0-0'),child.id);assert.equal(child.gold,200);});
test('age separation',()=>{const w=seedWorld();for(const id of ['a','b'])addActor(w,{id,kind:'player',gold:0,food:0,soldiers:0});register(w,'a','adult','a');register(w,'b','minor','b');assert.throws(()=>message(w,'a','b','hello'));});
