import test from 'node:test';
import assert from 'node:assert/strict';
import {demographics,demographicTick,demographicCapacity,populationPolicy} from '../demography.js';
const fixture=()=>({day:28,regions:{r:{id:'r',owner:'a',population:10000,foodSupply:5000,foodDemand:1000,treasury:1000}},actors:{a:{id:'a',alive:true,age:30,kind:'npc',regionId:'r',gold:100}}});
test('cohort accounting and famine effects',()=>{const a=fixture(),b=fixture();b.regions.r.foodSupply=0;demographicTick(a);demographicTick(b);const d=demographics(a.regions.r),e=demographics(b.regions.r);assert.equal(a.regions.r.population,10000+d.births-d.deaths);assert(d.births>e.births);assert(d.deaths<e.deaths);const n=a.regions.r.population;demographicTick(a);assert.equal(a.regions.r.population,n);});
test('mobilization reduces labor capacity',()=>{const w=fixture(),r=w.regions.r,n=demographicCapacity(r).workers;r.mobilizedPopulation=500;assert.equal(demographicCapacity(r).workers,n-500);});
test('population program preserves funded gold',()=>{const w=fixture(),r=w.regions.r;populationPolicy(w,'a','r','familySupport',90);demographicTick(w);assert.equal(r.treasury+w.actors.a.gold+demographics(r).programs.familySupport.remaining,1100);assert.throws(()=>populationPolicy(w,'a','r','familySupport',90));});
