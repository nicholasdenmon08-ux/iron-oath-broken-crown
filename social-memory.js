import {presentAt,townOf,residenceOf,TALK_TRUST} from './settlement-view.js';
import {conversationAccess} from './conversation-access.js';
import {canSpendTurn,spendTurn} from './integration.js';
import {displayName} from './npc-identity.js';
export {TALK_TRUST};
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
 // Anyone physically in the same settlement can be approached (owner-approved local rule, 2026-12-20): in a
 // tavern, in the street, at a monastery. Taverns still matter: they are where travellers and patrons gather.
 if(!a?.alive||!b?.alive||id===other||!p)throw Error('Conversation unavailable');
 // one decision (conversation-access.js): minors, concealed heirs, relation, rank, unrest, hostility and trust
 const access=conversationAccess(w,id,other,{residence:residenceOf});
 if(access.code==='minor'||access.code==='unavailable')throw Error(access.reason);
 if(e.journeys[id]||w.travel?.[id]||w.warLedger?.captives?.[id])throw Error('You cannot stop to talk while travelling or held captive');
 const town=townOf(w,p.id),together=p.type==='tavern'?e.locations[other]===p.id||presentAt(w,other,town)&&!e.locations[other]:presentAt(w,other,town);
 if(!together||p.region!==a.regionId)throw Error(b.name+' is not here: '+(w.travel?.[other]||e.journeys?.[other]?'they are on the road':'find them where they are'));
 if((b.kind==='player'||b.accountId||b.id==='rowan')&&e.consent?.[id+':'+other]!==w.day)throw Error('Conversation requires consent');
 const previous=a.travelContacts?.[other]?.lastDay??w.day-30;
 if(a.travelContacts?.[other]?.conversationDay===w.day)throw Error('You have already caught up with '+b.name+' today');
 if(!access.allowed)throw Error(access.reason);
 const result={day:w.day,place:p.id,other,name:displayName(w,b),access:{tier:access.tier,code:access.code,reason:access.reason,relation:access.relation,address:access.address},since:previous,news:b.shareLifeNews===true?news(w,b,previous):[],shared:a.shareLifeNews===true?news(w,a,previous):[]};
 rememberMeeting(w,id,other,'tavern conversation');a.travelContacts[other].conversationDay=w.day;
 if(e.consent)delete e.consent[id+':'+other];
 const place=w.geography?.places?.[town],region=w.regions?.[a.regionId];
 result.dialogue=renderConversation(result,{first:previous===w.day-30&&!a.conversations?.some(c=>c.other===other),trust:socialTrust(b,id),professions:Object.entries(b.professions??{}).filter(([,v])=>v?.active).map(([k])=>k),
  personality:b.personality??{},where:p.type==='tavern'?'tavern':place?.type??'town',placeName:place?.name,weather:region?.weather?.condition??null,season:region?.weather?.season??null,
  war:Object.entries(w.treaties??{}).some(([k,v])=>v==='war'&&k.split(':').includes(a.regionId)),hostRank:a.rank??0,speakerRank:b.rank??0,day:w.day});
 a.conversations??=[];a.conversations.push(result);a.conversations=a.conversations.slice(-100);
 return result;
}

export function conversationConsent(w,id,other,accept){
 const a=w.actors[id],b=w.actors[other],e=w.exploration;
 const town=townOf(w,e?.locations?.[id]);
 if(!a?.alive||!b?.alive||a.age<18||b.age<18||!town||!presentAt(w,id,town)||!presentAt(w,other,town)||a.regionId!==b.regionId||typeof accept!=='boolean')throw Error('Consent unavailable');
 e.consent??={};const key=other+':'+id;if(accept)e.consent[key]=w.day;else delete e.consent[key];
}
// Dialogue from what is true: whether you have met, how far they trust you, their work, their temperament,
// where you are, the weather, war, and the news they choose to share. Deterministic per day and person.
export function renderConversation(result,c={}){
 const labels={birth:'A child was born',death:'There was a death in my family',marriage:'There was a marriage','coming-of-age':'A member of my family came of age',research:'I spent time studying',lodging:'I rested at an inn',meal:'I stopped for a meal'};
 const n=result.name,pick=(list,salt)=>{let h=2166136261;for(const ch of n+':'+(c.day??result.day)+':'+salt)h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;return list[h%list.length];};
 const p=c.personality??{},warm=(p.charm??50)>=70||(p.compassion??50)>=70,curious=(p.curiosity??50)>=70,proud=(c.speakerRank??0)>=3;
 const lines=[];
 if(c.trust!=null&&c.trust<40)lines.push(n+': '+pick(['Say what you came to say.','I do not know you well. Be brief.','Hm. What do you want?'],'cold'));
 else if(c.first)lines.push(n+': '+(proud?pick(['You may speak.','I do not believe we have been introduced.'],'first-proud'):warm?pick(['Well met, stranger. Sit, sit.','A new face! Welcome.'],'first-warm'):pick(['Good day. I have not seen you here before.','Greetings, traveller.'],'first')));
 else lines.push(n+': '+(warm?pick(['It is good to see you again, friend.','There you are! I hoped you would come by.'],'again-warm'):pick(['It is good to see you again.','Back again, I see.'],'again')));
 const work=c.professions?.[0];
 if(work)lines.push(n+': '+pick(['Work as a '+work.replaceAll('_',' ')+' keeps me busy.','The '+work.replaceAll('_',' ')+'’s trade has been '+(c.war?'hard with the war on':'steady')+'.'],'work'));
 if(c.war)lines.push(n+': '+pick(['Everyone speaks of the war. I pray it stays far from here.','Soldiers on the roads again. Prices will rise.'],'war'));
 else if(c.weather&&c.weather!=='clear')lines.push(n+': '+pick(['This '+c.weather+' will not let up.','Mind the '+c.weather+' on the roads.'],'weather'));
 if(c.where==='religious')lines.push(n+': '+pick(['The bells will ring for prayers soon.','The brothers keep a quiet house; the guest house will feed you.'],'abbey'));
 if(c.where==='tavern')lines.push(n+': '+pick(['The ale here is honest, at least.','You hear everything in a place like this.'],'tavern'));
 for(const e of result.news)lines.push(n+': '+(labels[e.type]??'I have news of '+String(e.type).replaceAll('-',' '))+' (day '+e.day+').');
 if(!result.news.length&&curious)lines.push(n+': And you? What news do you carry?');
 return lines;
}
