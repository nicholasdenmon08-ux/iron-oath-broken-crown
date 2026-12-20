// Item-instance chronicles, using the existing possession history array. Never infer personal kills
// from formation losses. These functions require trusted server-produced events, not raw user input.
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const kinds=new Set(['forged','crafted','bought','earned','gifted','inherited','captured','stolen','lost','recovered','repaired','modified','enchanted','inscribed','battle','heroic-deed','personal-defeat','personal-kill']);
export function appendItemEvent(item,event){
 check(item&&typeof item.id==='string'&&event?.itemId===item.id&&typeof event.id==='string'&&event.id.length>0&&kinds.has(event.event)&&Number.isSafeInteger(event.day)&&event.day>=0,'invalid item event');
 if(['personal-kill','personal-defeat'].includes(event.event))check(event.source==='personal-combat'&&typeof event.battleId==='string'&&typeof event.wielder==='string'&&typeof event.opponent==='string'&&event.wielder!==event.opponent,'direct personal combat proof required');
 if(['battle','heroic-deed'].includes(event.event))check(typeof event.battleId==='string'&&typeof event.wielder==='string','battle evidence required');
 const history=item.history??(item.history=[]);if(history.some(e=>e.id===event.id))return false;
 // A named enemy can only be killed once in a single battle with this item.
 if(event.event==='personal-kill'&&history.some(e=>e.event==='personal-kill'&&e.battleId===event.battleId&&e.opponent===event.opponent))return false;
 history.push(structuredClone(event));return true;
}
export function itemChronicle(item){
 const history=structuredClone(item.history??[]),wielders=new Set(),owners=new Set(),battles=new Map(),kills=new Set();
 for(const e of history){if(e.owner)owners.add(e.owner);if(e.wielder)wielders.add(e.wielder);if(e.battleId&&e.event==='battle'&&!battles.has(e.battleId))battles.set(e.battleId,e);if(e.event==='personal-kill'&&e.source==='personal-combat'&&e.opponent&&e.battleId)kills.add(e.battleId+':'+e.opponent);}
 return {id:item.id,name:item.name??item.type,owners:[...owners],wielders:[...wielders],battles:[...battles.values()],confirmedPersonalKills:kills.size,heroicDeeds:history.filter(e=>e.event==='heroic-deed').length,history};
}
// Write participation and qualifying rally evidence only to the exact item instance equipped in
// the battle snapshot. The current owner may have changed; the caller must resolve that ID globally.
export function recordBattleEquipment(item,battle,commanderId,day){
 check(battle.status==='resolved'&&typeof battle.battleId==='string','battle must be settled');
 const u=battle.units.find(u=>u.commander?.id===commanderId);check(u?.commander.gear.some(g=>g.id===item.id),'item not equipped in this battle');
 const participated=battle.log.some(r=>r.actions?.some(a=>a.commander===commanderId&&a.kind==='participation'));
 if(!participated)return false;
 const common={itemId:item.id,battleId:battle.battleId,wielder:commanderId,day};
 const added=appendItemEvent(item,{...common,id:battle.battleId+':'+commanderId+':'+item.id,event:'battle',outcome:battle.winner===null?'draw':battle.winner===u.side?'victory':'defeat'});
 for(const turn of battle.log)for(const a of turn.actions??[])if(a.kind==='heroic-rally'&&a.commander===commanderId)appendItemEvent(item,{...common,id:battle.battleId+':rally:'+turn.turn+':'+commanderId+':'+item.id,event:'heroic-deed',deed:'Rallied a broken formation'});
 return added;
}
