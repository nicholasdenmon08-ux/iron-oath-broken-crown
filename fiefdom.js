import {transferGold} from './integration.js';
// Estate finances remain separate from personal and crown funds.
export function estateTick(w,f){
 const r=w.regions[f.regionId]; if(!r)return;
 f.economy??={tax:5,flock:120,wool:0,slate:0,food:200,loyalty:75,lastDay:w.day-1};
 const e=f.economy;if(e.lastDay>=w.day)return;e.lastDay=w.day;
 const living=f.lords.filter(id=>w.actors[id]?.alive);
 if(living.length!==f.lords.length){
  const departed=f.lords.filter(id=>!living.includes(id));
  for(const id of departed){const heir=Object.values(w.actors).filter(a=>a.alive&&a.parentIds?.includes(id)&&!living.includes(a.id)).sort((a,b)=>b.age-a.age||a.id.localeCompare(b.id))[0];if(heir){living.push(heir.id);heir.fiefdom=f.id;f.history.push({day:w.day,title:'A Humphreys inheritance',heir:heir.id});}}
  f.lords=living;
 }
 e.regent=living.find(id=>w.actors[id].age>=18)??r.owner;
 e.wool+=Math.floor(e.flock/30);e.slate+=2;e.food=Math.max(0,e.food+4-5);
 const revenue=Math.min(r.treasury,Math.floor(e.tax*2));r.treasury-=revenue;f.treasury+=revenue;
 const upkeep=Math.min(f.treasury,4);f.treasury-=upkeep;r.treasury+=upkeep;
 e.loyalty=Math.max(0,Math.min(100,e.loyalty+(e.tax>12||e.food===0?-2:1)));
 if(w.day%7===0){const sold=Math.min(e.wool,20),payment=Math.min(r.treasury,sold*2);const actual=Math.floor(payment/2);e.wool-=actual;r.treasury-=actual*2;f.treasury+=actual*2;r.market.wool=(r.market.wool??0)+actual;fiefHousehold(w,f,r);}
}
export function estateTax(w,id,actor,rate){const f=w.fiefdoms?.[id];if(!f?.economy||!f.lords.includes(actor)||!w.actors[actor]?.alive||w.actors[actor].age<18||!Number.isInteger(rate)||rate<0||rate>20)throw Error('invalid estate tax');f.economy.tax=rate;}

// A fief above its reserve pays the people who work it. A fief with a player among its lords spends only as they decide.
export const FIEF=Object.freeze({reserve:500,share:1/13});
function fiefHousehold(w,f,r){if(!r.demography||f.lords.some(id=>w.actors[id]?.kind==='player'||w.actors[id]?.accountId))return;const n=Math.floor((f.treasury-FIEF.reserve)*FIEF.share);if(n>0){r.demography.purse??=0;transferGold(w,'fiefdom:'+f.id,'commons:'+r.id,n,'fief household and repairs');}}
