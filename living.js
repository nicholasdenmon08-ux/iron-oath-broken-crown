import {startTrust} from './trust-store.js';
import {draw} from './variation.js';
import {householdAction} from './household.js';
import {higherAction} from './higher-sacred.js';
const adult=a=>a?.alive&&a.age>=18&&a.kind==='npc';
const available=(w,a)=>adult(a)&&!w.travel?.[a.id]&&!w.warLedger?.captives?.[a.id];
const clamp=(n)=>Math.max(-100,Math.min(100,n));
export function livingTick(w,secret){
 const s=w.living??={lastDay:-1,history:[],strategy:null};if(s.lastDay===w.day)return;s.lastDay=w.day;
 const note=(event,detail)=>s.history.push({day:w.day,event,...detail});
 for(const l of Object.values(w.companions?.letters??{})){
  if(l.status!=='delivered'||l.reaction||l.due<w.day-14)continue;
  const a=w.actors[l.to],b=w.actors[l.from];if(!available(w,a)||!adult(b))continue;
  if(l.sealed&&!l.authentication&&a.gold>=5&&(l.subject==='alliance'||l.subject==='warning'||draw(secret,l.id,'verify')<.35))householdAction(w,a.id,{action:'authenticate',letter:l.id});
  if(l.authentication==='false seal'){l.reaction='rejected false seal';continue;}
  if(l.sealed&&!l.authentication&&['warning','alliance'].includes(l.subject))continue;
  if(!l.sealed&&['warning','alliance'].includes(l.subject)){l.reaction='awaiting authenticated counsel';continue;}
  if(typeof a.trust!=='object'||a.trust===null)a.trust={};
  const delta={counsel:2,trade:3,alliance:4,warning:-2}[l.subject]??0;
  a.trust[b.id]=clamp(startTrust(a,b.id)+delta);l.reaction='considered '+l.subject;
 }
 if(w.day%7===0){
  const a=w.actors.rowan;
  if(a?.alive&&!w.warLedger?.captives?.rowan){
   const candidates=Object.values(w.regions).map(r=>({region:r.id,goal:r.foodSupply<r.foodDemand?'provisions':'stability',score:r.unrest+(r.foodSupply<r.foodDemand?40:0)})).sort((a,b)=>b.score-a.score||a.region.localeCompare(b.region));
   const best=candidates[0],old=candidates.find(x=>x.region===s.strategy?.region);
   if(best&&(!old||best.score>old.score+15||s.strategy.goal!==old.goal)){s.strategy={...best,started:w.day};note('strategy revised',{region:best.region,goal:best.goal});}
   const r=w.regions[s.strategy?.region];if(r&&a.gold>=35&&s.strategy.goal==='provisions'&&r.foodSupply<r.foodDemand&&a.food>=10){a.food-=10;r.foodSupply+=10;note('provisions dispatched',{region:r.id,amount:10});}
  }
  for(const t of Object.values(w.higherSacred?.trials??{})){
   if(t.status!=='open')continue;const a=w.actors[t.target],j=w.actors[t.judge];
   if(!a?.alive||!j?.alive){t.status='closed without verdict';continue;}
   if(available(w,a)&&!t.defense)try{higherAction(w,a.id,{action:'testify',trial:t.id,plea:'deny'});}catch{}
   if(available(w,j)&&w.day>=t.day+3&&t.defense)try{higherAction(w,j.id,{action:'verdict',trial:t.id,institution:t.institution,verdict:t.defense==='admit'?'censure':'acquit'});}catch{}
  }
 }
 s.history=s.history.slice(-200);
}
