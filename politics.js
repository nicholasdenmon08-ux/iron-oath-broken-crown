import {transferGold} from './integration.js';
import {patronage,pledge} from './patronage.js';
import {confer} from './grants.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isMinor,isPlayer} from './society-common.js';
import {observedRegions} from './visibility.js';
const clamp=n=>Math.max(0,Math.min(100,n));
const adult=(w,id)=>{const a=w.actors[id];if(!a?.alive||a.age<18)throw Error('living adult required');return a};
const log=(w,a,event,data={})=>(a.memories??=[]).push({day:w.day,event,...data});
export function politics(w){return w.politics??={requests:{},titles:{},holdings:{},conditions:{},factions:{},serial:0};}
function oath(w,id,lord){adult(w,id);adult(w,lord);let p=lord;const seen=new Set([id]);while(p){if(seen.has(p))throw Error('cyclic allegiance');seen.add(p);p=w.fealty?.[p]?.lord;}w.fealty??={};w.fealty[id]={lord,loyalty:65,tribute:2,arrears:0,lastDay:w.day};}
export function politicalAction(w,id,b){const a=adult(w,id),p=politics(w),f=w.fealty?.[id];const other=b.other;switch(b.action){
case 'patronage':return patronage(w,id,other,b.kind,b.amount);
case 'petition':case 'summon':case 'offer oath':{const target=adult(w,other);if(id===other)throw Error('self request');if(b.action==='petition'&&(f?.lord!==other||!['protection','resources','land'].includes(b.kind)))throw Error('invalid petition');if(b.action==='summon'&&w.fealty?.[other]?.lord!==id)throw Error('not your vassal');if(b.action==='offer oath'&&f)throw Error('renounce existing oath first');if(Object.values(p.requests).some(r=>r.from===id&&r.to===other&&r.action===b.action&&r.status==='pending'))throw Error('request pending');const key=String(++p.serial);p.requests[key]={id:key,from:id,to:target.id,action:b.action,kind:b.kind,status:'pending',day:w.day};return p.requests[key];}
case 'respond':{const r=p.requests[b.request];if(!r||r.to!==id||r.status!=='pending'||!['accept','decline'].includes(b.choice))throw Error('invalid response');const sender=adult(w,r.from);if(b.choice==='accept'){if(r.action==='offer oath'){if(w.fealty?.[sender.id])throw Error('already sworn');oath(w,sender.id,id);}else if(r.action==='summon'){if(w.fealty?.[id]?.lord!==sender.id||a.soldiers<1)throw Error('service unavailable');pledge(w,id,sender.id);a.service={lord:sender.id,until:w.day+7};}else{if(w.fealty?.[sender.id]?.lord!==id)throw Error('oath ended');if(r.kind==='resources'){if(a.gold<20)throw Error('insufficient gold');a.gold-=20;sender.gold+=20;}if(r.kind==='protection'){if(a.gold<10||!w.regions[a.regionId])throw Error('insufficient gold');transferGold(w,'actor:'+id,'region:'+a.regionId,10,'protection garrison');sender.protectionUntil=w.day+7;}if(r.kind==='land'){const h=Object.values(p.holdings).find(h=>h.owner===id&&h.acres>=2);if(!h)throw Error('no land to grant');split(p,h,sender.id,1);}}}r.status=b.choice;const v=r.action==='summon'?w.fealty?.[id]:w.fealty?.[sender.id];if(v)v.loyalty=clamp(v.loyalty+(b.choice==='accept'?8:-12));log(w,sender,'Feudal response',{choice:b.choice,other:id});return r;}
case 'renounce':if(!f)throw Error('no oath');log(w,a,'Oath broken',{lord:f.lord});delete w.fealty[id];a.rebelAgainst=f.lord;return;
case 'confiscate':{const v=w.fealty?.[other],h=p.holdings[b.holding];if(v?.lord!==id||v.loyalty>30||h?.owner!==other||h.grantor!==id)throw Error('confiscation not authorized');h.owner=id;v.loyalty=clamp(v.loyalty-20);log(w,w.actors[other],'Land confiscated',{lord:id});return;}
case 'survey':{const r=w.regions[b.region];if(r?.owner!==id||Object.values(p.holdings).some(h=>h.region===r.id))throw Error('region unavailable');const key=String(++p.serial);p.holdings[key]={id:key,region:r.id,owner:id,acres:100,grantor:null};return;}
case 'settlement':{const child=adult(w,other);if(!child.parentIds?.includes(id))throw Error('not your child');const h=b.holding?p.holdings[b.holding]:null;if(b.holding&&(!h||h.owner!==id||!Number.isSafeInteger(b.acres)||b.acres<1||b.acres>h.acres))throw Error('invalid land');if(b.title&&!['Knight','Baron','Count','Duke'].includes(b.title))throw Error('invalid title');if(b.title&&a.rank<({Knight:2,Baron:3,Count:4,Duke:5}[b.title]))throw Error('insufficient rank');if(b.condition){if(!['learning','leadership','commerce'].includes(b.condition)||!Number.isInteger(b.threshold)||b.threshold<1||b.threshold>100)throw Error('invalid condition');if((child[b.condition]??0)<b.threshold){p.conditions[`${id}:${other}`]={...b, parent:id,deadline:w.day+90};return;}}confer(w,id,other,b.choice,{gold:b.gold??0});if(b.choice==='grant'){if(h)split(p,h,other,b.acres);if(b.title){const key=String(++p.serial);p.titles[key]={id:key,name:b.title,owner:other,grantor:id,hereditary:true};}}return;}
default:throw Error('unknown political action');}}
function split(p,h,owner,acres){h.acres-=acres;const key=String(++p.serial);p.holdings[key]={id:key,region:h.region,owner,acres,grantor:h.owner};if(!h.acres)delete p.holdings[h.id];}
function heir(w,id){return Object.values(w.actors).filter(a=>a.alive&&a.parentIds?.includes(id)).sort((a,b)=>b.age-a.age||a.id.localeCompare(b.id))[0]?.id;}
export function politicalTick(w){const p=politics(w);for(const [id,f] of Object.entries(w.fealty??{})){let v=id,l=f.lord;if(!w.actors[v]?.alive)v=heir(w,v);if(!w.actors[l]?.alive)l=heir(w,l);if(v!==id||l!==f.lord){delete w.fealty[id];if(v&&l&&v!==l&&!w.fealty[v]){try{oath(w,v,l);Object.assign(w.fealty[v],{loyalty:f.loyalty,arrears:f.arrears});}catch{}}}else if(f.loyalty===0&&w.actors[id].kind==='npc'){politicalAction(w,id,{action:'renounce'});}}
for(const h of [...Object.values(p.holdings),...Object.values(p.titles)])if(h.owner&&!w.actors[h.owner]?.alive)h.owner=heir(w,h.owner)??null;
for(const [k,b] of Object.entries(p.conditions)){const c=w.actors[b.other];if(b.deadline&&w.day>b.deadline){delete p.conditions[k];continue;}if(c?.alive&&(c[b.condition]??0)>=b.threshold){try{politicalAction(w,b.parent,{...b,condition:null});delete p.conditions[k];}catch{}}}
for(const r of Object.values(p.requests)){if(r.status!=='pending')continue;if(w.day-r.day>14){r.status='expired';continue;}if(w.actors[r.to]?.kind==='npc'&&w.actors[r.to].alive){try{politicalAction(w,r.to,{action:'respond',request:r.id,choice:'accept'});}catch{try{politicalAction(w,r.to,{action:'respond',request:r.id,choice:'decline'});}catch{r.status='expired';}}}}
for(const r of Object.values(w.familyGrants??{})){if(r.choice!=='withhold'||!r.ambitionResolved)continue;const c=w.actors[r.childId];if(!c?.alive||c.kind!=='npc'||w.day%7)continue;const region=w.regions[c.regionId];if(!region)continue;const pay=Math.min(region.treasury,5);region.treasury-=pay;c.gold+=pay;c.influence=(c.influence??0)+1;log(w,c,'Independent service earned',{gold:pay});const siblings=Object.values(w.actors).filter(s=>s.alive&&s.id!==c.id&&s.parentIds?.includes(r.parentId)&&w.familyGrants?.[`${r.parentId}:${s.id}`]?.choice==='grant');if(siblings.length){const key=`${r.parentId}:${c.id}`;p.factions[key]??={leader:c.id,rivals:siblings.map(s=>s.id),influence:0};p.factions[key].influence++;}}}
// Authoritative viewer-scoped political view (deny-by-default; never leaks minors, provisional ages, concealed heirs,
// other players' locations/allegiances, or third-party private oaths even within the same region).
export function politicalView(w,id){
  const p=politics(w),me=w.actors[id],seen=me?observedRegions(w,id):new Set(),hidden=hiddenHeirs(w,id),myOath=w.fealty?.[id]??null;
  const fiefByLord={};for(const f of Object.values(w.fiefdoms??{}))for(const l of f.lords??[])fiefByLord[l]=f.name;
  const named=a=>/inhabitant \d+$/i.test(a.name??'')?0:1;
  const canSeeInList=a=>{
    if(!a?.alive||a.id===id||isMinor(w,a)||hidden.has(a.id)||isPlayer(a)||(a.rank??0)<2)return false;
    const f=w.fealty?.[a.id];
    const directRelation=f?.lord===id||myOath?.lord===a.id||(myOath?.lord&&f?.lord===myOath.lord);
    return seen.has(a.regionId)||directRelation;
  };
  const lords=Object.values(w.actors).filter(canSeeInList).sort((a,b)=>((b.regionId===me?.regionId?1:0)-(a.regionId===me?.regionId?1:0))||(named(b)-named(a))||((w.fealty?.[b.id]?.lord===id?1:0)-(w.fealty?.[a.id]?.lord===id?1:0))||((a.name??'').localeCompare(b.name??''))).slice(0,100).map(a=>{
    const f=w.fealty?.[a.id],inSight=seen.has(a.regionId);
    const isVassal=f?.lord===id,isLiege=myOath?.lord===a.id,isFellow=!!(myOath?.lord&&f?.lord===myOath.lord);
    const swornTo=isVassal?id:isFellow?myOath.lord:null;
    const allegianceStatus=isVassal?'vassal':isLiege?'liege':isFellow?'fellow-vassal':'unknown';
    return {id:a.id,name:a.name,regionId:inSight?a.regionId:null,swornTo,loyalty:isVassal?f.loyalty:null,fiefdom:inSight?(fiefByLord[a.id]??null):null,allegianceStatus};
  });
  const vassals=Object.entries(w.fealty??{}).filter(([vid,f])=>f.lord===id&&!hidden.has(vid)).map(([vid,f])=>{
    const v=w.actors[vid],inSight=!!v&&seen.has(v.regionId)&&!isPlayer(v);
    return {id:vid,name:v?.name,regionId:inSight?v.regionId:null,fiefdom:inSight?(fiefByLord[vid]??null):null,...f};
  });
  const requests=Object.values(p.requests).filter(r=>(r.from===id||r.to===id)&&!hidden.has(r.from)&&!hidden.has(r.to));
  return {oath:myOath,vassals,requests,holdings:Object.values(p.holdings).filter(h=>h.owner===id||h.grantor===id),titles:Object.values(p.titles).filter(h=>h.owner===id),conditions:Object.values(p.conditions).filter(b=>(b.parent===id||b.other===id)&&!hidden.has(b.other)&&!hidden.has(b.parent)),factions:Object.values(p.factions).filter(f=>f.leader===id||f.rivals.includes(id)),lords};
}
