import {detach} from './army.js';
// Background population only; named characters are tracked by the family engine.
const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
export function demographics(r){if(!r.demography){const n=Math.max(0,Math.floor(r.population));const children=Math.floor(n*.32),elders=Math.floor(n*.08);r.demography={children,adults:n-children-elders,elders,births:0,deaths:0,programs:{},lastDay:-1};}return r.demography;}
export function populationPolicy(w,id,region,kind,budget){const r=w.regions[region],a=w.actors[id];if(!r||r.owner!==id||!a?.alive||a.age<18)throw Error('Regional ruler required');if(!['familySupport','midwives','settlement','festival','veteranCare'].includes(kind)||!Number.isSafeInteger(budget)||budget<10||budget>r.treasury)throw Error('Invalid program');const d=demographics(r);if(d.programs[kind]?.until>w.day)throw Error('Program already active');r.treasury-=budget;d.programs[kind]={remaining:budget,until:w.day+90};}
export function demographicTick(w){if(w.day%28)return;for(const r of Object.values(w.regions)){const d=demographics(r);if(d.lastDay===w.day)continue;d.lastDay=w.day;const shortage=r.foodSupply<r.foodDemand,plague=clamp(Number(r.plagueSeverity)||0,0,100)/100;let support=0;for(const [kind,p] of Object.entries(d.programs)){if(p.until<w.day){r.treasury+=p.remaining;delete d.programs[kind];continue;}if(kind==='veteranCare'){const wounded=d.wounded??[];const care=Math.min(p.remaining,Math.ceil(wounded.reduce((s,v)=>s+v.count,0)/5));if(care>0){p.remaining-=care;r.treasury+=care;for(const v of wounded)v.due=Math.max(w.day+1,v.due-14);}continue;}const recipients=Object.values(w.actors).filter(a=>a.alive&&a.age>=18&&a.regionId===r.id&&a.kind==='npc'&&a.gold<300).sort((a,b)=>a.gold-b.gold||a.id.localeCompare(b.id));if(!recipients.length)continue;const pay=Math.min(p.remaining,Math.ceil(p.remaining/3));if(pay>0){recipients[0].gold+=pay;p.remaining-=pay;if(kind==='familySupport'||kind==='midwives')support+=Math.min(.2,pay/1000);}}
const births=Math.floor(d.adults*.004*(shortage?.35:1.1)*(1-plague*.8)*(1+support));const childDeaths=Math.min(d.children,Math.floor(d.children*(.001+plague*.025+(shortage?.004:0))));const adultDeaths=Math.min(d.adults,Math.floor(d.adults*(.0005+plague*.02+(shortage?.003:0))));const elderDeaths=Math.min(d.elders,Math.floor(d.elders*(.008+plague*.04)));const mature=Math.min(d.children-childDeaths,Math.floor(d.children/234)),retire=Math.min(d.adults-adultDeaths,Math.floor(d.adults/611));d.children+=births-childDeaths-mature;d.adults+=mature-adultDeaths-retire;d.elders+=retire-elderDeaths;d.births+=births;d.deaths+=childDeaths+adultDeaths+elderDeaths;r.population=d.children+d.adults+d.elders;r.foodDemand=Math.ceil(r.population/10);}}
export function demographicCapacity(r){const d=demographics(r);const mobilized=Math.min(d.adults,Math.max(0,r.mobilizedPopulation??0));return {workers:d.adults-mobilized,recruitable:Math.max(0,Math.floor(d.adults*.2)-mobilized),dependents:d.children+d.elders};}

