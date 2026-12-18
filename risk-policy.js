// Conservative NPC-only investment eligibility. No forced player transactions.
export function investmentEligible(w,a,e,price,records){
 if(!a?.alive||a.kind!=='npc'||a.age<18||a.provisionalAge||w.travel?.[a.id]||w.warLedger?.captives?.[a.id]||!Number.isSafeInteger(price)||price<1)return false;
 const reserve=Math.max(200,Math.ceil(a.gold*.6));
 if(a.gold-price<reserve||e.status!=='active'||e.profit<=0)return false;
 const holdings=records.filter(x=>x.owner===a.id||x.shares?.[a.id]>0);
 return holdings.length<3&&!holdings.some(x=>x.region===e.region)&&!holdings.some(x=>x.status!=='active'||x.profit<0)&&price<=Math.max(10,Math.floor(e.profit*.5));
}
