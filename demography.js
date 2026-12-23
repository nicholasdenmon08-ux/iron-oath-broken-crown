import {detach} from './army.js';
// Background population only; named characters are tracked by the family engine.
const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
export function demographics(r){if(!r.demography){const n=Math.max(0,Math.floor(r.population));const children=Math.floor(n*.32),elders=Math.floor(n*.08);r.demography={children,adults:n-children-elders,elders,births:0,deaths:0,programs:{},lastDay:-1};}return r.demography;}
export function populationPolicy(w,id,region,kind,budget){const r=w.regions[region],a=w.actors[id];if(!r||r.owner!==id||!a?.alive||a.age<18)throw Error('Regional ruler required');if(!['familySupport','midwives','settlement','festival','veteranCare'].includes(kind)||!Number.isSafeInteger(budget)||budget<10||budget>r.treasury)throw Error('Invalid program');const d=demographics(r);if(d.programs[kind]?.until>w.day)throw Error('Program already active');r.treasury-=budget;d.programs[kind]={remaining:budget,until:w.day+90};}
// Yearly rates in ordinary times (provisional targets for Nicholas and Sid: births 3.5-4.5%, deaths 3-4%, growth 0.5-1%, at
// most about 2% in exceptional prosperity). A year is 365 game days; every step uses the days that really passed.
export const RATES=Object.freeze({birthsPerCouple:.2,marriage:.16,child:.052,adult:.011,elder:.115,adulthood:1/18,oldAge:1/47});
export const YEAR=365;
const share=(n,part,whole)=>whole>0?Math.min(part,Math.round(n*part/whole)):0;
// What life is like in a kingdom now, read from its own food, order, taxes, sickness, war and housing.
export function conditions(w,r){
 const demand=Math.max(1,r.foodDemand??1),days=((r.foodSupply??0)+(r.grainReserve??0))/demand,shortage=(r.foodSupply??0)<(r.foodDemand??0),unrest=r.unrest??0,tax=r.tax??0;
 const siege=!!w.sieges?.[r.id],atWar=siege||(r.enemyStrength??0)>0,plague=clamp(Number(r.plagueSeverity)||0,0,100)/100;
 const crowding=r.demography?.housing>0?r.population/r.demography.housing:.9;
 const prosperous=!shortage&&!atWar&&!plague&&days>=30&&unrest<20&&tax<=10&&crowding<=1&&(r.infrastructure??50)>=50;
 return {days:Math.floor(days),shortage,hunger:shortage?clamp(1-(r.foodSupply??0)/demand,0,1):0,siege,atWar,plague,crowding,prosperous,tax,unrest,
 state:shortage?'famine':siege?'under siege':plague>=.2?'plague':unrest>=60||tax>15||crowding>1.05?'hardship':prosperous?'prosperous':'steady'};
}
const settle=(r,d)=>{r.population=d.children+d.adults+d.elders;r.foodDemand=Math.ceil(r.population/10);d.married=Math.max(0,Math.min(d.married??0,d.adults));};
// People who leave the kingdom's rolls for a ship's crew, or come back to them, move as adults: never a bare change of the total.
export function joinPopulation(r,n){const d=demographics(r);d.adults=Math.max(0,d.adults+n);settle(r,d);}
export function demographicTick(w){if(w.day%28)return;for(const r of Object.values(w.regions)){const d=demographics(r);if(d.lastDay===w.day)continue;const years=Math.min(YEAR,d.lastDay>=0&&w.day>d.lastDay?w.day-d.lastDay:28)/YEAR;d.lastDay=w.day;d.married??=2*Math.floor(d.adults*.36);const c=conditions(w,r);let support=0;for(const [kind,p] of Object.entries(d.programs)){if(p.until<w.day){r.treasury+=p.remaining;delete d.programs[kind];continue;}if(kind==='veteranCare'){const wounded=d.wounded??[];const care=Math.min(p.remaining,Math.ceil(wounded.reduce((s,v)=>s+v.count,0)/5));if(care>0){p.remaining-=care;r.treasury+=care;for(const v of wounded)v.due=Math.max(w.day+1,v.due-14);}continue;}const recipients=Object.values(w.actors).filter(a=>a.alive&&a.age>=18&&a.regionId===r.id&&a.kind==='npc'&&a.gold<300).sort((a,b)=>a.gold-b.gold||a.id.localeCompare(b.id));if(!recipients.length)continue;const pay=Math.min(p.remaining,Math.ceil(p.remaining/3));if(pay>0){recipients[0].gold+=pay;p.remaining-=pay;if(kind==='familySupport'||kind==='midwives')support+=Math.min(.2,pay/1000);}}
 // Whole people only: the fraction left over is carried to the next step, so small kingdoms do not lose their births to rounding.
 const f=d.fractions??={},whole=(k,x)=>{const v=Math.max(0,x)*years+(f[k]??0),n=Math.floor(v);f[k]=v-n;return n;};
 d.hungry=c.shortage?(d.hungry??0)+1:0;const famine=c.shortage?(.4+.6*c.hunger)*Math.min(2,1+d.hungry/6):0,hard=(c.atWar?.85:1)*(c.tax>12?.9:1)*(c.crowding>1?.8:1);
 const well=c.shortage?.35:c.prosperous?1.13:c.state==='steady'?1:.85;
 const marriages=Math.min(Math.floor((d.adults-d.married)/2),whole('marriages',(d.adults-d.married)/2*RATES.marriage*Math.min(1.1,well)*hard));
 const births=whole('births',d.married/2*RATES.birthsPerCouple*well*hard*(1-c.plague*.8)*(1+support));
 const ease=c.prosperous?.94:1,strife=c.siege?.03:c.atWar?.01:0,die=(k,n,rate,hunger,sick)=>Math.min(n,whole(k,n*(rate*ease+famine*hunger+c.plague*sick+strife)));
 const childDeaths=die('childDeaths',d.children,RATES.child,.07,.33),adultDeaths=die('adultDeaths',d.adults,RATES.adult,.045,.26),elderDeaths=die('elderDeaths',d.elders,RATES.elder,.12,.52);
 const mature=Math.min(d.children-childDeaths,whole('mature',d.children*RATES.adulthood)),retire=Math.min(d.adults-adultDeaths,whole('retire',d.adults*RATES.oldAge));
 const deaths=childDeaths+adultDeaths+elderDeaths,extra=years*((d.children*.07+d.adults*.045+d.elders*.12)*famine),sick=years*c.plague*(d.children*.33+d.adults*.26+d.elders*.52),lost=years*strife*r.population;
 // a death ends a marriage and leaves a widow or widower free to marry again; couples who grow old leave the working rolls together
 const widowed=share(adultDeaths,d.married,d.adults),retired=share(retire,d.married,d.adults);
 d.married+=2*marriages-Math.min(d.married,2*widowed)-retired;d.married-=d.married%2;
 d.children+=births-childDeaths-mature;d.adults+=mature-adultDeaths-retire;d.elders+=retire-elderDeaths;d.births+=births;d.deaths+=deaths;d.marriages=(d.marriages??0)+marriages;
 const cause=d.causes??={hunger:0,sickness:0,war:0};cause.hunger+=Math.min(deaths,Math.round(extra));cause.sickness+=Math.min(deaths,Math.round(sick));cause.war+=Math.min(deaths,Math.round(lost));
 settle(r,d);
 // a dated record for rulers and stewards: two years of months
 const fell=d.militaryDeaths??0;(d.history??=[]).push({day:w.day,population:r.population,births,deaths,marriages,fallen:fell-(d.fallenSeen??0),arrived:0,left:0,state:c.state,foodDays:c.days,mobilized:r.mobilizedPopulation??0});d.fallenSeen=fell;if(d.history.length>26)d.history.shift();
}}
export function demographicCapacity(r){const d=demographics(r);const mobilized=Math.min(d.adults,Math.max(0,r.mobilizedPopulation??0));const workers=d.adults-mobilized,builders=Math.min(workers,Math.max(0,d.builders??0));return {workers,builders,farmhands:workers-builders,recruitable:Math.max(0,Math.floor(d.adults*.2)-mobilized),dependents:d.children+d.elders};}
// Households of the uncounted many: every couple keeps one, and three single adults or old people share one.
export function households(r){const d=demographics(r),m=d.married??2*Math.floor(d.adults*.36);return Math.floor(m/2)+Math.ceil((d.adults-m+d.elders)/3);}