export function migrationTick(w){
 if(w.day%28)return;
 const regions=Object.values(w.regions),moves=[];
 for(const r of regions){
 const d=demographics(r);if(r.foodSupply>=r.foodDemand&&r.unrest<70)continue;
 const candidates=(r.neighbors??[]).map(id=>w.regions[id]).filter(t=>t&&t.foodSupply>=t.foodDemand*3&&t.unrest<40&&t.realm===r.realm);
 candidates.sort((a,b)=>(b.foodSupply/b.foodDemand+(b.demography?.programs?.settlement?.until>=w.day?2:0))-(a.foodSupply/a.foodDemand+(a.demography?.programs?.settlement?.until>=w.day?2:0)));
 const t=candidates[0];if(!t)continue;
 const adults=Math.floor(Math.max(0,d.adults-(r.mobilizedPopulation??0))*.005),children=Math.min(d.children,Math.floor(adults*.5)),elders=Math.min(d.elders,Math.floor(adults*.1));if(adults)moves.push({from:r,to:t,adults,children,elders});
 }
 for(const m of moves){const a=demographics(m.from),b=demographics(m.to);for(const k of ['adults','children','elders']){a[k]-=m[k];b[k]+=m[k];}const n=m.adults+m.children+m.elders;a.emigrants=(a.emigrants??0)+n;b.immigrants=(b.immigrants??0)+n;}
 for(const r of regions){const d=demographics(r);r.population=d.adults+d.children+d.elders;r.foodDemand=Math.ceil(r.population/10);}
}

export function releaseMobilized(w,a,count,dead=false){
 let remaining=Math.max(0,Math.floor(count)),released=0;
 for(const [id,n] of Object.entries(a.recruitOrigins??{})){
 const r=w.regions[id];if(!r||remaining<=0)continue;
 const d=demographics(r),take=Math.min(n,remaining,r.mobilizedPopulation??0,dead?d.adults:Infinity);
 a.recruitOrigins[id]-=take;r.mobilizedPopulation-=take;remaining-=take;released+=take;
 if(dead){d.adults-=take;d.deaths+=take;d.militaryDeaths=(d.militaryDeaths??0)+take;r.population=d.children+d.adults+d.elders;r.foodDemand=Math.ceil(r.population/10);}
 else d.returnedVeterans=(d.returnedVeterans??0)+take;
 }
 return released;
}

export function militaryDemographicLoss(w,a,count){
 const dead=Math.ceil(count*.4),wounded=count-dead;
 const killed=releaseMobilized(w,a,dead,true);
 let remaining=wounded;
 for(const [id,n] of Object.entries(a.recruitOrigins??{})){
 const r=w.regions[id];if(!r||remaining<=0)continue;
 const take=Math.min(n,remaining,r.mobilizedPopulation??0);
 if(!take)continue;
 a.recruitOrigins[id]-=take;remaining-=take;
 const d=demographics(r);d.wounded??=[];d.wounded.push({count:take,due:w.day+90});
 }
 return {trackedDeaths:killed,trackedWounded:wounded-remaining};
}
export function veteranRecoveryTick(w){
 for(const r of Object.values(w.regions)){const d=r.demography;if(!d?.wounded)continue;
 d.wounded=d.wounded.filter(v=>{if(v.due>w.day)return true;const n=Math.min(v.count,r.mobilizedPopulation??0);r.mobilizedPopulation-=n;d.returnedVeterans=(d.returnedVeterans??0)+n;return false;});}
}

export function demobilize(w,id,count){
 const a=w.actors[id];if(!a?.alive||a.age<18||!Number.isSafeInteger(count)||count<=0||w.travel?.[id]||w.warLedger?.captives?.[id]||Object.values(w.pledges??{}).some(p=>p.lord===id||p.vassal===id))throw Error('Demobilization unavailable');
 const tracked=Object.entries(a.recruitOrigins??{}).filter(([region])=>region===a.regionId).reduce((s,[region,n])=>s+Math.min(n,w.regions[region]?.mobilizedPopulation??0),0);
 if(count>tracked||count>a.soldiers)throw Error('Return to recruitment region to release troops');
 detach(a,count);
 const origins=a.recruitOrigins;a.recruitOrigins={[a.regionId]:origins[a.regionId]};
 releaseMobilized(w,a,count);origins[a.regionId]=a.recruitOrigins[a.regionId];a.recruitOrigins=origins;
}
