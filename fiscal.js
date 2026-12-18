// Emergency fiscal policy: NPC authorities only; no automatic human taxation policy.
export function fiscalTick(w){
 if(w.day%7)return;
 const s=w.fiscal??={lastDay:-1,records:[]};if(s.lastDay===w.day)return;s.lastDay=w.day;
 for(const r of Object.values(w.regions)){
 const crown=w.actors[r.owner];if(!crown?.alive||!['npc','authority'].includes(crown.kind)||crown.id==='rowan'||crown.accountId)continue;
 if(!Number.isFinite(crown.gold)||!Number.isFinite(r.treasury)||!Number.isFinite(r.population))continue;
 const target=Math.max(300,Math.ceil(r.population/20));const pressure=r.fiscalPressure??0;if(r.treasury>=target/2){r.fiscalPressure=Math.max(0,pressure-1);continue;}
 const crisis=r.foodSupply<r.foodDemand||r.enemyStrength>0;const severity=Math.min(3,1+Math.floor(pressure/3));
 let raised=0;const contribute=(a,n)=>{n=Math.max(0,Math.min(n,target-r.treasury,a.gold));a.gold-=n;r.treasury+=n;raised+=n;return n;};
 contribute(crown,Math.floor(Math.max(0,crown.gold-500)*.05));
 for(const a of Object.values(w.actors)){
 if(r.treasury>=target)break;
 if(!a.alive||a.id===crown.id||a.regionId!==r.id||a.age<18||!Number.isFinite(a.gold))continue;
 const noble=(a.rank??0)>=3||Object.values(w.regions).some(q=>q.owner===a.id);
 const paid=contribute(a,Math.floor(Math.max(0,a.gold-(noble?500:200))*(noble ? .04 : .01)*severity));
 if(paid&&noble){const f=w.fealty?.[a.id];if(f?.lord===crown.id)f.loyalty=Math.max(0,(f.loyalty??50)-2);}
 }
 if(raised){r.fiscalPressure=Math.min(12,pressure+1);r.unrest=Math.min(100,(r.unrest??0)+(crisis?1:3)+Math.floor(pressure/2));s.records.push({day:w.day,region:r.id,raised});if(s.records.length>500)s.records.shift();}
 }
}
