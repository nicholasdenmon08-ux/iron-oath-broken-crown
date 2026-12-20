import {draw} from './variation.js';
import {marry,birth} from './world.js';
import {adjustTrust} from './society-common.js';
export function familyTick(w,secret){const adults=Object.values(w.actors).filter(a=>a.kind==='npc'&&a.alive&&a.age>=18&&a.age<60);const players=new Set(Object.values(w.accounts??{}).flatMap(x=>[x.actorId,...(Array.isArray(x.characters)?x.characters:[])]));const free=adults.filter(x=>!players.has(x.id)&&!x.accountId);for(const a of adults){if(!a.spouse&&a.ambition==='family'&&!players.has(a.id)&&!a.accountId&&draw(secret,a.id,w.day,'marriage')<.01){const b=chooseSpouse(w,secret,a,free);if(b)try{marry(w,a.id,b.id);const political=noble(a)&&noble(b);w.journal.push({day:w.day,actor:a.id,event:political?'political marriage':'marriage',partner:b.id});if(political)bindHouses(w,a,b);}catch{}}if(a.spouse&&a.id<a.spouse){const b=w.actors[a.spouse];if(!b?.alive||b.spouse!==a.id||b.kind!=='npc'||b.regionId!==a.regionId)continue;for(const p of [a,b]){if(p.fertility===undefined){const inherited=(p.parentIds??[]).map(id=>w.actors[id]?.fertility).filter(Number.isFinite);const individual=draw(secret,p.id,'fertility')**2*1.8;p.fertility=inherited.length?.25*inherited.reduce((n,v)=>n+v,0)/inherited.length+.75*individual:individual;}}const r=w.regions[a.regionId];if(a.familyPregnancy){if(a.familyPregnancy.partner!==b.id){a.familyPregnancy=null;continue;}if(w.day>=a.familyPregnancy.due){const id=`child-${a.id}-${w.day}`;if(!w.actors[id]){birth(w,a.id,b.id,id);w.journal.push({day:w.day,actor:a.id,event:'birth',child:id});}a.familyPregnancy=null;a.familyRecoveryUntil=w.day+180;}continue;}if(a.age>=45||b.age>=45||w.day<(a.familyRecoveryUntil??0))continue;const nutrition=r.foodSupply<r.foodDemand?.35:1.15,plague=1-Math.min(100,Math.max(0,r.plagueSeverity??0))/125;const ageFactor=Math.max(.1,1-(Math.max(a.age,b.age)-25)/25);const modifier=p=>p.fertilityBlessing?.until>=w.day?p.fertilityBlessing.factor:1;const chance=Math.min(.025,.008*Math.sqrt(a.fertility*b.fertility)*nutrition*plague*ageFactor*modifier(a)*modifier(b));if(draw(secret,a.id,w.day,'conception')<chance)a.familyPregnancy={due:w.day+280,partner:b.id};}}}
export function rowanCouncil(w){const a=w.actors.rowan;if(!a)return;w.rowanJournal??=[];const r=Object.values(w.regions).sort((a,b)=>b.unrest-a.unrest)[0];const goal=r.unrest>=60?'restore order':r.foodSupply<r.foodDemand?'secure provisions':'cultivate alliances';a.agenda={goal,region:r.id,day:w.day};w.rowanJournal.push({day:w.day,...a.agenda,text:`I shall ${goal} in ${r.name}.`});}

// Choosing a spouse. Before: the first unmarried adult of the realm in w.actors order, whatever their age, place or
// station. Now: unmarried, unrelated adults within 15 years of age, preferring the same region and, for nobles
// (rank 3+), another noble; the choice within the preferred group is a seeded draw. Political marriages between
// noble families raise trust between each spouse and the other's living parents (an alliance of houses).
export const noble=a=>(a?.rank??0)>=3;
const kin=(a,b)=>a.parentIds?.includes(b.id)||b.parentIds?.includes(a.id)||!!a.parentIds?.some(p=>b.parentIds?.includes(p));
export function chooseSpouse(w,secret,a,adults){
 const open=adults.filter(b=>b!==a&&!b.spouse&&b.alive&&b.realm===a.realm&&Math.abs((b.age??30)-(a.age??30))<=15&&!kin(a,b));
 // A commoner whose current aim is family standing (ambition.js) looks first for a local partner of higher rank.
 const groups=noble(a)?[b=>b.regionId===a.regionId&&noble(b),b=>noble(b),b=>b.regionId===a.regionId]:a.intentions?.aim?.goal==='standing'?[b=>b.regionId===a.regionId&&(b.rank??0)>(a.rank??0),b=>b.regionId===a.regionId&&!noble(b),b=>b.regionId===a.regionId]:[b=>b.regionId===a.regionId&&!noble(b),b=>b.regionId===a.regionId];
 for(const f of groups){const g=open.filter(f);if(g.length)return g[Math.floor(draw(secret,a.id,w.day,'spouse')*g.length)];}
 return open.length?open[Math.floor(draw(secret,a.id,w.day,'spouse')*open.length)]:null;
}
export function bindHouses(w,a,b){
 for(const [x,y] of [[a,b],[b,a]])for(const p of y.parentIds??[]){const parent=w.actors[p];if(!parent?.alive)continue;adjustTrust(w,x.id,p,10);adjustTrust(w,p,x.id,10);}
}
