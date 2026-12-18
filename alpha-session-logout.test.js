import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,sessionActor,revokeSession,issueRecovery,recoverAccount} from './access.js';
test('logout persists and does not revoke another player',()=>{
 const w={accounts:{a:{id:'a'},b:{id:'b'}}};
 const a=createSession(w,'a'),b=createSession(w,'b'),key=issueRecovery(w,'a');
 revokeSession(w,a);
 const restored=JSON.parse(JSON.stringify(w));
 assert.equal(sessionActor(restored,a),null);
 assert.equal(sessionActor(restored,b),'b');
 const next=recoverAccount(restored,key);
 assert.equal(sessionActor(restored,next.token),'a');
 assert.equal(sessionActor(restored,b),'b');
});
