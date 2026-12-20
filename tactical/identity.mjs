// Projection of existing world identity into a trusted tactical snapshot. The caller must first
// authorize the encounter and visibility; never expose this function directly to an HTTP client.
const mapping={levy:'levy',spear:'spearmen',sword:'infantry',archer:'archers',crossbow:'crossbow',lightCavalry:'lightCavalry',heavyCavalry:'cavalry',guard:'guard',engineer:'engineer',mercenary:'infantry'};
const text=(v,f='')=>typeof v==='string'?v.slice(0,160):f;
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
export function commanderSnapshot(w,id,{appearanceOf,wardrobe}){
 const a=w.actors?.[id];if(!a?.alive||a.age<18||a.provisionalAge||typeof appearanceOf!=='function')throw Error('commander unavailable');
 const look=appearanceOf(w,id);if(!look||look.id!==id)throw Error('appearance unavailable');
 const gear=[];
 for(const [slot,itemId] of Object.entries(a.equipment??{})){
  const i=a.items?.[itemId],t=wardrobe?.[i?.type];if(!i||i.id!==itemId||(i.durability??100)<=0)continue;
  gear.push({slot,id:i.id,name:text(i.name,t?.name??i.type),type:i.type,rarity:text(i.rarity,'common'),heirloom:!!i.heirloom||i.history?.some(e=>e.event==='inherited')||false,look:t?.look?structuredClone(t.look):null,protection:finite(t?.protection),weight:finite(t?.weight),weapon:!!t?.weapon||slot==='combat'});
 }
 // Heroism is recorded deeds, not a purchase, an arbitrary title, or a synonym for fear.
 const heroic=Math.max(0,finite(a.military?.heroicDeeds));
 return {id,name:text(a.name),look:structuredClone(look),gear,leadership:Math.max(0,Math.min(100,finite(a.leadership,50))),heroicDeeds:heroic,heroicRank:heroic>=20?'legendary':heroic>=10?'heroic':heroic>=5?'renowned':heroic>=2?'distinguished':'unproven',honors:(a.military?.honors??[]).filter(v=>typeof v==='string').slice(0,12),fear:Math.max(0,finite(a.military?.fear)),mounted:gear.some(g=>g.slot==='mount')};
}
export function projectArmy(w,id,options){
 const a=w.actors?.[id],commander=commanderSnapshot(w,id,options);
 if(!Number.isSafeInteger(a.soldiers)||a.soldiers<1)throw Error('army unavailable');
 const entries=Object.entries(a.army??{});let sum=0;const groups=[];
 for(const [kind,count] of entries){if(!Object.hasOwn(mapping,kind)||!Number.isSafeInteger(count)||count<0)throw Error('unknown or invalid troop type');sum+=count;if(count)groups.push({id:id+':'+kind,name:kind,type:mapping[kind],sourceType:kind,count,morale:finite(a.morale,70),experience:finite(a.military?.experience)});}
 if(sum>a.soldiers)throw Error('army mismatch');
 if(sum<a.soldiers){const levy=groups.find(g=>g.sourceType==='levy');if(levy)levy.count+=a.soldiers-sum;else groups.push({id:id+':levy',name:'Levies',type:'levy',sourceType:'levy',count:a.soldiers-sum,morale:finite(a.morale,70)});}
 // Attach the commander to a real formation; no free extra troops.
 const escort=groups.find(g=>g.sourceType==='guard')??groups.find(g=>commander.mounted&&['heavyCavalry','lightCavalry'].includes(g.sourceType))??groups[0];
 escort.commander=commander;
 return groups;
}
