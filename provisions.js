// Public grain is distinct from household food and commercial market inventory.
import {accordBetween} from './accords.js';
import {releaseGranary,MARKET_FOOD_TARGET,treasuryReserve,treasuryGoal} from './public-finance.js';
import {MARKET_TARGETS,marketQuote} from './market-price.js';
import {isArid} from './public-works.js';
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
 caravans(w,regions);
 stockpile(w,regions);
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

// Provisional balance for Nicholas and Sid. store: days of food a kingdom tries to hold (dry country holds more, since its
// harvest fails more often); spare: days a seller keeps for itself; share: part of the balance above the reserve spent in a week.
export const TRADE=Object.freeze({store:30,dryStore:60,spare:60,share:1/8,goods:1/20,load:200,full:2});
const mayTrade=(w,r,q)=>q!==r&&!!r.neighbors?.includes(q.id)&&!(q.enemyStrength>0)&&!(r.enemyStrength>0)&&!w.sieges?.[r.id]&&!w.sieges?.[q.id]&&w.treaties?.[[r.id,q.id].sort().join(':')]!=='war';
const agreed=(w,r,q)=>accordBetween(w,r.id,q.id,'trade')?1:0; // a trade agreement: served first, with twice the wagons (accords.js)
const book=(r,q,good,n,cost)=>{const x=r.trade??={},y=q.trade??={};(x.bought??={})[good]=(x.bought[good]??0)+n;x.paid=(x.paid??0)+cost;(y.sold??={})[good]=(y.sold[good]??0)+n;y.earned=(y.earned??0)+cost;};
const purseOf=r=>Math.max(0,r.treasury-treasuryReserve(r));
// Weekly: a kingdom short of iron or timber buys from the neighbour best supplied with it, at the seller's market price: freely when its market is nearly bare, otherwise only from a sound treasury. This is
// what pays for a dry kingdom's bread. Goods and gold change hands; nothing is created.
function caravans(w,regions){
 for(const good of ['iron','wood'])for(const r of regions){
 if(!r.market||!Number.isFinite(r.treasury))continue;const scale=Math.max(.1,(r.population??0)/10000),want=TRADE.full*MARKET_TARGETS[good]*scale-(r.market[good]??0);if(want<10)continue;
 const extra=q=>(q.market?.[good]??0)-TRADE.full*MARKET_TARGETS[good]*Math.max(.1,(q.population??0)/10000);
 const q=regions.filter(q=>q.market&&mayTrade(w,r,q)&&extra(q)>=10).sort((a,b)=>agreed(w,r,b)-agreed(w,r,a)||extra(b)-extra(a)||a.id.localeCompare(b.id))[0];if(!q)continue;
 let n=Math.floor(Math.min(want,extra(q),TRADE.load*scale*(1+agreed(w,r,q))));const short=(r.market[good]??0)<MARKET_TARGETS[good]*scale;
 // A bare market is the dearest of all: merchants then sell to this treasury at ten times the price, so shortage is met early.
 const budget=Math.floor(short?Math.max(0,r.treasury-treasuryGoal(r)/4)*TRADE.share:Math.max(0,r.treasury-treasuryGoal(r)/2)*TRADE.goods);
 let cost=marketQuote(q,good,n);while(n>0&&cost>budget){n=Math.floor(n/2);cost=marketQuote(q,good,n);}if(n<1||cost<1)continue;
 r.treasury-=cost;q.treasury+=cost;q.market[good]-=n;r.market[good]=(r.market[good]??0)+n;book(r,q,good,n,cost);
 }
}
// Weekly: a kingdom with less than its store of food buys ahead from neighbours with plenty, at the public-grain rate.
function stockpile(w,regions){
 for(const r of regions){
 if(!(r.foodDemand>0)||!Number.isFinite(r.treasury))continue;
 let want=Math.min(7*r.foodDemand,(isArid(r)?TRADE.dryStore:TRADE.store)*r.foodDemand-r.foodSupply-(r.grainReserve??0)),budget=Math.floor(purseOf(r)*TRADE.share);
 for(const q of regions.filter(q=>q.foodDemand>0&&mayTrade(w,r,q)).sort((a,b)=>b.foodSupply/b.foodDemand-a.foodSupply/a.foodDemand||a.id.localeCompare(b.id))){
 const n=Math.floor(Math.min(want,budget*10,q.foodSupply-TRADE.spare*q.foodDemand));if(n<10)break;const cost=Math.ceil(n/10);
 r.treasury-=cost;q.treasury+=cost;q.foodSupply-=n;r.foodSupply+=n;want-=n;budget-=cost;book(r,q,'food',n,cost);
 }
 }
}
