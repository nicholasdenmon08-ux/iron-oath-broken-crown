import {estateAction,estates} from './estates.js';
import {advancementAction} from './advancement.js';
import {successionAction,claimBasis} from './succession.js';
import {reviewWill} from './wills.js';
export function inheritanceAmbitionTick(w){for(const r of Object.values(w.familyGrants??{})){if(r.choice!=='withhold'||r.ambitionResolved||w.day<r.day+7)continue;const c=w.actors[r.childId],p=w.actors[r.parentId];if(!c?.alive||!p?.alive)continue;r.ambitionResolved=true;c.ambition=c.personality?.courage>=70?'military_glory':'independent_fortune';c.influence=(c.influence??0)+2;(c.memories??=[]).push({day:w.day,event:'A fortune of my own',parentId:p.id});}}

// Long-term aims (multi-year goals that drive choices). Autonomous NPC adults only: players choose for themselves and
// Rowan follows only Rowan's own motives (rowan.js), so neither is ever given an aim here.
// Each NPC holds one aim (a.intentions.aim) for up to two years, chosen from their lifelong ambition:
//   wealth   (wealth, independent_fortune) save to a target purse: the weekly intention becomes "save" (no reputation spending)
//   land     (security)                   own property: buys a free home or farm in their region when affordable
//   office   (influence)                  hold an office: joins their profession's guild (guild votes favour the able),
//                                          a court office, or leadership of an institution or guild
//   mastery  (knowledge)                  advance their profession by 60 experience (weekly intention "study")
//   standing (family)                     marry well: a noble spouse or one of higher rank (autonomy.chooseSpouse looks
//                                          first for a local partner of higher rank while this aim is held)
//   renown   (military_glory)             earn 5 renown
// Achieved aims add influence and are recorded; an aim unmet after two years is "thwarted" and adds a grievance.
// A noble (rank 3+) whose office, land, standing or renown aim is thwarted, and who has a bloodline basis
// (succession.claimBasis), founds a claim; discontented NPC vassals (loyalty under 40) rally to it. A claim is pressed
// (succession.enforceClaim, with its majority-of-vassals rule) only against an NPC incumbent, never a player or Rowan.
// Every gold movement goes through the existing validated actions (estate purchase, guild fee, claim enforcement).
export const AIM_YEARS=2,AIM_DAYS=730;
const AIM_OF={wealth:'wealth',independent_fortune:'wealth',security:'land',influence:'office',knowledge:'mastery',family:'standing',military_glory:'renown'};
const autonomous=a=>a?.alive&&a.kind==='npc'&&a.id!=='rowan'&&!a.accountId&&(a.age??0)>=18&&!a.provisionalAge;
const bestXp=a=>Math.max(0,...Object.values(a.professions??{}).filter(p=>p?.active).map(p=>p.xp??0));
const slot=id=>{let h=0;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;return h%7;};
function aimIndex(w){
 const owners=new Set(Object.values(w.estates?.records??{}).map(r=>r.owner)),offices=new Set();
 for(const o of Object.values(w.court?.offices??{}))offices.add(o.holder);
 for(const g of Object.values(w.advancement?.guilds??{}))if(g.leader)offices.add(g.leader);
 for(const i of Object.values(w.institutions?.records??{}))if(i.leader)offices.add(i.leader);
 const sold=new Set(Object.values(w.estates?.records??{}).map(r=>r.place+':'+r.kind)),free={};
 for(const p of Object.values(w.geography?.places??{}))if(['site','fiefdom','village'].includes(p.type)&&!p.owner)for(const kind of ['home','farm'])if(!sold.has(p.id+':'+kind))(free[p.region]??=[]).push({place:p.id,kind});
 return {owners,offices,free};
}
export function adoptAim(w,a,idx=aimIndex(w)){
 let goal=AIM_OF[a.ambition]??'wealth';
 // Land, office and standing are states: once secured they are not re-won each week; the NPC turns to building a purse.
 if(['land','office','standing'].includes(goal)&&aimMet(w,a,{goal},idx))goal='wealth';
 const p=a.intentions??={principles:'duty',fear:'poverty',lifelong:a.ambition??'security',stage:0,history:[]};
 const aim={goal,since:w.day,review:w.day+AIM_DAYS};
 if(goal==='wealth'){aim.target=Math.max(300,Math.ceil((a.gold??0)*1.5/10)*10);}
 if(goal==='mastery')aim.target=bestXp(a)+60;
 if(goal==='renown')aim.target=(a.renown??0)+5;
 return p.aim=aim;
}
export function aimMet(w,a,aim,idx){
 switch(aim.goal){
  case 'wealth':return (a.gold??0)>=aim.target;
  case 'land':return idx.owners.has(a.id);
  case 'office':return idx.offices.has(a.id);
  case 'mastery':return bestXp(a)>=aim.target;
  case 'standing':{const s=w.actors[a.spouse];return !!s?.alive&&((s.rank??0)>=3||(s.rank??0)>(a.rank??0));}
  case 'renown':return (a.renown??0)>=aim.target;
 }
 return false;
}
function pursue(w,a,aim,idx){
 try{
  if(aim.goal==='land'){const options=idx.free[a.regionId]??[],reserve=100;
   const pick=options.find(o=>o.kind==='farm'&&a.gold>=120+reserve)??options.find(o=>o.kind==='home'&&a.gold>=60+reserve);
   if(pick){estateAction(w,a.id,{action:'buy',place:pick.place,kind:pick.kind});idx.owners.add(a.id);options.splice(options.indexOf(pick),1);}}
  if(aim.goal==='office'&&a.gold>=15){const p=Object.keys(a.professions??{}).find(k=>a.professions[k]?.active);const g=p&&w.advancement?.guilds?.[a.regionId+':'+p];if(p&&!g?.members?.[a.id])advancementAction(w,a.id,{action:'guild',profession:p});}
 }catch{}
}
function close(w,a,aim,outcome){
 const p=a.intentions;aim.outcome=outcome;aim.closed=w.day;
 if(outcome==='achieved')a.influence=(a.influence??0)+1;else a.grievance=(a.grievance??0)+1;
 (p.aims??=[]).push({goal:aim.goal,since:aim.since,closed:w.day,outcome});if(p.aims.length>10)p.aims.splice(0,p.aims.length-10);
 delete p.aim;
}
function foundClaim(w,a){
 for(const r of Object.values(w.regions)){
  const owner=w.actors[r.owner];if(!owner?.alive||owner.id===a.id||owner.kind==='player'||owner.kind==='authority'||owner.accountId||owner.id==='rowan')continue; // canonical crowns are not claimable by NPC aims until Nicholas decides (canon)
  if(!claimBasis(w,a.id,r))continue;
  try{const c=successionAction(w,a.id,{action:'claim',region:r.id});c.foundedBy='thwarted ambition';return c;}catch{}
 }
 return null;
}
// Weekly for each NPC claim founded by an aim: discontented vassals of the incumbent rally; pressed only against an NPC.
function claimsTick(w){
 for(const c of Object.values(w.succession?.claims??{})){
  if(c.status!=='active'||c.foundedBy!=='thwarted ambition')continue;
  const r=w.regions[c.region],claimant=w.actors[c.claimant],incumbent=w.actors[c.incumbent];
  if(!autonomous(claimant)||!r||r.owner!==c.incumbent){continue;}
  for(const [id,f] of Object.entries(w.fealty??{})){const v=w.actors[id];if(f.lord!==c.incumbent||!autonomous(v)||v.regionId!==r.id||c.support.includes(id)||id===c.claimant)continue;if((f.loyalty??50)<40||(v.grievance??0)>=2)try{successionAction(w,id,{action:'recognize',record:c.id});}catch{}}
  if(incumbent&&incumbent.kind!=='player'&&!incumbent.accountId&&incumbent.id!=='rowan'&&claimant.regionId===r.id)try{successionAction(w,claimant.id,{action:'enforceClaim',record:c.id});}catch{}
 }
}
export function lifeAimTick(w){
 const today=w.day%7;let idx=null,kids=null;
 for(const a of Object.values(w.actors)){
  if(!autonomous(a)||slot(a.id)!==today||w.warLedger?.captives?.[a.id])continue;
  idx??=aimIndex(w);
  if((a.age??0)>=35){const old=w.advancement?.wills?.[a.id];if(!old||old.npc&&(!w.actors[old.heir]?.alive||w.day>=old.day+365)){
   if(!kids){kids=new Map();for(const b of Object.values(w.actors))if(b.alive)for(const p of b.parentIds??[]){if(!kids.has(p))kids.set(p,[]);kids.get(p).push(b);}}
   reviewWill(w,a,kids.get(a.id)??[]);}}
  const aim=a.intentions?.aim??adoptAim(w,a,idx);
  if(aimMet(w,a,aim,idx)){close(w,a,aim,'achieved');continue;}
  if(w.day>=aim.review){close(w,a,aim,'thwarted');if((a.rank??0)>=3&&['office','land','standing','renown'].includes(aim.goal))foundClaim(w,a);continue;}
  pursue(w,a,aim,idx);
 }
 if(w.day%7===0)claimsTick(w);
}
