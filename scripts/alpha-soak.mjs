import {seedWorld,tick} from '../world.js';
import assert from 'node:assert/strict';
const days=Number(process.argv[2]??365);assert(Number.isSafeInteger(days)&&days>0&&days<=3650);
const w=seedWorld(600),start=Date.now();
for(let i=0;i<days;i++){tick(w,'alpha-soak-fixed-seed');for(const a of Object.values(w.actors)){for(const k of ['gold','food','soldiers'])assert(Number.isFinite(a[k])&&a[k]>=0,`day ${w.day}: ${a.id} invalid ${k}`);}for(const r of Object.values(w.regions)){for(const k of ['treasury','population','foodSupply'])assert(Number.isFinite(r[k])&&r[k]>=0,`day ${w.day}: ${r.id} invalid ${k}`);}if((i+1)%30===0||i+1===days)console.log(JSON.stringify({day:w.day,living:Object.values(w.actors).filter(a=>a.alive).length,gold:Object.values(w.actors).reduce((n,a)=>n+a.gold,0),regions:Object.values(w.regions).map(r=>({id:r.id,food:r.foodSupply,reserve:r.grainReserve??0,population:r.population,demand:r.foodDemand,unrest:r.unrest,treasury:r.treasury})),elapsedMs:Date.now()-start}));}
console.log(JSON.stringify({passed:true,days,elapsedMs:Date.now()-start}));
