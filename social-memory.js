import {presentAt,townOf,residenceOf,TALK_TRUST} from './settlement-view.js';
import {conversationAccess} from './conversation-access.js';
import {composeDialogue,remember,SAID,HEARD} from './dialogue-grammar.js';
import {hourOf,phaseOf} from './npc-schedule.js';
import {hiddenHeirs} from './heir-privacy.js';
import {createHash} from 'node:crypto';
import {recallFor,bondOf,shareOptions,shareWith,respondTo} from './conversation-bonds.js';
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
// Life news: real events only. Never a concealed heir's, and never a name (a newborn is a minor): the kind and day.
function news(w,a,since,listener){
 const family=new Set([a.id,...(a.parentIds??[]),a.spouse].filter(Boolean)),hidden=hiddenHeirs(w,listener);
 const personal=(w.chronicles?.events??[]).filter(e=>e.day>since&&(family.has(e.actor)||(e.related??[]).includes(a.id))&&![e.actor,...(e.related??[])].some(x=>hidden.has(x))).map(e=>({day:e.day,type:e.type,source:'personal chronicle'}));
 const travel=(a.travelJournal??[]).filter(e=>e.day>since).map(e=>({day:e.day,type:e.kind??'journey',place:e.place,source:'personal experience'}));
 return [...personal,...travel].sort((x,y)=>y.day-x.day).slice(0,5);
}
// Canon D: an NPC who trusts you (60) and is fond of you (affection 30) tells you their own family milestones
// since you last met, without being asked; players keep their explicit shareLifeNews choice.
const confides=(w,b,id)=>isNpc(b)&&socialTrust(b,id)>=60&&bondOf(b,id).affection>=30;
export function tavernConversation(w,id,other,opts={}){
 const a=w.actors[id],b=w.actors[other],e=w.exploration,p=w.geography?.places[e?.locations[id]];
 // Anyone physically in the same settlement can be approached (owner-approved local rule, 2026-12-20): in a
 // tavern, in the street, at a monastery. Taverns still matter: they are where travellers and patrons gather.
 if(!a?.alive||!b?.alive||id===other||!p)throw Error('Conversation unavailable');
 // one decision (conversation-access.js): minors, concealed heirs, relation, rank, unrest, hostility and trust
 const access=conversationAccess(w,id,other,{residence:residenceOf});
 if(access.code==='minor'||access.code==='unavailable')throw Error(access.reason);
 if(e.journeys[id]||w.travel?.[id]||w.warLedger?.captives?.[id])throw Error('You cannot stop to talk while travelling or held captive');
 const town=townOf(w,p.id),loc=e.locations[other],together=p.type==='tavern'?loc===p.id||presentAt(w,other,town)&&(!loc||loc===town):presentAt(w,other,town);
 if(!together||p.region!==a.regionId)throw Error(displayName(w,b)+' is not here: '+(w.travel?.[other]||e.journeys?.[other]?'they are on the road':'find them where they are'));
 if((b.kind==='player'||b.accountId||b.id==='rowan')&&e.consent?.[id+':'+other]!==w.day)throw Error('Conversation requires consent');
 const previous=a.travelContacts?.[other]?.lastDay??w.day-30;
 if(a.travelContacts?.[other]?.conversationDay===w.day)throw Error('You have already caught up with '+displayName(w,b)+' today');
 if(!access.allowed)throw Error(access.reason);
 const result={day:w.day,place:p.id,other,name:displayName(w,b),access:{tier:access.tier,code:access.code,reason:access.reason,relation:access.relation,address:access.address},since:previous,news:b.shareLifeNews===true||confides(w,b,id)?news(w,b,previous,id):[],shared:a.shareLifeNews===true?news(w,a,previous,other):[]};
 const met={...(a.travelContacts?.[other]??{})},first=previous===w.day-30&&!a.conversations?.some(c=>c.other===other),lastTalk=a.conversations?.findLast?.(c=>c.other===other);
 rememberMeeting(w,id,other,'tavern conversation');a.travelContacts[other].conversationDay=w.day;
 if(e.consent)delete e.consent[id+':'+other];
 result.dialogue=speak(w,a,b,{access,first,daysSince:met.lastDay!=null?w.day-met.lastDay:null,meeting:met.meetings??0,lastPlace:lastTalk?w.geography?.places?.[townOf(w,lastTalk.place)]?.name:null,news:result.news,place:p,town,hour:opts.hour});
 result.share=shareOptions(w,id,other,{residence:residenceOf});result.bond=isNpc(b)?bondOf(b,id):null;
 a.conversations??=[];a.conversations.push({...result,share:undefined});a.conversations=a.conversations.slice(-100);
 return result;
}

