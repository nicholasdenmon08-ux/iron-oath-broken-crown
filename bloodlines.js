const state=w=>w.bloodlines??={bonds:{},lastDay:-1};
const key=(a,b)=>JSON.stringify([a,b].sort());
const eligible=(w,a)=>a?.alive&&a.age>=18&&!a.provisionalAge&&!w.warLedger?.captives?.[a.id];
export function bloodlineTick(w){const s=state(w);if(s.lastDay===w.day)return;s.lastDay=w.day;
for(const h of w.dynastic?.history??[]){const [a,b]=h.partners??[];if(!a||!b||a===b)continue;const k=key(a,b);s.bonds[k]??={founders:[a,b],members:[a,b],created:h.day,status:'active'};}
for(const bond of Object.values(s.bonds)){for(let i=0;i<2;i++){const id=bond.members[i];if(w.actors[id]?.alive)continue;const heir=Object.values(w.actors).filter(a=>a.alive&&a.parentIds?.includes(id)&&a.id!==bond.members[1-i]).sort((a,b)=>b.age-a.age||a.id.localeCompare(b.id))[0];if(heir)bond.members[i]=heir.id;else bond.status='ended';}if(bond.members[0]===bond.members[1])bond.status='ended';if(bond.status!=='active'||w.day%30)continue;const [a,b]=bond.members.map(id=>w.actors[id]);if(!eligible(w,a)||!eligible(w,b))continue;for(const [donor,recipient] of [[a,b],[b,a]]){if(donor.kind!=='npc'||donor.gold<250||recipient.gold>=75||donor.regionId!==recipient.regionId)continue;donor.gold-=10;recipient.gold+=10;bond.lastAid={day:w.day,from:donor.id,to:recipient.id,gold:10};}}}
export function bloodlineView(w,id){return Object.values(state(w).bonds).filter(b=>b.members.includes(id)||b.founders.includes(id));}
