import {personalTravel,travelPlan,explorationMap,resolveEncounter,venueAction} from './exploration.js';
import {canSpendTurn,spendTurn,transferGold,relationship} from './integration.js';
import {agentDriving} from './agent-access.js';
export function rowanState(w){return w.rowanHouse??={members:[],letters:[],intelligence:[],chronicle:[],plan:null,lastDay:-1};}
export function rowanTick(w){const s=rowanState(w),a=w.actors.rowan;if(!a?.alive||s.lastDay===w.day||w.day%7)return;s.lastDay=w.day;for(const letter of s.letters){if(letter.status==='sent'&&w.day-letter.day>=7){const recipient=w.actors[letter.to];letter.status=recipient?.alive?'answered':'undeliverable';if(recipient?.alive){letter.reply={day:w.day,region:recipient.regionId,unrest:w.regions[recipient.regionId]?.unrest};s.intelligence.push({...letter.reply,source:recipient.id});}}}const r=Object.values(w.regions).sort((a,b)=>b.unrest-a.unrest)[0];if(!r)return;const note=(event,detail)=>s.chronicle.push({day:w.day,event,detail});if(!s.plan||s.plan.status!=='active'){s.plan={region:r.id,started:w.day,deadline:w.day+730,goal:'prevent instability',stage:0,status:'active',spent:0};note('plan opened',r.id);}const p=s.plan,t=w.regions[p.region];if(w.day>=p.deadline||t.unrest<=20){p.status=t.unrest<=20?'succeeded':'expired';note('plan closed',p.status);return;}if(!canSpendTurn(w,a.id))return;const candidates=Object.values(w.actors).filter(x=>x.kind==='npc'&&x.alive&&x.age>=18&&x.regionId===t.id&&!w.warLedger?.captives?.[x.id]);const contact=candidates.sort((x,y)=>((y.influence??0)+(relationship(w,a.id,y.id)?.trust??50))-((x.influence??0)+(relationship(w,a.id,x.id)?.trust??50)))[0];if(p.stage%3===0&&contact){spendTurn(w,a.id,'diplomatic correspondence');s.letters.push({day:w.day,to:contact.id,subject:'Request for counsel',status:'sent'});s.intelligence.push({day:w.day,region:t.id,unrest:t.unrest,source:'regional assessment'});note('assessed grievances',t.id);}else if(a.gold>=10&&p.spent<200){spendTurn(w,a.id,'regional relief');transferGold(w,'actor:'+a.id,'region:'+t.id,10,'Rowan relief');p.spent+=10;t.unrest=Math.max(0,t.unrest-1);note('funded relief',t.id);}else{note('deferred action','budget or contact unavailable');}p.stage++;s.members=Object.entries(w.service?.ties??{}).filter(([id,x])=>x.lord==='rowan'&&w.actors[id]?.alive).map(([id])=>id);for(const k of ['letters','intelligence','chronicle'])s[k]=s[k].slice(-200);}
export function rowanView(w){return structuredClone({...rowanState(w),diplomacy:w.diplomacy??null,adaptiveStrategy:w.living?.strategy??null,adaptiveHistory:w.living?.history??[]});}

export function rowanDailyLife(w){
 const a=w.actors.rowan;if(!a?.alive||w.warLedger?.captives?.rowan||w.travel?.rowan||a.soldiers>0)return;
 // While Rowan's own agent is driving his personal life (agent-access.js), this fallback routine stands down.
 if(agentDriving(w))return;
 const s=rowanState(w);if(s.lastLifeDay===w.day)return;s.lastLifeDay=w.day;
 if(!canSpendTurn(w,a.id))return;
 const v=explorationMap(w,a.id);if(v.journey)return;
 const note=(event,detail)=>{s.chronicle.push({day:w.day,event,detail});s.chronicle=s.chronicle.slice(-200);};
 if(v.encounter){resolveEncounter(w,a.id,'listen');note('road acquaintance',v.encounter.name);return;}
 const here=w.geography.places[v.location],need=a.food<15?'meal':(a.health??100)<80?'lodging':'research',type=need==='research'?'library':'tavern',cost={meal:3,lodging:5,research:2}[need];
 if(a.gold<cost+20)return;
 if(here?.type===type){venueAction(w,a.id,need);note(need,here.name);return;}
 if(w.day%7!==0||a.food<5)return;
 const destination=v.places.filter(p=>p.type===type).sort((x,y)=>x.id.localeCompare(y.id))[0];
 if(destination&&travelPlan(w,a.id,destination.id).ok){personalTravel(w,a.id,destination.id);note('departed',destination.name);}
}
