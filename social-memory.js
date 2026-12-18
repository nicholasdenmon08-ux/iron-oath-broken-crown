import {canSpendTurn,spendTurn} from './integration.js';
const clamp=n=>Math.max(0,Math.min(100,n));
export function socialTrust(a,id){const values=[a?.relationships?.[id]?.trust,a?.trust?.[id],a?.travelContacts?.[id]?.trust].filter(Number.isFinite);return values.length?clamp(values.reduce((s,n)=>s+n,0)/values.length):50;}
export function rememberMeeting(w,id,other,kind='conversation'){
 const a=w.actors[id],b=w.actors[other];if(!a?.alive||!b?.alive||id===other)return;
 for(const [x,y] of [[a,b],[b,a]]){
 const trust=clamp(socialTrust(x,y.id)+2);x.relationships??={};x.relationships[y.id]??={};x.relationships[y.id].trust=trust;
 if(!x.trust||typeof x.trust!=='object')x.trust={};x.trust[y.id]=trust;
 x.travelContacts??={};const m=x.travelContacts[y.id]??={meetings:0};m.meetings++;m.trust=trust;m.lastDay=w.day;m.kind=kind;
 }
}
function news(w,a,since){
 const family=new Set([a.id,...(a.parentIds??[]),a.spouse].filter(Boolean));
 const personal=(w.chronicles?.events??[]).filter(e=>e.day>since&&(family.has(e.actor)||(e.related??[]).includes(a.id))).map(e=>({day:e.day,type:e.type,name:e.name,source:'personal chronicle'}));
 const travel=(a.travelJournal??[]).filter(e=>e.day>since).map(e=>({day:e.day,type:e.kind??'journey',place:e.place,source:'personal experience'}));
 return [...personal,...travel].sort((x,y)=>y.day-x.day).slice(0,5);
}
export function tavernConversation(w,id,other){
 const a=w.actors[id],b=w.actors[other],e=w.exploration,p=w.geography?.places[e?.locations[id]];
 if(!a?.alive||!b?.alive||a.age<18||b.age<18||id===other||!p||p.type!=='tavern'||e.locations[other]!==p.id||a.regionId!==b.regionId||p.region!==a.regionId||e.journeys[id]||e.journeys[other]||w.travel?.[other]||w.warLedger?.captives?.[other]||!canSpendTurn(w,id))throw Error('Conversation unavailable');
 if((b.kind==='player'||b.accountId||b.id==='rowan')&&e.consent?.[id+':'+other]!==w.day)throw Error('Conversation requires consent');
 const previous=a.travelContacts?.[other]?.lastDay??w.day-30;
 if(a.travelContacts?.[other]?.conversationDay===w.day)throw Error('Already caught up today');
 if(socialTrust(b,id)<25)throw Error('The acquaintance declines to talk');
 spendTurn(w,id,'tavern conversation');
 const result={day:w.day,place:p.id,other,name:b.name,since:previous,news:b.shareLifeNews===true?news(w,b,previous):[],shared:a.shareLifeNews===true?news(w,a,previous):[]};
 rememberMeeting(w,id,other,'tavern conversation');a.travelContacts[other].conversationDay=w.day;
 if(e.consent)delete e.consent[id+':'+other];
 result.dialogue=renderConversation(result);
 a.conversations??=[];a.conversations.push(result);a.conversations=a.conversations.slice(-100);
 return result;
}

export function conversationConsent(w,id,other,accept){
 const a=w.actors[id],b=w.actors[other],e=w.exploration;
 if(!a?.alive||!b?.alive||a.age<18||b.age<18||!e?.locations[id]||e.locations[id]!==e.locations[other]||w.geography?.places[e.locations[id]]?.type!=='tavern'||a.regionId!==b.regionId||typeof accept!=='boolean')throw Error('Consent unavailable');
 e.consent??={};const key=other+':'+id;if(accept)e.consent[key]=w.day;else delete e.consent[key];
}
export function renderConversation(result){
 const labels={birth:'A child was born',death:'There was a death in my family',marriage:'There was a marriage', 'coming-of-age':'A member of my family came of age',research:'I spent time studying',lodging:'I rested at an inn',meal:'I stopped for a meal'};
 return [result.name+': It is good to see you again.',...result.news.map(e=>result.name+': '+(labels[e.type]??'I have news of '+String(e.type).replaceAll('-',' '))+ ' (day '+e.day+').')];
}
