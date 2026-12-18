import {createHash} from 'node:crypto';
const styles=['measured','warm','reserved','formal','direct'];
export function characterVoice(w,id){
 const a=w.actors[id];if(!a?.alive)throw Error('Character unavailable');
 const n=createHash('sha256').update(id).digest().readUInt32BE(0);
 return a.voiceProfile??={style:id==='rowan'?'measured':styles[n%styles.length],accent:'regional-neutral',voiceKey:id==='rowan'?'rowan-established':'npc-'+(n%24),computerControlled:a.kind==='npc'||id==='rowan'};
}
export function speechRequest(w,id,listener,config={}){
 const a=w.actors[id],b=w.actors[listener],profile=characterVoice(w,id);
 if(!profile.computerControlled||!b?.alive||a.blockedActors?.includes(listener)||b.blockedActors?.includes(id)||!config.enabled||!config.moderationReady)throw Error('Speech unavailable');
 const conversation=(b.conversations??[]).findLast(c=>c.other===id&&c.day===w.day);
 if(!conversation||!Array.isArray(conversation.dialogue))throw Error('No authorized dialogue');
 const voice=config.voices?.[profile.voiceKey];if(!voice)throw Error('Voice not configured');
 return {voice,text:conversation.dialogue.join('\n').slice(0,2000),style:profile.style,emotion:(a.health??100)<50?'weary':'calm',computerControlled:true};
}
export function suggestedVoiceInvitation(w,id,config={}){
 const a=w.actors[id],e=w.exploration;
 if(!config.enabled||!a?.alive||a.kind!=='npc'||a.accountId||!e?.locations[id]||e.journeys[id])return null;
 const place=e.locations[id];if(w.geography?.places[place]?.type!=='tavern')return null;
 const b=Object.values(w.actors).filter(b=>b.id!==id&&b.alive&&b.age>=18&&b.verifiedAdult===true&&b.voiceOptIn===true&&e.locations[b.id]===place&&!e.journeys[b.id]&&!a.blockedActors?.includes(b.id)&&!b.blockedActors?.includes(id)).sort((x,y)=>(a.travelContacts?.[y.id]?.trust??0)-(a.travelContacts?.[x.id]?.trust??0))[0];
 return b?{from:id,to:b.id,reason:'catch up at the tavern'}:null;
}
