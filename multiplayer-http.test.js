import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';
test('private multiplayer admission, isolation, logout and durable recovery', {timeout:150000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'iron-alpha-'));let child;
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const base='http://127.0.0.1:'+port,operator='test-operator-secret-123456789-abcdef';
 async function call(path,body,token){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:res.status,data:await res.json()};}
 async function start(){child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',WORLD_SECRET:'test-world-secret-123456789',OPERATOR_SECRET:operator,WORLD_FILE:join(dir,'world.json'),WORLD_DB:'',NPC_COUNT:'600',RUN_CLOCK:'no',ALPHA_INVITE_ONLY:'yes'},stdio:['ignore','ignore','pipe']});let stderr='';child.stderr.on('data',c=>{stderr=(stderr+c).slice(-8000)});for(let i=0;i<300;i++){if(child.exitCode!==null)throw Error('Server exited '+child.exitCode+': '+stderr);try{if((await fetch(base)).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Server did not start: '+stderr);}
 async function stop(){if(child&&child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}child=null;}
 try{await start();
 assert.notEqual((await call('/join',{name:'Uninvited'})).status,200);
 assert.equal((await call('/operator/alpha/invite',{})).status,403);
 const invite=async()=>{const r=await call('/operator/alpha/invite',{},operator);assert.equal(r.status,200);return r.data.invite;};
 const a=await call('/join',{name:'Alpha One',alphaInvite:await invite(),homeland:'region-0'});
 const b=await call('/join',{name:'Alpha Two',alphaInvite:await invite(),homeland:'region-1'});
 assert.equal(a.status,200);assert.equal(b.status,200);
 const sa=await call('/state',undefined,a.data.token),sb=await call('/state',undefined,b.data.token);
 assert.equal(sa.status,200);assert.equal(sb.status,200);assert.notEqual(sa.data.actor.id,sb.data.actor.id);assert.equal(sa.data.day,sb.data.day);
 assert.equal((await call('/logout',{},a.data.token)).status,200);
 assert.equal((await call('/state',undefined,a.data.token)).status,401);
 await stop();await start();
 const recovered=await call('/recover',{key:a.data.recoveryKey});assert.equal(recovered.status,200);
 const after=await call('/state',undefined,recovered.data.token);assert.equal(after.data.actor.id,sa.data.actor.id);assert.equal(after.data.actor.gold,sa.data.actor.gold);
 assert.equal((await call('/state',undefined,b.data.token)).status,200);
 assert.notEqual((await call('/recover',{key:a.data.recoveryKey})).status,200);
 const roster=await call('/operator/alpha/accounts',undefined,operator);assert.equal(roster.status,200);const account=roster.data.find(x=>x.name==='Alpha Two');assert.ok(account);
 assert.equal((await call('/operator/alpha/account',{id:account.id,suspended:true},operator)).status,200);
 assert.equal((await call('/state',undefined,b.data.token)).status,401);
 assert.notEqual((await call('/recover',{key:b.data.recoveryKey})).status,200);
 assert.equal((await call('/operator/alpha/account',{id:account.id,suspended:false},operator)).status,200);
 // Recovery is rate limited per IP; restart clears the test server's limiter.
 await stop();await start();const restored=await call('/recover',{key:b.data.recoveryKey});assert.equal(restored.status,200);assert.equal((await call('/state',undefined,restored.data.token)).data.actor.id,sb.data.actor.id);
 }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
