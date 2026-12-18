import test from 'node:test';
import assert from 'node:assert/strict';
import {contextFor,contextualScore} from '../variation.js';
const secret='server-only-test-secret';
const m={id:'m1',category:'military',issuerId:'king',authority:'vaelor'};
const a={id:'a',skill:50,trust:{king:80},divineFavor:{vaelor:60},leadership:90};
test('context is reproducible and sensitive to world pressure and relationships',()=>{const calm=contextFor(m,a,{unrest:0},secret,1);assert.deepEqual(calm,contextFor(m,a,{unrest:0},secret,1));const crisis=contextFor(m,a,{unrest:100,enemyStrength:100},secret,1);assert.ok(crisis.difficultyDelta>calm.difficultyDelta);assert.ok(calm.relationshipBonus>contextFor(m,{...a,trust:{},divineFavor:{}},{unrest:0},secret,1).relationshipBonus);});
test('different acceptors receive varied circumstances',()=>{const results=Array.from({length:30},(_,i)=>contextFor(m,{...a,id:String(i)},{unrest:20},secret,1));assert.ok(new Set(results.map(x=>x.event)).size>1);});
test('world changes and approach skills affect resolution',()=>{const context=contextFor(m,a,{unrest:20},secret,1);const mission={...m,assignment:{context,approach:'defend'}};assert.ok(contextualScore(mission,a,{unrest:20},secret,3)>contextualScore(mission,a,{unrest:80},secret,3));assert.ok(contextualScore(mission,a,{unrest:20},secret,3)>contextualScore(mission,{...a,leadership:10},{unrest:20},secret,3));});
