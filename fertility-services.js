import {careerCredit} from './professions.js';
import {canSpendTurn,spendTurn,transferGold} from './integration.js';
const eligible=a=>a?.alive&&a.age>=18;
export function fertilityService(w,id,b){const a=w.actors[id],t=w.actors[b.other],s=w.fertilityServices??={offers:{},serial:0};if(!eligible(a))throw Error('Adult required');
if(b.action==='offer'){const p=b.profession;if(!eligible(t)||t.id===id||t.regionId!==a.regionId||!['physician','witch','sorcerer'].includes(p)||!a.professions?.[p]?.active||!['support','suppress'].includes(b.kind)||p==='physician'&&b.kind==='suppress'||!Number.isSafeInteger(b.fee)||b.fee<0||b.fee>100||Object.values(s.offers).some(o=>o.provider===id&&o.target===t.id&&o.status==='pending'&&o.expires>=w.day))throw Error('Service unavailable');const key=String(++s.serial);s.offers[key]={id:key,provider:id,target:t.id,profession:p,kind:b.kind,fee:b.fee,status:'pending',expires:w.day+7};return key;}
const o=s.offers[b.offer];if(!o||o.target!==id||o.status!=='pending'||o.expires<w.day)throw Error('Offer unavailable');if(b.action==='decline'){o.status='declined';return;}if(b.action!=='accept')throw Error('Unknown action');const p=w.actors[o.provider];if(!eligible(p)||p.regionId!==a.regionId||!p.professions?.[o.profession]?.active||a.gold<o.fee||!canSpendTurn(w,p.id)||a.fertilityBlessing?.until>=w.day)throw Error('Treatment unavailable');spendTurn(w,p.id,'fertility service');if(o.fee)transferGold(w,'actor:'+id,'actor:'+p.id,o.fee,'fertility service');const mastery=Math.min(100,(p.professions[o.profession].xp??0)/2);a.fertilityBlessing={factor:o.kind==='support'?1.1+mastery/100:.5-mastery/250,until:w.day+90};careerCredit(p,o.profession,2);o.status='accepted';}
export function fertilityServiceView(w,id){return Object.values(w.fertilityServices?.offers??{}).filter(o=>o.target===id||o.provider===id);}

export function fertilityServiceTick(w){
 if(w.day%28)return;
 const people=Object.values(w.actors), autonomous=a=>eligible(a)&&a.kind==='npc'&&!a.accountId&&a.id!=='rowan';
 const providers=people.filter(a=>autonomous(a)&&['physician','witch','sorcerer'].some(p=>a.professions?.[p]?.active));
 for(const a of people){
 if(!autonomous(a)||a.ambition!=='family'||a.age>=45||!a.spouse||a.gold<100||a.fertilityBlessing?.until>=w.day||!Number.isFinite(a.fertility)||a.fertility>.45)continue;
 const b=w.actors[a.spouse];if(!eligible(b)||b.regionId!==a.regionId)continue;
 const p=providers.find(p=>p.id!==a.id&&p.regionId===a.regionId&&canSpendTurn(w,p.id));if(!p)continue;
 const profession=['physician','witch','sorcerer'].find(k=>p.professions?.[k]?.active);
 try{const offer=fertilityService(w,p.id,{action:'offer',other:a.id,profession,kind:'support',fee:10});fertilityService(w,a.id,{action:'accept',offer});}catch{}
 }
 for(const o of Object.values(w.fertilityServices?.offers??{}))if(o.status==='pending'&&o.expires<w.day)o.status='expired';
}
