import {draw} from './variation.js';
import {ravaged} from './realm-wars.js';
import {issue} from './engine.js';
import {catalog} from './catalog.js';
const clamp=(n,l=0,h=100)=>Math.max(l,Math.min(h,n));
// A chance meeting moves trust; it never replaces what two people already have (it used to overwrite it with the meeting's own score).
const nudge=(a,id,by)=>{if(!a.trust||typeof a.trust!=='object')a.trust={};a.trust[id]=clamp((Number.isFinite(a.trust[id])?a.trust[id]:0)+by,-100,100);};
// In a crowded region almost every daily meeting is with a stranger who is not met again for years, and each one was kept for ever:
// about 2 MB a day in a world of 10,000. A faint acquaintance between two NPCs is forgotten after a month. Friends, rivals, allies,
// kin, anyone a player has met and anyone with a fuller record are kept, and so is everyone in a small region, where people do meet again.
// A saved world is first copied whole by the server's repair step (server.js REPAIRS); until that copy exists, nothing in it is forgotten.
export const FADING=Object.freeze({crowd:200,days:30,every:7,repair:'2026-12-23-fade-faint-acquaintances'});
export function fadeStrangers(w){
 const people={};for(const a of Object.values(w.actors))if(a.alive)people[a.regionId]=(people[a.regionId]??0)+1;
 const kin=(a,b)=>a.spouse===b.id||a.parentIds?.includes(b.id)||b.parentIds?.includes(a.id),known=(a,id)=>a.relationships?.[id]||a.travelContacts?.[id]||a.trustBase?.[id]!==undefined;
 let faded=0;
 for(const [key,e] of Object.entries(w.social??{})){
  if(e.type!=='acquaintance'||!(e.day<=w.day-FADING.days))continue;
  const a=w.actors[e.a],b=w.actors[e.b];if(a?.kind!=='npc'||b?.kind!=='npc'||!(people[a.regionId]>FADING.crowd)||kin(a,b)||known(a,b.id)||known(b,a.id))continue;
  if(a.trust?.[b.id]===e.affinity)delete a.trust[b.id];if(b.trust?.[a.id]===e.affinity)delete b.trust[a.id];
  delete w.social[key];faded++;
 }
 return faded;
}
export function legacyTick(w,secret){
 w.social??={};w.factions??={};w.legacyThreads??={};w.divineInfluence??={};w.warEffects??={};
 const groups={};for(const a of Object.values(w.actors))if(a.alive&&['npc','player'].includes(a.kind))(groups[a.regionId]??=[]).push(a);
 for(const [region,people] of Object.entries(groups)){
  const r=w.regions[region];if(!r)continue;
  for(let i=0;i<people.length;i++){const a=people[i],b=people[(i+1+w.day%Math.max(1,people.length-1))%people.length];if(a===b)continue;const key=JSON.stringify([a.id,b.id].sort());const edge=w.social[key]??={a:a.id,b:b.id,affinity:0},was=edge.affinity;edge.affinity=clamp(edge.affinity+(draw(secret,key,w.day)<.25?-8:5),-100,100);edge.type=edge.affinity>=35?'friend':edge.affinity<=-25?'rival':'acquaintance';if(edge.affinity>=50&&a.ambition===b.ambition&&a.age>=18&&b.age>=18)edge.type='ally';nudge(a,b.id,edge.affinity-was);nudge(b,a.id,edge.affinity-was);edge.day=w.day;
   if(a.age>=6&&a.age<18&&draw(secret,a.id,w.day,'lesson')<.1){const t=childhoodCatalog[Math.floor(draw(secret,a.id,w.day,'lesson-type')*childhoodCatalog.length)];if(!Object.values(w.missions).some(m=>m.targetId===a.id&&['available','active'].includes(m.status))&&w.actors[r.owner]?.alive&&w.actors[r.owner].gold>=t.reward.gold&&r.owner!==a.id)issue(w,{id:`lesson:${a.id}:${w.day}`,templateId:t.id,issuerId:r.owner,targetId:a.id,regionId:region});}
  }
  for(const goal of ['security','wealth','influence']){const id=`${region}:${goal}`,members=people.filter(a=>a.age>=18&&a.ambition===goal&&((goal==='security'&&r.unrest>=45)||(goal==='wealth'&&r.foodSupply<r.foodDemand)||(goal==='influence'&&r.unrest>=60))).map(a=>a.id);if(members.length>=5)w.factions[id]={goal,region,members,status:'active',day:w.day};else if(w.factions[id])w.factions[id].status='dissolved';}
  const atWar=Object.entries(w.treaties??{}).some(([k,v])=>v==='war'&&k.split(':').includes(region));if(atWar&&ravaged(w,region)){r.foodSupply=Math.max(0,r.foodSupply-20);r.infrastructure=Math.max(0,r.infrastructure-1);r.unrest=clamp(r.unrest+2);w.warEffects[region]=(w.warEffects[region]??0)+1;}
  const influence=w.divineInfluence[region]??={};for(const god of ['vaelor','elaria','aethron','nythera','solmar','morthain','caedros']){const demand=god==='vaelor'&&atWar?3:god==='elaria'&&r.foodSupply<r.foodDemand?3:1;influence[god]=(influence[god]??10)+demand;}const sum=Object.values(influence).reduce((a,b)=>a+b,0);for(const god of Object.keys(influence))influence[god]=100*influence[god]/sum;
 }
 if(w.day%FADING.every===0&&(!w.repairs||w.repairs[FADING.repair]))fadeStrangers(w);
 const rowan=w.actors.rowan;if(rowan?.alive&&(!rowan.longPlan||rowan.longPlan.until<=w.day)){const r=Object.values(w.regions).sort((a,b)=>b.unrest-a.unrest)[0];if(r)rowan.longPlan={region:r.id,goal:r.unrest>=50?'stabilize realm':'build alliances',until:w.day+30,started:w.day};}if(rowan?.longPlan&&w.day%5===0){const r=w.regions[rowan.longPlan.region];if(r&&rowan.gold>=10){rowan.gold-=10;r.treasury+=10;r.unrest=clamp(r.unrest-1);w.rowanJournal??=[];w.rowanJournal.push({day:w.day,text:`I invested in ${r.name} to advance my long plan.`});}}
 for(const m of Object.values(w.missions)){if(!['success','partial','failure','abandoned'].includes(m.status)||m.legacyRecorded)continue;m.legacyRecorded=true;const a=w.actors[m.assignment?.actorId];if(!a)continue;const memory={day:w.day,event:m.status,mission:m.id,issuer:m.issuerId};(a.memories??=[]).push(memory);if(m.category==='childhood'){const skill=m.development;a[skill]=clamp((a[skill]??20)+(m.status==='success'?4:m.status==='partial'?2:1));a.traits??={};a.traits[skill]=clamp((a.traits[skill]??50)+(m.status==='success'?2:1));}if(['failure','abandoned'].includes(m.status)||m.obligation==='oath'){w.legacyThreads[m.id]={origin:a.id,issuer:m.issuerId,mission:m.id,status:'unresolved',day:w.day};}}
 for(const a of Object.values(w.actors)){if(!a.alive||a.age<18||!a.parentIds?.length)continue;for(const p of a.parentIds){const parent=w.actors[p];if(!parent)continue;a.inheritedMemories??={};if(!a.inheritedMemories[p])a.inheritedMemories[p]=(parent.memories??[]).slice(-10);}}
}
export const childhoodCatalog=[['Train your first horse','horsemanship'],['Learn to read','learning'],['Practice with a wooden sword','martial'],['Tend the family garden','stewardship'],['Befriend another child','diplomacy'],['Study with a tutor','learning'],['Apprentice to a blacksmith','craftsmanship'],['Help at the market','commerce'],['Care for an injured animal','empathy'],['Resolve a childhood quarrel','diplomacy'],['Listen to ancestral stories','learning'],['Learn a foreign language','learning'],['Explore with a guardian','insight'],['Attend a royal ceremony','diplomacy'],['Choose a mentor','leadership']].map(([title,development],i)=>({id:`childhood-${i+1}`,title,development,category:'childhood',approaches:['practice','study'],difficulty:15+i,duration:2,cost:{gold:0,food:0,soldiers:0},reward:{gold:0,renown:0,influence:0,experience:5}}));
