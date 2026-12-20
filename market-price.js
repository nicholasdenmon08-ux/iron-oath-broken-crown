// Market price list shared by every trade. Dependency-free so any module can import it without import cycles.
export const MARKET_TARGETS={food:1000,wood:500,iron:200};export const DEFAULT_MARKET_TARGET=500;
export const unitPrice=(stock,target)=>Math.max(2,Math.min(50,Math.ceil(5*target/(Math.max(0,stock)+target/4))));
export function marketPrice(r,good,buy=true){const stock=r.market[good]??0,target=MARKET_TARGETS[good]??DEFAULT_MARKET_TARGET;const base=unitPrice(stock,target);return buy?base:Math.max(1,base-1);}
// The one price list for every market trade (players, NPCs, enterprises, production chains, caravans and routes).
// A lot is priced unit by unit along the curve: each unit bought is priced at the stock before it leaves, each unit
// sold at the stock after it arrives, less the spread of 1. Before this, a whole lot was priced at the stock before
// the trade, so buying a large lot and selling it back (or looping it between two markets) made money every time
// (docs/economic-audit.md, E1-E4). Now any round trip that returns the markets to where they began loses the spread.
export function marketQuote(r,good,count,buy=true){const target=MARKET_TARGETS[good]??DEFAULT_MARKET_TARGET;let s=r.market?.[good]??0,total=0;for(let k=0;k<count;k++){if(buy){total+=unitPrice(s,target);s--;}else{s++;total+=Math.max(1,unitPrice(s,target)-1);}}return total;}
// Largest lot (up to max) whose quote fits within a budget; used by buyers who spend what they can afford.
export function affordableLot(r,good,max,budget){const target=MARKET_TARGETS[good]??DEFAULT_MARKET_TARGET;let s=r.market?.[good]??0,total=0,n=0;while(n<max){const p=unitPrice(s,target);if(total+p>budget)break;total+=p;s--;n++;}return n;}
