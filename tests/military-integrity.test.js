import test from 'node:test';
import assert from 'node:assert/strict';
import {compactAction} from '../fealty.js';
test('feudal muster conserves unit composition',()=>{const w={day:1,actors:{v:{id:'v',alive:true,age:30,regionId:'r',soldiers:10,army:{archer:4,levy:6}},l:{id:'l',alive:true,age:40,regionId:'r',soldiers:5,army:{levy:5}}},fealty:{v:{lord:'l',levy:{status:'pledged',count:4}}}};compactAction(w,'l',{action:'muster',vassal:'v'});assert.equal(w.actors.v.soldiers,6);assert.equal(w.actors.l.soldiers,9);assert.equal(w.actors.l.army.archer,4);for(const a of Object.values(w.actors))assert.equal(Object.values(a.army).reduce((s,n)=>s+n,0),a.soldiers);});
