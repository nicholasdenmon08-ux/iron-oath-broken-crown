// Public grain is distinct from household food and commercial market inventory.
export function provisionsTick(w){
 if(w.day%7)return;
 const regions=Object.values(w.regions),s=w.provisions??={lastDay:-1};
 if(s.lastDay===w.day)return;s.lastDay=w.day;
 for(const r of regions){
 if(!Number.isFinite(r.foodDemand)||r.foodDemand<=0||!Number.isFinite(r.foodSupply))continue;
 r.grainReserve??=0;
 const demand=r.foodDemand;
 if(r.foodSupply>7*demand){const n=Math.min(Math.floor(r.foodSupply-7*demand),Math.max(0,14*demand-r.grainReserve),demand);r.foodSupply-=n;r.grainReserve+=n;}
 if(r.foodSupply<2*demand){const n=Math.min(r.grainReserve,2*demand-r.foodSupply);r.grainReserve-=n;r.foodSupply+=n;}
 }
 for(const r of regions){
 if(!(r.foodDemand>0&&r.foodSupply<2*r.foodDemand&&r.treasury>0))continue;
 for(const q of regions){
 if(q===r||!r.neighbors?.includes(q.id)||q.foodSupply<=7*q.foodDemand||q.enemyStrength>0||r.enemyStrength>0)continue;
 const n=Math.floor(Math.min(2*r.foodDemand-r.foodSupply,q.foodSupply-7*q.foodDemand,r.treasury*10, r.foodDemand));
 if(n<10)continue;const cost=Math.ceil(n/10);r.treasury-=cost;q.treasury+=cost;q.foodSupply-=n;r.foodSupply+=n;
 }
 }
 if(w.day%28===0)for(const r of regions){
 if(!(r.population>=100&&r.foodDemand>0))continue;
 const rate=r.foodSupply<r.foodDemand?-.002:r.foodSupply>=3*r.foodDemand&&r.unrest<40?.001:0;
 r.population=Math.max(100,r.population+Math.trunc(r.population*rate));r.foodDemand=Math.ceil(r.population/10);
 }
}
