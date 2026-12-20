// Regional public finance rules shared by the daily tick, fiscal policy and provisions.
// Every rule here moves existing gold or food between owners; nothing is created or destroyed.

// The treasury a region should keep for public duties (the same level fiscal.js levies towards).
export function treasuryReserve(r){return Math.max(300,Math.ceil((Number.isFinite(r?.population)?r.population:0)/20));}

// Daily subsistence wage (at most 3 gold a person) paid from the region's treasury.
// Before: every resident drew min(treasury,3) in actor order, so the treasury emptied within the day and
// whoever came last in w.actors went unpaid. Now the day's pool is one seventh of the treasury above its
// reserve (weekly inflows are spread over the week), shared equally; leftover single coins rotate daily.
// Returns wageFor(actor) for the same actors, in the same order, that the tick loop pays.
export const eligibleForWage=(w,a)=>a.alive&&(a.kind==='npc'||a.kind==='player')&&!!w.regions[a.regionId];
export function wagePlan(w,day=w.day){
 const count={};for(const a of Object.values(w.actors))if(eligibleForWage(w,a))count[a.regionId]=(count[a.regionId]??0)+1;
 const plan={};
 for(const r of Object.values(w.regions)){
  const n=count[r.id]??0;if(!n||!Number.isFinite(r.treasury))continue;
  const pool=Math.min(3*n,Math.max(0,Math.floor((r.treasury-treasuryReserve(r))/7)));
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