// Canon C (lane #22): the dialogue grammar (dialogue-grammar.js) speaks from what is true now: who you are to
// them (conversation-access.js), their voice and work, the place, weather, season and hour, war, unrest,
// bandits and food in their region, their sworn lord, the news they choose to share, and when you last met.
// Recently said and heard fragments are suppressed (rings on the actors: dialogueMemory.said / .heard).
const STYLES=['measured','warm','reserved','formal','direct'];
export function voiceStyle(b){if(b.voiceProfile?.style)return b.voiceProfile.style;const p=b.personality??{};if((p.charm??0)>=70||(p.compassion??0)>=70)return 'warm';if((p.discretion??0)>=70)return 'reserved';return b.id==='rowan'?'measured':STYLES[createHash('sha256').update(b.id).digest().readUInt32BE(0)%STYLES.length];}
const firstName=n=>{const w=String(n??'').split(' ');return /^(Ser|Sir|Lord|Lady|Dame|Brother|Sister|Father|Mother|Master|Mistress)$/.test(w[0])&&w[1]?w[0]+' '+w[1]:w[0]||null;};
export function dialogueContext(w,a,b,o={}){
 const access=o.access??{},townPlace=w.geography?.places?.[o.town],region=w.regions?.[b.regionId],weather=region?.weather??{};
 const realmRegions=new Set(Object.values(w.regions??{}).filter(r=>r.realm===b.realm).map(r=>r.id));
 const lordId=w.fealty?.[b.id]?.lord,lord=lordId&&lordId!==a.id&&w.actors[lordId]?.alive&&!hiddenHeirs(w,a.id).has(lordId)?displayName(w,w.actors[lordId]):null;
 const hour=Number.isFinite(o.hour)?o.hour:hourOf(w);
 return {seed:w.seed??'iron-oath',speaker:b.id,listener:a.id,name:displayName(w,b),listenerFirst:firstName(displayName(w,a)),day:w.day,meeting:o.meeting??0,
  register:access.relation??'citizen',tier:access.tier??'conversation',address:access.address??null,deference:access.deference??50,trust:access.trust??Math.round(socialTrust(b,a.id)),
  first:!!o.first,daysSince:o.first?null:o.daysSince??null,lastPlace:o.lastPlace??null,style:voiceStyle(b),curious:(b.personality?.curiosity??0)>=70||voiceStyle(b)==='warm',
  profession:Object.entries(b.professions??{}).find(([,v])=>v?.active)?.[0]??null,realm:b.realm??null,
  where:o.place?.type==='tavern'?'tavern':townPlace?.type??o.place?.type??'town',placeName:townPlace?.name??o.place?.name??null,
  weather:weather.condition??null,season:weather.season??region?.season??null,phase:phaseOf(hour),trade:(weather.trade??100)>=90?'good':'plain',harvestPoor:(weather.harvest??100)<80,
  war:Object.entries(w.treaties??{}).some(([k,v])=>v==='war'&&k.split(':').some(r=>realmRegions.has(r))),unrest:Number.isFinite(region?.unrest)?region.unrest:0,
  bandits:(region?.banditStrength??0)>=30,food:region&&region.foodSupply<region.foodDemand?'shortage':region&&region.foodSupply>=3*region.foodDemand?'plenty':null,
  lord,news:o.news??[],recall:o.recall??null};
}
const isNpc=b=>b?.kind==='npc'&&!b.accountId&&b.id!=='rowan';
export function speak(w,a,b,o={}){
 const ctx=dialogueContext(w,a,b,{...o,recall:o.recall??(isNpc(b)?recallFor(w,a,b):null)}),said=b.dialogueMemory?.said??[],heard=a.dialogueMemory?.heard??[];
 const {lines,used}=composeDialogue(ctx,{said,heard});
 b.dialogueMemory={...(b.dialogueMemory??{}),said:remember(said,used,SAID)};a.dialogueMemory={...(a.dialogueMemory??{}),heard:remember(heard,used,HEARD)};
 return lines;
}

export function conversationConsent(w,id,other,accept){
 const a=w.actors[id],b=w.actors[other],e=w.exploration;
 const town=townOf(w,e?.locations?.[id]);
 if(!a?.alive||!b?.alive||a.age<18||b.age<18||!town||!presentAt(w,id,town)||!presentAt(w,other,town)||a.regionId!==b.regionId||typeof accept!=='boolean')throw Error('Consent unavailable');
 e.consent??={};const key=other+':'+id;if(accept)e.consent[key]=w.day;else delete e.consent[key];
}
// Dialogue for callers without a listener context (road encounters, exploration.js): the same grammar, from the
// facts the caller passes. Deterministic per day and person.
export function renderConversation(result,c={}){
 const style=c.style??(((c.personality?.charm??0)>=70||(c.personality?.compassion??0)>=70)?'warm':'measured');
 return composeDialogue({seed:'iron-oath',speaker:result.name,listener:c.listener??'',name:result.name,day:c.day??result.day,meeting:0,register:c.register??'citizen',
  tier:c.trust!=null&&c.trust<25?'guarded':'conversation',deference:50+((c.hostRank??0)-(c.speakerRank??0))*12,trust:c.trust??50,first:!!c.first,style,curious:(c.personality?.curiosity??0)>=70,
  profession:c.professions?.[0]??null,realm:c.realm??null,where:c.where??'town',placeName:c.placeName??null,weather:c.weather??null,season:c.season??null,phase:c.phase??'morning',
  war:!!c.war,unrest:c.unrest??0,news:result.news??[]}).lines;
}

// Canon D routes (choice-based): share something true of your life, and answer what they tell you.
export const shareInConversation=(w,id,body={})=>shareWith(w,id,body.other,{intent:body.intent,about:body.about},{residence:residenceOf});
export const respondInConversation=(w,id,body={})=>respondTo(w,id,body.other,{response:body.response},{residence:residenceOf});
