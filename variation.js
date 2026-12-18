import {createHash} from 'node:crypto';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const num=(v,d=0)=>Number.isFinite(v)?v:d;
export function draw(secret,...parts){return createHash('sha256').update(JSON.stringify([secret,...parts])).digest().readUInt32BE(0)/2**32;}
const events={military:['reinforcements','desertion','unexpected truce'],commerce:['price surge','delayed shipment','new buyer'],survival:['early frost','relief convoy','spoiled supplies'],diplomacy:['new mediator','rival objection','unexpected concession'],default:['helpful witness','unexpected delay','local assistance']};
export function contextFor(m,a,r,secret,day){
 const u=draw(secret,m.id,a.id,day,'context');
 const pressure=clamp(num(r.unrest)/5+num(r.enemyStrength)/10+Math.max(0,num(r.foodDemand)-num(r.foodSupply))/100,0,30);
 const trust=clamp(num(a.trust?.[m.issuerId]),-100,100);
 const favor=clamp(num(a.divineFavor?.[m.authority]),-100,100);
 const list=events[m.category]??events.default;
 return {event:list[Math.floor(u*list.length)],difficultyDelta:Math.round(pressure+(u-.5)*20),relationshipBonus:Math.round(trust/10+favor/20),skillAtAcceptance:clamp(num(a.skill,50),0,100),unrestAtAcceptance:num(r.unrest),day};
}
export function contextualScore(m,a,r,secret,day){
 const c=m.assignment.context; if(!c)return 0;
 const change=clamp((num(r.unrest)-c.unrestAtAcceptance)/4,-15,15);
 const approach=m.assignment.approach;
 const skillKey={negotiate:'diplomacy',mediate:'diplomacy',assault:'leadership',defend:'leadership',trade:'commerce',investigate:'insight',relief:'stewardship'}[approach];
 const skill=skillKey?clamp(num(a[skillKey],50),0,100):50;
 return -c.difficultyDelta+c.relationshipBonus-change+(skill-50)/4+(draw(secret,m.id,a.id,day,'twist')-.5)*20;
}
