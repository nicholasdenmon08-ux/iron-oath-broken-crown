import {createHash} from 'node:crypto';
import {seedWorld,tick} from '../world.js';
import {auditWorld,financialSnapshot} from '../alpha-integrity.js';
import {performance} from 'node:perf_hooks';
const days=Number(process.argv[2]??30), population=Number(process.argv[3]??600), seed=process.argv[4]??'alpha-lab-1';
if(!Number.isSafeInteger(days)||days<1||days>36500||!Number.isSafeInteger(population)||population<1||population>10000)throw Error('Invalid scenario');
const w=seedWorld(population), start=performance.now(), initial=financialSnapshot(w).trackedTotal;
const subsystemDrift={};let previous=initial, driftDays=0, issueDays=0, famineDays=0, maxTickMs=0, firstDrift=null, firstIssue=null;
for(let i=0;i<days;i++){
 const t=performance.now();let last=financialSnapshot(w).trackedTotal;tick(w,createHash('sha256').update(seed).digest('hex'),(name,state)=>{const now=financialSnapshot(state).trackedTotal;if(now!==last)subsystemDrift[name]=(subsystemDrift[name]??0)+now-last;last=now;});maxTickMs=Math.max(maxTickMs,performance.now()-t);
 const audit=auditWorld(w), total=audit.financial.trackedTotal, delta=total-previous;
 if(delta!==0){driftDays++;firstDrift??={day:w.day,delta};}
 if(!audit.ok){issueDays++;firstIssue??={day:w.day,issues:audit.issues.slice(0,20)};}
 previous=total;
 const regions=Object.values(w.regions), famine=regions.filter(r=>r.foodSupply<r.foodDemand).length;
 if(famine===regions.length)famineDays++;
 if((i+1)%30===0||i+1===days)console.log(JSON.stringify({type:'checkpoint',day:w.day,living:Object.values(w.actors).filter(a=>a.alive).length,totalGold:total,netGoldChange:total-initial,driftDays,issueDays,famineDays,regions:regions.map(r=>({id:r.id,food:r.foodSupply,demand:r.foodDemand,treasury:r.treasury,unrest:r.unrest,population:r.population})),elapsedMs:Math.round(performance.now()-start)}));
}
const elapsedMs=performance.now()-start;
console.log(JSON.stringify({type:'summary',seed,days,population,initialGold:initial,finalGold:previous,driftDays,firstDrift,subsystemDrift,issueDays,firstIssue,famineDays,elapsedMs,meanTickMs:elapsedMs/days,maxTickMs,heapBytes:process.memoryUsage().heapUsed,passed:issueDays===0&&driftDays===0&&famineDays===0}));
if(process.env.STRICT_LAB==='1'&&(issueDays||driftDays||famineDays))process.exitCode=1;
