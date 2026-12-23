// Regional public finance rules shared by the daily tick, fiscal policy and provisions.
// Every rule here moves existing gold or food between owners; nothing is created or destroyed.

import {transferGold} from './integration.js';

// The treasury a region should keep for public duties (the same level fiscal.js levies towards).
export function treasuryReserve(r){return Math.max(300,Math.ceil((Number.isFinite(r?.population)?r.population:0)/20));}

// A kingdom lives on what it earns. Each week it counts what came in and what its duties cost (works, soldiers, offices,
// grain, estates) and shares out as wages what is left, smoothed over about a month; the balance itself is not income.
// Below the goal a part of the surplus is saved; above it the excess is slowly paid out. When duties cost more than
// comes in there are no wages and the balance falls: a deficit is felt, never papered over. Provisional balance for Nicholas and Sid.
export const BUDGET=Object.freeze({goal:10,smooth:.25,save:.5,release:1/26,start:1/5});
export const treasuryGoal=r=>BUDGET.goal*treasuryReserve(r);
// The ruler's own purse is not the treasury. It pays the rewards the ruler offers and the household's part in war, so it needs an
// income: a weekly civil list from the treasury's money above its reserve, bigger for a bigger kingdom, until the household holds
// its target (rewards already promised count as held). A poor kingdom keeps a poor court. `floor` is what a ruler keeps back from
// everyday offers. Provisional balance for Nicholas and Sid.
export const HOUSEHOLD=Object.freeze({floor:1000,target:4000,heads:100});
export function royalHouseholdTick(w,day=w.day){
 if(day%7)return;const promised={};for(const m of Object.values(w.missions??{}))if(m.escrow>0)promised[m.issuerId]=(promised[m.issuerId]??0)+m.escrow;
 for(const r of Object.values(w.regions)){
  const a=w.actors[r.owner];if(!a?.alive||!Number.isFinite(a.gold)||!Number.isFinite(r.treasury))continue;
  const n=Math.min(Math.ceil((r.population||0)/HOUSEHOLD.heads),r.treasury-treasuryReserve(r),HOUSEHOLD.target-a.gold-(promised[a.id]??0));
  if(n>0)transferGold(w,'region:'+r.id,'actor:'+a.id,n,'royal household');
 }
}
export function budgetTick(w,day=w.day){
 for(const r of Object.values(w.regions)){
  if(!Number.isFinite(r.treasury))continue;
  if(!r.budget){r.budget={day,opening:r.treasury,wages:0,surplus:null,weekly:Math.floor(Math.max(0,r.treasury-treasuryReserve(r))*BUDGET.start)};continue;}
  const b=r.budget,goal=treasuryGoal(r);if(day%7||b.day===day)continue;
  const net=(r.treasury-b.opening+b.wages)*7/Math.max(1,day-b.day);
  b.surplus=Math.round(b.surplus===null?net:b.surplus+(net-b.surplus)*BUDGET.smooth);
  b.weekly=Math.max(0,Math.floor(b.surplus*(1-BUDGET.save*Math.max(0,1-r.treasury/goal))+Math.max(0,r.treasury-goal)*BUDGET.release));
  b.last={surplus:Math.round(net),wages:b.wages};b.day=day;b.opening=r.treasury;b.wages=0;
 }
}

// What the treasury can afford of its other standing payments (professional pay, estate revenue): all of it while it holds half
// its goal, then less in step with the balance. These grew with every year of mastery and took no account of the kingdom's means.
export const affordable=(r,n)=>{if(!r?.budget||!(n>0))return n;const half=treasuryGoal(r)/2;return r.treasury>=half?n:Math.min(n,Math.max(1,Math.round(n*r.treasury/half)));};

// Daily subsistence wage (at most 3 gold a person) paid from the region's treasury.
// Before: every resident drew min(treasury,3) in actor order, so the treasury emptied within the day and
// whoever came last in w.actors went unpaid. Now the day's pool is one seventh of the week's wage budget
// (budgetTick; without one, of the treasury above its reserve), never below the reserve, shared equally; leftover single coins rotate daily.
// Returns wageFor(actor) for the same actors, in the same order, that the tick loop pays.
export const eligibleForWage=(w,a)=>a.alive&&(a.kind==='npc'||a.kind==='player')&&!!w.regions[a.regionId];
export function wagePlan(w,day=w.day){
 const count={};for(const a of Object.values(w.actors))if(eligibleForWage(w,a))count[a.regionId]=(count[a.regionId]??0)+1;
 const plan={};
 for(const r of Object.values(w.regions)){
  const n=count[r.id]??0;if(!n||!Number.isFinite(r.treasury))continue;
  const spare=Math.max(0,r.treasury-treasuryReserve(r)),week=r.budget?.weekly;
  const pool=Math.min(3*n,week===undefined?Math.floor(spare/7):Math.min(spare,Math.floor(week/7)+(day%7<week%7?1:0)));
  const per=Math.floor(pool/n),extra=pool-per*n;
  plan[r.id]={per,extra,start:extra?(day*7919)%n:0,n,seen:0,pool};
 }
 return a=>{const p=plan[a.regionId];if(!p)return 0;const k=p.seen++;return p.per+(((k-p.start+p.n)%p.n)<p.extra?1:0);};
}

// Food targets for a regional market (the stock at which marketPrice gives its middle price).
export const MARKET_FOOD_TARGET=1000;

// Weekly: the public granary (r.foodSupply) sells nothing and spoils nothing, so harvest surpluses
// accumulated there while the market that households buy from could run dry (10k NPCs empty it in weeks).
// Release granary stock above two weeks of demand into the market, up to twice the market target.
// Food moves; the total is unchanged. Returns the amount moved.
export function releaseGranary(r){
 if(!r?.market||!Number.isFinite(r.foodSupply)||!(r.foodDemand>0))return 0;
 const spare=Math.floor(r.foodSupply-14*r.foodDemand),room=2*MARKET_FOOD_TARGET-(r.market.food??0);
 const n=Math.max(0,Math.min(spare,room));if(!n)return 0;
 r.foodSupply-=n;r.market.food=(r.market.food??0)+n;r.granaryReleased=(r.granaryReleased??0)+n;return n;
}
