const available=(w,a)=>a?.alive&&a.age>=18&&!w.warLedger?.captives?.[a.id];
export const offices=['steward','marshal','chancellor','spymaster','castellan','regent'];
const state=w=>w.governance??={appointments:{}};
export function governanceAction(w,id,b){
 const a=w.actors[id],r=w.regions[b.region],s=state(w);if(!available(w,a)||!r)throw Error('authority unavailable');
 const office=b.office??'steward';if(!offices.includes(office))throw Error('unknown office');
 const key=office==='steward'?r.id:r.id+':'+office,old=s.appointments[key];
 if(b.action==='appoint'){
 const t=w.actors[b.advisor];if(r.owner!==id||!available(w,t)||t.id===id||t.regionId!==r.id||w.travel?.[t.id]||!Number.isSafeInteger(b.limit)||b.limit<0||b.limit>10000)throw Error('invalid appointment');
 if(old&&old.ruler===id&&['pending','active'].includes(old.status))throw Error('revoke existing appointment first');
 return s.appointments[key]={region:r.id,office,ruler:id,advisor:t.id,limit:b.limit,spent:0,status:'pending',day:w.day};
 }
 if(!old||old.ruler!==r.owner||!w.actors[old.ruler]?.alive)throw Error('appointment unavailable');
 if(b.action==='support'&&old.claim?.status==='disputed'&&w.fealty?.[id]?.lord===r.owner&&id!==old.advisor){if(typeof b.accept!=='boolean')throw Error('choose allegiance');old.claim.support??={};old.claim.support[id]=b.accept;return old;}
 if(b.action==='challenge'&&id===r.owner&&old.claim?.status==='disputed'){old.claim.status='rejected';old.status='revoked';r.unrest=Math.min(100,(r.unrest??0)+5);return old;}
 if(b.action==='orders'&&id===r.owner&&old.status==='active'){
 if(!Number.isSafeInteger(b.reserve)||b.reserve<100||b.reserve>100000||typeof b.relief!=='boolean'||typeof b.defense!=='boolean')throw Error('invalid standing orders');
 const orders={reserve:b.reserve,relief:b.relief,defense:b.defense};const local=w.regions[a.regionId];if(local?.realm!==r.realm||w.travel?.[id]){old.dispatch={orders,due:w.day+3};}else{old.orders=orders;delete old.dispatch;}return old;
 }
 if(b.action==='revoke'&&id===r.owner){if(old.claim?.status==='disputed')old.claim.status='rejected';delete old.dispatch;old.status='revoked';return old;}
 if(b.action==='answer'&&old.advisor===id&&old.status==='pending'&&typeof b.accept==='boolean'&&a.regionId===r.id&&!w.travel?.[id]&&w.day-old.day<=14){old.status=b.accept?'active':'declined';return old;}
 if(b.action==='defense'&&!old.defenseRefused&&['marshal','castellan','regent'].includes(office)&&old.advisor===id&&old.status==='active'&&old.orders?.defense&&a.regionId===r.id&&!w.travel?.[id]){
 const n=b.amount;if(!Number.isSafeInteger(n)||n<1||n>20||old.spent+n>old.limit||r.treasury-n<old.orders.reserve||!Number.isFinite(a.gold))throw Error('defense funds unavailable');
 // Restricted defense allowance, not a declaration of war or transfer of troops.
 r.treasury-=n;a.gold+=n;old.spent+=n;old.defenseAllowance=(old.defenseAllowance??0)+n;return old;
 }
 if(b.action==='relief'&&['steward','regent'].includes(office)&&old.advisor===id&&old.status==='active'&&a.regionId===r.id&&!w.travel?.[id]){
 const n=b.amount;if(!Number.isSafeInteger(n)||n<1||old.spent+n>old.limit||r.treasury-n<(old.orders?.reserve??0)||old.orders?.relief===false||!Number.isFinite(r.foodSupply)||!Number.isFinite(r.market?.food)||r.market.food<n)throw Error('relief unavailable');
 // Transfer existing market stock to public reserves; treasury pays local supplier.
 const t=w.actors[b.supplier];if(!available(w,t)||t.id===id||t.regionId!==r.id||!Number.isFinite(t.gold)||t.kind!=='npc')throw Error('supplier unavailable');
 r.treasury-=n;t.gold+=n;r.market.food-=n;r.foodSupply+=n;old.spent+=n;return old;
 }
 throw Error('delegated action unavailable');
}
export function governanceView(w,id){
 const a=w.actors[id],local=w.regions[a?.regionId];return {domains:Object.values(w.regions).filter(r=>r.owner===id).map(r=>({id:r.id,name:r.name,candidates:Object.values(w.actors).filter(t=>t.id!==id&&available(w,t)&&t.regionId===r.id&&!w.travel?.[t.id]).slice(0,100).map(t=>({id:t.id,name:t.name})),mode:local?.realm===r.realm&&!w.travel?.[id]?'domestic':'remote'})),appointments:Object.values(w.governance?.appointments??{}).filter(x=>(x.ruler===id||x.advisor===id||(x.claim?.status==='disputed'&&w.fealty?.[id]?.lord===x.ruler))&&w.regions[x.region]?.owner===x.ruler).map(({risk,diverted,...x})=>({...x,concern:x.warningDay!==undefined?'Reports of independent influence':null}))};
}

