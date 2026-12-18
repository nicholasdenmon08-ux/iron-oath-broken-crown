const available=(w,a)=>a?.alive&&a.age>=18&&!w.warLedger?.captives?.[a.id];
const state=w=>w.governance??={appointments:{}};
export function governanceAction(w,id,b){
 const a=w.actors[id],r=w.regions[b.region],s=state(w);if(!available(w,a)||!r)throw Error('authority unavailable');
 const key=r.id,old=s.appointments[key];
 if(b.action==='appoint'){
 const t=w.actors[b.advisor];if(r.owner!==id||!available(w,t)||t.id===id||t.regionId!==key||w.travel?.[t.id]||!Number.isSafeInteger(b.limit)||b.limit<0||b.limit>10000)throw Error('invalid appointment');
 if(old&&['pending','active'].includes(old.status))throw Error('revoke existing appointment first');
 return s.appointments[key]={region:key,ruler:id,advisor:t.id,limit:b.limit,spent:0,status:'pending',day:w.day};
 }
 if(!old||old.ruler!==r.owner)throw Error('appointment unavailable');
 if(b.action==='revoke'&&id===r.owner){old.status='revoked';return old;}
 if(b.action==='answer'&&old.advisor===id&&old.status==='pending'&&typeof b.accept==='boolean'&&a.regionId===key&&!w.travel?.[id]&&w.day-old.day<=14){old.status=b.accept?'active':'declined';return old;}
 if(b.action==='relief'&&old.advisor===id&&old.status==='active'&&a.regionId===key&&!w.travel?.[id]){
 const n=b.amount;if(!Number.isSafeInteger(n)||n<1||old.spent+n>old.limit||r.treasury<n||!Number.isFinite(r.foodSupply)||!Number.isFinite(r.market?.food)||r.market.food<n)throw Error('relief unavailable');
 // Transfer existing market stock to public reserves; treasury pays local supplier.
 const t=w.actors[b.supplier];if(!available(w,t)||t.id===id||t.regionId!==key||!Number.isFinite(t.gold)||t.kind!=='npc')throw Error('supplier unavailable');
 r.treasury-=n;t.gold+=n;r.market.food-=n;r.foodSupply+=n;old.spent+=n;return old;
 }
 throw Error('delegated action unavailable');
}
export function governanceView(w,id){
 const a=w.actors[id],local=w.regions[a?.regionId];return {domains:Object.values(w.regions).filter(r=>r.owner===id).map(r=>({id:r.id,name:r.name,mode:local?.realm===r.realm&&!w.travel?.[id]?'domestic':'remote'})),appointments:Object.values(w.governance?.appointments??{}).filter(x=>(x.ruler===id||x.advisor===id)&&w.regions[x.region]?.owner===x.ruler)};
}
