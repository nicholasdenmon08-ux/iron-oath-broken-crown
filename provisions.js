// Public grain is distinct from household food and commercial market inventory.
import {releaseGranary,MARKET_FOOD_TARGET} from './public-finance.js';
export function provisionsTick(w){
 // Daily: a granary that cannot feed tomorrow draws on its own grain reserve (it used to wait for the weekly pass,
 // so regions with a full reserve still went hungry between checks). Grain moves; nothing is created.
 for(const r of Object.values(w.regions)){if(r.grainReserve>0&&Number.isFinite(r.foodSupply)&&r.foodDemand>0&&r.foodSupply<r.foodDemand){const n=Math.min(r.grainReserve,2*r.foodDemand-r.foodSupply);r.grainReserve-=n;r.foodSupply+=n;}}
 if(w.day%7)return;
 const regions=Object.values(w.regions),s=w.provisions??={lastDay:-1};
 if(s.lastDay===w.day)return;s.lastDay=w.day;
 for(const r of regions){
 if(!Number.isFinite(r.foodDemand)||r.foodDemand<=0||!Number.isFinite(r.foodSupply))continue;
 r.grainReserve??=0;
 const demand=r.foodDemand;
 if(r.foodSupply>7*demand){const n=Math.min(Math.floor(r.foodSupply-7*demand),Math.max(0,14*demand-r.grainReserve),demand);r.foodSupply-=n;r.grainReserve+=n;}
 if(r.foodSupply<2*demand){const n=Math.min(r.grainReserve,2*demand-r.foodSupply);r.grainReserve-=n;r.foodSupply+=n;}
 releaseGranary(r);
 }
 for(const r of regions){
 if(!(r.foodDemand>0&&r.foodSupply<2*r.foodDemand&&r.treasury>0))continue;
 for(const q of regions){
 if(q===r||!r.neighbors?.includes(q.id)||q.foodSupply<=7*q.foodDemand||q.enemyStrength>0||r.enemyStrength>0)continue;
 const n=Math.floor(Math.min(2*r.foodDemand-r.foodSupply,q.foodSupply-7*q.foodDemand,r.treasury*10, r.foodDemand));
 if(n<10)continue;const cost=Math.ceil(n/10);r.treasury-=cost;q.treasury+=cost;q.foodSupply-=n;r.foodSupply+=n;
 }
 }
 // Market relief: a market that has run low buys spare granary grain (above 14 days of demand) from a neighbour at the
 // public-grain rate (1 gold per 10), paid from its treasury to the seller's. Food and gold move; nothing is created.
 for(const r of regions){
 if(!r.market||!(r.treasury>0)||(r.market.food??0)>=MARKET_FOOD_TARGET||r.enemyStrength>0)continue;
 for(const q of regions){
 if(q===r||!r.neighbors?.includes(q.id)||q.enemyStrength>0||!(q.foodDemand>0)||w.treaties?.[[r.id,q.id].sort().join(':')]==='war')continue;
 const n=Math.floor(Math.min(2*MARKET_FOOD_TARGET-(r.market.food??0),q.foodSupply-14*q.foodDemand,r.treasury*10));
 if(n<10)continue;const cost=Math.ceil(n/10);r.treasury-=cost;q.treasury+=cost;q.foodSupply-=n;r.market.food=(r.market.food??0)+n;r.marketRelief=(r.marketRelief??0)+n;
 if(r.market.food>=MARKET_FOOD_TARGET)break;
 }
 }
}
