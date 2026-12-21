import {addActor} from './engine.js';
import {draw} from './variation.js';
import {connectedRegions} from './travel-network.js';
export const brotherhood=Object.freeze([
{id:'road-woodrow',name:'Sir Woodrow Wojdula',title:'Keeper of the Roads',role:'Knight-errant'},
{id:'road-tj',name:'TJ Kmitch',title:'Shield of the Open Road',role:'Protector'},
{id:'road-zach',name:'Zach Zuhlke',title:'Pathfinder of the Open Road',role:'Scout'}]);
export function initializeRoadBrotherhood(w){
 if(w.roadBrotherhood)return;
 w.roadBrotherhood={name:'The Brotherhood of the Open Road',motto:'No honest traveler shall walk in fear.',nextPatrol:w.day+3,history:[]};
 for(const p of brotherhood){if(!w.actors[p.id])addActor(w,{...p,kind:'npc',realm:w.regions['region-0'].realm,regionId:'region-0',gold:0,food:20,soldiers:0,age:30,ambition:'security',army:{},inventory:{},parentIds:[],skill:65,company:'open-road'});}
 for(const p of brotherhood)for(const q of brotherhood)if(p.id!==q.id){const a=w.actors[p.id];a.relationships??={};a.relationships[q.id]??={trust:85};}
}
export function roadBrotherhoodTick(w,secret){
 initializeRoadBrotherhood(w);const c=w.roadBrotherhood;if(w.day<c.nextPatrol)return;
 // Only autonomous NPC members patrol: a member claimed by a player is never moved or credited automatically.
 const members=brotherhood.map(p=>w.actors[p.id]).filter(a=>a?.alive&&a.kind==='npc'&&!a.accountId);
 const free=a=>!w.travel?.[a.id]&&!w.exploration?.journeys?.[a.id]&&!w.warLedger?.captives?.[a.id]&&!Object.values(w.missions).some(m=>m.status==='active'&&m.assignment?.actorId===a.id);
 const leader=members[0];if(!leader||!members.every(free))return;
 const region=w.regions[leader.regionId];if(!region)return;
 // Patrols move only to a kingdom joined to this one by road (travel network); regions carry no neighbours list.
 const candidates=[region.id,...(connectedRegions(w,region.id)??region.neighbors??[])].filter(id=>w.regions[id]).sort((a,b)=>(w.regions[b].banditStrength??0)-(w.regions[a].banditStrength??0)||a.localeCompare(b));
 const target=w.regions[candidates[0]];if(!target)return;
 for(const a of members){a.regionId=target.id;a.realm=target.realm;if(w.exploration?.locations)delete w.exploration.locations[a.id];}
 const reduction=Math.min(target.banditStrength??0,Math.max(0,Math.floor(draw(secret,'open-road',w.day,'patrol')*members.length*2)));
 target.banditStrength=Math.max(0,(target.banditStrength??0)-reduction);
 for(const a of members)if(reduction)a.renown+=1;
 c.history.push({day:w.day,region:target.id,members:members.map(a=>a.id),banditReduction:reduction});c.history=c.history.slice(-100);c.nextPatrol=w.day+3;
}
