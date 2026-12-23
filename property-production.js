import {transferGold} from './integration.js';
import {marketQuote} from './market-price.js';
import {isAutonomousNpc,isMinor} from './society-common.js';
import {dutyBlock} from './travel-party.js';
import {socialTrust} from './trust-store.js';
import {displayName} from './npc-identity.js';
import {hiddenHeirs} from './heir-privacy.js';
const recipes={farm:{input:2,output:6},estate:{input:3,output:8},shop:{input:2,output:4}};
const crafts={sawmill:{kind:'estate',input:'food',amount:3,good:'wood',output:5},smithy:{kind:'shop',input:'wood',amount:2,good:'iron',output:3}};
const eligible=(w,a)=>a?.alive&&a.age>=18&&!a.provisionalAge&&!w.travel?.[a.id]&&!w.warLedger?.captives?.[a.id];
// A worksite's foreman comes from the owner's service; further hands are any free adults of the kingdom who will work for a wage.
// An able foreman gets more from the same stores (skill 50 is the ordinary yield), and buildings wear until they are repaired
// with the kingdom's timber. Provisional balance for Nicholas and Sid.
export const CREW=Object.freeze({wage:2,most:{farm:3,estate:6,shop:2},perHand:.5,trust:40,budget:2000,mend:70,wear:5,poor:50,repairWood:5,repairPoints:30});
export const worksiteOf=(w,id)=>Object.values(w.estates?.records??{}).find(p=>p.production&&(p.production.worker===id||p.production.hands?.includes(id)))??null;
export const competence=a=>Math.max(.7,Math.min(1.4,1+((a?.stewardship??50)-50)/100));
const repairOf=p=>p.repair??100;
function freeHand(w,owner,region,x){return eligible(w,x)&&x.id!==owner&&x.regionId===region&&isAutonomousNpc(x)&&!isMinor(w,x)&&!(x.soldiers>0)&&x.age<65&&!worksiteOf(w,x.id)&&!dutyBlock(w,x.id);}
export function crewView(w,id,p){const q=p.production,region=w.geography?.places?.[p.place]?.region;if(!q||p.owner!==id)return null;const name=x=>({id:x,name:w.actors[x]?displayName(w,w.actors[x]):'Nobody'}),hidden=hiddenHeirs(w,id);
 const candidates=[];for(const x of Object.values(w.actors)){if(candidates.length>=8)break;if(!hidden.has(x.id)&&freeHand(w,id,region,x)&&socialTrust(x,id)>=CREW.trust)candidates.push(name(x.id));}
 return {foreman:name(q.worker),yield:Math.round(competence(w.actors[q.worker])*100),hands:(q.hands??[]).map(name),most:CREW.most[p.kind]??0,wage:CREW.wage,repair:repairOf(p),repairWood:CREW.repairWood,last:q.last??null,candidates,orders:q.orders??null,budgetMost:CREW.budget};}
export function propertyProductionAction(w,id,b){const a=w.actors[id],p=w.estates?.records?.[b.property],site=w.geography?.places?.[p?.place];if(!eligible(w,a)||!p||p.owner!==id||p.shares!==100||p.dispute||p.condition||site?.region!==a.regionId||!recipes[p.kind])throw Error('worksite unavailable');if(b.action==='close'){delete p.production;return;}
 if(b.action==='repair'){const r=w.regions[site.region];if(repairOf(p)>=100)throw Error('nothing needs repair');if((r.market?.wood??0)<CREW.repairWood)throw Error('no timber to be had');const cost=marketQuote(r,'wood',CREW.repairWood);if(a.gold<cost)throw Error('insufficient gold');transferGold(w,'actor:'+id,'region:'+site.region,cost,'worksite repair');r.market.wood-=CREW.repairWood;p.repair=Math.min(100,repairOf(p)+CREW.repairPoints);return;}
 // Standing orders let the foreman run the place while the owner is elsewhere, from the owner's purse and never past the budget.
 if(b.action==='orders'){if(!p.production)throw Error('worksite unavailable');if(b.budget===0){delete p.production.orders;return;}if(!Number.isSafeInteger(b.budget)||b.budget<1||b.budget>CREW.budget||!Number.isSafeInteger(b.hands)||b.hands<0||b.hands>(CREW.most[p.kind]??0))throw Error('invalid standing orders');p.production.orders={hands:b.hands,repair:b.repair===true,budget:b.budget,spent:0};return;}
 if(b.action==='hire'){const x=w.actors[b.worker];if(!p.production||(p.production.hands?.length??0)>=(CREW.most[p.kind]??0))throw Error('no room for another hand');if(!x||!freeHand(w,id,site.region,x))throw Error('worker unavailable');if(socialTrust(x,id)<CREW.trust)throw Error('they will not work for you');(p.production.hands??=[]).push(x.id);return;}
 if(b.action==='release'){if(!p.production?.hands?.includes(b.worker))throw Error('no such hand works here');p.production.hands=p.production.hands.filter(x=>x!==b.worker);return;}
 if(b.action!=='open'||p.production||a.gold<15)throw Error('worksite unavailable');const worker=w.actors[b.worker];if(!eligible(w,worker)||worker.id===id||worker.regionId!==a.regionId||w.service?.ties?.[worker.id]?.lord!==id||worksiteOf(w,worker.id)||dutyBlock(w,worker.id))throw Error('worker unavailable');const craft=b.craft??null;if(craft!==null&&(!Object.hasOwn(crafts,craft)||crafts[craft].kind!==p.kind))throw Error('invalid craft');a.gold-=15;w.regions[site.region].treasury+=15;p.production={owner:id,worker:worker.id,place:p.place,lastDay:-1,output:0,craft};}
