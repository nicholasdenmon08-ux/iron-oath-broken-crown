// NPC wills. Autonomous NPC adults of 35 or more write a will when they have no valid one, and revise it a year later
// or when its heir dies. Players write their own wills (advancementAction 'will'); this never writes or alters one.
//   heir         the living child the testator trusts most (eldest on a tie); a childless NPC names a living spouse
//   spouseShare  with children and a living spouse, a third of the purse passes to the spouse (NPC wills only)
// At death (world.js death) a valid will chooses among the deceased's own children, or the named spouse when there are
// none; otherwise the eldest child inherits as before, and an heirless NPC's purse escheats. Every coin moves from
// the deceased to a living person; nothing is created or destroyed.
export const WILL_AGE=35,WILL_REVIEW_DAYS=365,SPOUSE_SHARE=1/3;
const wills=w=>(w.advancement??={guilds:{},apprentices:{},offers:{},jobs:{},wills:{},plans:{},chronicles:{},serial:0,lastDay:-1}).wills??={};
export function childrenOf(w,id){return Object.values(w.actors).filter(b=>b.alive&&b.parentIds?.includes(id));}
export function reviewWill(w,a,children){
 if((a.age??0)<WILL_AGE)return null;
 const s=wills(w),old=s[a.id];
 if(old&&!old.npc)return old; // a player's will (or a will from before this system) is never altered
 const heirOk=old&&w.actors[old.heir]?.alive;
 if(old&&heirOk&&w.day<old.day+WILL_REVIEW_DAYS)return old;
 children??=childrenOf(w,a.id);
 const spouse=w.actors[a.spouse]?.alive&&w.actors[a.spouse].spouse===a.id?w.actors[a.spouse]:null;
 let will=null;
 if(children.length){const t=a.trust??{};const heir=[...children].sort((x,y)=>(t[y.id]??0)-(t[x.id]??0)||(y.age??0)-(x.age??0)||x.id.localeCompare(y.id))[0];
  will={heir:heir.id,day:w.day,npc:true,basis:(t[heir.id]??0)>0&&children.some(c=>c!==heir&&(t[c.id]??0)<(t[heir.id]??0))?'most trusted child':'eldest child',...(spouse?{spouse:spouse.id,spouseShare:SPOUSE_SHARE}:{})};}
 else if(spouse)will={heir:spouse.id,day:w.day,npc:true,basis:'spouse'};
 if(!will){if(old)delete s[a.id];return null;}
 if(old?.heir!==will.heir)(a.memories??=[]).push({day:w.day,event:old?'Revised my will':'Wrote my will',heirId:will.heir});
 return s[a.id]=will;
}
// Called from death() before distribution. Returns {heir, spouse, spouseShare, viaWill} for the deceased.
export function executorFor(w,a){
 const children=childrenOf(w,a.id),eldest=[...children].sort((x,y)=>y.age-x.age||x.id.localeCompare(y.id))[0]??null;
 const will=w.advancement?.wills?.[a.id],named=w.actors[will?.heir];
 if(named?.alive&&named.parentIds?.includes(a.id)){
  const sp=w.actors[will.spouse];
  return {heir:named,spouse:will.npc&&sp?.alive&&will.spouseShare>0?sp:null,spouseShare:Math.min(.5,will.spouseShare??0),viaWill:named!==eldest};
 }
 if(!eldest&&will?.npc&&will.basis==='spouse'&&named?.alive)return {heir:named,spouse:null,spouseShare:0,viaWill:true,spouseHeir:true};
 return {heir:eldest,spouse:null,spouseShare:0,viaWill:false};
}