// How a family weighs a kingdom before moving. Positive is better.
export function appeal(w,r){const c=conditions(w,r);return Math.min(3,c.days/14)-c.unrest/25-Math.max(0,c.tax-8)/4-(c.siege?4:c.atWar?1.5:0)-c.plague*4-Math.max(0,c.crowding-.95)*10+(r.infrastructure??50)/50+(r.demography?.programs?.settlement?.until>=w.day?2:0);}
const border=(w,a,b)=>a.realm===b.realm||w.treaties?.[[a.id,b.id].sort().join(':')]!=='war';
export function migrationTick(w){
 if(w.day%28)return;
 const regions=Object.values(w.regions),moves=[],worth=new Map(regions.map(r=>[r.id,appeal(w,r)]));
 for(const r of regions){
 const d=demographics(r),c=conditions(w,r),driven=c.shortage||c.unrest>=70||c.tax>15||c.siege||c.crowding>1.05;
 // People may leave for another kingdom unless the two are at war; nobody walks into hunger, revolt, siege or a town with no roof for them.
 const open=(r.neighbors??[]).map(id=>w.regions[id]).filter(t=>t&&border(w,r,t)&&t.foodSupply>=t.foodDemand*3&&(t.unrest??0)<40&&!w.sieges?.[t.id]&&(t.demography?.housing??Infinity)>t.population&&worth.get(t.id)-worth.get(r.id)>=(driven?.5:1.5));
 open.sort((a,b)=>worth.get(b.id)-worth.get(a.id)||a.id.localeCompare(b.id));
 // They spread over the three best places to go, most to the best, rather than all taking one road.
 const free=Math.floor(Math.max(0,d.adults-(r.mobilizedPopulation??0))*(driven?.005:.001));
 for(const [i,t] of open.slice(0,3).entries()){const room=(t.demography?.housing??Infinity)-t.population,adults=Math.min(Math.floor(free*(open.length===1?1:[.5,.3,.2][i])),Math.floor(room/5));if(adults<1)continue;
 moves.push({from:r,to:t,adults,children:Math.floor(Math.min(d.children,free*.5)*adults/free),elders:Math.floor(Math.min(d.elders,free*.1)*adults/free)});}
 }
 for(const m of moves){const a=demographics(m.from),b=demographics(m.to),couples=share(m.adults,a.married??0,a.adults),pairs=couples-couples%2;for(const k of ['adults','children','elders']){a[k]-=m[k];b[k]+=m[k];}a.married=(a.married??0)-pairs;b.married=(b.married??0)+pairs;const n=m.adults+m.children+m.elders,carried=Math.floor((a.purse??0)*n/Math.max(1,m.from.population));if(carried>0){a.purse-=carried;b.purse=(b.purse??0)+carried;}a.emigrants=(a.emigrants??0)+n;b.immigrants=(b.immigrants??0)+n;const x=a.history?.at(-1),y=b.history?.at(-1);if(x)x.left+=n;if(y)y.arrived+=n;}
 for(const r of regions){const d=demographics(r);settle(r,d);const h=d.history?.at(-1);if(h?.day===w.day)h.population=r.population;}
}
// Soldiers are counted among the adults of the kingdom that raised them. When their commander is gone, whoever is left goes home.
export function reconcileMobilized(w){
 if(w.day%28)return;const held={};
 for(const a of Object.values(w.actors))if(a.alive)for(const [id,n] of Object.entries(a.recruitOrigins??{}))held[id]=(held[id]??0)+n;
 for(const r of Object.values(w.regions)){const d=demographics(r),kept=(held[r.id]??0)+(d.wounded??[]).reduce((s,v)=>s+v.count,0),over=(r.mobilizedPopulation??0)-kept;if(over>0){r.mobilizedPopulation-=over;d.returnedVeterans=(d.returnedVeterans??0)+over;}}
}

export function releaseMobilized(w,a,count,dead=false){
 let remaining=Math.max(0,Math.floor(count)),released=0;
 for(const [id,n] of Object.entries(a.recruitOrigins??{})){
 const r=w.regions[id];if(!r||remaining<=0)continue;
 const d=demographics(r),take=Math.min(n,remaining,r.mobilizedPopulation??0,dead?d.adults:Infinity);
 a.recruitOrigins[id]-=take;r.mobilizedPopulation-=take;remaining-=take;released+=take;
 if(dead){d.adults-=take;d.deaths+=take;d.militaryDeaths=(d.militaryDeaths??0)+take;settle(r,d);}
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
