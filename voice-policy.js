// Voice transport is deliberately absent until age assurance and moderation are verified.
export function voiceEligible(w,id,config={}){
 const a=w.actors[id];
 return config.enabled===true&&config.ageAssuranceVerified===true&&config.moderationReady===true&&!!a?.alive&&a.age>=18&&!a.provisionalAge&&a.verifiedAdult===true&&a.voiceOptIn===true&&!w.warLedger?.captives?.[id];
}
export function voiceInvitation(w,from,to,config={}){
 if(from===to||!voiceEligible(w,from,config)||!voiceEligible(w,to,config))throw Error('Voice unavailable');
 const a=w.actors[from],b=w.actors[to];
 if(a.blockedActors?.includes(to)||b.blockedActors?.includes(from))throw Error('Voice unavailable');
 const s=w.voiceInvitations??={serial:0,records:{}};
 const id=String(++s.serial);s.records[id]={id,from,to,day:w.day,status:'pending'};return s.records[id];
}
export function voiceRespond(w,id,key,accept,config={}){
 const v=w.voiceInvitations?.records[key];
 if(!v||v.to!==id||v.status!=='pending'||v.day!==w.day||typeof accept!=='boolean'||!voiceEligible(w,id,config)||!voiceEligible(w,v.from,config)||w.actors[id].blockedActors?.includes(v.from)||w.actors[v.from].blockedActors?.includes(id))throw Error('Invitation unavailable');
 v.status=accept?'accepted':'declined';return v;
}
export const rowanVoiceProfile=Object.freeze({character:'Sir Rowan Peregrine',voiceAsset:null,computerControlled:true,roleplay:'Remain in character; ground claims in known world events; do not impersonate a human player.'});
