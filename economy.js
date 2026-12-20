import {demographicCapacity} from './demography.js';
import {harvestTimber,ecology} from './ecology.js';
import {backgroundIron} from './production-chain.js';
import {estates} from './estates.js';
import {agricultureYieldMultiplier} from './knowledge-influence.js';
const valid=(w,a)=>a?.alive&&a.age>=18&&!w.warLedger?.captives?.[a.id];
const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=100000;
export function economy(w){return w.economy??={leases:{},claims:{},votes:{},rivals:{},history:[],serial:0,lastDay:-1};}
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
function log(w,event,data){const h=economy(w).history;h.push({day:w.day,event,...data});if(h.length>1000)h.shift();}
export function economicAction(w,id,b){const s=economy(w),a=w.actors[id],t=w.actors[b.other],r=w.estates?.records[b.property],l=s.leases[b.lease],g=w.advancement?.guilds[b.guild];if(!valid(w,a))throw Error('available adult required');switch(b.action){
case 'lease':{if(r?.owner!==id||!valid(w,t)||t.id===id||!positive(b.rent)||r.condition||Object.values(s.leases).some(x=>x.property===r.id&&['pending','active'].includes(x.status)))throw Error('lease unavailable');const key=String(++s.serial);s.leases[key]={id:key,property:r.id,landlord:id,tenant:t.id,rent:b.rent,status:'pending',expires:w.day+14,arrears:0};break;}
case 'rentAccept':if(l?.tenant!==id||l.status!=='pending'||l.expires<w.day||w.estates.records[l.property]?.owner!==l.landlord||!valid(w,w.actors[l.landlord])||a.gold<l.rent)throw Error('lease unavailable');a.gold-=l.rent;w.actors[l.landlord].gold+=l.rent;l.status='active';l.next=w.day+7;break;
case 'rentEnd':if(!l||l.status!=='active'||(l.tenant!==id&&!(l.landlord===id&&l.arrears>=l.rent*2)))throw Error('termination unavailable');l.status='ended';break;
case 'parcel':{if(r?.owner!==id||r.condition||!valid(w,t)||t.id===id||!positive(b.shares)||b.shares>=r.shares||Object.values(s.leases).some(x=>x.property===r.id&&['pending','active'].includes(x.status)))throw Error('parcel unavailable');const p=w.geography.places[r.place];const box=r.bounds??{x:p.x-.1,y:p.y-.1,width:.2,height:.2};const width=box.width*b.shares/r.shares;const key=String(++estates(w).serial);r.bounds={...box,width:box.width-width};r.shares-=b.shares;w.estates.records[key]={...r,id:key,owner:t.id,shares:b.shares,regent:null,bounds:{...box,x:box.x+box.width-width,width}};break;}
case 'regencyClaim':{const child=w.actors[r?.owner];if(!child?.alive||child.age>=18||!child.parentIds?.includes(id)||r.regent===id)throw Error('claim unavailable');if(Object.values(s.claims).some(c=>c.property===r.id&&c.claimant===id&&c.status==='pending'))throw Error('claim exists');const key=String(++s.serial);s.claims[key]={id:key,property:r.id,claimant:id,owner:child.id,status:'pending'};break;}
case 'resolveClaim':{const c=s.claims[b.claim],p=w.estates?.records[c?.property],region=w.regions[w.geography?.places[p?.place]?.region];if(c?.status!=='pending'||region?.owner!==id||p.owner!==c.owner||!valid(w,w.actors[c.claimant])||!w.actors[p.owner]?.alive||w.actors[p.owner].age>=18||typeof b.accept!=='boolean')throw Error('resolution unavailable');if(b.accept)p.regent=c.claimant;c.status=b.accept?'accepted':'rejected';break;}
case 'guildVote':{if(!g?.members[id]||!g.members[b.other]||!valid(w,t)||!a.professions?.[g.profession]?.active||!t.professions?.[g.profession]?.active)throw Error('guild vote unavailable');const key=b.guild+':'+Math.floor(w.day/30);(s.votes[key]??={})[id]=t.id;break;}
case 'rival':{if(!valid(w,t)||t.id===id||t.regionId!==a.regionId||!a.professions?.[b.profession]?.active||!t.professions?.[b.profession]?.active)throw Error('rival unavailable');const key=[id,t.id].sort().join(':')+':'+b.profession;if(s.rivals[key])throw Error('rival exists');s.rivals[key]={actors:[id,t.id],profession:b.profession,started:w.day,score:{}};break;}
default:throw Error('unknown economic action');}log(w,b.action,{actor:id});}
export function economicTick(w){const s=economy(w);if(s.lastDay===w.day)return;s.lastDay=w.day;for(const l of Object.values(s.leases)){const r=w.estates?.records[l.property],a=w.actors[l.tenant],owner=w.actors[r?.owner];if(l.status==='pending'&&(l.expires<w.day||r?.owner!==l.landlord))l.status='expired';if(l.status!=='active')continue;if(!a?.alive||!owner?.alive){l.status='ended';continue;}l.landlord=owner.id;if(w.day>=l.next){const due=l.rent+l.arrears,paid=Math.min(a.gold,due);a.gold-=paid;owner.gold+=paid;l.arrears=due-paid;l.next=w.day+7;log(w,'rent',{lease:l.id,paid});}}
for(const r of Object.values(w.regions)){if(!r.market)continue;for(const good of Object.keys(r.market)){const production=good==='food'?Math.floor(demographicCapacity(r).workers/.60*.018*(r.weather?.harvest??100)/100*ecology(r).fertility/100*agricultureYieldMultiplier(w,r.id)):good==='wood'?harvestTimber(r,5):good==='iron'?backgroundIron(r,2):0;const demand=good==='food'?Math.ceil(r.population/90):good==='wood'?4:good==='iron'?2:0;r.market[good]=Math.max(0,Math.min(100000,r.market[good]+production-demand));}}
if(w.day%30===0){for(const [key,g] of Object.entries(w.advancement?.guilds??{})){const votes=npcGuildVotes(w,g,s.votes[key+':'+(Math.floor(w.day/30)-1)]??={}),counts={};for(const [v,t] of Object.entries(votes))if(g.members[v]&&g.members[t]&&valid(w,w.actors[v])&&valid(w,w.actors[t]))counts[t]=(counts[t]??0)+1;const winner=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]||a.localeCompare(b))[0];if(winner)g.leader=winner;else if(!valid(w,w.actors[g.leader]))g.leader=null;delete s.votes[key+':'+(Math.floor(w.day/30)-1)];}}
if(w.day%7===0)for(const r of Object.values(s.rivals)){for(const id of r.actors)r.score[id]=w.actors[id]?.professions?.[r.profession]?.xp??0;}}
export function economicView(w,id){const s=economy(w);return {leases:Object.values(s.leases).filter(l=>l.landlord===id||l.tenant===id),claims:Object.values(s.claims).filter(c=>c.claimant===id||w.regions[w.geography?.places[w.estates?.records[c.property]?.place]?.region]?.owner===id),rivals:Object.values(s.rivals).filter(r=>r.actors.includes(id)),guilds:Object.entries(w.advancement?.guilds??{}).filter(([,g])=>g.members[id]).map(([key,g])=>({key,...g}))};}

// Guild leadership used to be chosen by player votes only, so every NPC guild stayed leaderless. Autonomous NPC
// members who did not vote that month now vote for the most experienced practising member other than themselves
// (ties by id). Player votes count the same and are never overridden.
export function npcGuildVotes(w,g,votes){
 const xp=id=>w.actors[id]?.professions?.[g.profession]?.xp??0;
 const eligible=Object.keys(g.members).filter(id=>valid(w,w.actors[id])&&w.actors[id].professions?.[g.profession]?.active).sort((a,b)=>xp(b)-xp(a)||a.localeCompare(b));
 if(eligible.length<2)return votes;
 for(const id of eligible){const a=w.actors[id];if(Object.hasOwn(votes,id)||a.kind!=='npc'||a.id==='rowan'||a.accountId)continue;votes[id]=eligible[0]===id?eligible[1]:eligible[0];}
 return votes;
}
