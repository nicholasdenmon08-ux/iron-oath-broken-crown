import {setDoctrine,commandProfile} from './military-command.js';
import {battle} from './strategy.js';
const adult=a=>a?.alive&&a.age>=18&&!a.provisionalAge;
const state=w=>w.battleCommand??={plans:{},officers:{},offers:{}};
const phases=['reconnaissance','deployment','opening','engagement','turning point'];
export function commandAction(w,id,b,secret){
 const a=w.actors[id],s=state(w);if(!adult(a)||w.warLedger?.captives?.[id])throw Error('command unavailable');
 if(b.action==='doctrine')return setDoctrine(w,id,b.doctrine);
 if(b.action==='appoint'){const t=w.actors[b.officer];if(!adult(t)||t.id===id||w.fealty?.[t.id]?.lord!==id||t.regionId!==a.regionId||s.officers[t.id]?.status==='active')throw Error('officer unavailable');return s.officers[t.id]={lord:id,officer:t.id,status:'pending',day:w.day};}
 if(b.action==='answer'){const o=s.officers[id];if(o?.status!=='pending'||typeof b.accept!=='boolean'||w.day-o.day>14||w.fealty?.[id]?.lord!==o.lord)throw Error('appointment unavailable');o.status=b.accept?'active':'declined';return;}
 if(b.action==='plan'){const t=w.actors[b.defender];if(!adult(t)||t.id===id||t.regionId!==a.regionId||!a.soldiers||!t.soldiers||w.travel?.[id]||w.travel?.[t.id]||s.plans[id]?.status==='active')throw Error('engagement unavailable');return s.plans[id]={defender:t.id,region:a.regionId,phase:0,status:'active',orders:[],day:w.day};}
 if(b.action==='order'){const p=s.plans[id];if(p?.status!=='active'||p.region!==a.regionId||w.day-p.day>7||!['balanced','assault','defensive','withdraw'].includes(b.doctrine))throw Error('battle plan unavailable');p.orders.push({phase:phases[p.phase],doctrine:b.doctrine});if(b.doctrine==='withdraw'){p.status='withdrawn';return;}if(p.phase<phases.length-1){p.phase++;return;}setDoctrine(w,id,b.doctrine);p.result=battle(w,id,p.defender,secret);p.status='resolved';return;}
 if(b.action==='surrender'){const t=w.actors[b.to];if(!adult(t)||t.id===id||t.regionId!==a.regionId||!a.soldiers||!t.soldiers||s.offers[id]?.status==='pending')throw Error('offer unavailable');return s.offers[id]={from:id,to:t.id,status:'pending',day:w.day};}
 if(b.action==='settle'){const o=s.offers[b.from],t=w.actors[b.from];if(o?.to!==id||o.status!=='pending'||!adult(t)||t.regionId!==a.regionId||w.day-o.day>7||typeof b.accept!=='boolean')throw Error('offer unavailable');o.status=b.accept?'accepted':'declined';if(b.accept){const p=s.plans[t.id];if(p?.defender===id)p.status='withdrawn';const q=s.plans[id];if(q?.defender===t.id)q.status='withdrawn';}return;}
 throw Error('unknown command');
}
export function commandView(w,id){const s=w.battleCommand??{},a=w.actors[id];return {profile:a.military??{doctrine:'balanced',experience:0,victories:0,defeats:0},plan:s.plans?.[id],phase:phases[s.plans?.[id]?.phase],officers:Object.values(s.officers??{}).filter(o=>o.lord===id||o.officer===id),offers:Object.values(s.offers??{}).filter(o=>o.from===id||o.to===id),candidates:Object.entries(w.fealty??{}).filter(([k,f])=>f.lord===id&&adult(w.actors[k])&&w.actors[k].regionId===a.regionId).map(([k])=>({id:k,name:w.actors[k].name}))};}