// What the foreman does before the week's work: fill the places asked for and mend the buildings, within the budget left.
function follow(w,p,a,r,site){const q=p.production,o=q.orders;if(!o)return;const room=()=>o.budget-o.spent-CREW.wage; // the foreman's own wage is kept back
 if(o.repair&&repairOf(p)<=CREW.mend&&(r.market?.wood??0)>=CREW.repairWood){const cost=marketQuote(r,'wood',CREW.repairWood);if(a.gold>=cost&&room()>=cost){transferGold(w,'actor:'+a.id,'region:'+site.region,cost,'worksite repair');r.market.wood-=CREW.repairWood;p.repair=Math.min(100,repairOf(p)+CREW.repairPoints);o.spent+=cost;}}
 for(const x of Object.values(w.actors)){if((q.hands?.length??0)>=o.hands||room()<CREW.wage*((q.hands?.length??0)+1))break;if(freeHand(w,a.id,site.region,x)&&socialTrust(x,a.id)>=CREW.trust)(q.hands??=[]).push(x.id);}
 const afford=Math.max(0,Math.floor(room()/CREW.wage));if((q.hands?.length??0)>afford)q.hands=q.hands.slice(0,afford);}
export function propertyProductionTick(w){if(w.day%7)return;for(const p of Object.values(w.estates?.records??{})){const q=p.production;if(!q||q.lastDay===w.day)continue;const a=w.actors[p.owner],e=w.actors[q.worker],site=w.geography?.places?.[p.place],r=w.regions[site?.region],recipe=recipes[p.kind];
 if(q.owner!==p.owner||p.shares!==100||p.dispute||p.condition){delete p.production;continue;}
 // hands who have died, left or taken other duties are gone
 if(q.hands)q.hands=q.hands.filter(x=>eligible(w,w.actors[x])&&w.actors[x].regionId===site?.region);
 const c=crafts[q.craft],idle=why=>{q.last={day:w.day,output:0,wages:0,why};};
 const away=!!q.orders;
 if(!recipe||!r||!(away?a?.alive&&!w.warLedger?.captives?.[a.id]:eligible(w,a)&&a.regionId===site.region)||!eligible(w,e)||e.regionId!==site.region||w.service?.ties?.[e.id]?.lord!==a.id){idle('the foreman or owner is away');continue;}
 if(a.gold<CREW.wage){idle('the wages cannot be paid');continue;}
 follow(w,p,a,r,site);if(a.gold<CREW.wage){idle('the wages cannot be paid');continue;}
 const paid=Math.min(q.hands?.length??0,Math.floor(a.gold/CREW.wage)-1);if(q.hands&&paid<q.hands.length)q.hands=q.hands.slice(0,paid); // the unpaid walk off
 const size=1+paid*CREW.perHand,need=Math.ceil((c?c.amount:recipe.input)*size),stock=c?c.input==='food'?r.foodSupply:r.market?.[c.input]:r.foodSupply;
 if(c&&(!Number.isFinite(r.market?.[c.good])||!Number.isFinite(stock))||stock<need){idle('there is nothing to work with');continue;}
 const output=Math.floor((c?c.output:recipe.output)*size*competence(e)*(repairOf(p)<CREW.poor?.5:1));
 q.lastDay=w.day;a.gold-=CREW.wage;e.gold+=CREW.wage;for(const x of q.hands??[]){a.gold-=CREW.wage;w.actors[x].gold+=CREW.wage;}
 if(c){if(c.input==='food')r.foodSupply-=need;else r.market[c.input]-=need;r.market[c.good]+=output;}else{r.foodSupply-=need;a.food+=output;}
 q.output+=output;q.last={day:w.day,output,wages:CREW.wage*(1+paid)};if(q.orders){q.orders.spent+=CREW.wage*(1+paid);if(q.orders.spent+CREW.wage>q.orders.budget){delete q.orders;(w.notices??=[]).push({actor:a.id,day:w.day,text:'The foreman has spent what you allowed for your '+p.kind+'. It now needs you there.'});}}if(w.day%28===0)p.repair=Math.max(0,repairOf(p)-CREW.wear);}}