export function governanceTick(w){
 for(const x of Object.values(w.governance?.appointments??{})){
 const r=w.regions[x.region],a=w.actors[x.advisor],king=w.actors[x.ruler];
 if(!['pending','active'].includes(x.status))continue;
 if(r?.owner!==x.ruler||!king?.alive||!a?.alive){x.status='ended';continue;}
 if(x.dispatch&&x.status==='active'&&w.day>=x.dispatch.due){if(x.interceptNext){delete x.interceptNext;(w.reports??=[]).push({day:w.day,actor:x.ruler,text:'A royal dispatch failed to reach '+r.name+'.'});}else{x.orders=x.dispatch.orders;}delete x.dispatch;}
 if(x.status==='pending'&&w.day-x.day>14){x.status='expired';continue;}
 if(a.kind!=='npc'||a.id==='rowan'||a.accountId||!available(w,a)||a.regionId!==r.id||w.travel?.[a.id])continue;
 if(x.claim?.status==='disputed'&&w.day%7===0){x.claim.support??={};for(const [v,o] of Object.entries(w.fealty??{})){const n=w.actors[v];if(o.lord!==x.ruler||v===x.advisor||n?.kind!=='npc'||n.id==='rowan'||n.accountId||!available(w,n)||Object.hasOwn(x.claim.support,v))continue;x.claim.support[v]=(o.loyalty??50)<35&&(n.ambition==='influence'||n.ambition==='military_glory');}}
 if(x.status==='pending'){governanceAction(w,a.id,{action:'answer',region:r.id,office:x.office??'steward',accept:(w.fealty?.[a.id]?.loyalty??50)>=40});continue;}
 if(w.day%7===0){
 const loyalty=w.fealty?.[a.id]?.lord===x.ruler?w.fealty[a.id].loyalty:50;
 const absent=king.regionId!==r.id||!!w.travel?.[king.id];
 const ambition=['wealth','influence','military_glory'].includes(a.ambition)?2:0;
 x.risk=Math.max(0,Math.min(100,(x.risk??0)+(absent?2: -4)+ambition+(loyalty<40?4:loyalty>=70?-5:0)));
 if(x.risk>=35&&(!x.warningDay||w.day-x.warningDay>=28)){x.warningDay=w.day;(w.reports??=[]).push({day:w.day,actor:x.ruler,text:'Reports of growing independent influence in the '+(x.office??'steward')+' office of '+r.name+'.'});}
 if(x.risk>=75&&loyalty<40&&absent){
 const role=x.office??'steward';
 if(role==='marshal')x.defenseRefused=true;
 if(role==='castellan')x.castleClosed=true;
 if(role==='regent'&&!x.claim)x.claim={day:w.day,status:'disputed',claimant:a.id};
 if(role==='spymaster'){for(const y of Object.values(w.governance.appointments))if(y.region===r.id&&y.ruler===x.ruler&&y.dispatch)y.interceptNext=true;}
 }
 if(x.risk>=75&&loyalty<40&&absent&&['steward','regent'].includes(x.office??'steward')&&Number.isFinite(a.gold)){
 const n=Math.floor(Math.min(10,Math.max(0,r.treasury-(x.orders?.reserve??100)),Math.max(0,x.limit-x.spent)));if(n>0){r.treasury-=n;a.gold+=n;x.spent+=n;x.diverted=(x.diverted??0)+n;r.unrest=Math.min(100,(r.unrest??0)+1);}
 }
 }
 if(x.orders?.relief===false||!['steward','regent'].includes(x.office??'steward')||w.day%7||r.foodSupply>=r.foodDemand)continue;
 const amount=Math.floor(Math.min(20,x.limit-x.spent,Math.max(0,r.treasury-(x.orders?.reserve??100)),r.market?.food??0,r.foodDemand-r.foodSupply));
 const supplier=Object.values(w.actors).find(t=>t.kind==='npc'&&t.id!==a.id&&t.id!==x.ruler&&t.regionId===r.id&&available(w,t)&&Number.isFinite(t.gold));
 if(amount>0&&supplier)governanceAction(w,a.id,{action:'relief',region:r.id,office:x.office??'steward',amount,supplier:supplier.id});
 }
}

export function castleAccess(w,id,region){const r=w.regions[region],x=w.governance?.appointments?.[region+':castellan'];return !(r?.owner===id&&x?.ruler===id&&x.status==='active'&&x.castleClosed);}

export function militaryAuthority(w,id,region){const x=w.governance?.appointments?.[region+':marshal'];return !(w.regions[region]?.owner===id&&x?.ruler===id&&x.status==='active'&&x.defenseRefused);}
