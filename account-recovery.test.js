import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,sessionActor,issueRecovery,recoverAccount} from './access.js';
test('recovery survives serialization, rotates key and revokes only matching sessions',()=>{
 let w={accounts:{a:{id:'a'},b:{id:'b'}}};
 const a=createSession(w,'a'),b=createSession(w,'b'),key=issueRecovery(w,'a');
 assert.notEqual(w.accounts.a.recoveryDigest,key);
 w=JSON.parse(JSON.stringify(w));
 const next=recoverAccount(w,key);
 assert.equal(sessionActor(w,a),null);
 assert.equal(sessionActor(w,b),'b');
 assert.equal(sessionActor(w,next.token),'a');
 assert.throws(()=>recoverAccount(w,key));
 assert.notEqual(next.recoveryKey,key);
 assert.throws(()=>recoverAccount(w,'0'.repeat(64)));
});
